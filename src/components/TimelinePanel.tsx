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
  ChevronUp,
  FileArchive,
  Folder,
  Scissors,
  Flag,
  Lock,
  Unlock,
  Eye,
  Pin,
  ClipboardPaste,
  Film,
  Image,
  MoreHorizontal,
  Radio,
  Activity,
  ShieldCheck,
  Clapperboard,
  Layers,
  Magnet,
  GripVertical,
  Rows3,
} from 'lucide-react';
import type { AudioTrackClipConfig } from './DeepInspectorPanel';
import type { BatchExportShot, CustomRigPin, RigParams, RigPart, SocketSticker } from '../types/rig';
import type { PuppetPrecision } from '../utils/puppetRecorder';
import type { LintReport } from '../utils/animationLinter';
import type { FfmpegStatus } from '../utils/ffmpegBridge';
import {
  supportsDirectoryExport,
  type ExportResolutionPreset,
  type RecordingFramingMode,
} from '../utils/stageRecorder';
import {
  type PinOffsetOverride,
  type TimelineClip,
  type TimelineMarker,
  type TimelineProject,
  type TrackBlendMode,
  PARAM_META,
  createEmptyClip,
  createPopClip,
  createVisibilityClip,
  evaluateClipWeight,
  splitClipAtTime,
  uid,
} from '../engine/timelineEngine';
import type { LoadedAudioTrack } from '../engine/audioTimeline';
import { Tip } from './ui/Tip';

export type TimelineLayoutMode = 'portrait-right' | 'portrait-left' | 'classic';
export type TimelineExportMode = 'video' | 'alpha' | 'png-seq' | 'png-folder' | 'gif' | 'webp' | 'psd';

function clonePinOffsets(
  pinOffsets?: Record<string, PinOffsetOverride>
): Record<string, PinOffsetOverride> | undefined {
  if (!pinOffsets) return undefined;
  const out: Record<string, PinOffsetOverride> = {};
  for (const [k, v] of Object.entries(pinOffsets)) {
    out[k] = { ...v };
  }
  return out;
}

interface TimelinePanelProps {
  project: TimelineProject;
  currentTime: number;
  isPlaying: boolean;
  isLooping: boolean;
  isTimelineRecording: boolean;
  pngExportProgress: string | null;
  exportFraming: RecordingFramingMode;
  exportResolution?: ExportResolutionPreset;
  selectedClipId: string | null;
  selectedTrackId?: string;
  parts?: RigPart[];
  stickers?: SocketSticker[];
  customPins?: CustomRigPin[];
  seamlessLoopExport?: boolean;
  onToggleSeamlessLoopExport?: () => void;
  onCopyTimeline?: () => void;
  onPasteTimeline?: () => void;
  onSelectTrack?: (trackId: string) => void;
  onDropPresetAt?: (presetId: string, timeSec: number, trackId?: string) => void;
  onDropMacroAt?: (macroId: string, timeSec: number, trackId?: string) => void;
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
  timelineTimeRef?: React.RefObject<number>;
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
  onChangeExportResolution?: (res: ExportResolutionPreset) => void;
  onSelectClip: (clipId: string | null) => void;
  onUndo: () => void;
  onRedo: () => void;
  onLoadAudioFile: (file: File) => void;
  onClearAudio: () => void;
  onAutoPopFromAudio: () => void;
  onChangeLayoutMode: (mode: TimelineLayoutMode) => void;
  onToggleExpand: () => void;
  isPuppetRecording?: boolean;
  puppetPrecision?: PuppetPrecision;
  onChangePuppetPrecision?: (p: PuppetPrecision) => void;
  onTogglePuppetRecord?: () => void;
  onMultiBandAudioReactive?: () => void;
  lintReport?: LintReport | null;
  onRunLinter?: () => void;
  onClearLintReport?: () => void;
  batchShots?: BatchExportShot[];
  onChangeBatchShots?: (next: BatchExportShot[]) => void;
  onRunBatchExport?: () => void;
  batchExportProgress?: string | null;
  ffmpegStatus?: FfmpegStatus | null;
  onCheckFfmpegStatus?: () => void;
  isPhysicsBaked?: boolean;
  onBakePhysics?: () => void;
  onClearBakedPhysics?: () => void;
  videoToRigProgress?: string | null;
  onExtractVideoToRig?: (file: File) => void;
  onImportMotionBlueprint?: (file: File) => void;
  audioConfig?: AudioTrackClipConfig;
  onUpdateAudioConfig?: (patch: Partial<AudioTrackClipConfig>) => void;
  onReopenAudioTrim?: () => void;
  onQuickInsertFromContext?: (
    kind: 'preset' | 'expr' | 'fx' | 'pose',
    id: string,
    timeSec: number,
    trackId?: string
  ) => void;
}

function buildClipCurveSvgPath(clip: TimelineClip): string {
  const dur = Math.max(0.02, clip.endSec - clip.startSec);
  const steps = 24;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const t = clip.startSec + u * dur;
    const w = evaluateClipWeight(clip, t);
    const x = (u * 100).toFixed(1);
    const y = Math.max(1.5, Math.min(22.5, 22 - w * 18)).toFixed(1);
    d += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
  }
  return d;
}

const TRACK_COLORS = ['#254EDB', '#E85D2A', '#0D9488', '#7C3AED', '#DB2777', '#059669'];

