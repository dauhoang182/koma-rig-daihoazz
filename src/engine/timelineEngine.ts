import type { CustomRigPin, RigParams } from '../types/rig';
import { DEFAULT_RIG_PARAMS } from './presets';

export type ClipCurve = 'peak' | 'ramp' | 'bounce' | 'hold';

export interface PinOffsetOverride {
  dx?: number;
  dy?: number;
  rotDeg?: number;
}

export interface TimelineClip {
  id: string;
  label: string;
  color: string;
  startSec: number;
  endSec: number;
  curve: ClipCurve;
  peakPos?: number; // 0.15..0.85 (default 0.5 for peak, 0.45 for bounce)
  holdAfter?: boolean; // for ramp curve (default true for V2 compat; false releases after endSec)
  bezier?: [number, number, number, number]; // Optional cubic-Bezier [x1, y1, x2, y2] easing
  params: Partial<RigParams>;
  visibility?: Record<string, boolean>; // Optional part visibility override during [startSec..endSec]
  pinOffsets?: Record<string, PinOffsetOverride>; // Optional Custom Rig Pin offsets weighted by clip curve
  zOverrides?: Record<string, number>; // Optional keyframable draw-order offset per partId
}

export interface TimelineMarker {
  id: string;
  timeSec: number;
  label: string;
  color?: string;
}

export interface TimelineWorkArea {
  startSec: number;
  endSec: number;
  enabled: boolean;
}

export type TrackBlendMode = 'replace' | 'additive' | 'multiply';

export interface TimelineTrack {
  id: string;
  name: string;
  muted: boolean;
  solo?: boolean;
  locked?: boolean;
  blendMode?: TrackBlendMode;
  color?: string;
  clips: TimelineClip[];
}

export interface TimelineProject {
  version: 1;
  durationSec: number;
  tracks: TimelineTrack[];
  markers?: TimelineMarker[];
  workArea?: TimelineWorkArea;
  seed?: number; // V3.0 Sprint 3 deterministic RNG seed (default 1337)
}

export interface SavedTimelineMacro {
  id: string;
  name: string;
  clips: TimelineClip[];
}

export type ParamBlendMode = 'add' | 'max' | 'min' | 'set';

export interface ParamMeta {
  key: keyof RigParams;
  short: string;
  min: number;
  max: number;
  defaultVal: number;
  mode: ParamBlendMode;
}

