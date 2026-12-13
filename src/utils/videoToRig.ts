import type { RigParams } from '../types/rig';
import {
  PARAM_META,
  type PinOffsetOverride,
  type TimelineClip,
  type TimelineTrack,
  uid,
} from '../engine/timelineEngine';
import { rdpSimplifyPoints } from './puppetRecorder';

export interface MotionBlueprint {
  version: 1;
  name: string;
  durationSec: number;
  createdAt: number;
  clips: TimelineClip[];
}

export interface VideoToRigResult {
  blueprint: MotionBlueprint;
  track: TimelineTrack;
  sampledFrames: number;
}

type ExtractedChannel = 'angleX' | 'angleY' | 'bodyAngleY' | 'angleZ' | 'eyeLOpen' | 'eyeROpen';

interface FrameObservation {
  t: number;
  cx: number;
  cy: number;
  tiltRad: number;
  asym: number;
  eyeDarkRatio: number;
}

interface FrameRigSample {
  t: number;
  values: Record<ExtractedChannel, number>;
}

const SAMPLE_FPS = 12;
const MAX_ANALYSIS_SEC = 10;
const CANVAS_SIZE = 96;
const RDP_EPSILON = 0.045;
const KNOT_CLUSTER_SEC = 0.06;
const MIN_CLIP_DUR_SEC = 0.08;
const EXTRACTED_CHANNELS: ExtractedChannel[] = [
  'angleX',
  'angleY',
  'bodyAngleY',
  'angleZ',
  'eyeLOpen',
  'eyeROpen',
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clampParam(key: ExtractedChannel, value: number): number {
  const meta = PARAM_META[key];
  return clamp(value, meta.min, meta.max);
}

function wrapAngleDiff(rad: number): number {
  // Principal axis orientation has pi-periodicity (180deg symmetry)
  let d = rad;
  while (d > Math.PI * 0.5) d -= Math.PI;
  while (d < -Math.PI * 0.5) d += Math.PI;
  return d;
}

function waitForVideoEvent(
  video: HTMLVideoElement,
  eventName: 'loadeddata' | 'loadedmetadata' | 'seeked',
  timeoutMs = 4000
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      video.removeEventListener(eventName, onEvent);
      video.removeEventListener('error', onError);
      clearTimeout(timer);
    };
    const onEvent = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Không thể đọc dữ liệu video.'));
    };
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    }, timeoutMs);

    video.addEventListener(eventName, onEvent, { once: true });
    video.addEventListener('error', onError, { once: true });
  });
}

