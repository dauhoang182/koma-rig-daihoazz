import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Play,
  Pause,
  Repeat,
  Plus,
  Sparkles,
  Trash2,
  Copy,
  Volume2,
  VolumeX,
  Download,
  Upload,
  Circle,
  Square,
  Camera,
  X,
  Undo2,
  Redo2,
  SkipBack,
  Music,
  Wand2,
  HelpCircle,
  Maximize2,
  Minimize2,
  PanelRight,
  PanelLeft,
  Columns3,
  ChevronDown,
  FileArchive,
  Folder,
} from 'lucide-react';
import type { RigParams } from '../types/rig';
import {
  supportsDirectoryExport,
  type RecordingFramingMode,
} from '../utils/stageRecorder';
import {
  type ClipCurve,
  type TimelineClip,
  type TimelineProject,
  PARAM_META,
  createEmptyClip,
  createPopClip,
  uid,
} from '../engine/timelineEngine';
import type { LoadedAudioTrack } from '../engine/audioTimeline';
import { Tip } from './ui/Tip';

export type TimelineLayoutMode = 'portrait-right' | 'portrait-left' | 'classic';
export type TimelineExportMode = 'video' | 'alpha' | 'png-seq' | 'png-folder';

interface TimelinePanelProps {
  project: TimelineProject;
  currentTime: number;
  isPlaying: boolean;
  isLooping: boolean;
  isTimelineRecording: boolean;
  pngExportProgress: string | null;
  exportFraming: RecordingFramingMode;
  selectedClipId: string | null;
  currentParams: RigParams;
  snapSec: number;
  canUndo: boolean;
  canRedo: boolean;
  audioTrack: LoadedAudioTrack | null;
  layoutMode: TimelineLayoutMode;
  isExpanded: boolean;
  playheadBarRef: React.RefObject<HTMLDivElement | null>;
  timecodeTextRef?: React.RefObject<HTMLSpanElement | null>;
  timelineScrollRef?: React.RefObject<HTMLDivElement | null>;
  onChangeProject: (
    updater: (prev: TimelineProject) => TimelineProject,
    opts?: { recordHistory?: boolean }
  ) => void;
  onPushUndoSnapshot?: () => void;
  onSeek: (timeSec: number) => void;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onRecordTimeline: (mode: TimelineExportMode) => void;
  onChangeExportFraming: (mode: RecordingFramingMode) => void;
  onSelectClip: (clipId: string | null) => void;
  onUndo: () => void;
  onRedo: () => void;
  onLoadAudioFile: (file: File) => void;
  onClearAudio: () => void;
  onAutoPopFromAudio: () => void;
  onChangeLayoutMode: (mode: TimelineLayoutMode) => void;
  onToggleExpand: () => void;
}

const CURVE_OPTIONS: Array<{ id: ClipCurve; label: string; hint: string }> = [
  { id: 'peak', label: 'Peak', hint: '0 → Đỉnh → 0' },
  { id: 'ramp', label: 'Ramp', hint: 'Chuyển mượt & giữ' },
  { id: 'bounce', label: 'Bounce', hint: 'Bật nảy vượt đỉnh' },
  { id: 'hold', label: 'Hold', hint: 'Giữ cứng' },
];

const CURVE_SVG_PATH: Record<ClipCurve, string> = {
  peak: 'M 0 22 Q 25 22 50 3 Q 75 22 100 22',
  ramp: 'M 0 22 C 35 22 65 3 100 3',
  bounce: 'M 0 22 C 20 22 34 1 46 4 C 68 9 82 22 100 22',
  hold: 'M 0 22 L 4 4 L 96 4 L 100 22',
};

const ALL_PARAM_LIST = Object.values(PARAM_META);
const TRACK_COLORS = ['#254EDB', '#E85D2A', '#0D9488', '#7C3AED', '#DB2777', '#059669'];

type DragMode = 'move' | 'resize-l' | 'resize-r' | 'scrub';

function defaultValueForAddedParam(key: keyof RigParams, currentParams: RigParams): number {
  const meta = PARAM_META[key];
  const current = currentParams[key] ?? meta.defaultVal;
  if (Math.abs(current - meta.defaultVal) > 0.005) return current;
  if (key === 'mouthOpenY') return 1.0;
  if (key === 'eyeLOpen' || key === 'eyeROpen') return 0.0;
  if (key === 'camZoom') return 1.18;
  if (key === 'cheekBlush' || key === 'eyeSmile') return 0.6;
  if (meta.min < 0) return Number((meta.max * 0.35).toFixed(2));
  return Number((meta.max * 0.5).toFixed(2));
}

