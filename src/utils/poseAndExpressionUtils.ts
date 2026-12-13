import type { CustomRigPin, PartRole, RigParams, RigPart } from '../types/rig';
import { DEFAULT_RIG_PARAMS } from '../engine/presets';
import {
  PARAM_META,
  type ClipCurve,
  type TimelineClip,
  type TimelineMarker,
  type TimelineProject,
  type TimelineTrack,
  type TimelineWorkArea,
} from '../engine/timelineEngine';

const CUSTOM_EXPRESSIONS_STORAGE_KEY = 'komarig_custom_expressions_v1';

const ALL_PARAM_KEYS = Object.keys(PARAM_META) as Array<keyof RigParams>;

const CORE_FALLBACK_KEYS: ReadonlyArray<keyof RigParams> = [
  'angleX',
  'angleY',
  'angleZ',
  'eyeLOpen',
  'eyeROpen',
  'mouthOpenY',
  'browY',
  'cheekBlush',
];

const SIGN_FLIP_KEYS: ReadonlyArray<keyof RigParams> = [
  'angleX',
  'angleZ',
  'eyeBallX',
  'mouthX',
  'bodyAngleX',
  'bodyAngleZ',
  'hipSwayX',
  'hipTiltZ',
  'camPanX',
];

const PAIRED_ROLE_OPPOSITES: Partial<Record<PartRole, PartRole>> = {
  eye_l: 'eye_r',
  eye_r: 'eye_l',
  eye_l_pupil: 'eye_r_pupil',
  eye_r_pupil: 'eye_l_pupil',
  twin_tail_l: 'twin_tail_r',
  twin_tail_r: 'twin_tail_l',
  sidelock_l: 'sidelock_r',
  sidelock_r: 'sidelock_l',
  arm_l: 'arm_r',
  arm_r: 'arm_l',
};

const SYMMETRICAL_ROLES = new Set<PartRole>(['body', 'head_base']);

const VALID_CLIP_CURVES = new Set<ClipCurve>(['peak', 'ramp', 'bounce', 'hold']);

export interface CustomExpressionSlot {
  slot: number;
  name: string;
  params: Partial<RigParams>;
  variantSelections?: Record<string, string | null>;
  updatedAt: number;
}

export interface PoseClipboardPayload {
  schema: 'komarig-pose/v1';
  params: Partial<RigParams>;
  variantSelections?: Record<string, string | null>;
}

function clampParam(key: keyof RigParams, value: number): number {
  const meta = PARAM_META[key];
  if (!Number.isFinite(value)) return meta.defaultVal;
  if (value < meta.min) return meta.min;
  if (value > meta.max) return meta.max;
  return value === 0 ? 0 : value;
}

function sanitizePartialParams(raw: unknown): Partial<RigParams> {
  const result: Partial<RigParams> = {};
  if (!raw || typeof raw !== 'object') return result;
  const record = raw as Record<string, unknown>;
  for (let i = 0; i < ALL_PARAM_KEYS.length; i++) {
    const key = ALL_PARAM_KEYS[i];
    const val = record[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      result[key] = clampParam(key, val);
    }
  }
  return result;
}

function sanitizeVariantSelections(raw: unknown): Record<string, string | null> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string | null> = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' || v === null) {
      out[k] = v;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

export function loadCustomExpressions(): CustomExpressionSlot[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_EXPRESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const bySlot = new Map<number, CustomExpressionSlot>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const slot = typeof rec.slot === 'number' ? Math.trunc(rec.slot) : NaN;
      if (!Number.isInteger(slot) || slot < 1 || slot > 9) continue;

      const name =
        typeof rec.name === 'string' && rec.name.trim().length > 0
          ? rec.name.trim()
          : `Preset ${slot}`;
      const params = sanitizePartialParams(rec.params);
      const variantSelections = sanitizeVariantSelections(rec.variantSelections);
      const updatedAt =
        typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt)
          ? rec.updatedAt
          : Date.now();

      const entry: CustomExpressionSlot = {
        slot,
        name,
        params,
        updatedAt,
      };
      if (variantSelections) {
        entry.variantSelections = variantSelections;
      }
      bySlot.set(slot, entry);
    }

    return Array.from(bySlot.values()).sort((a, b) => a.slot - b.slot);
  } catch {
    return [];
  }
}