export const PARAM_META: Record<keyof RigParams, ParamMeta> = {
  angleX:          { key: 'angleX',          short: 'AngleX',    min: -30,   max: 30,   defaultVal: 0,    mode: 'add' },
  angleY:          { key: 'angleY',          short: 'AngleY',    min: -30,   max: 30,   defaultVal: 0,    mode: 'add' },
  angleZ:          { key: 'angleZ',          short: 'AngleZ',    min: -30,   max: 30,   defaultVal: 0,    mode: 'add' },
  eyeLOpen:        { key: 'eyeLOpen',        short: 'EyeL',      min: 0,     max: 1,    defaultVal: 1,    mode: 'min' },
  eyeROpen:        { key: 'eyeROpen',        short: 'EyeR',      min: 0,     max: 1,    defaultVal: 1,    mode: 'min' },
  eyeWide:         { key: 'eyeWide',         short: 'EyeWide',   min: 0,     max: 1,    defaultVal: 0,    mode: 'max' },
  eyeSmile:        { key: 'eyeSmile',        short: 'EyeSmile',  min: 0,     max: 1,    defaultVal: 0,    mode: 'max' },
  eyeBallX:        { key: 'eyeBallX',        short: 'EyeBallX',  min: -1,    max: 1,    defaultVal: 0,    mode: 'add' },
  eyeBallY:        { key: 'eyeBallY',        short: 'EyeBallY',  min: -1,    max: 1,    defaultVal: 0,    mode: 'add' },
  pupilScale:      { key: 'pupilScale',      short: 'PupilSize', min: -0.35, max: 0.35, defaultVal: 0,    mode: 'add' },
  browY:           { key: 'browY',           short: 'BrowY',     min: -1,    max: 1,    defaultVal: 0,    mode: 'add' },
  browL:           { key: 'browL',           short: 'BrowL',     min: -1,    max: 1,    defaultVal: 0,    mode: 'add' },
  browR:           { key: 'browR',           short: 'BrowR',     min: -1,    max: 1,    defaultVal: 0,    mode: 'add' },
  browAngle:       { key: 'browAngle',       short: 'BrowTilt',  min: -1,    max: 1,    defaultVal: 0,    mode: 'add' },
  mouthOpenY:      { key: 'mouthOpenY',      short: 'MouthY',    min: 0,     max: 1,    defaultVal: 0,    mode: 'max' },
  mouthForm:       { key: 'mouthForm',       short: 'MouthForm', min: -1,    max: 1,    defaultVal: 0,    mode: 'add' },
  mouthX:          { key: 'mouthX',          short: 'MouthX',    min: -1,    max: 1,    defaultVal: 0,    mode: 'add' },
  noseY:           { key: 'noseY',           short: 'NoseY',     min: -1,    max: 1,    defaultVal: 0,    mode: 'add' },
  cheekBlush:      { key: 'cheekBlush',      short: 'Cheek',     min: 0,     max: 1,    defaultVal: 0.18, mode: 'max' },
  bodyAngleX:      { key: 'bodyAngleX',      short: 'BodyX',     min: -10,   max: 10,   defaultVal: 0,    mode: 'add' },
  bodyAngleY:      { key: 'bodyAngleY',      short: 'BodyY',     min: -10,   max: 10,   defaultVal: 0,    mode: 'add' },
  bodyAngleZ:      { key: 'bodyAngleZ',      short: 'BodyZ',     min: -10,   max: 10,   defaultVal: 0,    mode: 'add' },
  hipSwayX:        { key: 'hipSwayX',        short: 'HipX',      min: -10,   max: 10,   defaultVal: 0,    mode: 'add' },
  hipTiltZ:        { key: 'hipTiltZ',        short: 'HipZ',      min: -15,   max: 15,   defaultVal: 0,    mode: 'add' },
  breath:          { key: 'breath',          short: 'Breath',    min: 0,     max: 1,    defaultVal: 0,    mode: 'max' },
  physicsStrength: { key: 'physicsStrength', short: 'PhysGain',  min: 0,     max: 2,    defaultVal: 1,    mode: 'set' },
  bustPhysics:     { key: 'bustPhysics',     short: 'Bust',      min: 0,     max: 1,    defaultVal: 0.35, mode: 'set' },
  hairPhysics:     { key: 'hairPhysics',     short: 'HairPhys',  min: 0,     max: 1,    defaultVal: 0.65, mode: 'set' },
  wind:            { key: 'wind',            short: 'Wind',      min: 0,     max: 2,    defaultVal: 0.35, mode: 'max' },
  camZoom:         { key: 'camZoom',         short: 'CamZoom',   min: 0.6,   max: 2.2,  defaultVal: 1.0,  mode: 'add' },
  camPanX:         { key: 'camPanX',         short: 'CamPanX',   min: -0.4,  max: 0.4,  defaultVal: 0,    mode: 'add' },
  camPanY:         { key: 'camPanY',         short: 'CamPanY',   min: -0.4,  max: 0.4,  defaultVal: 0,    mode: 'add' },
  camShake:        { key: 'camShake',        short: 'CamShake',  min: 0,     max: 1,    defaultVal: 0,    mode: 'max' },
  fxRimLight:      { key: 'fxRimLight',      short: 'RimLight',  min: 0,     max: 1,    defaultVal: 0,    mode: 'max' },
  fxLineBoil:      { key: 'fxLineBoil',      short: 'LineBoil',  min: 0,     max: 1,    defaultVal: 0,    mode: 'max' },
  fxChromatic:     { key: 'fxChromatic',     short: 'ChromaFX',  min: 0,     max: 1,    defaultVal: 0,    mode: 'max' },
  fxImpact:        { key: 'fxImpact',        short: 'ImpactFX',  min: 0,     max: 1,    defaultVal: 0,    mode: 'max' },
  fxBloom:         { key: 'fxBloom',         short: 'BloomFX',   min: 0,     max: 1,    defaultVal: 0,    mode: 'max' },
  squashStretch:   { key: 'squashStretch',   short: 'Squash',    min: -1,    max: 1,    defaultVal: 0,    mode: 'add' },
  physicsMix:      { key: 'physicsMix',      short: 'PhysMix',   min: 0,     max: 1,    defaultVal: 1,    mode: 'set' },
};