type DragMode = 'move' | 'resize-l' | 'resize-r' | 'scrub' | 'audio-move';
const TRACK_DRAG_MIME = 'application/x-komarig-track-id';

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
  exportResolution = '1080p',
  selectedClipId,
  selectedTrackId: controlledTrackId,
  parts,
  stickers,
  customPins,
  seamlessLoopExport,
  onToggleSeamlessLoopExport,
  onCopyTimeline,
  onPasteTimeline,
  onSelectTrack,
  onDropPresetAt,
  onDropMacroAt,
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
  timelineTimeRef,
  onChangeProject,
  onPushUndoSnapshot,
  onSeek,
  onTogglePlay,
  onToggleLoop,
  onRecordTimeline,
  onChangeExportFraming,
  onChangeExportResolution,
  onSelectClip,
  onUndo,
  onRedo,
  onLoadAudioFile,
  onClearAudio,
  onAutoPopFromAudio,
  onChangeLayoutMode,
  onToggleExpand,
  isPuppetRecording = false,
  puppetPrecision = 'balanced',
  onChangePuppetPrecision,
  onTogglePuppetRecord,
  onMultiBandAudioReactive,
  lintReport,
  onRunLinter,
  onClearLintReport,
  batchShots = [],
  onChangeBatchShots,
  onRunBatchExport,
  batchExportProgress,
  ffmpegStatus,
  onCheckFfmpegStatus,
  isPhysicsBaked = false,
  onBakePhysics,
  onClearBakedPhysics,
  videoToRigProgress = null,
  onExtractVideoToRig,
  onImportMotionBlueprint,
  audioConfig,
  onUpdateAudioConfig,
  onReopenAudioTrim,
  onQuickInsertFromContext,
}) => {
  const [magnetEnabled, setMagnetEnabled] = useState<boolean>(true);
  const magnetEnabledRef = useRef<boolean>(true);
  magnetEnabledRef.current = magnetEnabled;

  const [trackDensity, setTrackDensity] = useState<'compact' | 'normal' | 'tall'>('normal');
  const trackRowH = trackDensity === 'compact' ? 40 : trackDensity === 'tall' ? 66 : 52;
  const trackRowHRef = useRef<number>(trackRowH);
  trackRowHRef.current = trackRowH;

  const [draggingTrackId, setDraggingTrackId] = useState<string | null>(null);
  const [trackDropTarget, setTrackDropTarget] = useState<{
    trackId: string;
    pos: 'before' | 'after';
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    timeSec: number;
    trackId?: string;
    clipId?: string;
  } | null>(null);
  const audioConfigRef = useRef<AudioTrackClipConfig | undefined>(audioConfig);
  audioConfigRef.current = audioConfig;
  const tracksAreaRef = useRef<HTMLDivElement>(null);
  const lanesContainerRef = useRef<HTMLDivElement>(null);
  const importJsonRef = useRef<HTMLInputElement>(null);
  const importAudioRef = useRef<HTMLInputElement>(null);
  const videoToRigInputRef = useRef<HTMLInputElement>(null);
  const blueprintInputRef = useRef<HTMLInputElement>(null);
  const [internalTrackId, setInternalTrackId] = useState<string>(
    project.tracks[1]?.id || project.tracks[0]?.id || ''
  );
  const selectedTrackId =
    controlledTrackId && project.tracks.some((t) => t.id === controlledTrackId)
      ? controlledTrackId
      : project.tracks.some((t) => t.id === internalTrackId)
        ? internalTrackId
        : project.tracks[0]?.id || '';
  const setSelectedTrackId = useCallback(
    (id: string) => {
      setInternalTrackId(id);
      onSelectTrack?.(id);
    },
    [onSelectTrack]
  );
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);
  const [dropHoverTarget, setDropHoverTarget] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const zoomLevelRef = useRef<number>(1);
  zoomLevelRef.current = zoomLevel;
  const [scrollRatio, setScrollRatio] = useState<number>(0);
  const [isHandPanning, setIsHandPanning] = useState<boolean>(false);
  const navTrackRef = useRef<HTMLDivElement | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>(() => (selectedClipId ? [selectedClipId] : []));
  const selectedClipIdsRef = useRef<string[]>(selectedClipIds);
  selectedClipIdsRef.current = selectedClipIds;
  const [marqueeRect, setMarqueeRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const marqueeDraggedRef = useRef<boolean>(false);
  const clipboardRef = useRef<Array<{ trackId: string; clip: TimelineClip; offsetSec: number }>>([]);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (!selectedClipId) {
      setSelectedClipIds((prev) => (prev.length > 0 ? [] : prev));
    } else {
      setSelectedClipIds((prev) => (prev.includes(selectedClipId) ? prev : [selectedClipId]));
    }
  }, [selectedClipId]);

  const getLiveTime = useCallback(() => {
    return timelineTimeRef ? timelineTimeRef.current : currentTimeRef.current;
  }, [timelineTimeRef]);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportPos, setExportPos] = useState<{ left: number; top: number; openBelow: boolean } | null>(null);
  const [helpPos, setHelpPos] = useState<{ left: number; top: number; openBelow: boolean } | null>(null);
  const [visMenuOpen, setVisMenuOpen] = useState(false);
  const [visPos, setVisPos] = useState<{ left: number; top: number; openBelow: boolean } | null>(null);
  const [visPartId, setVisPartId] = useState<string>('');
  const [visVisible, setVisVisible] = useState<boolean>(false);
  const [clipVisPinOpen, setClipVisPinOpen] = useState(false);
  const [clipVisPinPos, setClipVisPinPos] = useState<{ left: number; top: number; openBelow: boolean } | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [morePos, setMorePos] = useState<{ left: number; top: number; openBelow: boolean } | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchModalPos, setBatchModalPos] = useState<{ left: number; top: number; openBelow: boolean } | null>(null);
  const [inspectorVisPartId, setInspectorVisPartId] = useState<string>('');
  const [inspectorPinId, setInspectorPinId] = useState<string>('');
  const [inspectorZPartId, setInspectorZPartId] = useState<string>('');
  const [inspectorZOffset, setInspectorZOffset] = useState<number>(20);
  const exportBtnRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const helpBtnRef = useRef<HTMLButtonElement>(null);
  const helpMenuRef = useRef<HTMLDivElement>(null);
  const visBtnRef = useRef<HTMLButtonElement>(null);
  const visMenuRef = useRef<HTMLDivElement>(null);
  const clipVisPinBtnRef = useRef<HTMLButtonElement>(null);
  const clipVisPinMenuRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const batchModalRef = useRef<HTMLDivElement>(null);

  const computePopoverPos = useCallback(
    (el: HTMLElement | null, width: number, estHeight: number, align: 'right' | 'left' = 'right') => {
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const rawLeft = align === 'left' ? rect.left : rect.right - width;
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, rawLeft));
      const openBelow = rect.top < estHeight + 16;
      const top = openBelow ? rect.bottom + 6 : rect.top - 6;
      return { left, top, openBelow };
    },
    []
  );

  useEffect(() => {
    const visIds = [
      ...(parts ?? []).map((p) => p.id),
      ...(stickers ?? []).map((s) => s.id),
    ];
    if (visIds.length === 0) {
      setVisPartId('');
      setInspectorVisPartId('');
    } else {
      setVisPartId((prev) => (visIds.includes(prev) ? prev : visIds[0]));
      setInspectorVisPartId((prev) => (visIds.includes(prev) ? prev : visIds[0]));
    }
    if (!parts || parts.length === 0) {
      setInspectorZPartId('');
    } else {
      setInspectorZPartId((prev) => (parts.some((p) => p.id === prev) ? prev : parts[0].id));
    }
  }, [parts, stickers]);

  useEffect(() => {
    if (!selectedClipId) setClipVisPinOpen(false);
  }, [selectedClipId]);

  useEffect(() => {
    if (!exportMenuOpen && !helpOpen && !visMenuOpen && !clipVisPinOpen && !moreMenuOpen && !batchModalOpen) return;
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
      if (
        visMenuOpen &&
        target &&
        !visBtnRef.current?.contains(target) &&
        !visMenuRef.current?.contains(target)
      ) {
        setVisMenuOpen(false);
      }
      if (
        clipVisPinOpen &&
        target &&
        !clipVisPinBtnRef.current?.contains(target) &&
        !clipVisPinMenuRef.current?.contains(target)
      ) {
        setClipVisPinOpen(false);
      }
      if (
        moreMenuOpen &&
        target &&
        !moreBtnRef.current?.contains(target) &&
        !moreMenuRef.current?.contains(target)
      ) {
        setMoreMenuOpen(false);
      }
      if (
        batchModalOpen &&
        target &&
        !moreBtnRef.current?.contains(target) &&
        !batchModalRef.current?.contains(target)
      ) {
        setBatchModalOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(false);
        setHelpOpen(false);
        setVisMenuOpen(false);
        setClipVisPinOpen(false);
        setMoreMenuOpen(false);
        setBatchModalOpen(false);
      }
    };
    const onResize = () => {
      setExportMenuOpen(false);
      setHelpOpen(false);
      setVisMenuOpen(false);
      setClipVisPinOpen(false);
      setMoreMenuOpen(false);
      setBatchModalOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [exportMenuOpen, helpOpen, visMenuOpen, clipVisPinOpen, moreMenuOpen, batchModalOpen]);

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
    (rawSec: number, excludeIds?: Set<string> | string, forceOn = false): { snapped: number; guide: number | null } => {
      if (!magnetEnabledRef.current && !forceOn) {
        return { snapped: Number(rawSec.toFixed(2)), guide: null };
      }
      const threshold = Math.max(0.03, (projectRef.current.durationSec / zoomLevelRef.current) * 0.014);
      let best = rawSec;
      let bestDist = threshold;
      let guide: number | null = null;
      const isExcluded = (id: string) =>
        typeof excludeIds === 'string' ? id === excludeIds : excludeIds ? excludeIds.has(id) : false;

      // Only snap clips to the playhead (when excludeIds is provided); when scrubbing the playhead itself (no excludeIds), never self-snap!
      if (excludeIds !== undefined) {
        const liveT = getLiveTime();
        const dPlay = Math.abs(rawSec - liveT);
        if (dPlay < bestDist) {
          bestDist = dPlay;
          best = liveT;
          guide = liveT;
        }
      }

      if (projectRef.current.markers) {
        for (const mk of projectRef.current.markers) {
          const dM = Math.abs(rawSec - mk.timeSec);
          if (dM < bestDist) {
            bestDist = dM;
            best = mk.timeSec;
            guide = mk.timeSec;
          }
        }
      }

      const wa = projectRef.current.workArea;
      if (wa?.enabled) {
        for (const edge of [wa.startSec, wa.endSec]) {
          const dW = Math.abs(rawSec - edge);
          if (dW < bestDist) {
            bestDist = dW;
            best = edge;
            guide = edge;
          }
        }
      }

      for (const tr of projectRef.current.tracks) {
        for (const c of tr.clips) {
          if (isExcluded(c.id)) continue;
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
    [getLiveTime, snapSec]
  );

  const dragRef = useRef<{
    mode: DragMode | 'marquee';
    trackId?: string;
    clipId?: string;
    originX: number;
    originY?: number;
    origStart: number;
    origEnd: number;
    rectLeft: number;
    rectTop?: number;
    rectWidth: number;
    pushedUndo?: boolean;
    batchOrig?: Array<{ id: string; origStart: number; origEnd: number }>;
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
    let edgePanRaf = 0;
    let latestEvent: PointerEvent | null = null;

    const getLiveTracksRect = (d: { rectLeft: number; rectWidth: number }) => {
      const el = tracksAreaRef.current;
      if (!el) return { left: d.rectLeft, width: d.rectWidth };
      const r = el.getBoundingClientRect();
      return { left: r.left, width: Math.max(1, r.width) };
    };

    const flushMove = () => {
      rafPending = 0;
      const e = latestEvent;
      const d = dragRef.current;
      if (!e || !d) return;

      const scroller = timelineScrollRef?.current;
      if (
        scroller &&
        scroller.scrollWidth > scroller.clientWidth + 2 &&
        (d.mode === 'scrub' || d.mode === 'move' || d.mode === 'resize-l' || d.mode === 'resize-r' || d.mode === 'audio-move')
      ) {
        const sRect = scroller.getBoundingClientRect();
        const edgeZone = 48;
        let panDelta = 0;
        if (e.clientX > sRect.right - edgeZone) {
          const over = e.clientX - (sRect.right - edgeZone);
          panDelta = Math.min(28, 3 + (over / edgeZone) * 16);
        } else if (e.clientX < sRect.left + edgeZone) {
          const over = (sRect.left + edgeZone) - e.clientX;
          panDelta = -Math.min(28, 3 + (over / edgeZone) * 16);
        }
        if (panDelta !== 0) {
          const prevScroll = scroller.scrollLeft;
          const nextScroll = Math.max(
            0,
            Math.min(scroller.scrollWidth - scroller.clientWidth, prevScroll + panDelta)
          );
          if (nextScroll !== prevScroll) {
            scroller.scrollLeft = nextScroll;
            const maxS = Math.max(1, scroller.scrollWidth - scroller.clientWidth);
            setScrollRatio(nextScroll / maxS);
            if (!edgePanRaf) {
              edgePanRaf = requestAnimationFrame(() => {
                edgePanRaf = 0;
                if (dragRef.current && latestEvent) flushMove();
              });
            }
          }
        }
      }

      if (d.mode === 'scrub') {
        const liveRect = getLiveTracksRect(d);
        const rawSec = pxToSec(e.clientX, liveRect.left, liveRect.width);
        const snapRes = magneticSnap(rawSec, undefined, e.shiftKey);
        onSeek(snapRes.snapped);
        setSnapGuideSec(snapRes.guide);
        return;
      }

      if (d.mode === 'audio-move') {
        const proj = projectRef.current;
        const liveRect = getLiveTracksRect(d);
        const deltaSec = ((e.clientX - d.originX + (d.rectLeft - liveRect.left)) / Math.max(1, liveRect.width)) * proj.durationSec;
        const rawStart = Math.max(0, d.origStart + deltaSec);
        const snapRes = magneticSnap(rawStart, '__audio__', e.shiftKey);
        const nextStart = Math.max(0, Number(snapRes.snapped.toFixed(2)));
        setSnapGuideSec(snapRes.guide);
        onUpdateAudioConfig?.({ startSec: nextStart });
        const audioDur = audioTrack?.durationSec ?? 0;
        if (audioDur > 0 && nextStart + audioDur > proj.durationSec) {
          const nextDur = Math.min(120, Math.ceil((nextStart + audioDur) * 2) / 2);
          onChangeProject((prev) => (nextDur > prev.durationSec ? { ...prev, durationSec: nextDur } : prev), {
            recordHistory: false,
          });
        }
        return;
      }

      if (d.mode === 'marquee' && lanesContainerRef.current) {
        const lanesRect = lanesContainerRef.current.getBoundingClientRect();
        const x1 = Math.min(d.originX, e.clientX) - lanesRect.left;
        const x2 = Math.max(d.originX, e.clientX) - lanesRect.left;
        const y1 = Math.min(d.originY ?? e.clientY, e.clientY) - lanesRect.top;
        const y2 = Math.max(d.originY ?? e.clientY, e.clientY) - lanesRect.top;
        if (x2 - x1 > 4 || y2 - y1 > 4) {
          marqueeDraggedRef.current = true;
        }
        setMarqueeRect({
          left: Math.max(0, x1),
          top: Math.max(0, y1),
          width: Math.max(2, x2 - x1),
          height: Math.max(2, y2 - y1),
        });
        const proj = projectRef.current;
        const t1 = (Math.max(0, x1) / Math.max(1, lanesRect.width)) * proj.durationSec;
        const t2 = (Math.min(lanesRect.width, x2) / Math.max(1, lanesRect.width)) * proj.durationSec;
        const rowH = trackRowHRef.current;
        const r1 = Math.max(0, Math.floor(y1 / rowH));
        const r2 = Math.min(proj.tracks.length - 1, Math.floor(y2 / rowH));
        const hitIds: string[] = [];
        for (let ri = r1; ri <= r2; ri++) {
          const tr = proj.tracks[ri];
          if (!tr || tr.locked) continue;
          for (const c of tr.clips) {
            if (c.endSec >= t1 && c.startSec <= t2) {
              hitIds.push(c.id);
            }
          }
        }
        setSelectedClipIds(hitIds);
        onSelectClip(hitIds[0] ?? null);
        return;
      }

      const proj = projectRef.current;
      const liveRect = getLiveTracksRect(d);
      const deltaPx = e.clientX - d.originX + (d.rectLeft - liveRect.left);
      const deltaYPx = Math.abs(e.clientY - (d.originY ?? e.clientY));
      if (!d.pushedUndo && Math.abs(deltaPx) < 2 && !(d.mode === 'move' && deltaYPx >= 4)) {
        return;
      }
      if (!d.pushedUndo) {
        d.pushedUndo = true;
        onPushUndoSnapshot?.();
      }
      const deltaSec = (deltaPx / Math.max(1, liveRect.width)) * proj.durationSec;
      const minLen = 0.08;

      // Batch move for multi-selected clips
      if (d.mode === 'move' && d.batchOrig && d.batchOrig.length > 1) {
        const batchSet = new Set(d.batchOrig.map((b) => b.id));
        const minOrigStart = Math.min(...d.batchOrig.map((b) => b.origStart));
        const maxOrigEnd = Math.max(...d.batchOrig.map((b) => b.origEnd));
        let clampedDelta = Math.max(-minOrigStart, Math.min(proj.durationSec - maxOrigEnd, deltaSec));
        const primaryRawStart = d.origStart + clampedDelta;
        const snapS = magneticSnap(primaryRawStart, batchSet);
        let nextGuide: number | null = null;
        if (snapS.guide !== null) {
          clampedDelta = Math.max(
            -minOrigStart,
            Math.min(proj.durationSec - maxOrigEnd, snapS.snapped - d.origStart)
          );
          nextGuide = snapS.guide;
        } else if (snapSec > 0) {
          clampedDelta = Math.max(
            -minOrigStart,
            Math.min(proj.durationSec - maxOrigEnd, Math.round(clampedDelta / snapSec) * snapSec)
          );
        }
        const origMap = new Map(d.batchOrig.map((b) => [b.id, b]));
        onChangeProject(
          (prev) => ({
            ...prev,
            tracks: prev.tracks.map((tr) =>
              tr.locked
                ? tr
                : {
                    ...tr,
                    clips: tr.clips.map((c) => {
                      const orig = origMap.get(c.id);
                      if (!orig) return c;
                      const ns = Number((orig.origStart + clampedDelta).toFixed(2));
                      const ne = Number((orig.origEnd + clampedDelta).toFixed(2));
                      return { ...c, startSec: ns, endSec: ne };
                    }),
                  }
            ),
          }),
          { recordHistory: false }
        );
        setSnapGuideSec(nextGuide);
        return;
      }

      let targetTrackId = d.trackId;
      if (d.mode === 'move' && lanesContainerRef.current) {
        const lanesRect = lanesContainerRef.current.getBoundingClientRect();
        const relY = e.clientY - lanesRect.top;
        const rowH = trackRowHRef.current;
        const rowIdx = Math.max(0, Math.min(proj.tracks.length - 1, Math.floor(relY / rowH)));
        if (proj.tracks[rowIdx] && !proj.tracks[rowIdx].locked) {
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
        let nextDurationSec = prev.durationSec;
        const destTrackId = targetTrackId || sourceTrackId;
        if (d.mode === 'move') {
          const len = d.origEnd - d.origStart;
          const rawStart = Math.max(0, Math.min(120 - len, d.origStart + deltaSec));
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
          finalStart = Math.max(0, Math.min(120 - len, finalStart));

          if (magnetEnabledRef.current) {
            const destTrack = prev.tracks.find((tr) => tr.id === destTrackId);
            if (destTrack) {
              for (const other of destTrack.clips) {
                if (other.id === movingClip.id) continue;
                const overlapAmt = Math.min(finalStart + len, other.endSec) - Math.max(finalStart, other.startSec);
                if (overlapAmt > 0.005 && overlapAmt < Math.min(len, other.endSec - other.startSec) * 0.48) {
                  const midMoving = finalStart + len * 0.5;
                  const midOther = (other.startSec + other.endSec) * 0.5;
                  if (midMoving < midOther && other.startSec - len >= 0) {
                    finalStart = other.startSec - len;
                    nextGuide = other.startSec;
                  } else {
                    finalStart = other.endSec;
                    nextGuide = other.endSec;
                  }
                }
              }
            }
          }

          const finalEnd = finalStart + len;
          if (finalEnd > nextDurationSec) {
            nextDurationSec = Math.min(120, Math.ceil(finalEnd * 2) / 2);
          }
          updatedClip = {
            ...movingClip,
            startSec: Number(finalStart.toFixed(2)),
            endSec: Number(finalEnd.toFixed(2)),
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
          const rawEnd = Math.min(120, Math.max(d.origStart + minLen, d.origEnd + deltaSec));
          const s = magneticSnap(rawEnd, movingClip.id);
          nextGuide = s.guide;
          const finalEnd = Math.min(120, Math.max(d.origStart + minLen, s.snapped));
          if (finalEnd > nextDurationSec) {
            nextDurationSec = Math.min(120, Math.ceil(finalEnd * 2) / 2);
          }
          updatedClip = {
            ...movingClip,
            endSec: Number(finalEnd.toFixed(2)),
          };
        }

        if (destTrackId === sourceTrackId) {
          return {
            ...prev,
            durationSec: nextDurationSec,
            tracks: prev.tracks.map((tr) =>
              tr.id !== sourceTrackId
                ? tr
                : { ...tr, clips: tr.clips.map((c) => (c.id === updatedClip.id ? updatedClip : c)) }
            ),
          };
        }

        return {
          ...prev,
          durationSec: nextDurationSec,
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
      setMarqueeRect(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      if (rafPending) cancelAnimationFrame(rafPending);
      if (edgePanRaf) cancelAnimationFrame(edgePanRaf);
    };
  }, [magneticSnap, onChangeProject, onSeek, onSelectClip, pxToSec, snapSec, timelineScrollRef]);

  // NLE Horizontal Navigation:
  // - Ctrl/Alt + Wheel: cursor-anchored smooth zoom (1x..12x)
  // - Wheel / Shift+Wheel / Trackpad swipe when zoomed in: smooth horizontal pan
  // - Middle-mouse drag (button === 1) or Alt+Drag: 1:1 hand panning
  useEffect(() => {
    const scroller = timelineScrollRef?.current;
    if (!scroller) return;

    const syncScrollRatio = () => {
      const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      setScrollRatio(maxScroll > 0 ? scroller.scrollLeft / maxScroll : 0);
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault();
        const rect = scroller.getBoundingClientRect();
        const relX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const prevZoom = zoomLevelRef.current;
        const prevScrollW = Math.max(1, scroller.scrollWidth);
        const anchorRatio = (scroller.scrollLeft + relX) / prevScrollW;
        const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
        const nextZoom = Number(Math.max(1, Math.min(12, prevZoom * factor)).toFixed(2));
        if (Math.abs(nextZoom - prevZoom) < 0.01) return;
        zoomLevelRef.current = nextZoom;
        setZoomLevel(nextZoom);
        requestAnimationFrame(() => {
          const nextScrollW = scroller.scrollWidth;
          scroller.scrollLeft = Math.max(0, anchorRatio * nextScrollW - relX);
          syncScrollRatio();
        });
      } else if (scroller.scrollWidth > scroller.clientWidth) {
        const delta =
          Math.abs(e.deltaX) > Math.abs(e.deltaY)
            ? e.deltaX
            : e.deltaY;
        if (Math.abs(delta) > 0.1) {
          e.preventDefault();
          scroller.scrollLeft += delta;
          syncScrollRatio();
        }
      }
    };

    let panStartX = 0;
    let panStartScroll = 0;
    let panning = false;

    const onMouseDown = (e: MouseEvent) => {
      if (scroller.scrollWidth <= scroller.clientWidth) return;
      if (e.button === 1 || (e.button === 0 && e.altKey)) {
        e.preventDefault();
        panning = true;
        panStartX = e.clientX;
        panStartScroll = scroller.scrollLeft;
        setIsHandPanning(true);
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!panning) return;
      scroller.scrollLeft = panStartScroll - (e.clientX - panStartX);
      syncScrollRatio();
    };
    const onMouseUp = () => {
      if (!panning) return;
      panning = false;
      setIsHandPanning(false);
    };

    scroller.addEventListener('wheel', onWheel, { passive: false });
    scroller.addEventListener('scroll', syncScrollRatio, { passive: true });
    scroller.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    syncScrollRatio();
    return () => {
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('scroll', syncScrollRatio);
      scroller.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [timelineScrollRef, zoomLevel]);

  const handleSplitSelected = useCallback(() => {
    const splitSec = getLiveTime();
    const targetIds = new Set(selectedClipIdsRef.current);
    if (targetIds.size === 0 && selectedClipId) targetIds.add(selectedClipId);
    onChangeProject((prev) => {
      let changed = false;
      const tracks = prev.tracks.map((tr) => {
        if (tr.locked) return tr;
        const nextClips: TimelineClip[] = [];
        for (const c of tr.clips) {
          const shouldSplit =
            targetIds.size > 0
              ? targetIds.has(c.id)
              : splitSec > c.startSec + 0.06 && splitSec < c.endSec - 0.06;
          if (shouldSplit) {
            const pair = splitClipAtTime(c, splitSec);
            if (pair) {
              nextClips.push(pair[0], pair[1]);
              changed = true;
              continue;
            }
          }
          nextClips.push(c);
        }
        return changed ? { ...tr, clips: nextClips } : tr;
      });
      return changed ? { ...prev, tracks } : prev;
    });
  }, [getLiveTime, onChangeProject, selectedClipId]);

  const handleToggleMarkerAtPlayhead = useCallback(() => {
    const t = Number(getLiveTime().toFixed(2));
    onChangeProject((prev) => {
      const existing = prev.markers || [];
      const near = existing.find((m) => Math.abs(m.timeSec - t) < 0.06);
      if (near) {
        return { ...prev, markers: existing.filter((m) => m.id !== near.id) };
      }
      const mk: TimelineMarker = {
        id: uid('mk'),
        timeSec: t,
        label: `M${existing.length + 1}`,
        color: '#F59E0B',
      };
      return { ...prev, markers: [...existing, mk].sort((a, b) => a.timeSec - b.timeSec) };
    });
  }, [getLiveTime, onChangeProject]);

  const handleSetWorkAreaEdge = useCallback(
    (edge: 'in' | 'out') => {
      const t = Number(getLiveTime().toFixed(2));
      onChangeProject((prev) => {
        const cur = prev.workArea || { startSec: 0, endSec: prev.durationSec, enabled: true };
        if (edge === 'in') {
          const startSec = Math.max(0, Math.min(prev.durationSec - 0.1, t));
          const endSec = Math.max(startSec + 0.1, Math.min(prev.durationSec, cur.endSec));
          return { ...prev, workArea: { startSec, endSec, enabled: true } };
        }
        const endSec = Math.max(0.1, Math.min(prev.durationSec, t));
        const startSec = Math.max(0, Math.min(endSec - 0.1, cur.startSec));
        return { ...prev, workArea: { startSec, endSec, enabled: true } };
      });
    },
    [getLiveTime, onChangeProject]
  );

  const handleToggleWorkArea = useCallback(() => {
    onChangeProject((prev) => {
      const cur = prev.workArea || { startSec: 0, endSec: prev.durationSec, enabled: false };
      return { ...prev, workArea: { ...cur, enabled: !cur.enabled } };
    });
  }, [onChangeProject]);

  const handleTimeStretchSelected = useCallback(
    (factor: number) => {
      const ids = new Set(selectedClipIdsRef.current);
      if (ids.size === 0 && selectedClipId) ids.add(selectedClipId);
      if (ids.size === 0) return;
      onChangeProject((prev) => {
        const picked: TimelineClip[] = [];
        for (const tr of prev.tracks) {
          if (tr.locked) continue;
          for (const c of tr.clips) {
            if (ids.has(c.id)) picked.push(c);
          }
        }
        if (picked.length === 0) return prev;
        const anchor = Math.min(...picked.map((c) => c.startSec));
        return {
          ...prev,
          tracks: prev.tracks.map((tr) =>
            tr.locked
              ? tr
              : {
                  ...tr,
                  clips: tr.clips.map((c) => {
                    if (!ids.has(c.id)) return c;
                    const ns = Math.max(0, Math.min(prev.durationSec - 0.08, anchor + (c.startSec - anchor) * factor));
                    const ne = Math.max(ns + 0.08, Math.min(prev.durationSec, anchor + (c.endSec - anchor) * factor));
                    return { ...c, startSec: Number(ns.toFixed(2)), endSec: Number(ne.toFixed(2)) };
                  }),
                }
          ),
        };
      });
    },
    [onChangeProject, selectedClipId]
  );

  const handleNudgeSelected = useCallback(
    (deltaSec: number) => {
      const ids = new Set(selectedClipIdsRef.current);
      if (ids.size === 0 && selectedClipId) ids.add(selectedClipId);
      if (ids.size === 0) return;
      onChangeProject((prev) => {
        const picked: TimelineClip[] = [];
        for (const tr of prev.tracks) {
          if (tr.locked) continue;
          for (const c of tr.clips) {
            if (ids.has(c.id)) picked.push(c);
          }
        }
        if (picked.length === 0) return prev;
        const minS = Math.min(...picked.map((c) => c.startSec));
        const maxE = Math.max(...picked.map((c) => c.endSec));
        const clamped = Math.max(-minS, Math.min(prev.durationSec - maxE, deltaSec));
        if (Math.abs(clamped) < 0.001) return prev;
        return {
          ...prev,
          tracks: prev.tracks.map((tr) =>
            tr.locked
              ? tr
              : {
                  ...tr,
                  clips: tr.clips.map((c) =>
                    !ids.has(c.id)
                      ? c
                      : {
                          ...c,
                          startSec: Number((c.startSec + clamped).toFixed(2)),
                          endSec: Number((c.endSec + clamped).toFixed(2)),
                        }
                  ),
                }
          ),
        };
      });
    },
    [onChangeProject, selectedClipId]
  );

  // NLE Keyboard Shortcuts: S (Split), I/O (Work Area), M (Marker), [/] (Jump Marker), Alt+Arrows (Nudge), Ctrl+C/V (Copy/Paste), Batch Del/Ctrl+D
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || targetEl?.isContentEditable) return;
      if (tag === 'INPUT') {
        const inputType = (targetEl as HTMLInputElement).type;
        if (
          inputType !== 'range' &&
          inputType !== 'checkbox' &&
          inputType !== 'radio' &&
          inputType !== 'color' &&
          inputType !== 'button'
        ) {
          return;
        }
      }

      const lower = e.key.toLowerCase();
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (lower === 's') {
          e.preventDefault();
          handleSplitSelected();
          return;
        }
        if (lower === 'i') {
          e.preventDefault();
          handleSetWorkAreaEdge('in');
          return;
        }
        if (lower === 'o') {
          e.preventDefault();
          handleSetWorkAreaEdge('out');
          return;
        }
        if (lower === 'm') {
          e.preventDefault();
          handleToggleMarkerAtPlayhead();
          return;
        }
        if (lower === 'n') {
          e.preventDefault();
          setMagnetEnabled((v) => !v);
          return;
        }
        if (e.key === '[' || e.key === ']') {
          const markers = projectRef.current.markers || [];
          if (markers.length === 0) return;
          e.preventDefault();
          const t = getLiveTime();
          if (e.key === '[') {
            const prevMk = [...markers].reverse().find((m) => m.timeSec < t - 0.03);
            if (prevMk) onSeek(prevMk.timeSec);
          } else {
            const nextMk = markers.find((m) => m.timeSec > t + 0.03);
            if (nextMk) onSeek(nextMk.timeSec);
          }
          return;
        }
      }

      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const step = e.shiftKey ? 0.25 : Math.max(0.05, snapSec || 0.05);
        handleNudgeSelected(e.key === 'ArrowLeft' ? -step : step);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && lower === 'c') {
        const ids = new Set(selectedClipIdsRef.current);
        if (ids.size === 0 && selectedClipId) ids.add(selectedClipId);
        if (ids.size === 0) return;
        const items: Array<{ trackId: string; clip: TimelineClip }> = [];
        for (const tr of projectRef.current.tracks) {
          for (const c of tr.clips) {
            if (ids.has(c.id)) items.push({ trackId: tr.id, clip: c });
          }
        }
        if (items.length > 0) {
          const minS = Math.min(...items.map((x) => x.clip.startSec));
          clipboardRef.current = items.map((x) => ({
            trackId: x.trackId,
            clip: {
              ...x.clip,
              params: { ...x.clip.params },
              ...(x.clip.bezier ? { bezier: [...x.clip.bezier] as [number, number, number, number] } : {}),
              ...(x.clip.visibility ? { visibility: { ...x.clip.visibility } } : {}),
              ...(x.clip.zOverrides ? { zOverrides: { ...x.clip.zOverrides } } : {}),
              ...(x.clip.pinOffsets ? { pinOffsets: clonePinOffsets(x.clip.pinOffsets) } : {}),
            },
            offsetSec: x.clip.startSec - minS,
          }));
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && lower === 'v' && clipboardRef.current.length > 0) {
        e.preventDefault();
        const pasteAt = getLiveTime();
        const curProj = projectRef.current;
        const additions = new Map<string, TimelineClip[]>();
        const newIds: string[] = [];
        for (const item of clipboardRef.current) {
          const len = Math.max(0.08, item.clip.endSec - item.clip.startSec);
          const ns = Math.max(0, Math.min(curProj.durationSec - len, pasteAt + item.offsetSec));
          const ne = Math.min(curProj.durationSec, ns + len);
          const clone: TimelineClip = {
            ...item.clip,
            id: uid('clip'),
            startSec: Number(ns.toFixed(2)),
            endSec: Number(ne.toFixed(2)),
            params: { ...item.clip.params },
            ...(item.clip.bezier ? { bezier: [...item.clip.bezier] as [number, number, number, number] } : {}),
            ...(item.clip.visibility ? { visibility: { ...item.clip.visibility } } : {}),
            ...(item.clip.zOverrides ? { zOverrides: { ...item.clip.zOverrides } } : {}),
            ...(item.clip.pinOffsets ? { pinOffsets: clonePinOffsets(item.clip.pinOffsets) } : {}),
          };
          const validTrack =
            curProj.tracks.find((t) => t.id === item.trackId && !t.locked)?.id ||
            curProj.tracks.find((t) => !t.locked)?.id;
          if (validTrack) {
            newIds.push(clone.id);
            const list = additions.get(validTrack) || [];
            list.push(clone);
            additions.set(validTrack, list);
          }
        }
        if (additions.size > 0) {
          onChangeProject((prev) => ({
            ...prev,
            tracks: prev.tracks.map((tr) => {
              const add = additions.get(tr.id);
              return add ? { ...tr, clips: [...tr.clips, ...add] } : tr;
            }),
          }));
          setSelectedClipIds(newIds);
          onSelectClip(newIds[0]);
        }
        return;
      }

      // Batch Delete / Duplicate when multi-selecting (>1 clip)
      if (selectedClipIdsRef.current.length > 1) {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          e.stopPropagation();
          const ids = new Set(selectedClipIdsRef.current);
          onChangeProject((prev) => ({
            ...prev,
            tracks: prev.tracks.map((tr) =>
              tr.locked ? tr : { ...tr, clips: tr.clips.filter((c) => !ids.has(c.id)) }
            ),
          }));
          setSelectedClipIds([]);
          onSelectClip(null);
          return;
        }
        if ((e.ctrlKey || e.metaKey) && lower === 'd') {
          e.preventDefault();
          e.stopPropagation();
          const ids = new Set(selectedClipIdsRef.current);
          const curProj = projectRef.current;
          const clonesByTrack = new Map<string, TimelineClip[]>();
          const dupIds: string[] = [];
          for (const tr of curProj.tracks) {
            if (tr.locked) continue;
            const clones: TimelineClip[] = [];
            for (const c of tr.clips) {
              if (!ids.has(c.id)) continue;
              const len = c.endSec - c.startSec;
              const ns = Math.min(curProj.durationSec - len, c.endSec + 0.12);
              const clone: TimelineClip = {
                ...c,
                id: uid('clip'),
                startSec: Number(Math.max(0, ns).toFixed(2)),
                endSec: Number(Math.min(curProj.durationSec, Math.max(0, ns) + len).toFixed(2)),
                params: { ...c.params },
                ...(c.bezier ? { bezier: [...c.bezier] as [number, number, number, number] } : {}),
                ...(c.visibility ? { visibility: { ...c.visibility } } : {}),
                ...(c.zOverrides ? { zOverrides: { ...c.zOverrides } } : {}),
                ...(c.pinOffsets ? { pinOffsets: clonePinOffsets(c.pinOffsets) } : {}),
              };
              dupIds.push(clone.id);
              clones.push(clone);
            }
            if (clones.length > 0) clonesByTrack.set(tr.id, clones);
          }
          if (dupIds.length > 0) {
            onChangeProject((prev) => ({
              ...prev,
              tracks: prev.tracks.map((tr) => {
                const add = clonesByTrack.get(tr.id);
                return add && !tr.locked ? { ...tr, clips: [...tr.clips, ...add] } : tr;
              }),
            }));
            setSelectedClipIds(dupIds);
            onSelectClip(dupIds[0]);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    getLiveTime,
    handleNudgeSelected,
    handleSetWorkAreaEdge,
    handleSplitSelected,
    handleToggleMarkerAtPlayhead,
    onChangeProject,
    onSeek,
    onSelectClip,
    selectedClipId,
    snapSec,
  ]);

  const startScrub = (e: React.PointerEvent) => {
    e.preventDefault();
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
    const rawSec = pxToSec(e.clientX, rect.left, rect.width);
    onSeek(e.shiftKey ? magneticSnap(rawSec).snapped : rawSec);
  };

  const startMarquee = (e: React.PointerEvent) => {
    if (e.button !== 0 || !lanesContainerRef.current) return;
    marqueeDraggedRef.current = false;
    const rect = lanesContainerRef.current.getBoundingClientRect();
    dragRef.current = {
      mode: 'marquee',
      originX: e.clientX,
      originY: e.clientY,
      origStart: 0,
      origEnd: 0,
      rectLeft: rect.left,
      rectTop: rect.top,
      rectWidth: rect.width,
    };
  };

  const startClipDrag = (
    e: React.PointerEvent,
    mode: 'move' | 'resize-l' | 'resize-r',
    trackId: string,
    clip: TimelineClip
  ) => {
    e.stopPropagation();
    const tr = projectRef.current.tracks.find((t) => t.id === trackId);
    if (tr?.locked) return;
    const rect = tracksAreaRef.current?.getBoundingClientRect();
    if (!rect) return;

    if (e.shiftKey && mode === 'move') {
      setSelectedClipIds((prev) => {
        const next = prev.includes(clip.id) ? prev.filter((id) => id !== clip.id) : [...prev, clip.id];
        onSelectClip(next[next.length - 1] ?? null);
        return next;
      });
      setSelectedTrackId(trackId);
      return;
    }

    const activeIds = selectedClipIdsRef.current.includes(clip.id)
      ? selectedClipIdsRef.current
      : [clip.id];
    if (!selectedClipIdsRef.current.includes(clip.id)) {
      setSelectedClipIds([clip.id]);
    }

    let batchOrig: Array<{ id: string; origStart: number; origEnd: number }> | undefined;
    if (mode === 'move' && activeIds.length > 1) {
      const idSet = new Set(activeIds);
      batchOrig = [];
      for (const track of projectRef.current.tracks) {
        if (track.locked) continue;
        for (const c of track.clips) {
          if (idSet.has(c.id)) {
            batchOrig.push({ id: c.id, origStart: c.startSec, origEnd: c.endSec });
          }
        }
      }
    }

    onSelectClip(clip.id);
    setSelectedTrackId(trackId);
    dragRef.current = {
      mode,
      trackId,
      clipId: clip.id,
      originX: e.clientX,
      originY: e.clientY,
      origStart: clip.startSec,
      origEnd: clip.endSec,
      rectLeft: rect.left,
      rectWidth: rect.width,
      pushedUndo: false,
      batchOrig,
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
    if (projectRef.current.tracks.find((t) => t.id === trackId)?.locked) return;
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
    if (projectRef.current.tracks.find((t) => t.id === trackId)?.locked) return;
    const rect = tracksAreaRef.current?.getBoundingClientRect();
    const dropSec = rect ? pxToSec(e.clientX, rect.left, rect.width) : getLiveTime();
    const presetId = e.dataTransfer.getData('application/x-komarig-preset');
    if (presetId && onDropPresetAt) {
      setSelectedTrackId(trackId);
      onDropPresetAt(presetId, dropSec, trackId);
      return;
    }
    const macroId = e.dataTransfer.getData('application/x-komarig-macro');
    if (macroId && onDropMacroAt) {
      setSelectedTrackId(trackId);
      onDropMacroAt(macroId, dropSec, trackId);
      return;
    }
    const paramKey = readDraggedParam(e);
    if (!paramKey) return;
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
    const rect = tracksAreaRef.current?.getBoundingClientRect();
    const dropSec = rect ? pxToSec(e.clientX, rect.left, rect.width) : getLiveTime();
    const presetId = e.dataTransfer.getData('application/x-komarig-preset');
    if (presetId && onDropPresetAt) {
      onDropPresetAt(presetId, dropSec);
      return;
    }
    const macroId = e.dataTransfer.getData('application/x-komarig-macro');
    if (macroId && onDropMacroAt) {
      onDropMacroAt(macroId, dropSec);
      return;
    }
    const paramKey = readDraggedParam(e);
    if (!paramKey) return;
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
        tr.id !== selectedClipTrackId || tr.locked
          ? tr
          : {
              ...tr,
              clips: tr.clips.map((c) => (c.id === selectedClip!.id ? { ...c, ...patch } : c)),
            }
      ),
    }));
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

  const visibilityTargets = [
    ...(parts ?? []).map((p) => ({ id: p.id, name: p.name })),
    ...(stickers ?? []).map((s) => ({ id: s.id, name: `[Sticker] ${s.name}` })),
  ];

  const handleInsertVisibilityClip = () => {
    if (visibilityTargets.length === 0) return;
    const targetPart = visibilityTargets.find((p) => p.id === visPartId) ?? visibilityTargets[0];
    if (!targetPart) return;
    const liveTime = getLiveTime();
    const label = `${visVisible ? 'Hiện' : 'Ẩn'}: ${targetPart.name}`;
    const rawClip = createVisibilityClip(liveTime, targetPart.id, visVisible, label);
    const targetTrackId =
      project.tracks.find((t) => t.id === selectedTrackId && !t.locked)?.id ||
      project.tracks.find((t) => !t.locked)?.id ||
      project.tracks[0]?.id;
    if (!targetTrackId) return;
    const clampedStart = Math.max(0, Math.min(project.durationSec - 0.15, rawClip.startSec));
    const clampedEnd = Math.min(project.durationSec, Math.max(clampedStart + 0.12, rawClip.endSec));
    const finalClip: TimelineClip = {
      ...rawClip,
      startSec: Number(clampedStart.toFixed(2)),
      endSec: Number(clampedEnd.toFixed(2)),
    };
    onChangeProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((tr) =>
        tr.id === targetTrackId ? { ...tr, clips: [...tr.clips, finalClip] } : tr
      ),
    }));
    onSelectClip(finalClip.id);
    setSelectedClipIds([finalClip.id]);
    setVisMenuOpen(false);
  };

  const handleReorderTrack = (trackId: string, dir: -1 | 1) => {
    onChangeProject((prev) => {
      const idx = prev.tracks.findIndex((t) => t.id === trackId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.tracks.length) return prev;
      const tracks = [...prev.tracks];
      const [moved] = tracks.splice(idx, 1);
      tracks.splice(nextIdx, 0, moved);
      return { ...prev, tracks };
    });
  };

  const handleCycleTrackColor = (trackId: string) => {
    onChangeProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t, i) => {
        if (t.id !== trackId) return t;
        const curColor = t.color || TRACK_COLORS[i % TRACK_COLORS.length];
        const curIdx = TRACK_COLORS.indexOf(curColor);
        const nextColor = TRACK_COLORS[(curIdx + 1) % TRACK_COLORS.length];
        return { ...t, color: nextColor };
      }),
    }));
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

  const visEntries = selectedClip?.visibility ? Object.entries(selectedClip.visibility) : [];
  const pinEntries = selectedClip?.pinOffsets ? Object.entries(selectedClip.pinOffsets) : [];
  const zEntries = selectedClip?.zOverrides ? Object.entries(selectedClip.zOverrides) : [];
  const availablePins = (customPins ?? []).filter((p) => !(p.id in (selectedClip?.pinOffsets ?? {})));
  const activeInspectorPinId = availablePins.some((p) => p.id === inspectorPinId)
    ? inspectorPinId
    : (availablePins[0]?.id ?? '');

  return (
    <section className="h-full min-h-0 border-t border-[#E4DFD5] bg-[#FAF8F4] flex flex-col select-none z-20">
      {/* TOP TRANSPORT BAR (Compact, Icon-First, Hover Tooltips) */}
      <div className="h-10 shrink-0 px-2.5 border-b border-[#EAE5DC] bg-white/95 flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 shrink-0">
          <Tip text="Về 0.00s (0 / Home)">
            <button
              type="button"
              onClick={() => onSeek(0)}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#DFD9CE] bg-white hover:border-[#254EDB]/50 text-[#4C4843] hover:text-[#254EDB] cursor-pointer shrink-0"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
          </Tip>

          <Tip text="Phát / Tạm dừng (Space)">
            <button
              type="button"
              onClick={onTogglePlay}
              className={`h-7 inline-flex items-center justify-center gap-1 rounded-md px-2.5 text-[11px] font-semibold transition cursor-pointer shrink-0 ${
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
              className={`h-7 w-7 inline-flex items-center justify-center rounded-md border transition cursor-pointer shrink-0 ${
                isLooping
                  ? 'border-[#254EDB]/40 bg-[#EEF2FD] text-[#254EDB]'
                  : 'border-[#DFD9CE] bg-white text-[#66615B]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>
          </Tip>

          <Tip text={magnetEnabled ? 'Nam châm hít đang BẬT (phím N) — Hít Playhead, mép Clip & chống đè' : 'Nam châm đang TẮT (phím N) — Di chuyển tự do & cho phép chồng crossfade'}>
            <button
              type="button"
              onClick={() => setMagnetEnabled((v) => !v)}
              className={`h-7 w-7 inline-flex items-center justify-center rounded-md border transition cursor-pointer shrink-0 ${
                magnetEnabled
                  ? 'border-[#254EDB]/40 bg-[#EEF2FD] text-[#254EDB]'
                  : 'border-[#DFD9CE] bg-white text-[#66615B]'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" />
            </button>
          </Tip>

          <Tip text={`Chiều cao Track: ${trackDensity === 'compact' ? 'Gọn (40px)' : trackDensity === 'tall' ? 'Rộng lớn (66px)' : 'Thoáng (52px)'} — Bấm để đổi`}>
            <button
              type="button"
              onClick={() =>
                setTrackDensity((d) => (d === 'normal' ? 'tall' : d === 'tall' ? 'compact' : 'normal'))
              }
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#DFD9CE] bg-white hover:border-[#254EDB]/50 text-[#4C4843] hover:text-[#254EDB] transition cursor-pointer shrink-0"
            >
              <Rows3 className="w-3.5 h-3.5" />
            </button>
          </Tip>

          <div className="h-7 inline-flex items-center gap-0.5 rounded-md border border-[#E4DFD5] bg-[#F5F2EB] px-2 font-mono-num text-[10.5px] text-[#1A1917] leading-none shrink-0">
            <span ref={timecodeTextRef} className="min-w-[36px]">
              {currentTime.toFixed(2)}s
            </span>
            <span className="text-[#9E978D]">/</span>
            <input
              type="number"
              min={0.5}
              max={120}
              step={0.5}
              value={project.durationSec}
              onChange={(e) => {
                const v = Math.max(0.5, Math.min(120, parseFloat(e.target.value) || 3));
                onChangeProject((prev) => ({ ...prev, durationSec: v }));
              }}
              className="w-7 bg-transparent text-right font-mono-num text-[11px] font-semibold focus:outline-none"
            />
            <span className="text-[#9E978D] -ml-0.5">s</span>
          </div>

          <div className="h-4 w-[1px] bg-[#E4DFD5] mx-0.5 shrink-0" />

          <Tip text="Thêm Clip trống tại kim thời gian">
            <button
              type="button"
              onClick={() => addClipToTrack(createEmptyClip(currentTime))}
              className="h-7 inline-flex items-center justify-center gap-1 rounded-md border border-[#DFD9CE] bg-white hover:border-[#254EDB]/50 hover:text-[#254EDB] px-2 text-[10.5px] font-medium text-[#2A2825] leading-none cursor-pointer shrink-0"
            >
              <Plus className="w-3 h-3" />
              <span>Clip</span>
            </button>
          </Tip>

          {visibilityTargets.length > 0 && (
            <Tip text="Thêm clip bật/tắt lớp (Visibility) tại vị trí playhead">
              <button
                ref={visBtnRef}
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  setHelpOpen(false);
                  setClipVisPinOpen(false);
                  setMoreMenuOpen(false);
                  setBatchModalOpen(false);
                  setVisMenuOpen((v) => {
                    const next = !v;
                    if (next) setVisPos(computePopoverPos(visBtnRef.current, 236, 150, 'left'));
                    return next;
                  });
                }}
                className={`h-7 inline-flex items-center justify-center gap-1 rounded-md border px-2 text-[10.5px] font-semibold leading-none cursor-pointer shrink-0 ${
                  visMenuOpen
                    ? 'border-[#0D9488] bg-[#CCFBF1] text-[#0F766E]'
                    : 'border-[#0D9488]/35 bg-[#F0FDFA] hover:bg-[#CCFBF1]/70 text-[#0F766E]'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>+ Vis</span>
              </button>
            </Tip>
          )}

          {visMenuOpen &&
            visPos &&
            visibilityTargets.length > 0 &&
            createPortal(
              <div
                ref={visMenuRef}
                style={{
                  left: visPos.left,
                  top: visPos.top,
                  transform: visPos.openBelow ? 'none' : 'translateY(-100%)',
                }}
                className="fixed w-[236px] rounded-lg border border-[#DFD9CE] bg-white p-2.5 shadow-2xl z-[9990] text-[11px] space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold text-[#0F766E] flex items-center gap-1">
                    <Eye className="w-3 h-3" />
                    Chèn clip Visibility
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisMenuOpen(false)}
                    className="text-[#94A3B8] hover:text-[#1A1917] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <select
                  value={visPartId}
                  onChange={(e) => setVisPartId(e.target.value)}
                  className="w-full rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[10.5px] text-[#1A1917] focus:outline-none focus:border-[#0D9488]"
                >
                  {visibilityTargets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setVisVisible(false)}
                    className={`px-2 py-1 rounded border text-[10.5px] font-medium cursor-pointer ${
                      !visVisible
                        ? 'border-rose-400 bg-rose-50 text-rose-700 font-semibold'
                        : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C5750]'
                    }`}
                  >
                    Ẩn lớp
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisVisible(true)}
                    className={`px-2 py-1 rounded border text-[10.5px] font-medium cursor-pointer ${
                      visVisible
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-700 font-semibold'
                        : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C5750]'
                    }`}
                  >
                    Hiện lớp
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleInsertVisibilityClip}
                  className="w-full rounded-md bg-[#0D9488] hover:bg-[#0F766E] text-white py-1 text-[10.5px] font-semibold cursor-pointer"
                >
                  Chèn
                </button>
              </div>,
              document.body
            )}

          <Tip text="Chèn nhanh clip Pop!">
            <button
              type="button"
              onClick={() => addClipToTrack(createPopClip(currentTime), 'track_mouth')}
              className="h-7 inline-flex items-center justify-center gap-1 rounded-md border border-[#E85D2A]/35 bg-[#FFF5F0] hover:bg-[#FFE8DC] px-2 text-[10.5px] font-semibold text-[#C84314] leading-none cursor-pointer shrink-0"
            >
              <Sparkles className="w-3 h-3" />
              <span>Pop!</span>
            </button>
          </Tip>

          <Tip text="Nạp file nhạc / tiếng Pop (.mp3, .wav)">
            <button
              type="button"
              onClick={() => importAudioRef.current?.click()}
              className={`h-7 inline-flex items-center justify-center gap-1 rounded-md border px-2 text-[10.5px] font-medium leading-none cursor-pointer shrink-0 ${
                audioTrack
                  ? 'border-[#254EDB]/35 bg-[#EEF2FD] text-[#254EDB]'
                  : 'border-[#DFD9CE] bg-white text-[#4C4843] hover:text-[#254EDB]'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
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
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Work Area In/Out & Marker Controls */}
          <div className="h-7 inline-flex items-center rounded-md border border-[#E2DDD3] bg-[#F5F2EB] p-0.5 text-[11px] font-mono-num leading-none shrink-0">
            <Tip text="Đặt điểm bắt đầu vùng lặp Work Area (I)">
              <button
                type="button"
                onClick={() => handleSetWorkAreaEdge('in')}
                className="h-full px-1.5 inline-flex items-center justify-center rounded text-[#5C5750] hover:bg-white hover:text-[#254EDB] cursor-pointer"
              >
                I
              </button>
            </Tip>
            <Tip text="Bật/tắt lặp riêng trong vùng Work Area">
              <button
                type="button"
                onClick={handleToggleWorkArea}
                className={`h-full px-1.5 inline-flex items-center justify-center rounded font-semibold cursor-pointer ${
                  project.workArea?.enabled
                    ? 'bg-[#254EDB] text-white'
                    : 'text-[#6D675F] hover:bg-white'
                }`}
              >
                WA
              </button>
            </Tip>
            <Tip text="Đặt điểm kết thúc vùng lặp Work Area (O)">
              <button
                type="button"
                onClick={() => handleSetWorkAreaEdge('out')}
                className="h-full px-1.5 inline-flex items-center justify-center rounded text-[#5C5750] hover:bg-white hover:text-[#254EDB] cursor-pointer"
              >
                O
              </button>
            </Tip>
          </div>

          <Tip text="Cắm / gỡ cờ Marker tại playhead (M) · Nhảy mốc: [ / ]">
            <button
              type="button"
              onClick={handleToggleMarkerAtPlayhead}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#DFD9CE] bg-white hover:border-[#F59E0B] text-[#B45309] cursor-pointer shrink-0"
            >
              <Flag className="w-3.5 h-3.5" />
            </button>
          </Tip>

          {/* Compact active zoom indicator (click to reset Fit 1x; full zoom presets in ⋯ menu) */}
          {Math.abs(zoomLevel - 1) >= 0.05 && (
            <Tip text="Đặt lại thu phóng về Fit (1×) · Ctrl+Cuộn để thu phóng mượt">
              <button
                type="button"
                onClick={() => setZoomLevel(1)}
                className="h-7 inline-flex items-center justify-center px-2 rounded-md border border-[#254EDB]/30 bg-[#EEF2FD] hover:bg-[#E0E7FF] text-[10px] font-mono-num font-semibold text-[#254EDB] leading-none cursor-pointer shrink-0"
              >
                {zoomLevel.toFixed(1)}×
              </button>
            </Tip>
          )}

          <Tip text="Hoàn tác (Ctrl+Z)">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#DFD9CE] bg-white text-[#4C4843] disabled:opacity-35 cursor-pointer shrink-0"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          </Tip>
          <Tip text="Làm lại (Ctrl+Y)">
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#DFD9CE] bg-white text-[#4C4843] disabled:opacity-35 cursor-pointer shrink-0"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </Tip>

          {/* Live Puppet Record Toggle */}
          {onTogglePuppetRecord && (
            <Tip text="Thu múa chuột / XY Pad trực tiếp (Overdub + nén RDP thành clip ramp)">
              <button
                type="button"
                onClick={onTogglePuppetRecord}
                className={`h-7 inline-flex items-center justify-center gap-1 px-2 rounded-md border text-[10.5px] font-semibold leading-none cursor-pointer transition-colors shrink-0 ${
                  isPuppetRecording
                    ? 'border-[#7C3AED] bg-[#7C3AED] text-white animate-pulse'
                    : 'border-[#7C3AED]/35 bg-[#F5F3FF] hover:bg-[#EDE9FE] text-[#6D28D9]'
                }`}
              >
                <Radio className="w-3 h-3" />
                <span>{isPuppetRecording ? 'Dừng' : 'Puppet'}</span>
              </button>
            </Tip>
          )}

          {/* Export / Record Split Button */}
          <div ref={exportBtnRef} className="relative flex items-center shrink-0">
            <div className="h-7 inline-flex items-stretch rounded-md overflow-hidden border border-[#DC2626]/35">
              <Tip text="Quay Timeline 60fps kèm âm thanh">
                <button
                  type="button"
                  onClick={() => onRecordTimeline('video')}
                  className={`h-full inline-flex items-center justify-center gap-1 px-2 text-[10.5px] font-semibold leading-none cursor-pointer ${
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
                  setVisMenuOpen(false);
                  setClipVisPinOpen(false);
                  setMoreMenuOpen(false);
                  setExportMenuOpen((v) => {
                    const next = !v;
                    if (next) setExportPos(computePopoverPos(exportBtnRef.current, 244, 360));
                    return next;
                  });
                }}
                className="h-full inline-flex items-center justify-center px-1.5 bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] border-l border-[#DC2626]/20 cursor-pointer"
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
                  className="fixed w-60 max-h-[78vh] overflow-y-auto atelier-scroll rounded-lg border border-[#DFD9CE] bg-white p-1.5 shadow-2xl z-[9990] text-[11px]"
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
                  {onChangeExportResolution && (
                    <div className="px-1.5 pb-1.5 mb-1 border-b border-[#EAE5DC]">
                      <div className="text-[10px] font-medium text-[#7A746B] mb-1">Độ phân giải xuất</div>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            { id: '720p', label: '720p', title: 'HD 720p (nhẹ, nhanh)' },
                            { id: '1080p', label: '1080p', title: 'Full HD 1080p (khuyên dùng)' },
                            { id: '2k', label: '2K', title: 'QHD 1440p (sắc nét)' },
                            { id: '4k', label: '4K', title: 'UHD 2160p (chất lượng cao nhất)' },
                          ] as Array<{ id: ExportResolutionPreset; label: string; title: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            title={opt.title}
                            onClick={() => onChangeExportResolution(opt.id)}
                            className={`px-1 py-1 rounded text-[10px] font-mono-num font-medium cursor-pointer transition-colors ${
                              exportResolution === opt.id
                                ? 'bg-[#254EDB] text-white font-semibold'
                                : 'bg-[#F5F2EB] text-[#4C4843] hover:bg-[#EAE5DC]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {onToggleSeamlessLoopExport && (
                    <label className="px-2 py-1.5 mb-1 border-b border-[#EAE5DC] flex items-center gap-2 text-[10.5px] text-[#2A2825] cursor-pointer hover:bg-[#F5F2EB] rounded">
                      <input
                        type="checkbox"
                        checked={Boolean(seamlessLoopExport)}
                        onChange={onToggleSeamlessLoopExport}
                        className="accent-[#254EDB] cursor-pointer"
                      />
                      <span>Loop mượt (Warm-up vật lý)</span>
                    </label>
                  )}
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
                      onRecordTimeline('webp');
                    }}
                    className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center gap-2 text-[#1A1917] cursor-pointer"
                  >
                    <Image className="w-3 h-3 text-[#7C3AED]" />
                    <span>WebP động (nhẹ · giữ Alpha)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onRecordTimeline('gif');
                    }}
                    className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center gap-2 text-[#1A1917] cursor-pointer"
                  >
                    <Film className="w-3 h-3 text-[#D97706]" />
                    <span>GIF động (nhẹ · tương thích rộng)</span>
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
          <input
            ref={videoToRigInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f && onExtractVideoToRig) onExtractVideoToRig(f);
            }}
          />
          <input
            ref={blueprintInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f && onImportMotionBlueprint) onImportMotionBlueprint(f);
            }}
          />

          <Tip text={isExpanded ? 'Thu gọn Timeline' : 'Mở rộng Timeline'}>
            <button
              type="button"
              onClick={onToggleExpand}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#DFD9CE] bg-white text-[#4C4843] hover:text-[#254EDB] cursor-pointer shrink-0"
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </Tip>

          {/* Secondary Timeline Tools Overflow Menu (⋯) */}
          <div className="relative">
            <Tip text="Tùy chọn khác (Thu phóng, Bố cục, Auto-Pop, Copy/Paste, JSON)">
              <button
                ref={moreBtnRef}
                type="button"
                aria-label="Tùy chọn Timeline"
                onClick={() => {
                  setExportMenuOpen(false);
                  setHelpOpen(false);
                  setVisMenuOpen(false);
                  setClipVisPinOpen(false);
                  setMoreMenuOpen((v) => {
                    const next = !v;
                    if (next) setMorePos(computePopoverPos(moreBtnRef.current, 248, 390));
                    return next;
                  });
                }}
                className={`h-7 w-7 inline-flex items-center justify-center rounded-md border transition cursor-pointer shrink-0 ${
                  moreMenuOpen
                    ? 'border-[#254EDB] bg-[#EEF2FD] text-[#254EDB]'
                    : 'border-[#DFD9CE] bg-white text-[#4C4843] hover:text-[#254EDB]'
                }`}
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </Tip>
            {moreMenuOpen &&
              morePos &&
              createPortal(
                <div
                  ref={moreMenuRef}
                  style={{
                    left: morePos.left,
                    top: morePos.top,
                    transform: morePos.openBelow ? 'none' : 'translateY(-100%)',
                  }}
                  className="fixed w-60 max-h-[78vh] overflow-y-auto atelier-scroll rounded-lg border border-[#DFD9CE] bg-white p-1.5 shadow-2xl z-[9990] text-[11px]"
                >
                  {/* Zoom Presets */}
                  <div className="px-1.5 pb-1.5 mb-1 border-b border-[#EAE5DC]">
                    <div className="flex items-center justify-between text-[10px] font-medium text-[#7A746B] mb-1">
                      <span>Thu phóng (Ctrl+Cuộn)</span>
                      <span className="font-mono-num text-[#254EDB] font-semibold">
                        {zoomLevel.toFixed(1)}×
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {([1, 2, 4] as const).map((z) => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => {
                            setZoomLevel(z);
                            setMoreMenuOpen(false);
                          }}
                          className={`px-1.5 py-1 rounded text-[10px] font-mono-num font-medium cursor-pointer transition-colors ${
                            Math.abs(zoomLevel - z) < 0.05
                              ? 'bg-[#254EDB] text-white'
                              : 'bg-[#F5F2EB] text-[#4C4843] hover:bg-[#EAE5DC]'
                          }`}
                        >
                          {z === 1 ? 'Fit (1×)' : `${z}×`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Layout Mode */}
                  <div className="px-1.5 pb-1.5 mb-1 border-b border-[#EAE5DC]">
                    <div className="text-[10px] font-medium text-[#7A746B] mb-1">Bố cục màn hình</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'portrait-right', label: 'Phải', icon: PanelRight },
                          { id: 'portrait-left', label: 'Trái', icon: PanelLeft },
                          { id: 'classic', label: '3 cột', icon: Columns3 },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              onChangeLayoutMode(opt.id);
                              setMoreMenuOpen(false);
                            }}
                            className={`inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                              layoutMode === opt.id
                                ? 'bg-[#254EDB] text-white'
                                : 'bg-[#F5F2EB] text-[#4C4843] hover:bg-[#EAE5DC]'
                            }`}
                          >
                            <Icon className="w-3 h-3 shrink-0" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Auto-Pop */}
                  <button
                    type="button"
                    disabled={!audioTrack}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onAutoPopFromAudio();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F3FF] flex items-center justify-between gap-2 text-[#6D28D9] disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <Wand2 className="w-3 h-3 shrink-0" />
                      <span>Auto-Pop theo sóng âm</span>
                    </span>
                    {!audioTrack && <span className="text-[9px] text-[#8C867C]">Cần Audio</span>}
                  </button>

                  {onMultiBandAudioReactive && (
                    <button
                      type="button"
                      disabled={!audioTrack}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onMultiBandAudioReactive();
                      }}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-[#EEF2FD] flex items-center justify-between gap-2 text-[#254EDB] disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Activity className="w-3 h-3 shrink-0" />
                        <span>Audio-Reactive 3 dải tần</span>
                      </span>
                      {!audioTrack && <span className="text-[9px] text-[#8C867C]">Cần Audio</span>}
                    </button>
                  )}

                  {onChangePuppetPrecision && (
                    <div className="px-1.5 py-1.5 mt-1 border-t border-[#EAE5DC]">
                      <div className="text-[10px] font-medium text-[#7A746B] mb-1">
                        Nén Puppet (RDP)
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'fine', label: 'Mịn' },
                            { id: 'balanced', label: 'Vừa' },
                            { id: 'compact', label: 'Gọn' },
                          ] as Array<{ id: PuppetPrecision; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              onChangePuppetPrecision(opt.id);
                              setMoreMenuOpen(false);
                            }}
                            className={`px-1.5 py-1 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                              puppetPrecision === opt.id
                                ? 'bg-[#7C3AED] text-white'
                                : 'bg-[#F5F2EB] text-[#4C4843] hover:bg-[#EAE5DC]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {(onCopyTimeline || onPasteTimeline) && (
                    <>
                      <div className="my-1 border-t border-[#EAE5DC]" />
                      {onCopyTimeline && (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            onCopyTimeline();
                          }}
                          className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center gap-2 text-[#1A1917] cursor-pointer"
                        >
                          <Copy className="w-3 h-3 text-[#5C5750]" />
                          <span>Copy toàn bộ Timeline</span>
                        </button>
                      )}
                      {onPasteTimeline && (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            onPasteTimeline();
                          }}
                          className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center gap-2 text-[#1A1917] cursor-pointer"
                        >
                          <ClipboardPaste className="w-3 h-3 text-[#5C5750]" />
                          <span>Dán Timeline từ clipboard</span>
                        </button>
                      )}
                    </>
                  )}

                  {(onRunLinter || onRunBatchExport || onChangeBatchShots) && (
                    <>
                      <div className="my-1 border-t border-[#EAE5DC]" />
                      {onRunLinter && (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            onRunLinter();
                          }}
                          className="w-full text-left px-2 py-1.5 rounded hover:bg-[#EEF2FD] flex items-center justify-between gap-2 text-[#1E40AF] cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <ShieldCheck className="w-3 h-3 shrink-0" />
                            <span>Kiểm tra Linter (Pre-Flight)</span>
                          </span>
                          {lintReport && (
                            <span
                              className={`text-[9px] font-mono-num font-semibold px-1 rounded ${
                                lintReport.errorCount > 0
                                  ? 'bg-rose-100 text-rose-700'
                                  : lintReport.warningCount > 0
                                    ? 'bg-amber-100 text-amber-700'
                                    : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {lintReport.errorCount + lintReport.warningCount}
                            </span>
                          )}
                        </button>
                      )}
                      {(onRunBatchExport || onChangeBatchShots) && (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            onCheckFfmpegStatus?.();
                            setBatchModalPos(computePopoverPos(moreBtnRef.current, 360, 340));
                            setBatchModalOpen(true);
                          }}
                          className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F3FF] flex items-center justify-between gap-2 text-[#6D28D9] cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <Clapperboard className="w-3 h-3 shrink-0" />
                            <span>Xuất Hàng loạt & FFmpeg</span>
                          </span>
                          {batchShots.length > 0 && (
                            <span className="text-[9px] font-mono-num font-semibold px-1 rounded bg-[#EDE9FE] text-[#6D28D9]">
                              {batchShots.length}
                            </span>
                          )}
                        </button>
                      )}
                    </>
                  )}

                  {/* V3.0 Sprint 3: Bake Physics, Deterministic Seed & Offline Video-to-Rig */}
                  {(onBakePhysics || onExtractVideoToRig) && (
                    <>
                      <div className="my-1 border-t border-[#EAE5DC]" />
                      {onBakePhysics && (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            if (isPhysicsBaked && onClearBakedPhysics) {
                              onClearBakedPhysics();
                            } else {
                              onBakePhysics();
                            }
                          }}
                          className={`w-full text-left px-2 py-1.5 rounded flex items-center justify-between gap-2 cursor-pointer ${
                            isPhysicsBaked
                              ? 'bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]'
                              : 'hover:bg-[#F5F2EB] text-[#1A1917]'
                          }`}
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <Sparkles className="w-3 h-3 shrink-0 text-[#059669]" />
                            <span>{isPhysicsBaked ? 'Tắt Bake Vật lý' : 'Bake Vật lý (tua ngược mượt)'}</span>
                          </span>
                          {isPhysicsBaked && (
                            <span className="text-[9px] font-semibold px-1 rounded bg-[#A7F3D0] text-[#065F46]">
                              ON
                            </span>
                          )}
                        </button>
                      )}
                      <div className="px-2 py-1 flex items-center justify-between gap-2 text-[10.5px] text-[#4C4843]">
                        <span>Seed Idle/Blink</span>
                        <input
                          type="number"
                          value={project.seed ?? 1337}
                          onChange={(e) => {
                            const nextSeed = parseInt(e.target.value, 10);
                            if (!Number.isNaN(nextSeed)) {
                              onChangeProject((prev) => ({ ...prev, seed: nextSeed }));
                            }
                          }}
                          className="w-16 rounded border border-[#DFD9CE] bg-white px-1.5 py-0.5 text-right font-mono-num text-[10px] text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
                        />
                      </div>
                      {onExtractVideoToRig && (
                        <button
                          type="button"
                          disabled={Boolean(videoToRigProgress)}
                          onClick={() => {
                            setMoreMenuOpen(false);
                            videoToRigInputRef.current?.click();
                          }}
                          className="w-full text-left px-2 py-1.5 rounded hover:bg-[#EFF6FF] flex items-center justify-between gap-2 text-[#0369A1] disabled:opacity-50 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <Film className="w-3 h-3 shrink-0" />
                            <span>
                              {videoToRigProgress ? `Video-to-Rig ${videoToRigProgress}` : 'Video-to-Rig (2–10s)'}
                            </span>
                          </span>
                          <span className="text-[9px] text-[#7A746B]">Lazy</span>
                        </button>
                      )}
                      {onImportMotionBlueprint && (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            blueprintInputRef.current?.click();
                          }}
                          className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center gap-2 text-[#1A1917] cursor-pointer"
                        >
                          <Upload className="w-3 h-3 text-[#0284C7]" />
                          <span>Nạp Motion Blueprint (.json)</span>
                        </button>
                      )}
                    </>
                  )}

                  <div className="my-1 border-t border-[#EAE5DC]" />

                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleExportJson();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center gap-2 text-[#1A1917] cursor-pointer"
                  >
                    <Download className="w-3 h-3 text-[#5C5750]" />
                    <span>Xuất Timeline (.json)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      importJsonRef.current?.click();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F2EB] flex items-center gap-2 text-[#1A1917] cursor-pointer"
                  >
                    <Upload className="w-3 h-3 text-[#5C5750]" />
                    <span>Nhập Timeline (.json)</span>
                  </button>
                </div>,
                document.body
              )}

            {batchModalOpen &&
              batchModalPos &&
              createPortal(
                <div
                  ref={batchModalRef}
                  style={{
                    left: batchModalPos.left,
                    top: batchModalPos.top,
                    transform: batchModalPos.openBelow ? 'none' : 'translateY(-100%)',
                  }}
                  className="fixed w-[360px] max-h-[380px] flex flex-col rounded-lg border border-[#DFD9CE] bg-white p-2.5 shadow-2xl z-[9990] text-[11px] space-y-2"
                >
                  <div className="flex items-center justify-between border-b border-[#EAE5DC] pb-1.5 shrink-0">
                    <span className="text-[11px] font-semibold text-[#1A1917] flex items-center gap-1.5">
                      <Clapperboard className="w-3.5 h-3.5 text-[#6D28D9]" />
                      <span>Xuất Hàng loạt & FFmpeg</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setBatchModalOpen(false)}
                      className="text-[#94A3B8] hover:text-[#1A1917] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 shrink-0">
                    {ffmpegStatus?.available ? (
                      <span
                        title={ffmpegStatus.version ?? undefined}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        FFmpeg sẵn sàng
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        Không có FFmpeg → tự fallback PNG ZIP
                      </span>
                    )}

                    {onChangeBatchShots && (
                      <button
                        type="button"
                        onClick={() => {
                          const wa = project.workArea;
                          const s = wa?.enabled ? wa.startSec : 0;
                          const e = wa?.enabled ? wa.endSec : project.durationSec;
                          const nextShot: BatchExportShot = {
                            id: uid('shot'),
                            name: `Shot ${batchShots.length + 1}`,
                            startSec: Number(Math.max(0, s).toFixed(2)),
                            endSec: Number(Math.max(0.1, Math.min(project.durationSec, e)).toFixed(2)),
                            format: ffmpegStatus?.available ? 'ffmpeg-mp4' : 'png-seq',
                          };
                          onChangeBatchShots([...batchShots, nextShot]);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#6D28D9]/35 bg-[#F5F3FF] hover:bg-[#EDE9FE] px-1.5 py-0.5 text-[10px] font-semibold text-[#6D28D9] cursor-pointer shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Thêm Shot (từ Work Area)</span>
                      </button>
                    )}
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto atelier-scroll space-y-1.5 pr-0.5">
                    {batchShots.length === 0 ? (
                      <div className="rounded border border-dashed border-[#DFD9CE] bg-[#FAF8F4] px-2.5 py-3 text-center text-[10px] text-[#7A746B]">
                        Chưa có shot nào. Bấm "+ Thêm Shot" để lấy vùng Work Area hiện tại.
                      </div>
                    ) : (
                      batchShots.map((shot, idx) => {
                        const patchShot = (patch: Partial<BatchExportShot>) => {
                          if (!onChangeBatchShots) return;
                          onChangeBatchShots(
                            batchShots.map((s) => (s.id === shot.id ? { ...s, ...patch } : s))
                          );
                        };
                        return (
                          <div
                            key={shot.id}
                            className="rounded border border-[#EAE5DC] bg-[#FAF8F4] p-1.5 space-y-1"
                          >
                            <div className="flex items-center gap-1">
                              <span className="text-[9.5px] font-mono-num text-[#7A746B] w-4 shrink-0">
                                #{idx + 1}
                              </span>
                              <input
                                type="text"
                                value={shot.name}
                                onChange={(e) => patchShot({ name: e.target.value })}
                                className="flex-1 min-w-0 rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#1A1917] focus:outline-none focus:border-[#6D28D9]"
                              />
                              {onChangeBatchShots && (
                                <button
                                  type="button"
                                  title="Xóa shot"
                                  onClick={() =>
                                    onChangeBatchShots(batchShots.filter((s) => s.id !== shot.id))
                                  }
                                  className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer p-0.5"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1 font-mono-num text-[9.5px]">
                              <input
                                type="number"
                                step={0.05}
                                min={0}
                                max={project.durationSec}
                                value={shot.startSec}
                                onChange={(e) =>
                                  patchShot({
                                    startSec: Math.max(0, Math.min(shot.endSec, parseFloat(e.target.value) || 0)),
                                  })
                                }
                                className="w-12 rounded border border-[#CBD5E1] bg-white px-1 py-0.5 text-right"
                              />
                              <span className="text-[#7A746B]">→</span>
                              <input
                                type="number"
                                step={0.05}
                                min={shot.startSec}
                                max={project.durationSec}
                                value={shot.endSec}
                                onChange={(e) =>
                                  patchShot({
                                    endSec: Math.min(
                                      project.durationSec,
                                      Math.max(shot.startSec + 0.05, parseFloat(e.target.value) || 0.1)
                                    ),
                                  })
                                }
                                className="w-12 rounded border border-[#CBD5E1] bg-white px-1 py-0.5 text-right"
                              />
                              <select
                                value={shot.format}
                                onChange={(e) =>
                                  patchShot({ format: e.target.value as BatchExportShot['format'] })
                                }
                                className="flex-1 min-w-0 rounded border border-[#CBD5E1] bg-white px-1 py-0.5 text-[9.5px] font-sans text-[#1A1917]"
                              >
                                <option value="png-seq">PNG Sequence (.zip)</option>
                                <option value="png-folder">PNG Folder</option>
                                <option value="webp">WebP (alpha)</option>
                                <option value="gif">GIF</option>
                                <option value="ffmpeg-prores">FFmpeg ProRes 4444 (.mov)</option>
                                <option value="ffmpeg-mp4">FFmpeg MP4 H.264 (.mp4)</option>
                              </select>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {batchExportProgress && (
                    <div className="rounded bg-[#EEF2FD] px-2 py-1 text-[10px] font-medium text-[#254EDB] truncate shrink-0">
                      {batchExportProgress}
                    </div>
                  )}

                  {onRunBatchExport && (
                    <button
                      type="button"
                      disabled={batchShots.length === 0 || isTimelineRecording}
                      onClick={() => onRunBatchExport()}
                      className="w-full rounded-md bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-45 disabled:pointer-events-none text-white py-1.5 text-[10.5px] font-semibold cursor-pointer shrink-0"
                    >
                      {batchExportProgress ? 'Đang xuất hàng loạt...' : 'Chạy xuất hàng loạt'}
                    </button>
                  )}
                </div>,
                document.body
              )}
          </div>

          {/* Compact Shortcuts Help Popover */}
          <div className="relative">
            <Tip text="Phím tắt Timeline">
              <button
                ref={helpBtnRef}
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  setVisMenuOpen(false);
                  setClipVisPinOpen(false);
                  setMoreMenuOpen(false);
                  setHelpOpen((v) => {
                    const next = !v;
                    if (next) setHelpPos(computePopoverPos(helpBtnRef.current, 224, 185));
                    return next;
                  });
                }}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#DFD9CE] bg-white text-[#6D675F] hover:text-[#254EDB] cursor-pointer shrink-0"
              >
                <HelpCircle className="w-3.5 h-3.5" />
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
                  <div className="flex justify-between"><span>Alt + ← / →</span><span className="text-white/70">Dịch clip đã chọn</span></div>
                  <div className="flex justify-between"><span>S</span><span className="text-white/70">Cắt đôi clip tại kim</span></div>
                  <div className="flex justify-between"><span>I / O</span><span className="text-white/70">Vùng lặp Work Area</span></div>
                  <div className="flex justify-between"><span>M / [ / ]</span><span className="text-white/70">Cắm & nhảy Marker</span></div>
                  <div className="flex justify-between"><span>Ctrl+C / V</span><span className="text-white/70">Copy & dán tại kim</span></div>
                  <div className="flex justify-between"><span>Ctrl+D / Del</span><span className="text-white/70">Nhân bản / Xóa</span></div>
                  <div className="flex justify-between"><span>Ctrl+Z / Y</span><span className="text-white/70">Undo / Redo</span></div>
                  <div className="flex justify-between"><span>Ctrl+Cuộn</span><span className="text-white/70">Zoom quanh chuột</span></div>
                  <div className="flex justify-between"><span>Shift+Click</span><span className="text-white/70">Chọn nhiều clip</span></div>
                </div>,
                document.body
              )}
          </div>
        </div>
      </div>

      {/* STRICTLY FIXED-HEIGHT (h-9) CLIP INSPECTOR BAR — NEVER JUMPS OR FLICKERS PREVIEW */}
      {/* Floating Vis / Z / Pin Popover (triggered from Clip Right-Click Context Menu) */}
      {clipVisPinOpen &&
                clipVisPinPos &&
                selectedClip &&
                createPortal(
                  <div
                    ref={clipVisPinMenuRef}
                    style={{
                      left: clipVisPinPos.left,
                      top: clipVisPinPos.top,
                      transform: clipVisPinPos.openBelow ? 'none' : 'translateY(-100%)',
                    }}
                    className="fixed w-[320px] max-h-[360px] overflow-y-auto atelier-scroll rounded-lg border border-[#DFD9CE] bg-white p-2.5 shadow-2xl z-[9990] text-[11px] space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-[#EAE5DC] pb-1.5">
                      <span className="text-[10.5px] font-semibold text-[#1A1917] truncate">
                        Clip: {selectedClip.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setClipVisPinOpen(false)}
                        className="text-[#94A3B8] hover:text-[#1A1917] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {visibilityTargets.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#0F766E] flex items-center gap-1">
                          <Eye className="w-3 h-3" />
                          <span>Layer Visibility</span>
                        </div>

                        {visEntries.length > 0 && (
                          <div className="space-y-1">
                            {visEntries.map(([partId, isVisible]) => {
                              const partName =
                                visibilityTargets.find((p) => p.id === partId)?.name ?? partId;
                              return (
                                <div
                                  key={partId}
                                  className="flex items-center justify-between gap-1.5 rounded border border-[#EAE5DC] bg-[#FAF8F4] px-2 py-1"
                                >
                                  <span className="truncate text-[10.5px] font-medium text-[#1A1917] min-w-0 flex-1">
                                    {partName}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateSelectedClip({
                                        visibility: { ...selectedClip.visibility, [partId]: !isVisible },
                                      })
                                    }
                                    className={`px-1.5 py-0.5 rounded-full border text-[9.5px] font-semibold cursor-pointer shrink-0 ${
                                      isVisible
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                        : 'border-rose-300 bg-rose-50 text-rose-700'
                                    }`}
                                  >
                                    {isVisible ? 'Hiện' : 'Ẩn'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextVis = { ...selectedClip.visibility };
                                      delete nextVis[partId];
                                      updateSelectedClip({
                                        visibility: Object.keys(nextVis).length > 0 ? nextVis : undefined,
                                      });
                                    }}
                                    className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer shrink-0"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex items-center gap-1 pt-0.5">
                          <select
                            value={inspectorVisPartId}
                            onChange={(e) => setInspectorVisPartId(e.target.value)}
                            className="flex-1 min-w-0 rounded border border-[#CBD5E1] bg-white px-1.5 py-1 text-[10px] text-[#1A1917] focus:outline-none focus:border-[#0D9488]"
                          >
                            {visibilityTargets.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const pid = inspectorVisPartId || visibilityTargets[0]?.id;
                              if (!pid) return;
                              updateSelectedClip({
                                visibility: { ...(selectedClip.visibility ?? {}), [pid]: false },
                              });
                            }}
                            className="px-2 py-1 rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-semibold cursor-pointer shrink-0"
                          >
                            Ẩn
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const pid = inspectorVisPartId || visibilityTargets[0]?.id;
                              if (!pid) return;
                              updateSelectedClip({
                                visibility: { ...(selectedClip.visibility ?? {}), [pid]: true },
                              });
                            }}
                            className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-semibold cursor-pointer shrink-0"
                          >
                            Hiện
                          </button>
                        </div>
                      </div>
                    )}

                    {parts && parts.length > 0 && (
                      <div className="space-y-1.5 border-t border-[#EAE5DC] pt-2">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#B45309] flex items-center gap-1">
                          <Layers className="w-3 h-3" />
                          <span>Thứ tự Z (zOffset)</span>
                        </div>

                        {zEntries.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {zEntries.map(([pid, zOff]) => {
                              const partName = parts.find((p) => p.id === pid)?.name ?? pid;
                              return (
                                <span
                                  key={pid}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#F59E0B]/40 bg-[#FFFBEB] px-1.5 py-0.5 text-[9.5px] font-mono-num text-[#92400E]"
                                >
                                  <span className="truncate max-w-[120px]">
                                    {partName}: {zOff > 0 ? `+${zOff}` : zOff}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextZ = { ...selectedClip.zOverrides };
                                      delete nextZ[pid];
                                      updateSelectedClip({
                                        zOverrides: Object.keys(nextZ).length > 0 ? nextZ : undefined,
                                      });
                                    }}
                                    className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                                  >
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex items-center gap-1 pt-0.5">
                          <select
                            value={inspectorZPartId || parts[0]?.id || ''}
                            onChange={(e) => setInspectorZPartId(e.target.value)}
                            className="flex-1 min-w-0 rounded border border-[#CBD5E1] bg-white px-1.5 py-1 text-[10px] text-[#1A1917] focus:outline-none focus:border-[#D97706]"
                          >
                            {parts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={-50}
                            max={50}
                            step={1}
                            value={inspectorZOffset}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              setInspectorZOffset(Number.isFinite(v) ? Math.max(-50, Math.min(50, v)) : 0);
                            }}
                            title="Âm (-20): ra sau · Dương (+20): lên trước"
                            className="w-12 rounded border border-[#CBD5E1] bg-white px-1 py-1 text-[10px] font-mono-num text-right text-[#1A1917] focus:outline-none focus:border-[#D97706]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const pid = inspectorZPartId || parts[0]?.id;
                              if (!pid) return;
                              const clampedZ = Math.max(-50, Math.min(50, Math.round(inspectorZOffset)));
                              updateSelectedClip({
                                zOverrides: {
                                  ...(selectedClip.zOverrides ?? {}),
                                  [pid]: clampedZ,
                                },
                              });
                            }}
                            className="px-2 py-1 rounded border border-[#D97706]/40 bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#B45309] text-[10px] font-semibold cursor-pointer shrink-0"
                          >
                            Đặt Z
                          </button>
                        </div>
                      </div>
                    )}

                    {customPins && customPins.length > 0 && (
                      <div className="space-y-1.5 border-t border-[#EAE5DC] pt-2">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6D28D9] flex items-center gap-1">
                          <Pin className="w-3 h-3" />
                          <span>Custom Rig Pins</span>
                        </div>

                        {pinEntries.length > 0 && (
                          <div className="space-y-1.5">
                            {pinEntries.map(([pinId, offset]) => {
                              const pinName = customPins.find((p) => p.id === pinId)?.name ?? pinId;
                              const dx = offset.dx ?? 0;
                              const dy = offset.dy ?? 0;
                              const rotDeg = offset.rotDeg ?? 0;
                              const patchPin = (patch: PinOffsetOverride) => {
                                updateSelectedClip({
                                  pinOffsets: {
                                    ...(selectedClip.pinOffsets ?? {}),
                                    [pinId]: { ...offset, ...patch },
                                  },
                                });
                              };
                              return (
                                <div
                                  key={pinId}
                                  className="rounded border border-[#EAE5DC] bg-[#FAF8F4] p-1.5 space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="truncate text-[10.5px] font-semibold text-[#4C1D95]">
                                      {pinName}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextPins = { ...selectedClip.pinOffsets };
                                        delete nextPins[pinId];
                                        updateSelectedClip({
                                          pinOffsets: Object.keys(nextPins).length > 0 ? nextPins : undefined,
                                        });
                                      }}
                                      className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer shrink-0"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                  <label className="flex items-center gap-1.5 text-[9.5px] font-mono-num text-[#475569]">
                                    <span className="w-7 shrink-0">dX</span>
                                    <input
                                      type="range"
                                      min={-0.25}
                                      max={0.25}
                                      step={0.005}
                                      value={dx}
                                      onChange={(e) => patchPin({ dx: parseFloat(e.target.value) })}
                                      className="flex-1 accent-[#7C3AED] cursor-pointer"
                                    />
                                    <span className="w-11 text-right">{dx.toFixed(3)}</span>
                                  </label>
                                  <label className="flex items-center gap-1.5 text-[9.5px] font-mono-num text-[#475569]">
                                    <span className="w-7 shrink-0">dY</span>
                                    <input
                                      type="range"
                                      min={-0.25}
                                      max={0.25}
                                      step={0.005}
                                      value={dy}
                                      onChange={(e) => patchPin({ dy: parseFloat(e.target.value) })}
                                      className="flex-1 accent-[#7C3AED] cursor-pointer"
                                    />
                                    <span className="w-11 text-right">{dy.toFixed(3)}</span>
                                  </label>
                                  <label className="flex items-center gap-1.5 text-[9.5px] font-mono-num text-[#475569]">
                                    <span className="w-7 shrink-0">Rot°</span>
                                    <input
                                      type="range"
                                      min={-90}
                                      max={90}
                                      step={1}
                                      value={rotDeg}
                                      onChange={(e) => patchPin({ rotDeg: parseFloat(e.target.value) })}
                                      className="flex-1 accent-[#7C3AED] cursor-pointer"
                                    />
                                    <span className="w-11 text-right">{Math.round(rotDeg)}°</span>
                                  </label>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {availablePins.length > 0 && (
                          <div className="flex items-center gap-1 pt-0.5">
                            <select
                              value={activeInspectorPinId}
                              onChange={(e) => setInspectorPinId(e.target.value)}
                              className="flex-1 min-w-0 rounded border border-[#CBD5E1] bg-white px-1.5 py-1 text-[10px] text-[#1A1917] focus:outline-none focus:border-[#7C3AED]"
                            >
                              {availablePins.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                if (!activeInspectorPinId) return;
                                updateSelectedClip({
                                  pinOffsets: {
                                    ...(selectedClip.pinOffsets ?? {}),
                                    [activeInspectorPinId]: { dx: 0, dy: 0, rotDeg: 10 },
                                  },
                                });
                              }}
                              className="px-2 py-1 rounded border border-[#7C3AED]/35 bg-[#F5F3FF] hover:bg-[#EDE9FE] text-[#6D28D9] text-[10px] font-semibold cursor-pointer shrink-0"
                            >
                              + Pin
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>,
                  document.body
                )}

      {/* MULTI-TRACK RULER, AUDIO WAVEFORM & CLIPS CANVAS */}
      <div className="flex-1 min-h-0 flex items-stretch overflow-y-auto atelier-scroll">
        {/* Left Track Headers (Spacious 164px width so track names stay clear, Drag-to-Reorder, Dedicated Audio Track) */}
        <div className="w-[164px] shrink-0 min-h-full border-r border-[#E4DFD5] bg-[#F5F2EB]">
          <div className="sticky top-0 z-20 h-6 border-b border-[#E4DFD5] bg-[#F5F2EB] px-2 flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-wider text-[#8C867C]">
            <span>Tracks</span>
            <Tip text="Thêm Track hoạt ảnh mới">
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
            <div
              style={{ height: trackRowH }}
              className="px-2 border-b border-[#E4DFD5] bg-[#EEF2FD]/70 flex flex-col justify-center gap-1 text-[10px] font-medium text-[#1E3A8A]"
            >
              <div className="flex items-center justify-between gap-1 min-w-0">
                <span className="truncate flex items-center gap-1 font-semibold" title={audioTrack.name}>
                  <Music className="w-3 h-3 shrink-0 text-[#254EDB]" />
                  {audioTrack.name}
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  {onReopenAudioTrim && (
                    <button
                      type="button"
                      title="Mở cửa sổ cắt & nghe thử lại"
                      onClick={onReopenAudioTrim}
                      className="p-0.5 rounded hover:bg-white text-[#254EDB] cursor-pointer"
                    >
                      <Scissors className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    title="Xóa track âm thanh"
                    onClick={onClearAudio}
                    className="p-0.5 rounded hover:bg-white text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  title={audioConfig?.muted ? 'Bật tiếng Audio Track' : 'Tắt tiếng Audio Track'}
                  onClick={() => onUpdateAudioConfig?.({ muted: !audioConfig?.muted })}
                  className={`px-1 py-0.5 rounded text-[9px] font-bold cursor-pointer ${
                    audioConfig?.muted ? 'bg-[#DC2626] text-white' : 'bg-white/80 text-[#254EDB]'
                  }`}
                >
                  {audioConfig?.muted ? 'M' : 'A1'}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={audioConfig?.muted ? 0 : (audioConfig?.volume ?? 1)}
                  onChange={(e) =>
                    onUpdateAudioConfig?.({ volume: parseFloat(e.target.value), muted: false })
                  }
                  title={`Âm lượng: ${Math.round((audioConfig?.volume ?? 1) * 100)}%`}
                  className="atelier-slider flex-1"
                />
              </div>
            </div>
          )}

          {project.tracks.map((tr, trIdx) => {
            const activeTr = tr.id === selectedTrackId;
            const trColor = tr.color || TRACK_COLORS[trIdx % TRACK_COLORS.length];
            const isTrackBefore =
              trackDropTarget?.trackId === tr.id && trackDropTarget.pos === 'before';
            const isTrackAfter =
              trackDropTarget?.trackId === tr.id && trackDropTarget.pos === 'after';
            return (
              <div
                key={tr.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(TRACK_DRAG_MIME, tr.id);
                  e.dataTransfer.effectAllowed = 'move';
                  setDraggingTrackId(tr.id);
                }}
                onDragOver={(e) => {
                  if (!draggingTrackId && !e.dataTransfer.types.includes(TRACK_DRAG_MIME)) return;
                  if (draggingTrackId === tr.id) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pos: 'before' | 'after' =
                    e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  if (trackDropTarget?.trackId !== tr.id || trackDropTarget?.pos !== pos) {
                    setTrackDropTarget({ trackId: tr.id, pos });
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node) && trackDropTarget?.trackId === tr.id) {
                    setTrackDropTarget(null);
                  }
                }}
                onDrop={(e) => {
                  const draggedId = draggingTrackId || e.dataTransfer.getData(TRACK_DRAG_MIME);
                  setDraggingTrackId(null);
                  setTrackDropTarget(null);
                  if (!draggedId || draggedId === tr.id) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pos: 'before' | 'after' =
                    e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  onChangeProject((prev) => {
                    const dragged = prev.tracks.find((t) => t.id === draggedId);
                    if (!dragged) return prev;
                    const rest = prev.tracks.filter((t) => t.id !== draggedId);
                    const targetIdx = rest.findIndex((t) => t.id === tr.id);
                    if (targetIdx === -1) return prev;
                    const insertIdx = pos === 'before' ? targetIdx : targetIdx + 1;
                    rest.splice(insertIdx, 0, dragged);
                    return { ...prev, tracks: rest };
                  });
                }}
                onDragEnd={() => {
                  setDraggingTrackId(null);
                  setTrackDropTarget(null);
                }}
                style={{ height: trackRowH }}
                onClick={() => setSelectedTrackId(tr.id)}
                className={`group/tr relative px-2 py-1 border-b border-[#EAE5DC] flex flex-col justify-center gap-0.5 text-[10.5px] cursor-grab active:cursor-grabbing transition-colors ${
                  activeTr ? 'bg-white font-semibold text-[#1A1917]' : 'text-[#5C5750] hover:bg-white/60'
                } ${draggingTrackId === tr.id ? 'opacity-45' : ''}`}
              >
                {isTrackBefore && (
                  <div className="pointer-events-none absolute inset-x-1 top-0 z-20 h-[2.5px] rounded-full bg-[#254EDB]" />
                )}
                {isTrackAfter && (
                  <div className="pointer-events-none absolute inset-x-1 bottom-0 z-20 h-[2.5px] rounded-full bg-[#254EDB]" />
                )}
                <div className="flex items-center gap-1.5 min-w-0 w-full">
                  <GripVertical className="w-3 h-3 text-[#B5AEA2] group-hover/tr:text-[#5C5750] shrink-0" />
                  <button
                    type="button"
                    title="Đổi màu nhận diện track"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCycleTrackColor(tr.id);
                    }}
                    style={{ backgroundColor: trColor }}
                    className="w-2.5 h-2.5 rounded-full shrink-0 cursor-pointer hover:scale-125 transition-transform"
                  />
                  <span className="truncate flex-1" title={tr.name}>{tr.name}</span>
                </div>
                <div className="flex items-center justify-end gap-1 pl-4 shrink-0">
                  <div className="hidden group-hover/tr:flex flex-col -space-y-1">
                    <button
                      type="button"
                      title="Đẩy track lên"
                      disabled={trIdx === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleReorderTrack(tr.id, -1);
                      }}
                      className="text-[#8C867C] hover:text-[#1A1917] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronUp className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      title="Đẩy track xuống"
                      disabled={trIdx === project.tracks.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleReorderTrack(tr.id, 1);
                      }}
                      className="text-[#8C867C] hover:text-[#1A1917] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronDown className="w-2.5 h-2.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    title="Solo track"
                    onClick={(e) => {
                      e.stopPropagation();
                      onChangeProject((prev) => ({
                        ...prev,
                        tracks: prev.tracks.map((t) => (t.id === tr.id ? { ...t, solo: !t.solo } : t)),
                      }));
                    }}
                    className={`px-1 rounded text-[9px] font-bold cursor-pointer ${
                      tr.solo ? 'bg-[#F59E0B] text-white' : 'text-[#9B958B] hover:text-[#1A1917]'
                    }`}
                  >
                    S
                  </button>
                  <button
                    type="button"
                    title="Chế độ trộn track NLA: Replace (R) / Additive (+) / Multiply (×)"
                    onClick={(e) => {
                      e.stopPropagation();
                      const cur: TrackBlendMode = tr.blendMode ?? 'replace';
                      const next: TrackBlendMode =
                        cur === 'replace' ? 'additive' : cur === 'additive' ? 'multiply' : 'replace';
                      onChangeProject((prev) => ({
                        ...prev,
                        tracks: prev.tracks.map((t) =>
                          t.id === tr.id ? { ...t, blendMode: next === 'replace' ? undefined : next } : t
                        ),
                      }));
                    }}
                    className={`px-1 rounded text-[9px] font-bold font-mono-num cursor-pointer ${
                      tr.blendMode === 'additive'
                        ? 'bg-[#254EDB] text-white'
                        : tr.blendMode === 'multiply'
                          ? 'bg-[#7C3AED] text-white'
                          : 'text-[#9B958B] hover:text-[#1A1917]'
                    }`}
                  >
                    {tr.blendMode === 'additive' ? '+' : tr.blendMode === 'multiply' ? '×' : 'R'}
                  </button>
                  <button
                    type="button"
                    title={tr.locked ? 'Mở khóa track' : 'Khóa track'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onChangeProject((prev) => ({
                        ...prev,
                        tracks: prev.tracks.map((t) => (t.id === tr.id ? { ...t, locked: !t.locked } : t)),
                      }));
                    }}
                    className={`p-0.5 rounded cursor-pointer ${
                      tr.locked ? 'text-[#254EDB]' : 'text-[#9B958B] hover:text-[#1A1917]'
                    }`}
                  >
                    {tr.locked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                  </button>
                  <button
                    type="button"
                    title={tr.muted ? 'Bật track' : 'Tắt tiếng/ẩn track'}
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
                  {project.tracks.length > 1 && (
                    <button
                      type="button"
                      title="Xóa track này"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (tr.locked) return;
                        onChangeProject((prev) => {
                          if (prev.tracks.length <= 1) return prev;
                          return {
                            ...prev,
                            tracks: prev.tracks.filter((t) => t.id !== tr.id),
                          };
                        });
                        if (selectedTrackId === tr.id) {
                          const nextTr = project.tracks.find((t) => t.id !== tr.id);
                          if (nextTr) setSelectedTrackId(nextTr.id);
                        }
                      }}
                      disabled={tr.locked}
                      className="p-0.5 rounded text-[#9B958B] hover:text-[#DC2626] disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <div className="h-6 px-2 flex items-center text-[9.5px] text-[#9E978D]">+ Track</div>
        </div>

        {/* Right Horizontally Zoomable Ruler + Lanes */}
        <div
          ref={timelineScrollRef}
          className={`flex-1 min-w-0 min-h-full flex flex-col overflow-x-auto atelier-scroll bg-[#FCFBF8] ${
            isHandPanning ? 'cursor-grabbing select-none' : ''
          }`}
        >
          <div
            ref={tracksAreaRef}
            style={{ width: `${zoomLevel * 100}%` }}
            className="relative min-w-full min-h-full flex-1"
          >
            {/* Time Ruler (sticky so it never scrolls out of view vertically) */}
            <div
              onPointerDown={startScrub}
              className="sticky top-0 z-20 h-6 border-b border-[#E4DFD5] bg-[#F5F2EB]/95 backdrop-blur-xs cursor-ew-resize"
            >
              {/* Work Area Highlight Band */}
              {project.workArea?.enabled && (
                <div
                  className="pointer-events-none absolute top-0 bottom-0 bg-[#254EDB]/20 border-x-2 border-[#254EDB]"
                  style={{
                    left: `${(Math.max(0, project.workArea.startSec) / project.durationSec) * 100}%`,
                    width: `${(Math.max(0.05, project.workArea.endSec - project.workArea.startSec) / project.durationSec) * 100}%`,
                  }}
                />
              )}
              {ticks.map((t) => {
                const pct = (t / project.durationSec) * 100;
                return (
                  <div
                    key={t}
                    className={`absolute top-0 bottom-0 border-l border-[#D8D2C6] text-[10px] font-mono-num text-[#8C867C] pointer-events-none ${
                      t === 0 ? 'pl-2' : 'pl-1'
                    }`}
                    style={{ left: `${pct}%` }}
                  >
                    {t}s
                  </div>
                );
              })}
              {/* Clickable Timeline Markers (click = seek, right-click = delete) */}
              {(project.markers || []).map((mk) => (
                <button
                  key={mk.id}
                  type="button"
                  title={`${mk.label} (${mk.timeSec.toFixed(2)}s) — Click để nhảy tới, chuột phải để xóa`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(mk.timeSec);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onChangeProject((prev) => ({
                      ...prev,
                      markers: (prev.markers || []).filter((m) => m.id !== mk.id),
                    }));
                  }}
                  style={{ left: `${(mk.timeSec / project.durationSec) * 100}%` }}
                  className="absolute top-0.5 -translate-x-1/2 px-1 py-0 rounded bg-[#F59E0B] text-white text-[8.5px] font-bold shadow-xs hover:brightness-110 cursor-pointer z-30"
                >
                  {mk.label}
                </button>
              ))}
            </div>

            {/* Dedicated Draggable Audio Track Lane */}
            {audioTrack && (
              <div
                style={{ height: trackRowH }}
                className={`relative border-b border-[#E4DFD5] bg-[#F3F6FE]/50 ${
                  audioConfig?.muted ? 'opacity-45' : ''
                }`}
              >
                {(() => {
                  const aStart = Math.max(0, audioConfig?.startSec ?? 0);
                  const leftPct = (aStart / Math.max(0.1, project.durationSec)) * 100;
                  const widthPct = Math.max(2, (audioTrack.durationSec / Math.max(0.1, project.durationSec)) * 100);
                  return (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const rect = tracksAreaRef.current?.getBoundingClientRect();
                        if (!rect) return;
                        dragRef.current = {
                          mode: 'audio-move',
                          originX: e.clientX,
                          origStart: aStart,
                          origEnd: aStart + audioTrack.durationSec,
                          rectLeft: rect.left,
                          rectWidth: rect.width,
                        };
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onReopenAudioTrim?.();
                      }}
                      title="Kéo trượt vị trí Audio trên Timeline (kéo vượt biên tự mở rộng thời lượng) · Double-click để cắt lại"
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      className="absolute top-1 bottom-1 rounded-md border border-[#254EDB]/45 bg-[#254EDB]/12 overflow-hidden cursor-grab active:cursor-grabbing hover:border-[#254EDB] transition-colors"
                    >
                      <WaveformBar audio={audioTrack} durationSec={audioTrack.durationSec} />
                      <span className="pointer-events-none absolute top-0.5 left-1.5 text-[9.5px] font-semibold text-[#1E3A8A] drop-shadow-xs truncate max-w-[90%]">
                        {audioTrack.name} · {audioTrack.durationSec.toFixed(1)}s
                      </span>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Track Lanes (drag on empty space for Marquee multi-select) */}
            <div ref={lanesContainerRef} onPointerDown={startMarquee} className="relative">
              {project.tracks.map((tr) => {
                const isLaneHover = dropHoverTarget === `lane:${tr.id}`;
                const hasAnySolo = project.tracks.some((t) => t.solo);
                const isInactive = hasAnySolo ? !tr.solo : tr.muted;
                return (
                  <div
                    key={tr.id}
                    onClick={() => {
                      if (marqueeDraggedRef.current) {
                        marqueeDraggedRef.current = false;
                        return;
                      }
                      setSelectedTrackId(tr.id);
                      setSelectedClipIds([]);
                      onSelectClip(null);
                    }}
                    onDragOver={(e) => {
                      if (tr.locked) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (dropHoverTarget !== `lane:${tr.id}`) setDropHoverTarget(`lane:${tr.id}`);
                    }}
                    onDragLeave={() => {
                      if (dropHoverTarget === `lane:${tr.id}`) setDropHoverTarget(null);
                    }}
                    onDrop={(e) => handleDropOnTrackLane(e, tr.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const rect = tracksAreaRef.current?.getBoundingClientRect();
                      const tSec = rect ? pxToSec(e.clientX, rect.left, rect.width) : getLiveTime();
                      setSelectedTrackId(tr.id);
                      setContextMenu({ x: e.clientX, y: e.clientY, timeSec: tSec, trackId: tr.id });
                    }}
                    style={{ height: trackRowH }}
                    className={`relative border-b border-[#EFECE4] transition-colors ${
                      isInactive ? 'opacity-40' : ''
                    } ${tr.locked ? 'bg-[#F5F2EB]/70' : ''} ${isLaneHover ? 'bg-[#EEF2FD]' : ''}`}
                  >
                    {tr.clips.map((clip) => {
                      const leftPct = (clip.startSec / project.durationSec) * 100;
                      const widthPct = Math.max(1.4, ((clip.endSec - clip.startSec) / project.durationSec) * 100);
                      const isNarrow = widthPct * zoomLevel < 5.5;
                      const isSel = clip.id === selectedClipId || selectedClipIds.includes(clip.id);
                      const isClipHover = dropHoverTarget === `clip:${clip.id}`;
                      const pCount = Object.keys(clip.params).length;
                      const visCount = clip.visibility ? Object.keys(clip.visibility).length : 0;
                      const pinCount = clip.pinOffsets ? Object.keys(clip.pinOffsets).length : 0;

                      return (
                        <div
                          key={clip.id}
                          onPointerDown={(e) => startClipDrag(e, 'move', tr.id, clip)}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedTrackId(tr.id);
                            if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
                              setSelectedClipIds([clip.id]);
                            }
                            onSelectClip(clip.id);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onSeek(Number(((clip.startSec + clip.endSec) * 0.5).toFixed(2)));
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const rect = tracksAreaRef.current?.getBoundingClientRect();
                            const tSec = rect ? pxToSec(e.clientX, rect.left, rect.width) : getLiveTime();
                            onSelectClip(clip.id);
                            setSelectedTrackId(tr.id);
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              timeSec: tSec,
                              trackId: tr.id,
                              clipId: clip.id,
                            });
                          }}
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
                            backgroundColor: isSel ? clip.color : `${clip.color}88`,
                            borderColor: isClipHover ? '#06B6D4' : isSel ? '#FFFFFF' : clip.color,
                            color: isSel ? '#FFFFFF' : 'var(--kr-clip-text)',
                            textShadow: isSel ? '0 1px 2px rgba(0,0,0,0.55)' : undefined,
                          }}
                          className={`group absolute top-1 bottom-1 rounded-md border flex items-center justify-between text-[11px] font-semibold cursor-grab active:cursor-grabbing overflow-hidden transition-all ${
                            isNarrow ? 'px-0.5' : 'px-2'
                          } ${isSel ? 'shadow-md ring-1 ring-white/75 z-10' : 'hover:brightness-110'}`}
                        >
                          {!isNarrow && (
                            <svg
                              viewBox="0 0 100 24"
                              preserveAspectRatio="none"
                              className="pointer-events-none absolute inset-0 w-full h-full"
                            >
                              <path
                                d={buildClipCurveSvgPath(clip)}
                                fill="none"
                                stroke={isSel ? 'rgba(255,255,255,0.9)' : 'var(--kr-clip-curve)'}
                                strokeWidth="1.75"
                                vectorEffect="non-scaling-stroke"
                              />
                            </svg>
                          )}

                          <div
                            onPointerDown={(e) => startClipDrag(e, 'resize-l', tr.id, clip)}
                            className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize opacity-0 group-hover:opacity-100 bg-black/20 z-10 transition-opacity"
                          />
                          {!isNarrow && (
                            <span className="relative z-10 truncate pointer-events-none flex items-center gap-1 min-w-0">
                              <span className="truncate">{clip.label}</span>
                              {pCount > 0 && (
                                <span className="opacity-75 font-mono-num text-[9px] shrink-0">({pCount})</span>
                              )}
                              {visCount > 0 && (
                                <span
                                  className={`inline-flex items-center gap-0.5 rounded px-1 py-px text-[8px] font-semibold shrink-0 ${
                                    isSel ? 'bg-white/20 text-white' : 'bg-teal-500/20 text-[#0F766E]'
                                  }`}
                                >
                                  <Eye className="w-2.5 h-2.5" />
                                  <span>Vis</span>
                                </span>
                              )}
                              {pinCount > 0 && (
                                <span
                                  className={`inline-flex items-center gap-0.5 rounded px-1 py-px text-[8px] font-semibold shrink-0 ${
                                    isSel ? 'bg-white/20 text-white' : 'bg-violet-500/20 text-[#6D28D9]'
                                  }`}
                                >
                                  <Pin className="w-2.5 h-2.5" />
                                  <span>Pin</span>
                                </span>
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
              {/* Marquee Multi-Select Box */}
              {marqueeRect && (
                <div
                  style={{
                    left: marqueeRect.left,
                    top: marqueeRect.top,
                    width: marqueeRect.width,
                    height: marqueeRect.height,
                  }}
                  className="pointer-events-none absolute border border-[#254EDB] bg-[#254EDB]/15 rounded-xs z-30"
                />
              )}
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

            {/* 60fps DOM Playhead (strictly clamped within [0..100%] of Timeline tracks; cap is directly grabbable) */}
            <div
              ref={playheadBarRef}
              className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] -ml-[1px] bg-[#DC2626] z-20"
              style={{
                left: `${Math.max(0, Math.min(100, (currentTime / Math.max(0.1, project.durationSec)) * 100))}%`,
              }}
            >
              <div
                onPointerDown={startScrub}
                title="Kéo để tua Playhead (kéo sát mép trái/phải để tự trượt Timeline)"
                className="pointer-events-auto cursor-ew-resize w-3 h-3.5 -ml-[5px] -mt-0.5 rounded-b-sm bg-[#DC2626] shadow-xs"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Pro-NLE Bottom Horizontal Pan & Zoom Navigator Bar (visible when zoomed in) */}
      {zoomLevel > 1.02 && (
        <div className="h-6 shrink-0 border-t border-[#E4DFD5] bg-[#F5F2EB] flex items-center gap-2 px-2 select-none">
          <div className="w-[152px] shrink-0 flex items-center justify-between text-[10px] font-mono-num text-[#7A746C]">
            <span>{zoomLevel.toFixed(1)}×</span>
            <button
              type="button"
              onClick={() => setZoomLevel(1)}
              title="Thu vừa toàn bộ Timeline (1×)"
              className="px-1.5 py-0.5 rounded border border-[#DFD9CE] bg-white text-[#4C4843] hover:text-[#254EDB] cursor-pointer leading-none"
            >
              Fit
            </button>
          </div>
          <div
            ref={navTrackRef}
            title="Kéo thanh trượt để lướt trái/phải · Cuộn chuột hoặc giữ chuột giữa để kéo ngang"
            onPointerDown={(e) => {
              const track = navTrackRef.current;
              const scroller = timelineScrollRef?.current;
              if (!track || !scroller) return;
              const rect = track.getBoundingClientRect();
              const thumbWFrac = Math.min(1, 1 / zoomLevel);
              const thumbW = rect.width * thumbWFrac;
              const maxTravel = Math.max(1, rect.width - thumbW);
              const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
              const currentThumbLeft = scrollRatio * maxTravel;
              const clickX = e.clientX - rect.left;
              const insideThumb = clickX >= currentThumbLeft && clickX <= currentThumbLeft + thumbW;
              const grabOffset = insideThumb ? clickX - currentThumbLeft : thumbW * 0.5;
              const updateFromClientX = (cx: number) => {
                const nextLeft = Math.max(0, Math.min(maxTravel, cx - rect.left - grabOffset));
                const nextRatio = nextLeft / maxTravel;
                scroller.scrollLeft = nextRatio * maxScroll;
                setScrollRatio(nextRatio);
              };
              updateFromClientX(e.clientX);
              const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            }}
            className="relative flex-1 h-3 rounded-full bg-[#E4DFD5] cursor-pointer overflow-hidden"
          >
            <div
              style={{
                width: `${Math.max(8, (1 / zoomLevel) * 100)}%`,
                left: `${scrollRatio * (100 - Math.max(8, (1 / zoomLevel) * 100))}%`,
              }}
              className="absolute top-0 bottom-0 rounded-full bg-[#254EDB] hover:brightness-110 transition-[filter] cursor-grab active:cursor-grabbing"
            />
          </div>
        </div>
      )}

      {/* Dismissible Pre-Flight Lint Report Floating Panel */}
      {lintReport &&
        createPortal(
          <div className="fixed bottom-16 right-4 w-[340px] max-h-[290px] flex flex-col rounded-lg border border-[#DFD9CE] bg-white p-2.5 shadow-2xl z-[9990] text-[11px] space-y-2">
            <div className="flex items-center justify-between border-b border-[#EAE5DC] pb-1.5 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <ShieldCheck
                  className={`w-3.5 h-3.5 shrink-0 ${
                    lintReport.errorCount > 0
                      ? 'text-[#DC2626]'
                      : lintReport.warningCount > 0
                        ? 'text-[#D97706]'
                        : 'text-[#059669]'
                  }`}
                />
                <span className="font-semibold text-[#1A1917] truncate">
                  Kiểm tra Linter (Pre-Flight)
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[9.5px] font-mono-num text-[#6D675F]">
                  {lintReport.errorCount} lỗi · {lintReport.warningCount} cảnh báo
                </span>
                {onClearLintReport && (
                  <button
                    type="button"
                    onClick={onClearLintReport}
                    className="text-[#94A3B8] hover:text-[#1A1917] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto atelier-scroll space-y-1.5 pr-0.5">
              {lintReport.issues.length === 0 ? (
                <div className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-[10.5px] font-medium text-emerald-800">
                  Không phát hiện lỗi hay cảnh báo nào. Timeline sẵn sàng xuất!
                </div>
              ) : (
                lintReport.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className={`rounded border p-1.5 space-y-0.5 ${
                      issue.severity === 'error'
                        ? 'border-rose-200 bg-rose-50/70'
                        : issue.severity === 'warning'
                          ? 'border-amber-200 bg-amber-50/70'
                          : 'border-sky-200 bg-sky-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`text-[10.5px] font-semibold truncate ${
                          issue.severity === 'error'
                            ? 'text-rose-800'
                            : issue.severity === 'warning'
                              ? 'text-amber-900'
                              : 'text-sky-900'
                        }`}
                      >
                        {issue.title}
                      </span>
                      {issue.timeSec !== undefined && (
                        <button
                          type="button"
                          onClick={() => onSeek(issue.timeSec!)}
                          title="Nhảy tới mốc thời gian này"
                          className="px-1.5 py-0.5 rounded bg-white border border-[#DFD9CE] hover:border-[#254EDB] text-[9.5px] font-mono-num font-semibold text-[#254EDB] cursor-pointer shrink-0"
                        >
                          {issue.timeSec.toFixed(2)}s
                        </button>
                      )}
                    </div>
                    <div className="text-[10px] text-[#4C4843] leading-snug">{issue.detail}</div>
                  </div>
                ))
              )}
            </div>
          </div>,
          document.body
        )}

      {/* NLE Right-Click Context Menu (Quick Actions + Cross-Panel Preset/Expression/FX Insert) */}
      {contextMenu &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995]"
            onClick={() => setContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                left: Math.max(8, Math.min(window.innerWidth - 256, contextMenu.x)),
                top: Math.max(8, Math.min(window.innerHeight - 340, contextMenu.y)),
              }}
              className="fixed w-[248px] max-h-[80vh] overflow-y-auto atelier-scroll rounded-xl border border-[#DFD9CE] bg-white p-1.5 shadow-2xl text-[11px] text-[#1A1917] space-y-1"
            >
              <div className="px-2 py-0.5 flex items-center justify-between text-[10px] font-mono-num text-[#7A746C]">
                <span>{contextMenu.clipId ? 'Thao tác Clip' : 'Thao tác Track'}</span>
                <span>{contextMenu.timeSec.toFixed(2)}s</span>
              </div>
              {contextMenu.clipId && (
                <div className="space-y-0.5 pb-1 border-b border-[#ECE7DE]">
                  <button
                    type="button"
                    onClick={() => {
                      handleSplitSelected();
                      setContextMenu(null);
                    }}
                    className="w-full flex items-center justify-between rounded-md px-2 py-1 hover:bg-[#EEF2FD] hover:text-[#254EDB] cursor-pointer"
                  >
                    <span>Cắt tại Playhead</span>
                    <kbd className="text-[9.5px] opacity-60">S</kbd>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const tr = project.tracks.find((t) => t.id === contextMenu.trackId);
                      const c = tr?.clips.find((x) => x.id === contextMenu.clipId);
                      if (tr && !tr.locked && c) {
                        const len = Math.max(0.08, c.endSec - c.startSec);
                        const ns = Math.min(120 - len, c.endSec + 0.08);
                        const dup: TimelineClip = {
                          ...c,
                          id: uid('clip'),
                          startSec: Number(Math.max(0, ns).toFixed(2)),
                          endSec: Number(Math.min(120, Math.max(0, ns) + len).toFixed(2)),
                          params: { ...c.params },
                          ...(c.bezier ? { bezier: [...c.bezier] as [number, number, number, number] } : {}),
                          ...(c.visibility ? { visibility: { ...c.visibility } } : {}),
                          ...(c.zOverrides ? { zOverrides: { ...c.zOverrides } } : {}),
                          ...(c.pinOffsets ? { pinOffsets: clonePinOffsets(c.pinOffsets) } : {}),
                        };
                        onChangeProject((prev) => ({
                          ...prev,
                          durationSec: Math.max(prev.durationSec, Math.min(120, Math.ceil(dup.endSec * 2) / 2)),
                          tracks: prev.tracks.map((t) =>
                            t.id === contextMenu.trackId && !t.locked ? { ...t, clips: [...t.clips, dup] } : t
                          ),
                        }));
                        onSelectClip(dup.id);
                      }
                      setContextMenu(null);
                    }}
                    className="w-full flex items-center justify-between rounded-md px-2 py-1 hover:bg-[#EEF2FD] hover:text-[#254EDB] cursor-pointer"
                  >
                    <span>Nhân bản Clip</span>
                    <kbd className="text-[9.5px] opacity-60">Ctrl+D</kbd>
                  </button>
                  <div className="grid grid-cols-2 gap-1 px-1 py-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        handleTimeStretchSelected(0.8);
                        setContextMenu(null);
                      }}
                      className="rounded border border-[#DFD9CE] bg-[#FAF8F4] px-1.5 py-0.5 text-[10px] font-mono-num hover:border-[#254EDB] hover:text-[#254EDB] cursor-pointer"
                    >
                      Nhanh 0.8×
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleTimeStretchSelected(1.25);
                        setContextMenu(null);
                      }}
                      className="rounded border border-[#DFD9CE] bg-[#FAF8F4] px-1.5 py-0.5 text-[10px] font-mono-num hover:border-[#254EDB] hover:text-[#254EDB] cursor-pointer"
                    >
                      Chậm 1.25×
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      captureAllParamsToSelected();
                      setContextMenu(null);
                    }}
                    className="w-full flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[#EEF2FD] hover:text-[#254EDB] cursor-pointer"
                  >
                    <Camera className="w-3 h-3" />
                    <span>Chụp tham số hiện tại vào Clip</span>
                  </button>
                  {(visibilityTargets.length > 0 || (customPins && customPins.length > 0)) && (
                    <button
                      type="button"
                      onClick={() => {
                        setClipVisPinPos({
                          left: Math.max(8, Math.min(window.innerWidth - 332, contextMenu.x)),
                          top: Math.max(12, Math.min(window.innerHeight - 360, contextMenu.y)),
                          openBelow: true,
                        });
                        setClipVisPinOpen(true);
                        setContextMenu(null);
                      }}
                      className="w-full flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[#EEF2FD] hover:text-[#254EDB] cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      <span>Chỉnh Layer Vis / Z / Pin</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const delId = contextMenu.clipId;
                      onChangeProject((prev) => ({
                        ...prev,
                        tracks: prev.tracks.map((t) =>
                          t.locked ? t : { ...t, clips: t.clips.filter((c) => c.id !== delId) }
                        ),
                      }));
                      onSelectClip(null);
                      setContextMenu(null);
                    }}
                    className="w-full flex items-center justify-between rounded-md px-2 py-1 text-[#DC2626] hover:bg-rose-500/10 cursor-pointer"
                  >
                    <span>Xóa Clip</span>
                    <kbd className="text-[9.5px] opacity-60">Del</kbd>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  addClipToTrack(createEmptyClip(contextMenu.timeSec));
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[#EEF2FD] hover:text-[#254EDB] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Chèn Clip trống tại {contextMenu.timeSec.toFixed(2)}s</span>
              </button>

              {onQuickInsertFromContext && (
                <>
                  <div className="pt-1 border-t border-[#ECE7DE]">
                    <div className="px-2 pb-1 text-[9.5px] font-semibold uppercase tracking-wider text-[#8C867C]">
                      Chèn nhanh
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onQuickInsertFromContext('pose', 'current', contextMenu.timeSec, contextMenu.trackId);
                        setContextMenu(null);
                      }}
                      className="w-full flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-[#254EDB] hover:bg-[#EEF2FD] cursor-pointer"
                    >
                      <ClipboardPaste className="w-3 h-3" />
                      <span>Dán Pose hiện tại vào Track</span>
                    </button>
                    <div className="px-1.5 pt-1 text-[9.5px] text-[#8C867C]">Biểu cảm:</div>
                    <div className="flex flex-wrap gap-1 px-1.5 py-1">
                      {(
                        [
                          { id: 'blush', label: 'Ngại' },
                          { id: 'wink', label: 'Nháy mắt' },
                          { id: 'surprised', label: 'Ngạc nhiên' },
                          { id: 'tsun', label: 'Giận dỗi' },
                          { id: 'sleepy', label: 'Buồn ngủ' },
                        ] as const
                      ).map((ex) => (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => {
                            onQuickInsertFromContext('expr', ex.id, contextMenu.timeSec, contextMenu.trackId);
                            setContextMenu(null);
                          }}
                          className="rounded border border-[#DFD9CE] bg-[#FAF8F4] hover:border-[#254EDB] hover:text-[#254EDB] px-1.5 py-0.5 text-[10px] cursor-pointer"
                        >
                          {ex.label}
                        </button>
                      ))}
                    </div>
                    <div className="px-1.5 pt-0.5 text-[9.5px] text-[#8C867C]">Chuyển động & FX:</div>
                    <div className="flex flex-wrap gap-1 px-1.5 py-1">
                      {(
                        [
                          { kind: 'preset', id: 'nod', label: 'Gật đầu' },
                          { kind: 'preset', id: 'blink', label: 'Chớp mắt' },
                          { kind: 'preset', id: 'bounce', label: 'Nhún vui' },
                          { kind: 'fx', id: 'impact', label: 'Impact FX' },
                          { kind: 'fx', id: 'rim', label: 'Rim Light' },
                          { kind: 'fx', id: 'chromatic', label: 'Chromatic' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={`${item.kind}-${item.id}`}
                          type="button"
                          onClick={() => {
                            onQuickInsertFromContext(item.kind, item.id, contextMenu.timeSec, contextMenu.trackId);
                            setContextMenu(null);
                          }}
                          className="rounded border border-[#DFD9CE] bg-[#FAF8F4] hover:border-[#254EDB] hover:text-[#254EDB] px-1.5 py-0.5 text-[10px] cursor-pointer"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};
