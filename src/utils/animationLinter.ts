import type { AvatarModel, RigParams } from '../types/rig';
import { DEFAULT_RIG_PARAMS } from '../engine/presets';
import {
  evaluateTimeline,
  PARAM_META,
  type TimelineProject,
} from '../engine/timelineEngine';

export type LintSeverity = 'error' | 'warning' | 'info';

export type LintCode = 'loop-seam' | 'velocity-spike' | 'safe-frame' | 'orphan-ref';

export interface LintIssue {
  id: string;
  code: LintCode;
  severity: LintSeverity;
  title: string;
  detail: string;
  timeSec?: number;
  trackId?: string;
  clipId?: string;
}

export interface LintReport {
  issues: LintIssue[];
  errorCount: number;
  warningCount: number;
  checkedAt: number;
}

interface TimelineClipWithZOverrides {
  zOverrides?: Record<string, number>;
}

const PARAM_KEYS = Object.keys(PARAM_META) as Array<keyof RigParams>;
const LOOP_SEAM_THRESHOLD = 0.14;
const VELOCITY_SPIKE_THRESHOLD = 0.42;
const VELOCITY_DEDUPE_SEC = 0.2;
const MAX_VELOCITY_SPIKES = 6;
const SAFE_FRAME_DEDUPE_SEC = 0.5;
const MAX_SAFE_FRAME_WARNINGS = 3;

function formatSec(sec: number): string {
  return `${sec.toFixed(2)}s`;
}

