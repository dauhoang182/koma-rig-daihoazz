import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Download,
  Upload,
  History,
  KeyRound,
  Crosshair,
  Video,
  Circle,
  Square,
  RotateCcw,
  Loader2,
  ImagePlus,
  MousePointer2,
  Eye,
  Wind,
  Activity,
  Grid3X3,
  Globe,
  Check,
  Layers,
  Sliders,
  SlidersHorizontal,
  X,
  Film,
  Package,
  ChevronDown,
  FileCode2,
  FolderOpen,
  Folder,
} from 'lucide-react';
import {
  DEFAULT_POST_FX,
  type AvatarLandmarks,
  type AvatarModel,
  type BatchExportShot,
  type CustomRigPin,
  type EmotionStickerKind,
  type ExpressionId,
  type HistoryRecordMeta,
  type MotionId,
  type OnionSkinConfig,
  type PartBlendMode,
  type PartRole,
  type PostFxSettings,
  type ReferenceBgConfig,
  type RigParams,
  type RigPart,
  type SocketSticker,
  type StageBackground,
  type UploadDraftRecord,
  type ViewerSettings,
} from './types/rig';
import {
  bakePhysicsTimeline,
  createInitialPhysicsState,
  type BakedPhysicsTrack,
} from './engine/physics';
import type { OnionSkinGhostPass } from './engine/live2dRenderer';
import {
  DEFAULT_RIG_PARAMS,
  EXPRESSION_PRESETS,
  MOTION_PRESETS,
  PART_ROLE_META,
} from './engine/presets';
import {
  DEFAULT_PRESET_MODEL,
  getBuiltinPresetById,
  isBuiltinPresetId,
} from './engine/defaultPreset';
import { Live2DStage, type Live2DStageHandle } from './components/Live2DStage';
import { PartsLayerRail } from './components/PartsLayerRail';
import { ParamSidebar } from './components/ParamSidebar';
import { CreatorModal } from './components/CreatorModal';
import { ApiSettingsModal } from './components/ApiSettingsModal';
import { HistoryDrawer } from './components/HistoryDrawer';
import {
  TimelinePanel,
  type TimelineExportMode,
  type TimelineLayoutMode,
} from './components/TimelinePanel';
import { TimelineSidebar } from './components/TimelineSidebar';
import {
  type SavedTimelineMacro,
  type TimelineClip,
  type TimelineProject,
  PARAM_META,
  createBlinkClip,
  createDefaultTimeline,
  createEmptyClip,
  createHappyBounceClip,
  createHeadSwayClip,
  createHipSwayClips,
  createNodClip,
  createPopClip,
  createWindGustClip,
  createWinkClip,
  createZoomPopClip,
  evaluateTimeline,
  evaluateTimelinePins,
  evaluateTimelineVisibility,
  evaluateTimelineZOverrides,
  getActiveParamKeysAtTime,
  loadSavedTimeline,
  loadTimelineMacros,
  saveTimelineMacros,
  saveTimelineToStorage,
  uid,
} from './engine/timelineEngine';
import {
  type LoadedAudioTrack,
  TimelineAudioPlayer,
  buildMultiBandReactiveTracks,
  decodeAudioFile,
  detectAudioPeaks,
} from './engine/audioTimeline';
import {
  PuppetRecorderSession,
  createPuppetTrack,
  type PuppetPrecision,
} from './utils/puppetRecorder';
import { lintTimelineProject, type LintReport } from './utils/animationLinter';
import {
  checkFfmpegStatus,
  encodePngFramesViaFfmpeg,
  type FfmpegStatus,
} from './utils/ffmpegBridge';
import {
  type ApiProviderMode,
  checkApiHealth,
  regeneratePartApi,
} from './services/api';
import { useI18n } from './i18n/I18nContext';
import { LOCALE_OPTIONS } from './i18n/translations';
import {
  exportRigBundleZip,
  exportHistoryBackupZip,
  importRigFromFile,
} from './utils/rigArchive';
import { importPsdFile } from './utils/psdImporter';
import { saveCustomExpressions } from './utils/poseAndExpressionUtils';
import { saveSmartLinks } from './utils/smartLinks';
import { useTimelineUndoHistory } from './hooks/useTimelineUndoHistory';
import { useRigPinsAndPoses } from './hooks/useRigPinsAndPoses';
import { useLiveSourceReload } from './hooks/useLiveSourceReload';
import {
  exportKomaProjectZip,
  importKomaProjectZip,
  isKomaProjectZip,
} from './utils/projectBundle';
import {
  supportsDirectoryExport,
  triggerVideoDownload,
  type ExportResolutionPreset,
  type RecordingFramingMode,
} from './utils/stageRecorder';
import {
  buildHeadRoiCrop,
  buildRegistrationRetryInstruction,
  compositeRoiPartToFullCanvas,
  computeNearestAspectRatio,
  isHeadRoiRole,
  mapFullLandmarksToRoi,
  shouldUseHeadRoi,
  validatePartRegistration,
} from './utils/partRegistration';
import {
  clearAllHistory,
  deleteHistoryModel,
  deleteUploadDraft,
  getActiveModelId,
  listHistoryMeta,
  listUploadDrafts,
  loadAllHistoryModels,
  loadHistoryModel,
  renameHistoryModel,
  saveHistoryModel,
  saveUploadDraft,
  setActiveModelId,
} from './services/historyStorage';

const STAGE_SWATCHES: Array<{ id: StageBackground; color: string; ring: string }> = [
  { id: 'paper', color: '#F3F0E8', ring: '#CFC8BC' },
  { id: 'grid', color: '#E2DDD2', ring: '#BFB8AA' },
  { id: 'chroma', color: '#00D62B', ring: '#059669' },
  { id: 'ink', color: '#181C26', ring: '#334155' },
];