function analyzeFramePixels(data: Uint8ClampedArray, size: number): Omit<FrameObservation, 't'> {
  // Estimate backdrop color from outer 2px border
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgCount = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (x < 2 || x >= size - 2 || y < 2 || y >= size - 2) {
        const idx = (y * size + x) * 4;
        bgR += data[idx];
        bgG += data[idx + 1];
        bgB += data[idx + 2];
        bgCount++;
      }
    }
  }
  if (bgCount > 0) {
    bgR /= bgCount;
    bgG /= bgCount;
    bgB /= bgCount;
  }

  let sumW = 0;
  let sumWX = 0;
  let sumWY = 0;
  let sumWXX = 0;
  let sumWYY = 0;
  let sumWXY = 0;
  let sumHeadLuma = 0;

  // Focus head/upper-body region slightly more than far edges
  for (let y = 0; y < size; y++) {
    const ny = y / size;
    const headVerticalPrior = ny < 0.78 ? 1.0 : 0.35;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const idx = (y * size + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const bgDist = (Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB)) / 3;
      const isSkin =
        r > 75 &&
        g > 40 &&
        b > 25 &&
        r > g &&
        r > b &&
        r - Math.min(g, b) > 14;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      let w = 0;
      if (bgDist > 16 || isSkin) {
        const fgStrength = clamp(bgDist / 55, 0.25, 1.0);
        w = (isSkin ? 1.5 : 1.0) * fgStrength * headVerticalPrior;
      }

      if (w > 0) {
        sumW += w;
        sumWX += w * nx;
        sumWY += w * ny;
        sumWXX += w * nx * nx;
        sumWYY += w * ny * ny;
        sumWXY += w * nx * ny;
        sumHeadLuma += w * luma;
      }
    }
  }

  if (sumW <= 1e-4) {
    return { cx: 0.5, cy: 0.42, tiltRad: 0, asym: 0, eyeDarkRatio: 0.15 };
  }

  const cx = sumWX / sumW;
  const cy = sumWY / sumW;
  const cxx = Math.max(0, sumWXX / sumW - cx * cx);
  const cyy = Math.max(0, sumWYY / sumW - cy * cy);
  const cxy = sumWXY / sumW - cx * cy;
  const tiltRad = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  const meanHeadLuma = sumHeadLuma / sumW;

  // Horizontal asymmetry around centroid (yaw proxy) & upper-center eye-band dark ratio
  let leftWeight = 0;
  let rightWeight = 0;
  let eyeTotal = 0;
  let eyeDark = 0;

  const eyeMinX = Math.max(0, Math.floor((cx - 0.14) * size));
  const eyeMaxX = Math.min(size - 1, Math.ceil((cx + 0.14) * size));
  const eyeMinY = Math.max(0, Math.floor((cy - 0.11) * size));
  const eyeMaxY = Math.min(size - 1, Math.ceil((cy + 0.02) * size));
  const eyeDarkThresh = Math.min(115, Math.max(45, meanHeadLuma * 0.62));

  for (let y = eyeMinY; y <= eyeMaxY; y++) {
    for (let x = eyeMinX; x <= eyeMaxX; x++) {
      const idx = (y * size + x) * 4;
      const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      eyeTotal++;
      if (luma < eyeDarkThresh) {
        eyeDark++;
      }
      const nx = x / size;
      if (nx < cx) leftWeight += luma;
      else if (nx > cx) rightWeight += luma;
    }
  }

  const asym =
    leftWeight + rightWeight > 1
      ? (rightWeight - leftWeight) / (leftWeight + rightWeight)
      : 0;
  const eyeDarkRatio = eyeTotal > 0 ? eyeDark / eyeTotal : 0.15;

  return { cx, cy, tiltRad, asym, eyeDarkRatio };
}

function sampleChannelAtTime(
  samples: FrameRigSample[],
  key: ExtractedChannel,
  tSec: number
): number {
  if (samples.length === 0) return PARAM_META[key].defaultVal;
  if (tSec <= samples[0].t) return samples[0].values[key];
  const last = samples.length - 1;
  if (tSec >= samples[last].t) return samples[last].values[key];

  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= tSec) lo = mid;
    else hi = mid;
  }

  const span = samples[hi].t - samples[lo].t;
  const u = span > 1e-5 ? clamp((tSec - samples[lo].t) / span, 0, 1) : 0;
  const v = samples[lo].values[key] + (samples[hi].values[key] - samples[lo].values[key]) * u;
  return clampParam(key, v);
}

