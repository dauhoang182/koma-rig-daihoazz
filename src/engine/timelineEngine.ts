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
  params: Partial<RigParams>;
  visibility?: Record<string, boolean>; // Optional part visibility override during [startSec..endSec]
  pinOffsets?: Record<string, PinOffsetOverride>; // Optional Custom Rig Pin offsets weighted by clip curve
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

export interface TimelineTrack {
  id: string;
  name: string;
  muted: boolean;
  solo?: boolean;
  locked?: boolean;
  color?: string;
  clips: TimelineClip[];
}

export interface TimelineProject {
  version: 1;
  durationSec: number;
  tracks: TimelineTrack[];
  markers?: TimelineMarker[];
  workArea?: TimelineWorkArea;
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

export function evaluateClipWeight(clip: TimelineClip, timeSec: number): number {
  const dur = Math.max(0.02, clip.endSec - clip.startSec);
  if (timeSec < clip.startSec) return 0;

  if (clip.curve === 'ramp') {
    if (timeSec >= clip.endSec) return clip.holdAfter === false ? 0 : 1;
    return easeInOutCubic((timeSec - clip.startSec) / dur);
  }

  if (clip.curve === 'hold') {
    return timeSec <= clip.endSec ? 1 : 0;
  }

  if (timeSec > clip.endSec) return 0;
  const u = (timeSec - clip.startSec) / dur;

  if (clip.curve === 'peak') {
    const p = clamp(clip.peakPos ?? 0.5, 0.15, 0.85);
    return u <= p
      ? Math.sin((u / p) * (Math.PI * 0.5))
      : Math.cos(((u - p) / (1 - p)) * (Math.PI * 0.5));
  }

  const apex = clamp(clip.peakPos ?? 0.45, 0.15, 0.85);
  if (u < apex) {
    return easeOutBack(u / apex);
  }
  const decay = (u - apex) / (1 - apex);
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
      if (evaluateClipWeight(clip, timeSec) > 0.005) {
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

    const clips = track.clips;
    for (let ci = 0; ci < clips.length; ci++) {
      const clip = clips[ci];
      const w = evaluateClipWeight(clip, timeSec);
      if (w <= 0.0005) continue;

      const entries = Object.keys(clip.params) as Array<keyof RigParams>;
      for (let ei = 0; ei < entries.length; ei++) {
        const key = entries[ei];
        const clipVal = clip.params[key];
        if (clipVal === undefined) continue;
        const meta = PARAM_META[key];
        if (!meta) continue;
        const cur = out[key] ?? meta.defaultVal;
        const base = baseParams[key] ?? meta.defaultVal;

        if (clip.curve === 'ramp' || clip.curve === 'hold') {
          out[key] = clamp(cur + (clipVal - cur) * Math.min(1, w), meta.min, meta.max);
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
      if (evaluateClipWeight(clip, timeSec) > 0.0005) {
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
      if (w <= 0.0005) continue;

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
    pin.dx = clamp(pin.dx, -0.15, 0.15);
    pin.dy = clamp(pin.dy, -0.15, 0.15);
    pin.rotDeg = clamp(pin.rotDeg, -45, 45);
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
    ...(clip.visibility ? { visibility: { ...clip.visibility } } : {}),
    ...(clip.pinOffsets ? { pinOffsets: clonePinOffsets(clip.pinOffsets) } : {}),
  };
  const right: TimelineClip = {
    ...clip,
    id: uid('clip'),
    startSec: s,
    params: { ...clip.params },
    ...(clip.visibility ? { visibility: { ...clip.visibility } } : {}),
    ...(clip.pinOffsets ? { pinOffsets: clonePinOffsets(clip.pinOffsets) } : {}),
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