const ALL_PARAM_KEYS = Object.keys(PARAM_META) as Array<keyof RigParams>;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export const BEZIER_PRESETS = {
  linear: [0, 0, 1, 1] as [number, number, number, number],
  easeInOut: [0.42, 0, 0.58, 1] as [number, number, number, number],
  snapOut: [0.16, 1, 0.3, 1] as [number, number, number, number],
  overshoot: [0.34, 1.56, 0.64, 1] as [number, number, number, number],
  anticipate: [0.36, -0.45, 0.66, 1] as [number, number, number, number],
} as const;

/**
 * Fast 0-GC cubic-Bezier evaluation y(t(u)) via 4-iteration Newton-Raphson.
 * Input u is clamped to [0, 1]; output y is unclamped to support anticipation (<0) and overshoot (>1).
 */
export function evalCubicBezierY(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  u: number
): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;

  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  let t = u;
  for (let i = 0; i < 4; i++) {
    const x = ((ax * t + bx) * t + cx) * t - u;
    const dx = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(dx) > 1e-5) {
      t -= x / dx;
    } else {
      t -= x * 0.5;
    }
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  return ((ay * t + by) * t + cy) * t;
}

export function evaluateClipWeight(clip: TimelineClip, timeSec: number): number {
  const dur = Math.max(0.02, clip.endSec - clip.startSec);
  if (timeSec < clip.startSec) return 0;

  if (clip.curve === 'ramp') {
    if (timeSec >= clip.endSec) return clip.holdAfter === false ? 0 : 1;
    const uRamp = (timeSec - clip.startSec) / dur;
    if (clip.bezier) {
      return evalCubicBezierY(clip.bezier[0], clip.bezier[1], clip.bezier[2], clip.bezier[3], uRamp);
    }
    return easeInOutCubic(uRamp);
  }

  if (clip.curve === 'hold') {
    return timeSec <= clip.endSec ? 1 : 0;
  }

  if (timeSec > clip.endSec) return 0;
  const u = (timeSec - clip.startSec) / dur;

  if (clip.curve === 'peak') {
    const p = clamp(clip.peakPos ?? 0.5, 0.15, 0.85);
    if (clip.bezier) {
      const bz = clip.bezier;
      return u <= p
        ? evalCubicBezierY(bz[0], bz[1], bz[2], bz[3], u / p)
        : Math.max(0, 1 - evalCubicBezierY(bz[0], bz[1], bz[2], bz[3], (u - p) / (1 - p)));
    }
    return u <= p
      ? Math.sin((u / p) * (Math.PI * 0.5))
      : Math.cos(((u - p) / (1 - p)) * (Math.PI * 0.5));
  }

  const apex = clamp(clip.peakPos ?? 0.45, 0.15, 0.85);
  if (u < apex) {
    if (clip.bezier) {
      return evalCubicBezierY(
        clip.bezier[0],
        clip.bezier[1],
        clip.bezier[2],
        clip.bezier[3],
        u / apex
      );
    }
    return easeOutBack(u / apex);
  }
  const decay = (u - apex) / (1 - apex);
  if (clip.bezier) {
    return Math.max(
      0,
      1 -
        evalCubicBezierY(
          clip.bezier[0],
          clip.bezier[1],
          clip.bezier[2],
          clip.bezier[3],
          decay
        )
    );
  }
  return Math.max(0, 1 - easeInOutCubic(decay));
}