const WaveformBar: React.FC<{ audio: LoadedAudioTrack; durationSec: number }> = ({
  audio,
  durationSec,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const c = canvasRef.current;
    if (!wrap || !c) return;

    const draw = () => {
      const rect = wrap.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect.width));
      const cssH = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (c.width !== targetW || c.height !== targetH) {
        c.width = targetW;
        c.height = targetH;
      }
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const peaks = audio.peaks;
      const n = peaks.length;
      const safeDur = Math.max(0.1, durationSec);
      const safeAudioDur = Math.max(0.01, audio.durationSec);
      const visibleAudioSec = Math.min(safeAudioDur, safeDur);
      const drawW = cssW * (visibleAudioSec / safeDur);
      const visibleBins = Math.max(1, Math.min(n, Math.round(n * (visibleAudioSec / safeAudioDur))));
      const mid = cssH * 0.5;

      ctx.fillStyle = 'rgba(37, 78, 219, 0.38)';
      const barStep = drawW / visibleBins;
      const barW = Math.max(1, barStep - 0.6);
      for (let i = 0; i < visibleBins; i++) {
        const amp = Math.max(0.06, peaks[i]) * (cssH * 0.44);
        ctx.fillRect(i * barStep, mid - amp, barW, amp * 2);
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [audio, durationSec]);

  return (
    <div ref={wrapRef} className="w-full h-full pointer-events-none">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
};

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  project,
  currentTime,
  isPlaying,
  isLooping,
  isTimelineRecording,
  pngExportProgress,
  exportFraming,
  selectedClipId,
  currentParams,
  snapSec,
  canUndo,
  canRedo,
  audioTrack,
  layoutMode,
  isExpanded,
  playheadBarRef,
  timecodeTextRef,
  timelineScrollRef,
  onChangeProject,
  onPushUndoSnapshot,
  onSeek,
  onTogglePlay,
  onToggleLoop,
  onRecordTimeline,
  onChangeExportFraming,
  onSelectClip,
  onUndo,
  onRedo,
  onLoadAudioFile,
  onClearAudio,
  onAutoPopFromAudio,
  onChangeLayoutMode,
  onToggleExpand,
}) => {
  const tracksAreaRef = useRef<HTMLDivElement>(null);
  const lanesContainerRef = useRef<HTMLDivElement>(null);
  const importJsonRef = useRef<HTMLInputElement>(null);
  const importAudioRef = useRef<HTMLInputElement>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string>(
    project.tracks[1]?.id || project.tracks[0]?.id || ''
  );
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);
  const [dropHoverTarget, setDropHoverTarget] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<1 | 2 | 4>(1);
  const [helpOpen, setHelpOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportPos, setExportPos] = useState<{ left: number; top: number; openBelow: boolean } | null>(null);
  const [helpPos, setHelpPos] = useState<{ left: number; top: number; openBelow: boolean } | null>(null);
  const exportBtnRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const helpBtnRef = useRef<HTMLButtonElement>(null);
  const helpMenuRef = useRef<HTMLDivElement>(null);

  const computePopoverPos = useCallback((el: HTMLElement | null, width: number, estHeight: number) => {
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width));
    const openBelow = rect.top < estHeight + 16;
    const top = openBelow ? rect.bottom + 6 : rect.top - 6;
    return { left, top, openBelow };
  }, []);

  useEffect(() => {
    if (!exportMenuOpen && !helpOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        exportMenuOpen &&
        target &&
        !exportBtnRef.current?.contains(target) &&
        !exportMenuRef.current?.contains(target)
      ) {
        setExportMenuOpen(false);
      }
      if (
        helpOpen &&
        target &&
        !helpBtnRef.current?.contains(target) &&
        !helpMenuRef.current?.contains(target)
      ) {
        setHelpOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(false);
        setHelpOpen(false);
      }
    };
    const onResize = () => {
      setExportMenuOpen(false);
      setHelpOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [exportMenuOpen, helpOpen]);

  const projectRef = useRef(project);
  projectRef.current = project;
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;

  let selectedClip: TimelineClip | null = null;
  let selectedClipTrackId: string | null = null;
  for (const tr of project.tracks) {
    const found = tr.clips.find((c) => c.id === selectedClipId);
    if (found) {
      selectedClip = found;
      selectedClipTrackId = tr.id;
      break;
    }
  }

  const magneticSnap = useCallback(
    (rawSec: number, excludeClipId?: string): { snapped: number; guide: number | null } => {
      const threshold = Math.max(0.03, (projectRef.current.durationSec / zoomLevel) * 0.014);
      let best = rawSec;
      let bestDist = threshold;
      let guide: number | null = null;

      const dPlay = Math.abs(rawSec - currentTimeRef.current);
      if (dPlay < bestDist) {
        bestDist = dPlay;
        best = currentTimeRef.current;
        guide = currentTimeRef.current;
      }

      for (const tr of projectRef.current.tracks) {
        for (const c of tr.clips) {
          if (c.id === excludeClipId) continue;
          const dS = Math.abs(rawSec - c.startSec);
          if (dS < bestDist) {
            bestDist = dS;
            best = c.startSec;
            guide = c.startSec;
          }
          const dE = Math.abs(rawSec - c.endSec);
          if (dE < bestDist) {
            bestDist = dE;
            best = c.endSec;
            guide = c.endSec;
          }
        }
      }

      if (guide !== null) {
        return { snapped: Number(best.toFixed(2)), guide: Number(guide.toFixed(2)) };
      }
      if (snapSec > 0) {
        return { snapped: Number((Math.round(rawSec / snapSec) * snapSec).toFixed(2)), guide: null };
      }
      return { snapped: Number(rawSec.toFixed(2)), guide: null };
    },
    [snapSec, zoomLevel]
  );

  const dragRef = useRef<{
    mode: DragMode;
    trackId?: string;
    clipId?: string;
    originX: number;
    origStart: number;
    origEnd: number;
    rectLeft: number;
    rectWidth: number;
  } | null>(null);

  const pxToSec = useCallback(
    (clientX: number, left: number, width: number) => {
      const ratio = Math.max(0, Math.min(1, (clientX - left) / Math.max(1, width)));
      const raw = ratio * projectRef.current.durationSec;
      if (snapSec > 0) return Number((Math.round(raw / snapSec) * snapSec).toFixed(2));
      return Number(raw.toFixed(2));
    },
    [snapSec]
  );

  useEffect(() => {
    let rafPending = 0;
    let latestEvent: PointerEvent | null = null;

    const flushMove = () => {
      rafPending = 0;
      const e = latestEvent;
      const d = dragRef.current;
      if (!e || !d) return;

      if (d.mode === 'scrub') {
        onSeek(pxToSec(e.clientX, d.rectLeft, d.rectWidth));
        return;
      }

      const proj = projectRef.current;
      const deltaSec = ((e.clientX - d.originX) / Math.max(1, d.rectWidth)) * proj.durationSec;
      const minLen = 0.08;

      let targetTrackId = d.trackId;
      if (d.mode === 'move' && lanesContainerRef.current) {
        const lanesRect = lanesContainerRef.current.getBoundingClientRect();
        const relY = e.clientY - lanesRect.top;
        const rowH = 38;
        const rowIdx = Math.max(0, Math.min(proj.tracks.length - 1, Math.floor(relY / rowH)));
        if (proj.tracks[rowIdx]) {
          targetTrackId = proj.tracks[rowIdx].id;
        }
      }

      let nextGuide: number | null = null;

      onChangeProject((prev) => {
        let movingClip: TimelineClip | null = null;
        let sourceTrackId: string | null = null;
        for (const tr of prev.tracks) {
          const found = tr.clips.find((c) => c.id === d.clipId);
          if (found) {
            movingClip = found;
            sourceTrackId = tr.id;
            break;
          }
        }
        if (!movingClip || !sourceTrackId) return prev;

        let updatedClip = movingClip;
        if (d.mode === 'move') {
          const len = d.origEnd - d.origStart;
          const rawStart = Math.max(0, Math.min(prev.durationSec - len, d.origStart + deltaSec));
          const snapStart = magneticSnap(rawStart, movingClip.id);
          const snapEnd = magneticSnap(rawStart + len, movingClip.id);

          let finalStart = rawStart;
          if (snapStart.guide !== null) {
            finalStart = snapStart.snapped;
            nextGuide = snapStart.guide;
          } else if (snapEnd.guide !== null) {
            finalStart = snapEnd.snapped - len;
            nextGuide = snapEnd.guide;
          } else {
            finalStart = snapStart.snapped;
          }
          finalStart = Math.max(0, Math.min(prev.durationSec - len, finalStart));
          updatedClip = {
            ...movingClip,
            startSec: Number(finalStart.toFixed(2)),
            endSec: Number((finalStart + len).toFixed(2)),
          };
        } else if (d.mode === 'resize-l') {
          const rawStart = Math.max(0, Math.min(d.origEnd - minLen, d.origStart + deltaSec));
          const s = magneticSnap(rawStart, movingClip.id);
          nextGuide = s.guide;
          updatedClip = {
            ...movingClip,
            startSec: Number(Math.max(0, Math.min(d.origEnd - minLen, s.snapped)).toFixed(2)),
          };
        } else {
          const rawEnd = Math.min(prev.durationSec, Math.max(d.origStart + minLen, d.origEnd + deltaSec));
          const s = magneticSnap(rawEnd, movingClip.id);
          nextGuide = s.guide;
          updatedClip = {
            ...movingClip,
            endSec: Number(Math.min(prev.durationSec, Math.max(d.origStart + minLen, s.snapped)).toFixed(2)),
          };
        }

        const destTrackId = targetTrackId || sourceTrackId;
        if (destTrackId === sourceTrackId) {
          return {
            ...prev,
            tracks: prev.tracks.map((tr) =>
              tr.id !== sourceTrackId
                ? tr
                : { ...tr, clips: tr.clips.map((c) => (c.id === updatedClip.id ? updatedClip : c)) }
            ),
          };
        }

        return {
          ...prev,
          tracks: prev.tracks.map((tr) => {
            if (tr.id === sourceTrackId) return { ...tr, clips: tr.clips.filter((c) => c.id !== updatedClip.id) };
            if (tr.id === destTrackId) return { ...tr, clips: [...tr.clips, updatedClip] };
            return tr;
          }),
        };
      }, { recordHistory: false });

      setSnapGuideSec(nextGuide);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      latestEvent = e;
      if (!rafPending) {
        rafPending = requestAnimationFrame(flushMove);
      }
    };

    const onPointerUp = () => {
      dragRef.current = null;
      latestEvent = null;
      if (rafPending) {
        cancelAnimationFrame(rafPending);
        rafPending = 0;
      }
      setSnapGuideSec(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      if (rafPending) cancelAnimationFrame(rafPending);
    };
  }, [magneticSnap, onChangeProject, onSeek, pxToSec]);

  const startScrub = (e: React.PointerEvent) => {
    const rect = tracksAreaRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      mode: 'scrub',
      originX: e.clientX,
      origStart: 0,
      origEnd: 0,
      rectLeft: rect.left,
      rectWidth: rect.width,
    };
    onSeek(pxToSec(e.clientX, rect.left, rect.width));
  };

  const startClipDrag = (
    e: React.PointerEvent,
    mode: 'move' | 'resize-l' | 'resize-r',
    trackId: string,
    clip: TimelineClip
  ) => {
    e.stopPropagation();
    const rect = tracksAreaRef.current?.getBoundingClientRect();
    if (!rect) return;
    onPushUndoSnapshot?.();
    onSelectClip(clip.id);
    setSelectedTrackId(trackId);
    if (mode === 'move') {
      onSeek(Number(((clip.startSec + clip.endSec) * 0.5).toFixed(2)));
    }
    dragRef.current = {
      mode,
      trackId,
      clipId: clip.id,
      originX: e.clientX,
      origStart: clip.startSec,
      origEnd: clip.endSec,
      rectLeft: rect.left,
      rectWidth: rect.width,
    };
  };

  const readDraggedParam = (e: React.DragEvent): keyof RigParams | null => {
    const raw =
      e.dataTransfer.getData('application/x-komarig-param') ||
      e.dataTransfer.getData('text/plain');
    if (raw && raw in PARAM_META) return raw as keyof RigParams;
    return null;
  };

  const handleDropOnClip = (e: React.DragEvent, trackId: string, clip: TimelineClip) => {
    e.preventDefault();
    e.stopPropagation();
    setDropHoverTarget(null);
    const paramKey = readDraggedParam(e);
    if (!paramKey) return;
    const initVal = defaultValueForAddedParam(paramKey, currentParams);
    onChangeProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((tr) =>
        tr.id !== trackId
          ? tr
          : {
              ...tr,
              clips: tr.clips.map((c) =>
                c.id === clip.id ? { ...c, params: { ...c.params, [paramKey]: initVal } } : c
              ),
            }
      ),
    }));
    onSelectClip(clip.id);
    onSeek(Number(((clip.startSec + clip.endSec) * 0.5).toFixed(2)));
  };

  const handleDropOnTrackLane = (e: React.DragEvent, trackId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropHoverTarget(null);
    const paramKey = readDraggedParam(e);
    if (!paramKey) return;
    const rect = tracksAreaRef.current?.getBoundingClientRect();
    const dropSec = rect ? pxToSec(e.clientX, rect.left, rect.width) : currentTime;
    const meta = PARAM_META[paramKey];
    const initVal = defaultValueForAddedParam(paramKey, currentParams);
    const len = 0.6;
    const startSec = Math.max(0, Math.min(project.durationSec - 0.15, dropSec - len * 0.5));
    const endSec = Math.min(project.durationSec, startSec + len);
    const colorIdx = project.tracks.findIndex((t) => t.id === trackId) % TRACK_COLORS.length;
    const newClip: TimelineClip = {
      id: uid('clip'),
      label: meta.short,
      color: TRACK_COLORS[Math.max(0, colorIdx)],
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(endSec.toFixed(2)),
      curve: 'peak',
      params: { [paramKey]: initVal },
    };
    onChangeProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((tr) => (tr.id === trackId ? { ...tr, clips: [...tr.clips, newClip] } : tr)),
    }));
    onSelectClip(newClip.id);
    setSelectedTrackId(trackId);
    onSeek(Number(((newClip.startSec + newClip.endSec) * 0.5).toFixed(2)));
  };

  const handleDropOnNewTrackZone = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDropHoverTarget(null);
    const paramKey = readDraggedParam(e);
    if (!paramKey) return;
    const rect = tracksAreaRef.current?.getBoundingClientRect();
    const dropSec = rect ? pxToSec(e.clientX, rect.left, rect.width) : currentTime;
    const meta = PARAM_META[paramKey];
    const initVal = defaultValueForAddedParam(paramKey, currentParams);
    const len = 0.6;
    const startSec = Math.max(0, Math.min(project.durationSec - 0.15, dropSec - len * 0.5));
    const endSec = Math.min(project.durationSec, startSec + len);
    const newTrackId = uid('track');
    const color = TRACK_COLORS[project.tracks.length % TRACK_COLORS.length];
    const newClip: TimelineClip = {
      id: uid('clip'),
      label: meta.short,
      color,
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(endSec.toFixed(2)),
      curve: 'peak',
      params: { [paramKey]: initVal },
    };
    onChangeProject((prev) => ({
      ...prev,
      tracks: [...prev.tracks, { id: newTrackId, name: meta.short, muted: false, clips: [newClip] }],
    }));
    setSelectedTrackId(newTrackId);
    onSelectClip(newClip.id);
    onSeek(Number(((newClip.startSec + newClip.endSec) * 0.5).toFixed(2)));
  };

  const addClipToTrack = (clip: TimelineClip, preferredTrackId?: string) => {
    const targetTrack =
      project.tracks.find((t) => t.id === preferredTrackId)?.id ||
      project.tracks.find((t) => t.id === selectedTrackId)?.id ||
      project.tracks[0]?.id;
    if (!targetTrack) return;

    const clampedStart = Math.max(0, Math.min(project.durationSec - 0.15, clip.startSec));
    const clampedEnd = Math.min(project.durationSec, Math.max(clampedStart + 0.12, clip.endSec));
    const finalClip: TimelineClip = {
      ...clip,
      startSec: Number(clampedStart.toFixed(2)),
      endSec: Number(clampedEnd.toFixed(2)),
    };

    onChangeProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((tr) =>
        tr.id === targetTrack ? { ...tr, clips: [...tr.clips, finalClip] } : tr
      ),
    }));
    onSelectClip(finalClip.id);
    onSeek(Number(((finalClip.startSec + finalClip.endSec) * 0.5).toFixed(2)));
  };

  const updateSelectedClip = (patch: Partial<TimelineClip>) => {
    if (!selectedClip || !selectedClipTrackId) return;
    onChangeProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((tr) =>
        tr.id !== selectedClipTrackId
          ? tr
          : {
              ...tr,
              clips: tr.clips.map((c) => (c.id === selectedClip!.id ? { ...c, ...patch } : c)),
            }
      ),
    }));
  };

  const addParamToSelected = (key: keyof RigParams) => {
    if (!selectedClip) return;
    const initVal = defaultValueForAddedParam(key, currentParams);
    updateSelectedClip({ params: { ...selectedClip.params, [key]: initVal } });
  };

  const removeParamFromSelected = (key: keyof RigParams) => {
    if (!selectedClip) return;
    const nextParams = { ...selectedClip.params };
    delete nextParams[key];
    updateSelectedClip({ params: nextParams });
  };

  const captureAllParamsToSelected = () => {
    if (!selectedClip) return;
    const captured: Partial<RigParams> = {};
    (Object.keys(PARAM_META) as Array<keyof RigParams>).forEach((k) => {
      const val = currentParams[k];
      if (val !== undefined && Math.abs(val - PARAM_META[k].defaultVal) > 0.005) {
        captured[k] = val;
      }
    });
    updateSelectedClip({ params: { ...selectedClip.params, ...captured } });
  };

  const duplicateSelectedClip = () => {
    if (!selectedClip || !selectedClipTrackId) return;
    const len = selectedClip.endSec - selectedClip.startSec;
    const nextStart = Math.min(project.durationSec - len, selectedClip.endSec + 0.12);
    const copy: TimelineClip = {
      ...selectedClip,
      id: uid('clip'),
      startSec: Number(Math.max(0, nextStart).toFixed(2)),
      endSec: Number(Math.min(project.durationSec, Math.max(0, nextStart) + len).toFixed(2)),
      params: { ...selectedClip.params },
    };
    addClipToTrack(copy, selectedClipTrackId);
  };

  const deleteSelectedClip = () => {
    if (!selectedClip || !selectedClipTrackId) return;
    const delId = selectedClip.id;
    onChangeProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((tr) =>
        tr.id !== selectedClipTrackId ? tr : { ...tr, clips: tr.clips.filter((c) => c.id !== delId) }
      ),
    }));
    onSelectClip(null);
  };

  const handleAddTrack = () => {
    const idx = project.tracks.length + 1;
    const newId = uid('track');
    onChangeProject((prev) => ({
      ...prev,
      tracks: [...prev.tracks, { id: newId, name: `Track ${idx}`, muted: false, clips: [] }],
    }));
    setSelectedTrackId(newId);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `komarig_timeline_${project.durationSec}s.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as TimelineProject;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.tracks) && parsed.durationSec > 0) {
        onChangeProject(() => parsed);
        onSelectClip(null);
        onSeek(0);
      }
    } catch {
      // ignore invalid json
    }
  };

  const effDur = project.durationSec / zoomLevel;
  const tickStep = effDur <= 2 ? 0.25 : effDur <= 5 ? 0.5 : effDur <= 12 ? 1 : 2;
  const ticks: number[] = [];
  for (let t = 0; t <= project.durationSec + 0.001; t += tickStep) {
    ticks.push(Number(t.toFixed(2)));
  }

  const boundKeys = selectedClip ? (Object.keys(selectedClip.params) as Array<keyof RigParams>) : [];
  const unboundParams = ALL_PARAM_LIST.filter((m) => !boundKeys.includes(m.key));

  return (
    <section className="h-full min-h-0 border-t border-[#E4DFD5] bg-[#FAF8F4] flex flex-col select-none z-20">
      {/* TOP TRANSPORT BAR (Compact, Icon-First, Hover Tooltips) */}
      <div className="h-10 shrink-0 px-2.5 border-b border-[#EAE5DC] bg-white/95 flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 shrink-0">
          <Tip text="Về 0.00s (0 / Home)">
            <button
              type="button"
              onClick={() => onSeek(0)}
              className="p-1.5 rounded-md border border-[#DFD9CE] bg-white hover:border-[#254EDB]/50 text-[#4C4843] hover:text-[#254EDB] cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
          </Tip>

          <Tip text="Phát / Tạm dừng (Space)">
            <button
              type="button"
              onClick={onTogglePlay}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                isPlaying ? 'bg-[#1A1917] text-white' : 'bg-[#254EDB] hover:bg-[#1D40BC] text-white'
              }`}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
          </Tip>

          <Tip text="Lặp vòng Timeline">
            <button
              type="button"
              onClick={onToggleLoop}
              className={`p-1.5 rounded-md border transition cursor-pointer ${
                isLooping
                  ? 'border-[#254EDB]/40 bg-[#EEF2FD] text-[#254EDB]'
                  : 'border-[#DFD9CE] bg-white text-[#66615B]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>
          </Tip>

          <div className="flex items-center gap-0.5 rounded-md border border-[#E4DFD5] bg-[#F5F2EB] px-1.5 py-0.5 font-mono-num text-[10.5px] text-[#1A1917]">
            <span ref={timecodeTextRef} className="min-w-[36px]">
              {currentTime.toFixed(2)}s
            </span>
            <span className="text-[#9E978D]">/</span>
            <input
              type="number"
              min={0.5}
              max={30}
              step={0.5}
              value={project.durationSec}
              onChange={(e) => {
                const v = Math.max(0.5, Math.min(30, parseFloat(e.target.value) || 3));
                onChangeProject((prev) => ({ ...prev, durationSec: v }));
              }}
              className="w-9 bg-transparent text-right font-mono-num text-[10.5px] font-semibold focus:outline-none"
            />
            <span className="text-[#9E978D]">s</span>
          </div>

          <div className="h-4 w-[1px] bg-[#E4DFD5] mx-0.5" />

          <Tip text="Thêm Clip trống tại kim thời gian">
            <button
              type="button"
              onClick={() => addClipToTrack(createEmptyClip(currentTime))}
              className="inline-flex items-center gap-1 rounded-md border border-[#DFD9CE] bg-white hover:border-[#254EDB]/50 hover:text-[#254EDB] px-2 py-1 text-[10.5px] font-medium text-[#2A2825] cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Clip</span>
            </button>
          </Tip>

          <Tip text="Chèn nhanh clip Pop!">
            <button
              type="button"
              onClick={() => addClipToTrack(createPopClip(currentTime), 'track_mouth')}
              className="inline-flex items-center gap-1 rounded-md border border-[#E85D2A]/35 bg-[#FFF5F0] hover:bg-[#FFE8DC] px-2 py-1 text-[10.5px] font-semibold text-[#C84314] cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>Pop!</span>
            </button>
          </Tip>

          <Tip text="Nạp file nhạc / tiếng Pop (.mp3, .wav)">
            <button
              type="button"
              onClick={() => importAudioRef.current?.click()}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium cursor-pointer ${
                audioTrack
                  ? 'border-[#254EDB]/35 bg-[#EEF2FD] text-[#254EDB]'
                  : 'border-[#DFD9CE] bg-white text-[#4C4843] hover:text-[#254EDB]'
              }`}
            >
              <Music className="w-3 h-3" />
              <span className="hidden xl:inline">Audio</span>
            </button>
          </Tip>
          <input
            ref={importAudioRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) onLoadAudioFile(f);
            }}
          />

          {audioTrack && (
            <Tip text="Tự phân tích sóng âm để rải chuỗi clip Pop! khớp nhịp">
              <button
                type="button"
                onClick={onAutoPopFromAudio}
                className="inline-flex items-center gap-1 rounded-md border border-[#7C3AED]/35 bg-[#F5F3FF] hover:bg-[#EDE9FE] px-2 py-1 text-[10.5px] font-semibold text-[#6D28D9] cursor-pointer"
              >
                <Wand2 className="w-3 h-3" />
                <span>Auto-Pop</span>
              </button>
            </Tip>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Timeline Zoom 1x / 2x / 4x */}
          <div className="inline-flex rounded-md border border-[#E2DDD3] bg-[#F5F2EB] p-0.5">
            {([1, 2, 4] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoomLevel(z)}
                className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-num cursor-pointer ${
                  zoomLevel === z ? 'bg-white text-[#254EDB] font-semibold shadow-xs' : 'text-[#6D675F]'
                }`}
              >
                {z}×
              </button>
            ))}
          </div>

          {/* Layout Mode Switcher (Portrait Right | Portrait Left | Classic) */}
          <div className="inline-flex rounded-md border border-[#E2DDD3] bg-[#F5F2EB] p-0.5">
            <Tip text="Preview dọc bên phải (khuyên dùng)">
              <button
                type="button"
                onClick={() => onChangeLayoutMode('portrait-right')}
                className={`p-1 rounded cursor-pointer ${
                  layoutMode === 'portrait-right' ? 'bg-white text-[#254EDB] shadow-xs' : 'text-[#6D675F]'
                }`}
              >
                <PanelRight className="w-3 h-3" />
              </button>
            </Tip>
            <Tip text="Preview dọc bên trái">
              <button
                type="button"
                onClick={() => onChangeLayoutMode('portrait-left')}
                className={`p-1 rounded cursor-pointer ${
                  layoutMode === 'portrait-left' ? 'bg-white text-[#254EDB] shadow-xs' : 'text-[#6D675F]'
                }`}
              >
                <PanelLeft className="w-3 h-3" />
              </button>
            </Tip>
            <Tip text="Bố cục 3 cột cổ điển">
              <button
                type="button"
                onClick={() => onChangeLayoutMode('classic')}
                className={`p-1 rounded cursor-pointer ${
                  layoutMode === 'classic' ? 'bg-white text-[#254EDB] shadow-xs' : 'text-[#6D675F]'
                }`}
              >
                <Columns3 className="w-3 h-3" />
              </button>
            </Tip>
          </div>

          <Tip text="Hoàn tác (Ctrl+Z)">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="p-1.5 rounded-md border border-[#DFD9CE] bg-white text-[#4C4843] disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-3 h-3" />
            </button>
          </Tip>
          <Tip text="Làm lại (Ctrl+Y)">
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="p-1.5 rounded-md border border-[#DFD9CE] bg-white text-[#4C4843] disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-3 h-3" />
            </button>
          </Tip>

          {/* Export / Record Split Button */}
          <div ref={exportBtnRef} className="relative">
            <div className="inline-flex rounded-md overflow-hidden border border-[#DC2626]/35">
              <Tip text="Quay Timeline 60fps kèm âm thanh">
                <button
                  type="button"
                  onClick={() => onRecordTimeline('video')}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                    isTimelineRecording || pngExportProgress
                      ? 'bg-[#DC2626] text-white animate-pulse'
                      : 'bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C]'
                  }`}
                >
                  {isTimelineRecording ? (
                    <Square className="w-2.5 h-2.5 fill-current" />
                  ) : (
                    <Circle className="w-2.5 h-2.5 fill-current" />
                  )}
                  <span>{pngExportProgress || (isTimelineRecording ? 'Stop' : 'Rec')}</span>
                </button>
              </Tip>
              <button
                type="button"
                onClick={() => {
                  setHelpOpen(false);
                  setExportMenuOpen((v) => {
                    const next = !v;
                    if (next) setExportPos(computePopoverPos(exportBtnRef.current, 240, 220));
                    return next;
                  });
                }}
                className="px-1 bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] border-l border-[#DC2626]/20 cursor-pointer"
              >
                <ChevronDown className="w-3 h-3" />
              </button>
            </div>

            {exportMenuOpen &&
              exportPos &&
              createPortal(
                <div
                  ref={exportMenuRef}
                  style={{
                    left: exportPos.left,
                    top: exportPos.top,
                    transform: exportPos.openBelow ? 'none' : 'translateY(-100%)',
                  }}
                  className="fixed w-60 rounded-lg border border-[#DFD9CE] bg-white p-1.5 shadow-2xl z-[9990] text-[11px]"
                >
                  <div className="px-1.5 pb-1.5 mb-1 border-b border-[#EAE5DC]">
                    <div className="text-[10px] font-medium text-[#7A746B] mb-1">Khung hình xuất</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'tight', label: 'Cắt gọn', title: 'Cắt sát nhân vật ở frame đầu' },
                          { id: 'full-stage', label: 'Full Stage', title: 'Giữ nguyên toàn bộ khung hình (tránh cắt mép khi zoom/pan)' },
                          { id: 'timeline-union', label: 'Gộp TL', title: 'Quét cả timeline để cắt gọn đúng vùng di chuyển' },
                        ] as Array<{ id: RecordingFramingMode; label: string; title: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.title}
                          onClick={() => onChangeExportFraming(opt.id)}
                          className={`px-1.5 py-1 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                            exportFraming === opt.id
                              ? 'bg-[#254EDB] text-white'
                              : 'bg-[#F5F2EB] text-[#4C4843] hover:bg-[#EAE5DC]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onRecordTimeline('video');
                    }}
                    className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center gap-2 text-[#1A1917] cursor-pointer"
                  >
                    <Circle className="w-3 h-3 text-[#DC2626] fill-current" />
                    <span>Video 60fps (MP4/WebM)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onRecordTimeline('alpha');
                    }}
                    className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center gap-2 text-[#1A1917] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-[#254EDB]" />
                    <span>WebM Alpha (Trong suốt)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onRecordTimeline('png-folder');
                    }}
                    className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center justify-between gap-2 text-[#1A1917] cursor-pointer"
                    title={
                      supportsDirectoryExport()
                        ? 'Ghi thẳng từng ảnh PNG ra thư mục (tiết kiệm RAM cho clip dài)'
                        : 'Trình duyệt không hỗ trợ ghi thư mục, sẽ tự động tải ZIP'
                    }
                  >
                    <span className="flex items-center gap-2">
                      <Folder className="w-3 h-3 text-[#059669]" />
                      <span>PNG Sequence Thư mục</span>
                    </span>
                    <span className="text-[9px] text-[#7A746B]">
                      {supportsDirectoryExport() ? 'Ít RAM' : 'ZIP'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onRecordTimeline('png-seq');
                    }}
                    className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center gap-2 text-[#1A1917] cursor-pointer"
                  >
                    <FileArchive className="w-3 h-3 text-[#0D9488]" />
                    <span>PNG Sequence ZIP (AE)</span>
                  </button>
                </div>,
                document.body
              )}
          </div>

          <Tip text="Lưu JSON">
            <button
              type="button"
              onClick={handleExportJson}
              className="p-1.5 rounded-md border border-[#DFD9CE] bg-white text-[#4C4843] hover:text-[#254EDB] cursor-pointer"
            >
              <Download className="w-3 h-3" />
            </button>
          </Tip>
          <Tip text="Nạp JSON">
            <button
              type="button"
              onClick={() => importJsonRef.current?.click()}
              className="p-1.5 rounded-md border border-[#DFD9CE] bg-white text-[#4C4843] hover:text-[#254EDB] cursor-pointer"
            >
              <Upload className="w-3 h-3" />
            </button>
          </Tip>
          <input
            ref={importJsonRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleImportJson(f);
            }}
          />

          <Tip text={isExpanded ? 'Thu gọn Timeline' : 'Mở rộng Timeline'}>
            <button
              type="button"
              onClick={onToggleExpand}
              className="p-1.5 rounded-md border border-[#DFD9CE] bg-white text-[#4C4843] hover:text-[#254EDB] cursor-pointer"
            >
              {isExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </button>
          </Tip>

          {/* Compact Shortcuts Help Popover */}
          <div className="relative">
            <Tip text="Phím tắt Timeline">
              <button
                ref={helpBtnRef}
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  setHelpOpen((v) => {
                    const next = !v;
                    if (next) setHelpPos(computePopoverPos(helpBtnRef.current, 224, 185));
                    return next;
                  });
                }}
                className="p-1.5 rounded-md border border-[#DFD9CE] bg-white text-[#6D675F] hover:text-[#254EDB] cursor-pointer"
              >
                <HelpCircle className="w-3 h-3" />
              </button>
            </Tip>
            {helpOpen &&
              helpPos &&
              createPortal(
                <div
                  ref={helpMenuRef}
                  style={{
                    left: helpPos.left,
                    top: helpPos.top,
                    transform: helpPos.openBelow ? 'none' : 'translateY(-100%)',
                  }}
                  className="fixed w-56 rounded-lg border border-[#DFD9CE] bg-[#1A1917] p-2.5 text-[10.5px] text-[#FAF8F4] shadow-2xl z-[9990] space-y-1 font-mono-num"
                >
                  <div className="font-sans font-semibold text-white pb-1 border-b border-white/10">Phím tắt</div>
                  <div className="flex justify-between"><span>Space</span><span className="text-white/70">Play / Pause</span></div>
                  <div className="flex justify-between"><span>← / →</span><span className="text-white/70">±0.05s (Shift ±0.25s)</span></div>
                  <div className="flex justify-between"><span>0 / Home</span><span className="text-white/70">Về 0.00s</span></div>
                  <div className="flex justify-between"><span>Ctrl+Z / Y</span><span className="text-white/70">Undo / Redo</span></div>
                  <div className="flex justify-between"><span>Ctrl+D / Del</span><span className="text-white/70">Nhân bản / Xóa</span></div>
                  <div className="flex justify-between"><span>Shift + Kéo</span><span className="text-white/70">Kéo thanh mịn</span></div>
                </div>,
                document.body
              )}
          </div>
        </div>
      </div>

      {/* STRICTLY FIXED-HEIGHT (h-9) CLIP INSPECTOR BAR — NEVER JUMPS OR FLICKERS PREVIEW */}
      <div className="h-9 shrink-0 px-2.5 border-b border-[#EAE5DC] bg-[#F5F7FE] flex items-center justify-between gap-2 overflow-hidden text-[11px]">
        {selectedClip ? (
          <>
            <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto no-scrollbar min-w-0">
              <input
                type="text"
                value={selectedClip.label}
                onChange={(e) => updateSelectedClip({ label: e.target.value })}
                className="w-20 shrink-0 rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
              />

              <div className="inline-flex shrink-0 rounded border border-[#CBD5E1] bg-white p-0.5">
                {CURVE_OPTIONS.map((opt) => (
                  <Tip key={opt.id} text={opt.hint}>
                    <button
                      type="button"
                      onClick={() => updateSelectedClip({ curve: opt.id })}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-medium cursor-pointer ${
                        selectedClip!.curve === opt.id
                          ? 'bg-[#254EDB] text-white'
                          : 'text-[#64748B] hover:text-[#1A1917]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  </Tip>
                ))}
              </div>

              <div className="flex items-center gap-1 shrink-0 font-mono-num text-[10px] text-[#475569]">
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  max={selectedClip.endSec - 0.05}
                  value={selectedClip.startSec}
                  onChange={(e) =>
                    updateSelectedClip({
                      startSec: Math.max(0, Math.min(selectedClip!.endSec - 0.05, parseFloat(e.target.value) || 0)),
                    })
                  }
                  className="w-11 rounded border border-[#CBD5E1] bg-white px-1 py-0.5 text-right"
                />
                <span>→</span>
                <input
                  type="number"
                  step={0.05}
                  min={selectedClip.startSec + 0.05}
                  max={project.durationSec}
                  value={selectedClip.endSec}
                  onChange={(e) =>
                    updateSelectedClip({
                      endSec: Math.min(
                        project.durationSec,
                        Math.max(selectedClip!.startSec + 0.05, parseFloat(e.target.value) || 0.2)
                      ),
                    })
                  }
                  className="w-11 rounded border border-[#CBD5E1] bg-white px-1 py-0.5 text-right"
                />
              </div>

              {unboundParams.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const val = e.target.value as keyof RigParams;
                    if (val) addParamToSelected(val);
                  }}
                  className="shrink-0 rounded border border-[#254EDB]/35 bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#254EDB] cursor-pointer focus:outline-none"
                >
                  <option value="">+ Param</option>
                  {unboundParams.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.short}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-1 flex-nowrap">
                {boundKeys.map((k) => (
                  <span
                    key={k}
                    className="inline-flex items-center gap-1 shrink-0 rounded-full bg-white border border-[#254EDB]/25 px-1.5 py-0.5 text-[9.5px] font-mono-num text-[#1E3A8A]"
                  >
                    <span>
                      {PARAM_META[k].short}:{Number(selectedClip!.params[k]).toFixed(1)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeParamFromSelected(k)}
                      className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <Tip text="Chụp toàn bộ thanh trượt đang thay đổi vào clip">
                <button
                  type="button"
                  onClick={captureAllParamsToSelected}
                  className="p-1 rounded border border-[#254EDB]/30 bg-white hover:bg-[#EEF2FD] text-[#254EDB] cursor-pointer"
                >
                  <Camera className="w-3 h-3" />
                </button>
              </Tip>
              <Tip text="Nhân bản (Ctrl+D)">
                <button
                  type="button"
                  onClick={duplicateSelectedClip}
                  className="p-1 rounded border border-[#CBD5E1] bg-white hover:text-[#254EDB] text-[#475569] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
              </Tip>
              <Tip text="Xóa clip (Del)">
                <button
                  type="button"
                  onClick={deleteSelectedClip}
                  className="p-1 rounded border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#DC2626] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </Tip>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between w-full text-[10.5px] text-[#7D776E]">
            <span className="font-medium text-[#4C4843]">Base Pose</span>
            <span className="font-mono-num text-[10px]">
              {project.tracks.reduce((acc, t) => acc + t.clips.length, 0)} clips · {project.tracks.length} tracks
            </span>
          </div>
        )}
      </div>

      {/* MULTI-TRACK RULER, AUDIO WAVEFORM & CLIPS CANVAS */}
      <div className="flex-1 min-h-0 flex overflow-y-auto atelier-scroll">
        {/* Left Track Headers */}
        <div className="w-[116px] shrink-0 border-r border-[#E4DFD5] bg-[#F5F2EB]">
          <div className="sticky top-0 z-20 h-6 border-b border-[#E4DFD5] bg-[#F5F2EB] px-2 flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-wider text-[#8C867C]">
            <span>Tracks</span>
            <Tip text="Thêm Track mới">
              <button
                type="button"
                onClick={handleAddTrack}
                className="text-[#254EDB] hover:bg-white rounded p-0.5 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </Tip>
          </div>

          {audioTrack && (
            <div className="h-8 px-2 border-b border-[#E4DFD5] bg-[#EEF2FD]/70 flex items-center justify-between gap-1 text-[10px] font-medium text-[#1E3A8A]">
              <span className="truncate flex items-center gap-1">
                <Music className="w-2.5 h-2.5 shrink-0" />
                {audioTrack.name}
              </span>
              <button
                type="button"
                onClick={onClearAudio}
                className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {project.tracks.map((tr) => {
            const activeTr = tr.id === selectedTrackId;
            return (
              <div
                key={tr.id}
                onClick={() => setSelectedTrackId(tr.id)}
                className={`h-[38px] px-2 border-b border-[#EAE5DC] flex items-center justify-between gap-1 text-[10.5px] cursor-pointer ${
                  activeTr ? 'bg-white font-semibold text-[#1A1917]' : 'text-[#5C5750] hover:bg-white/60'
                }`}
              >
                <span className="truncate">{tr.name}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeProject((prev) => ({
                      ...prev,
                      tracks: prev.tracks.map((t) => (t.id === tr.id ? { ...t, muted: !t.muted } : t)),
                    }));
                  }}
                  className={`p-0.5 rounded cursor-pointer ${
                    tr.muted ? 'text-[#DC2626]' : 'text-[#9B958B] hover:text-[#1A1917]'
                  }`}
                >
                  {tr.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                </button>
              </div>
            );
          })}
          <div className="h-6 px-2 flex items-center text-[9.5px] text-[#9E978D]">+ Track</div>
        </div>

        {/* Right Horizontally Zoomable Ruler + Lanes */}
        <div ref={timelineScrollRef} className="flex-1 min-w-0 overflow-x-auto atelier-scroll bg-[#FCFBF8]">
          <div
            ref={tracksAreaRef}
            style={{ width: `${zoomLevel * 100}%` }}
            className="relative min-w-full"
          >
            {/* Time Ruler (sticky so it never scrolls out of view vertically) */}
            <div
              onPointerDown={startScrub}
              className="sticky top-0 z-20 h-6 border-b border-[#E4DFD5] bg-[#F5F2EB]/95 backdrop-blur-xs cursor-ew-resize"
            >
              {ticks.map((t) => {
                const pct = (t / project.durationSec) * 100;
                return (
                  <div
                    key={t}
                    className="absolute top-0 bottom-0 border-l border-[#D8D2C6] pl-1 text-[9px] font-mono-num text-[#8C867C] pointer-events-none"
                    style={{ left: `${pct}%` }}
                  >
                    {t}s
                  </div>
                );
              })}
            </div>

            {/* Audio Waveform Lane */}
            {audioTrack && (
              <div className="relative h-8 border-b border-[#E4DFD5] bg-[#F3F6FE]/60">
                <WaveformBar audio={audioTrack} durationSec={project.durationSec} />
              </div>
            )}

            {/* Track Lanes */}
            <div ref={lanesContainerRef}>
              {project.tracks.map((tr) => {
                const isLaneHover = dropHoverTarget === `lane:${tr.id}`;
                return (
                  <div
                    key={tr.id}
                    onClick={() => {
                      setSelectedTrackId(tr.id);
                      onSelectClip(null);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (dropHoverTarget !== `lane:${tr.id}`) setDropHoverTarget(`lane:${tr.id}`);
                    }}
                    onDragLeave={() => {
                      if (dropHoverTarget === `lane:${tr.id}`) setDropHoverTarget(null);
                    }}
                    onDrop={(e) => handleDropOnTrackLane(e, tr.id)}
                    className={`relative h-[38px] border-b border-[#EFECE4] transition-colors ${
                      tr.muted ? 'opacity-40' : ''
                    } ${isLaneHover ? 'bg-[#EEF2FD]' : ''}`}
                  >
                    {tr.clips.map((clip) => {
                      const leftPct = (clip.startSec / project.durationSec) * 100;
                      const widthPct = Math.max(1.4, ((clip.endSec - clip.startSec) / project.durationSec) * 100);
                      const isNarrow = widthPct * zoomLevel < 5.5;
                      const isSel = clip.id === selectedClipId;
                      const isClipHover = dropHoverTarget === `clip:${clip.id}`;
                      const pCount = Object.keys(clip.params).length;

                      return (
                        <div
                          key={clip.id}
                          onPointerDown={(e) => startClipDrag(e, 'move', tr.id, clip)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'copy';
                            if (dropHoverTarget !== `clip:${clip.id}`) setDropHoverTarget(`clip:${clip.id}`);
                          }}
                          onDragLeave={(e) => {
                            e.stopPropagation();
                            if (dropHoverTarget === `clip:${clip.id}`) setDropHoverTarget(null);
                          }}
                          onDrop={(e) => handleDropOnClip(e, tr.id, clip)}
                          style={{
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                            backgroundColor: isSel ? clip.color : `${clip.color}24`,
                            borderColor: isClipHover ? '#06B6D4' : clip.color,
                            color: isSel ? '#FFFFFF' : '#1A1917',
                          }}
                          className={`group absolute top-1 bottom-1 rounded border flex items-center justify-between text-[10px] font-medium cursor-grab active:cursor-grabbing overflow-hidden ${
                            isNarrow ? 'px-0.5' : 'px-1.5'
                          } ${isSel ? 'shadow-sm z-10' : 'hover:brightness-95'}`}
                        >
                          {!isNarrow && (
                            <svg
                              viewBox="0 0 100 24"
                              preserveAspectRatio="none"
                              className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
                            >
                              <path
                                d={CURVE_SVG_PATH[clip.curve]}
                                fill="none"
                                stroke={isSel ? '#FFFFFF' : clip.color}
                                strokeWidth="2"
                                vectorEffect="non-scaling-stroke"
                              />
                            </svg>
                          )}

                          <div
                            onPointerDown={(e) => startClipDrag(e, 'resize-l', tr.id, clip)}
                            className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize opacity-0 group-hover:opacity-100 bg-black/20 z-10 transition-opacity"
                          />
                          {!isNarrow && (
                            <span className="relative z-10 truncate pointer-events-none">
                              {clip.label}
                              {pCount > 0 && (
                                <span className="ml-1 opacity-75 font-mono-num text-[9px]">({pCount})</span>
                              )}
                            </span>
                          )}
                          <div
                            onPointerDown={(e) => startClipDrag(e, 'resize-r', tr.id, clip)}
                            className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize opacity-0 group-hover:opacity-100 bg-black/20 z-10 transition-opacity"
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Drop Zone for New Track */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (dropHoverTarget !== 'new-track') setDropHoverTarget('new-track');
              }}
              onDragLeave={() => {
                if (dropHoverTarget === 'new-track') setDropHoverTarget(null);
              }}
              onDrop={handleDropOnNewTrackZone}
              className={`h-6 flex items-center justify-center text-[9.5px] border-t border-dashed transition-colors ${
                dropHoverTarget === 'new-track'
                  ? 'border-[#254EDB] bg-[#EEF2FD] text-[#254EDB] font-semibold'
                  : 'border-[#E2DDD3] text-[#B0A99D]'
              }`}
            >
              +
            </div>

            {/* Magnetic Snap Guide Line */}
            {snapGuideSec !== null && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[#06B6D4] z-20"
                style={{ left: `${(snapGuideSec / project.durationSec) * 100}%` }}
              />
            )}

            {/* 60fps DOM Playhead */}
            <div
              ref={playheadBarRef}
              className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] bg-[#DC2626] z-20"
              style={{ left: `${(currentTime / project.durationSec) * 100}%` }}
            >
              <div className="w-2.5 h-2.5 -ml-[4px] -mt-0.5 rounded-b-sm bg-[#DC2626]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