export function saveCustomExpressions(slots: CustomExpressionSlot[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const bySlot = new Map<number, CustomExpressionSlot>();
    for (const item of slots) {
      if (!item || !Number.isInteger(item.slot) || item.slot < 1 || item.slot > 9) continue;
      const cleaned: CustomExpressionSlot = {
        slot: item.slot,
        name: item.name.trim() || `Preset ${item.slot}`,
        params: sanitizePartialParams(item.params),
        updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : Date.now(),
      };
      const variants = sanitizeVariantSelections(item.variantSelections);
      if (variants) {
        cleaned.variantSelections = variants;
      }
      bySlot.set(item.slot, cleaned);
    }
    const sorted = Array.from(bySlot.values()).sort((a, b) => a.slot - b.slot);
    localStorage.setItem(CUSTOM_EXPRESSIONS_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function extractModifiedParams(params: RigParams): Partial<RigParams> {
  const modified: Partial<RigParams> = {};
  let count = 0;

  for (let i = 0; i < ALL_PARAM_KEYS.length; i++) {
    const key = ALL_PARAM_KEYS[i];
    const current = params[key];
    if (typeof current !== 'number' || !Number.isFinite(current)) continue;
    const def = DEFAULT_RIG_PARAMS[key] ?? PARAM_META[key].defaultVal;
    if (Math.abs(current - def) > 0.005) {
      modified[key] = clampParam(key, current);
      count++;
    }
  }

  if (count > 0) return modified;

  const fallback: Partial<RigParams> = {};
  for (let i = 0; i < CORE_FALLBACK_KEYS.length; i++) {
    const key = CORE_FALLBACK_KEYS[i];
    const val = params[key] ?? DEFAULT_RIG_PARAMS[key] ?? PARAM_META[key].defaultVal;
    fallback[key] = clampParam(key, val);
  }
  return fallback;
}

export function mirrorRigParams(params: RigParams): RigParams {
  const next: RigParams = { ...DEFAULT_RIG_PARAMS, ...params };

  for (let i = 0; i < ALL_PARAM_KEYS.length; i++) {
    const key = ALL_PARAM_KEYS[i];
    const val = next[key];
    if (typeof val === 'number') {
      next[key] = clampParam(key, val);
    }
  }

  for (let i = 0; i < SIGN_FLIP_KEYS.length; i++) {
    const key = SIGN_FLIP_KEYS[i];
    const rawVal = params[key] ?? DEFAULT_RIG_PARAMS[key] ?? PARAM_META[key].defaultVal;
    const flipped = rawVal === 0 ? 0 : -rawVal;
    next[key] = clampParam(key, flipped);
  }

  const origEyeL = params.eyeLOpen ?? DEFAULT_RIG_PARAMS.eyeLOpen;
  const origEyeR = params.eyeROpen ?? DEFAULT_RIG_PARAMS.eyeROpen;
  next.eyeLOpen = clampParam('eyeLOpen', origEyeR);
  next.eyeROpen = clampParam('eyeROpen', origEyeL);

  const origBrowL = params.browL ?? 0;
  const origBrowR = params.browR ?? 0;
  next.browL = clampParam('browL', origBrowR);
  next.browR = clampParam('browR', origBrowL);

  return next;
}

/**
 * Attempts to flip L/R directional markers in a label/part name.
 * Returns null if no recognizable directional marker was found.
 */
function flipDirectionalLabel(label: string): string | null {
  const pattern =
    /(_[LR](?=$|[^A-Za-z0-9])|\s[LR](?=$|[^A-Za-z0-9])|\([LR]\)|Trái|Phải|trái|phải|\bLeft\b|\bRight\b|\bleft\b|\bright\b|\bLEFT\b|\bRIGHT\b|左|右)/g;

  let changed = false;
  const replaced = label.replace(pattern, (token) => {
    changed = true;
    switch (token) {
      case '_L':
        return '_R';
      case '_R':
        return '_L';
      case '(L)':
        return '(R)';
      case '(R)':
        return '(L)';
      case 'Trái':
        return 'Phải';
      case 'Phải':
        return 'Trái';
      case 'trái':
        return 'phải';
      case 'phải':
        return 'trái';
      case 'Left':
        return 'Right';
      case 'Right':
        return 'Left';
      case 'left':
        return 'right';
      case 'right':
        return 'left';
      case 'LEFT':
        return 'RIGHT';
      case 'RIGHT':
        return 'LEFT';
      case '左':
        return '右';
      case '右':
        return '左';
      default:
        if (token.length === 2 && (token[1] === 'L' || token[1] === 'R')) {
          return token[0] + (token[1] === 'L' ? 'R' : 'L');
        }
        changed = false;
        return token;
    }
  });

  return changed ? replaced : null;
}

function makeUniquePinId(existingPins: CustomRigPin[]): string {
  const existingIds = new Set(existingPins.map((p) => p.id));
  let candidate =
    'pin_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  while (existingIds.has(candidate)) {
    candidate =
      'pin_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }
  return candidate;
}

function makeUniquePinName(baseName: string, existingPins: CustomRigPin[]): string {
  const existingNames = new Set(existingPins.map((p) => p.name));
  if (!existingNames.has(baseName)) return baseName;
  let index = 2;
  while (existingNames.has(`${baseName} (${index})`)) {
    index++;
  }
  return `${baseName} (${index})`;
}

export function mirrorCustomPin(
  pin: CustomRigPin,
  allParts: RigPart[],
  existingPins: CustomRigPin[]
): CustomRigPin {
  const flippedLabel = flipDirectionalLabel(pin.name);
  const baseName = flippedLabel !== null ? flippedLabel : `${pin.name} (ĐX)`;
  const finalName = makeUniquePinName(baseName, existingPins);

  const mirroredPartIds: string[] = [];
  const seenPartIds = new Set<string>();

  if (pin.partIds.length > 0) {
    const partById = new Map<string, RigPart>();
    for (let i = 0; i < allParts.length; i++) {
      partById.set(allParts[i].id, allParts[i]);
    }

    for (let i = 0; i < pin.partIds.length; i++) {
      const part = partById.get(pin.partIds[i]);
      if (!part) continue;

      const oppositeRole = PAIRED_ROLE_OPPOSITES[part.role];
      let targetPart: RigPart | undefined;

      if (oppositeRole) {
        const expectedName = flipDirectionalLabel(part.name);
        if (expectedName) {
          const lowerExpected = expectedName.toLowerCase();
          targetPart = allParts.find(
            (p) => p.role === oppositeRole && p.name.toLowerCase() === lowerExpected
          );
        }
        if (!targetPart) {
          targetPart = allParts.find((p) => p.role === oppositeRole);
        }
      } else {
        const expectedName = flipDirectionalLabel(part.name);
        if (expectedName) {
          const lowerExpected = expectedName.toLowerCase();
          targetPart = allParts.find(
            (p) => p.id !== part.id && p.name.toLowerCase() === lowerExpected
          );
        }
        if (!targetPart && SYMMETRICAL_ROLES.has(part.role)) {
          targetPart = part;
        }
      }

      if (targetPart && !seenPartIds.has(targetPart.id)) {
        seenPartIds.add(targetPart.id);
        mirroredPartIds.push(targetPart.id);
      }
    }
  }

  return {
    id: makeUniquePinId(existingPins),
    name: finalName,
    x: Number(Math.max(0.02, Math.min(0.98, 1 - pin.x)).toFixed(4)),
    y: pin.y,
    radius: pin.radius,
    partIds: mirroredPartIds,
    dx: pin.dx === 0 ? 0 : -pin.dx,
    dy: pin.dy,
    rotDeg: pin.rotDeg === 0 ? 0 : -pin.rotDeg,
    spring: pin.spring ?? 0,
  };
}

export function serializePoseClipboard(
  params: RigParams,
  variantSelections?: Record<string, string | null>
): string {
  const sanitizedParams: Partial<RigParams> = {};
  for (let i = 0; i < ALL_PARAM_KEYS.length; i++) {
    const key = ALL_PARAM_KEYS[i];
    const val = params[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      sanitizedParams[key] = clampParam(key, val);
    }
  }

  const payload: PoseClipboardPayload = {
    schema: 'komarig-pose/v1',
    params: sanitizedParams,
  };
  const cleanVariants = sanitizeVariantSelections(variantSelections);
  if (cleanVariants) {
    payload.variantSelections = cleanVariants;
  }

  return JSON.stringify(payload, null, 2);
}

export function parsePoseClipboard(raw: string): PoseClipboardPayload | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const rec = parsed as Record<string, unknown>;
    if (rec.schema !== 'komarig-pose/v1') return null;
    if (!rec.params || typeof rec.params !== 'object' || Array.isArray(rec.params)) {
      return null;
    }

    const params = sanitizePartialParams(rec.params);
    if (Object.keys(params).length === 0) return null;

    const payload: PoseClipboardPayload = {
      schema: 'komarig-pose/v1',
      params,
    };
    const variants = sanitizeVariantSelections(rec.variantSelections);
    if (variants) {
      payload.variantSelections = variants;
    }
    return payload;
  } catch {
    return null;
  }
}

export function serializeTimelineClipboard(project: TimelineProject): string {
  return JSON.stringify(
    {
      schema: 'komarig-timeline/v1',
      project,
    },
    null,
    2
  );
}

function sanitizeClip(raw: unknown, fallbackIndex: number): TimelineClip | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;

  const rawStart = typeof rec.startSec === 'number' && Number.isFinite(rec.startSec) ? rec.startSec : 0;
  const rawEnd = typeof rec.endSec === 'number' && Number.isFinite(rec.endSec) ? rec.endSec : rawStart + 1;
  const startSec = Math.max(0, rawStart);
  const endSec = Math.max(startSec + 0.05, rawEnd);

  const curve: ClipCurve =
    typeof rec.curve === 'string' && VALID_CLIP_CURVES.has(rec.curve as ClipCurve)
      ? (rec.curve as ClipCurve)
      : 'peak';

  const clip: TimelineClip = {
    id:
      typeof rec.id === 'string' && rec.id.trim().length > 0
        ? rec.id
        : `clip_${Date.now().toString(36)}_${fallbackIndex}`,
    label: typeof rec.label === 'string' && rec.label.length > 0 ? rec.label : 'Clip',
    color: typeof rec.color === 'string' && rec.color.length > 0 ? rec.color : '#6366f1',
    startSec,
    endSec,
    curve,
    params: sanitizePartialParams(rec.params),
  };

  if (typeof rec.peakPos === 'number' && Number.isFinite(rec.peakPos)) {
    clip.peakPos = Math.max(0.15, Math.min(0.85, rec.peakPos));
  }
  if (typeof rec.holdAfter === 'boolean') {
    clip.holdAfter = rec.holdAfter;
  }
  if (rec.visibility && typeof rec.visibility === 'object' && !Array.isArray(rec.visibility)) {
    const vis: Record<string, boolean> = {};
    let hasVis = false;
    for (const [k, v] of Object.entries(rec.visibility as Record<string, unknown>)) {
      if (typeof v === 'boolean') {
        vis[k] = v;
        hasVis = true;
      }
    }
    if (hasVis) clip.visibility = vis;
  }

  return clip;
}