export function getActiveParamKeysAtTime(
  project: TimelineProject,
  timeSec: number
): Set<keyof RigParams> {
  const keys = new Set<keyof RigParams>();
  const hasSolo = project.tracks.some((t) => t.solo);
  for (const tr of project.tracks) {
    if (hasSolo ? !tr.solo : tr.muted) continue;
    for (const clip of tr.clips) {
      if (Math.abs(evaluateClipWeight(clip, timeSec)) > 0.005) {
        for (const k of Object.keys(clip.params) as Array<keyof RigParams>) {
          keys.add(k);
        }
      }
    }
  }
  return keys;
}

export function evaluateTimeline(
  project: TimelineProject,
  timeSec: number,
  baseParams: RigParams,
  target?: RigParams
): RigParams {
  const out: RigParams = target ?? { ...DEFAULT_RIG_PARAMS };

  for (let i = 0; i < ALL_PARAM_KEYS.length; i++) {
    const k = ALL_PARAM_KEYS[i];
    out[k] = baseParams[k] ?? PARAM_META[k].defaultVal;
  }

  let hasSolo = false;
  for (let ti = 0; ti < project.tracks.length; ti++) {
    if (project.tracks[ti].solo) {
      hasSolo = true;
      break;
    }
  }

  for (let ti = 0; ti < project.tracks.length; ti++) {
    const track = project.tracks[ti];
    if (hasSolo ? !track.solo : track.muted) continue;

    const blendMode = track.blendMode ?? 'replace';
    const clips = track.clips;
    for (let ci = 0; ci < clips.length; ci++) {
      const clip = clips[ci];
      let w = evaluateClipWeight(clip, timeSec);
      if (w <= 0.0005 && !clip.bezier) continue;
      if (Math.abs(w) <= 0.0005) continue;

      // Auto-crossfade when 2 clips on the SAME track overlap at timeSec
      if (timeSec >= clip.startSec && timeSec <= clip.endSec) {
        for (let cj = 0; cj < clips.length; cj++) {
          if (cj === ci) continue;
          const other = clips[cj];
          if (timeSec < other.startSec || timeSec > other.endSec) continue;

          const clipIsOutgoing =
            clip.startSec < other.startSec ||
            (clip.startSec === other.startSec && ci < cj);
          if (clipIsOutgoing && clip.endSec > other.startSec) {
            const xf = clamp(
              (timeSec - other.startSec) / Math.max(0.01, clip.endSec - other.startSec),
              0,
              1
            );
            const s = xf * xf * (3 - 2 * xf);
            w *= 1 - s;
          } else if (!clipIsOutgoing && other.endSec > clip.startSec) {
            const xf = clamp(
              (timeSec - clip.startSec) / Math.max(0.01, other.endSec - clip.startSec),
              0,
              1
            );
            const s = xf * xf * (3 - 2 * xf);
            w *= s;
          }
        }
        if (Math.abs(w) <= 0.0005) continue;
      }

      for (const k in clip.params) {
        const key = k as keyof RigParams;
        const clipVal = clip.params[key];
        if (clipVal === undefined) continue;
        const meta = PARAM_META[key];
        if (!meta) continue;
        const cur = out[key] ?? meta.defaultVal;
        const base = baseParams[key] ?? meta.defaultVal;

        if (blendMode === 'additive') {
          out[key] = clamp(cur + (clipVal - meta.defaultVal) * w, meta.min, meta.max);
        } else if (blendMode === 'multiply') {
          if (Math.abs(meta.defaultVal) < 0.001) {
            out[key] = clamp(cur * (1 + clipVal * w), meta.min, meta.max);
          } else {
            const factor = clipVal / meta.defaultVal;
            out[key] = clamp(cur * (1 + (factor - 1) * w), meta.min, meta.max);
          }
        } else if (clip.curve === 'ramp' || clip.curve === 'hold') {
          const rw = clip.bezier ? w : Math.min(1, w);
          out[key] = clamp(cur + (clipVal - cur) * rw, meta.min, meta.max);
        } else {
          if (meta.mode === 'add') {
            out[key] = clamp(cur + (clipVal - base) * w, meta.min, meta.max);
          } else if (meta.mode === 'max') {
            const peakVal = base + (clipVal - base) * Math.min(1.15, w);
            out[key] = clamp(Math.max(cur, peakVal), meta.min, meta.max);
          } else if (meta.mode === 'min') {
            const dipVal = base + (clipVal - base) * Math.min(1, w);
            out[key] = clamp(Math.min(cur, dipVal), meta.min, meta.max);
          } else {
            out[key] = clamp(cur + (clipVal - cur) * Math.min(1, w), meta.min, meta.max);
          }
        }
      }
    }
  }

  return out;
}

