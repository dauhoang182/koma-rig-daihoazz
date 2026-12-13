import type { RigParams } from '../types/rig';
import { PARAM_META, type TimelineClip, type TimelineTrack, uid } from '../engine/timelineEngine';

export type PuppetPrecision = 'fine' | 'balanced' | 'compact';

export interface PuppetSample {
  t: number;
  values: Partial<Record<keyof RigParams, number>>;
}

export interface PuppetCompressOptions {
  precision?: PuppetPrecision;
  durationSec: number;
  minClipDurSec?: number;
  baseParams?: RigParams;
}

export interface PuppetFinalizeResult {
  clips: TimelineClip[];
  activeKeys: Array<keyof RigParams>;
  rawSampleCount: number;
  keyframeCount: number;
}

const ALL_PARAM_KEYS = Object.keys(PARAM_META) as Array<keyof RigParams>;

const PRECISION_EPSILON: Record<PuppetPrecision, number> = {
  fine: 0.02,
  balanced: 0.045,
  compact: 0.085,
};

const MOVEMENT_NORM_THRESHOLD = 0.004;
const KNOT_CLUSTER_SEC = 0.05;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function perpDistance(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number }
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const num = Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x);
  return num / Math.sqrt(lenSq);
}

/**
 * Pure Ramer-Douglas-Peucker polyline simplification on 2D points.
 */