function compressSamplesToClips(samples: FrameRigSample[], durationSec: number): TimelineClip[] {
  if (samples.length < 2) return [];

  const tMin = samples[0].t;
  const tMax = samples[samples.length - 1].t;
  const tSpan = Math.max(1e-4, tMax - tMin);

  const allKnotTimes: number[] = [tMin, tMax];
  for (let ki = 0; ki < EXTRACTED_CHANNELS.length; ki++) {
    const key = EXTRACTED_CHANNELS[ki];
    const meta = PARAM_META[key];
    const range = Math.max(1e-6, meta.max - meta.min);
    const pts: Array<{ x: number; y: number }> = new Array(samples.length);
    for (let si = 0; si < samples.length; si++) {
      pts[si] = {
        x: clamp((samples[si].t - tMin) / tSpan, 0, 1),
        y: clamp((samples[si].values[key] - meta.min) / range, 0, 1),
      };
    }
    const simplified = rdpSimplifyPoints(pts, RDP_EPSILON);
    for (let pi = 0; pi < simplified.length; pi++) {
      allKnotTimes.push(clamp(tMin + simplified[pi].x * tSpan, 0, durationSec));
    }
  }

  allKnotTimes.sort((a, b) => a - b);
  const clustered: number[] = [allKnotTimes[0]];
  for (let i = 1; i < allKnotTimes.length - 1; i++) {
    if (allKnotTimes[i] - clustered[clustered.length - 1] >= KNOT_CLUSTER_SEC) {
      clustered.push(allKnotTimes[i]);
    }
  }
  const lastKnot = allKnotTimes[allKnotTimes.length - 1];
  if (lastKnot - clustered[clustered.length - 1] < MIN_CLIP_DUR_SEC && clustered.length > 1) {
    clustered[clustered.length - 1] = lastKnot;
  } else if (lastKnot > clustered[clustered.length - 1]) {
    clustered.push(lastKnot);
  }

  const knots: number[] = [];
  for (let i = 0; i < clustered.length; i++) {
    const rounded = Number(clamp(clustered[i], 0, durationSec).toFixed(2));
    if (knots.length === 0) {
      knots.push(rounded);
    } else if (rounded - knots[knots.length - 1] >= MIN_CLIP_DUR_SEC) {
      knots.push(rounded);
    } else if (i === clustered.length - 1) {
      const endVal = Number(
        clamp(Math.max(knots[knots.length - 1] + MIN_CLIP_DUR_SEC, rounded), 0, durationSec).toFixed(2)
      );
      if (endVal > knots[knots.length - 1] + 0.01) {
        knots.push(endVal);
      }
    }
  }

  const clips: TimelineClip[] = [];
  for (let i = 0; i < knots.length - 1; i++) {
    const startSec = knots[i];
    const endSec = knots[i + 1];
    if (endSec <= startSec + 0.01) continue;

    const params: Partial<RigParams> = {};
    for (let ki = 0; ki < EXTRACTED_CHANNELS.length; ki++) {
      const key = EXTRACTED_CHANNELS[ki];
      params[key] = Number(sampleChannelAtTime(samples, key, endSec).toFixed(3));
    }

    clips.push({
      id: uid('clip'),
      label: `V2R #${clips.length + 1}`,
      color: '#0284C7',
      startSec,
      endSec,
      curve: 'ramp',
      holdAfter: true,
      params,
    });
  }

  return clips;
}