export function evaluateTimelineZOverrides(
  project: TimelineProject,
  timeSec: number
): Record<string, number> | null {
  let hasSolo = false;
  for (let ti = 0; ti < project.tracks.length; ti++) {
    if (project.tracks[ti].solo) {
      hasSolo = true;
      break;
    }
  }

  let overrides: Record<string, number> | null = null;
  for (let ti = 0; ti < project.tracks.length; ti++) {
    const track = project.tracks[ti];
    if (hasSolo ? !track.solo : track.muted) continue;
    const clips = track.clips;
    for (let ci = 0; ci < clips.length; ci++) {
      const clip = clips[ci];
      if (!clip.zOverrides) continue;
      if (Math.abs(evaluateClipWeight(clip, timeSec)) <= 0.0005) continue;
      if (!overrides) overrides = {};
      for (const partId in clip.zOverrides) {
        const zOff = clip.zOverrides[partId];
        if (zOff !== undefined) {
          overrides[partId] = (overrides[partId] ?? 0) + zOff;
        }
      }
    }
  }
  return overrides;
}

export function evaluateTimelineVisibility(
  project: TimelineProject,
  timeSec: number
): Record<string, boolean> | null {
  let hasSolo = false;
  for (let ti = 0; ti < project.tracks.length; ti++) {
    if (project.tracks[ti].solo) {
      hasSolo = true;
      break;
    }
  }
  let overrides: Record<string, boolean> | null = null;
  for (let ti = 0; ti < project.tracks.length; ti++) {
    const track = project.tracks[ti];
    if (hasSolo ? !track.solo : track.muted) continue;
    for (let ci = 0; ci < track.clips.length; ci++) {
      const clip = track.clips[ci];
      if (!clip.visibility) continue;
      if (timeSec >= clip.startSec && timeSec <= clip.endSec) {
        if (!overrides) overrides = {};
        Object.assign(overrides, clip.visibility);
      }
    }
  }
  return overrides;
}