export function rdpSimplifyPoints(
  pts: Array<{ x: number; y: number }>,
  epsilon: number
): Array<{ x: number; y: number }> {
  if (pts.length <= 2) return pts.slice();

  let maxDist = -1;
  let splitIdx = -1;
  const first = pts[0];
  const last = pts[pts.length - 1];

  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDistance(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (maxDist > epsilon && splitIdx > 0) {
    const left = rdpSimplifyPoints(pts.slice(0, splitIdx + 1), epsilon);
    const right = rdpSimplifyPoints(pts.slice(splitIdx), epsilon);
    return left.slice(0, -1).concat(right);
  }

  return [first, last];
}

export class PuppetRecorderSession {
  private baseline: Partial<Record<keyof RigParams, number>> = {};
  private samples: PuppetSample[] = [];
  private activeKeySet = new Set<keyof RigParams>();
  private lastT = -Infinity;
  private wrappedStopped = false;

  public start(initialParams: RigParams, startTimeSec = 0): void {
    this.baseline = {};
    for (let i = 0; i < ALL_PARAM_KEYS.length; i++) {
      const k = ALL_PARAM_KEYS[i];
      this.baseline[k] = initialParams[k] ?? PARAM_META[k].defaultVal;
    }
    this.samples = [{ t: Math.max(0, startTimeSec), values: {} }];
    this.activeKeySet.clear();
    this.lastT = Math.max(0, startTimeSec);
    this.wrappedStopped = false;
  }

  public pushSample(timeSec: number, currentParams: RigParams): void {
    if (this.wrappedStopped) return;

    // Loop wrap detection: stop cleanly so the recorded pass remains intact
    if (timeSec < this.lastT - 0.1) {
      this.wrappedStopped = true;
      return;
    }
    // Deduplicate non-advancing timestamps
    if (timeSec <= this.lastT + 1e-4) {
      return;
    }

    const values: Partial<Record<keyof RigParams, number>> = {};
    let hasChannel = false;

    for (let i = 0; i < ALL_PARAM_KEYS.length; i++) {
      const k = ALL_PARAM_KEYS[i];
      const meta = PARAM_META[k];
      const val = currentParams[k] ?? meta.defaultVal;
      const base = this.baseline[k] ?? meta.defaultVal;
      const range = Math.max(1e-6, meta.max - meta.min);
      const isMoved = Math.abs(val - base) / range > MOVEMENT_NORM_THRESHOLD;

      if (isMoved) {
        this.activeKeySet.add(k);
      }
      if (isMoved || this.activeKeySet.has(k)) {
        values[k] = val;
        hasChannel = true;
      }
    }

    this.lastT = timeSec;
    if (hasChannel || this.samples.length === 0) {
      this.samples.push({ t: timeSec, values });
    }
  }

  public hasRecordedMovement(): boolean {
    return this.activeKeySet.size > 0 && this.samples.length >= 2;
  }

  public getActiveKeys(): Array<keyof RigParams> {
    return Array.from(this.activeKeySet);
  }

  private sampleChannelAtTime(key: keyof RigParams, tSec: number, fallbackBase: number): number {
    const meta = PARAM_META[key];
    const samples = this.samples;
    if (samples.length === 0) return fallbackBase;

    const getVal = (idx: number): number => samples[idx].values[key] ?? fallbackBase;

    if (tSec <= samples[0].t) return clamp(getVal(0), meta.min, meta.max);
    const lastIdx = samples.length - 1;
    if (tSec >= samples[lastIdx].t) return clamp(getVal(lastIdx), meta.min, meta.max);

    // Binary search for bracketing samples
    let lo = 0;
    let hi = lastIdx;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].t <= tSec) lo = mid;
      else hi = mid;
    }

    const t0 = samples[lo].t;
    const t1 = samples[hi].t;
    const v0 = getVal(lo);
    const v1 = getVal(hi);
    const span = t1 - t0;
    const u = span > 1e-6 ? clamp((tSec - t0) / span, 0, 1) : 0;
    return clamp(v0 + (v1 - v0) * u, meta.min, meta.max);
  }

  public finalize(options: PuppetCompressOptions): PuppetFinalizeResult {
    const activeKeys = this.getActiveKeys();
    const rawSampleCount = this.samples.length;
    if (activeKeys.length === 0 || rawSampleCount < 2) {
      return { clips: [], activeKeys: [], rawSampleCount, keyframeCount: 0 };
    }

    const precision = options.precision ?? 'balanced';
    const epsilon = PRECISION_EPSILON[precision];
    const durationSec = Math.max(0.1, options.durationSec);
    const minClipDur = Math.max(0.02, options.minClipDurSec ?? 0.06);

    const tMin = clamp(this.samples[0].t, 0, durationSec);
    const tMax = clamp(this.samples[rawSampleCount - 1].t, tMin, durationSec);
    const tSpan = Math.max(1e-4, tMax - tMin);
    if (tSpan < 0.02) {
      return { clips: [], activeKeys: [], rawSampleCount, keyframeCount: 0 };
    }

    // 1. Run per-channel RDP on normalized [0, 1]^2 curves and collect knot times
    const allKnotTimes: number[] = [tMin, tMax];
    for (let ki = 0; ki < activeKeys.length; ki++) {
      const key = activeKeys[ki];
      const meta = PARAM_META[key];
      const baseVal =
        options.baseParams?.[key] ?? this.baseline[key] ?? meta.defaultVal;
      const range = Math.max(1e-6, meta.max - meta.min);

      const pts: Array<{ x: number; y: number }> = new Array(rawSampleCount);
      for (let si = 0; si < rawSampleCount; si++) {
        const s = this.samples[si];
        const v = s.values[key] ?? baseVal;
        pts[si] = {
          x: clamp((s.t - tMin) / tSpan, 0, 1),
          y: clamp((v - meta.min) / range, 0, 1),
        };
      }

      const simplified = rdpSimplifyPoints(pts, epsilon);
      for (let pi = 0; pi < simplified.length; pi++) {
        const t = clamp(tMin + simplified[pi].x * tSpan, 0, durationSec);
        allKnotTimes.push(t);
      }
    }

    // 2. Sort and cluster nearby knot times within 0.05s, enforcing minClipDur spacing
    allKnotTimes.sort((a, b) => a - b);
    const clustered: number[] = [allKnotTimes[0]];
    for (let i = 1; i < allKnotTimes.length - 1; i++) {
      const t = allKnotTimes[i];
      if (t - clustered[clustered.length - 1] >= KNOT_CLUSTER_SEC) {
        clustered.push(t);
      }
    }
    const lastKnot = allKnotTimes[allKnotTimes.length - 1];
    if (lastKnot - clustered[clustered.length - 1] < minClipDur && clustered.length > 1) {
      clustered[clustered.length - 1] = lastKnot;
    } else if (lastKnot > clustered[clustered.length - 1]) {
      clustered.push(lastKnot);
    }

    // Normalize and enforce minimum segment duration after rounding
    const knots: number[] = [];
    for (let i = 0; i < clustered.length; i++) {
      const rounded = Number(clamp(clustered[i], 0, durationSec).toFixed(2));
      if (knots.length === 0) {
        knots.push(rounded);
      } else if (rounded - knots[knots.length - 1] >= minClipDur) {
        knots.push(rounded);
      } else if (i === clustered.length - 1) {
        const clampedEnd = Number(
          clamp(Math.max(knots[knots.length - 1] + minClipDur, rounded), 0, durationSec).toFixed(2)
        );
        if (clampedEnd > knots[knots.length - 1] + 0.01) {
          knots.push(clampedEnd);
        }
      }
    }

    if (knots.length < 2) {
      return { clips: [], activeKeys, rawSampleCount, keyframeCount: knots.length };
    }

    // 3. Emit unified multi-channel ramp+holdAfter clips across consecutive knots
    const clips: TimelineClip[] = [];
    for (let i = 0; i < knots.length - 1; i++) {
      const startSec = knots[i];
      const endSec = knots[i + 1];
      if (endSec <= startSec + 0.01) continue;

      const params: Partial<Record<keyof RigParams, number>> = {};
      for (let ki = 0; ki < activeKeys.length; ki++) {
        const key = activeKeys[ki];
        const meta = PARAM_META[key];
        const baseVal =
          options.baseParams?.[key] ?? this.baseline[key] ?? meta.defaultVal;
        const sampled = this.sampleChannelAtTime(key, endSec, baseVal);
        params[key] = Number(sampled.toFixed(3));
      }

      clips.push({
        id: uid('clip'),
        label: `Puppet #${clips.length + 1}`,
        color: '#7C3AED',
        startSec,
        endSec,
        curve: 'ramp',
        holdAfter: true,
        params,
      });
    }

    return {
      clips,
      activeKeys,
      rawSampleCount,
      keyframeCount: knots.length,
    };
  }
}

export function createPuppetTrack(clips: TimelineClip[], trackIndex = 1): TimelineTrack {
  return {
    id: uid('trk'),
    name: trackIndex > 1 ? `Puppet Take ${trackIndex}` : 'Puppet Motion',
    muted: false,
    color: '#7C3AED',
    clips,
  };
}
