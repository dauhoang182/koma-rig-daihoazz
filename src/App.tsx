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
  FileImage,
  Package,
  ChevronDown,
  FileCode2,
  FolderOpen,
  Folder,
  LayoutGrid,
  GripHorizontal,
  ArrowLeftRight,
  PanelLeftClose,
  PanelRightClose,
  PanelLeftOpen,
  PanelRightOpen,
  Maximize2,
  Sun,
  Moon,
  HelpCircle,
  Rocket,
  Paintbrush,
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
import { AudioTrimModal, type AudioTrimConfirmPayload } from './components/AudioTrimModal';
import {
  autoCalibrateModelLandmarks,
  generateSmartBoneChains,
} from './utils/smartAutoRig';
import { HelpShortcutsModal } from './components/HelpShortcutsModal';
import { PaintWorkspace } from './components/PaintWorkspace';
import { AnimeLabPanel } from './components/AnimeLabPanel';
import { DeepInspectorPanel, type AudioTrackClipConfig } from './components/DeepInspectorPanel';
import { DeliverWorkspace } from './components/DeliverWorkspace';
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
import {
  exportPsdFromModel,
  savePsdBlob,
  pickOutputDirectory,
  saveOutputDirectoryHandle,
  loadOutputDirectoryHandle,
  clearOutputDirectoryHandle,
  type FileSystemDirectoryHandleLike,
} from './utils/psdExporter';
import { saveCustomExpressions } from './utils/poseAndExpressionUtils';
import { saveSmartLinks } from './utils/smartLinks';
import { useTimelineUndoHistory } from './hooks/useTimelineUndoHistory';
import {
  DOCK_PANEL_MIME,
  DOCK_TAB_MIME,
  useWorkspaceDockLayout,
  type DockToolTabId,
  type SplitterKind,
  type WorkspacePanelId,
} from './hooks/useWorkspaceDockLayout';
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
  applySavedRigOverrides,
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
  saveRigOverridesSync,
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

  const [model, setModel] = useState<AvatarModel>(() =>
    applySavedRigOverrides(DEFAULT_PRESET_MODEL)
  );
  const [params, setParams] = useState<RigParams>(() => {
    try {
      const mId = getActiveModelId() || DEFAULT_PRESET_MODEL.id;
      const raw = localStorage.getItem(`komarig_rig_params_v1:${mId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<RigParams>;
        if (parsed && typeof parsed === 'object') {
          return { ...DEFAULT_RIG_PARAMS, ...parsed };
        }
      }
    } catch {
      // ignore storage errors
    }
    return { ...DEFAULT_RIG_PARAMS };
  });
  const [liveParams, setLiveParams] = useState<RigParams>({ ...DEFAULT_RIG_PARAMS });
  const [activeExpression, setActiveExpression] = useState<ExpressionId>('normal');
  const [activeMotion, setActiveMotion] = useState<{ id: MotionId; startedAt: number } | null>(null);
  const [fps, setFps] = useState<number>(60);
  const [highlightedPartId, setHighlightedPartId] = useState<string | null>(null);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [resetCameraTrigger, setResetCameraTrigger] = useState(0);

  const [settings, setSettings] = useState<ViewerSettings>(() => {
    const defaults: ViewerSettings = {
      autoIdle: true,
      dragFollow: true,
      autoBlink: true,
      autoBreath: true,
      physicsEnabled: true,
      showMesh: false,
      editLandmarks: false,
      background: 'paper',
      postFx: { ...DEFAULT_POST_FX },
    };
    try {
      const raw = localStorage.getItem('komarig_viewer_settings_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ViewerSettings>;
        if (parsed && typeof parsed === 'object') {
          return {
            ...defaults,
            ...parsed,
            postFx: { ...DEFAULT_POST_FX, ...(parsed.postFx ?? {}) },
          };
        }
      }
    } catch {
      // ignore
    }
    return defaults;
  });
  const [onionSkin, setOnionSkin] = useState<OnionSkinConfig>(() => {
    try {
      const raw = localStorage.getItem('komarig_onion_skin_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<OnionSkinConfig>;
        if (parsed && typeof parsed === 'object') {
          return {
            enabled: Boolean(parsed.enabled),
            stepSec: typeof parsed.stepSec === 'number' ? parsed.stepSec : 0.15,
            opacity: typeof parsed.opacity === 'number' ? parsed.opacity : 0.26,
          };
        }
      }
    } catch {
      // ignore
    }
    return { enabled: false, stepSec: 0.15, opacity: 0.26 };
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

  // Dedicated Workspace Tabs (Studio | Timeline | Paint/Touch-up | Deliver/Export) & 60fps Ref-driven Playback
  const [workspaceTab, setWorkspaceTab] = useState<'studio' | 'timeline' | 'paint' | 'deliver'>(() => {
    try {
      const saved = localStorage.getItem('komarig_workspace_tab_v1');
      if (saved === 'studio' || saved === 'timeline' || saved === 'paint' || saved === 'deliver') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'studio';
  });

  // Persist workspaceTab, viewer settings (incl. Anime Lab Post-FX), onionSkin & per-model RigParams across F5/HMR
  useEffect(() => {
    try {
      localStorage.setItem('komarig_workspace_tab_v1', workspaceTab);
    } catch {
      // ignore
    }
  }, [workspaceTab]);

  useEffect(() => {
    try {
      localStorage.setItem('komarig_viewer_settings_v1', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem('komarig_onion_skin_v1', JSON.stringify(onionSkin));
    } catch {
      // ignore
    }
  }, [onionSkin]);

  useEffect(() => {
    try {
      localStorage.setItem(`komarig_rig_params_v1:${model.id}`, JSON.stringify(params));
    } catch {
      // ignore
    }
  }, [model.id, params]);
  const [paintPipOpen, setPaintPipOpen] = useState<boolean>(true);
  const isTimelineContext = workspaceTab === 'timeline' || workspaceTab === 'deliver';
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('komarig_theme_v1');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });
  const [draggingDockTab, setDraggingDockTab] = useState<DockToolTabId | null>(null);
  const [helpOpen, setHelpOpen] = useState<boolean>(false);
  const [audioConfig, setAudioConfig] = useState<AudioTrackClipConfig>({
    startSec: 0,
    volume: 1,
    fadeInSec: 0,
    fadeOutSec: 0,
    muted: false,
  });
  const audioConfigRef = useRef<AudioTrackClipConfig>(audioConfig);
  audioConfigRef.current = audioConfig;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('komarig_theme_v1', theme);
    } catch {
      // ignore
    }
  }, [theme]);
  const {
    timelineProject,
    setTimelineProject,
    timelineProjectRef,
    undoRedoState,
    pushTimelineUndoSnapshot,
    commitTimelineUndoSnapshot,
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
  const [isNarrowTwoPanel, setIsNarrowTwoPanel] = useState<boolean>(() =>
    typeof window === 'undefined' ? false : window.innerWidth >= 1024 && window.innerWidth < 1220
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const mqNarrow = window.matchMedia('(min-width: 1024px) and (max-width: 1219px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopLg(e.matches);
    const onChangeNarrow = (e: MediaQueryListEvent) => setIsNarrowTwoPanel(e.matches);
    setIsDesktopLg(mq.matches);
    setIsNarrowTwoPanel(mqNarrow.matches);
    mq.addEventListener('change', onChange);
    mqNarrow.addEventListener('change', onChangeNarrow);
    return () => {
      mq.removeEventListener('change', onChange);
      mqNarrow.removeEventListener('change', onChangeNarrow);
    };
  }, []);
  const [snapSec, setSnapSec] = useState<number>(0.05);
  const [autoCreateClip, setAutoCreateClip] = useState<boolean>(false);
  const [previewParams, setPreviewParams] = useState<Partial<RigParams>>({});
  const previewParamsRef = useRef<Partial<RigParams>>({});
  previewParamsRef.current = previewParams;
  const activeSliderDragRef = useRef<{
    key: keyof RigParams;
    initialParams: RigParams;
    initialPreview: Partial<RigParams>;
    initialTimeline: TimelineProject;
    timelineMutated: boolean;
    cancelled: boolean;
  } | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const workspaceTabRef = useRef(workspaceTab);
  workspaceTabRef.current = workspaceTab;
  const rigUndoCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const paramUndoStackRef = useRef<
    Array<
      | { kind: 'params'; params: RigParams; preview: Partial<RigParams> }
      | {
          kind: 'rig';
          customPins: CustomRigPin[];
          landmarks: AvatarLandmarks;
          partMeta: Array<{
            id: string;
            visible: boolean;
            zIndex: number;
            depth: number;
            blendMode?: PartBlendMode;
            tint?: string;
            physicsScale?: RigPart['physicsScale'];
          }>;
          postFx: PostFxSettings;
        }
    >
  >([]);

  const pushRigEditUndo = useCallback((coalesceKey?: string) => {
    const now = performance.now();
    const isDragSession = Boolean(coalesceKey && coalesceKey.startsWith('drag:'));
    if (
      coalesceKey &&
      rigUndoCoalesceRef.current &&
      rigUndoCoalesceRef.current.key === coalesceKey &&
      (isDragSession || now - rigUndoCoalesceRef.current.at < 450)
    ) {
      rigUndoCoalesceRef.current.at = now;
      return;
    }
    rigUndoCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
    const m = modelRef.current;
    paramUndoStackRef.current = [
      ...paramUndoStackRef.current.slice(-49),
      {
        kind: 'rig',
        customPins: (m.customPins || []).map((p) => ({ ...p, partIds: [...p.partIds] })),
        landmarks: JSON.parse(JSON.stringify(m.landmarks)) as AvatarLandmarks,
        partMeta: m.parts.map((p) => ({
          id: p.id,
          visible: p.visible,
          zIndex: p.zIndex,
          depth: p.depth,
          blendMode: p.blendMode,
          tint: p.tint,
          physicsScale: p.physicsScale ? { ...p.physicsScale } : undefined,
        })),
        postFx: { ...(settingsRef.current.postFx ?? DEFAULT_POST_FX) },
      },
    ];
  }, []);
  const [audioTrack, setAudioTrack] = useState<LoadedAudioTrack | null>(null);
  const [pendingAudioTrim, setPendingAudioTrim] = useState<{
    file: File;
    loaded: LoadedAudioTrack;
  } | null>(null);
  const [macros, setMacros] = useState<SavedTimelineMacro[]>(() => loadTimelineMacros());
  const [showRigPins, setShowRigPins] = useState<boolean>(
    () => (applySavedRigOverrides(DEFAULT_PRESET_MODEL).customPins?.length ?? 0) > 0
  );
  const [rigSavedAt, setRigSavedAt] = useState<number | null>(null);
  const [placingRigPin, setPlacingRigPin] = useState<boolean>(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  // Pre-placement target part for Rig Bone/Pin: 'auto' (pick under cursor), 'all' (all parts), or specific part ID
  const [rigTargetPartId, setRigTargetPartId] = useState<string>('auto');
  // Stage drag mode for Rig Bones/Pins: 'pose' (rotate/pull) vs 'move' (reposition rest X/Y)
  const [rigPinDragMode, setRigPinDragMode] = useState<'pose' | 'move'>('pose');

  // Decoupled Full-Width Bottom Timeline ('classic') is the default NLE standard; Portrait Split remains available
  const [timelineLayout, setTimelineLayout] = useState<TimelineLayoutMode>(() => {
    try {
      const saved = localStorage.getItem('komarig_tl_layout_v3') as TimelineLayoutMode | null;
      if (saved === 'portrait-right' || saved === 'portrait-left' || saved === 'classic') return saved;
    } catch {
      // ignore
    }
    return 'classic';
  });
  const [isTimelineExpanded, setIsTimelineExpanded] = useState<boolean>(false);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState<boolean>(false);
  const layoutMenuRef = useRef<HTMLDivElement | null>(null);
  const [stageMenuOpen, setStageMenuOpen] = useState<boolean>(false);
  const stageMenuRef = useRef<HTMLDivElement | null>(null);

  const timelineParamsRef = useRef<RigParams | null>({ ...DEFAULT_RIG_PARAMS });
  const timelineVisibilityRef = useRef<Record<string, boolean> | null>(null);
  const timelineZOverridesRef = useRef<Record<string, number> | null>(null);
  const evaluateTimelineParamsAtRef = useRef<((tSec: number) => RigParams) | null>(null);
  const [lintReport, setLintReport] = useState<LintReport | null>(null);
  const [lintReportSource, setLintReportSource] = useState<'timeline' | 'deliver' | null>(null);
  const [batchShots, setBatchShots] = useState<BatchExportShot[]>([]);
  const [batchExportProgress, setBatchExportProgress] = useState<string | null>(null);
  const [ffmpegStatus, setFfmpegStatus] = useState<FfmpegStatus | null>(null);
  const bakedPhysicsRef = useRef<BakedPhysicsTrack | null>(null);
  const [isPhysicsBaked, setIsPhysicsBaked] = useState(false);
  const [videoToRigProgress, setVideoToRigProgress] = useState<string | null>(null);

  // Invalidate baked physics cache, stale lint report & undo stack whenever active model switches
  useEffect(() => {
    bakedPhysicsRef.current = null;
    setIsPhysicsBaked(false);
    setLintReport(null);
    setLintReportSource(null);
    paramUndoStackRef.current = [];
    rigUndoCoalesceRef.current = null;
  }, [model.id]);
  const timelinePinsRef = useRef<CustomRigPin[] | undefined>(undefined);
  const timelinePinsPoolRef = useRef<CustomRigPin[]>([]);
  const loadedAudioFileRef = useRef<File | null>(null);
  const [seamlessLoopExport, setSeamlessLoopExport] = useState<boolean>(true);
  const [isExportingProject, setIsExportingProject] = useState<boolean>(false);

  // Auto-invalidate baked physics cache whenever timeline or physics toggle changes
  // so stale baked physics from Xuất never overrides edited clips in Timeline
  useEffect(() => {
    if (bakedPhysicsRef.current !== null) {
      bakedPhysicsRef.current = null;
      setIsPhysicsBaked(false);
    }
  }, [timelineProject, settings.physicsEnabled, seamlessLoopExport]);

  // Clean up interactive modes when switching away from their supported workspaces
  useEffect(() => {
    if (workspaceTab !== 'studio' && workspaceTab !== 'timeline') {
      setPlacingRigPin(false);
    }
    if (workspaceTab !== 'timeline') {
      if (isPuppetRecordingRef.current) {
        isPuppetRecordingRef.current = false;
        setIsPuppetRecording(false);
        setTimelinePlaying(false);
      }
    }
  }, [workspaceTab]);
  const audioPlayerRef = useRef<TimelineAudioPlayer>(new TimelineAudioPlayer());
  const audioTrackRef = useRef<LoadedAudioTrack | null>(null);
  audioTrackRef.current = audioTrack;
  const playheadBarRef = useRef<HTMLDivElement | null>(null);
  const timecodeTextRef = useRef<HTMLSpanElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const workspaceContainerRef = useRef<HTMLDivElement | null>(null);
  const {
    dock,
    draggingDockPanel,
    setDraggingDockPanel,
    dockHoverZone,
    setDockHoverZone,
    startSplitterDrag,
    swapColumns,
    swapSidebars,
    toggleCollapse,
    toggleStageFocus,
    togglePortraitSwapTop,
    setActiveGroupTab,
    moveTabToGroup,
    autoFitLayout,
    resetLayout,
    resetSplitterToAutoFit,
  } = useWorkspaceDockLayout(workspaceContainerRef);
  const timelineLayoutRef = useRef<TimelineLayoutMode>(timelineLayout);
  timelineLayoutRef.current = timelineLayout;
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

  // Persist timeline edits to localStorage immediately so F5/HMR never drops recent clip edits
  useEffect(() => {
    saveTimelineToStorage(model.id, timelineProject);
  }, [model.id, timelineProject]);

  // Timeline baseline uses ALL user params so dragging sliders without a selected clip edits Base Pose live!
  const getTimelineBase = useCallback((): RigParams => {
    return { ...paramsRef.current };
  }, []);

  // Re-evaluate timeline into ref whenever project, seek time, or base params change
  useEffect(() => {
    if (!isTimelineContext) return;
    if (!timelineParamsRef.current) timelineParamsRef.current = { ...DEFAULT_RIG_PARAMS };
    evaluateTimeline(
      timelineProject,
      timelineTimeRef.current,
      getTimelineBase(),
      timelineParamsRef.current
    );
    const previewKeys =
      workspaceTab === 'timeline' ? (Object.keys(previewParams) as Array<keyof RigParams>) : [];
    if (previewKeys.length > 0 && timelineParamsRef.current) {
      for (const pk of previewKeys) {
        const pv = previewParams[pk];
        if (pv !== undefined) {
          timelineParamsRef.current[pk] = pv;
        }
      }
    }
    timelineVisibilityRef.current = evaluateTimelineVisibility(
      timelineProject,
      timelineTimeRef.current
    );
    timelineZOverridesRef.current = evaluateTimelineZOverrides(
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
  }, [workspaceTab, timelineProject, timelineTime, params, previewParams, model.customPins, getTimelineBase]);

  // Close Layout & Stage popovers on outside click
  useEffect(() => {
    if (!layoutMenuOpen && !stageMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (layoutMenuOpen && layoutMenuRef.current && !layoutMenuRef.current.contains(e.target as Node)) {
        setLayoutMenuOpen(false);
      }
      if (stageMenuOpen && stageMenuRef.current && !stageMenuRef.current.contains(e.target as Node)) {
        setStageMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [layoutMenuOpen, stageMenuOpen]);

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
      localStorage.setItem('komarig_tl_layout_v3', mode);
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
  const internalDragActiveRef = useRef(false);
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
          const hydratedBuiltin = applySavedRigOverrides(builtin);
          if (builtin.id !== DEFAULT_PRESET_MODEL.id) {
            setModel(hydratedBuiltin);
          }
          if ((hydratedBuiltin.customPins?.length ?? 0) > 0) {
            setShowRigPins(true);
          }
          return;
        }
        const loaded = await loadHistoryModel(savedActiveId);
        if (cancelled) return;
        if (loaded) {
          const hydratedLoaded = applySavedRigOverrides(loaded);
          setModel(hydratedLoaded);
          if ((hydratedLoaded.customPins?.length ?? 0) > 0) {
            setShowRigPins(true);
          }
          showToast(t('toast.restoredModel', { name: hydratedLoaded.name }));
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
      // Always persist rig overrides (bones, landmarks, part meta) synchronously so HMR/F5/builtin presets NEVER lose work!
      const savedTs = saveRigOverridesSync(updatedModel);
      setRigSavedAt(savedTs);
      if (isBuiltinPresetId(updatedModel.id)) return;
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = window.setTimeout(async () => {
        try {
          await saveHistoryModel(updatedModel);
          await refreshHistoryLists();
          setRigSavedAt(Date.now());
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
    handleKeyPinChainToTimeline,
    handleResetPinChain,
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
    selectedPinId,
    rigTargetPartId,
    setSelectedPinId,
    setPlacingRigPin,
    setShowRigPins,
    setSelectedClipId,
    updateTimelineProject,
    schedulePersistModelEdit,
    onBeforePinMutate: pushRigEditUndo,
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
    handleApplyPaintedCanvas,
    handleSavePaintedPartToDisk,
    handleExpandModelCanvas,
    handleAddNewPartImage,
  } = useLiveSourceReload({
    activeModelId: model.id,
    activeModelCreatedWith: model.createdWith,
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

  const handleParamDragStart = useCallback((key: keyof RigParams) => {
    activeSliderDragRef.current = {
      key,
      initialParams: { ...paramsRef.current },
      initialPreview: { ...previewParamsRef.current },
      initialTimeline: timelineProjectRef.current,
      timelineMutated: false,
      cancelled: false,
    };
  }, [timelineProjectRef]);

  const handleParamDragEnd = useCallback((key: keyof RigParams) => {
    const drag = activeSliderDragRef.current;
    activeSliderDragRef.current = null;
    if (!drag || drag.cancelled) return;
    if (drag.timelineMutated) {
      if (timelineProjectRef.current !== drag.initialTimeline) {
        commitTimelineUndoSnapshot(drag.initialTimeline);
        paramUndoStackRef.current = [];
      }
      return;
    }
    const changed =
      paramsRef.current[key] !== drag.initialParams[key] ||
      previewParamsRef.current[key] !== drag.initialPreview[key];
    if (changed) {
      rigUndoCoalesceRef.current = null;
      paramUndoStackRef.current = [
        ...paramUndoStackRef.current.slice(-49),
        { kind: 'params', params: drag.initialParams, preview: drag.initialPreview },
      ];
    }
  }, [commitTimelineUndoSnapshot, timelineProjectRef]);

  const handleParamChange = useCallback(<K extends keyof RigParams>(key: K, value: RigParams[K]) => {
    // Ignore jitter after Ctrl+Z cancelled an active slider drag before mouse release
    if (activeSliderDragRef.current?.cancelled) return;

    lastUserActivityAtRef.current = performance.now() + 3000;
    autoSelectedExprRef.current = false;
    setIdleActCombo(null);

    if (workspaceTab === 'timeline') {
      // Preview-only by default: dragging a setting slider only previews live on stage
      // without polluting Base Pose (`params`). Commit to track via drag-drop or double-click.
      if (!autoCreateClip) {
        setPreviewParams((prev) => ({ ...prev, [key]: value }));
        return;
      }

      // Auto-Clip mode (explicitly enabled): edit selected clip or auto-create clip at playhead
      const isDraggingSlider = Boolean(activeSliderDragRef.current);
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
        if (activeSliderDragRef.current) activeSliderDragRef.current.timelineMutated = true;
        updateTimelineProject(
          (prev) => ({
            ...prev,
            tracks: prev.tracks.map((tr) => ({
              ...tr,
              clips: tr.clips.map((c) =>
                c.id === selectedClipId ? { ...c, params: { ...c.params, [key]: value } } : c
              ),
            })),
          }),
          { recordHistory: !isDraggingSlider }
        );
        if (playheadOutside && clipMid !== null) {
          timelineTimeRef.current = clipMid;
          setTimelineTime(clipMid);
        }
        return;
      }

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
        if (activeSliderDragRef.current) activeSliderDragRef.current.timelineMutated = true;
        updateTimelineProject(
          (prev) => ({
            ...prev,
            tracks: prev.tracks.map((tr) =>
              tr.id === targetTrackId ? { ...tr, clips: [...tr.clips, newClip] } : tr
            ),
          }),
          { recordHistory: !isDraggingSlider }
        );
        setSelectedClipId(newClip.id);
        const mid = Number(((newClip.startSec + newClip.endSec) * 0.5).toFixed(2));
        timelineTimeRef.current = mid;
        setTimelineTime(mid);
        return;
      }
    }

    setParams((prev) => ({ ...prev, [key]: value }));
  }, [workspaceTab, selectedClipId, autoCreateClip, updateTimelineProject, timelineProjectRef]);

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
    setPreviewParams({});
    paramUndoStackRef.current = [];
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
    if (!isTimelineContext || !timelinePlaying) {
      audioPlayerRef.current.stop();
      if (isTimelineContext) {
        setTimelineTime(timelineTimeRef.current);
      }
      return;
    }
    let rafId = 0;
    let lastTs = performance.now();

    const initProj = timelineProjectRef.current;
    if (!isTimelineRecordingRef.current) {
      if (initProj.workArea?.enabled) {
        const waStart = Math.max(0, Math.min(initProj.durationSec - 0.1, initProj.workArea.startSec));
        const waEnd = Math.max(waStart + 0.1, Math.min(initProj.durationSec, initProj.workArea.endSec));
        if (timelineTimeRef.current < waStart || timelineTimeRef.current >= waEnd - 0.01) {
          timelineTimeRef.current = waStart;
        }
      } else if (timelineTimeRef.current >= initProj.durationSec - 0.02) {
        timelineTimeRef.current = 0;
      }
    }

    if (audioTrackRef.current && !isTimelineRecordingRef.current) {
      audioPlayerRef.current.start(audioTrackRef.current.buffer, timelineTimeRef.current, false, audioConfigRef.current);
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
            audioPlayerRef.current.start(audioTrackRef.current.buffer, nextT, false, audioConfigRef.current);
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
      const ratio = Math.max(0, Math.min(1, nextT / safeDur));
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
    // NLE standard: manual playhead scrub / seek pauses active playback immediately
    if (timelinePlayingRef.current && !isTimelineRecordingRef.current) {
      timelinePlayingRef.current = false;
      audioPlayerRef.current.stop();
      setTimelinePlaying(false);
    }
    const clamped = Math.max(0, Math.min(timelineProjectRef.current.durationSec, tSec));
    timelineTimeRef.current = clamped;
    setTimelineTime(clamped);
    if (Object.keys(previewParamsRef.current).length > 0) {
      setPreviewParams({});
    }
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
  }, [getTimelineBase, refreshOnionSkinGhosts]);

  const [outputDirHandle, setOutputDirHandle] = useState<FileSystemDirectoryHandleLike | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadOutputDirectoryHandle().then((handle) => {
      if (!cancelled && handle) setOutputDirHandle(handle);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleExportPsd = useCallback(async () => {
    try {
      const blob = await exportPsdFromModel(model, { outputName: `${model.name}.psd` });
      let result = await savePsdBlob(blob, `${model.name}.psd`, null, outputDirHandle);
      if (!result.saved && outputDirHandle) {
        // Directory write failed (e.g. permission denied) — fall back to picker/download
        result = await savePsdBlob(blob, `${model.name}.psd`);
      }
      if (result.saved) {
        showToast(t('toast.psdExportSuccess', { name: model.name }));
      }
    } catch (err: any) {
      showToast(err?.message || t('toast.psdExportError'));
    }
  }, [model, outputDirHandle, showToast, t]);

  const handlePickOutputDirectory = useCallback(async () => {
    const handle = await pickOutputDirectory();
    if (!handle) return; // user cancelled or unsupported
    await saveOutputDirectoryHandle(handle);
    setOutputDirHandle(handle);
    showToast(t('toast.outputDirSet', { name: handle.name }));
  }, [showToast, t]);

  const handleClearOutputDirectory = useCallback(async () => {
    await clearOutputDirectoryHandle();
    setOutputDirHandle(null);
    showToast(t('toast.outputDirCleared'));
  }, [showToast, t]);

  const handleRecordTimeline = useCallback(async (mode: TimelineExportMode = 'video') => {
    if (isTimelineRecordingRef.current) {
      await finishTimelineRecording();
      return;
    }

    if (mode === 'psd') {
      await handleExportPsd();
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
        ? audioPlayerRef.current.start(audioTrackRef.current.buffer, 0, true, audioConfigRef.current)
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
  }, [exportFraming, exportResolution, finishTimelineRecording, getTimelineBase, handleExportPsd, handleTimelineSeek, model.name, seamlessLoopExport, settings.editLandmarks, showToast, t]);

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

  const handleOpenAudioTrimModal = useCallback(async (file: File) => {
    try {
      audioPlayerRef.current.stop();
      setTimelinePlaying(false);
      const loaded = await decodeAudioFile(file);
      setPendingAudioTrim({ file, loaded });
    } catch {
      showToast('Không thể giải mã file âm thanh này.');
    }
  }, [showToast]);

  const handleReopenAudioTrim = useCallback(() => {
    if (!audioTrackRef.current || !loadedAudioFileRef.current) return;
    audioPlayerRef.current.stop();
    setTimelinePlaying(false);
    setPendingAudioTrim({
      file: loadedAudioFileRef.current,
      loaded: audioTrackRef.current,
    });
  }, []);

  const clipPreviewRafRef = useRef<number | null>(null);

  const cancelClipPreviewScrub = useCallback(() => {
    if (clipPreviewRafRef.current !== null) {
      cancelAnimationFrame(clipPreviewRafRef.current);
      clipPreviewRafRef.current = null;
    }
  }, []);

  // 1-shot smooth live preview across a clip when editing Curve / Ease / Cubic-Bezier while paused
  const handlePreviewClipMotion = useCallback(
    (trackId: string, clipId: string) => {
      if (timelinePlaying) return;
      cancelClipPreviewScrub();
      const tr = timelineProjectRef.current.tracks.find((t) => t.id === trackId);
      const clip = tr?.clips.find((c) => c.id === clipId);
      if (!clip) return;
      const startT = Math.max(0, clip.startSec);
      const endT = Math.max(startT + 0.08, clip.endSec);
      const durMs = Math.max(240, Math.min(2200, (endT - startT) * 1000));
      const t0 = performance.now();

      const step = (now: number) => {
        const frac = Math.min(1, (now - t0) / durMs);
        const curSec = startT + (endT - startT) * frac;
        timelineTimeRef.current = curSec;
        if (!timelineParamsRef.current) timelineParamsRef.current = { ...DEFAULT_RIG_PARAMS };
        evaluateTimeline(
          timelineProjectRef.current,
          curSec,
          getTimelineBase(),
          timelineParamsRef.current
        );
        timelineVisibilityRef.current = evaluateTimelineVisibility(timelineProjectRef.current, curSec);
        timelineZOverridesRef.current = evaluateTimelineZOverrides(timelineProjectRef.current, curSec);
        timelinePinsRef.current = evaluateTimelinePins(
          timelineProjectRef.current,
          curSec,
          modelRef.current.customPins,
          timelinePinsPoolRef.current
        );
        if (playheadBarRef.current) {
          const pct = (curSec / Math.max(0.1, timelineProjectRef.current.durationSec)) * 100;
          playheadBarRef.current.style.left = `${Math.max(0, Math.min(100, pct))}%`;
        }
        if (timecodeTextRef.current) {
          timecodeTextRef.current.textContent = `${curSec.toFixed(2)}s`;
        }
        if (frac < 1) {
          clipPreviewRafRef.current = requestAnimationFrame(step);
        } else {
          clipPreviewRafRef.current = null;
          setTimelineTime(Number(curSec.toFixed(2)));
        }
      };
      clipPreviewRafRef.current = requestAnimationFrame(step);
    },
    [cancelClipPreviewScrub, getTimelineBase, timelinePlaying, timelineProjectRef]
  );

  useEffect(() => {
    if (timelinePlaying) cancelClipPreviewScrub();
  }, [timelinePlaying, cancelClipPreviewScrub]);

  useEffect(() => cancelClipPreviewScrub, [cancelClipPreviewScrub]);

  // Live audio volume/mute updates while Timeline audio is playing
  useEffect(() => {
    audioPlayerRef.current.updateLiveOptions({
      volume: audioConfig.volume,
      muted: audioConfig.muted,
    });
  }, [audioConfig.volume, audioConfig.muted]);

  const handleUpdateClipDeep = useCallback(
    (
      trackId: string,
      clipId: string,
      patch: Partial<TimelineClip>,
      opts?: { recordHistory?: boolean }
    ) => {
      updateTimelineProject(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((tr) =>
            tr.id !== trackId || tr.locked
              ? tr
              : {
                  ...tr,
                  clips: tr.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
                }
          ),
        }),
        opts
      );
    },
    [updateTimelineProject]
  );

  const handleUpdatePartDeep = useCallback(
    (partId: string, patch: Partial<RigPart>) => {
      pushRigEditUndo(`part:${partId}`);
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          parts: m.parts.map((p) => (p.id === partId ? { ...p, ...patch } : p)),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [pushRigEditUndo, schedulePersistModelEdit]
  );

  const handleAddWorkAreaToBatch = useCallback(() => {
    const proj = timelineProjectRef.current;
    const wa = proj.workArea;
    const startSec = wa?.enabled ? Math.max(0, wa.startSec) : 0;
    const endSec = wa?.enabled ? Math.min(proj.durationSec, wa.endSec) : proj.durationSec;
    const nextShot: BatchExportShot = {
      id: uid('shot'),
      name: `Shot ${batchShots.length + 1} (${startSec.toFixed(1)}s–${endSec.toFixed(1)}s)`,
      startSec,
      endSec: Math.max(startSec + 0.1, endSec),
      format: ffmpegStatus?.available ? 'ffmpeg-mp4' : 'png-seq',
    };
    setBatchShots((prev) => [...prev, nextShot]);
    showToast(`Đã thêm "${nextShot.name}" vào Hàng đợi xuất`);
  }, [batchShots.length, ffmpegStatus?.available, showToast, timelineProjectRef]);

  const handleConfirmAudioTrim = useCallback(
    (payload: AudioTrimConfirmPayload) => {
      const isNewFile = loadedAudioFileRef.current !== payload.trimmedFile;
      loadedAudioFileRef.current = payload.trimmedFile;
      setAudioTrack(payload.trimmedTrack);
      setPendingAudioTrim(null);
      if (isNewFile) {
        setAudioConfig({ startSec: 0, volume: 1, fadeInSec: 0, fadeOutSec: 0, muted: false });
      }
      if (payload.syncTimelineDuration) {
        const nextDur = Math.max(1, Math.min(120, Math.ceil(payload.trimmedTrack.durationSec * 2) / 2));
        updateTimelineProject((prev) => ({
          ...prev,
          durationSec: nextDur,
        }));
      }
      if (workspaceTab !== 'timeline') {
        setWorkspaceTab('timeline');
      }
      showToast(
        payload.isTrimmed
          ? `Đã cắt & nạp âm thanh (${payload.startSec.toFixed(1)}s–${payload.endSec.toFixed(1)}s · ${payload.trimmedTrack.durationSec.toFixed(1)}s)`
          : `Đã nạp âm thanh: ${payload.trimmedTrack.name} (${payload.trimmedTrack.durationSec.toFixed(1)}s)`
      );
    },
    [showToast, updateTimelineProject, workspaceTab]
  );

  const handleAutoPopFromAudio = useCallback(() => {
    if (!audioTrack) return;
    const audioOffset = Math.max(0, audioConfigRef.current.startSec);
    const maxAudioSpan = Math.max(0.1, timelineProject.durationSec - audioOffset);
    const hits = detectAudioPeaks(audioTrack.buffer, 0.48, 0.28, maxAudioSpan);
    if (hits.length === 0) {
      showToast('Không tìm thấy đỉnh âm thanh rõ rệt.');
      return;
    }
    const popClips = hits.map((sec) => createPopClip(Math.max(0, audioOffset + sec - 0.06)));
    updateTimelineProject((prev) => {
      const targetId = prev.tracks.find((tr) => tr.id === 'track_mouth')?.id || prev.tracks[0]?.id;
      return {
        ...prev,
        tracks: prev.tracks.map((tr) =>
          tr.id === targetId ? { ...tr, clips: [...tr.clips, ...popClips] } : tr
        ),
      };
    });
    showToast(`Đã tự rải ${popClips.length} clip Pop! khớp vị trí sóng âm`);
  }, [audioTrack, showToast, timelineProject.durationSec, updateTimelineProject]);

  const handleMultiBandAudioReactive = useCallback(async () => {
    if (!audioTrack) {
      showToast('Hãy nạp file Audio trước khi chạy Audio-Reactive 3 dải tần.');
      return;
    }
    try {
      const audioOffset = Math.max(0, audioConfigRef.current.startSec);
      const maxDur = timelineProjectRef.current.durationSec;
      const { tracks, totalClips } = await buildMultiBandReactiveTracks(audioTrack.buffer, {
        durationSec: Math.max(0.2, maxDur - audioOffset),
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
      const shiftedTracks =
        audioOffset > 0.005
          ? tracks.map((tr) => ({
              ...tr,
              clips: tr.clips.map((c) => ({
                ...c,
                startSec: Number(Math.min(maxDur - 0.08, c.startSec + audioOffset).toFixed(2)),
                endSec: Number(Math.min(maxDur, c.endSec + audioOffset).toFixed(2)),
              })),
            }))
          : tracks;
      const reactiveNames = new Set(['Audio: Bass Punch', 'Audio: Mid Accent', 'Audio: High Air']);
      updateTimelineProject((prev) => ({
        ...prev,
        tracks: [...prev.tracks.filter((tr) => !reactiveNames.has(tr.name)), ...shiftedTracks],
      }));
      showToast(`Audio-Reactive 3 dải tần: đã tạo ${shiftedTracks.length} track (${totalClips} clip khớp vị trí Audio)`);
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

  const handleChangePostFx = useCallback(
    (next: PostFxSettings) => {
      pushRigEditUndo('postFx');
      setSettings((s) => ({ ...s, postFx: next }));
    },
    [pushRigEditUndo]
  );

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
      pushRigEditUndo();
      setModel((prev) => {
        const next: AvatarModel = {
          ...prev,
          parts: prev.parts.map((p) => (p.id === partId ? { ...p, blendMode: mode } : p)),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [pushRigEditUndo, schedulePersistModelEdit]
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

  const handleRunLinter = useCallback(
    (source: 'timeline' | 'deliver' = 'deliver') => {
      const report = lintTimelineProject(
        timelineProjectRef.current,
        modelRef.current,
        getTimelineBase()
      );
      setLintReport(report);
      setLintReportSource(source);
      if (report.issues.length === 0) {
        showToast('Animation Linter: 0 lỗi, 0 cảnh báo — sẵn sàng xuất!');
      } else {
        showToast(
          `Animation Linter: ${report.errorCount} lỗi, ${report.warningCount} cảnh báo.`
        );
      }
    },
    [getTimelineBase, showToast]
  );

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
      ? { ...params, ...selectedClipObj.params, ...previewParams }
      : { ...params, ...previewParams };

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
      paramUndoStackRef.current = [];
      setPreviewParams((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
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
        showToast(`Đã cập nhật ${PARAM_META[key].short} vào clip đang chọn`);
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
      showToast(`Đã nhập ${PARAM_META[key].short} vào Track`);
    },
    [handleInsertPresetClips, selectedClipId, showToast, sidebarParams, updateTimelineProject]
  );

  const handleQuickInsertFromContext = useCallback(
    (kind: 'preset' | 'expr' | 'fx' | 'pose', id: string, timeSec: number, trackId?: string) => {
      const startSec = Math.max(0, Number(timeSec.toFixed(2)));
      let clip: TimelineClip | null = null;
      if (kind === 'pose') {
        const modified: Partial<RigParams> = {};
        for (const k of Object.keys(PARAM_META) as Array<keyof RigParams>) {
          const v = sidebarParams[k];
          if (v !== undefined && Math.abs(v - PARAM_META[k].defaultVal) > 0.005) {
            modified[k] = v;
          }
        }
        clip = {
          ...createEmptyClip(startSec, 0.8),
          label: 'Pose',
          params: Object.keys(modified).length > 0 ? modified : { angleX: sidebarParams.angleX },
        };
      } else if (kind === 'expr') {
        const exprMap: Record<string, { label: string; params: Partial<RigParams> }> = {
          blush: { label: 'Ngại', params: { cheekBlush: 0.85, eyeSmile: 0.55, angleZ: 6 } },
          wink: { label: 'Nháy mắt', params: { eyeLOpen: 0, eyeSmile: 0.65, mouthForm: 0.7 } },
          surprised: { label: 'Ngạc nhiên', params: { browY: 0.75, mouthOpenY: 0.72, eyeLOpen: 1, eyeROpen: 1 } },
          tsun: { label: 'Giận dỗi', params: { browY: -0.65, cheekBlush: 0.5, mouthForm: -0.45, angleX: -12 } },
          sleepy: { label: 'Buồn ngủ', params: { eyeLOpen: 0.35, eyeROpen: 0.35, angleY: -8, browY: -0.25 } },
        };
        const spec = exprMap[id];
        if (spec) {
          clip = { ...createEmptyClip(startSec, 0.9), label: spec.label, params: spec.params };
        }
      } else if (kind === 'preset') {
        if (id === 'nod') clip = createNodClip(startSec);
        else if (id === 'blink') clip = createBlinkClip(startSec);
        else if (id === 'bounce') clip = createHappyBounceClip(startSec);
      } else if (kind === 'fx') {
        const fxMap: Record<string, { label: string; params: Partial<RigParams> }> = {
          impact: { label: 'Impact FX', params: { fxImpact: 0.95, camShake: 0.7 } },
          rim: { label: 'Rim Light', params: { fxRimLight: 0.85 } },
          chromatic: { label: 'Chromatic', params: { fxChromatic: 0.75 } },
        };
        const spec = fxMap[id];
        if (spec) {
          clip = { ...createEmptyClip(startSec, 0.45), label: spec.label, params: spec.params };
        }
      }
      if (!clip) return;
      handleInsertPresetClips([clip], trackId);
      showToast(`Đã chèn "${clip.label}" tại ${startSec.toFixed(2)}s`);
    },
    [handleInsertPresetClips, showToast, sidebarParams]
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

  // Clear preview overrides & slider undo stack whenever timeline project mutates
  // (clip added via double-click/drop, clip deleted, or Timeline Undo/Redo) so no ghost preview leaks!
  useEffect(() => {
    if (Object.keys(previewParamsRef.current).length > 0) {
      setPreviewParams({});
    }
    paramUndoStackRef.current = [];
  }, [timelineProject]);

  // Clear preview overrides when starting Timeline playback
  useEffect(() => {
    if (timelinePlaying && Object.keys(previewParamsRef.current).length > 0) {
      setPreviewParams({});
    }
  }, [timelinePlaying]);

  // Global Ctrl+Z handler for active slider drags & unified Rig/Pin/Part/PostFX/Params undo
  useEffect(() => {
    const onGlobalCtrlZ = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlacingRigPin(false);
        return;
      }
      if (workspaceTabRef.current === 'paint') return;
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || targetEl?.isContentEditable) return;
      if (tag === 'INPUT') {
        const inputType = (targetEl as HTMLInputElement).type;
        if (inputType !== 'range' && inputType !== 'checkbox' && inputType !== 'radio' && inputType !== 'color' && inputType !== 'button') {
          return;
        }
      }
      const drag = activeSliderDragRef.current;
      if (drag && !drag.cancelled) {
        e.preventDefault();
        e.stopPropagation();
        drag.cancelled = true;
        setParams(drag.initialParams);
        setPreviewParams(drag.initialPreview);
        if (drag.timelineMutated) {
          setTimelineProject(drag.initialTimeline);
        }
        showToast('Đã hoàn tác về mức ban đầu trước khi kéo');
        return;
      }
      if (paramUndoStackRef.current.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        rigUndoCoalesceRef.current = null;
        const prevSnap = paramUndoStackRef.current[paramUndoStackRef.current.length - 1];
        paramUndoStackRef.current = paramUndoStackRef.current.slice(0, -1);
        if (prevSnap.kind === 'params') {
          setParams(prevSnap.params);
          setPreviewParams(prevSnap.preview);
        } else {
          setModel((m) => {
            const metaById = new Map(prevSnap.partMeta.map((pm) => [pm.id, pm]));
            const restored: AvatarModel = {
              ...m,
              customPins: prevSnap.customPins,
              landmarks: prevSnap.landmarks,
              parts: m.parts.map((p) => {
                const pm = metaById.get(p.id);
                if (!pm) return p;
                return {
                  ...p,
                  visible: pm.visible,
                  zIndex: pm.zIndex,
                  depth: pm.depth,
                  blendMode: pm.blendMode,
                  tint: pm.tint,
                  physicsScale: pm.physicsScale,
                };
              }),
            };
            schedulePersistModelEdit(restored);
            return restored;
          });
          setSettings((s) => ({ ...s, postFx: prevSnap.postFx }));
          showToast('Đã hoàn tác chỉnh sửa (Ctrl+Z)');
        }
      }
    };
    window.addEventListener('keydown', onGlobalCtrlZ, true);
    return () => window.removeEventListener('keydown', onGlobalCtrlZ, true);
  }, [schedulePersistModelEdit, setTimelineProject, showToast]);

  // Keyboard shortcuts for Timeline & Deliver workspaces (Space = Play/Pause, Arrows = Step, 0/Home; clip edit only in Timeline)
  useEffect(() => {
    if (!isTimelineContext) return;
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
      if (workspaceTab !== 'timeline') return;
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
      pushRigEditUndo(`tint:${partId}`);
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          parts: m.parts.map((p) => (p.id === partId ? { ...p, tint } : p)),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [pushRigEditUndo, schedulePersistModelEdit]
  );

  const handleTogglePartVisible = useCallback(
    (partId: string) => {
      pushRigEditUndo();
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          parts: m.parts.map((p) => (p.id === partId ? { ...p, visible: !p.visible } : p)),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [pushRigEditUndo, schedulePersistModelEdit]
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
      pushRigEditUndo();
      const meta = PART_ROLE_META[role];
      const nextPhysicsGroup: RigPart['physicsGroup'] =
        role === 'back_hair' ||
        role === 'twin_tail_l' ||
        role === 'twin_tail_r' ||
        role === 'skirt_back' ||
        role === 'skirt_front'
          ? 'hair_long'
          : role === 'front_hair' || role === 'sidelock_l' || role === 'sidelock_r'
            ? 'hair_front'
            : role === 'arm_l'
              ? 'arm_l'
              : role === 'arm_r'
                ? 'arm_r'
                : role === 'accessory'
                  ? 'accessory'
                  : role === 'body'
                    ? 'bust'
                    : 'none';
      const nextAnchorSide: RigPart['anchorSide'] =
        role === 'arm_l' || role === 'arm_r'
          ? 'inner'
          : role === 'back_hair' ||
              role === 'front_hair' ||
              role === 'twin_tail_l' ||
              role === 'twin_tail_r' ||
              role === 'sidelock_l' ||
              role === 'sidelock_r' ||
              role === 'skirt_front' ||
              role === 'skirt_back' ||
              role === 'accessory'
            ? 'top'
            : 'center';
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          parts: m.parts.map((p) => {
            if (p.id !== partId) return p;
            const b = p.bounds;
            const nextPivot =
              role === 'back_hair' || role === 'front_hair' || role === 'skirt_front' || role === 'skirt_back'
                ? { x: b.x + b.w * 0.5, y: b.y + b.h * 0.08 }
                : role === 'twin_tail_l' || role === 'sidelock_l'
                  ? { x: b.x + b.w * 0.65, y: b.y + b.h * 0.08 }
                  : role === 'twin_tail_r' || role === 'sidelock_r'
                    ? { x: b.x + b.w * 0.35, y: b.y + b.h * 0.08 }
                    : role === 'arm_l'
                      ? { x: b.x + b.w * 0.85, y: b.y + b.h * 0.12 }
                      : role === 'arm_r'
                        ? { x: b.x + b.w * 0.15, y: b.y + b.h * 0.12 }
                        : role === 'head_base' || role === 'body'
                          ? m.landmarks.headPivot
                          : { x: b.x + b.w * 0.5, y: b.y + b.h * 0.5 };
            return {
              ...p,
              role,
              depth: meta?.defaultDepth ?? p.depth,
              followHead: meta?.defaultFollowHead ?? p.followHead,
              physicsWeight: meta?.defaultPhysics ?? p.physicsWeight,
              physicsGroup: nextPhysicsGroup,
              anchorSide: nextAnchorSide,
              pivot: nextPivot,
            };
          }),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [pushRigEditUndo, schedulePersistModelEdit]
  );

  const handleMovePartZ = useCallback(
    (partId: string, dir: 'up' | 'down') => {
      pushRigEditUndo();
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
    [pushRigEditUndo, schedulePersistModelEdit]
  );

  const handleReorderPart = useCallback(
    (draggedPartId: string, targetPartId: string, position: 'before' | 'after') => {
      if (draggedPartId === targetPartId) return;
      pushRigEditUndo();
      setModel((m) => {
        const sortedDesc = [...m.parts].sort((a, b) => b.zIndex - a.zIndex);
        const dragged = sortedDesc.find((p) => p.id === draggedPartId);
        if (!dragged) return m;
        const remaining = sortedDesc.filter((p) => p.id !== draggedPartId);
        const targetIdx = remaining.findIndex((p) => p.id === targetPartId);
        if (targetIdx === -1) return m;
        const insertIdx = position === 'before' ? targetIdx : targetIdx + 1;
        const reordered = [...remaining];
        reordered.splice(insertIdx, 0, dragged);

        const zById = new Map<string, number>();
        for (const p of reordered) zById.set(p.id, p.zIndex);

        const above = insertIdx > 0 ? reordered[insertIdx - 1] : null;
        const below = insertIdx < reordered.length - 1 ? reordered[insertIdx + 1] : null;

        if (!above && below) {
          zById.set(dragged.id, (zById.get(below.id) ?? 10) + 5);
        } else if (above && !below) {
          const aboveZ = zById.get(above.id) ?? 10;
          if (aboveZ > 5) {
            zById.set(dragged.id, Math.max(1, aboveZ - 5));
          } else {
            zById.set(dragged.id, 1);
            for (let i = reordered.length - 2; i >= 0; i--) {
              const curId = reordered[i].id;
              const nextZ = zById.get(reordered[i + 1].id) ?? 1;
              if ((zById.get(curId) ?? 1) <= nextZ) {
                zById.set(curId, nextZ + 2);
              }
            }
          }
        } else if (above && below) {
          const aboveZ = zById.get(above.id) ?? 20;
          const belowZ = zById.get(below.id) ?? 10;
          if (aboveZ - belowZ >= 2) {
            zById.set(dragged.id, Math.round((aboveZ + belowZ) / 2));
          } else {
            zById.set(dragged.id, belowZ + 2);
            for (let i = insertIdx - 1; i >= 0; i--) {
              const curId = reordered[i].id;
              const nextZ = zById.get(reordered[i + 1].id) ?? 1;
              if ((zById.get(curId) ?? 1) <= nextZ) {
                zById.set(curId, nextZ + 2);
              }
            }
          }
        }

        const next: AvatarModel = {
          ...m,
          parts: m.parts.map((p) => ({
            ...p,
            zIndex: zById.get(p.id) ?? p.zIndex,
          })),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [schedulePersistModelEdit]
  );

  const handleLandmarksChange = useCallback(
    (nextLandmarks: AvatarLandmarks) => {
      pushRigEditUndo('landmarks');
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
    [pushRigEditUndo, schedulePersistModelEdit]
  );

  const handleAutoCalibrateLandmarks = useCallback(() => {
    const curr = modelRef.current;
    const { landmarks: nextLm, updatedCount } = autoCalibrateModelLandmarks(curr);
    pushRigEditUndo();
    setModel((m) => {
      const next: AvatarModel = {
        ...m,
        landmarks: nextLm,
        parts: m.parts.map((p) => {
          if (p.role === 'twin_tail_l') return { ...p, pivot: nextLm.hairRootL };
          if (p.role === 'twin_tail_r') return { ...p, pivot: nextLm.hairRootR };
          if (p.role === 'head_base' || p.role === 'body') return { ...p, pivot: nextLm.headPivot };
          return p;
        }),
      };
      schedulePersistModelEdit(next);
      return next;
    });
    showToast(`Đã tự động căn chuẩn ${updatedCount} khớp gốc (gồm Khớp Eo / Hip)`);
  }, [pushRigEditUndo, schedulePersistModelEdit, showToast]);

  const handleSmartAutoRigBones = useCallback(() => {
    const curr = modelRef.current;
    const { newPins, riggedPartNames } = generateSmartBoneChains(curr);
    if (newPins.length === 0) {
      showToast('Chưa tìm thấy tay/đuôi/phụ kiện mới chưa có xương — bạn có thể chọn "Đặt vào:" để nối thủ công');
      return;
    }
    pushRigEditUndo();
    setModel((m) => {
      const next: AvatarModel = {
        ...m,
        customPins: [...(m.customPins || []), ...newPins],
      };
      schedulePersistModelEdit(next);
      return next;
    });
    setShowRigPins(true);
    setSelectedPinId(newPins[0].id);
    showToast(
      `Đã tự tạo ${newPins.length} khớp xương cho ${riggedPartNames.length} bộ phận: ${riggedPartNames.slice(0, 3).join(', ')}${riggedPartNames.length > 3 ? '...' : ''}`
    );
  }, [pushRigEditUndo, schedulePersistModelEdit, showToast]);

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
        const hydrated = applySavedRigOverrides(loaded);
        applyModelToStage(hydrated);
        if ((hydrated.customPins?.length ?? 0) > 0) {
          setShowRigPins(true);
        }
        setHistoryOpen(false);
        showToast(t('toast.switchedModel', { name: hydrated.name }));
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
      const target = applySavedRigOverrides(getBuiltinPresetById(presetId) || DEFAULT_PRESET_MODEL);
      applyModelToStage(target);
      if ((target.customPins?.length ?? 0) > 0) {
        setShowRigPins(true);
      }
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
      if (
        file.type.startsWith('audio/') ||
        /\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(lower)
      ) {
        await handleOpenAudioTrimModal(file);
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
    [handleImportFile, handleOpenAudioTrimModal, refreshHistoryLists, showToast, t]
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

  const isExternalFileDrag = useCallback((dt: DataTransfer | null | undefined): boolean => {
    if (internalDragActiveRef.current || !dt) return false;
    const types = Array.from(dt.types || []);
    if (!types.includes('Files')) return false;
    if (
      types.some(
        (t) =>
          t.startsWith('application/x-komarig-') ||
          t === 'text/html' ||
          t === 'text/uri-list'
      )
    ) {
      return false;
    }
    return true;
  }, []);

  useEffect(() => {
    const onWindowDragStart = () => {
      internalDragActiveRef.current = true;
      dragDepthRef.current = 0;
      setIsStageDragOver(false);
    };
    const onWindowDropCapture = () => {
      dragDepthRef.current = 0;
      setIsStageDragOver(false);
      queueMicrotask(() => {
        internalDragActiveRef.current = false;
      });
    };
    const resetDragOverlay = () => {
      internalDragActiveRef.current = false;
      dragDepthRef.current = 0;
      setIsStageDragOver(false);
    };
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragDepthRef.current > 0) {
        resetDragOverlay();
      }
    };
    window.addEventListener('dragstart', onWindowDragStart, true);
    window.addEventListener('dragend', resetDragOverlay, true);
    window.addEventListener('drop', onWindowDropCapture, true);
    window.addEventListener('blur', resetDragOverlay);
    window.addEventListener('keydown', onWindowKeyDown);
    return () => {
      window.removeEventListener('dragstart', onWindowDragStart, true);
      window.removeEventListener('dragend', resetDragOverlay, true);
      window.removeEventListener('drop', onWindowDropCapture, true);
      window.removeEventListener('blur', resetDragOverlay);
      window.removeEventListener('keydown', onWindowKeyDown);
    };
  }, []);

  const handleWorkspaceDragEnter = (e: React.DragEvent) => {
    if (creatorOpen || historyOpen) return;
    if (!isExternalFileDrag(e.dataTransfer)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsStageDragOver(true);
  };

  const handleWorkspaceDragOver = (e: React.DragEvent) => {
    if (creatorOpen || historyOpen) return;
    if (!isExternalFileDrag(e.dataTransfer)) return;
    e.preventDefault();
  };

  const handleWorkspaceDragLeave = (e: React.DragEvent) => {
    if (creatorOpen || historyOpen) return;
    if (!isExternalFileDrag(e.dataTransfer)) return;
    e.preventDefault();
    if (!e.relatedTarget) {
      dragDepthRef.current = 0;
      setIsStageDragOver(false);
      return;
    }
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsStageDragOver(false);
    }
  };

  const handleWorkspaceDrop = async (e: React.DragEvent) => {
    if (creatorOpen || historyOpen) return;
    if (!isExternalFileDrag(e.dataTransfer)) {
      dragDepthRef.current = 0;
      setIsStageDragOver(false);
      return;
    }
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

  // Dynamic 3-column Dock Order & Resizable Splitter math (Studio & Classic Timeline)
  const isDeliverTab = workspaceTab === 'deliver';
  const isPaintTab = workspaceTab === 'paint';
  const isThreeColDesktop = !isDeliverTab && !isPaintTab && (workspaceTab === 'studio' || timelineLayout === 'classic');
  const [col0, col1, col2] = dock.columnOrder;
  const toolsOrder = dock.columnOrder.indexOf('tools') * 2;
  const stageOrder = dock.columnOrder.indexOf('stage') * 2;
  const paramsOrder = dock.columnOrder.indexOf('params') * 2;

  const isPanelCollapsed = (id: WorkspacePanelId) =>
    (id === 'tools' && (dock.collapsedTools || isNarrowTwoPanel || dock.leftTabs.length === 0)) ||
    (id === 'params' && !isNarrowTwoPanel && (dock.collapsedParams || dock.rightTabs.length === 0));

  const TAB_LABELS: Record<DockToolTabId, string> = {
    parts: workspaceTab === 'timeline' ? 'Công cụ' : 'Bộ phận',
    params: 'Tham số',
    inspector: 'Tinh chỉnh sâu',
    anime: 'Anime Lab',
  };

  const selectedClipEntryForInspector = useMemo(() => {
    if (!selectedClipId) return null;
    for (const tr of timelineProject.tracks) {
      const found = tr.clips.find((c) => c.id === selectedClipId);
      if (found) return { trackId: tr.id, clip: found };
    }
    return null;
  }, [selectedClipId, timelineProject.tracks]);

  const allClipsForInspector = useMemo(
    () =>
      timelineProject.tracks.flatMap((tr) =>
        tr.clips.map((clip) => ({ trackId: tr.id, trackName: tr.name, clip }))
      ),
    [timelineProject.tracks]
  );

  const selectedPartForInspector = useMemo(
    () =>
      (selectedPartId ? model.parts.find((p) => p.id === selectedPartId) : null) ??
      model.parts[0] ??
      null,
    [selectedPartId, model.parts]
  );

  const selectedPinForInspector = useMemo(
    () => (selectedPinId ? (model.customPins || []).find((p) => p.id === selectedPinId) ?? null : null),
    [model.customPins, selectedPinId]
  );

  const handleTabDragStart = (tabId: DockToolTabId, e: React.DragEvent) => {
    e.stopPropagation();
    e.dataTransfer.setData(DOCK_TAB_MIME, tabId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingDockTab(tabId);
  };

  const handleGroupTabDrop = (targetSide: 'left' | 'right', e: React.DragEvent): boolean => {
    const draggedTab = (draggingDockTab || e.dataTransfer.getData(DOCK_TAB_MIME)) as DockToolTabId | '';
    setDraggingDockTab(null);
    if (!draggedTab) return false;
    e.preventDefault();
    e.stopPropagation();
    moveTabToGroup(draggedTab, targetSide);
    setDockHoverZone(null);
    return true;
  };

  const renderTabGroupStrip = (
    side: 'left' | 'right',
    tabs: DockToolTabId[],
    activeTab: DockToolTabId
  ) => (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DOCK_TAB_MIME)) {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
        }
      }}
      onDrop={(e) => {
        handleGroupTabDrop(side, e);
      }}
      className="hidden lg:flex h-[28px] shrink-0 items-center justify-between gap-1 px-1.5 bg-[#F1EDE5] border-b border-[#E4DFD5] select-none"
    >
      <div className="flex items-center gap-0.5 min-w-0 overflow-x-auto no-scrollbar">
        {tabs.map((tabId) => {
          const isAct = tabId === activeTab;
          return (
            <button
              key={tabId}
              type="button"
              draggable
              onDragStart={(e) => handleTabDragStart(tabId, e)}
              onDragEnd={() => setDraggingDockTab(null)}
              onClick={() => setActiveGroupTab(side, tabId)}
              title={`${TAB_LABELS[tabId]} — Kéo tab này thả sang bảng kia để gộp nhóm kiểu After Effects`}
              className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap transition cursor-grab active:cursor-grabbing ${
                isAct
                  ? 'bg-white text-[#254EDB] shadow-xs border border-[#DFD9CE]'
                  : 'text-[#6D675F] hover:text-[#1A1917] hover:bg-white/60'
              }`}
            >
              {TAB_LABELS[tabId]}
            </button>
          );
        })}
      </div>
      {isThreeColDesktop && !isNarrowTwoPanel && (
        <button
          type="button"
          onClick={() => toggleCollapse(side === 'left' ? 'tools' : 'params')}
          title="Thu gọn bảng này"
          className="p-0.5 rounded hover:bg-white/80 text-[#7A746C] hover:text-[#1A1917] transition cursor-pointer shrink-0"
        >
          {side === 'left' ? (
            <PanelLeftClose className="w-3 h-3" />
          ) : (
            <PanelRightClose className="w-3 h-3" />
          )}
        </button>
      )}
    </div>
  );

  const renderToolTabContent = (tabId: DockToolTabId) => {
    if (tabId === 'anime') {
      return (
        <AnimeLabPanel
          postFx={settings.postFx ?? DEFAULT_POST_FX}
          onChangePostFx={handleChangePostFx}
          className="flex flex-1 min-h-0 w-full bg-[#FAF8F4] flex-col"
        />
      );
    }
    if (tabId === 'inspector') {
      return (
        <DeepInspectorPanel
          selectedClip={selectedClipEntryForInspector}
          selectedPart={selectedPartForInspector}
          selectedPin={selectedPinForInspector}
          parts={model.parts}
          pins={model.customPins ?? []}
          allClips={allClipsForInspector}
          timelineDurationSec={timelineProject.durationSec}
          audioName={audioTrack?.name ?? null}
          audioDurationSec={audioTrack?.durationSec ?? 0}
          audioConfig={audioConfig}
          onSelectPart={setSelectedPartId}
          onSelectPin={(id) => {
            setSelectedPinId(id);
            if (id) setShowRigPins(true);
          }}
          onSelectClip={setSelectedClipId}
          onPreviewClip={handlePreviewClipMotion}
          onPushClipUndo={pushTimelineUndoSnapshot}
          onUpdateClip={handleUpdateClipDeep}
          onUpdatePart={handleUpdatePartDeep}
          onUpdatePin={handleUpdateRigPin}
          editLandmarks={settings.editLandmarks}
          onToggleEditLandmarks={() => toggleSetting('editLandmarks')}
          onAutoCalibrateLandmarks={handleAutoCalibrateLandmarks}
          onSmartAutoRigBones={handleSmartAutoRigBones}
          showRigPins={showRigPins}
          placingRigPin={placingRigPin}
          rigTargetPartId={rigTargetPartId}
          onChangeRigTargetPartId={setRigTargetPartId}
          rigPinDragMode={rigPinDragMode}
          onChangeRigPinDragMode={setRigPinDragMode}
          rigSavedAt={rigSavedAt}
          onToggleShowRigPins={() => setShowRigPins((v) => !v)}
          onTogglePlacingRigPin={() => {
            setPlacingRigPin((v) => {
              const next = !v;
              if (next) setShowRigPins(true);
              return next;
            });
          }}
          onDeletePin={handleDeleteRigPin}
          onMirrorDuplicatePin={handleMirrorDuplicatePin}
          onKeyPinToTimeline={handleKeyPinToTimeline}
          onKeyPinChainToTimeline={handleKeyPinChainToTimeline}
          onResetPinChain={handleResetPinChain}
          onUpdateAudioConfig={(patch) => setAudioConfig((prev) => ({ ...prev, ...patch }))}
          onReopenAudioTrim={handleReopenAudioTrim}
          className="flex flex-1 min-h-0 w-full bg-[#FAF8F4] flex-col"
        />
      );
    }
    if (tabId === 'params') {
      return (
        <ParamSidebar
          className="flex flex-1 min-h-0 w-full bg-[#FAF8F4] flex-col"
          params={sidebarParams}
          liveParams={liveParams}
          onParamChange={handleParamChange}
          onParamDragStart={handleParamDragStart}
          onParamDragEnd={handleParamDragEnd}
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
        />
      );
    }
    return workspaceTab === 'timeline' ? (
      <TimelineSidebar
        className="flex flex-1 min-h-0 w-full bg-[#FAF8F4] flex-col"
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
        rigTargetPartId={rigTargetPartId}
        onChangeRigTargetPartId={setRigTargetPartId}
        rigPinDragMode={rigPinDragMode}
        onChangeRigPinDragMode={setRigPinDragMode}
        onMirrorDuplicatePin={handleMirrorDuplicatePin}
        onKeyPinToTimeline={handleKeyPinToTimeline}
        onKeyPinChainToTimeline={handleKeyPinChainToTimeline}
        onResetPinChain={handleResetPinChain}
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
            selectedPartId={selectedPartId}
            hasApiKey={hasApiKey}
            onTogglePartVisible={handleTogglePartVisible}
            onUpdatePartTint={handleUpdatePartTint}
            onChangePartBlendMode={handleChangePartBlendMode}
            onMovePartZ={handleMovePartZ}
            onReorderPart={handleReorderPart}
            onHighlightPart={setHighlightedPartId}
            onSelectPart={setSelectedPartId}
            onRegeneratePart={handleRegeneratePart}
            onOpenCreator={() => {
              setSelectedDraftForCreator(null);
              setCreatorOpen(true);
            }}
            onSelectHistoryRecord={handleSelectHistoryRecord}
            onDeleteHistoryRecord={handleDeleteHistoryRecord}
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
        className="flex flex-1 min-h-0 w-full bg-[#FAF8F4] flex-col"
        model={model}
        historyRecords={historyRecords}
        loadingRecordId={loadingRecordId}
        highlightedPartId={highlightedPartId}
        selectedPartId={selectedPartId}
        hasApiKey={hasApiKey}
        onTogglePartVisible={handleTogglePartVisible}
        onUpdatePartTint={handleUpdatePartTint}
        onChangePartBlendMode={handleChangePartBlendMode}
        onMovePartZ={handleMovePartZ}
        onReorderPart={handleReorderPart}
        onHighlightPart={setHighlightedPartId}
        onSelectPart={setSelectedPartId}
        onRegeneratePart={handleRegeneratePart}
        onOpenCreator={() => {
          setSelectedDraftForCreator(null);
          setCreatorOpen(true);
        }}
        onSelectHistoryRecord={handleSelectHistoryRecord}
        onDeleteHistoryRecord={handleDeleteHistoryRecord}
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
    );
  };

  const splitter01Kind: SplitterKind | null =
    col0 !== 'stage' && !isPanelCollapsed(col0)
      ? { type: col0, sign: 1 }
      : col1 !== 'stage' && !isPanelCollapsed(col1)
        ? { type: col1, sign: -1 }
        : null;

  const splitter12Kind: SplitterKind | null =
    col2 !== 'stage' && !isPanelCollapsed(col2)
      ? { type: col2, sign: -1 }
      : col1 !== 'stage' && !isPanelCollapsed(col1)
        ? { type: col1, sign: 1 }
        : null;

  const handleDockDragStart = (panelId: WorkspacePanelId, e: React.DragEvent) => {
    e.dataTransfer.setData(DOCK_PANEL_MIME, panelId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingDockPanel(panelId);
    setDockHoverZone(null);
  };

  const handleDockDragOver = (targetId: WorkspacePanelId, e: React.DragEvent) => {
    if (!draggingDockPanel && !e.dataTransfer.types.includes(DOCK_PANEL_MIME)) return;
    if (draggingDockPanel === targetId) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (dockHoverZone !== targetId) setDockHoverZone(targetId);
  };

  const handleDockDrop = (targetId: WorkspacePanelId, e: React.DragEvent) => {
    const dragged = (draggingDockPanel ||
      e.dataTransfer.getData(DOCK_PANEL_MIME)) as WorkspacePanelId | '';
    setDraggingDockPanel(null);
    setDockHoverZone(null);
    if (!dragged || dragged === targetId) return;
    e.preventDefault();
    e.stopPropagation();
    if (workspaceTab === 'timeline' && timelineLayout !== 'classic') {
      if ((dragged === 'tools' && targetId === 'params') || (dragged === 'params' && targetId === 'tools')) {
        togglePortraitSwapTop();
      } else if (targetId === 'stage' || dragged === 'stage') {
        handleChangeTimelineLayout(
          timelineLayout === 'portrait-right' ? 'portrait-left' : 'portrait-right'
        );
      }
      return;
    }
    swapColumns(dragged, targetId);
  };

  const handleDockDragEnd = () => {
    setDraggingDockPanel(null);
    setDockHoverZone(null);
  };

  const renderDockHeader = (
    panelId: WorkspacePanelId,
    title: string,
    collapsible?: 'tools' | 'params'
  ) => (
    <div
      draggable
      onDragStart={(e) => handleDockDragStart(panelId, e)}
      onDragEnd={handleDockDragEnd}
      title="Kéo thanh này thả sang vùng khác để đổi vị trí"
      className="hidden lg:flex h-[28px] shrink-0 items-center justify-between px-2.5 bg-[#F1EDE5] border-b border-[#E4DFD5] text-[10px] font-semibold tracking-wide uppercase text-[#767067] hover:text-[#1A1917] hover:bg-[#EAE5DC] cursor-grab active:cursor-grabbing select-none transition-colors"
    >
      <div className="flex items-center gap-1 min-w-0">
        <GripHorizontal className="w-3 h-3 text-[#A29B90] shrink-0" />
        <span className="truncate">{title}</span>
      </div>
      {collapsible && isThreeColDesktop && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleCollapse(collapsible);
          }}
          title="Thu gọn vùng này"
          className="p-0.5 rounded hover:bg-white/80 text-[#7A746C] hover:text-[#1A1917] transition cursor-pointer"
        >
          {collapsible === 'tools' ? (
            <PanelLeftClose className="w-3 h-3" />
          ) : (
            <PanelRightClose className="w-3 h-3" />
          )}
        </button>
      )}
    </div>
  );

  const renderDockDropOverlay = (targetId: WorkspacePanelId, label: string) =>
    draggingDockPanel && draggingDockPanel !== targetId && dockHoverZone === targetId ? (
      <div className="pointer-events-none absolute inset-1.5 z-40 rounded-xl border-2 border-dashed border-[#254EDB] bg-[#EEF2FD]/85 backdrop-blur-[1px] flex items-center justify-center shadow-lg">
        <span className="rounded-full bg-[#254EDB] px-3 py-1 text-[11px] font-semibold text-white shadow-sm">
          Thả để đổi vị trí với {label}
        </span>
      </div>
    ) : null;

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
      <header className="h-[48px] sm:h-[52px] shrink-0 bg-white border-b border-[#E4DFD5] px-2 sm:px-3 flex items-center justify-between gap-1.5 z-40 min-w-0 overflow-visible">
        {/* Left: Brand Identity & GitHub Open-Source Link */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#254EDB] text-white flex items-center justify-center shadow-xs">
              <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-[13.5px] sm:text-[14px] font-bold tracking-tight text-[#1A1917] leading-none">
                  KomaRig
                </h1>
                <span className="hidden 2xl:inline-block rounded bg-[#254EDB]/10 border border-[#254EDB]/20 px-1.5 py-0.5 font-mono-num text-[9.5px] font-semibold text-[#254EDB]">
                  ATELIER
                </span>
              </div>
            </div>
          </div>

          <div className="h-5 w-[1px] bg-[#E5E0D6] shrink-0 hidden sm:block" />

          <a
            href="https://github.com/haskaomni/koma-rig"
            target="_blank"
            rel="noopener noreferrer"
            title={t('app.githubTitle')}
            className="hidden 2xl:inline-flex items-center gap-1.5 rounded-lg border border-[#E2DDD3] bg-[#FAF8F4] hover:border-[#1A1917]/35 hover:bg-white hover:text-[#1A1917] px-2 py-1.5 text-[11.5px] font-medium text-[#4C4843] transition shrink-0"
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

        {/* Center: Compact Grouped Stage & Backdrop Popover (saves ~300px so Studio/Timeline never clip even at 150% zoom) */}
        {workspaceTab !== 'paint' && (
          <div className="relative hidden lg:block shrink-0" ref={stageMenuRef}>
            {(() => {
              const activeCount = stageToggleButtons.filter((b) => settings[b.key]).length;
              const curSwatch = STAGE_SWATCHES.find((sw) => sw.id === settings.background) ?? STAGE_SWATCHES[0];
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setLayoutMenuOpen(false);
                      setFileMenuOpen(false);
                      setLangMenuOpen(false);
                      setStageMenuOpen((v) => !v);
                    }}
                    title="Tùy chọn Sân khấu (Auto, Track, Blink, Breath, Physics, Mesh, Pins & Nền)"
                    className={`h-8 inline-flex items-center gap-1.5 rounded-lg border px-2 text-[11px] font-medium whitespace-nowrap leading-none transition cursor-pointer ${
                      stageMenuOpen
                        ? 'border-[#254EDB] bg-[#EEF2FD] text-[#254EDB]'
                        : 'border-[#E2DDD3] bg-[#FAF8F4] hover:border-[#254EDB]/40 text-[#3B3834]'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: curSwatch.color, border: `1px solid ${curSwatch.ring}` }}
                    />
                    <span className="hidden xl:inline">Sân khấu</span>
                    <span className="font-mono-num text-[10px] opacity-80">{activeCount}/{stageToggleButtons.length}</span>
                    <ChevronDown className="w-3 h-3 opacity-70 shrink-0" />
                  </button>
                  {stageMenuOpen && (
                    <div className="absolute left-0 mt-1.5 w-[248px] rounded-xl border border-[#DFD9CE] bg-white p-2 shadow-2xl z-50 space-y-2 text-left">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8C867C] px-1">
                        Hiển thị &amp; Tương tác Stage
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {stageToggleButtons.map((btn) => {
                          const Icon = btn.icon;
                          const active = settings[btn.key];
                          const isWarmToggle = btn.key === 'editLandmarks' || btn.key === 'showMesh';
                          return (
                            <button
                              key={btn.key}
                              type="button"
                              onClick={() => toggleSetting(btn.key)}
                              className={`h-7 flex items-center gap-1.5 rounded-md px-2 text-[11px] font-medium transition cursor-pointer ${
                                active
                                  ? isWarmToggle
                                    ? 'bg-[#E85D2A] text-white'
                                    : 'bg-[#254EDB] text-white'
                                  : 'bg-[#FAF8F4] border border-[#E4DFD5] text-[#4C4843] hover:border-[#254EDB]/50'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{btn.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="pt-1.5 border-t border-[#ECE7DE] space-y-1">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8C867C] px-1">
                          Rig Pin Bộ phận ({model.customPins?.length ?? 0})
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setShowRigPins((v) => !v);
                              setStageMenuOpen(false);
                            }}
                            title="Hiện/ẩn các điểm Rig Pin gắn trên từng bộ phận"
                            className={`h-7 flex items-center gap-1.5 rounded-md px-2 text-[11px] font-medium transition cursor-pointer ${
                              showRigPins
                                ? 'bg-[#254EDB] text-white'
                                : 'bg-[#FAF8F4] border border-[#E4DFD5] text-[#4C4843] hover:border-[#254EDB]/50'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{showRigPins ? 'Đang hiện Pin' : 'Hiện Part Pin'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPlacingRigPin((v) => {
                                const next = !v;
                                if (next) setShowRigPins(true);
                                return next;
                              });
                              setStageMenuOpen(false);
                            }}
                            title="Click để đặt Rig Pin mới trực tiếp lên bộ phận trên nhân vật"
                            className={`h-7 flex items-center gap-1.5 rounded-md px-2 text-[11px] font-medium transition cursor-pointer ${
                              placingRigPin
                                ? 'bg-[#E85D2A] text-white'
                                : 'bg-[#FAF8F4] border border-[#E4DFD5] text-[#4C4843] hover:border-[#E85D2A]/50'
                            }`}
                          >
                            <Crosshair className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{placingRigPin ? 'Đang đặt...' : '+ Đặt Pin mới'}</span>
                          </button>
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-[#ECE7DE] flex items-center justify-between px-1">
                        <span className="text-[10.5px] font-medium text-[#7A746C]">
                          {t('stage.backdropLabel')}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {STAGE_SWATCHES.map((sw) => {
                            const selected = settings.background === sw.id;
                            return (
                              <button
                                key={sw.id}
                                type="button"
                                title={getStageBgLabel(sw.id)}
                                onClick={() => setSettings((s) => ({ ...s, background: sw.id }))}
                                className={`w-4.5 h-4.5 rounded-full transition cursor-pointer ${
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
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* Right: Workspace Tab Switcher, Telemetry, Language Switcher, History, Import/Export, Settings & Create CTA */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Studio | Timeline | Deliver (Xuất) Mode Switcher */}
          <div className="h-8 inline-flex items-center gap-0.5 rounded-lg border border-[#DFD9CE] bg-[#F5F2EB] p-0.5">
            <button
              type="button"
              title="Không gian Rigging & Bộ phận"
              onClick={() => {
                setTimelinePlaying(false);
                setWorkspaceTab('studio');
              }}
              className={`h-7 inline-flex items-center justify-center gap-1 rounded-md px-2 text-[11px] font-semibold leading-none transition cursor-pointer ${
                workspaceTab === 'studio'
                  ? 'bg-[#0D9488] text-white shadow-xs'
                  : 'text-[#6D675F] hover:text-[#1A1917]'
              }`}
            >
              <Sliders className="w-3 h-3 shrink-0" />
              <span>Studio</span>
            </button>
            <button
              type="button"
              title="Dựng hoạt ảnh Timeline NLE"
              onClick={() => {
                setActiveMotion(null);
                setWorkspaceTab('timeline');
              }}
              className={`h-7 inline-flex items-center justify-center gap-1 rounded-md px-2 text-[11px] font-semibold leading-none transition cursor-pointer ${
                workspaceTab === 'timeline'
                  ? 'bg-[#254EDB] text-white shadow-xs'
                  : 'text-[#6D675F] hover:text-[#1A1917]'
              }`}
            >
              <Film className="w-3 h-3 shrink-0" />
              <span>Timeline</span>
            </button>
            <button
              type="button"
              title="Vẽ bù & vá lỗi tách lớp AI trực tiếp trên từng Part (áp dụng tức thì vào Rig)"
              onClick={() => {
                setTimelinePlaying(false);
                setActiveMotion(null);
                setWorkspaceTab('paint');
              }}
              className={`h-7 inline-flex items-center justify-center gap-1 rounded-md px-2 text-[11px] font-semibold leading-none transition cursor-pointer ${
                workspaceTab === 'paint'
                  ? 'bg-[#7C3AED] text-white shadow-xs'
                  : 'text-[#6D675F] hover:text-[#1A1917]'
              }`}
            >
              <Paintbrush className="w-3 h-3 shrink-0" />
              <span>Vẽ bù</span>
            </button>
            <button
              type="button"
              title="Hậu kỳ (Bake Physics, Linter, Seed) & Xuất hàng loạt chuẩn DaVinci"
              onClick={() => {
                setActiveMotion(null);
                setWorkspaceTab('deliver');
              }}
              className={`h-7 inline-flex items-center justify-center gap-1 rounded-md px-2 text-[11px] font-semibold leading-none transition cursor-pointer ${
                workspaceTab === 'deliver'
                  ? 'bg-[#E85D2A] text-white shadow-xs'
                  : 'text-[#6D675F] hover:text-[#1A1917]'
              }`}
            >
              <Rocket className="w-3 h-3 shrink-0" />
              <span>Xuất</span>
            </button>
          </div>

          {/* 1-Click Dark Studio / Light Atelier Theme Toggle */}
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            title={theme === 'dark' ? 'Chuyển sang giao diện Sáng (Light Atelier)' : 'Chuyển sang giao diện Tối (Dark Studio)'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2DDD3] bg-[#FAF8F4] hover:border-[#254EDB]/40 hover:text-[#254EDB] text-[#3B3834] transition cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          {/* Help & Shortcuts Modal Trigger */}
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            title="Phím tắt & Hướng dẫn thao tác (?)"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2DDD3] bg-[#FAF8F4] hover:border-[#254EDB]/40 hover:text-[#254EDB] text-[#3B3834] transition cursor-pointer shrink-0"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>

          {/* Workspace Dock & Auto-Fit Layout Menu (Desktop lg+) */}
          <div className="relative hidden lg:block" ref={layoutMenuRef}>
            <button
              type="button"
              onClick={() => {
                setFileMenuOpen(false);
                setLangMenuOpen(false);
                setLayoutMenuOpen((v) => !v);
              }}
              title="Bố cục không gian làm việc (kéo thả vùng, tự căn chỉnh, đặt lại)"
              className={`h-8 inline-flex items-center justify-center gap-1 rounded-lg border px-2 text-[11px] font-medium whitespace-nowrap leading-none transition cursor-pointer ${
                layoutMenuOpen
                  ? 'border-[#254EDB] bg-[#254EDB]/10 text-[#254EDB]'
                  : 'border-[#E2DDD3] bg-[#FAF8F4] hover:border-[#254EDB]/40 hover:text-[#254EDB] text-[#3B3834]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">Bố cục</span>
            </button>
            {layoutMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-60 rounded-xl border border-[#DFD9CE] bg-white p-1.5 shadow-xl z-50 text-left space-y-0.5">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#8C867C]">
                  Bố cục Workspace
                </div>
                <button
                  type="button"
                  onClick={() => {
                    autoFitLayout();
                    setLayoutMenuOpen(false);
                    showToast('Đã tự căn chỉnh kích thước các vùng theo màn hình');
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#1A1917] hover:bg-[#EEF2FD] hover:text-[#254EDB] transition cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Tự căn chỉnh theo màn hình</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (workspaceTab === 'timeline' && timelineLayout !== 'classic') {
                      togglePortraitSwapTop();
                    } else {
                      swapSidebars();
                    }
                    setLayoutMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#1A1917] hover:bg-[#EEF2FD] hover:text-[#254EDB] transition cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                  <span>Hoán đổi cột Trái ↔ Phải</span>
                </button>
                {(workspaceTab === 'studio' || timelineLayout === 'classic') && (
                  <button
                    type="button"
                    onClick={() => {
                      toggleStageFocus();
                      setLayoutMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#1A1917] hover:bg-[#EEF2FD] hover:text-[#254EDB] transition cursor-pointer"
                  >
                    {dock.collapsedTools && dock.collapsedParams ? (
                      <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <PanelLeftClose className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {dock.collapsedTools && dock.collapsedParams
                        ? 'Mở lại 2 bảng bên'
                        : 'Tập trung Sân khấu (Thu gọn 2 bên)'}
                    </span>
                  </button>
                )}
                {workspaceTab === 'timeline' && (
                  <>
                    <div className="my-1 border-t border-[#ECE7DE]" />
                    <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#8C867C]">
                      Vị trí Timeline
                    </div>
                    <div className="grid grid-cols-3 gap-1 px-1.5 py-1">
                      {(
                        [
                          { id: 'classic', label: 'Dưới' },
                          { id: 'portrait-right', label: 'Trái' },
                          { id: 'portrait-left', label: 'Phải' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            handleChangeTimelineLayout(opt.id);
                            setLayoutMenuOpen(false);
                          }}
                          className={`rounded-md py-1 text-[11px] font-semibold border transition cursor-pointer ${
                            timelineLayout === opt.id
                              ? 'border-[#254EDB] bg-[#EEF2FD] text-[#254EDB]'
                              : 'border-[#E2DDD3] bg-[#FAF8F4] text-[#4C4843] hover:border-[#254EDB]/40'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <div className="my-1 border-t border-[#ECE7DE]" />
                <button
                  type="button"
                  onClick={() => {
                    resetLayout();
                    if (workspaceTab === 'timeline') handleChangeTimelineLayout('portrait-right');
                    setLayoutMenuOpen(false);
                    showToast('Đã khôi phục bố cục mặc định');
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#5C5750] hover:bg-[#F4F1EA] hover:text-[#1A1917] transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Đặt lại bố cục mặc định</span>
                </button>
                <p className="px-2 pt-1 text-[10px] text-[#8C867C] leading-snug">
                  Mẹo: Kéo thanh tiêu đề từng vùng để đổi vị trí · Double-click rãnh chia để tự căn chỉnh.
                </p>
              </div>
            )}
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
                  onClick={() => {
                    setFileMenuOpen(false);
                    void handleExportPsd();
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#2A2825] hover:bg-[#F5F2EB] transition cursor-pointer"
                >
                  <FileImage className="w-3.5 h-3.5 shrink-0 text-[#5C5750]" />
                  <div className="min-w-0">
                    <div className="truncate">{t('file.exportPsd')}</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    void handlePickOutputDirectory();
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#2A2825] hover:bg-[#F5F2EB] transition cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#5C5750]" />
                  <div className="min-w-0">
                    <div className="truncate">
                      {outputDirHandle
                        ? t('file.outputDirLabel', { name: outputDirHandle.name })
                        : t('file.chooseOutputDir')}
                    </div>
                  </div>
                </button>
                {outputDirHandle && (
                  <button
                    type="button"
                    onClick={() => {
                      setFileMenuOpen(false);
                      void handleClearOutputDirectory();
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#8C867C] hover:bg-[#F5F2EB] transition cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#8C867C]" />
                    <div className="min-w-0">
                      <div className="truncate">{t('file.clearOutputDir')}</div>
                    </div>
                  </button>
                )}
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

      {/* MAIN WORKSPACE: Top Dockable Row + Decoupled 100% Full-Width Bottom Timeline */}
      <div
        ref={workspaceContainerRef}
        className="flex-1 flex flex-col min-h-0 overflow-hidden"
        style={
          {
            '--ws-tools-w': `${dock.toolsWidthPx}px`,
            '--ws-params-w': `${dock.paramsWidthPx}px`,
            '--ws-sub-left-w': `${dock.portraitSubLeftPx}px`,
            '--ws-tl-h': `${dock.timelineHeightPx}px`,
            '--ws-tl-split': `${dock.timelineSplitPct}%`,
          } as React.CSSProperties
        }
      >
        <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* DELIVER TAB LEFT SETTINGS COLUMN (Persistent Stage stays mounted at center!) */}
        {isDeliverTab && (
          <DeliverWorkspace
            section="left"
            durationSec={timelineProject.durationSec}
            projectSeed={timelineProject.seed ?? 42}
            onChangeSeed={(seed) => updateTimelineProject((prev) => ({ ...prev, seed }))}
            exportFraming={exportFraming}
            onChangeExportFraming={handleChangeExportFraming}
            exportResolution={exportResolution}
            onChangeExportResolution={handleChangeExportResolution}
            showSafeFrame={showSafeFrame}
            onToggleSafeFrame={() => setShowSafeFrame((v) => !v)}
            seamlessLoopExport={seamlessLoopExport}
            onToggleSeamlessLoop={() => setSeamlessLoopExport((v) => !v)}
            isPhysicsBaked={isPhysicsBaked}
            physicsMix={params.physicsMix ?? 1}
            onChangePhysicsMix={(mix) => handleParamChange('physicsMix', mix)}
            onBakePhysics={handleBakePhysics}
            onClearBakedPhysics={handleClearBakedPhysics}
            hasAudio={Boolean(audioTrack)}
            audioName={audioTrack?.name ?? null}
            audioMuted={audioConfig.muted}
            audioVolume={audioConfig.volume}
            onToggleAudioMuted={() => setAudioConfig((p) => ({ ...p, muted: !p.muted }))}
            onChangeAudioVolume={(vol) => setAudioConfig((p) => ({ ...p, volume: vol, muted: false }))}
            lintReport={lintReport}
            onRunLinter={() => handleRunLinter('deliver')}
            onSeekToSec={handleTimelineSeek}
            batchShots={batchShots}
            batchExportProgress={batchExportProgress}
            ffmpegStatus={ffmpegStatus}
            isTimelineRecording={isTimelineRecording}
            pngExportProgress={pngExportProgress}
            onExportNow={handleRecordTimeline}
            onAddWorkAreaToBatch={handleAddWorkAreaToBatch}
            onRemoveBatchShot={(id) => setBatchShots((prev) => prev.filter((s) => s.id !== id))}
            onUpdateBatchShotFormat={(id, format) =>
              setBatchShots((prev) => prev.map((s) => (s.id === id ? { ...s, format } : s)))
            }
            onRunBatchExport={handleRunBatchExport}
          />
        )}

        {/* EDGE DROP STRIP WHEN LEFT GROUP IS EMPTY DURING TAB DRAG (After Effects Split-Out) */}
        {isThreeColDesktop && !isNarrowTwoPanel && dock.leftTabs.length === 0 && draggingDockTab && (
          <div
            style={{ order: toolsOrder }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(e) => handleGroupTabDrop('left', e)}
            className="hidden lg:flex w-10 shrink-0 h-full border-r-2 border-dashed border-[#254EDB] bg-[#EEF2FD]/85 items-center justify-center z-30"
          >
            <span className="text-[10px] font-bold text-[#254EDB] [writing-mode:vertical-rl] rotate-180">
              Thả tách cột
            </span>
          </div>
        )}

        {/* LEFT TABBED DOCK GROUP (After Effects style: merge/split tabs, hidden in narrow 2-panel mode) */}
        {isThreeColDesktop && !isNarrowTwoPanel && dock.leftTabs.length > 0 && (
          <div
            style={{
              order: toolsOrder,
              width: dock.collapsedTools ? '30px' : 'var(--ws-tools-w)',
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(DOCK_TAB_MIME)) {
                e.preventDefault();
                e.stopPropagation();
                return;
              }
              handleDockDragOver('tools', e);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node) && dockHoverZone === 'tools') {
                setDockHoverZone(null);
              }
            }}
            onDrop={(e) => {
              if (handleGroupTabDrop('left', e)) return;
              handleDockDrop('tools', e);
            }}
            className="hidden lg:flex relative shrink-0 h-full bg-[#FAF8F4] border-x border-[#E4DFD5] flex-col z-20 overflow-hidden"
          >
            {renderDockDropOverlay('tools', TAB_LABELS[dock.activeLeftTab])}
            {dock.collapsedTools ? (
              <button
                type="button"
                onClick={() => toggleCollapse('tools')}
                title="Mở lại nhóm bảng trái"
                className="flex-1 flex flex-col items-center justify-start pt-2.5 gap-2 bg-[#F4F1EA] hover:bg-[#EEF2FD] text-[#66615B] hover:text-[#254EDB] transition cursor-pointer"
              >
                <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" />
                <span className="text-[10px] font-semibold uppercase tracking-wider [writing-mode:vertical-rl] rotate-180">
                  {TAB_LABELS[dock.activeLeftTab]}
                </span>
              </button>
            ) : (
              <>
                {renderTabGroupStrip('left', dock.leftTabs, dock.activeLeftTab)}
                {renderToolTabContent(dock.activeLeftTab)}
              </>
            )}
          </div>
        )}

        {/* DYNAMIC 3-COLUMN SPLITTERS (Zero-re-render 60fps CSS-var drag · Double-click to auto-fit) */}
        {isThreeColDesktop && splitter01Kind && (
          <div
            style={{ order: 1 }}
            title="Kéo để chỉnh độ rộng · Double-click để tự căn chỉnh"
            onPointerDown={(e) => startSplitterDrag(splitter01Kind, e)}
            onDoubleClick={() => resetSplitterToAutoFit(splitter01Kind.type)}
            className="hidden lg:block w-1.5 shrink-0 h-full bg-[#EAE5DC] hover:bg-[#254EDB]/45 active:bg-[#254EDB]/70 cursor-col-resize transition-colors z-30"
          />
        )}
        {isThreeColDesktop && splitter12Kind && (
          <div
            style={{ order: 3 }}
            title="Kéo để chỉnh độ rộng · Double-click để tự căn chỉnh"
            onPointerDown={(e) => startSplitterDrag(splitter12Kind, e)}
            onDoubleClick={() => resetSplitterToAutoFit(splitter12Kind.type)}
            className="hidden lg:block w-1.5 shrink-0 h-full bg-[#EAE5DC] hover:bg-[#254EDB]/45 active:bg-[#254EDB]/70 cursor-col-resize transition-colors z-30"
          />
        )}

        {/* PORTRAIT SPLIT CONTROLS + TIMELINE DECK (Timeline tab in Portrait Right or Portrait Left, lg+ only) */}
        {workspaceTab === 'timeline' && timelineLayout !== 'classic' && isDesktopLg && (
          <>
            <div
              style={{
                width: 'var(--ws-tl-split)',
                order: timelineLayout === 'portrait-left' ? 4 : 0,
              }}
              className={`hidden lg:flex shrink-0 h-full min-w-[380px] flex-col bg-[#FAF8F4] overflow-hidden z-20 ${
                timelineLayout === 'portrait-left' ? 'border-l border-[#E4DFD5]' : 'border-r border-[#E4DFD5]'
              }`}
            >
              {/* Top Half: Presets/Pins/Parts + Rig Params Side-by-Side (Resizable & Swappable) */}
              <div className="flex-1 min-h-0 flex overflow-hidden">
                <div
                  style={{
                    width: 'var(--ws-sub-left-w)',
                    order: dock.portraitSwapTop ? 2 : 0,
                  }}
                  onDragOver={(e) => handleDockDragOver('tools', e)}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node) && dockHoverZone === 'tools') {
                      setDockHoverZone(null);
                    }
                  }}
                  onDrop={(e) => handleDockDrop('tools', e)}
                  className="relative flex shrink-0 h-full bg-[#FAF8F4] flex-col overflow-hidden"
                >
                  {renderDockDropOverlay('tools', 'Công cụ')}
                  {renderDockHeader('tools', 'Công cụ & Bộ phận')}
                  <TimelineSidebar
                    className="flex flex-1 min-h-0 w-full bg-[#FAF8F4] flex-col"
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
                  rigTargetPartId={rigTargetPartId}
                  onChangeRigTargetPartId={setRigTargetPartId}
                  rigPinDragMode={rigPinDragMode}
                  onChangeRigPinDragMode={setRigPinDragMode}
                  onMirrorDuplicatePin={handleMirrorDuplicatePin}
                  onKeyPinToTimeline={handleKeyPinToTimeline}
                  onKeyPinChainToTimeline={handleKeyPinChainToTimeline}
                  onResetPinChain={handleResetPinChain}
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
                      selectedPartId={selectedPartId}
                      hasApiKey={hasApiKey}
                      onTogglePartVisible={handleTogglePartVisible}
onUpdatePartTint={handleUpdatePartTint}
                  onChangePartBlendMode={handleChangePartBlendMode}
                      onMovePartZ={handleMovePartZ}
                  onReorderPart={handleReorderPart}
                      onHighlightPart={setHighlightedPartId}
                      onSelectPart={setSelectedPartId}
                      onRegeneratePart={handleRegeneratePart}
                      onOpenCreator={() => {
                        setSelectedDraftForCreator(null);
                        setCreatorOpen(true);
                      }}
                      onSelectHistoryRecord={handleSelectHistoryRecord}
                      onDeleteHistoryRecord={handleDeleteHistoryRecord}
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
                </div>
                <div
                  style={{ order: 1 }}
                  title="Kéo để chỉnh độ rộng · Double-click để tự căn chỉnh"
                  onPointerDown={(e) =>
                    startSplitterDrag(
                      { type: 'portrait-sub', sign: dock.portraitSwapTop ? -1 : 1 },
                      e
                    )
                  }
                  onDoubleClick={() => resetSplitterToAutoFit('portrait-sub')}
                  className="w-1.5 shrink-0 h-full bg-[#EAE5DC] hover:bg-[#254EDB]/45 active:bg-[#254EDB]/70 cursor-col-resize transition-colors z-20"
                />
                <div
                  style={{ order: dock.portraitSwapTop ? 0 : 2 }}
                  onDragOver={(e) => handleDockDragOver('params', e)}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node) && dockHoverZone === 'params') {
                      setDockHoverZone(null);
                    }
                  }}
                  onDrop={(e) => handleDockDrop('params', e)}
                  className="relative flex flex-1 min-w-0 h-full bg-[#FAF8F4] flex-col overflow-hidden"
                >
                  {renderDockDropOverlay('params', 'Tham số')}
                  {renderDockHeader('params', 'Tham số & Hiệu ứng')}
                  <ParamSidebar
                    className="flex flex-1 min-h-0 w-full bg-[#FAF8F4] flex-col"
                  params={sidebarParams}
                  liveParams={liveParams}
                  onParamChange={handleParamChange}
                  onParamDragStart={handleParamDragStart}
                  onParamDragEnd={handleParamDragEnd}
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
              </div>

              {/* Draggable Horizontal Splitter for Timeline Height (Double-click to auto-fit) */}
              <div
                title="Kéo để chỉnh chiều cao Timeline · Double-click để tự căn chỉnh"
                onPointerDown={(e) => {
                  setIsTimelineExpanded(false);
                  startSplitterDrag({ type: 'timeline-h' }, e);
                }}
                onDoubleClick={() => {
                  setIsTimelineExpanded(false);
                  resetSplitterToAutoFit('timeline-h');
                }}
                className="h-1.5 shrink-0 bg-[#EAE5DC] hover:bg-[#254EDB]/45 active:bg-[#254EDB]/70 cursor-row-resize transition-colors"
              />

              {/* Bottom Half: Full-Width Timeline Panel */}
              <div
                style={{ height: isTimelineExpanded ? '66%' : 'var(--ws-tl-h)' }}
                className="shrink-0 min-h-[170px] flex flex-col overflow-hidden"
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
                  onLoadAudioFile={handleOpenAudioTrimModal}
                  onClearAudio={() => {
                    loadedAudioFileRef.current = null;
                    audioPlayerRef.current.stop();
                    setAudioTrack(null);
                    setAudioConfig({ startSec: 0, volume: 1, fadeInSec: 0, fadeOutSec: 0, muted: false });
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
                  lintReport={lintReportSource === 'timeline' ? lintReport : null}
                  onRunLinter={() => handleRunLinter('timeline')}
                  onClearLintReport={() => {
                    setLintReport(null);
                    setLintReportSource(null);
                  }}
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
                  audioConfig={audioConfig}
                  onUpdateAudioConfig={(patch) => setAudioConfig((prev) => ({ ...prev, ...patch }))}
                  onReopenAudioTrim={handleReopenAudioTrim}
                  onQuickInsertFromContext={handleQuickInsertFromContext}
                />
              </div>
            </div>

            {/* Draggable Vertical Splitter between Controls+Timeline & Portrait Preview */}
            <div
              style={{ order: 2 }}
              title="Kéo để chỉnh tỷ lệ chia · Double-click để tự căn chỉnh"
              onPointerDown={(e) =>
                startSplitterDrag({ type: 'timeline-split', layout: timelineLayout }, e)
              }
              onDoubleClick={() => resetSplitterToAutoFit('timeline-split')}
              className="hidden lg:block w-1.5 shrink-0 h-full bg-[#EAE5DC] hover:bg-[#254EDB]/45 active:bg-[#254EDB]/70 cursor-col-resize transition-colors z-30"
            />
          </>
        )}

        {/* TOUCH-UP / INPAINT STUDIO WORKSPACE (KomaRig 4.0) */}
        {isPaintTab && (
          <div className="flex-1 min-w-0 h-full flex relative z-20">
            <PaintWorkspace
              model={model}
              selectedPartId={selectedPartId ?? model.parts[0]?.id ?? null}
              onSelectPart={setSelectedPartId}
              onApplyPaintedCanvas={handleApplyPaintedCanvas}
              onSavePaintedPartToDisk={handleSavePaintedPartToDisk}
              onTogglePartVisible={handleTogglePartVisible}
              onReorderPart={handleReorderPart}
              onExpandModelCanvas={handleExpandModelCanvas}
              onAddNewPartImage={handleAddNewPartImage}
              canOverwriteDisk={liveLinkStatus?.kind === 'png-folder' || liveLinkStatus?.kind === 'psd'}
              diskTargetLabel={liveLinkStatus?.kind === 'png-folder' || liveLinkStatus?.kind === 'psd' ? liveLinkStatus.label : null}
            />
            {!paintPipOpen && (
              <button
                type="button"
                onClick={() => setPaintPipOpen(true)}
                title="Mở lại ô xem trước Live Rig PiP"
                className="fixed right-[304px] bottom-4 z-40 h-8 px-3 rounded-full border border-[#DFD9CE] bg-[#FAF8F4] text-[11px] font-semibold text-[#1A1917] shadow-lg hover:border-[#254EDB] cursor-pointer"
              >
                Live Rig (PiP)
              </button>
            )}
          </div>
        )}

        {/* PERSISTENT LIVE2D STAGE (Never unmounts across Studio / Timeline / Paint PiP / Deliver!) */}
        <main
          style={
            isPaintTab
              ? undefined
              : {
                  order: isDeliverTab
                    ? 2
                    : workspaceTab === 'timeline' && timelineLayout !== 'classic' && isDesktopLg
                      ? timelineLayout === 'portrait-left'
                        ? 0
                        : 4
                      : stageOrder,
                }
          }
          onDragOver={(e) => {
            if (!isPaintTab) handleDockDragOver('stage', e);
          }}
          onDragLeave={(e) => {
            if (!isPaintTab && !e.currentTarget.contains(e.relatedTarget as Node) && dockHoverZone === 'stage') {
              setDockHoverZone(null);
            }
          }}
          onDrop={(e) => {
            if (!isPaintTab) handleDockDrop('stage', e);
          }}
          className={
            isPaintTab
              ? paintPipOpen
                ? 'fixed right-[304px] bottom-4 w-[210px] h-[250px] rounded-xl border border-[#DFD9CE] bg-[#FAF8F4] shadow-2xl overflow-hidden flex flex-col z-40'
                : 'fixed right-[304px] bottom-4 w-0 h-0 opacity-0 pointer-events-none overflow-hidden'
              : 'relative flex-1 h-full min-w-0 overflow-hidden flex flex-col'
          }
        >
          {!isPaintTab && renderDockDropOverlay('stage', 'Sân khấu')}
          {!isPaintTab && renderDockHeader('stage', 'Sân khấu (Stage)')}
          {isPaintTab && paintPipOpen && (
            <div className="h-6 shrink-0 px-2 bg-[#F1EDE5] border-b border-[#E4DFD5] flex items-center justify-between text-[10px] font-semibold text-[#5C5750]">
              <span>Live Rig (PiP)</span>
              <button
                type="button"
                onClick={() => setPaintPipOpen(false)}
                title="Thu gọn ô Live Rig PiP"
                className="px-1 rounded hover:bg-white text-[#7A746C] hover:text-[#1A1917] cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}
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
              fpsDisplay={fps}
              onEffectiveParamsSample={isTimelineContext && timelinePlaying ? undefined : setLiveParams}
              onLandmarksChange={handleLandmarksChange}
              onMotionComplete={() => setActiveMotion(null)}
              timelineActive={isTimelineContext}
              timelineParamsRef={timelineParamsRef}
              timelineVisibilityRef={timelineVisibilityRef}
              timelineZOverridesRef={timelineZOverridesRef}
              timelinePinsRef={timelinePinsRef}
              timelineTimeRef={timelineTimeRef}
              evaluateTimelineParamsAtRef={evaluateTimelineParamsAtRef}
              smartLinks={smartLinks}
              showRigPins={(workspaceTab === 'studio' || workspaceTab === 'timeline') && showRigPins}
              placingRigPin={(workspaceTab === 'studio' || workspaceTab === 'timeline') && placingRigPin}
              rigTargetPartId={rigTargetPartId}
              rigPinDragMode={rigPinDragMode}
              onChangeRigPinDragMode={setRigPinDragMode}
              selectedPinId={selectedPinId}
              onSelectRigPin={setSelectedPinId}
              onPlaceRigPin={handlePlaceRigPin}
              onUpdateRigPin={handleUpdateRigPin}
              onFinishPlacingRigPin={() => setPlacingRigPin(false)}
              showSafeFrame={isTimelineContext && showSafeFrame}
              exportFraming={exportFraming}
              referenceBg={referenceBg}
              onionSkinGhostsRef={onionSkinGhostsRef}
              isPuppetRecording={isPuppetRecording}
              onPuppetFrameSample={handlePuppetFrameSample}
              bakedPhysicsRef={bakedPhysicsRef}
              timelineSeed={timelineProject.seed ?? 42}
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
            {/* Stage interaction hints moved cleanly to Help (?) modal */}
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

          {/* Bottom Timeline moved outside <main> to span 100% Full Width decoupled from Stage */}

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

        {/* EDGE DROP STRIP WHEN RIGHT GROUP IS EMPTY DURING TAB DRAG (After Effects Split-Out) */}
        {isThreeColDesktop && !isNarrowTwoPanel && dock.rightTabs.length === 0 && draggingDockTab && (
          <div
            style={{ order: paramsOrder }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(e) => handleGroupTabDrop('right', e)}
            className="hidden lg:flex w-10 shrink-0 h-full border-l-2 border-dashed border-[#254EDB] bg-[#EEF2FD]/85 items-center justify-center z-30"
          >
            <span className="text-[10px] font-bold text-[#254EDB] [writing-mode:vertical-rl]">
              Thả tách cột
            </span>
          </div>
        )}

        {/* RIGHT TABBED DOCK GROUP (Consolidates all tabs in narrow 2-panel mode!) */}
        {isThreeColDesktop && (isNarrowTwoPanel || dock.rightTabs.length > 0) && (() => {
          const effectiveRightTabs: DockToolTabId[] = isNarrowTwoPanel
            ? Array.from(new Set([...dock.leftTabs, ...dock.rightTabs]))
            : dock.rightTabs;
          const effectiveRightActive: DockToolTabId = effectiveRightTabs.includes(dock.activeRightTab)
            ? dock.activeRightTab
            : (effectiveRightTabs[0] ?? 'params');
          return (
            <div
              style={{
                order: paramsOrder,
                width: !isNarrowTwoPanel && dock.collapsedParams ? '30px' : 'var(--ws-params-w)',
              }}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes(DOCK_TAB_MIME)) {
                  e.preventDefault();
                  e.stopPropagation();
                  return;
                }
                handleDockDragOver('params', e);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node) && dockHoverZone === 'params') {
                  setDockHoverZone(null);
                }
              }}
              onDrop={(e) => {
                if (handleGroupTabDrop('right', e)) return;
                handleDockDrop('params', e);
              }}
              className="hidden lg:flex relative shrink-0 h-full bg-[#FAF8F4] border-x border-[#E4DFD5] flex-col z-20 overflow-hidden"
            >
              {renderDockDropOverlay('params', TAB_LABELS[effectiveRightActive])}
              {!isNarrowTwoPanel && dock.collapsedParams ? (
                <button
                  type="button"
                  onClick={() => toggleCollapse('params')}
                  title="Mở lại nhóm bảng phải"
                  className="flex-1 flex flex-col items-center justify-start pt-2.5 gap-2 bg-[#F4F1EA] hover:bg-[#EEF2FD] text-[#66615B] hover:text-[#254EDB] transition cursor-pointer"
                >
                  <PanelRightOpen className="w-3.5 h-3.5 shrink-0" />
                  <span className="text-[10px] font-semibold uppercase tracking-wider [writing-mode:vertical-rl]">
                    {TAB_LABELS[effectiveRightActive]}
                  </span>
                </button>
              ) : (
                <>
                  {renderTabGroupStrip('right', effectiveRightTabs, effectiveRightActive)}
                  {renderToolTabContent(effectiveRightActive)}
                </>
              )}
            </div>
          );
        })()}

        {/* DELIVER TAB RIGHT COLUMN — Pre-Flight Linter & Render Queue */}
        {isDeliverTab && (
          <DeliverWorkspace
            section="right"
            durationSec={timelineProject.durationSec}
            projectSeed={timelineProject.seed ?? 42}
            onChangeSeed={(seed) => updateTimelineProject((prev) => ({ ...prev, seed }))}
            exportFraming={exportFraming}
            onChangeExportFraming={handleChangeExportFraming}
            exportResolution={exportResolution}
            onChangeExportResolution={handleChangeExportResolution}
            showSafeFrame={showSafeFrame}
            onToggleSafeFrame={() => setShowSafeFrame((v) => !v)}
            seamlessLoopExport={seamlessLoopExport}
            onToggleSeamlessLoop={() => setSeamlessLoopExport((v) => !v)}
            isPhysicsBaked={isPhysicsBaked}
            physicsMix={params.physicsMix ?? 1}
            onChangePhysicsMix={(mix) => handleParamChange('physicsMix', mix)}
            onBakePhysics={handleBakePhysics}
            onClearBakedPhysics={handleClearBakedPhysics}
            hasAudio={Boolean(audioTrack)}
            audioName={audioTrack?.name ?? null}
            audioMuted={audioConfig.muted}
            audioVolume={audioConfig.volume}
            onToggleAudioMuted={() => setAudioConfig((p) => ({ ...p, muted: !p.muted }))}
            onChangeAudioVolume={(vol) => setAudioConfig((p) => ({ ...p, volume: vol, muted: false }))}
            lintReport={lintReport}
            onRunLinter={() => handleRunLinter('deliver')}
            onSeekToSec={handleTimelineSeek}
            batchShots={batchShots}
            batchExportProgress={batchExportProgress}
            ffmpegStatus={ffmpegStatus}
            isTimelineRecording={isTimelineRecording}
            pngExportProgress={pngExportProgress}
            onExportNow={handleRecordTimeline}
            onAddWorkAreaToBatch={handleAddWorkAreaToBatch}
            onRemoveBatchShot={(id) => setBatchShots((prev) => prev.filter((s) => s.id !== id))}
            onUpdateBatchShotFormat={(id, format) =>
              setBatchShots((prev) => prev.map((s) => (s.id === id ? { ...s, format } : s)))
            }
            onRunBatchExport={handleRunBatchExport}
          />
        )}
        </div>

        {/* DECOUPLED 100% FULL-WIDTH BOTTOM TIMELINE DOCK (Premiere / DaVinci Standard) */}
        {workspaceTab === 'timeline' && (timelineLayout === 'classic' || !isDesktopLg) && (
          <>
            <div
              title="Kéo để chỉnh chiều cao Timeline · Double-click để tự căn chỉnh"
              onPointerDown={(e) => {
                setIsTimelineExpanded(false);
                startSplitterDrag({ type: 'timeline-h' }, e);
              }}
              onDoubleClick={() => {
                setIsTimelineExpanded(false);
                resetSplitterToAutoFit('timeline-h');
              }}
              className="hidden lg:block h-1.5 shrink-0 bg-[#EAE5DC] hover:bg-[#254EDB]/45 active:bg-[#254EDB]/70 cursor-row-resize transition-colors z-30"
            />
            <div
              style={{ height: isTimelineExpanded ? '58%' : 'var(--ws-tl-h)' }}
              className="flex w-full shrink-0 min-h-[180px] flex-col overflow-hidden"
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
                onLoadAudioFile={handleOpenAudioTrimModal}
                onClearAudio={() => {
                  loadedAudioFileRef.current = null;
                  audioPlayerRef.current.stop();
                  setAudioTrack(null);
                  setAudioConfig({ startSec: 0, volume: 1, fadeInSec: 0, fadeOutSec: 0, muted: false });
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
                lintReport={lintReportSource === 'timeline' ? lintReport : null}
                onRunLinter={() => handleRunLinter('timeline')}
                onClearLintReport={() => {
                  setLintReport(null);
                  setLintReportSource(null);
                }}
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
                audioConfig={audioConfig}
                onUpdateAudioConfig={(patch) => setAudioConfig((prev) => ({ ...prev, ...patch }))}
                onReopenAudioTrim={handleReopenAudioTrim}
                onQuickInsertFromContext={handleQuickInsertFromContext}
              />
            </div>
          </>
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
              selectedPartId={selectedPartId}
              hasApiKey={hasApiKey}
              onTogglePartVisible={handleTogglePartVisible}
onUpdatePartTint={handleUpdatePartTint}
                  onChangePartBlendMode={handleChangePartBlendMode}
              onMovePartZ={handleMovePartZ}
              onReorderPart={handleReorderPart}
              onHighlightPart={setHighlightedPartId}
              onSelectPart={setSelectedPartId}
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
              onDeleteHistoryRecord={handleDeleteHistoryRecord}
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
                  onParamDragStart={handleParamDragStart}
                  onParamDragEnd={handleParamDragEnd}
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

      {/* AUDIO TRIM & PREVIEW MODAL */}
      {pendingAudioTrim && (
        <AudioTrimModal
          sourceFile={pendingAudioTrim.file}
          loadedTrack={pendingAudioTrim.loaded}
          currentTimelineDurationSec={timelineProject.durationSec}
          onConfirm={handleConfirmAudioTrim}
          onCancel={() => setPendingAudioTrim(null)}
        />
      )}

      {/* HELP & SHORTCUTS MODAL */}
      <HelpShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