export function evaluateTimelinePins(
  project: TimelineProject,
  timeSec: number,
  basePins: readonly CustomRigPin[] | undefined,
  outPool?: CustomRigPin[]
): CustomRigPin[] | undefined {
  if (!basePins || basePins.length === 0) return undefined;

  let hasSolo = false;
  for (let ti = 0; ti < project.tracks.length; ti++) {
    if (project.tracks[ti].solo) {
      hasSolo = true;
      break;
    }
  }

  let hasActivePinClip = false;
  for (let ti = 0; ti < project.tracks.length; ti++) {
    const track = project.tracks[ti];
    if (hasSolo ? !track.solo : track.muted) continue;
    const clips = track.clips;
    for (let ci = 0; ci < clips.length; ci++) {
      const clip = clips[ci];
      if (!clip.pinOffsets) continue;
      if (Math.abs(evaluateClipWeight(clip, timeSec)) > 0.0005) {
        hasActivePinClip = true;
        break;
      }
    }
    if (hasActivePinClip) break;
  }

  if (!hasActivePinClip) return undefined;

  const count = basePins.length;
  let out: CustomRigPin[];
  if (outPool) {
    out = outPool;
    if (out.length > count) {
      out.length = count;
    }
    for (let i = 0; i < count; i++) {
      const base = basePins[i];
      const slot = out[i];
      if (slot) {
        slot.id = base.id;
        slot.name = base.name;
        slot.x = base.x;
        slot.y = base.y;
        slot.radius = base.radius;
        slot.partIds = base.partIds;
        slot.dx = base.dx;
        slot.dy = base.dy;
        slot.rotDeg = base.rotDeg;
        slot.spring = base.spring;
        slot.parentPinId = base.parentPinId;
      } else {
        out[i] = { ...base };
      }
    }
  } else {
    out = new Array<CustomRigPin>(count);
    for (let i = 0; i < count; i++) {
      out[i] = { ...basePins[i] };
    }
  }

  for (let ti = 0; ti < project.tracks.length; ti++) {
    const track = project.tracks[ti];
    if (hasSolo ? !track.solo : track.muted) continue;
    const clips = track.clips;
    for (let ci = 0; ci < clips.length; ci++) {
      const clip = clips[ci];
      const pinOffsets = clip.pinOffsets;
      if (!pinOffsets) continue;
      const w = evaluateClipWeight(clip, timeSec);
      if (Math.abs(w) <= 0.0005) continue;

      for (let pi = 0; pi < count; pi++) {
        const pin = out[pi];
        const off = pinOffsets[pin.id];
        if (!off) continue;
        if (off.dx !== undefined) pin.dx += off.dx * w;
        if (off.dy !== undefined) pin.dy += off.dy * w;
        if (off.rotDeg !== undefined) pin.rotDeg += off.rotDeg * w;
      }
    }
  }

  for (let pi = 0; pi < count; pi++) {
    const pin = out[pi];
    pin.dx = clamp(pin.dx, -0.25, 0.25);
    pin.dy = clamp(pin.dy, -0.25, 0.25);
    pin.rotDeg = clamp(pin.rotDeg, -90, 90);
  }

  return out;
}

function clonePinOffsets(
  pinOffsets: Record<string, PinOffsetOverride> | undefined
): Record<string, PinOffsetOverride> | undefined {
  if (!pinOffsets) return undefined;
  const copy: Record<string, PinOffsetOverride> = {};
  for (const key of Object.keys(pinOffsets)) {
    copy[key] = { ...pinOffsets[key] };
  }
  return copy;
}

/**
 * Splits a clip cleanly into two clips at splitSec if splitSec leaves >= 0.06s on both halves.
 */
export function splitClipAtTime(clip: TimelineClip, splitSec: number): [TimelineClip, TimelineClip] | null {
  const s = Number(splitSec.toFixed(2));
  if (s <= clip.startSec + 0.06 || s >= clip.endSec - 0.06) return null;
  const left: TimelineClip = {
    ...clip,
    endSec: s,
    params: { ...clip.params },
    ...(clip.bezier ? { bezier: [...clip.bezier] as [number, number, number, number] } : {}),
    ...(clip.visibility ? { visibility: { ...clip.visibility } } : {}),
    ...(clip.pinOffsets ? { pinOffsets: clonePinOffsets(clip.pinOffsets) } : {}),
    ...(clip.zOverrides ? { zOverrides: { ...clip.zOverrides } } : {}),
  };
  const right: TimelineClip = {
    ...clip,
    id: uid('clip'),
    startSec: s,
    params: { ...clip.params },
    ...(clip.bezier ? { bezier: [...clip.bezier] as [number, number, number, number] } : {}),
    ...(clip.visibility ? { visibility: { ...clip.visibility } } : {}),
    ...(clip.pinOffsets ? { pinOffsets: clonePinOffsets(clip.pinOffsets) } : {}),
    ...(clip.zOverrides ? { zOverrides: { ...clip.zOverrides } } : {}),
  };
  return [left, right];
}