function sanitizeTrack(raw: unknown, fallbackIndex: number): TimelineTrack | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (!Array.isArray(rec.clips)) return null;

  const clips: TimelineClip[] = [];
  for (let i = 0; i < rec.clips.length; i++) {
    const clip = sanitizeClip(rec.clips[i], i);
    if (clip) clips.push(clip);
  }

  const track: TimelineTrack = {
    id:
      typeof rec.id === 'string' && rec.id.trim().length > 0
        ? rec.id
        : `trk_${Date.now().toString(36)}_${fallbackIndex}`,
    name: typeof rec.name === 'string' && rec.name.length > 0 ? rec.name : `Track ${fallbackIndex + 1}`,
    muted: Boolean(rec.muted),
    clips,
  };

  if (typeof rec.solo === 'boolean') track.solo = rec.solo;
  if (typeof rec.locked === 'boolean') track.locked = rec.locked;
  if (typeof rec.color === 'string' && rec.color.length > 0) track.color = rec.color;

  return track;
}

function sanitizeMarkers(raw: unknown): TimelineMarker[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const markers: TimelineMarker[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.timeSec !== 'number' || !Number.isFinite(rec.timeSec)) continue;
    const marker: TimelineMarker = {
      id:
        typeof rec.id === 'string' && rec.id.trim().length > 0
          ? rec.id
          : `m_${Date.now().toString(36)}_${i}`,
      timeSec: Math.max(0, rec.timeSec),
      label: typeof rec.label === 'string' ? rec.label : `M${i + 1}`,
    };
    if (typeof rec.color === 'string' && rec.color.length > 0) marker.color = rec.color;
    markers.push(marker);
  }
  return markers.length > 0 ? markers : undefined;
}