export function lintTimelineProject(
  project: TimelineProject,
  model: AvatarModel,
  baseParams: RigParams
): LintReport {
  const issues: LintIssue[] = [];
  const durationSec = Math.max(0, project.durationSec || 0);

  // 1. Loop Seam Check
  const useWorkArea = Boolean(project.workArea?.enabled);
  const rawStart = useWorkArea ? (project.workArea?.startSec ?? 0) : 0;
  const rawEnd = useWorkArea ? (project.workArea?.endSec ?? durationSec) : durationSec;
  const workStart = Math.max(0, Math.min(rawStart, durationSec));
  const workEnd = Math.max(workStart, Math.min(rawEnd, durationSec));

  if (workEnd > workStart) {
    const startParams: RigParams = { ...DEFAULT_RIG_PARAMS };
    const endParams: RigParams = { ...DEFAULT_RIG_PARAMS };
    evaluateTimeline(project, workStart, baseParams, startParams);
    evaluateTimeline(project, workEnd, baseParams, endParams);

    const drifts: Array<{ label: string; pct: number }> = [];
    for (let i = 0; i < PARAM_KEYS.length; i++) {
      const key = PARAM_KEYS[i];
      const meta = PARAM_META[key];
      const range = meta.max - meta.min;
      if (range <= 0) continue;
      const vStart = startParams[key] ?? meta.defaultVal;
      const vEnd = endParams[key] ?? meta.defaultVal;
      const normDiff = Math.abs(vEnd - vStart) / range;
      if (normDiff > LOOP_SEAM_THRESHOLD) {
        drifts.push({ label: meta.short, pct: Math.round(normDiff * 100) });
      }
    }

    if (drifts.length > 0) {
      drifts.sort((a, b) => b.pct - a.pct);
      const topList = drifts
        .slice(0, 4)
        .map((d) => `${d.label} (${d.pct}%)`)
        .join(', ');
      const extra = drifts.length > 4 ? ` và ${drifts.length - 4} kênh khác` : '';
      issues.push({
        id: 'loop-seam-0',
        code: 'loop-seam',
        severity: 'warning',
        title: 'Điểm nối vòng lặp (Loop Seam) bị lệch',
        detail: `Giá trị tại ${formatSec(workStart)} và ${formatSec(workEnd)} chênh lệch >14%: ${topList}${extra}.`,
        timeSec: workEnd,
      });
    }
  }

  // 2. Velocity Spike & 3. Safe Frame Overflow (30fps sample across [0, durationSec])
  if (durationSec > 0) {
    const totalFrames = Math.max(1, Math.round(durationSec * 30));
    let prevParams: RigParams = { ...DEFAULT_RIG_PARAMS };
    let currParams: RigParams = { ...DEFAULT_RIG_PARAMS };
    evaluateTimeline(project, 0, baseParams, prevParams);

    let spikeCount = 0;
    let lastSpikeTime = -1;
    let safeFrameCount = 0;
    let lastSafeFrameTime = -1;

    const checkSafeFrame = (p: RigParams, t: number) => {
      if (safeFrameCount >= MAX_SAFE_FRAME_WARNINGS) return;
      if (lastSafeFrameTime >= 0 && t - lastSafeFrameTime < SAFE_FRAME_DEDUPE_SEC) return;

      const zoom = p.camZoom ?? 1;
      const panX = p.camPanX ?? 0;
      const panY = p.camPanY ?? 0;
      const panLimit = 0.24 / Math.max(0.7, zoom);

      const reasons: string[] = [];
      if (Math.abs(panX) > panLimit) reasons.push(`CamPanX=${panX.toFixed(2)}`);
      if (Math.abs(panY) > panLimit) reasons.push(`CamPanY=${panY.toFixed(2)}`);
      if (zoom > 1.85) reasons.push(`CamZoom=${zoom.toFixed(2)}x`);

      if (reasons.length > 0) {
        safeFrameCount++;
        lastSafeFrameTime = t;
        issues.push({
          id: `safe-frame-${safeFrameCount}`,
          code: 'safe-frame',
          severity: 'warning',
          title: 'Camera vượt khung an toàn (Safe Frame)',
          detail: `Tại ${formatSec(t)}, có nguy cơ cắt mép khung hình (${reasons.join(', ')}).`,
          timeSec: Number(t.toFixed(3)),
        });
      }
    };

    checkSafeFrame(prevParams, 0);

    for (let f = 1; f <= totalFrames; f++) {
      const t = Math.min(durationSec, f / 30);
      evaluateTimeline(project, t, baseParams, currParams);

      if (spikeCount < MAX_VELOCITY_SPIKES) {
        if (lastSpikeTime < 0 || t - lastSpikeTime >= VELOCITY_DEDUPE_SEC) {
          let worstChannel = '';
          let worstNormJump = 0;

          for (let i = 0; i < PARAM_KEYS.length; i++) {
            const key = PARAM_KEYS[i];
            if (key === 'eyeLOpen' || key === 'eyeROpen' || key === 'fxImpact') continue;
            const meta = PARAM_META[key];
            const range = meta.max - meta.min;
            if (range <= 0) continue;

            const vPrev = prevParams[key] ?? meta.defaultVal;
            const vCurr = currParams[key] ?? meta.defaultVal;
            const normJump = Math.abs(vCurr - vPrev) / range;
            if (normJump > VELOCITY_SPIKE_THRESHOLD && normJump > worstNormJump) {
              worstNormJump = normJump;
              worstChannel = meta.short;
            }
          }

          if (worstChannel) {
            spikeCount++;
            lastSpikeTime = t;
            issues.push({
              id: `velocity-spike-${spikeCount}`,
              code: 'velocity-spike',
              severity: 'warning',
              title: `Biến thiên đột ngột trên kênh ${worstChannel}`,
              detail: `Tại ${formatSec(t)}, kênh ${worstChannel} nhảy ${Math.round(worstNormJump * 100)}% biên độ trong 1/30s.`,
              timeSec: Number(t.toFixed(3)),
            });
          }
        }
      }

      checkSafeFrame(currParams, t);

      // Swap buffers to avoid per-frame allocations
      const tmp = prevParams;
      prevParams = currParams;
      currParams = tmp;
    }
  }

  // 4. Orphan Clip / Missing Part or Pin Check
  const partIds = new Set(model.parts.map((p) => p.id));
  const stickerIds = new Set((model.stickers ?? []).map((s) => s.id));
  const pinIds = new Set((model.customPins ?? []).map((pin) => pin.id));

  let orphanIdx = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.visibility) {
        for (const id of Object.keys(clip.visibility)) {
          if (!partIds.has(id) && !stickerIds.has(id)) {
            orphanIdx++;
            issues.push({
              id: `orphan-vis-${orphanIdx}`,
              code: 'orphan-ref',
              severity: 'error',
              title: 'Clip tham chiếu Part/Sticker không tồn tại',
              detail: `Track "${track.name}" · Clip "${clip.label}": visibility thiếu ID "${id}".`,
              timeSec: clip.startSec,
              trackId: track.id,
              clipId: clip.id,
            });
          }
        }
      }

      if (clip.pinOffsets) {
        for (const id of Object.keys(clip.pinOffsets)) {
          if (!pinIds.has(id)) {
            orphanIdx++;
            issues.push({
              id: `orphan-pin-${orphanIdx}`,
              code: 'orphan-ref',
              severity: 'error',
              title: 'Clip tham chiếu Custom Pin không tồn tại',
              detail: `Track "${track.name}" · Clip "${clip.label}": pinOffsets thiếu Pin ID "${id}".`,
              timeSec: clip.startSec,
              trackId: track.id,
              clipId: clip.id,
            });
          }
        }
      }

      const zOverrides = (clip as TimelineClipWithZOverrides).zOverrides;
      if (zOverrides) {
        for (const id of Object.keys(zOverrides)) {
          if (!partIds.has(id)) {
            orphanIdx++;
            issues.push({
              id: `orphan-z-${orphanIdx}`,
              code: 'orphan-ref',
              severity: 'error',
              title: 'Clip tham chiếu Part Z-Order không tồn tại',
              detail: `Track "${track.name}" · Clip "${clip.label}": zOverrides thiếu Part ID "${id}".`,
              timeSec: clip.startSec,
              trackId: track.id,
              clipId: clip.id,
            });
          }
        }
      }
    }
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const issue of issues) {
    if (issue.severity === 'error') errorCount++;
    else if (issue.severity === 'warning') warningCount++;
  }

  return {
    issues,
    errorCount,
    warningCount,
    checkedAt: Date.now(),
  };
}
