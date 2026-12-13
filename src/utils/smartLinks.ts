import type { RigParams } from '../types/rig';
import { PARAM_META } from '../engine/timelineEngine';

const SMART_LINKS_STORAGE_KEY = 'komarig_smart_links_v1';

export interface SmartLinkRule {
  id: string;
  name: string;
  enabled: boolean;
  source: keyof RigParams;
  target: keyof RigParams;
  ratio: number;
  offset?: number;
  delaySec?: number; // 0..1.0 follow-through delay in seconds
}

export const DEFAULT_SMART_LINK_PRESETS: SmartLinkRule[] = [
  {
    id: 'head-x-to-gaze',
    name: 'Đầu X → Mắt liếc X',
    enabled: false,
    source: 'angleX',
    target: 'eyeBallX',
    ratio: 0.02,
  },
  {
    id: 'head-x-to-body',
    name: 'Đầu X → Thân theo X',
    enabled: false,
    source: 'angleX',
    target: 'bodyAngleX',
    ratio: 0.25,
  },
  {
    id: 'head-z-to-body-z',
    name: 'Nghiêng đầu Z → Nghiêng thân Z',
    enabled: false,
    source: 'angleZ',
    target: 'bodyAngleZ',
    ratio: 0.22,
  },
  {
    id: 'mouth-to-brow',
    name: 'Mở miệng → Nhướn mày nhẹ',
    enabled: false,
    source: 'mouthOpenY',
    target: 'browY',
    ratio: 0.35,
  },
  {
    id: 'smile-to-blush',
    name: 'Mắt cười → Má hồng',
    enabled: false,
    source: 'eyeSmile',
    target: 'cheekBlush',
    ratio: 0.55,
  },
];

function cloneDefaultPresets(): SmartLinkRule[] {
  return DEFAULT_SMART_LINK_PRESETS.map((rule) => ({ ...rule }));
}

function isParamKey(value: unknown): value is keyof RigParams {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PARAM_META, value);
}

function sanitizeRules(raw: unknown[]): SmartLinkRule[] {
  const result: SmartLinkRule[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (!isParamKey(rec.source) || !isParamKey(rec.target)) continue;
    if (typeof rec.ratio !== 'number' || !Number.isFinite(rec.ratio)) continue;

    const rule: SmartLinkRule = {
      id:
        typeof rec.id === 'string' && rec.id.trim().length > 0
          ? rec.id
          : `link_${Date.now().toString(36)}_${i}`,
      name:
        typeof rec.name === 'string' && rec.name.trim().length > 0
          ? rec.name
          : `${rec.source} → ${rec.target}`,
      enabled: Boolean(rec.enabled),
      source: rec.source,
      target: rec.target,
      ratio: rec.ratio,
    };

    if (typeof rec.offset === 'number' && Number.isFinite(rec.offset)) {
      rule.offset = rec.offset;
    }

    if (typeof rec.delaySec === 'number' && Number.isFinite(rec.delaySec)) {
      rule.delaySec = Math.max(0, Math.min(1.0, rec.delaySec));
    }

    result.push(rule);
  }
  return result;
}

export function loadSmartLinks(): SmartLinkRule[] {
  if (typeof localStorage === 'undefined') return cloneDefaultPresets();
  try {
    const raw = localStorage.getItem(SMART_LINKS_STORAGE_KEY);
    if (!raw) return cloneDefaultPresets();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return cloneDefaultPresets();
    return sanitizeRules(parsed);
  } catch {
    return cloneDefaultPresets();
  }
}