function sanitizeWorkArea(raw: unknown, durationSec: number): TimelineWorkArea | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  if (
    typeof rec.startSec !== 'number' ||
    !Number.isFinite(rec.startSec) ||
    typeof rec.endSec !== 'number' ||
    !Number.isFinite(rec.endSec)
  ) {
    return undefined;
  }
  const startSec = Math.max(0, Math.min(durationSec, rec.startSec));
  const endSec = Math.max(startSec, Math.min(durationSec, rec.endSec));
  return {
    startSec,
    endSec,
    enabled: Boolean(rec.enabled),
  };
}

export function parseTimelineClipboard(raw: string): TimelineProject | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const rec = parsed as Record<string, unknown>;

    let candidate: unknown = null;
    if (rec.schema === 'komarig-timeline/v1') {
      candidate = rec.project;
    } else if (rec.version === 1 && Array.isArray(rec.tracks)) {
      candidate = rec;
    }

    if (!candidate || typeof candidate !== 'object') return null;
    const proj = candidate as Record<string, unknown>;
    if (proj.version !== 1 || !Array.isArray(proj.tracks)) return null;

    const rawDuration =
      typeof proj.durationSec === 'number' && Number.isFinite(proj.durationSec)
        ? proj.durationSec
        : 10;
    const durationSec = Math.max(1, Math.min(300, rawDuration));

    const tracks: TimelineTrack[] = [];
    for (let i = 0; i < proj.tracks.length; i++) {
      const track = sanitizeTrack(proj.tracks[i], i);
      if (track) tracks.push(track);
    }

    const result: TimelineProject = {
      version: 1,
      durationSec,
      tracks,
    };

    const markers = sanitizeMarkers(proj.markers);
    if (markers) result.markers = markers;

    const workArea = sanitizeWorkArea(proj.workArea, durationSec);
    if (workArea) result.workArea = workArea;

    return result;
  } catch {
    return null;
  }
}
