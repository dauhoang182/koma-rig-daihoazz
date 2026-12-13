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