export function saveSmartLinks(rules: SmartLinkRule[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const cleaned = sanitizeRules(rules);
    localStorage.setItem(SMART_LINKS_STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function applySmartLinks(params: RigParams, rules: readonly SmartLinkRule[]): void {
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    if (!rule.enabled || rule.source === rule.target) continue;

    const srcMeta = PARAM_META[rule.source];
    const dstMeta = PARAM_META[rule.target];
    if (!srcMeta || !dstMeta) continue;

    const rawSrc = params[rule.source];
    const srcVal = rawSrc !== undefined ? rawSrc : srcMeta.defaultVal;
    const srcDelta = srcVal - srcMeta.defaultVal;

    const rawDst = params[rule.target];
    const curDst = rawDst !== undefined ? rawDst : dstMeta.defaultVal;

    let nextDst = curDst + srcDelta * rule.ratio + (rule.offset !== undefined ? rule.offset : 0);
    if (nextDst < dstMeta.min) nextDst = dstMeta.min;
    else if (nextDst > dstMeta.max) nextDst = dstMeta.max;

    (params as unknown as Record<string, number>)[rule.target] = nextDst;
  }
}

const ALL_PARAM_KEYS = Object.keys(PARAM_META) as Array<keyof RigParams>;
const DELAY_RING_CAPACITY = 64;

/**
 * 0-GC fixed-capacity ring buffer storing recent RigParams snapshots
 * for real-time follow-through / overlapping action on Smart Links.
 */
export class SmartLinkDelayBuffer {
  private readonly keys: ReadonlyArray<keyof RigParams> = ALL_PARAM_KEYS;
  private readonly keyCount: number = ALL_PARAM_KEYS.length;
  private readonly keyToIdx: Partial<Record<keyof RigParams, number>> = {};
  private readonly times = new Float64Array(DELAY_RING_CAPACITY);
  private readonly values: Float32Array;
  private head = 0; // next write slot
  private count = 0;
  private lastRecordedTime = -Infinity;

  constructor() {
    this.values = new Float32Array(DELAY_RING_CAPACITY * this.keyCount);
    for (let i = 0; i < this.keyCount; i++) {
      this.keyToIdx[this.keys[i]] = i;
    }
  }

  public reset(): void {
    this.head = 0;
    this.count = 0;
    this.lastRecordedTime = -Infinity;
  }

  public record(timeSec: number, params: RigParams): void {
    if (this.count > 0 && timeSec < this.lastRecordedTime - 1e-4) {
      this.reset();
    }

    let writeSlot = this.head;
    const isOverwrite =
      this.count > 0 && Math.abs(timeSec - this.lastRecordedTime) <= 1e-5;
    if (isOverwrite) {
      writeSlot = (this.head - 1 + DELAY_RING_CAPACITY) % DELAY_RING_CAPACITY;
    }

    this.times[writeSlot] = timeSec;
    const baseOff = writeSlot * this.keyCount;
    for (let ki = 0; ki < this.keyCount; ki++) {
      const k = this.keys[ki];
      const v = params[k];
      this.values[baseOff + ki] = v !== undefined ? v : PARAM_META[k].defaultVal;
    }

    if (!isOverwrite) {
      this.head = (this.head + 1) % DELAY_RING_CAPACITY;
      if (this.count < DELAY_RING_CAPACITY) this.count++;
    }
    this.lastRecordedTime = timeSec;
  }

  public sampleDelayed(
    targetTimeSec: number,
    key: keyof RigParams,
    fallback: number
  ): number {
    if (this.count === 0) return fallback;
    const ki = this.keyToIdx[key];
    if (ki === undefined) return fallback;

    const oldestSlot =
      this.count === DELAY_RING_CAPACITY ? this.head : 0;
    const newestSlot = (this.head - 1 + DELAY_RING_CAPACITY) % DELAY_RING_CAPACITY;

    const oldestT = this.times[oldestSlot];
    if (targetTimeSec <= oldestT) {
      return this.values[oldestSlot * this.keyCount + ki];
    }
    const newestT = this.times[newestSlot];
    if (targetTimeSec >= newestT) {
      return this.values[newestSlot * this.keyCount + ki];
    }

    let prevSlot = oldestSlot;
    let prevT = oldestT;
    for (let i = 1; i < this.count; i++) {
      const slot = (oldestSlot + i) % DELAY_RING_CAPACITY;
      const t = this.times[slot];
      if (t >= targetTimeSec) {
        const span = t - prevT;
        const u = span > 1e-6 ? (targetTimeSec - prevT) / span : 0;
        const v0 = this.values[prevSlot * this.keyCount + ki];
        const v1 = this.values[slot * this.keyCount + ki];
        return v0 + (v1 - v0) * u;
      }
      prevSlot = slot;
      prevT = t;
    }

    return this.values[newestSlot * this.keyCount + ki];
  }
}

export function applySmartLinksWithDelay(
  target: RigParams,
  rules: readonly SmartLinkRule[],
  buffer: SmartLinkDelayBuffer,
  timeSec: number
): void {
  buffer.record(timeSec, target);

  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    if (!rule.enabled || rule.source === rule.target) continue;

    const srcMeta = PARAM_META[rule.source];
    const dstMeta = PARAM_META[rule.target];
    if (!srcMeta || !dstMeta) continue;

    const delay = rule.delaySec ?? 0;
    let srcVal: number;
    if (delay > 0.004) {
      const liveSrc = target[rule.source];
      const fallback = liveSrc !== undefined ? liveSrc : srcMeta.defaultVal;
      srcVal = buffer.sampleDelayed(timeSec - delay, rule.source, fallback);
    } else {
      const rawSrc = target[rule.source];
      srcVal = rawSrc !== undefined ? rawSrc : srcMeta.defaultVal;
    }

    const srcDelta = srcVal - srcMeta.defaultVal;
    const rawDst = target[rule.target];
    const curDst = rawDst !== undefined ? rawDst : dstMeta.defaultVal;

    let nextDst =
      curDst + srcDelta * rule.ratio + (rule.offset !== undefined ? rule.offset : 0);
    if (nextDst < dstMeta.min) nextDst = dstMeta.min;
    else if (nextDst > dstMeta.max) nextDst = dstMeta.max;

    (target as unknown as Record<string, number>)[rule.target] = nextDst;
  }
}

const _atTimeCacheT: number[] = [];
const _atTimeCachePool: RigParams[] = [];

/**
 * Deterministic timeline-scrub / offline-export evaluator for delayed Smart Links.
 * Evaluates source params at (timeSec - delaySec) via evalSourceAt, caching repeated timestamps.
 */
export function applySmartLinksAtTime(
  target: RigParams,
  rules: readonly SmartLinkRule[],
  timeSec: number,
  evalSourceAt: (tSec: number) => RigParams
): void {
  let cacheLen = 0;

  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    if (!rule.enabled || rule.source === rule.target) continue;

    const srcMeta = PARAM_META[rule.source];
    const dstMeta = PARAM_META[rule.target];
    if (!srcMeta || !dstMeta) continue;

    const delay = rule.delaySec ?? 0;
    let srcVal: number;
    if (delay > 0.004) {
      const sampleT = Math.max(0, timeSec - delay);
      let cachedSnap: RigParams | null = null;
      for (let c = 0; c < cacheLen; c++) {
        if (Math.abs(_atTimeCacheT[c] - sampleT) <= 1e-5) {
          cachedSnap = _atTimeCachePool[c];
          break;
        }
      }
      if (!cachedSnap) {
        const evaluated = evalSourceAt(sampleT);
        let slot = _atTimeCachePool[cacheLen];
        if (!slot) {
          slot = { ...evaluated };
          _atTimeCachePool[cacheLen] = slot;
        } else {
          const slotRec = slot as unknown as Record<string, number | undefined>;
          for (let ki = 0; ki < ALL_PARAM_KEYS.length; ki++) {
            const k = ALL_PARAM_KEYS[ki];
            slotRec[k] = evaluated[k];
          }
        }
        _atTimeCacheT[cacheLen] = sampleT;
        cacheLen++;
        cachedSnap = slot;
      }
      const delayedSrc = cachedSnap[rule.source];
      srcVal = delayedSrc !== undefined ? delayedSrc : srcMeta.defaultVal;
    } else {
      const rawSrc = target[rule.source];
      srcVal = rawSrc !== undefined ? rawSrc : srcMeta.defaultVal;
    }

    const srcDelta = srcVal - srcMeta.defaultVal;
    const rawDst = target[rule.target];
    const curDst = rawDst !== undefined ? rawDst : dstMeta.defaultVal;

    let nextDst =
      curDst + srcDelta * rule.ratio + (rule.offset !== undefined ? rule.offset : 0);
    if (nextDst < dstMeta.min) nextDst = dstMeta.min;
    else if (nextDst > dstMeta.max) nextDst = dstMeta.max;

    (target as unknown as Record<string, number>)[rule.target] = nextDst;
  }
}