export async function extractMotionBlueprintFromVideo(
  file: File,
  onProgress?: (pct: number) => void
): Promise<VideoToRigResult> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  try {
    if (video.readyState < 1) {
      await waitForVideoEvent(video, 'loadedmetadata', 6000);
    }
    if (video.readyState < 2) {
      await waitForVideoEvent(video, 'loadeddata', 6000);
    }

    const rawDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 3;
    const durationSec = Number(clamp(rawDuration, 0.25, MAX_ANALYSIS_SEC).toFixed(2));
    const totalFrames = Math.max(2, Math.floor(durationSec * SAMPLE_FPS) + 1);

    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ Canvas 2D để phân tích video.');
    }

    const observations: FrameObservation[] = [];
    for (let i = 0; i < totalFrames; i++) {
      const t = Math.min(durationSec, i / SAMPLE_FPS);
      if (i > 0 || Math.abs(video.currentTime - t) > 0.01) {
        const seekPromise = waitForVideoEvent(video, 'seeked', 2500);
        video.currentTime = t;
        await seekPromise;
      }

      ctx.drawImage(video, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
      const imageData = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE);
      const obs = analyzeFramePixels(imageData.data, CANVAS_SIZE);
      observations.push({ t, ...obs });

      onProgress?.(Math.min(99, Math.round(((i + 1) / totalFrames) * 95)));
    }

    const base = observations[0];
    // Use 75th-percentile eyeDarkRatio as open-eye reference so a blink on frame 0 won't break baseline
    const sortedEyeRatios = observations.map((o) => o.eyeDarkRatio).sort((a, b) => a - b);
    const refEyeRatio = Math.max(
      0.04,
      sortedEyeRatios[Math.floor(sortedEyeRatios.length * 0.75)] ?? base.eyeDarkRatio
    );

    const samples: FrameRigSample[] = observations.map((obs) => {
      const dx = obs.cx - base.cx;
      const dy = obs.cy - base.cy;
      const dAsym = obs.asym - base.asym;
      const dTiltDeg = wrapAngleDiff(obs.tiltRad - base.tiltRad) * (180 / Math.PI);

      const angleX = clampParam('angleX', dx * 150 + dAsym * 35);
      const angleY = clampParam('angleY', -dy * 155);
      const bodyAngleY = clampParam('bodyAngleY', -dy * 45);
      const angleZ = clampParam('angleZ', dTiltDeg * 1.15);

      const eyeDrop = (refEyeRatio - obs.eyeDarkRatio) / refEyeRatio;
      const eyeOpen = eyeDrop > 0.22 ? clampParam('eyeLOpen', 1 - (eyeDrop - 0.22) * 2.4) : 1;

      return {
        t: obs.t,
        values: {
          angleX,
          angleY,
          bodyAngleY,
          angleZ,
          eyeLOpen: eyeOpen,
          eyeROpen: eyeOpen,
        },
      };
    });

    const clips = compressSamplesToClips(samples, durationSec);
    const cleanName = file.name.replace(/\.[^.]+$/, '').trim() || 'Video Motion';
    const blueprint: MotionBlueprint = {
      version: 1,
      name: cleanName,
      durationSec,
      createdAt: Date.now(),
      clips,
    };

    const track: TimelineTrack = {
      id: uid('trk'),
      name: `Video-to-Rig: ${file.name}`,
      muted: false,
      color: '#0284C7',
      clips,
    };

    onProgress?.(100);
    return {
      blueprint,
      track,
      sampledFrames: observations.length,
    };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export function downloadMotionBlueprintJson(blueprint: MotionBlueprint): void {
  const safeName =
    blueprint.name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'motion-blueprint';
  const blob = new Blob([JSON.stringify(blueprint, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.motion-blueprint.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseMotionBlueprintJson(text: string): MotionBlueprint | null {
  try {
    const parsed = JSON.parse(text) as Partial<MotionBlueprint>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1 || !Array.isArray(parsed.clips)) {
      return null;
    }
    const durationSec =
      typeof parsed.durationSec === 'number' && Number.isFinite(parsed.durationSec) && parsed.durationSec > 0
        ? parsed.durationSec
        : Math.max(
            1,
            ...parsed.clips.map((c) => (typeof c?.endSec === 'number' && Number.isFinite(c.endSec) ? c.endSec : 0))
          );

    return {
      version: 1,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Motion Blueprint',
      durationSec,
      createdAt:
        typeof parsed.createdAt === 'number' && Number.isFinite(parsed.createdAt)
          ? parsed.createdAt
          : Date.now(),
      clips: parsed.clips,
    };
  } catch {
    return null;
  }
}

function clonePinOffsets(
  pinOffsets: Record<string, PinOffsetOverride> | undefined
): Record<string, PinOffsetOverride> | undefined {
  if (!pinOffsets) return undefined;
  const out: Record<string, PinOffsetOverride> = {};
  for (const key of Object.keys(pinOffsets)) {
    out[key] = { ...pinOffsets[key] };
  }
  return out;
}

export function createTrackFromBlueprint(blueprint: MotionBlueprint): TimelineTrack {
  const clonedClips: TimelineClip[] = blueprint.clips.map((clip) => ({
    ...clip,
    id: uid('clip'),
    params: { ...clip.params },
    ...(clip.bezier ? { bezier: [...clip.bezier] as [number, number, number, number] } : {}),
    ...(clip.visibility ? { visibility: { ...clip.visibility } } : {}),
    ...(clip.pinOffsets ? { pinOffsets: clonePinOffsets(clip.pinOffsets) } : {}),
    ...(clip.zOverrides ? { zOverrides: { ...clip.zOverrides } } : {}),
  }));

  return {
    id: uid('trk'),
    name: `Video-to-Rig: ${blueprint.name}`,
    muted: false,
    color: '#0284C7',
    clips: clonedClips,
  };
}