export function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyClip(startSec: number, durationSec = 0.6): TimelineClip {
  return {
    id: uid('clip'),
    label: 'Action',
    color: '#254EDB',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + durationSec).toFixed(2)),
    curve: 'peak',
    params: {},
  };
}

export function createVisibilityClip(
  startSec: number,
  partId: string,
  visible: boolean,
  label?: string,
  durationSec = 0.8
): TimelineClip {
  return {
    id: uid('vis'),
    label: label ?? (visible ? 'Show Part' : 'Hide Part'),
    color: '#0D9488',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + durationSec).toFixed(2)),
    curve: 'hold',
    params: {},
    visibility: { [partId]: visible },
  };
}

export function createPinClip(
  startSec: number,
  pinId: string,
  offset: PinOffsetOverride,
  label?: string,
  durationSec = 0.7
): TimelineClip {
  return {
    id: uid('pin'),
    label: label ?? 'Pin Motion',
    color: '#7C3AED',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + durationSec).toFixed(2)),
    curve: 'peak',
    params: {},
    pinOffsets: { [pinId]: { ...offset } },
  };
}

export function createPinChainClip(
  startSec: number,
  pinOffsets: Record<string, PinOffsetOverride>,
  label?: string,
  durationSec = 0.85
): TimelineClip {
  const cloned: Record<string, PinOffsetOverride> = {};
  for (const [id, off] of Object.entries(pinOffsets)) {
    cloned[id] = { ...off };
  }
  return {
    id: uid('pin'),
    label: label ?? 'Bone Chain Motion',
    color: '#7C3AED',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + durationSec).toFixed(2)),
    curve: 'peak',
    params: {},
    pinOffsets: cloned,
  };
}

export function createPopClip(startSec: number): TimelineClip {
  return {
    id: uid('pop'),
    label: 'Pop!',
    color: '#E85D2A',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + 0.42).toFixed(2)),
    curve: 'peak',
    params: {
      mouthOpenY: 1.0,
      mouthForm: -0.32,
      angleY: 7.5,
      angleZ: 4.0,
      bodyAngleY: 3.5,
      cheekBlush: 0.46,
    },
  };
}

export function createBlinkClip(startSec: number): TimelineClip {
  return {
    id: uid('blink'),
    label: 'Blink',
    color: '#0D9488',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + 0.22).toFixed(2)),
    curve: 'peak',
    params: {
      eyeLOpen: 0,
      eyeROpen: 0,
    },
  };
}

export function createHeadSwayClip(startSec: number): TimelineClip {
  return {
    id: uid('sway'),
    label: 'Head Sway',
    color: '#4F46E5',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + 1.1).toFixed(2)),
    curve: 'peak',
    params: {
      angleX: 14,
      angleZ: 7,
      bodyAngleZ: 3.5,
      eyeBallX: 0.35,
    },
  };
}

export function createWinkClip(startSec: number): TimelineClip {
  return {
    id: uid('wink'),
    label: 'Wink L',
    color: '#0891B2',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + 0.55).toFixed(2)),
    curve: 'peak',
    params: {
      eyeLOpen: 0,
      eyeSmile: 0.75,
      angleZ: 6.5,
      mouthForm: 0.55,
      cheekBlush: 0.42,
    },
  };
}