export default function App() {
  const {
    locale,
    setLocale,
    t,
    getExprLabel,
    getMotionLabel,
    getStageBgLabel,
    getPartDisplayName,
    getPresetDisplayName,
  } = useI18n();
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement>(null);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const fileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!langMenuOpen && !fileMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (langMenuOpen && langMenuRef.current && !langMenuRef.current.contains(target)) {
        setLangMenuOpen(false);
      }
      if (fileMenuOpen && fileMenuRef.current && !fileMenuRef.current.contains(target)) {
        setFileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangMenuOpen(false);
        setFileMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [langMenuOpen, fileMenuOpen]);

  const [model, setModel] = useState<AvatarModel>(DEFAULT_PRESET_MODEL);
  const [params, setParams] = useState<RigParams>({ ...DEFAULT_RIG_PARAMS });
  const [liveParams, setLiveParams] = useState<RigParams>({ ...DEFAULT_RIG_PARAMS });
  const [activeExpression, setActiveExpression] = useState<ExpressionId>('normal');
  const [activeMotion, setActiveMotion] = useState<{ id: MotionId; startedAt: number } | null>(null);
  const [fps, setFps] = useState<number>(60);
  const [highlightedPartId, setHighlightedPartId] = useState<string | null>(null);
  const [resetCameraTrigger, setResetCameraTrigger] = useState(0);

  const [settings, setSettings] = useState<ViewerSettings>({
    autoIdle: true,
    dragFollow: true,
    autoBlink: true,
    autoBreath: true,
    physicsEnabled: true,
    showMesh: false,
    editLandmarks: false,
    background: 'paper',
    postFx: { ...DEFAULT_POST_FX },
  });
  const [onionSkin, setOnionSkin] = useState<OnionSkinConfig>({
    enabled: false,
    stepSec: 0.15,
    opacity: 0.26,
  });
  const onionSkinRef = useRef<OnionSkinConfig>(onionSkin);
  onionSkinRef.current = onionSkin;
  const onionSkinGhostsRef = useRef<OnionSkinGhostPass[] | null>(null);
  const onionPrevParamsRef = useRef<RigParams>({ ...DEFAULT_RIG_PARAMS });
  const onionNextParamsRef = useRef<RigParams>({ ...DEFAULT_RIG_PARAMS });
  const onionNeutralPhysRef = useRef(createInitialPhysicsState());

  const [referenceBg, setReferenceBg] = useState<ReferenceBgConfig | null>(null);
  const referenceBgUrlRef = useRef<string | null>(null);
  useEffect(() => {
    return () => {
      if (referenceBgUrlRef.current) {
        URL.revokeObjectURL(referenceBgUrlRef.current);
        referenceBgUrlRef.current = null;
      }
    };
  }, []);

  const [isPuppetRecording, setIsPuppetRecording] = useState(false);
  const isPuppetRecordingRef = useRef(false);
  isPuppetRecordingRef.current = isPuppetRecording;
  const [puppetPrecision, setPuppetPrecision] = useState<PuppetPrecision>('balanced');
  const puppetSessionRef = useRef<PuppetRecorderSession>(new PuppetRecorderSession());
  const [idleActCombo, setIdleActCombo] = useState<{ expr: ExpressionId; motion: MotionId } | null>(
    null
  );
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState(0);
  const [recordMeta, setRecordMeta] = useState<{
    width: number;
    height: number;
    ext: string;
  } | null>(null);

  const stageRef = useRef<Live2DStageHandle>(null);
  const isRecordingRef = useRef(false);
  isRecordingRef.current = isRecording;
  const recordStartedAtRef = useRef<number>(0);

  const [creatorOpen, setCreatorOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<'none' | 'parts' | 'params' | 'stage'>('none');
  const [historyRecords, setHistoryRecords] = useState<HistoryRecordMeta[]>([]);
  const [uploadDrafts, setUploadDrafts] = useState<UploadDraftRecord[]>([]);
  const [selectedDraftForCreator, setSelectedDraftForCreator] = useState<UploadDraftRecord | null>(null);
  const [loadingRecordId, setLoadingRecordId] = useState<string | null>(null);
  const [exportingRecordId, setExportingRecordId] = useState<string | null>(null);
  const [hasServerKey, setHasServerKey] = useState(false);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [activeProvider, setActiveProvider] = useState<ApiProviderMode>('relay');
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingAll, setIsExportingAll] = useState(false);

  // Dedicated Timeline Workspace Tab & 60fps Ref-driven Playback
  const [workspaceTab, setWorkspaceTab] = useState<'studio' | 'timeline'>('studio');
  const {
    timelineProject,
    timelineProjectRef,
    undoRedoState,
    pushTimelineUndoSnapshot,
    updateTimelineProject,
    handleTimelineUndo,
    handleTimelineRedo,
    resetTimelineProject,
  } = useTimelineUndoHistory();
  const [timelineTime, setTimelineTime] = useState<number>(0);
  const [timelinePlaying, setTimelinePlaying] = useState<boolean>(false);
  const [timelineLoop, setTimelineLoop] = useState<boolean>(true);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');
  const [showSafeFrame, setShowSafeFrame] = useState<boolean>(false);
  const [isTimelineRecording, setIsTimelineRecording] = useState<boolean>(false);
  const [pngExportProgress, setPngExportProgress] = useState<string | null>(null);
  const [exportFraming, setExportFraming] = useState<RecordingFramingMode>(() => {
    try {
      const saved = localStorage.getItem('komarig_tl_framing_v2') as RecordingFramingMode | null;
      if (saved === 'tight' || saved === 'full-stage' || saved === 'timeline-union') return saved;
    } catch {
      // ignore
    }
    return 'full-stage';
  });
  const [exportResolution, setExportResolution] = useState<ExportResolutionPreset>(() => {
    try {
      const saved = localStorage.getItem('komarig_tl_res_v1') as ExportResolutionPreset | null;
      if (saved === '720p' || saved === '1080p' || saved === '2k' || saved === '4k') return saved;
    } catch {
      // ignore
    }
    return '1080p';
  });
  const [isDesktopLg, setIsDesktopLg] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 1024px)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopLg(e.matches);
    setIsDesktopLg(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [snapSec, setSnapSec] = useState<number>(0.05);
  const [autoCreateClip, setAutoCreateClip] = useState<boolean>(true);
  const [audioTrack, setAudioTrack] = useState<LoadedAudioTrack | null>(null);
  const [macros, setMacros] = useState<SavedTimelineMacro[]>(() => loadTimelineMacros());
  const [showRigPins, setShowRigPins] = useState<boolean>(false);
  const [placingRigPin, setPlacingRigPin] = useState<boolean>(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  // Portrait-optimized Resizable Timeline Workspace State
  const [timelineLayout, setTimelineLayout] = useState<TimelineLayoutMode>(() => {
    try {
      const saved = localStorage.getItem('komarig_tl_layout_v2') as TimelineLayoutMode | null;
      if (saved === 'portrait-right' || saved === 'portrait-left' || saved === 'classic') return saved;
    } catch {
      // ignore
    }
    return 'portrait-right';
  });
  const [timelineSplitPct, setTimelineSplitPct] = useState<number>(() => {
    try {
      const v = parseFloat(localStorage.getItem('komarig_tl_split_v2') || '');
      if (v >= 32 && v <= 72) return v;
    } catch {
      // ignore
    }
    return 56;
  });
  const [timelineHeightPx, setTimelineHeightPx] = useState<number>(() => {
    try {
      const v = parseFloat(localStorage.getItem('komarig_tl_height_v2') || '');
      if (v >= 180 && v <= 560) return v;
    } catch {
      // ignore
    }
    return 256;
  });
  const [isTimelineExpanded, setIsTimelineExpanded] = useState<boolean>(false);

  const timelineParamsRef = useRef<RigParams | null>({ ...DEFAULT_RIG_PARAMS });
  const timelineVisibilityRef = useRef<Record<string, boolean> | null>(null);
  const timelineZOverridesRef = useRef<Record<string, number> | null>(null);
  const evaluateTimelineParamsAtRef = useRef<((tSec: number) => RigParams) | null>(null);
  const [lintReport, setLintReport] = useState<LintReport | null>(null);
  const [batchShots, setBatchShots] = useState<BatchExportShot[]>([]);
  const [batchExportProgress, setBatchExportProgress] = useState<string | null>(null);
  const [ffmpegStatus, setFfmpegStatus] = useState<FfmpegStatus | null>(null);
  const bakedPhysicsRef = useRef<BakedPhysicsTrack | null>(null);
  const [isPhysicsBaked, setIsPhysicsBaked] = useState(false);
  const [videoToRigProgress, setVideoToRigProgress] = useState<string | null>(null);

  // Invalidate baked physics cache and stale lint report whenever active model switches
  useEffect(() => {
    bakedPhysicsRef.current = null;
    setIsPhysicsBaked(false);
    setLintReport(null);
  }, [model.id]);
  const timelinePinsRef = useRef<CustomRigPin[] | undefined>(undefined);
  const timelinePinsPoolRef = useRef<CustomRigPin[]>([]);
  const loadedAudioFileRef = useRef<File | null>(null);
  const [seamlessLoopExport, setSeamlessLoopExport] = useState<boolean>(true);
  const [isExportingProject, setIsExportingProject] = useState<boolean>(false);
  const audioPlayerRef = useRef<TimelineAudioPlayer>(new TimelineAudioPlayer());
  const audioTrackRef = useRef<LoadedAudioTrack | null>(null);
  audioTrackRef.current = audioTrack;
  const playheadBarRef = useRef<HTMLDivElement | null>(null);
  const timecodeTextRef = useRef<HTMLSpanElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const workspaceContainerRef = useRef<HTMLDivElement | null>(null);
  const splitterDragRef = useRef<{ kind: 'v' | 'h'; startPos: number; origVal: number } | null>(null);
  const timelineLayoutRef = useRef<TimelineLayoutMode>(timelineLayout);
  timelineLayoutRef.current = timelineLayout;
  const timelineSplitPctRef = useRef<number>(timelineSplitPct);
  timelineSplitPctRef.current = timelineSplitPct;
  const timelineHeightPxRef = useRef<number>(timelineHeightPx);
  timelineHeightPxRef.current = timelineHeightPx;
  const timelineTimeRef = useRef<number>(0);
  const selectedTrackIdRef = useRef<string>(selectedTrackId);
  selectedTrackIdRef.current = selectedTrackId;
  const timelineLoopRef = useRef<boolean>(timelineLoop);
  timelineLoopRef.current = timelineLoop;
  const timelinePlayingRef = useRef<boolean>(timelinePlaying);
  timelinePlayingRef.current = timelinePlaying;
  const isTimelineRecordingRef = useRef<boolean>(false);
  isTimelineRecordingRef.current = isTimelineRecording;
  const paramsRef = useRef<RigParams>(params);
  paramsRef.current = params;

  // Load saved timeline whenever active model changes
  useEffect(() => {
    const saved = loadSavedTimeline(model.id);
    resetTimelineProject(saved ?? createDefaultTimeline());
    setSelectedClipId(null);
    setTimelinePlaying(false);
    timelineTimeRef.current = 0;
    setTimelineTime(0);
  }, [model.id, resetTimelineProject]);

  // Persist timeline edits to localStorage (debounced lightly)
  useEffect(() => {
    const id = window.setTimeout(() => {
      saveTimelineToStorage(model.id, timelineProject);
    }, 300);
    return () => window.clearTimeout(id);
  }, [model.id, timelineProject]);

  // Timeline baseline uses ALL user params so dragging sliders without a selected clip edits Base Pose live!
  const getTimelineBase = useCallback((): RigParams => {
    return { ...paramsRef.current };
  }, []);

  // Re-evaluate timeline into ref whenever project, seek time, or base params change
  useEffect(() => {
    if (workspaceTab !== 'timeline') return;
    if (!timelineParamsRef.current) timelineParamsRef.current = { ...DEFAULT_RIG_PARAMS };
    evaluateTimeline(
      timelineProject,
      timelineTimeRef.current,
      getTimelineBase(),
      timelineParamsRef.current
    );
    timelineVisibilityRef.current = evaluateTimelineVisibility(
      timelineProject,
      timelineTimeRef.current
    );
    timelinePinsRef.current = evaluateTimelinePins(
      timelineProject,
      timelineTimeRef.current,
      modelRef.current.customPins,
      timelinePinsPoolRef.current
    );
    if (playheadBarRef.current) {
      const pct = (timelineTimeRef.current / Math.max(0.1, timelineProject.durationSec)) * 100;
      playheadBarRef.current.style.left = `${Math.max(0, Math.min(100, pct))}%`;
    }
    if (timecodeTextRef.current) {
      timecodeTextRef.current.textContent = `${timelineTimeRef.current.toFixed(2)}s`;
    }
  }, [workspaceTab, timelineProject, timelineTime, params, getTimelineBase]);

  // Smooth rAF-throttled Workspace Splitters (zero listener re-binding during drag)
  useEffect(() => {
    let rafId = 0;
    let latestE: PointerEvent | null = null;
    const flush = () => {
      rafId = 0;
      const d = splitterDragRef.current;
      const e = latestE;
      if (!d || !e) return;
      if (d.kind === 'v' && workspaceContainerRef.current) {
        const rect = workspaceContainerRef.current.getBoundingClientRect();
        const deltaPct = ((e.clientX - d.startPos) / Math.max(1, rect.width)) * 100;
        const signed = timelineLayoutRef.current === 'portrait-left' ? -deltaPct : deltaPct;
        const next = Math.max(34, Math.min(72, d.origVal + signed));
        const rounded = Number(next.toFixed(1));
        timelineSplitPctRef.current = rounded;
        setTimelineSplitPct(rounded);
      } else if (d.kind === 'h') {
        const deltaY = d.startPos - e.clientY;
        const next = Math.max(175, Math.min(560, Math.round(d.origVal + deltaY)));
        timelineHeightPxRef.current = next;
        setTimelineHeightPx(next);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!splitterDragRef.current) return;
      latestE = e;
      if (!rafId) rafId = requestAnimationFrame(flush);
    };
    const onUp = () => {
      if (splitterDragRef.current) {
        try {
          localStorage.setItem('komarig_tl_split_v2', String(timelineSplitPctRef.current));
          localStorage.setItem('komarig_tl_height_v2', String(timelineHeightPxRef.current));
        } catch {
          // ignore
        }
      }
      splitterDragRef.current = null;
      latestE = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const handleChangeExportFraming = useCallback((mode: RecordingFramingMode) => {
    setExportFraming(mode);
    try {
      localStorage.setItem('komarig_tl_framing_v2', mode);
    } catch {
      // ignore
    }
  }, []);

  const handleChangeExportResolution = useCallback((res: ExportResolutionPreset) => {
    setExportResolution(res);
    try {
      localStorage.setItem('komarig_tl_res_v1', res);
    } catch {
      // ignore
    }
  }, []);

  const handleChangeTimelineLayout = useCallback((mode: TimelineLayoutMode) => {
    setTimelineLayout(mode);
    try {
      localStorage.setItem('komarig_tl_layout_v2', mode);
    } catch {
      // ignore
    }
  }, []);
  const [isImporting, setIsImporting] = useState(false);
  const [isStageDragOver, setIsStageDragOver] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement>(null);
  const psdInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const modelRef = useRef<AvatarModel>(model);
  modelRef.current = model;
  const autoSaveTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);
  const lastUserActivityAtRef = useRef<number>(0);
  const lastPointerXYRef = useRef({ x: -9999, y: -9999 });
  const autoSelectedExprRef = useRef<boolean>(false);
  const lastAutoComboRef = useRef<{ expr: ExpressionId | null; motion: MotionId | null }>({
    expr: null,
    motion: null,
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  const refreshHistoryLists = useCallback(async () => {
    const [records, drafts] = await Promise.all([listHistoryMeta(), listUploadDrafts()]);
    setHistoryRecords(records);
    setUploadDrafts(drafts);
    return records;
  }, []);

  // Restore saved history & last active avatar on page load / refresh
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const records = await refreshHistoryLists();
      if (cancelled) return;
      const savedActiveId = getActiveModelId();
      if (savedActiveId) {
        const builtin = getBuiltinPresetById(savedActiveId);
        if (builtin) {
          if (builtin.id !== DEFAULT_PRESET_MODEL.id) {
            setModel(builtin);
          }
          return;
        }
        const loaded = await loadHistoryModel(savedActiveId);
        if (cancelled) return;
        if (loaded) {
          setModel(loaded);
          showToast(t('toast.restoredModel', { name: loaded.name }));
        } else if (records.length > 0) {
          setActiveModelId(null);
        }
      }
    })();
    return () => {
      cancelled = true;
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [refreshHistoryLists, showToast]);

  const schedulePersistModelEdit = useCallback(
    (updatedModel: AvatarModel) => {
      if (isBuiltinPresetId(updatedModel.id)) return;
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = window.setTimeout(async () => {
        try {
          await saveHistoryModel(updatedModel);
          await refreshHistoryLists();
        } catch {
          // ignore background auto-save failure
        }
      }, 450);
    },
    [refreshHistoryLists]
  );

  const {
    customExpressions,
    setCustomExpressions,
    smartLinks,
    setSmartLinks,
    handleChangeSmartLinks,
    handlePlaceRigPin,
    handleUpdateRigPin,
    handleDeleteRigPin,
    handleMirrorDuplicatePin,
    handleKeyPinToTimeline,
    handleSaveCustomExpression,
    handleApplyCustomExpression,
    handleClearCustomExpression,
    handleMirrorPose,
    handleCopyPose,
    handlePastePose,
    handleCopyTimeline,
    handlePasteTimeline,
  } = useRigPinsAndPoses({
    modelRef,
    paramsRef,
    timelineProjectRef,
    timelineTimeRef,
    selectedTrackIdRef,
    setModel,
    setParams,
    setActiveExpression,
    setSelectedPinId,
    setPlacingRigPin,
    setShowRigPins,
    setSelectedClipId,
    updateTimelineProject,
    schedulePersistModelEdit,
    showToast,
    creatorOpen,
    settingsOpen,
    historyOpen,
  });

  const applyModelCore = useCallback((nextModel: AvatarModel) => {
    setModel(nextModel);
    setActiveExpression('normal');
    setActiveMotion(null);
    setParams({ ...DEFAULT_RIG_PARAMS });
    setResetCameraTrigger((n) => n + 1);
    setActiveModelId(nextModel.id);
  }, []);

  const {
    liveLinkStatus,
    disconnectLiveLink,
    disconnectIfModelChanged,
    handleLiveReloadNow,
    handleToggleLiveWatch,
    handleImportPsdLive,
    handleImportFolderLive,
    handleImportFolderFiles,
    handleReplacePartImage,
  } = useLiveSourceReload({
    modelRef,
    psdInputRef,
    folderInputRef,
    isImporting,
    setIsImporting,
    setModel,
    applyModelCore,
    refreshHistoryLists,
    setHistoryOpen,
    schedulePersistModelEdit,
    showToast,
  });

  const applyModelToStage = useCallback(
    (nextModel: AvatarModel) => {
      disconnectIfModelChanged(nextModel.id);
      applyModelCore(nextModel);
    },
    [applyModelCore, disconnectIfModelChanged]
  );

  const refreshHealth = useCallback(async () => {
    try {
      const h = await checkApiHealth();
      setHasServerKey(h.hasServerKey);
      setHasApiKey(h.hasKey);
      if (h.provider) setActiveProvider(h.provider);
    } catch {
      // ignore offline health check
    }
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  const applyExpressionPreset = useCallback((exprId: ExpressionId, isAuto = false) => {
    autoSelectedExprRef.current = isAuto;
    setActiveExpression(exprId);
    const preset = EXPRESSION_PRESETS.find((e) => e.id === exprId);
    if (!preset) return;
    setParams((prev) => ({
      ...prev,
      angleX: 0,
      angleY: 0,
      angleZ: 0,
      eyeBallX: 0,
      eyeBallY: 0,
      ...preset.overrides,
    }));
  }, []);

  const handleParamChange = useCallback(<K extends keyof RigParams>(key: K, value: RigParams[K]) => {
    lastUserActivityAtRef.current = performance.now() + 3000;
    autoSelectedExprRef.current = false;
    setIdleActCombo(null);

    if (workspaceTab === 'timeline') {
      // If a clip is selected, edit THAT clip's parameter directly (never double-applying to base pose!)
      if (selectedClipId) {
        let clipMid: number | null = null;
        let playheadOutside = false;
        for (const tr of timelineProjectRef.current.tracks) {
          const found = tr.clips.find((c) => c.id === selectedClipId);
          if (found) {
            if (timelineTimeRef.current < found.startSec || timelineTimeRef.current > found.endSec) {
              playheadOutside = true;
              clipMid = Number(((found.startSec + found.endSec) * 0.5).toFixed(2));
            }
            break;
          }
        }
        updateTimelineProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((tr) => ({
            ...tr,
            clips: tr.clips.map((c) =>
              c.id === selectedClipId ? { ...c, params: { ...c.params, [key]: value } } : c
            ),
          })),
        }));
        if (playheadOutside && clipMid !== null) {
          timelineTimeRef.current = clipMid;
          setTimelineTime(clipMid);
        }
        return;
      }

      // If no clip selected & Auto-Clip is enabled, auto-create a clip right at current playhead!
      if (autoCreateClip) {
        const tNow = timelineTimeRef.current;
        const dur = timelineProjectRef.current.durationSec;
        const startSec = Math.max(0, Math.min(dur - 0.15, tNow));
        const endSec = Math.min(dur, startSec + 0.6);
        const newClip: TimelineClip = {
          ...createEmptyClip(startSec, endSec - startSec),
          label: PARAM_META[key].short,
          params: { [key]: value },
        };
        const targetTrackId =
          timelineProjectRef.current.tracks.find((t) => t.id === selectedTrackIdRef.current && !t.locked)?.id ||
          timelineProjectRef.current.tracks.find((t) => !t.locked)?.id;
        if (targetTrackId) {
          updateTimelineProject((prev) => ({
            ...prev,
            tracks: prev.tracks.map((tr) =>
              tr.id === targetTrackId ? { ...tr, clips: [...tr.clips, newClip] } : tr
            ),
          }));
          setSelectedClipId(newClip.id);
          const mid = Number(((newClip.startSec + newClip.endSec) * 0.5).toFixed(2));
          timelineTimeRef.current = mid;
          setTimelineTime(mid);
          return;
        }
      }
    }

    setParams((prev) => ({ ...prev, [key]: value }));
  }, [workspaceTab, selectedClipId, autoCreateClip, updateTimelineProject]);

  const handleExpressionClick = useCallback(
    (exprId: ExpressionId) => {
      lastUserActivityAtRef.current = performance.now() + 2500;
      setIdleActCombo(null);
      applyExpressionPreset(exprId, false);
    },
    [applyExpressionPreset]
  );

  const handleMotionClick = useCallback((motionId: MotionId) => {
    lastUserActivityAtRef.current = performance.now() + 2000;
    setIdleActCombo(null);
    setActiveMotion({ id: motionId, startedAt: performance.now() });
  }, []);

  const handleResetParams = useCallback(() => {
    lastUserActivityAtRef.current = performance.now() + 2000;
    autoSelectedExprRef.current = false;
    setIdleActCombo(null);
    setActiveExpression('normal');
    setActiveMotion(null);
    setParams({ ...DEFAULT_RIG_PARAMS });
    showToast(t('toast.paramsReset'));
  }, [showToast, t]);

  const toggleSetting = useCallback(
    (
      key:
        | 'autoIdle'
        | 'dragFollow'
        | 'autoBlink'
        | 'autoBreath'
        | 'physicsEnabled'
        | 'showMesh'
        | 'editLandmarks'
        | 'ultraMesh'
    ) => {
      setSettings((s) => {
        const nextVal = !s[key];
        if (key === 'autoIdle' && !nextVal) {
          setIdleActCombo(null);
          if (autoSelectedExprRef.current) {
            autoSelectedExprRef.current = false;
            setActiveExpression('normal');
            setActiveMotion(null);
            setParams({ ...DEFAULT_RIG_PARAMS });
          }
        }
        return { ...s, [key]: nextVal };
      });
    },
    []
  );

  const handleToggleRecording = useCallback(async () => {
    if (isRecordingRef.current) {
      isRecordingRef.current = false;
      setIsRecording(false);
      setRecordMeta(null);
      try {
        const res = await stageRef.current?.stopRecording();
        if (!res || res.blob.size === 0) {
          showToast(t('toast.recTooShort'));
          return;
        }
        triggerVideoDownload(res.blob, model.name, res.ext);
        const sec = (res.durationMs / 1000).toFixed(1);
        showToast(
          t('toast.recDone', {
            sec,
            w: res.width,
            h: res.height,
            ext: res.ext.toUpperCase(),
          })
        );
      } catch (err: any) {
        showToast(err?.message || t('toast.recStopFailed'));
      }
      return;
    }

    // Start tight-framed HD recording & immediately launch continuous Expression × Motion showcase loop
    try {
      if (settings.editLandmarks) {
        setSettings((s) => ({ ...s, editLandmarks: false }));
      }
      const info = stageRef.current?.startRecording({ resolution: exportResolution });
      if (!info) {
        showToast(t('toast.stageNotReady'));
        return;
      }
      isRecordingRef.current = true;
      recordStartedAtRef.current = performance.now();
      setRecordElapsedSec(0);
      setRecordMeta({ width: info.width, height: info.height, ext: info.ext });
      setActiveMotion(null);
      setToast(null);
      setIsRecording(true);
    } catch (err: any) {
      showToast(err?.message || t('toast.recUnsupported'));
    }
  }, [exportResolution, model.name, settings.editLandmarks, showToast, t]);

  // Live recording elapsed timer
  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setRecordElapsedSec(Math.floor((performance.now() - recordStartedAtRef.current) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Track global pointer/keyboard activity so random Expression × Motion rotation runs
  // whenever the user's mouse has been still for a moment, and yields immediately when they move!
  useEffect(() => {
    const onUserMove = (e: PointerEvent) => {
      if (isRecordingRef.current) return;
      const dist = Math.hypot(
        e.clientX - lastPointerXYRef.current.x,
        e.clientY - lastPointerXYRef.current.y
      );
      if (dist < 3) return;
      lastPointerXYRef.current = { x: e.clientX, y: e.clientY };
      lastUserActivityAtRef.current = performance.now();
      if (autoSelectedExprRef.current) {
        applyExpressionPreset('normal', false);
        setIdleActCombo(null);
      }
    };
    const onUserAction = () => {
      if (isRecordingRef.current) return;
      lastUserActivityAtRef.current = performance.now();
    };
    window.addEventListener('pointermove', onUserMove, { passive: true });
    window.addEventListener('pointerdown', onUserAction, { passive: true });
    window.addEventListener('wheel', onUserAction, { passive: true });
    window.addEventListener('keydown', onUserAction, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onUserMove);
      window.removeEventListener('pointerdown', onUserAction);
      window.removeEventListener('wheel', onUserAction);
      window.removeEventListener('keydown', onUserAction);
    };
  }, [applyExpressionPreset]);

  // Random Dock Expression × Motion Auto-Rotator:
  // - During recording: launches lively Expression × Motion combos immediately (450ms–1050ms gaps)
  // - During idle browsing: runs after mouse stillness (~1.8s) with 800ms–2000ms random gaps
  useEffect(() => {
    const canAutoPlay =
      workspaceTab === 'studio' &&
      (isRecording || settings.autoIdle) &&
      !settings.editLandmarks &&
      !creatorOpen &&
      !settingsOpen &&
      !historyOpen;

    if (!canAutoPlay) {
      setIdleActCombo(null);
      return;
    }

    // Wait until any currently playing motion finishes before scheduling the next random combo
    if (activeMotion !== null) return;

    let timerId: number | null = null;
    let cancelled = false;

    const MOUSE_IDLE_THRESHOLD_MS = 1800;

    const triggerRandomCombo = () => {
      const prevMotion = lastAutoComboRef.current.motion;
      const prevExpr = lastAutoComboRef.current.expr;

      // During recording, prioritize vivid non-neutral expressions so every beat feels expressive
      const exprPool = isRecordingRef.current
        ? EXPRESSION_PRESETS.filter((e) => e.id !== 'normal' && e.id !== prevExpr)
        : EXPRESSION_PRESETS.filter((e) => e.id !== prevExpr);
      const pickedExpr =
        exprPool[Math.floor(Math.random() * exprPool.length)] || EXPRESSION_PRESETS[0];

      // Avoid awkward combos like sleeping while jumping/talking
      const allowedMotions = MOTION_PRESETS.filter((m) => {
        if (m.id === prevMotion) return false;
        if (pickedExpr.id === 'sleepy' && (m.id === 'bounce' || m.id === 'talk')) return false;
        return true;
      });
      const pickedMotion =
        allowedMotions[Math.floor(Math.random() * allowedMotions.length)] ||
        MOTION_PRESETS[0];

      lastAutoComboRef.current = { expr: pickedExpr.id, motion: pickedMotion.id };
      applyExpressionPreset(pickedExpr.id, true);
      setActiveMotion({ id: pickedMotion.id, startedAt: performance.now() });
      setIdleActCombo({ expr: pickedExpr.id, motion: pickedMotion.id });
    };

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      timerId = window.setTimeout(() => {
        if (cancelled) return;
        if (!isRecordingRef.current) {
          const now = performance.now();
          const idleFor =
            lastUserActivityAtRef.current === 0
              ? MOUSE_IDLE_THRESHOLD_MS
              : now - lastUserActivityAtRef.current;

          if (idleFor < MOUSE_IDLE_THRESHOLD_MS) {
            scheduleNext(Math.max(300, MOUSE_IDLE_THRESHOLD_MS - idleFor + 150));
            return;
          }
        }
        triggerRandomCombo();
      }, delayMs);
    };

    if (isRecording) {
      // Right when recording starts, fire the first combo almost immediately (~200ms);
      // subsequent combos during recording have brisk 450–1050ms breathing gaps.
      const justStarted = performance.now() - recordStartedAtRef.current < 600;
      const gapMs = justStarted ? 200 : Math.round(450 + Math.random() * 600);
      scheduleNext(gapMs);
    } else {
      const randomGapMs = Math.round(800 + Math.random() * 1200);
      const now = performance.now();
      const waitForMouseIdle =
        lastUserActivityAtRef.current === 0
          ? 0
          : Math.max(0, MOUSE_IDLE_THRESHOLD_MS - (now - lastUserActivityAtRef.current));
      scheduleNext(waitForMouseIdle + randomGapMs);
    }

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [
    isRecording,
    settings.autoIdle,
    settings.editLandmarks,
    creatorOpen,
    settingsOpen,
    historyOpen,
    activeMotion,
    applyExpressionPreset,
    workspaceTab,
  ]);

  // Finish timeline recording and trigger video download
  const finishTimelineRecording = useCallback(async () => {
    audioPlayerRef.current.stop();
    isTimelineRecordingRef.current = false;
    setIsTimelineRecording(false);
    isRecordingRef.current = false;
    setIsRecording(false);
    setRecordMeta(null);
    setTimelinePlaying(false);
    try {
      const res = await stageRef.current?.stopRecording();
      if (!res || res.blob.size === 0) {
        showToast(t('toast.recTooShort'));
        return;
      }
      triggerVideoDownload(res.blob, `${model.name}_timeline`, res.ext);
      const sec = (res.durationMs / 1000).toFixed(1);
      showToast(
        t('toast.recDone', {
          sec,
          w: res.width,
          h: res.height,
          ext: res.ext.toUpperCase(),
        })
      );
    } catch (err: any) {
      showToast(err?.message || t('toast.recStopFailed'));
    }
  }, [model.name, showToast, t]);

  const refreshOnionSkinGhosts = useCallback(
    (proj: TimelineProject, tSec: number, base: RigParams) => {
      const cfg = onionSkinRef.current;
      if (!cfg.enabled) {
        onionSkinGhostsRef.current = null;
        return;
      }
      const step = Math.max(0.05, Math.min(0.5, cfg.stepSec));
      const passes: OnionSkinGhostPass[] = [];
      const neutralCam = { panX: 0, panY: 0.015, zoom: 1.0 };
      const prevT = tSec - step;
      if (prevT >= 0) {
        evaluateTimeline(proj, prevT, base, onionPrevParamsRef.current);
        passes.push({
          params: onionPrevParamsRef.current,
          physics: onionNeutralPhysRef.current,
          camera: neutralCam,
          tint: [0.24, 0.65, 1.0],
          opacity: cfg.opacity,
          visibilityOverrides: evaluateTimelineVisibility(proj, prevT),
          customPins: evaluateTimelinePins(proj, prevT, modelRef.current.customPins),
        });
      }
      const nextT = tSec + step;
      if (nextT <= proj.durationSec) {
        evaluateTimeline(proj, nextT, base, onionNextParamsRef.current);
        passes.push({
          params: onionNextParamsRef.current,
          physics: onionNeutralPhysRef.current,
          camera: neutralCam,
          tint: [1.0, 0.36, 0.48],
          opacity: cfg.opacity * 0.9,
          visibilityOverrides: evaluateTimelineVisibility(proj, nextT),
          customPins: evaluateTimelinePins(proj, nextT, modelRef.current.customPins),
        });
      }
      onionSkinGhostsRef.current = passes.length > 0 ? passes : null;
    },
    []
  );

  // 60fps zero-re-render Timeline playback loop (+ synced Web Audio!)
  useEffect(() => {
    if (workspaceTab !== 'timeline' || !timelinePlaying) {
      audioPlayerRef.current.stop();
      return;
    }
    let rafId = 0;
    let lastTs = performance.now();

    const initProj = timelineProjectRef.current;
    if (!isTimelineRecordingRef.current && initProj.workArea?.enabled) {
      const waStart = Math.max(0, Math.min(initProj.durationSec - 0.1, initProj.workArea.startSec));
      const waEnd = Math.max(waStart + 0.1, Math.min(initProj.durationSec, initProj.workArea.endSec));
      if (timelineTimeRef.current < waStart || timelineTimeRef.current >= waEnd - 0.01) {
        timelineTimeRef.current = waStart;
      }
    }

    if (audioTrackRef.current && !isTimelineRecordingRef.current) {
      audioPlayerRef.current.start(audioTrackRef.current.buffer, timelineTimeRef.current, false);
    }

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      const proj = timelineProjectRef.current;
      const useWa = !isTimelineRecordingRef.current && Boolean(proj.workArea?.enabled);
      const loopStart = useWa && proj.workArea ? Math.max(0, Math.min(proj.durationSec - 0.1, proj.workArea.startSec)) : 0;
      const loopEnd = useWa && proj.workArea ? Math.max(loopStart + 0.1, Math.min(proj.durationSec, proj.workArea.endSec)) : proj.durationSec;

      const audioClockSec = audioTrackRef.current ? audioPlayerRef.current.getPlaybackTimeSec() : null;
      let nextT = audioClockSec !== null ? audioClockSec : timelineTimeRef.current + dt;

      if (nextT >= loopEnd) {
        if (isTimelineRecordingRef.current) {
          timelineTimeRef.current = proj.durationSec;
          setTimelineTime(proj.durationSec);
          void finishTimelineRecording();
          return;
        }
        if (timelineLoopRef.current) {
          const span = Math.max(0.1, loopEnd - loopStart);
          nextT = loopStart + ((nextT - loopStart) % span);
          if (audioTrackRef.current) {
            audioPlayerRef.current.start(audioTrackRef.current.buffer, nextT, false);
          }
        } else {
          timelineTimeRef.current = loopEnd;
          setTimelineTime(loopEnd);
          setTimelinePlaying(false);
          return;
        }
      }

      timelineTimeRef.current = nextT;
      if (!timelineParamsRef.current) timelineParamsRef.current = { ...DEFAULT_RIG_PARAMS };
      const tlBase = getTimelineBase();
      evaluateTimelineParamsAtRef.current = (tSec: number) =>
        evaluateTimeline(timelineProjectRef.current, tSec, tlBase);
      evaluateTimeline(proj, nextT, tlBase, timelineParamsRef.current);
      timelineVisibilityRef.current = evaluateTimelineVisibility(proj, nextT);
      timelineZOverridesRef.current = evaluateTimelineZOverrides(proj, nextT);
      timelinePinsRef.current = evaluateTimelinePins(
        proj,
        nextT,
        modelRef.current.customPins,
        timelinePinsPoolRef.current
      );
      refreshOnionSkinGhosts(proj, nextT, tlBase);

      const safeDur = Math.max(0.1, proj.durationSec);
      const ratio = nextT / safeDur;
      if (playheadBarRef.current) {
        playheadBarRef.current.style.left = `${ratio * 100}%`;
      }
      if (timecodeTextRef.current) {
        timecodeTextRef.current.textContent = `${nextT.toFixed(2)}s`;
      }
      const scroller = timelineScrollRef.current;
      if (scroller && scroller.scrollWidth > scroller.clientWidth + 4) {
        const px = ratio * scroller.scrollWidth;
        if (px > scroller.scrollLeft + scroller.clientWidth - 24) {
          scroller.scrollLeft = Math.min(scroller.scrollWidth - scroller.clientWidth, px - scroller.clientWidth * 0.25);
        } else if (px < scroller.scrollLeft + 8) {
          scroller.scrollLeft = Math.max(0, px - 24);
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      audioPlayerRef.current.stop();
      setTimelineTime(timelineTimeRef.current);
    };
  }, [workspaceTab, timelinePlaying, getTimelineBase, finishTimelineRecording, refreshOnionSkinGhosts]);

  useEffect(() => {
    if (workspaceTab !== 'timeline' || !onionSkin.enabled) {
      onionSkinGhostsRef.current = null;
      return;
    }
    refreshOnionSkinGhosts(timelineProjectRef.current, timelineTimeRef.current, getTimelineBase());
  }, [workspaceTab, onionSkin, timelineProject, getTimelineBase, refreshOnionSkinGhosts]);

  const handleTimelineSeek = useCallback((tSec: number) => {
    const clamped = Math.max(0, Math.min(timelineProjectRef.current.durationSec, tSec));
    timelineTimeRef.current = clamped;
    setTimelineTime(clamped);
    if (!timelineParamsRef.current) timelineParamsRef.current = { ...DEFAULT_RIG_PARAMS };
    const tlBase = getTimelineBase();
    evaluateTimelineParamsAtRef.current = (tSec: number) =>
      evaluateTimeline(timelineProjectRef.current, tSec, tlBase);
    evaluateTimeline(timelineProjectRef.current, clamped, tlBase, timelineParamsRef.current);
    timelineVisibilityRef.current = evaluateTimelineVisibility(timelineProjectRef.current, clamped);
    timelineZOverridesRef.current = evaluateTimelineZOverrides(timelineProjectRef.current, clamped);
    timelinePinsRef.current = evaluateTimelinePins(
      timelineProjectRef.current,
      clamped,
      modelRef.current.customPins,
      timelinePinsPoolRef.current
    );
    refreshOnionSkinGhosts(timelineProjectRef.current, clamped, tlBase);
    if (playheadBarRef.current) {
      playheadBarRef.current.style.left = `${(clamped / Math.max(0.1, timelineProjectRef.current.durationSec)) * 100}%`;
    }
    if (timecodeTextRef.current) {
      timecodeTextRef.current.textContent = `${clamped.toFixed(2)}s`;
    }
    if (timelinePlayingRef.current && !isTimelineRecordingRef.current && audioTrackRef.current) {
      audioPlayerRef.current.start(audioTrackRef.current.buffer, clamped, false);
    }
  }, [getTimelineBase, refreshOnionSkinGhosts]);

  const handleRecordTimeline = useCallback(async (mode: TimelineExportMode = 'video') => {
    if (isTimelineRecordingRef.current) {
      await finishTimelineRecording();
      return;
    }

    if (mode === 'gif' || mode === 'webp') {
      try {
        setTimelinePlaying(false);
        const proj = timelineProjectRef.current;
        const base = getTimelineBase();
        const basePins = modelRef.current.customPins;
        setPngExportProgress('0%');
        const animMaxDim =
          exportResolution === '4k' ? 960 : exportResolution === '2k' ? 720 : exportResolution === '720p' ? 480 : 540;
        const res = await stageRef.current?.exportAnimated({
          format: mode,
          transparent: true,
          fps: 15,
          maxDimension: animMaxDim,
          durationSec: proj.durationSec,
          framing: exportFraming,
          seamlessLoop: seamlessLoopExport,
          evaluateAt: (tSec) => ({
            params: evaluateTimeline(proj, tSec, base),
            visibility: evaluateTimelineVisibility(proj, tSec),
            zOverrides: evaluateTimelineZOverrides(proj, tSec),
            customPins: evaluateTimelinePins(proj, tSec, basePins),
          }),
          onProgress: (f, total) => setPngExportProgress(`${Math.round((f / total) * 100)}%`),
        });
        setPngExportProgress(null);
        if (res) {
          const url = URL.createObjectURL(res.blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${model.name}_loop.${res.ext}`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          showToast(
            `Đã xuất ${res.ext.toUpperCase()} động (${res.frameCount}f, ${res.width}×${res.height}, ${(res.blob.size / 1024).toFixed(0)} KB)`
          );
        }
      } catch (err: any) {
        setPngExportProgress(null);
        showToast(err?.message || `Không thể xuất ${mode.toUpperCase()} động.`);
      }
      return;
    }

    if (mode === 'png-seq' || mode === 'png-folder') {
      try {
        setTimelinePlaying(false);
        const proj = timelineProjectRef.current;
        const base = getTimelineBase();
        const basePins = modelRef.current.customPins;
        const useFolder = mode === 'png-folder' && supportsDirectoryExport();
        setPngExportProgress('0%');
        const res = await stageRef.current?.exportPngSequence({
          transparent: true,
          fps: 60,
          durationSec: proj.durationSec,
          framing: exportFraming,
          resolution: exportResolution,
          target: useFolder ? 'folder' : 'zip',
          seamlessLoop: seamlessLoopExport,
          evaluateAt: (tSec) => ({
            params: evaluateTimeline(proj, tSec, base),
            visibility: evaluateTimelineVisibility(proj, tSec),
            zOverrides: evaluateTimelineZOverrides(proj, tSec),
            customPins: evaluateTimelinePins(proj, tSec, basePins),
          }),
          onProgress: (f, total) => setPngExportProgress(`${Math.round((f / total) * 100)}%`),
        });
        setPngExportProgress(null);
        if (res) {
          if (res.dirName) {
            showToast(`Đã ghi ${res.frameCount} frame PNG vào ${res.dirName} (${res.width}×${res.height})`);
          } else if (res.blob) {
            const url = URL.createObjectURL(res.blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${model.name}_png_seq_${res.frameCount}f.zip`;
            a.click();
            URL.revokeObjectURL(url);
            showToast(`Đã xuất ${res.frameCount} frame PNG trong suốt (${res.width}×${res.height})`);
          }
        }
      } catch (err: any) {
        setPngExportProgress(null);
        showToast(err?.message || t('toast.recStopFailed'));
      }
      return;
    }

    try {
      if (settings.editLandmarks) {
        setSettings((s) => ({ ...s, editLandmarks: false }));
      }
      const proj = timelineProjectRef.current;
      const base = getTimelineBase();
      const basePins = modelRef.current.customPins;
      const evalAt = (tSec: number) => ({
        params: evaluateTimeline(proj, tSec, base),
        visibility: evaluateTimelineVisibility(proj, tSec),
        zOverrides: evaluateTimelineZOverrides(proj, tSec),
        customPins: evaluateTimelinePins(proj, tSec, basePins),
      });
      const customLayout =
        exportFraming === 'timeline-union'
          ? stageRef.current?.computeTimelineUnionLayout({
              durationSec: proj.durationSec,
              resolution: exportResolution,
              evaluateAt: evalAt,
            }) ?? undefined
          : undefined;
      if (seamlessLoopExport) {
        stageRef.current?.warmUpPhysicsForLoop({
          durationSec: proj.durationSec,
          evaluateAt: evalAt,
        });
      }
      handleTimelineSeek(0);
      const capturedAudio = audioTrackRef.current
        ? audioPlayerRef.current.start(audioTrackRef.current.buffer, 0, true)
        : null;
      const info = stageRef.current?.startRecording({
        transparent: mode === 'alpha',
        audioTrack: capturedAudio,
        fps: 60,
        highBitrate: true,
        framing: exportFraming,
        resolution: exportResolution,
        customLayout,
      });
      if (!info) {
        audioPlayerRef.current.stop();
        showToast(t('toast.stageNotReady'));
        return;
      }
      isTimelineRecordingRef.current = true;
      setIsTimelineRecording(true);
      isRecordingRef.current = true;
      recordStartedAtRef.current = performance.now();
      setRecordElapsedSec(0);
      setRecordMeta({ width: info.width, height: info.height, ext: info.ext });
      setIsRecording(true);
      setTimelinePlaying(true);
    } catch (err: any) {
      audioPlayerRef.current.stop();
      showToast(err?.message || t('toast.recStopFailed'));
    }
  }, [exportFraming, exportResolution, finishTimelineRecording, getTimelineBase, handleTimelineSeek, model.name, seamlessLoopExport, settings.editLandmarks, showToast, t]);

  const handleLoadAudioFile = useCallback(async (file: File) => {
    try {
      const loaded = await decodeAudioFile(file);
      loadedAudioFileRef.current = file;
      setAudioTrack(loaded);
      const nextDur = Math.max(1, Math.min(30, Math.ceil(loaded.durationSec * 2) / 2));
      updateTimelineProject((prev) => ({
        ...prev,
        durationSec: Math.max(prev.durationSec, nextDur),
      }));
      showToast(`Đã nạp âm thanh: ${loaded.name} (${loaded.durationSec.toFixed(1)}s)`);
    } catch {
      showToast('Không thể giải mã file âm thanh này.');
    }
  }, [showToast, updateTimelineProject]);

  const handleAutoPopFromAudio = useCallback(() => {
    if (!audioTrack) return;
    const hits = detectAudioPeaks(audioTrack.buffer, 0.48, 0.28, timelineProject.durationSec);
    if (hits.length === 0) {
      showToast('Không tìm thấy đỉnh âm thanh rõ rệt.');
      return;
    }
    const popClips = hits.map((sec) => createPopClip(Math.max(0, sec - 0.06)));
    updateTimelineProject((prev) => {
      const targetId = prev.tracks.find((tr) => tr.id === 'track_mouth')?.id || prev.tracks[0]?.id;
      return {
        ...prev,
        tracks: prev.tracks.map((tr) =>
          tr.id === targetId ? { ...tr, clips: [...tr.clips, ...popClips] } : tr
        ),
      };
    });
    showToast(`Đã tự rải ${popClips.length} clip Pop! theo sóng âm`);
  }, [audioTrack, showToast, timelineProject.durationSec, updateTimelineProject]);

  const handleMultiBandAudioReactive = useCallback(async () => {
    if (!audioTrack) {
      showToast('Hãy nạp file Audio trước khi chạy Audio-Reactive 3 dải tần.');
      return;
    }
    try {
      const { tracks, totalClips } = await buildMultiBandReactiveTracks(audioTrack.buffer, {
        durationSec: timelineProjectRef.current.durationSec,
        enableBass: true,
        enableMid: true,
        enableHigh: true,
        intensity: 1.0,
        bassTarget: 'both',
      });
      if (tracks.length === 0 || totalClips === 0) {
        showToast('Không phát hiện nhịp rõ rệt trên 3 dải tần âm thanh.');
        return;
      }
      const reactiveNames = new Set(['Audio: Bass Punch', 'Audio: Mid Accent', 'Audio: High Air']);
      updateTimelineProject((prev) => ({
        ...prev,
        tracks: [...prev.tracks.filter((tr) => !reactiveNames.has(tr.name)), ...tracks],
      }));
      showToast(`Audio-Reactive 3 dải tần: đã tạo ${tracks.length} track (${totalClips} clip chỉnh sửa được)`);
    } catch {
      showToast('Không thể phân tích 3 dải tần từ file âm thanh này.');
    }
  }, [audioTrack, showToast, updateTimelineProject]);

  const handlePuppetFrameSample = useCallback((sampled: RigParams) => {
    if (!isPuppetRecordingRef.current) return;
    puppetSessionRef.current.pushSample(timelineTimeRef.current, sampled);
  }, []);

  const handleTogglePuppetRecord = useCallback(() => {
    if (isPuppetRecordingRef.current) {
      isPuppetRecordingRef.current = false;
      setIsPuppetRecording(false);
      setTimelinePlaying(false);
      const res = puppetSessionRef.current.finalize({
        precision: puppetPrecision,
        durationSec: timelineProjectRef.current.durationSec,
        baseParams: getTimelineBase(),
      });
      if (res.clips.length === 0) {
        showToast('Chưa ghi nhận chuyển động chuột / XY Pad nào trong lượt thu.');
        return;
      }
      const existingPuppetCount = timelineProjectRef.current.tracks.filter((tr) =>
        tr.name.startsWith('Puppet')
      ).length;
      const newTrack = createPuppetTrack(res.clips, existingPuppetCount + 1);
      updateTimelineProject((prev) => ({
        ...prev,
        tracks: [...prev.tracks, newTrack],
      }));
      setSelectedTrackId(newTrack.id);
      showToast(
        `Puppet Overdub: nén ${res.rawSampleCount} mẫu → ${res.clips.length} clip ramp (${res.activeKeys.length} kênh)`
      );
      return;
    }

    const startT = timelineTimeRef.current >= timelineProjectRef.current.durationSec - 0.05 ? 0 : timelineTimeRef.current;
    if (startT === 0) handleTimelineSeek(0);
    puppetSessionRef.current.start(timelineParamsRef.current ?? getTimelineBase(), startT);
    isPuppetRecordingRef.current = true;
    setIsPuppetRecording(true);
    setTimelinePlaying(true);
    showToast('Đang thu Puppet Overdub — kéo chuột trên Stage hoặc XY Pad rồi bấm Dừng để nén RDP!');
  }, [getTimelineBase, handleTimelineSeek, puppetPrecision, showToast, updateTimelineProject]);

  const handleChangePostFx = useCallback((next: PostFxSettings) => {
    setSettings((s) => ({ ...s, postFx: next }));
  }, []);

  const handleLoadReferenceBg = useCallback(
    (file: File) => {
      if (referenceBgUrlRef.current) {
        URL.revokeObjectURL(referenceBgUrlRef.current);
      }
      const url = URL.createObjectURL(file);
      referenceBgUrlRef.current = url;
      const kind: 'image' | 'video' = file.type.startsWith('video/') ? 'video' : 'image';
      setReferenceBg({
        url,
        kind,
        opacity: 0.45,
        visible: true,
        name: file.name,
      });
      showToast(`Đã lót nền tham chiếu "${file.name}" (tự ẩn khi xuất Alpha/Video)`);
    },
    [showToast]
  );

  const handleChangeReferenceBg = useCallback((patch: Partial<ReferenceBgConfig>) => {
    setReferenceBg((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const handleClearReferenceBg = useCallback(() => {
    if (referenceBgUrlRef.current) {
      URL.revokeObjectURL(referenceBgUrlRef.current);
      referenceBgUrlRef.current = null;
    }
    setReferenceBg(null);
  }, []);

  // V3.0 Sprint 2: Per-Part Blend Modes, Socket Emotion Stickers, Animation Linter & Batch FFmpeg Export
  const handleChangePartBlendMode = useCallback(
    (partId: string, mode: PartBlendMode) => {
      setModel((prev) => {
        const next: AvatarModel = {
          ...prev,
          parts: prev.parts.map((p) => (p.id === partId ? { ...p, blendMode: mode } : p)),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [schedulePersistModelEdit]
  );

  const handleAddSticker = useCallback(
    (kind: EmotionStickerKind) => {
      const labelMap: Record<EmotionStickerKind, string> = {
        sweat: 'Mồ hôi',
        anger: 'Gân tức',
        sparkle: 'Lấp lánh',
        question: 'Hỏi chấm',
        heart: 'Trái tim',
        shock: 'Tia sốc',
      };
      setModel((prev) => {
        const lm = prev.landmarks;
        const count = (prev.stickers?.length ?? 0) + 1;
        const st: SocketSticker = {
          id: `sticker_${Date.now()}_${count}`,
          name: `${labelMap[kind]} #${count}`,
          kind,
          anchorPartRole: 'head_base',
          anchorX: Math.min(0.92, lm.headCenter.x + lm.faceRadius.rx * 0.85),
          anchorY: Math.max(0.08, lm.headCenter.y - lm.faceRadius.ry * 0.7),
          scale: 0.9,
          visible: true,
        };
        const next: AvatarModel = {
          ...prev,
          stickers: [...(prev.stickers ?? []), st],
        };
        schedulePersistModelEdit(next);
        return next;
      });
      showToast(`Đã gắn nhãn cảm xúc "${labelMap[kind]}" lên đầu (có thể bật/tắt bằng + Vis trên Timeline)`);
    },
    [schedulePersistModelEdit, showToast]
  );

  const handleUpdateSticker = useCallback(
    (id: string, patch: Partial<SocketSticker>) => {
      setModel((prev) => {
        const next: AvatarModel = {
          ...prev,
          stickers: (prev.stickers ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [schedulePersistModelEdit]
  );

  const handleRemoveSticker = useCallback(
    (id: string) => {
      setModel((prev) => {
        const next: AvatarModel = {
          ...prev,
          stickers: (prev.stickers ?? []).filter((s) => s.id !== id),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [schedulePersistModelEdit]
  );

  const handleRunLinter = useCallback(() => {
    const report = lintTimelineProject(
      timelineProjectRef.current,
      modelRef.current,
      getTimelineBase()
    );
    setLintReport(report);
    if (report.issues.length === 0) {
      showToast('Animation Linter: 0 lỗi, 0 cảnh báo — sẵn sàng xuất!');
    } else {
      showToast(
        `Animation Linter: ${report.errorCount} lỗi, ${report.warningCount} cảnh báo.`
      );
    }
  }, [getTimelineBase, showToast]);

  const handleCheckFfmpegStatus = useCallback(async () => {
    const st = await checkFfmpegStatus();
    setFfmpegStatus(st);
  }, []);

  const handleBakePhysics = useCallback(() => {
    const proj = timelineProjectRef.current;
    const base = getTimelineBase();
    const t0 = performance.now();
    const baked = bakePhysicsTimeline({
      durationSec: proj.durationSec,
      fps: 60,
      enabled: settings.physicsEnabled,
      warmUpLoop: seamlessLoopExport,
      evaluateParamsAt: (tSec) => evaluateTimeline(proj, tSec, base),
    });
    bakedPhysicsRef.current = baked;
    setIsPhysicsBaked(true);
    const ms = Math.max(1, Math.round(performance.now() - t0));
    showToast(`Đã Bake Vật lý (${baked.frameCount} frame trong ${ms}ms) — tua ngược Timeline mượt 100%!`);
  }, [getTimelineBase, seamlessLoopExport, settings.physicsEnabled, showToast]);

  const handleClearBakedPhysics = useCallback(() => {
    bakedPhysicsRef.current = null;
    setIsPhysicsBaked(false);
    showToast('Đã tắt Bake Vật lý (quay về mô phỏng trực tiếp 60Hz).');
  }, [showToast]);

  const handleExtractVideoToRig = useCallback(
    async (file: File) => {
      if (videoToRigProgress) return;
      setVideoToRigProgress('0%');
      try {
        // Strictly lazy-loaded on demand (0 startup bundle cost)
        const v2r = await import('./utils/videoToRig');
        const res = await v2r.extractMotionBlueprintFromVideo(file, (pct) => {
          setVideoToRigProgress(`${pct}%`);
        });
        updateTimelineProject((prev) => ({
          ...prev,
          durationSec: Math.max(prev.durationSec, Math.min(30, Math.ceil(res.blueprint.durationSec * 2) / 2)),
          tracks: [...prev.tracks, res.track],
        }));
        v2r.downloadMotionBlueprintJson(res.blueprint);
        showToast(
          `Video-to-Rig: trích ${res.sampledFrames} khung → ${res.blueprint.clips.length} clip ramp + đã lưu Motion Blueprint JSON!`
        );
      } catch (err: any) {
        showToast(err?.message || 'Không thể trích xuất chuyển động từ video mẫu.');
      } finally {
        setVideoToRigProgress(null);
      }
    },
    [showToast, updateTimelineProject, videoToRigProgress]
  );

  const handleImportMotionBlueprint = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const v2r = await import('./utils/videoToRig');
        const bp = v2r.parseMotionBlueprintJson(text);
        if (!bp) {
          showToast('Tệp Motion Blueprint JSON không hợp lệ.');
          return;
        }
        const track = v2r.createTrackFromBlueprint(bp);
        updateTimelineProject((prev) => ({
          ...prev,
          durationSec: Math.max(prev.durationSec, Math.min(30, Math.ceil(bp.durationSec * 2) / 2)),
          tracks: [...prev.tracks, track],
        }));
        showToast(`Đã nạp Motion Blueprint "${bp.name}" (${bp.clips.length} clip) lên Timeline!`);
      } catch {
        showToast('Không thể đọc tệp Motion Blueprint JSON.');
      }
    },
    [showToast, updateTimelineProject]
  );

  const handleRunBatchExport = useCallback(async () => {
    if (batchExportProgress) return;
    const proj = timelineProjectRef.current;
    const shots: BatchExportShot[] =
      batchShots.length > 0
        ? batchShots
        : [
            {
              id: 'default_shot',
              name: `${modelRef.current.name}_shot01`,
              startSec: proj.workArea?.enabled ? proj.workArea.startSec : 0,
              endSec: proj.workArea?.enabled ? proj.workArea.endSec : proj.durationSec,
              format: 'png-seq',
            },
          ];

    setTimelinePlaying(false);
    const base = getTimelineBase();
    const basePins = modelRef.current.customPins;
    const evalAt = (tSec: number) => ({
      params: evaluateTimeline(proj, tSec, base),
      visibility: evaluateTimelineVisibility(proj, tSec),
      zOverrides: evaluateTimelineZOverrides(proj, tSec),
      customPins: evaluateTimelinePins(proj, tSec, basePins),
    });

    let completed = 0;
    try {
      for (let idx = 0; idx < shots.length; idx++) {
        const shot = shots[idx];
        const safeStart = Math.max(0, Math.min(proj.durationSec - 0.05, shot.startSec));
        const safeEnd = Math.max(safeStart + 0.05, Math.min(proj.durationSec, shot.endSec));
        const safeName = (shot.name || `shot_${idx + 1}`).replace(/[\\/:*?"<>|\s]+/g, '_');
        const prefix = `[${idx + 1}/${shots.length}] ${safeName}`;
        setBatchExportProgress(`${prefix} 0%`);

        if (shot.format === 'ffmpeg-prores' || shot.format === 'ffmpeg-mp4') {
          const st = ffmpegStatus ?? (await checkFfmpegStatus());
          setFfmpegStatus(st);
          if (st.available) {
            const batch = await stageRef.current?.exportRangePngBlobs({
              transparent: shot.format === 'ffmpeg-prores',
              fps: 60,
              startSec: safeStart,
              endSec: safeEnd,
              framing: exportFraming,
              resolution: exportResolution,
              seamlessLoop: seamlessLoopExport,
              evaluateAt: evalAt,
              onProgress: (f, total) =>
                setBatchExportProgress(`${prefix} ${Math.round((f / total) * 80)}%`),
            });
            if (batch && batch.blobs.length > 0) {
              setBatchExportProgress(`${prefix} FFmpeg...`);
              const enc = await encodePngFramesViaFfmpeg({
                format: shot.format === 'ffmpeg-prores' ? 'prores4444' : 'mp4-h264',
                fps: 60,
                filename: safeName,
                pngBlobs: batch.blobs,
              });
              if (enc.ok) {
                const url = URL.createObjectURL(enc.blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${safeName}.${enc.ext}`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
                completed++;
                continue;
              }
              showToast(`FFmpeg lỗi (${enc.reason}) — tự fallback sang PNG Sequence ZIP`);
            }
          } else {
            showToast(`Chưa cài FFmpeg cục bộ — shot "${safeName}" tự fallback sang PNG Sequence ZIP`);
          }
          const fallbackZip = await stageRef.current?.exportPngSequence({
            transparent: true,
            fps: 60,
            startSec: safeStart,
            durationSec: safeEnd,
            framing: exportFraming,
            resolution: exportResolution,
            target: 'zip',
            seamlessLoop: seamlessLoopExport,
            evaluateAt: evalAt,
            onProgress: (f, total) =>
              setBatchExportProgress(`${prefix} ${Math.round((f / total) * 100)}%`),
          });
          if (fallbackZip?.blob) {
            const url = URL.createObjectURL(fallbackZip.blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${safeName}_png_seq.zip`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            completed++;
          }
          continue;
        }

        if (shot.format === 'webp' || shot.format === 'gif') {
          const animMaxDim =
            exportResolution === '4k' ? 960 : exportResolution === '2k' ? 720 : exportResolution === '720p' ? 480 : 540;
          const res = await stageRef.current?.exportAnimated({
            format: shot.format,
            transparent: true,
            fps: 15,
            maxDimension: animMaxDim,
            durationSec: safeEnd - safeStart,
            framing: exportFraming,
            seamlessLoop: seamlessLoopExport,
            evaluateAt: (localT) => evalAt(safeStart + localT),
            onProgress: (f, total) =>
              setBatchExportProgress(`${prefix} ${Math.round((f / total) * 100)}%`),
          });
          if (res) {
            const url = URL.createObjectURL(res.blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${safeName}.${res.ext}`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            completed++;
          }
          continue;
        }

        const useFolder = shot.format === 'png-folder' && supportsDirectoryExport();
        const res = await stageRef.current?.exportPngSequence({
          transparent: true,
          fps: 60,
          startSec: safeStart,
          durationSec: safeEnd,
          framing: exportFraming,
          resolution: exportResolution,
          target: useFolder ? 'folder' : 'zip',
          seamlessLoop: seamlessLoopExport,
          evaluateAt: evalAt,
          onProgress: (f, total) =>
            setBatchExportProgress(`${prefix} ${Math.round((f / total) * 100)}%`),
        });
        if (res?.blob) {
          const url = URL.createObjectURL(res.blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${safeName}_png_seq.zip`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          completed++;
        } else if (res?.dirName) {
          completed++;
        }
      }
      showToast(`Xuất hàng loạt hoàn tất: ${completed}/${shots.length} shot.`);
    } catch (err: any) {
      showToast(err?.message || 'Xuất hàng loạt bị gián đoạn.');
    } finally {
      setBatchExportProgress(null);
    }
  }, [batchExportProgress, batchShots, exportFraming, exportResolution, ffmpegStatus, getTimelineBase, seamlessLoopExport, showToast]);

  const handleExportProjectZip = useCallback(async () => {
    if (isExportingProject) return;
    setIsExportingProject(true);
    try {
      await exportKomaProjectZip({
        model: modelRef.current,
        timeline: timelineProjectRef.current,
        audioFile: loadedAudioFileRef.current,
        audioName: audioTrackRef.current?.name ?? null,
        customExpressions,
        smartLinks,
        macros,
      });
      showToast(`Đã lưu trọn gói dự án "${modelRef.current.name}.komaproj.zip"`);
    } catch (err: any) {
      showToast(err?.message || 'Không thể đóng gói dự án .komaproj.zip.');
    } finally {
      setIsExportingProject(false);
    }
  }, [customExpressions, isExportingProject, macros, showToast, smartLinks]);

  const handleSaveMacro = useCallback(() => {
    const allClips = timelineProject.tracks.flatMap((tr) => tr.clips);
    if (allClips.length === 0) return;
    const minStart = Math.min(...allClips.map((c) => c.startSec));
    const normalized = allClips.map((c) => ({
      ...c,
      startSec: Number((c.startSec - minStart).toFixed(2)),
      endSec: Number((c.endSec - minStart).toFixed(2)),
    }));
    const newMacro: SavedTimelineMacro = {
      id: uid('macro'),
      name: `Macro ${macros.length + 1}`,
      clips: normalized,
    };
    const next = [...macros, newMacro];
    setMacros(next);
    saveTimelineMacros(next);
    showToast(`Đã lưu ${newMacro.name} (${normalized.length} clips)`);
  }, [macros, showToast, timelineProject.tracks]);

  // Compute selected clip & ParamSidebar props when in Timeline tab
  const selectedClipObj: TimelineClip | null = (() => {
    if (workspaceTab !== 'timeline' || !selectedClipId) return null;
    for (const tr of timelineProject.tracks) {
      const c = tr.clips.find((item) => item.id === selectedClipId);
      if (c) return c;
    }
    return null;
  })();

  const activeClipBadge = selectedClipObj
    ? {
        label: selectedClipObj.label,
        color: selectedClipObj.color,
        rangeText: `${selectedClipObj.startSec.toFixed(2)}s – ${selectedClipObj.endSec.toFixed(2)}s`,
        boundKeys: new Set(Object.keys(selectedClipObj.params) as Array<keyof RigParams>),
      }
    : null;

  const sidebarParams: RigParams =
    workspaceTab === 'timeline' && selectedClipObj
      ? { ...params, ...selectedClipObj.params }
      : params;

  const handleToggleBindParam = useCallback(
    (key: keyof RigParams) => {
      if (!selectedClipId) return;
      updateTimelineProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((tr) => ({
          ...tr,
          clips: tr.clips.map((c) => {
            if (c.id !== selectedClipId) return c;
            const nextParams = { ...c.params };
            if (key in nextParams) {
              delete nextParams[key];
            } else {
              const meta = PARAM_META[key];
              const cur = paramsRef.current[key] ?? meta.defaultVal;
              nextParams[key] =
                Math.abs(cur - meta.defaultVal) > 0.005
                  ? cur
                  : key === 'mouthOpenY'
                    ? 1.0
                    : key === 'eyeLOpen' || key === 'eyeROpen'
                      ? 0.0
                      : meta.min < 0
                        ? Number((meta.max * 0.35).toFixed(2))
                        : Number((meta.max * 0.5).toFixed(2));
            }
            return { ...c, params: nextParams };
          }),
        })),
      }));
    },
    [selectedClipId, updateTimelineProject]
  );

  const handleInsertPresetClips = useCallback(
    (clips: TimelineClip[], preferredTrackId?: string, explicitTrackId?: string) => {
      const dur = timelineProjectRef.current.durationSec;
      const tracks = timelineProjectRef.current.tracks;
      const targetTrack =
        (explicitTrackId && tracks.find((t) => t.id === explicitTrackId && !t.locked)?.id) ||
        tracks.find((t) => t.id === selectedTrackIdRef.current && !t.locked)?.id ||
        tracks.find((t) => t.id === preferredTrackId && !t.locked)?.id ||
        tracks.find((t) => !t.locked)?.id;
      if (!targetTrack || clips.length === 0) return;

      const clamped = clips.map((clip) => {
        const s = Math.max(0, Math.min(dur - 0.12, clip.startSec));
        const e = Math.min(dur, Math.max(s + 0.12, clip.endSec));
        return { ...clip, startSec: Number(s.toFixed(2)), endSec: Number(e.toFixed(2)) };
      });

      updateTimelineProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((tr) =>
          tr.id === targetTrack ? { ...tr, clips: [...tr.clips, ...clamped] } : tr
        ),
      }));
      const first = clamped[0];
      setSelectedClipId(first.id);
      setSelectedTrackId(targetTrack);
      handleTimelineSeek(Number(((first.startSec + first.endSec) * 0.5).toFixed(2)));
    },
    [handleTimelineSeek, updateTimelineProject]
  );

  const handleInsertMacro = useCallback(
    (macro: SavedTimelineMacro, atTimeSec?: number, explicitTrackId?: string) => {
      const t0 = atTimeSec !== undefined ? atTimeSec : timelineTimeRef.current;
      const shifted = macro.clips.map((c) => ({
        ...c,
        id: uid('clip'),
        startSec: Number((c.startSec + t0).toFixed(2)),
        endSec: Number((c.endSec + t0).toFixed(2)),
        params: { ...c.params },
      }));
      handleInsertPresetClips(shifted, undefined, explicitTrackId);
    },
    [handleInsertPresetClips]
  );

  const handleDropPresetAt = useCallback(
    (presetId: string, timeSec: number, trackId?: string) => {
      let clips: TimelineClip[] = [];
      let preferred: string | undefined;
      switch (presetId) {
        case 'pop': clips = [createPopClip(timeSec)]; preferred = 'track_mouth'; break;
        case 'pop2': clips = [createPopClip(timeSec), createPopClip(timeSec + 0.48)]; preferred = 'track_mouth'; break;
        case 'hip': clips = createHipSwayClips(timeSec); preferred = 'track_body'; break;
        case 'zoom': clips = [createZoomPopClip(timeSec)]; preferred = 'track_mouth'; break;
        case 'blink': clips = [createBlinkClip(timeSec)]; preferred = 'track_eyes'; break;
        case 'wink': clips = [createWinkClip(timeSec)]; preferred = 'track_eyes'; break;
        case 'head': clips = [createHeadSwayClip(timeSec)]; preferred = 'track_body'; break;
        case 'nod': clips = [createNodClip(timeSec)]; preferred = 'track_body'; break;
        case 'happy': clips = [createHappyBounceClip(timeSec)]; preferred = 'track_body'; break;
        case 'wind': clips = [createWindGustClip(timeSec)]; preferred = 'track_body'; break;
        default: return;
      }
      handleInsertPresetClips(clips, preferred, trackId);
    },
    [handleInsertPresetClips]
  );

  const handleDropMacroAt = useCallback(
    (macroId: string, timeSec: number, trackId?: string) => {
      const found = macros.find((m) => m.id === macroId);
      if (found) handleInsertMacro(found, timeSec, trackId);
    },
    [handleInsertMacro, macros]
  );

  const handleQuickKeyParam = useCallback(
    (key: keyof RigParams) => {
      const curVal = sidebarParams[key] ?? PARAM_META[key].defaultVal;
      if (selectedClipId) {
        updateTimelineProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((tr) =>
            tr.locked
              ? tr
              : {
                  ...tr,
                  clips: tr.clips.map((c) =>
                    c.id === selectedClipId ? { ...c, params: { ...c.params, [key]: curVal } } : c
                  ),
                }
          ),
        }));
        return;
      }
      const tNow = timelineTimeRef.current;
      const dur = timelineProjectRef.current.durationSec;
      const startSec = Math.max(0, Math.min(dur - 0.15, tNow));
      const endSec = Math.min(dur, startSec + 0.6);
      const newClip: TimelineClip = {
        ...createEmptyClip(startSec, endSec - startSec),
        label: PARAM_META[key].short,
        params: { [key]: curVal },
      };
      handleInsertPresetClips([newClip]);
    },
    [handleInsertPresetClips, selectedClipId, sidebarParams, updateTimelineProject]
  );

  const animatedParamKeys = useMemo(
    () => (workspaceTab === 'timeline' ? getActiveParamKeysAtTime(timelineProject, timelineTime) : undefined),
    [workspaceTab, timelineProject, timelineTime]
  );

  const handleDeleteMacro = useCallback((id: string) => {
    const next = macros.filter((m) => m.id !== id);
    setMacros(next);
    saveTimelineMacros(next);
  }, [macros]);

  // Keyboard shortcuts for Timeline workspace (Space = Play/Pause, Arrows = Step, 0/Home, Del, Ctrl+D, Ctrl+Z/Y)
  useEffect(() => {
    if (workspaceTab !== 'timeline') return;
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

      if (e.code === 'Space') {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        setTimelinePlaying((v) => !v);
        return;
      }
      if (e.key === 'ArrowLeft' && !e.altKey) {
        e.preventDefault();
        setTimelinePlaying(false);
        handleTimelineSeek(timelineTimeRef.current - (e.shiftKey ? 0.25 : 0.05));
        return;
      }
      if (e.key === 'ArrowRight' && !e.altKey) {
        e.preventDefault();
        setTimelinePlaying(false);
        handleTimelineSeek(timelineTimeRef.current + (e.shiftKey ? 0.25 : 0.05));
        return;
      }
      if (e.key === '0' || e.key === 'Home') {
        e.preventDefault();
        setTimelinePlaying(false);
        handleTimelineSeek(0);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleTimelineRedo();
        else handleTimelineUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleTimelineRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selectedClipId) {
        e.preventDefault();
        for (const tr of timelineProjectRef.current.tracks) {
          const found = tr.clips.find((c) => c.id === selectedClipId);
          if (found) {
            const len = found.endSec - found.startSec;
            const nextStart = Math.min(timelineProjectRef.current.durationSec - len, found.endSec + 0.12);
            const copy: TimelineClip = {
              ...found,
              id: uid('clip'),
              startSec: Number(Math.max(0, nextStart).toFixed(2)),
              endSec: Number(Math.min(timelineProjectRef.current.durationSec, Math.max(0, nextStart) + len).toFixed(2)),
              params: { ...found.params },
            };
            handleInsertPresetClips([copy], tr.id);
            break;
          }
        }
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedClipId) {
        e.preventDefault();
        const delId = selectedClipId;
        updateTimelineProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((tr) => ({
            ...tr,
            clips: tr.clips.filter((c) => c.id !== delId),
          })),
        }));
        setSelectedClipId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    workspaceTab,
    selectedClipId,
    handleTimelineSeek,
    handleTimelineUndo,
    handleTimelineRedo,
    handleInsertPresetClips,
    updateTimelineProject,
  ]);

  const handleUpdatePartTint = useCallback(
    (partId: string, tint: string | undefined) => {
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          parts: m.parts.map((p) => (p.id === partId ? { ...p, tint } : p)),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [schedulePersistModelEdit]
  );

  const handleTogglePartVisible = useCallback(
    (partId: string) => {
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          parts: m.parts.map((p) => (p.id === partId ? { ...p, visible: !p.visible } : p)),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [schedulePersistModelEdit]
  );

  const handleSelectVariant = useCallback(
    (groupName: string, partId: string | null) => {
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          parts: m.parts.map((p) => {
            if (p.variantGroup !== groupName) return p;
            return { ...p, visible: partId !== null && p.id === partId };
          }),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [schedulePersistModelEdit]
  );

  const handleChangePartRole = useCallback(
    (partId: string, role: PartRole) => {
      const meta = PART_ROLE_META[role];
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          parts: m.parts.map((p) =>
            p.id === partId
              ? {
                  ...p,
                  role,
                  depth: meta?.defaultDepth ?? p.depth,
                  followHead: meta?.defaultFollowHead ?? p.followHead,
                  physicsWeight: meta?.defaultPhysics ?? p.physicsWeight,
                }
              : p
          ),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [schedulePersistModelEdit]
  );

  const handleMovePartZ = useCallback(
    (partId: string, dir: 'up' | 'down') => {
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          parts: m.parts.map((p) =>
            p.id === partId ? { ...p, zIndex: Math.max(1, p.zIndex + (dir === 'up' ? 3 : -3)) } : p
          ),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [schedulePersistModelEdit]
  );

  const handleLandmarksChange = useCallback(
    (nextLandmarks: AvatarLandmarks) => {
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          landmarks: nextLandmarks,
          parts: m.parts.map((p) => {
            if (p.role === 'twin_tail_l') return { ...p, pivot: nextLandmarks.hairRootL };
            if (p.role === 'twin_tail_r') return { ...p, pivot: nextLandmarks.hairRootR };
            if (p.role === 'head_base' || p.role === 'body') return { ...p, pivot: nextLandmarks.headPivot };
            return p;
          }),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [schedulePersistModelEdit]
  );

  const handleRegeneratePart = useCallback(
    async (part: RigPart) => {
      const partLabel = getPartDisplayName(part);
      try {
        const useRoi = isHeadRoiRole(part.role) && shouldUseHeadRoi(model.landmarks, false);
        const fullAspectRatio = computeNearestAspectRatio(model.width, model.height);
        let roiCrop = null;
        if (useRoi) {
          showToast(t('toast.regenRoi', { name: partLabel }));
          roiCrop = await buildHeadRoiCrop(model.sourceImageUrl, model.landmarks);
        } else {
          showToast(t('toast.regenNormal', { name: partLabel }));
        }

        const runAttempt = async (customInstruction?: string): Promise<string> => {
          const res = await regeneratePartApi({
            sourceImageUrl: roiCrop ? roiCrop.roiImageUrl : model.sourceImageUrl,
            role: part.role,
            landmarks: roiCrop
              ? mapFullLandmarksToRoi(model.landmarks, roiCrop.roiBox)
              : model.landmarks,
            customInstruction,
            aspectRatio: roiCrop ? '1:1' : fullAspectRatio,
          });
          if (roiCrop) {
            return compositeRoiPartToFullCanvas(
              res.part.imageUrl,
              roiCrop.roiBox,
              roiCrop.fullWidth,
              roiCrop.fullHeight
            );
          }
          return res.part.imageUrl;
        };

        let chosenUrl = await runAttempt();
        let chosenCheck = await validatePartRegistration(chosenUrl, part.role, model.landmarks);

        if (!chosenCheck.ok) {
          showToast(t('toast.regenRetry', { name: partLabel }));
          const retryUrl = await runAttempt(
            buildRegistrationRetryInstruction(part.role, chosenCheck)
          );
          const retryCheck = await validatePartRegistration(retryUrl, part.role, model.landmarks);
          if (retryCheck.ok || retryCheck.score < chosenCheck.score) {
            chosenUrl = retryUrl;
            chosenCheck = retryCheck;
          }
        }

        setModel((m) => {
          const next: AvatarModel = {
            ...m,
            parts: m.parts.map((p) =>
              p.id === part.id
                ? {
                    ...p,
                    imageUrl: chosenUrl,
                    source: 'nano-banana-3',
                    alignmentWarning: chosenCheck.ok ? undefined : chosenCheck.reason,
                  }
                : p
            ),
          };
          schedulePersistModelEdit(next);
          return next;
        });
        showToast(
          chosenCheck.ok
            ? t('toast.regenOk', { name: partLabel })
            : t('toast.regenWarn', { name: partLabel })
        );
      } catch (err: any) {
        showToast(err?.message || t('toast.regenFailed'));
      }
    },
    [
      getPartDisplayName,
      model.sourceImageUrl,
      model.landmarks,
      model.width,
      model.height,
      schedulePersistModelEdit,
      showToast,
      t,
    ]
  );

  const handleExportZip = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      await exportRigBundleZip(model);
      showToast(
        t('toast.exportSuccess', { name: getPresetDisplayName(model.id, model.name) })
      );
    } catch {
      showToast(t('toast.exportFailed'));
    } finally {
      setIsExporting(false);
    }
  }, [getPresetDisplayName, isExporting, model, showToast, t]);

  const handleExportHistoryRecord = useCallback(
    async (id: string) => {
      if (exportingRecordId) return;
      setExportingRecordId(id);
      try {
        const target = id === model.id ? model : await loadHistoryModel(id);
        if (!target) {
          showToast(t('toast.historyNotFound'));
          return;
        }
        await exportRigBundleZip(target);
        showToast(t('toast.exportHistorySuccess', { name: target.name }));
      } catch {
        showToast(t('toast.exportHistoryFailed'));
      } finally {
        setExportingRecordId(null);
      }
    },
    [exportingRecordId, model, showToast, t]
  );

  const handleExportAllHistory = useCallback(async () => {
    if (isExportingAll) return;
    setIsExportingAll(true);
    try {
      const allModels = await loadAllHistoryModels();
      if (allModels.length === 0) {
        showToast(t('toast.noHistoryToExport'));
        return;
      }
      await exportHistoryBackupZip(allModels);
      showToast(t('toast.exportAllSuccess', { count: allModels.length }));
    } catch (err: any) {
      showToast(err?.message || t('toast.exportAllFailed'));
    } finally {
      setIsExportingAll(false);
    }
  }, [isExportingAll, showToast, t]);

  const handleImportFile = useCallback(
    async (file: File) => {
      if (isImporting) return;
      setIsImporting(true);
      try {
        if (file.name.toLowerCase().endsWith('.psd')) {
          const importedPsd = await importPsdFile(file);
          await saveHistoryModel(importedPsd.model, 'imported');
          await refreshHistoryLists();
          applyModelToStage(importedPsd.model);
          setHistoryOpen(false);
          const groupNote =
            importedPsd.variantGroups.length > 0
              ? `, ${importedPsd.variantGroups.length} nhóm biến thể`
              : '';
          showToast(
            `Đã nhập PSD "${importedPsd.model.name}" (${importedPsd.layerCount} lớp${groupNote})`
          );
          return;
        }

        if (await isKomaProjectZip(file)) {
          const bundle = await importKomaProjectZip(file);
          await saveHistoryModel(bundle.model, 'imported');
          await refreshHistoryLists();
          applyModelToStage(bundle.model);
          updateTimelineProject(() => bundle.timeline, { recordHistory: false });
          if (bundle.customExpressions) {
            setCustomExpressions(bundle.customExpressions);
            saveCustomExpressions(bundle.customExpressions);
          }
          if (bundle.smartLinks) {
            setSmartLinks(bundle.smartLinks);
            saveSmartLinks(bundle.smartLinks);
          }
          if (bundle.macros) {
            setMacros(bundle.macros);
            saveTimelineMacros(bundle.macros);
          }
          if (bundle.audioFile) {
            await handleLoadAudioFile(bundle.audioFile);
          } else {
            loadedAudioFileRef.current = null;
            audioPlayerRef.current.stop();
            setAudioTrack(null);
          }
          setHistoryOpen(false);
          showToast(
            `Đã mở trọn gói dự án "${bundle.model.name}" (${bundle.model.parts.length} lớp, ${bundle.timeline.tracks.length} track)`
          );
          return;
        }

        const existingRecords = await listHistoryMeta();
        const existingIds = new Set(existingRecords.map((r) => r.id));
        const result = await importRigFromFile(file);

        if (result.kind === 'single') {
          const imported = existingIds.has(result.model.id)
            ? {
                ...result.model,
                id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              }
            : result.model;

          await saveHistoryModel(imported, 'imported');
          await refreshHistoryLists();
          applyModelToStage(imported);
          setHistoryOpen(false);
          showToast(
            t('toast.importSingleSuccess', { name: imported.name, count: imported.parts.length })
          );
          return;
        }

        const savedModels: AvatarModel[] = [];
        for (const item of result.models) {
          const toSave = existingIds.has(item.id)
            ? { ...item, id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }
            : item;
          existingIds.add(toSave.id);
          await saveHistoryModel(toSave, 'imported');
          savedModels.push(toSave);
        }
        await refreshHistoryLists();
        if (savedModels.length > 0) {
          applyModelToStage(savedModels[0]);
          setHistoryOpen(false);
          showToast(
            t('toast.importBatchSuccess', {
              count: savedModels.length,
              name: savedModels[0].name,
            })
          );
        }
      } catch (err: any) {
        showToast(err?.message || t('toast.importFailed'));
      } finally {
        setIsImporting(false);
      }
    },
    [applyModelToStage, isImporting, refreshHistoryLists, showToast, t]
  );

  const handleModelCreated = useCallback(
    async (newModel: AvatarModel) => {
      try {
        await saveHistoryModel(newModel, 'created');
        await refreshHistoryLists();
      } catch {
        // ignore storage quota failure while keeping model usable in memory
      }
    },
    [refreshHistoryLists]
  );

  const handleModelReady = useCallback(
    async (newModel: AvatarModel) => {
      applyModelToStage(newModel);
      try {
        await saveHistoryModel(newModel, 'created');
        await refreshHistoryLists();
      } catch {
        // ignore storage failure
      }
      showToast(
        t('toast.modelLoaded', { name: newModel.name, count: newModel.parts.length })
      );
    },
    [applyModelToStage, refreshHistoryLists, showToast, t]
  );

  const handleSelectHistoryRecord = useCallback(
    async (id: string) => {
      if (id === model.id) {
        setHistoryOpen(false);
        return;
      }
      setLoadingRecordId(id);
      try {
        const loaded = await loadHistoryModel(id);
        if (!loaded) {
          showToast(t('toast.historyExpired'));
          await refreshHistoryLists();
          return;
        }
        applyModelToStage(loaded);
        setHistoryOpen(false);
        showToast(t('toast.switchedModel', { name: loaded.name }));
      } catch {
        showToast(t('toast.loadHistoryFailed'));
      } finally {
        setLoadingRecordId(null);
      }
    },
    [applyModelToStage, model.id, refreshHistoryLists, showToast, t]
  );

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const target = getBuiltinPresetById(presetId) || DEFAULT_PRESET_MODEL;
      applyModelToStage(target);
      setHistoryOpen(false);
      showToast(
        t('toast.switchedPreset', { name: getPresetDisplayName(target.id, target.name) })
      );
    },
    [applyModelToStage, getPresetDisplayName, showToast, t]
  );

  const handleRenameHistoryRecord = useCallback(
    async (id: string, nextName: string) => {
      try {
        await renameHistoryModel(id, nextName);
        if (model.id === id) {
          setModel((m) => ({ ...m, name: nextName }));
        }
        await refreshHistoryLists();
        showToast(t('toast.renamed', { name: nextName }));
      } catch {
        showToast(t('toast.renameFailed'));
      }
    },
    [model.id, refreshHistoryLists, showToast, t]
  );

  const handleDeleteHistoryRecord = useCallback(
    async (id: string) => {
      try {
        await deleteHistoryModel(id);
        const remaining = await refreshHistoryLists();
        if (model.id === id) {
          if (remaining.length > 0) {
            const fallback = await loadHistoryModel(remaining[0].id);
            if (fallback) {
              applyModelToStage(fallback);
            } else {
              applyModelToStage(DEFAULT_PRESET_MODEL);
            }
          } else {
            applyModelToStage(DEFAULT_PRESET_MODEL);
          }
        }
        showToast(t('toast.deletedHistory'));
      } catch {
        showToast(t('toast.deleteHistoryFailed'));
      }
    },
    [applyModelToStage, model.id, refreshHistoryLists, showToast, t]
  );

  const handleClearAllHistory = useCallback(async () => {
    try {
      await clearAllHistory();
      await refreshHistoryLists();
      if (!isBuiltinPresetId(model.id)) {
        applyModelToStage(DEFAULT_PRESET_MODEL);
      }
      showToast(t('toast.clearedHistory'));
    } catch {
      showToast(t('toast.clearHistoryFailed'));
    }
  }, [applyModelToStage, model.id, refreshHistoryLists, showToast, t]);

  const handleDraftSaved = useCallback(
    async (draft: { imageUrl: string; name: string; width: number; height: number }) => {
      await saveUploadDraft(draft);
      await refreshHistoryLists();
    },
    [refreshHistoryLists]
  );

  const handleUseUploadDraft = useCallback((draft: UploadDraftRecord) => {
    setHistoryOpen(false);
    setSelectedDraftForCreator(draft);
    setCreatorOpen(true);
  }, []);

  const handleDeleteUploadDraft = useCallback(
    async (id: string) => {
      await deleteUploadDraft(id);
      await refreshHistoryLists();
    },
    [refreshHistoryLists]
  );

  // Instant drag-and-drop or Ctrl+V paste on the main workspace to replace illustration or import .zip
  const handleQuickWorkspaceFile = useCallback(
    async (file: File, fallbackName?: string) => {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.psd') || lower.endsWith('.zip') || lower.endsWith('.json')) {
        await handleImportFile(file);
        return;
      }
      if (!file.type.startsWith('image/')) {
        showToast(t('toast.invalidDropFile'));
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        showToast(t('toast.imageTooLarge'));
        return;
      }

      const resolvedName =
        (file.name ? file.name.replace(/\.[^.]+$/, '') : '') ||
        fallbackName ||
        t('toast.clipboardArt');

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error(t('toast.readImageFailed')));
        reader.readAsDataURL(file);
      }).catch(() => '');
      if (!dataUrl) {
        showToast(t('toast.readImageFailed'));
        return;
      }

      const dims = await new Promise<{ w: number; h: number }>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth || 864, h: img.naturalHeight || 1152 });
        img.onerror = () => resolve({ w: 864, h: 1152 });
        img.src = dataUrl;
      });

      const saved = await saveUploadDraft({
        imageUrl: dataUrl,
        name: resolvedName,
        width: dims.w,
        height: dims.h,
      });
      await refreshHistoryLists();

      setSelectedDraftForCreator(
        saved || {
          id: `temp-${Date.now()}`,
          name: resolvedName,
          imageUrl: dataUrl,
          thumbnailUrl: dataUrl,
          width: dims.w,
          height: dims.h,
          createdAt: Date.now(),
          sizeBytes: file.size,
        }
      );
      setHistoryOpen(false);
      setCreatorOpen(true);
    },
    [handleImportFile, refreshHistoryLists, showToast, t]
  );

  // Global Ctrl+V / Cmd+V paste anywhere on the main stage to immediately replace illustration
  useEffect(() => {
    if (creatorOpen || settingsOpen || historyOpen) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleQuickWorkspaceFile(file, t('toast.clipboardArt'));
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [creatorOpen, settingsOpen, historyOpen, handleQuickWorkspaceFile]);

  const handleWorkspaceDragEnter = (e: React.DragEvent) => {
    if (creatorOpen || historyOpen) return;
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsStageDragOver(true);
  };

  const handleWorkspaceDragOver = (e: React.DragEvent) => {
    if (creatorOpen || historyOpen) return;
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
  };

  const handleWorkspaceDragLeave = (e: React.DragEvent) => {
    if (creatorOpen || historyOpen) return;
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsStageDragOver(false);
    }
  };

  const handleWorkspaceDrop = async (e: React.DragEvent) => {
    if (creatorOpen || historyOpen) return;
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsStageDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      await handleQuickWorkspaceFile(f);
    }
  };

  const stageToggleButtons = [
    { key: 'autoIdle' as const, label: t('toggle.autoIdle'), icon: Sparkles },
    { key: 'dragFollow' as const, label: t('toggle.dragFollow'), icon: MousePointer2 },
    { key: 'autoBlink' as const, label: t('toggle.autoBlink'), icon: Eye },
    { key: 'autoBreath' as const, label: t('toggle.autoBreath'), icon: Activity },
    { key: 'physicsEnabled' as const, label: t('toggle.physicsEnabled'), icon: Wind },
    { key: 'showMesh' as const, label: t('toggle.showMesh'), icon: Grid3X3 },
    { key: 'editLandmarks' as const, label: t('toggle.editLandmarks'), icon: Crosshair },
  ];

  const currentLocaleOption = LOCALE_OPTIONS.find((o) => o.id === locale) || LOCALE_OPTIONS[0];
  const providerShortLabel = activeProvider === 'google' ? t('api.googleShort') : t('api.relayShort');

  return (
    <div
      className="relative w-screen h-dvh flex flex-col overflow-hidden bg-[#F4F1EA] text-[#1A1917]"
      onDragEnter={handleWorkspaceDragEnter}
      onDragOver={handleWorkspaceDragOver}
      onDragLeave={handleWorkspaceDragLeave}
      onDrop={handleWorkspaceDrop}
    >
      {/* GLOBAL WORKSPACE DRAG-AND-DROP OVERLAY */}
      {isStageDragOver && !creatorOpen && !historyOpen && (
        <div className="pointer-events-none fixed inset-4 z-50 rounded-2xl border-2 border-dashed border-[#254EDB] bg-[#EEF2FD]/90 backdrop-blur-sm flex flex-col items-center justify-center gap-2.5 text-center shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-[#254EDB] text-white flex items-center justify-center shadow-md">
            <ImagePlus className="w-7 h-7" />
          </div>
          <p className="text-base font-bold text-[#1A1917]">
            {t('drag.title')}
          </p>
          <p className="text-xs text-[#4C4843]">
            {t('drag.subtitle')}
          </p>
        </div>
      )}
      {/* TOP FULL-WIDTH ATELIER COMMAND BAR */}
      <header className="h-[48px] sm:h-[54px] shrink-0 bg-white border-b border-[#E4DFD5] px-2.5 sm:px-3.5 flex items-center justify-between gap-1.5 sm:gap-2 z-30">
        {/* Left: Brand Identity & GitHub Open-Source Link */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#254EDB] text-white flex items-center justify-center shadow-xs">
              <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-[13.5px] sm:text-[14px] font-bold tracking-tight text-[#1A1917] leading-none">
                  KomaRig
                </h1>
                <span className="hidden sm:inline-block rounded bg-[#254EDB]/10 border border-[#254EDB]/20 px-1.5 py-0.5 font-mono-num text-[9.5px] font-semibold text-[#254EDB]">
                  ATELIER
                </span>
              </div>
              <p className="text-[10px] text-[#7A746C] leading-none mt-1 truncate max-w-[205px] hidden xl:block">
                {t('app.tagline')}
              </p>
            </div>
          </div>

          <div className="h-5 w-[1px] bg-[#E5E0D6] shrink-0 hidden sm:block" />

          <a
            href="https://github.com/haskaomni/koma-rig"
            target="_blank"
            rel="noopener noreferrer"
            title={t('app.githubTitle')}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#E2DDD3] bg-[#FAF8F4] hover:border-[#1A1917]/35 hover:bg-white hover:text-[#1A1917] px-2 py-1.5 text-[11.5px] font-medium text-[#4C4843] transition shrink-0"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="w-3.5 h-3.5 fill-current shrink-0"
            >
              <path d="M12 0.5C5.37 0.5 0 5.87 0 12.5c0 5.3 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.295 24 17.8 24 12.5 24 5.87 18.627 0.5 12 0.5z" />
            </svg>
            <span className="hidden 2xl:inline">GitHub</span>
          </a>
        </div>

        {/* Center: Segmented Stage Controls & Backdrop Swatches */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-[#E2DDD3] bg-[#F6F4EE] p-0.5">
            {stageToggleButtons.map((btn) => {
              const Icon = btn.icon;
              const active = settings[btn.key];
              const isWarmToggle = btn.key === 'editLandmarks' || btn.key === 'showMesh';
              return (
                <button
                  key={btn.key}
                  onClick={() => toggleSetting(btn.key)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition cursor-pointer ${
                    active
                      ? isWarmToggle
                        ? 'bg-[#E85D2A] text-white shadow-xs'
                        : 'bg-[#1A1917] text-white shadow-xs'
                      : 'text-[#5D5851] hover:text-[#1A1917] hover:bg-white/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {btn.label}
                </button>
              );
            })}
          </div>

          {/* Physical Backdrop Swatches */}
          <div
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DDD3] bg-[#F6F4EE] px-2 py-1 shrink-0"
            title={t('stage.backdropTitle')}
          >
            <span className="text-[10.5px] text-[#7A746C] mr-0.5 whitespace-nowrap">
              {t('stage.backdropLabel')}
            </span>
            {STAGE_SWATCHES.map((sw) => {
              const selected = settings.background === sw.id;
              return (
                <button
                  key={sw.id}
                  title={getStageBgLabel(sw.id)}
                  onClick={() => setSettings((s) => ({ ...s, background: sw.id }))}
                  className={`w-4 h-4 rounded-full transition cursor-pointer ${
                    selected ? 'ring-2 ring-offset-1 ring-[#254EDB] scale-110' : 'hover:scale-105'
                  }`}
                  style={{
                    backgroundColor: sw.color,
                    border: `1px solid ${sw.ring}`,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Right: Workspace Tab Switcher, Telemetry, Language Switcher, History, Import/Export, Settings & Create CTA */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Studio | Timeline Mode Switcher */}
          <div className="inline-flex items-center rounded-lg border border-[#DFD9CE] bg-[#F5F2EB] p-0.5">
            <button
              type="button"
              onClick={() => {
                setTimelinePlaying(false);
                setWorkspaceTab('studio');
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                workspaceTab === 'studio'
                  ? 'bg-white text-[#1A1917] shadow-xs'
                  : 'text-[#6D675F] hover:text-[#1A1917]'
              }`}
            >
              <Sliders className="w-3 h-3" />
              <span>Studio</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMotion(null);
                setWorkspaceTab('timeline');
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                workspaceTab === 'timeline'
                  ? 'bg-[#254EDB] text-white shadow-xs'
                  : 'text-[#6D675F] hover:text-[#1A1917]'
              }`}
            >
              <Film className="w-3 h-3" />
              <span>Timeline</span>
            </button>
          </div>

          <div className="hidden 2xl:flex items-center gap-1.5 rounded-md border border-[#E5E0D6] bg-[#FAF8F4] px-2 py-1 font-mono-num text-[11px] text-[#4C4843]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#1F8A5B]" />
            {fps} FPS
          </div>

          {/* Language Switcher (zh / en / ja) */}
          <div className="relative" ref={langMenuRef}>
            <button
              type="button"
              onClick={() => {
                setFileMenuOpen(false);
                setLangMenuOpen((v) => !v);
              }}
              title={t('app.language')}
              aria-label={t('app.language')}
              data-testid="lang-switcher-btn"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition cursor-pointer ${
                langMenuOpen
                  ? 'border-[#254EDB] bg-[#254EDB]/10 text-[#254EDB]'
                  : 'border-[#E2DDD3] bg-[#FAF8F4] hover:border-[#254EDB]/40 hover:text-[#254EDB] text-[#3B3834]'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>{currentLocaleOption.shortLabel}</span>
            </button>
            {langMenuOpen && (
              <div
                data-testid="lang-switcher-menu"
                className="absolute right-0 mt-1.5 w-32 rounded-xl border border-[#DFD9CE] bg-white p-1 shadow-xl z-50"
              >
                {LOCALE_OPTIONS.map((opt) => {
                  const active = opt.id === locale;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`lang-option-${opt.id}`}
                      onClick={() => {
                        setLocale(opt.id);
                        setLangMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[#EEF2FD] text-[#254EDB] font-semibold'
                          : 'text-[#3B3834] hover:bg-[#F5F2EB]'
                      }`}
                    >
                      <span>{opt.nativeLabel}</span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <input
            ref={importInputRef}
            type="file"
            accept=".psd,.zip,.json,application/zip,application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) await handleImportFile(f);
            }}
          />

          <input
            ref={psdInputRef}
            type="file"
            accept=".psd"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) await handleImportFile(f);
            }}
          />

          <input
            ref={folderInputRef}
            type="file"
            multiple
            webkitdirectory=""
            className="hidden"
            onChange={async (e) => {
              const list = e.target.files;
              if (list && list.length > 0) {
                await handleImportFolderFiles(list);
              }
              e.target.value = '';
            }}
          />

          <button
            onClick={() => {
              setMobileSheet('none');
              setHistoryOpen(true);
            }}
            title={t('header.historyTitle')}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11.5px] font-medium whitespace-nowrap transition cursor-pointer ${
              historyOpen
                ? 'border-[#254EDB] bg-[#254EDB]/10 text-[#254EDB]'
                : 'border-[#E2DDD3] bg-white hover:border-[#254EDB]/40 hover:text-[#254EDB] text-[#2A2825]'
            }`}
          >
            <History className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{t('header.history')}</span>
            {historyRecords.length > 0 && (
              <span className="rounded bg-[#254EDB]/12 px-1 py-0.2 font-mono-num text-[10px] font-semibold text-[#254EDB]">
                {historyRecords.length}
              </span>
            )}
          </button>

          {/* Unified File Menu: Import / Live PSD-Folder / Export ZIP / .komaproj */}
          <div className="relative hidden sm:block" ref={fileMenuRef}>
            <button
              type="button"
              onClick={() => {
                setLangMenuOpen(false);
                setFileMenuOpen((v) => !v);
              }}
              title="Nhập / Xuất nhân vật & Lưu gói dự án .komaproj.zip"
              data-testid="header-file-menu-btn"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11.5px] font-medium whitespace-nowrap transition cursor-pointer ${
                fileMenuOpen
                  ? 'border-[#254EDB] bg-[#254EDB]/10 text-[#254EDB]'
                  : 'border-[#E2DDD3] bg-white hover:border-[#254EDB]/40 hover:text-[#254EDB] text-[#2A2825]'
              }`}
            >
              {isImporting || isExporting || isExportingProject ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#254EDB]" />
              ) : (
                <Folder className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Tệp</span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            </button>

            {fileMenuOpen && (
              <div
                data-testid="header-file-menu"
                className="absolute right-0 mt-1.5 w-64 rounded-xl border border-[#DFD9CE] bg-white p-1.5 shadow-xl z-50 text-left"
              >
                <div className="px-2 pt-1 pb-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[#8C867C]">
                  Nhập dữ liệu
                </div>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => {
                    setFileMenuOpen(false);
                    importInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#2A2825] hover:bg-[#F5F2EB] transition cursor-pointer disabled:opacity-50"
                >
                  {isImporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#254EDB]" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 shrink-0 text-[#5C5750]" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate">{t('header.import')} (.zip / .komaproj / .psd)</div>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => {
                    setFileMenuOpen(false);
                    void handleImportPsdLive();
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#2A2825] hover:bg-[#F5F2EB] transition cursor-pointer disabled:opacity-50"
                >
                  <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[#254EDB]" />
                  <div className="min-w-0">
                    <div className="truncate">Nhập PSD (Live Reload)</div>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => {
                    setFileMenuOpen(false);
                    void handleImportFolderLive();
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#2A2825] hover:bg-[#F5F2EB] transition cursor-pointer disabled:opacity-50"
                >
                  <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#254EDB]" />
                  <div className="min-w-0">
                    <div className="truncate">Nhập Folder PNG (Live)</div>
                  </div>
                </button>

                <div className="my-1 border-t border-[#ECE7DE]" />

                <div className="px-2 pt-0.5 pb-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[#8C867C]">
                  Xuất & Lưu dự án
                </div>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => {
                    setFileMenuOpen(false);
                    void handleExportZip();
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#2A2825] hover:bg-[#F5F2EB] transition cursor-pointer disabled:opacity-50"
                >
                  {isExporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#254EDB]" />
                  ) : (
                    <Download className="w-3.5 h-3.5 shrink-0 text-[#5C5750]" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate">{t('header.export')} gói nhân vật (.zip)</div>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={isExportingProject}
                  onClick={() => {
                    setFileMenuOpen(false);
                    void handleExportProjectZip();
                  }}
                  className="w-full flex items-start gap-2 rounded-lg px-2 py-1.5 text-left bg-[#EEF2FD]/70 hover:bg-[#E0E7FF] transition cursor-pointer disabled:opacity-50 mt-0.5"
                >
                  {isExportingProject ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#254EDB] mt-0.5" />
                  ) : (
                    <Package className="w-3.5 h-3.5 shrink-0 text-[#254EDB] mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-semibold text-[#254EDB] truncate">
                      Lưu trọn gói (.komaproj.zip)
                    </div>
                    <div className="text-[9.5px] text-[#5D6B99] leading-tight">
                      Model · Timeline · Audio · Pins · Biểu cảm
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            onClick={() => {
              setMobileSheet('none');
              setSettingsOpen(true);
            }}
            title={hasApiKey ? t('header.apiConnected', { provider: providerShortLabel }) : t('header.apiSettings')}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11.5px] font-medium whitespace-nowrap transition cursor-pointer ${
              hasApiKey
                ? 'border-[#1F8A5B]/30 bg-[#1F8A5B]/8 text-[#166A45] hover:bg-[#1F8A5B]/15'
                : 'border-[#E2DDD3] bg-white text-[#4C4843] hover:border-[#254EDB]/40 hover:text-[#254EDB]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">
              {hasApiKey ? t('header.apiConnected', { provider: providerShortLabel }) : t('header.apiSettings')}
            </span>
          </button>

          <button
            onClick={() => {
              setMobileSheet('none');
              setSelectedDraftForCreator(null);
              setCreatorOpen(true);
            }}
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg bg-[#254EDB] hover:bg-[#1D40BC] px-2 sm:px-2.5 py-1.5 text-[11.5px] font-semibold text-white whitespace-nowrap shadow-xs transition cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            <span>{t('header.replaceArt')}</span>
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE: Supports Classic 3-Column (Studio / Timeline Classic) & Resizable Portrait Split (Timeline) */}
      <div ref={workspaceContainerRef} className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT RAIL (Classic Studio OR Classic Timeline) */}
        {(workspaceTab === 'studio' || timelineLayout === 'classic') &&
          (workspaceTab === 'timeline' ? (
            <TimelineSidebar
              className="hidden lg:flex w-[252px] shrink-0 h-full bg-[#FAF8F4] border-r border-[#E4DFD5] flex-col z-20"
              currentTime={timelineTime}
              fps={fps}
              settings={settings}
              snapSec={snapSec}
              autoCreateClip={autoCreateClip}
              customPins={model.customPins || []}
              showRigPins={showRigPins}
              placingRigPin={placingRigPin}
              selectedPinId={selectedPinId}
              showSafeFrame={showSafeFrame}
              onToggleSafeFrame={() => setShowSafeFrame((v) => !v)}
              macros={macros}
              onChangeSnap={setSnapSec}
              onToggleAutoCreateClip={() => setAutoCreateClip((v) => !v)}
              onToggleSetting={toggleSetting}
              onChangeBackground={(bg) => setSettings((s) => ({ ...s, background: bg }))}
              onResetCamera={() => setResetCameraTrigger((n) => n + 1)}
              onInsertPreset={handleInsertPresetClips}
              onToggleShowRigPins={() => setShowRigPins((v) => !v)}
              onTogglePlacingRigPin={() => setPlacingRigPin((v) => !v)}
              onSelectRigPin={setSelectedPinId}
              onUpdateRigPin={handleUpdateRigPin}
              onDeleteRigPin={handleDeleteRigPin}
              parts={model.parts}
              onMirrorDuplicatePin={handleMirrorDuplicatePin}
              onKeyPinToTimeline={handleKeyPinToTimeline}
              onSaveMacro={handleSaveMacro}
              onInsertMacro={handleInsertMacro}
              onDeleteMacro={handleDeleteMacro}
              renderPartsRail={() => (
                <PartsLayerRail
                  className="flex flex-1 min-h-0 w-full bg-[#FAF8F4] flex-col"
                  model={model}
                  historyRecords={historyRecords}
                  loadingRecordId={loadingRecordId}
                  highlightedPartId={highlightedPartId}
                  hasApiKey={hasApiKey}
                  onTogglePartVisible={handleTogglePartVisible}
onUpdatePartTint={handleUpdatePartTint}
                  onChangePartBlendMode={handleChangePartBlendMode}
                  onMovePartZ={handleMovePartZ}
                  onHighlightPart={setHighlightedPartId}
                  onRegeneratePart={handleRegeneratePart}
                  onOpenCreator={() => {
                    setSelectedDraftForCreator(null);
                    setCreatorOpen(true);
                  }}
                  onSelectHistoryRecord={handleSelectHistoryRecord}
                  onSelectPreset={handleSelectPreset}
                  onOpenHistory={() => setHistoryOpen(true)}
                  onQuickImport={() => importInputRef.current?.click()}
                  onImportPsdLive={handleImportPsdLive}
                  onImportFolderLive={handleImportFolderLive}
                  liveLinkStatus={liveLinkStatus}
                  onLiveReloadNow={handleLiveReloadNow}
                  onToggleLiveWatch={handleToggleLiveWatch}
                  onDisconnectLiveLink={() => disconnectLiveLink(false)}
                  onSelectVariant={handleSelectVariant}
                  onChangePartRole={handleChangePartRole}
                  onReplacePartImage={handleReplacePartImage}
                />
              )}
            />
          ) : (
            <PartsLayerRail
              className="hidden lg:flex w-[268px] shrink-0 h-full bg-[#FAF8F4] border-r border-[#E4DFD5] flex-col z-20"
              model={model}
              historyRecords={historyRecords}
              loadingRecordId={loadingRecordId}
              highlightedPartId={highlightedPartId}
              hasApiKey={hasApiKey}
              onTogglePartVisible={handleTogglePartVisible}
onUpdatePartTint={handleUpdatePartTint}
                  onChangePartBlendMode={handleChangePartBlendMode}
              onMovePartZ={handleMovePartZ}
              onHighlightPart={setHighlightedPartId}
              onRegeneratePart={handleRegeneratePart}
              onOpenCreator={() => {
                setSelectedDraftForCreator(null);
                setCreatorOpen(true);
              }}
              onSelectHistoryRecord={handleSelectHistoryRecord}
              onSelectPreset={handleSelectPreset}
              onOpenHistory={() => setHistoryOpen(true)}
              onQuickImport={() => importInputRef.current?.click()}
              onImportPsdLive={handleImportPsdLive}
              onImportFolderLive={handleImportFolderLive}
              liveLinkStatus={liveLinkStatus}
              onLiveReloadNow={handleLiveReloadNow}
              onToggleLiveWatch={handleToggleLiveWatch}
              onDisconnectLiveLink={() => disconnectLiveLink(false)}
              onSelectVariant={handleSelectVariant}
              onChangePartRole={handleChangePartRole}
              onReplacePartImage={handleReplacePartImage}
            />
          ))}

        {/* PORTRAIT SPLIT CONTROLS + TIMELINE DECK (Timeline tab in Portrait Right or Portrait Left, lg+ only) */}
        {workspaceTab === 'timeline' && timelineLayout !== 'classic' && isDesktopLg && (
          <>
            <div
              style={{ width: `${timelineSplitPct}%` }}
              className={`hidden lg:flex shrink-0 h-full min-w-[380px] flex-col bg-[#FAF8F4] overflow-hidden z-20 ${
                timelineLayout === 'portrait-left' ? 'order-3 border-l border-[#E4DFD5]' : 'order-1 border-r border-[#E4DFD5]'
              }`}
            >
              {/* Top Half: Presets/Pins/Parts + Rig Params Side-by-Side */}
              <div className="flex-1 min-h-0 flex overflow-hidden">
                <TimelineSidebar
                  className="flex w-[228px] shrink-0 h-full bg-[#FAF8F4] border-r border-[#E4DFD5] flex-col"
                  currentTime={timelineTime}
                  fps={fps}
                  settings={settings}
                  snapSec={snapSec}
                  autoCreateClip={autoCreateClip}
                  customPins={model.customPins || []}
                  showRigPins={showRigPins}
                  placingRigPin={placingRigPin}
                  selectedPinId={selectedPinId}
                  showSafeFrame={showSafeFrame}
                  onToggleSafeFrame={() => setShowSafeFrame((v) => !v)}
                  macros={macros}
                  onChangeSnap={setSnapSec}
                  onToggleAutoCreateClip={() => setAutoCreateClip((v) => !v)}
                  onToggleSetting={toggleSetting}
                  onChangeBackground={(bg) => setSettings((s) => ({ ...s, background: bg }))}
                  onResetCamera={() => setResetCameraTrigger((n) => n + 1)}
                  onInsertPreset={handleInsertPresetClips}
                  onToggleShowRigPins={() => setShowRigPins((v) => !v)}
                  onTogglePlacingRigPin={() => setPlacingRigPin((v) => !v)}
                  onSelectRigPin={setSelectedPinId}
                  onUpdateRigPin={handleUpdateRigPin}
                  onDeleteRigPin={handleDeleteRigPin}
                  parts={model.parts}
                  onMirrorDuplicatePin={handleMirrorDuplicatePin}
                  onKeyPinToTimeline={handleKeyPinToTimeline}
                  onSaveMacro={handleSaveMacro}
                  onInsertMacro={handleInsertMacro}
                  onDeleteMacro={handleDeleteMacro}
                  renderPartsRail={() => (
                    <PartsLayerRail
                      className="flex flex-1 min-h-0 w-full bg-[#FAF8F4] flex-col"
                      model={model}
                      historyRecords={historyRecords}
                      loadingRecordId={loadingRecordId}
                      highlightedPartId={highlightedPartId}
                      hasApiKey={hasApiKey}
                      onTogglePartVisible={handleTogglePartVisible}
onUpdatePartTint={handleUpdatePartTint}
                  onChangePartBlendMode={handleChangePartBlendMode}
                      onMovePartZ={handleMovePartZ}
                      onHighlightPart={setHighlightedPartId}
                      onRegeneratePart={handleRegeneratePart}
                      onOpenCreator={() => {
                        setSelectedDraftForCreator(null);
                        setCreatorOpen(true);
                      }}
                      onSelectHistoryRecord={handleSelectHistoryRecord}
                      onSelectPreset={handleSelectPreset}
                      onOpenHistory={() => setHistoryOpen(true)}
                      onQuickImport={() => importInputRef.current?.click()}
                      onImportPsdLive={handleImportPsdLive}
                      onImportFolderLive={handleImportFolderLive}
                      liveLinkStatus={liveLinkStatus}
                      onLiveReloadNow={handleLiveReloadNow}
                      onToggleLiveWatch={handleToggleLiveWatch}
                      onDisconnectLiveLink={() => disconnectLiveLink(false)}
                      onSelectVariant={handleSelectVariant}
                      onChangePartRole={handleChangePartRole}
                      onReplacePartImage={handleReplacePartImage}
                    />
                  )}
                />
                <ParamSidebar
                  className="flex flex-1 min-w-0 h-full bg-[#FAF8F4] flex-col"
                  params={sidebarParams}
                  liveParams={liveParams}
                  onParamChange={handleParamChange}
                  onResetParams={handleResetParams}
                  activeClipBadge={activeClipBadge}
                  preferManualReadout
                  enableDragToTimeline
                  showCameraSection
                  onToggleBindParam={handleToggleBindParam}
                  animatedParamKeys={animatedParamKeys}
                  onQuickKeyParam={workspaceTab === 'timeline' ? handleQuickKeyParam : undefined}
                  customExpressions={customExpressions}
                  onApplyCustomExpression={handleApplyCustomExpression}
                  onSaveCustomExpression={handleSaveCustomExpression}
                  onClearCustomExpression={handleClearCustomExpression}
                  onMirrorPose={handleMirrorPose}
                  onCopyPose={handleCopyPose}
                  onPastePose={handlePastePose}
                  smartLinks={smartLinks}
                  onChangeSmartLinks={handleChangeSmartLinks}
                  postFx={settings.postFx}
                  onChangePostFx={handleChangePostFx}
                  onionSkin={onionSkin}
                  onChangeOnionSkin={setOnionSkin}
                  referenceBg={referenceBg}
                  onLoadReferenceBg={handleLoadReferenceBg}
                  onChangeReferenceBg={handleChangeReferenceBg}
                  onClearReferenceBg={handleClearReferenceBg}
                  stickers={model.stickers}
                  onAddSticker={handleAddSticker}
                  onUpdateSticker={handleUpdateSticker}
                  onRemoveSticker={handleRemoveSticker}
                />
              </div>

              {/* Draggable Horizontal Splitter for Timeline Height */}
              <div
                onPointerDown={(e) => {
                  setIsTimelineExpanded(false);
                  splitterDragRef.current = { kind: 'h', startPos: e.clientY, origVal: timelineHeightPx };
                }}
                className="h-1.5 shrink-0 bg-[#EAE5DC] hover:bg-[#254EDB]/45 cursor-row-resize transition-colors"
              />

              {/* Bottom Half: Full-Width Timeline Panel */}
              <div
                style={{ height: isTimelineExpanded ? '66%' : `${timelineHeightPx}px` }}
                className="shrink-0 min-h-[175px] flex flex-col overflow-hidden"
              >
                <TimelinePanel
                  project={timelineProject}
                  currentTime={timelineTime}
                  isPlaying={timelinePlaying}
                  isLooping={timelineLoop}
                  isTimelineRecording={isTimelineRecording}
                  pngExportProgress={pngExportProgress}
                  exportFraming={exportFraming}
                  exportResolution={exportResolution}
                  selectedClipId={selectedClipId}
                  selectedTrackId={selectedTrackId}
                  onSelectTrack={setSelectedTrackId}
                  onDropPresetAt={handleDropPresetAt}
                  onDropMacroAt={handleDropMacroAt}
                  currentParams={sidebarParams}
                  snapSec={snapSec}
                  canUndo={undoRedoState.canUndo}
                  canRedo={undoRedoState.canRedo}
                  audioTrack={audioTrack}
                  layoutMode={timelineLayout}
                  isExpanded={isTimelineExpanded}
                  playheadBarRef={playheadBarRef}
                  timecodeTextRef={timecodeTextRef}
                  timelineScrollRef={timelineScrollRef}
                  timelineTimeRef={timelineTimeRef}
                  onPushUndoSnapshot={pushTimelineUndoSnapshot}
                  onChangeProject={updateTimelineProject}
                  onSeek={handleTimelineSeek}
                  onTogglePlay={() => setTimelinePlaying((v) => !v)}
                  onToggleLoop={() => setTimelineLoop((v) => !v)}
                  onRecordTimeline={handleRecordTimeline}
                  onChangeExportFraming={handleChangeExportFraming}
                  onChangeExportResolution={handleChangeExportResolution}
                  onSelectClip={setSelectedClipId}
                  onUndo={handleTimelineUndo}
                  onRedo={handleTimelineRedo}
                  onLoadAudioFile={handleLoadAudioFile}
                  onClearAudio={() => {
                    loadedAudioFileRef.current = null;
                    audioPlayerRef.current.stop();
                    setAudioTrack(null);
                  }}
                  onAutoPopFromAudio={handleAutoPopFromAudio}
                  onChangeLayoutMode={handleChangeTimelineLayout}
                  onToggleExpand={() => setIsTimelineExpanded((v) => !v)}
                  parts={model.parts}
                  customPins={model.customPins || []}
                  seamlessLoopExport={seamlessLoopExport}
                  onToggleSeamlessLoopExport={() => setSeamlessLoopExport((v) => !v)}
                  onCopyTimeline={handleCopyTimeline}
                  onPasteTimeline={handlePasteTimeline}
                  isPuppetRecording={isPuppetRecording}
                  puppetPrecision={puppetPrecision}
                  onChangePuppetPrecision={setPuppetPrecision}
                  onTogglePuppetRecord={handleTogglePuppetRecord}
                  onMultiBandAudioReactive={handleMultiBandAudioReactive}
                  stickers={model.stickers}
                  lintReport={lintReport}
                  onRunLinter={handleRunLinter}
                  onClearLintReport={() => setLintReport(null)}
                  batchShots={batchShots}
                  onChangeBatchShots={setBatchShots}
                  onRunBatchExport={handleRunBatchExport}
                  batchExportProgress={batchExportProgress}
                  ffmpegStatus={ffmpegStatus}
                  onCheckFfmpegStatus={handleCheckFfmpegStatus}
                  isPhysicsBaked={isPhysicsBaked}
                  onBakePhysics={handleBakePhysics}
                  onClearBakedPhysics={handleClearBakedPhysics}
                  videoToRigProgress={videoToRigProgress}
                  onExtractVideoToRig={handleExtractVideoToRig}
                  onImportMotionBlueprint={handleImportMotionBlueprint}
                />
              </div>
            </div>

            {/* Draggable Vertical Splitter between Controls+Timeline & Portrait Preview */}
            <div
              onPointerDown={(e) => {
                splitterDragRef.current = { kind: 'v', startPos: e.clientX, origVal: timelineSplitPct };
              }}
              className="hidden lg:block w-1.5 shrink-0 h-full bg-[#EAE5DC] hover:bg-[#254EDB]/45 cursor-col-resize transition-colors order-2 z-30"
            />
          </>
        )}

        {/* PERSISTENT LIVE2D STAGE (Never unmounts across Studio / Portrait Right / Portrait Left / Classic!) */}
        <main
          className={`relative flex-1 h-full min-w-0 overflow-hidden flex flex-col ${
            workspaceTab === 'timeline' && timelineLayout === 'portrait-left'
              ? 'order-1'
              : workspaceTab === 'timeline' && timelineLayout === 'portrait-right'
                ? 'order-3'
                : ''
          }`}
        >
          {/* Interactive Live2D Canvas Area */}
          <div className="relative flex-1 min-h-0 w-full overflow-hidden">
            <Live2DStage
              ref={stageRef}
              model={model}
              manualParams={params}
              settings={settings}
              activeMotion={activeMotion}
              isRecording={isRecording}
              highlightedPartId={highlightedPartId}
              resetCameraTrigger={resetCameraTrigger}
              onFpsUpdate={setFps}
              onEffectiveParamsSample={workspaceTab === 'timeline' && timelinePlaying ? undefined : setLiveParams}
              onLandmarksChange={handleLandmarksChange}
              onMotionComplete={() => setActiveMotion(null)}
              timelineActive={workspaceTab === 'timeline'}
              timelineParamsRef={timelineParamsRef}
              timelineVisibilityRef={timelineVisibilityRef}
              timelineZOverridesRef={timelineZOverridesRef}
              timelinePinsRef={timelinePinsRef}
              timelineTimeRef={timelineTimeRef}
              evaluateTimelineParamsAtRef={evaluateTimelineParamsAtRef}
              smartLinks={smartLinks}
              showRigPins={workspaceTab === 'timeline' && showRigPins}
              placingRigPin={workspaceTab === 'timeline' && placingRigPin}
              selectedPinId={selectedPinId}
              onSelectRigPin={setSelectedPinId}
              onPlaceRigPin={handlePlaceRigPin}
              onUpdateRigPin={handleUpdateRigPin}
              showSafeFrame={workspaceTab === 'timeline' && showSafeFrame}
              exportFraming={exportFraming}
              referenceBg={referenceBg}
              onionSkinGhostsRef={onionSkinGhostsRef}
              isPuppetRecording={isPuppetRecording}
              onPuppetFrameSample={handlePuppetFrameSample}
              bakedPhysicsRef={bakedPhysicsRef}
              timelineSeed={timelineProject.seed ?? 1337}
            />

            {/* Floating Live Recording Control Bar (pure UI overlay, never baked into exported video) */}
            {isRecording && (
              <div className="absolute top-3 sm:top-12 left-1/2 -translate-x-1/2 z-30 pointer-events-auto max-w-[94%]">
                <div className="inline-flex items-center gap-2 sm:gap-2.5 rounded-full border border-[#DC2626]/35 bg-[#1A1917]/92 backdrop-blur-md px-3 sm:px-3.5 py-1.5 text-xs text-white shadow-xl">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#FCA5A5] whitespace-nowrap">
                    <span className="w-2 h-2 rounded-full bg-[#EF4444] animate-pulse" />
                    REC {String(Math.floor(recordElapsedSec / 60)).padStart(2, '0')}:
                    {String(recordElapsedSec % 60).padStart(2, '0')}
                  </span>
                  {recordMeta && (
                    <span className="hidden sm:inline text-[10.5px] font-mono-num text-white/65">
                      {recordMeta.width}×{recordMeta.height}
                    </span>
                  )}
                  <span className="text-[11px] text-white/80 hidden md:inline whitespace-nowrap">
                    {t('rec.autoLooping')}
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleRecording}
                    className="inline-flex items-center gap-1 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] px-2.5 py-0.5 text-[11px] font-semibold text-white whitespace-nowrap transition cursor-pointer"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    {t('rec.stopAndDownload')}
                  </button>
                </div>
              </div>
            )}

            {/* Subtle top-left interaction legend (Desktop) + live autonomous performance pill */}
            <div className="pointer-events-none absolute top-3 left-3 sm:top-4 sm:left-4 z-20 flex items-center gap-2 flex-wrap max-w-[78%] sm:max-w-none">
              <div
                className={`hidden md:inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-[10.5px] backdrop-blur-sm border ${
                  settings.background === 'ink'
                    ? 'bg-black/40 border-white/10 text-zinc-300'
                    : 'bg-white/75 border-[#E2DDD3] text-[#66615B]'
                }`}
              >
                <span>{t('hud.dragLook')}</span>
                <span className="opacity-40">·</span>
                <span>{t('hud.clickBounce')}</span>
                <span className="opacity-40">·</span>
                <span>{t('hud.wheelZoom')}</span>
                <span className="opacity-40">·</span>
                <span>{t('hud.dropPaste')}</span>
              </div>
              {settings.autoIdle && idleActCombo && !isRecording && (
                <div
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 sm:px-2.5 py-1 text-[10px] sm:text-[10.5px] font-medium backdrop-blur-sm border transition-all ${
                    settings.background === 'ink'
                      ? 'bg-[#254EDB]/30 border-[#60A5FA]/30 text-blue-100'
                      : 'bg-[#EEF2FD]/90 border-[#254EDB]/25 text-[#254EDB]'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#254EDB] animate-pulse shrink-0" />
                  <span className="truncate">
                    {t('hud.autoIdlePrefix')} · {getExprLabel(idleActCombo.expr)} ·{' '}
                    {getMotionLabel(idleActCombo.motion)}
                  </span>
                </div>
              )}
            </div>

            {/* Tablet-only (md..lg) Floating Drawer Triggers since sidebars collapse below lg */}
            <div className="hidden md:flex lg:hidden absolute top-3 right-3 z-20 items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={() => setMobileSheet((s) => (s === 'parts' ? 'none' : 'parts'))}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md shadow-xs transition cursor-pointer ${
                  mobileSheet === 'parts'
                    ? 'border-[#254EDB] bg-[#254EDB] text-white'
                    : 'border-[#DFD9CE] bg-white/90 text-[#2A2825] hover:border-[#254EDB]/50'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                {t('mobile.tabParts')}
              </button>
              <button
                type="button"
                onClick={() => setMobileSheet((s) => (s === 'params' ? 'none' : 'params'))}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md shadow-xs transition cursor-pointer ${
                  mobileSheet === 'params'
                    ? 'border-[#254EDB] bg-[#254EDB] text-white'
                    : 'border-[#DFD9CE] bg-white/90 text-[#2A2825] hover:border-[#254EDB]/50'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                {t('mobile.tabParams')}
              </button>
              <button
                type="button"
                onClick={() => setMobileSheet((s) => (s === 'stage' ? 'none' : 'stage'))}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md shadow-xs transition cursor-pointer ${
                  mobileSheet === 'stage'
                    ? 'border-[#254EDB] bg-[#254EDB] text-white'
                    : 'border-[#DFD9CE] bg-white/90 text-[#2A2825] hover:border-[#254EDB]/50'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {t('mobile.tabStage')}
              </button>
            </div>

            {/* DESKTOP / TABLET BOTTOM FLOATING PERFORMANCE DOCK (>= md, Studio tab only) */}
            {workspaceTab === 'studio' && (
            <div className="hidden md:block absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 max-w-[96%] pointer-events-auto">
              <div className="flex flex-col gap-1.5 rounded-xl border border-[#DFD9CE] bg-white/90 backdrop-blur-xl px-3 py-2 shadow-[0_8px_24px_rgba(26,25,23,0.09)]">
                {/* Row 1: Expressions + View Reset */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 flex-nowrap overflow-x-auto no-scrollbar">
                    <span className="text-[10px] font-semibold text-[#8C867D] min-w-[28px] shrink-0 whitespace-nowrap">
                      {t('dock.expression')}
                    </span>
                    {EXPRESSION_PRESETS.map((expr) => {
                      const active = activeExpression === expr.id;
                      return (
                        <button
                          key={expr.id}
                          onClick={() => handleExpressionClick(expr.id)}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                            active
                              ? 'bg-[#254EDB] text-white shadow-xs'
                              : 'bg-[#F4F1EA] text-[#3B3834] hover:bg-[#E8E3D9]'
                          }`}
                        >
                          {getExprLabel(expr.id)}
                        </button>
                      );
                    })}
                  </div>
                  <div className="h-4 w-[1px] bg-[#E2DDD3] shrink-0" />
                  <button
                    onClick={() => setResetCameraTrigger((n) => n + 1)}
                    title={t('dock.resetViewTitle')}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E2DDD3] bg-[#FAF8F4] hover:bg-[#EFECE4] px-2 py-0.5 text-[10.5px] font-medium text-[#4C4843] whitespace-nowrap transition cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {t('dock.resetView')}
                  </button>
                </div>

                {/* Row 2: Motions + Video Recorder + Phase-2 MoCap Ready */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 flex-nowrap overflow-x-auto no-scrollbar">
                    <span className="text-[10px] font-semibold text-[#8C867D] min-w-[28px] shrink-0 whitespace-nowrap">
                      {t('dock.motion')}
                    </span>
                    {MOTION_PRESETS.map((m) => {
                      const active = activeMotion?.id === m.id;
                      return (
                        <button
                          key={m.id}
                          onClick={() => handleMotionClick(m.id)}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                            active
                              ? 'bg-[#E85D2A] text-white shadow-xs'
                              : 'bg-white border border-[#E2DDD3] text-[#3B3834] hover:border-[#E85D2A]/50 hover:text-[#E85D2A]'
                          }`}
                        >
                          {getMotionLabel(m.id)}
                        </button>
                      );
                    })}
                  </div>
                  <div className="h-4 w-[1px] bg-[#E2DDD3] shrink-0" />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleToggleRecording}
                      title={isRecording ? t('rec.stopTitle') : t('rec.startTitle')}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap transition cursor-pointer shrink-0 ${
                        isRecording
                          ? 'border-[#DC2626] bg-[#DC2626] hover:bg-[#B91C1C] text-white shadow-xs'
                          : 'border-[#DC2626]/35 bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C]'
                      }`}
                    >
                      {isRecording ? (
                        <>
                          <Square className="w-2.5 h-2.5 fill-current" />
                          {t('rec.stop', {
                            time: `${String(Math.floor(recordElapsedSec / 60)).padStart(2, '0')}:${String(
                              recordElapsedSec % 60
                            ).padStart(2, '0')}`,
                          })}
                        </>
                      ) : (
                        <>
                          <Circle className="w-2.5 h-2.5 fill-[#DC2626] text-[#DC2626]" />
                          {t('rec.start')}
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => showToast(t('dock.mocapToast'))}
                      title={t('dock.mocapTitle')}
                      className="inline-flex items-center gap-1 rounded-md border border-[#0D9488]/30 bg-[#0D9488]/8 hover:bg-[#0D9488]/15 px-2 py-0.5 text-[10.5px] font-medium text-[#0F766E] whitespace-nowrap transition cursor-pointer shrink-0"
                    >
                      <Video className="w-3 h-3" />
                      {t('dock.mocap')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
            )}

            {/* Floating Toast (capped width & 2-line clamp, click to dismiss) */}
            {toast && (
              <button
                type="button"
                onClick={() => setToast(null)}
                title={t('hud.dismissToast')}
                className="absolute top-12 sm:top-14 left-1/2 -translate-x-1/2 z-40 max-w-[92%] sm:max-w-[460px] rounded-xl border border-[#1A1917]/15 bg-[#1A1917]/95 px-3.5 py-2 text-left text-xs font-medium text-white shadow-xl flex items-start gap-2 cursor-pointer hover:bg-[#1A1917]"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#FBBF24] shrink-0 mt-0.5" />
                <span className="line-clamp-2 break-words leading-relaxed">{toast}</span>
              </button>
            )}
          </div>

          {/* CLASSIC TIMELINE BOTTOM DOCK (when in Classic layout OR < lg viewport — never dual-mounted!) */}
          {workspaceTab === 'timeline' && (timelineLayout === 'classic' || !isDesktopLg) && (
            <div
              style={{ height: isTimelineExpanded ? '55%' : `${timelineHeightPx}px` }}
              className="flex shrink-0 min-h-[180px] flex-col overflow-hidden"
            >
              <TimelinePanel
                project={timelineProject}
                currentTime={timelineTime}
                isPlaying={timelinePlaying}
                isLooping={timelineLoop}
                isTimelineRecording={isTimelineRecording}
                pngExportProgress={pngExportProgress}
                exportFraming={exportFraming}
                exportResolution={exportResolution}
                selectedClipId={selectedClipId}
                  selectedTrackId={selectedTrackId}
                  onSelectTrack={setSelectedTrackId}
                  onDropPresetAt={handleDropPresetAt}
                  onDropMacroAt={handleDropMacroAt}
                currentParams={sidebarParams}
                snapSec={snapSec}
                canUndo={undoRedoState.canUndo}
                canRedo={undoRedoState.canRedo}
                audioTrack={audioTrack}
                layoutMode={timelineLayout}
                isExpanded={isTimelineExpanded}
                playheadBarRef={playheadBarRef}
                  timecodeTextRef={timecodeTextRef}
                  timelineScrollRef={timelineScrollRef}
                  timelineTimeRef={timelineTimeRef}
                  onPushUndoSnapshot={pushTimelineUndoSnapshot}
                onChangeProject={updateTimelineProject}
                onSeek={handleTimelineSeek}
                onTogglePlay={() => setTimelinePlaying((v) => !v)}
                onToggleLoop={() => setTimelineLoop((v) => !v)}
                onRecordTimeline={handleRecordTimeline}
                onChangeExportFraming={handleChangeExportFraming}
                onChangeExportResolution={handleChangeExportResolution}
                onSelectClip={setSelectedClipId}
                onUndo={handleTimelineUndo}
                onRedo={handleTimelineRedo}
                onLoadAudioFile={handleLoadAudioFile}
                onClearAudio={() => {
                  loadedAudioFileRef.current = null;
                  audioPlayerRef.current.stop();
                  setAudioTrack(null);
                }}
                onAutoPopFromAudio={handleAutoPopFromAudio}
                onChangeLayoutMode={handleChangeTimelineLayout}
                onToggleExpand={() => setIsTimelineExpanded((v) => !v)}
                parts={model.parts}
                customPins={model.customPins || []}
                seamlessLoopExport={seamlessLoopExport}
                onToggleSeamlessLoopExport={() => setSeamlessLoopExport((v) => !v)}
                onCopyTimeline={handleCopyTimeline}
                onPasteTimeline={handlePasteTimeline}
                isPuppetRecording={isPuppetRecording}
                puppetPrecision={puppetPrecision}
                onChangePuppetPrecision={setPuppetPrecision}
                onTogglePuppetRecord={handleTogglePuppetRecord}
                onMultiBandAudioReactive={handleMultiBandAudioReactive}
                stickers={model.stickers}
                lintReport={lintReport}
                onRunLinter={handleRunLinter}
                onClearLintReport={() => setLintReport(null)}
                batchShots={batchShots}
                onChangeBatchShots={setBatchShots}
                onRunBatchExport={handleRunBatchExport}
                batchExportProgress={batchExportProgress}
                ffmpegStatus={ffmpegStatus}
                onCheckFfmpegStatus={handleCheckFfmpegStatus}
                isPhysicsBaked={isPhysicsBaked}
                onBakePhysics={handleBakePhysics}
                onClearBakedPhysics={handleClearBakedPhysics}
                videoToRigProgress={videoToRigProgress}
                onExtractVideoToRig={handleExtractVideoToRig}
                onImportMotionBlueprint={handleImportMotionBlueprint}
              />
            </div>
          )}

          {/* MOBILE BOTTOM CONTROL DOCK + TOOL BAR (< md) */}
          <div
            data-testid="mobile-bottom-dock"
            className="md:hidden shrink-0 bg-white/95 backdrop-blur-xl border-t border-[#E4DFD5] pb-safe z-20"
          >
            {/* Scrollable Expressions Row */}
            <div className="flex items-center gap-1.5 px-2.5 pt-2 pb-1 overflow-x-auto no-scrollbar">
              <span className="text-[10px] font-semibold text-[#8C867D] shrink-0 whitespace-nowrap pr-0.5">
                {t('dock.expression')}
              </span>
              {EXPRESSION_PRESETS.map((expr) => {
                const active = activeExpression === expr.id;
                return (
                  <button
                    key={expr.id}
                    type="button"
                    onClick={() => handleExpressionClick(expr.id)}
                    className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                      active
                        ? 'bg-[#254EDB] text-white shadow-xs'
                        : 'bg-[#F4F1EA] text-[#3B3834] active:bg-[#E8E3D9]'
                    }`}
                  >
                    {getExprLabel(expr.id)}
                  </button>
                );
              })}
            </div>

            {/* Scrollable Motions Row */}
            <div className="flex items-center gap-1.5 px-2.5 pt-1 pb-2 overflow-x-auto no-scrollbar border-b border-[#EFEBE2]">
              <span className="text-[10px] font-semibold text-[#8C867D] shrink-0 whitespace-nowrap pr-0.5">
                {t('dock.motion')}
              </span>
              {MOTION_PRESETS.map((m) => {
                const active = activeMotion?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleMotionClick(m.id)}
                    className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                      active
                        ? 'bg-[#E85D2A] text-white shadow-xs'
                        : 'bg-white border border-[#E2DDD3] text-[#3B3834] active:border-[#E85D2A]/50'
                    }`}
                  >
                    {getMotionLabel(m.id)}
                  </button>
                );
              })}
            </div>

            {/* 5-Button Mobile Utility Bar: Parts | Params | Stage | Record | Reset */}
            <div className="grid grid-cols-5 gap-1 px-2 pt-1.5">
              <button
                type="button"
                data-testid="mobile-tab-parts"
                onClick={() => setMobileSheet((s) => (s === 'parts' ? 'none' : 'parts'))}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10.5px] font-medium transition cursor-pointer ${
                  mobileSheet === 'parts'
                    ? 'bg-[#EEF2FD] text-[#254EDB] font-semibold'
                    : 'text-[#4C4843] active:bg-[#F4F1EA]'
                }`}
              >
                <Layers className="w-4 h-4" />
                <span className="leading-none">{t('mobile.tabParts')}</span>
              </button>

              <button
                type="button"
                data-testid="mobile-tab-params"
                onClick={() => setMobileSheet((s) => (s === 'params' ? 'none' : 'params'))}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10.5px] font-medium transition cursor-pointer ${
                  mobileSheet === 'params'
                    ? 'bg-[#EEF2FD] text-[#254EDB] font-semibold'
                    : 'text-[#4C4843] active:bg-[#F4F1EA]'
                }`}
              >
                <Sliders className="w-4 h-4" />
                <span className="leading-none">{t('mobile.tabParams')}</span>
              </button>

              <button
                type="button"
                data-testid="mobile-tab-stage"
                onClick={() => setMobileSheet((s) => (s === 'stage' ? 'none' : 'stage'))}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10.5px] font-medium transition cursor-pointer ${
                  mobileSheet === 'stage'
                    ? 'bg-[#EEF2FD] text-[#254EDB] font-semibold'
                    : 'text-[#4C4843] active:bg-[#F4F1EA]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span className="leading-none">{t('mobile.tabStage')}</span>
              </button>

              <button
                type="button"
                data-testid="mobile-tab-record"
                onClick={handleToggleRecording}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10.5px] font-semibold transition cursor-pointer ${
                  isRecording
                    ? 'bg-[#DC2626] text-white'
                    : 'text-[#B91C1C] active:bg-[#FEF2F2]'
                }`}
              >
                {isRecording ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Circle className="w-3.5 h-3.5 fill-[#DC2626] text-[#DC2626]" />
                )}
                <span className="leading-none font-mono-num">
                  {isRecording
                    ? `${String(Math.floor(recordElapsedSec / 60)).padStart(2, '0')}:${String(
                        recordElapsedSec % 60
                      ).padStart(2, '0')}`
                    : t('rec.start')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setResetCameraTrigger((n) => n + 1)}
                className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10.5px] font-medium text-[#4C4843] active:bg-[#F4F1EA] transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="leading-none truncate max-w-full px-0.5">{t('dock.resetView')}</span>
              </button>
            </div>
          </div>
        </main>

        {/* RIGHT RAIL (Studio tab OR Classic Timeline layout) */}
        {(workspaceTab === 'studio' || timelineLayout === 'classic') && (
          <ParamSidebar
            className="hidden lg:flex w-[306px] shrink-0 h-full bg-[#FAF8F4] border-l border-[#E4DFD5] flex-col z-20"
            params={sidebarParams}
            liveParams={liveParams}
            onParamChange={handleParamChange}
            onResetParams={handleResetParams}
            activeClipBadge={activeClipBadge}
            preferManualReadout={workspaceTab === 'timeline'}
            enableDragToTimeline={workspaceTab === 'timeline'}
            showCameraSection={workspaceTab === 'timeline'}
            onToggleBindParam={workspaceTab === 'timeline' ? handleToggleBindParam : undefined}
            customExpressions={customExpressions}
            onApplyCustomExpression={handleApplyCustomExpression}
            onSaveCustomExpression={handleSaveCustomExpression}
            onClearCustomExpression={handleClearCustomExpression}
            onMirrorPose={handleMirrorPose}
            onCopyPose={handleCopyPose}
            onPastePose={handlePastePose}
            smartLinks={smartLinks}
            onChangeSmartLinks={handleChangeSmartLinks}
            postFx={settings.postFx}
            onChangePostFx={handleChangePostFx}
            onionSkin={onionSkin}
            onChangeOnionSkin={setOnionSkin}
            referenceBg={referenceBg}
            onLoadReferenceBg={handleLoadReferenceBg}
            onChangeReferenceBg={handleChangeReferenceBg}
            onClearReferenceBg={handleClearReferenceBg}
            stickers={model.stickers}
            onAddSticker={handleAddSticker}
            onUpdateSticker={handleUpdateSticker}
            onRemoveSticker={handleRemoveSticker}
          />
        )}
      </div>

      {/* MOBILE / TABLET BOTTOM SHEETS (< lg) */}
      {mobileSheet === 'parts' && (
        <div
          data-testid="mobile-sheet-parts"
          className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end bg-[#1A1917]/35 backdrop-blur-[1px]"
          onClick={() => setMobileSheet('none')}
        >
          <div
            className="w-full max-w-lg mx-auto h-[76dvh] rounded-t-2xl overflow-hidden shadow-2xl border-t border-[#DFD9CE] bg-[#FAF8F4] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center py-2 bg-white shrink-0">
              <div className="w-10 h-1 rounded-full bg-[#D7D1C5]" />
            </div>
            <PartsLayerRail
              className="w-full flex-1 min-h-0 bg-[#FAF8F4] flex flex-col"
              model={model}
              historyRecords={historyRecords}
              loadingRecordId={loadingRecordId}
              highlightedPartId={highlightedPartId}
              hasApiKey={hasApiKey}
              onTogglePartVisible={handleTogglePartVisible}
onUpdatePartTint={handleUpdatePartTint}
                  onChangePartBlendMode={handleChangePartBlendMode}
              onMovePartZ={handleMovePartZ}
              onHighlightPart={setHighlightedPartId}
              onRegeneratePart={handleRegeneratePart}
              onOpenCreator={() => {
                setMobileSheet('none');
                setSelectedDraftForCreator(null);
                setCreatorOpen(true);
              }}
              onSelectHistoryRecord={(id) => {
                setMobileSheet('none');
                handleSelectHistoryRecord(id);
              }}
              onSelectPreset={(presetId) => {
                setMobileSheet('none');
                handleSelectPreset(presetId);
              }}
              onOpenHistory={() => {
                setMobileSheet('none');
                setHistoryOpen(true);
              }}
              onQuickImport={() => {
                setMobileSheet('none');
                importInputRef.current?.click();
              }}
              onImportPsdLive={() => {
                setMobileSheet('none');
                void handleImportPsdLive();
              }}
              onImportFolderLive={() => {
                setMobileSheet('none');
                void handleImportFolderLive();
              }}
              liveLinkStatus={liveLinkStatus}
              onLiveReloadNow={handleLiveReloadNow}
              onToggleLiveWatch={handleToggleLiveWatch}
              onDisconnectLiveLink={() => disconnectLiveLink(false)}
              onSelectVariant={handleSelectVariant}
              onChangePartRole={handleChangePartRole}
              onReplacePartImage={handleReplacePartImage}
              onClose={() => setMobileSheet('none')}
            />
          </div>
        </div>
      )}

      {mobileSheet === 'params' && (
        <div
          data-testid="mobile-sheet-params"
          className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end pointer-events-none"
        >
          {/* Transparent tap-to-close upper zone so the user can watch the live avatar react while sliding! */}
          <div
            className="flex-1 pointer-events-auto"
            onClick={() => setMobileSheet('none')}
          />
          <div
            className="pointer-events-auto w-full max-w-lg mx-auto h-[52dvh] rounded-t-2xl overflow-hidden shadow-[0_-12px_36px_rgba(26,25,23,0.18)] border-t border-[#DFD9CE] bg-[#FAF8F4] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center py-2 bg-white/90 shrink-0">
              <div className="w-10 h-1 rounded-full bg-[#D7D1C5]" />
            </div>
            <ParamSidebar
              className="w-full flex-1 min-h-0 bg-[#FAF8F4] flex flex-col"
              params={sidebarParams}
              liveParams={liveParams}
              onParamChange={handleParamChange}
              onResetParams={handleResetParams}
              activeClipBadge={activeClipBadge}
              preferManualReadout={workspaceTab === 'timeline'}
              enableDragToTimeline={workspaceTab === 'timeline'}
              showCameraSection={workspaceTab === 'timeline'}
              onToggleBindParam={workspaceTab === 'timeline' ? handleToggleBindParam : undefined}
              animatedParamKeys={animatedParamKeys}
              onQuickKeyParam={workspaceTab === 'timeline' ? handleQuickKeyParam : undefined}
              customExpressions={customExpressions}
              onApplyCustomExpression={handleApplyCustomExpression}
              onSaveCustomExpression={handleSaveCustomExpression}
              onClearCustomExpression={handleClearCustomExpression}
              onMirrorPose={handleMirrorPose}
              onCopyPose={handleCopyPose}
              onPastePose={handlePastePose}
              smartLinks={smartLinks}
              onChangeSmartLinks={handleChangeSmartLinks}
              postFx={settings.postFx}
              onChangePostFx={handleChangePostFx}
              onionSkin={onionSkin}
              onChangeOnionSkin={setOnionSkin}
              referenceBg={referenceBg}
              onLoadReferenceBg={handleLoadReferenceBg}
              onChangeReferenceBg={handleChangeReferenceBg}
              onClearReferenceBg={handleClearReferenceBg}
              stickers={model.stickers}
              onAddSticker={handleAddSticker}
              onUpdateSticker={handleUpdateSticker}
              onRemoveSticker={handleRemoveSticker}
              onClose={() => setMobileSheet('none')}
            />
          </div>
        </div>
      )}

      {mobileSheet === 'stage' && (
        <div
          data-testid="mobile-sheet-stage"
          className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end bg-[#1A1917]/35 backdrop-blur-[1px]"
          onClick={() => setMobileSheet('none')}
        >
          <div
            className="w-full max-w-lg mx-auto max-h-[80dvh] rounded-t-2xl overflow-hidden shadow-2xl border-t border-[#DFD9CE] bg-[#FAF8F4] flex flex-col pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-2 pb-1 bg-white shrink-0">
              <div className="w-10 h-1 rounded-full bg-[#D7D1C5]" />
            </div>
            <div className="px-4 py-2.5 border-b border-[#E4DFD5] bg-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#254EDB]" />
                <span className="text-[13.5px] font-bold text-[#1A1917]">
                  {t('mobile.stageSheetTitle')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheet('none')}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DFD9CE] bg-[#FAF8F4] px-2.5 py-1 text-xs font-medium text-[#4C4843] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                {t('mobile.close')}
              </button>
            </div>

            <div className="overflow-y-auto atelier-scroll p-4 space-y-4">
              {/* Live Stage Toggles */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7A746C] mb-2">
                  {t('mobile.stageToggles')}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {stageToggleButtons.map((btn) => {
                    const Icon = btn.icon;
                    const active = settings[btn.key];
                    const isWarmToggle = btn.key === 'editLandmarks' || btn.key === 'showMesh';
                    return (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={() => toggleSetting(btn.key)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2.5 text-xs font-medium transition cursor-pointer ${
                          active
                            ? isWarmToggle
                              ? 'border-[#E85D2A] bg-[#E85D2A] text-white shadow-xs'
                              : 'border-[#1A1917] bg-[#1A1917] text-white shadow-xs'
                            : 'border-[#E2DDD3] bg-white text-[#4C4843]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{btn.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Backdrop Swatches */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7A746C] mb-2">
                  {t('stage.backdropTitle')}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {STAGE_SWATCHES.map((sw) => {
                    const selected = settings.background === sw.id;
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, background: sw.id }))}
                        className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 transition cursor-pointer ${
                          selected
                            ? 'border-[#254EDB] bg-[#EEF2FD]'
                            : 'border-[#E2DDD3] bg-white'
                        }`}
                      >
                        <span
                          className="w-6 h-6 rounded-full"
                          style={{
                            backgroundColor: sw.color,
                            border: `1.5px solid ${sw.ring}`,
                          }}
                        />
                        <span className="text-[10.5px] font-medium text-[#3B3834] text-center leading-tight line-clamp-1">
                          {getStageBgLabel(sw.id)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Import / Export & GitHub */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7A746C] mb-2">
                  {t('mobile.stageFiles')}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSheet('none');
                      importInputRef.current?.click();
                    }}
                    disabled={isImporting}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DFD9CE] bg-white py-2.5 text-xs font-semibold text-[#2A2825] cursor-pointer disabled:opacity-50"
                  >
                    {isImporting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {t('header.import')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSheet('none');
                      handleExportZip();
                    }}
                    disabled={isExporting}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DFD9CE] bg-white py-2.5 text-xs font-semibold text-[#2A2825] cursor-pointer disabled:opacity-50"
                  >
                    {isExporting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    {t('header.export')}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheet('none');
                    void handleExportProjectZip();
                  }}
                  disabled={isExportingProject}
                  className="mt-2 w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#254EDB]/30 bg-[#EEF2FD] hover:bg-[#E0E7FF] py-2 text-xs font-semibold text-[#254EDB] cursor-pointer disabled:opacity-50"
                >
                  {isExportingProject ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Package className="w-3.5 h-3.5" />
                  )}
                  <span>Lưu trọn gói (.komaproj.zip)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CREATOR & DECOMPOSER STUDIO MODAL */}
      <CreatorModal
        open={creatorOpen}
        hasApiKey={hasApiKey}
        disableEsc={settingsOpen}
        uploadDrafts={uploadDrafts}
        initialDraft={selectedDraftForCreator}
        onClose={() => {
          setCreatorOpen(false);
          setSelectedDraftForCreator(null);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onModelCreated={handleModelCreated}
        onModelReady={handleModelReady}
        onDraftSaved={handleDraftSaved}
        onImportBundleFile={handleImportFile}
      />

      {/* HISTORY & IMPORT/EXPORT DRAWER */}
      <HistoryDrawer
        open={historyOpen}
        records={historyRecords}
        uploadDrafts={uploadDrafts}
        activeModel={model}
        isImporting={isImporting}
        isExporting={isExporting}
        isExportingAll={isExportingAll}
        loadingRecordId={loadingRecordId}
        exportingRecordId={exportingRecordId}
        onClose={() => setHistoryOpen(false)}
        onSelectRecord={handleSelectHistoryRecord}
        onSelectPreset={handleSelectPreset}
        onRenameRecord={handleRenameHistoryRecord}
        onDeleteRecord={handleDeleteHistoryRecord}
        onClearAll={handleClearAllHistory}
        onExportCurrent={handleExportZip}
        onExportRecord={handleExportHistoryRecord}
        onExportAll={handleExportAllHistory}
        onImportFile={handleImportFile}
        onUseUploadDraft={handleUseUploadDraft}
        onDeleteUploadDraft={handleDeleteUploadDraft}
        onOpenCreator={() => {
          setSelectedDraftForCreator(null);
          setCreatorOpen(true);
        }}
      />

      {/* API SETTINGS MODAL */}
      <ApiSettingsModal
        open={settingsOpen}
        hasServerKey={hasServerKey}
        onClose={() => setSettingsOpen(false)}
        onKeySaved={refreshHealth}
      />
    </div>
  );
}