export function createNodClip(startSec: number): TimelineClip {
  return {
    id: uid('nod'),
    label: 'Nod',
    color: '#7C3AED',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + 0.45).toFixed(2)),
    curve: 'bounce',
    params: {
      angleY: -12,
      bodyAngleY: -4.5,
    },
  };
}

export function createHappyBounceClip(startSec: number): TimelineClip {
  return {
    id: uid('happy'),
    label: 'Happy',
    color: '#DB2777',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + 0.7).toFixed(2)),
    curve: 'bounce',
    params: {
      bodyAngleY: 6.5,
      angleY: 6,
      eyeSmile: 0.85,
      mouthOpenY: 0.65,
      mouthForm: 0.65,
      cheekBlush: 0.62,
    },
  };
}

export function createWindGustClip(startSec: number): TimelineClip {
  return {
    id: uid('wind'),
    label: 'Wind Gust',
    color: '#059669',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + 1.3).toFixed(2)),
    curve: 'peak',
    params: {
      wind: 1.75,
      angleZ: -5,
      bodyAngleX: 2.5,
    },
  };
}

export function createHipSwayClips(startSec: number): TimelineClip[] {
  return [
    {
      id: uid('hipL'),
      label: 'Hip L',
      color: '#D97706',
      startSec: Number(startSec.toFixed(2)),
      endSec: Number((startSec + 0.55).toFixed(2)),
      curve: 'peak',
      params: {
        hipSwayX: -7.5,
        hipTiltZ: -9.0,
        bodyAngleY: -2.2,
        angleZ: 4.5,
      },
    },
    {
      id: uid('hipR'),
      label: 'Hip R',
      color: '#EA580C',
      startSec: Number((startSec + 0.52).toFixed(2)),
      endSec: Number((startSec + 1.07).toFixed(2)),
      curve: 'peak',
      params: {
        hipSwayX: 7.5,
        hipTiltZ: 9.0,
        bodyAngleY: -2.2,
        angleZ: -4.5,
      },
    },
  ];
}

export function createZoomPopClip(startSec: number): TimelineClip {
  return {
    id: uid('zpop'),
    label: 'Zoom Pop',
    color: '#0284C7',
    startSec: Number(startSec.toFixed(2)),
    endSec: Number((startSec + 0.5).toFixed(2)),
    curve: 'bounce',
    params: {
      camZoom: 1.18,
      camShake: 0.35,
      mouthOpenY: 1.0,
      eyeWide: 0.5,
    },
  };
}

export function createDefaultTimeline(): TimelineProject {
  return {
    version: 1,
    durationSec: 3.0,
    tracks: [
      {
        id: 'track_body',
        name: 'Head & Body',
        muted: false,
        clips: [createHeadSwayClip(0.25)],
      },
      {
        id: 'track_mouth',
        name: 'Mouth / Pop',
        muted: false,
        clips: [createPopClip(0.6)],
      },
      {
        id: 'track_eyes',
        name: 'Eyes & Face',
        muted: false,
        clips: [createBlinkClip(1.4)],
      },
    ],
  };
}

export function loadSavedTimeline(modelId: string): TimelineProject | null {
  try {
    const raw = localStorage.getItem(`komarig_timeline_v1_${modelId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TimelineProject;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.tracks) && parsed.durationSec > 0) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveTimelineToStorage(modelId: string, project: TimelineProject): void {
  try {
    localStorage.setItem(`komarig_timeline_v1_${modelId}`, JSON.stringify(project));
  } catch {
    // ignore quota errors
  }
}

export function loadTimelineMacros(): SavedTimelineMacro[] {
  try {
    const raw = localStorage.getItem('komarig_timeline_macros_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedTimelineMacro[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTimelineMacros(macros: SavedTimelineMacro[]): void {
  try {
    localStorage.setItem('komarig_timeline_macros_v1', JSON.stringify(macros.slice(0, 20)));
  } catch {
    // ignore
  }
}
