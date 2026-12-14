import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type {
  AvatarLandmarks,
  AvatarModel,
  CustomRigPin,
  MocapFrame,
  MotionId,
  PhysicsState,
  ReferenceBgConfig,
  RigParams,
  PostFxSettings,
  ViewerSettings,
} from '../types/rig';
import {
  Live2DWebGLRenderer,
  type CameraTransform,
  type OnionSkinGhostPass,
} from '../engine/live2dRenderer';
import {
  createInitialPhysicsState,
  evaluateMotion,
  sampleBakedPhysics,
  stepPhysics,
  triggerBounceImpulse,
  type BakedPhysicsTrack,
} from '../engine/physics';
import {
  evaluateDeterministicBlink,
  evaluateOrganicIdle,
} from '../engine/idleChoreographer';
import {
  computeParentRotForChildAim,
  solvePinChainWorld,
  type SolvedBonePin,
} from '../engine/pinChainSolver';
import { MOTION_PRESETS } from '../engine/presets';
import {
  StageVideoRecorder,
  computeTimelineUnionLayout,
  exportPngSequenceToDirectory,
  exportPngSequenceZip,
  renderPngFramesBatch,
  runSeamlessLoopWarmUp,
  type ExportResolutionPreset,
  type RecordingFramingMode,
  type RecordingLayout,
  type RecordingOptions,
  type RecordingResult,
  type RecordingStartInfo,
} from '../utils/stageRecorder';
import { exportAnimatedClip, type AnimatedExportResult } from '../utils/animatedExporter';
import {
  SmartLinkDelayBuffer,
  applySmartLinksAtTime,
  applySmartLinksWithDelay,
  type SmartLinkRule,
} from '../utils/smartLinks';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';

function stepFpsForPostFx(postFx?: PostFxSettings): number {
  if (!postFx) return 0;
  if (typeof postFx.targetFps === 'number') {
    return postFx.targetFps > 0 ? Math.min(60, Math.max(1, Math.round(postFx.targetFps))) : 0;
  }
  if (postFx.steppedTiming === '2s') return 12;
  if (postFx.steppedTiming === '3s') return 8;
  return 0;
}

function copyPhysicsInto(dst: PhysicsState, src: PhysicsState): void {
  dst.hairL.angle = src.hairL.angle; dst.hairL.vel = src.hairL.vel;
  dst.hairR.angle = src.hairR.angle; dst.hairR.vel = src.hairR.vel;
  dst.bangs.angle = src.bangs.angle; dst.bangs.vel = src.bangs.vel;
  dst.backHair.angle = src.backHair.angle; dst.backHair.vel = src.backHair.vel;
  dst.skirtFront.angle = src.skirtFront.angle; dst.skirtFront.vel = src.skirtFront.vel;
  dst.skirtBack.angle = src.skirtBack.angle; dst.skirtBack.vel = src.skirtBack.vel;
  dst.accessory.angle = src.accessory.angle; dst.accessory.vel = src.accessory.vel;
  dst.hairLTip.angle = src.hairLTip.angle; dst.hairLTip.vel = src.hairLTip.vel;
  dst.hairRTip.angle = src.hairRTip.angle; dst.hairRTip.vel = src.hairRTip.vel;
  dst.backHairTip.angle = src.backHairTip.angle; dst.backHairTip.vel = src.backHairTip.vel;
  dst.skirtFrontTip.angle = src.skirtFrontTip.angle; dst.skirtFrontTip.vel = src.skirtFrontTip.vel;
  dst.skirtBackTip.angle = src.skirtBackTip.angle; dst.skirtBackTip.vel = src.skirtBackTip.vel;
  dst.bust.offsetY = src.bust.offsetY; dst.bust.velY = src.bust.velY;
  dst.bust.offsetX = src.bust.offsetX; dst.bust.velX = src.bust.velX;
  dst.bounce.offsetY = src.bounce.offsetY; dst.bounce.velY = src.bounce.velY;
  dst.windPhase = src.windPhase;
  dst.windGust = src.windGust;
}

export interface StageTimelineEvalResult {
  params: RigParams;
  visibility: Record<string, boolean> | null;
  zOverrides?: Record<string, number> | null;
  customPins?: CustomRigPin[];
}

export interface Live2DStageHandle {
  startRecording: (options?: RecordingOptions) => RecordingStartInfo;
  stopRecording: () => Promise<RecordingResult | null>;
  warmUpPhysicsForLoop: (opts: {
    durationSec: number;
    evaluateAt: (timeSec: number) => StageTimelineEvalResult;
  }) => void;
  computeTimelineUnionLayout: (opts: {
    durationSec: number;
    resolution?: ExportResolutionPreset;
    evaluateAt: (timeSec: number) => StageTimelineEvalResult;
  }) => RecordingLayout | null;
  exportPngSequence: (opts: {
    transparent: boolean;
    fps: number;
    durationSec: number;
    startSec?: number;
    framing?: RecordingFramingMode;
    resolution?: ExportResolutionPreset;
    target?: 'zip' | 'folder';
    seamlessLoop?: boolean;
    evaluateAt: (timeSec: number) => StageTimelineEvalResult;
    onProgress?: (frame: number, total: number) => void;
  }) => Promise<{ blob?: Blob; dirName?: string; frameCount: number; width: number; height: number } | null>;
  exportRangePngBlobs: (opts: {
    transparent: boolean;
    fps: number;
    startSec: number;
    endSec: number;
    framing?: RecordingFramingMode;
    resolution?: ExportResolutionPreset;
    seamlessLoop?: boolean;
    evaluateAt: (timeSec: number) => StageTimelineEvalResult;
    onProgress?: (frame: number, total: number) => void;
  }) => Promise<{ blobs: Blob[]; width: number; height: number }>;
  exportAnimated: (opts: {
    format: 'gif' | 'webp';
    transparent: boolean;
    fps?: number;
    maxDimension?: number;
    durationSec: number;
    framing?: RecordingFramingMode;
    seamlessLoop?: boolean;
    evaluateAt: (timeSec: number) => StageTimelineEvalResult;
    onProgress?: (frame: number, total: number) => void;
  }) => Promise<AnimatedExportResult>;
}

interface Live2DStageProps {
  model: AvatarModel;
  manualParams: RigParams;
  settings: ViewerSettings;
  activeMotion: { id: MotionId; startedAt: number } | null;
  isRecording?: boolean;
  highlightedPartId: string | null;
  resetCameraTrigger: number;
  onFpsUpdate: (fps: number) => void;
  fpsDisplay?: number;
  onEffectiveParamsSample?: (params: RigParams) => void;
  onLandmarksChange: (next: AvatarLandmarks) => void;
  onMotionComplete: () => void;
  timelineActive?: boolean;
  timelineParamsRef?: React.MutableRefObject<RigParams | null>;
  timelineVisibilityRef?: React.MutableRefObject<Record<string, boolean> | null>;
  timelineZOverridesRef?: React.MutableRefObject<Record<string, number> | null>;
  timelinePinsRef?: React.MutableRefObject<CustomRigPin[] | undefined>;
  timelineTimeRef?: React.MutableRefObject<number>;
  evaluateTimelineParamsAtRef?: React.MutableRefObject<((tSec: number) => RigParams) | null>;
  smartLinks?: SmartLinkRule[];
  showRigPins?: boolean;
  placingRigPin?: boolean;
  rigTargetPartId?: string;
  rigPinDragMode?: 'pose' | 'move';
  onChangeRigPinDragMode?: (mode: 'pose' | 'move') => void;
  selectedPinId?: string | null;
  onSelectRigPin?: (pinId: string | null) => void;
  onPlaceRigPin?: (x: number, y: number, hitPart?: { id: string; name: string } | null) => void;
  onUpdateRigPin?: (pinId: string, patch: Partial<CustomRigPin>, undoKey?: string) => void;
  onFinishPlacingRigPin?: () => void;
  showSafeFrame?: boolean;
  exportFraming?: RecordingFramingMode;
  referenceBg?: ReferenceBgConfig | null;
  onionSkinGhostsRef?: React.MutableRefObject<OnionSkinGhostPass[] | null>;
  isPuppetRecording?: boolean;
  onPuppetFrameSample?: (params: RigParams) => void;
  bakedPhysicsRef?: React.MutableRefObject<BakedPhysicsTrack | null>;
  timelineSeed?: number;
}

declare global {
  interface Window {
    __NANO_LIVE2D_BUS__?: {
      pushFrame: (frame: MocapFrame) => void;
      clearExternal: () => void;
      getLastParams: () => RigParams;
    };
  }
}

type LandmarkPinKey =
  | 'headPivot'
  | 'headCenter'
  | 'leftEye'
  | 'rightEye'
  | 'mouth'
  | 'hairRootL'
  | 'hairRootR'
  | 'bustCenter'
  | 'waistPivot';

const LANDMARK_PINS: Array<{ key: LandmarkPinKey; labelKey: TranslationKey; color: string }> = [
  { key: 'headPivot', labelKey: 'pin.headPivot', color: '#e85d2a' },
  { key: 'headCenter', labelKey: 'pin.headCenter', color: '#254edb' },
  { key: 'leftEye', labelKey: 'pin.leftEye', color: '#0d9488' },
  { key: 'rightEye', labelKey: 'pin.rightEye', color: '#0d9488' },
  { key: 'mouth', labelKey: 'pin.mouth', color: '#d97706' },
  { key: 'hairRootL', labelKey: 'pin.hairRootL', color: '#4f46e5' },
  { key: 'hairRootR', labelKey: 'pin.hairRootR', color: '#4f46e5' },
  { key: 'bustCenter', labelKey: 'pin.bustCenter', color: '#be123c' },
  { key: 'waistPivot', labelKey: 'pin.waistPivot', color: '#9333ea' },
];

export const Live2DStage = forwardRef<Live2DStageHandle, Live2DStageProps>(function Live2DStage(
  {
    model,
    manualParams,
    settings,
    activeMotion,
    isRecording = false,
    highlightedPartId,
    resetCameraTrigger,
    onFpsUpdate,
    fpsDisplay,
    onEffectiveParamsSample,
    onLandmarksChange,
    onMotionComplete,
    timelineActive = false,
    timelineParamsRef,
    timelineVisibilityRef,
    timelineZOverridesRef,
    timelinePinsRef,
    timelineTimeRef,
    evaluateTimelineParamsAtRef,
    smartLinks,
    showRigPins = false,
    placingRigPin = false,
    rigTargetPartId = 'auto',
    rigPinDragMode = 'pose',
    onChangeRigPinDragMode,
    selectedPinId = null,
    onSelectRigPin,
    onPlaceRigPin,
    onUpdateRigPin,
    onFinishPlacingRigPin,
    showSafeFrame = false,
    exportFraming = 'full-stage',
    referenceBg = null,
    onionSkinGhostsRef,
    isPuppetRecording = false,
    onPuppetFrameSample,
    bakedPhysicsRef,
    timelineSeed = 1337,
  },
  ref
) {
  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Live2DWebGLRenderer | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [camera, setCamera] = useState<CameraTransform>({ panX: 0, panY: 0.015, zoom: 1.0 });
  const cameraRef = useRef<CameraTransform>(camera);
  cameraRef.current = camera;
  const effCamRef = useRef<CameraTransform>(camera);

  // Live mutable refs for zero-overhead 60-165fps rAF loop
  const modelRef = useRef(model);
  modelRef.current = model;
  const manualParamsRef = useRef(manualParams);
  manualParamsRef.current = manualParams;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const activeMotionRef = useRef(activeMotion);
  activeMotionRef.current = activeMotion;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const highlightedPartRef = useRef(highlightedPartId);
  highlightedPartRef.current = highlightedPartId;
  const timelineActiveRef = useRef(timelineActive);
  timelineActiveRef.current = timelineActive;
  const timelineParamsRefRef = useRef(timelineParamsRef);
  timelineParamsRefRef.current = timelineParamsRef;
  const timelineVisRefRef = useRef(timelineVisibilityRef);
  timelineVisRefRef.current = timelineVisibilityRef;
  const timelineZOverridesRefRef = useRef(timelineZOverridesRef);
  timelineZOverridesRefRef.current = timelineZOverridesRef;
  const timelinePinsRefRef = useRef(timelinePinsRef);
  timelinePinsRefRef.current = timelinePinsRef;
  const timelineTimeRefRef = useRef(timelineTimeRef);
  timelineTimeRefRef.current = timelineTimeRef;
  const evaluateTimelineParamsAtRefRef = useRef(evaluateTimelineParamsAtRef);
  evaluateTimelineParamsAtRefRef.current = evaluateTimelineParamsAtRef;
  const smartLinkDelayBufRef = useRef(new SmartLinkDelayBuffer());
  const smartLinksRef = useRef(smartLinks);
  smartLinksRef.current = smartLinks;
  const onionSkinGhostsRefRef = useRef(onionSkinGhostsRef);
  onionSkinGhostsRefRef.current = onionSkinGhostsRef;
  const isPuppetRecordingRef = useRef(isPuppetRecording);
  isPuppetRecordingRef.current = isPuppetRecording;
  const onPuppetFrameSampleRef = useRef(onPuppetFrameSample);
  onPuppetFrameSampleRef.current = onPuppetFrameSample;
  const bakedPhysicsRefRef = useRef(bakedPhysicsRef);
  bakedPhysicsRefRef.current = bakedPhysicsRef;
  const timelineSeedRef = useRef(timelineSeed);
  timelineSeedRef.current = timelineSeed;
  const [draggingCustomPin, setDraggingCustomPin] = useState<{
    id: string;
    mode: 'pull' | 'anchor' | 'rotate' | 'aimParent';
    undoKey: string;
    startX: number;
    startY: number;
    origValX: number;
    origValY: number;
    centerPxX?: number;
    centerPxY?: number;
    parentId?: string;
    grandParentAngleRad?: number;
    parentWorldAngleRad?: number;
  } | null>(null);
  const [placeHover, setPlaceHover] = useState<{
    nx: number;
    ny: number;
    partName: string | null;
  } | null>(null);

  useEffect(() => {
    if (!placingRigPin) setPlaceHover(null);
  }, [placingRigPin]);

  useEffect(() => {
    const onBlur = () => {
      setDraggingCustomPin(null);
      setDraggingPin(null);
      setPlaceHover(null);
      dragStateRef.current.mode = 'none';
      activeTouchesRef.current.clear();
      pinchStateRef.current = null;
    };
    const onKeyDownCancelDrag = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        setDraggingCustomPin(null);
        setDraggingPin(null);
      }
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKeyDownCancelDrag, true);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKeyDownCancelDrag, true);
    };
  }, []);

  const physicsRef = useRef(createInitialPhysicsState());
  const idleMicroWeightRef = useRef(1);
  const smoothParamsRef = useRef<RigParams>({ ...manualParams });
  const externalMocapRef = useRef<{ frame: MocapFrame; receivedAt: number } | null>(null);
  const recorderRef = useRef<StageVideoRecorder | null>(null);
  // Multi-touch pinch-to-zoom & two-finger pan tracking
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startMidX: number;
    startMidY: number;
    origZoom: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      startRecording(options?: RecordingOptions) {
        const canvas = canvasRef.current;
        const renderer = rendererRef.current;
        if (!canvas || !renderer) {
          throw new Error(tRef.current('stage.notReady'));
        }
        if (recorderRef.current) {
          return recorderRef.current.getInfo();
        }
        renderer.render(
          modelRef.current,
          smoothParamsRef.current,
          physicsRef.current,
          cameraRef.current,
          {
            showMesh: settingsRef.current.showMesh,
            highlightedPartId: null,
            ultraMesh: settingsRef.current.ultraMesh,
            visibilityOverrides: timelineVisRefRef.current?.current ?? null,
            customPins: timelineActiveRef.current
              ? timelinePinsRefRef.current?.current
              : modelRef.current.customPins,
          }
        );
        const rec = new StageVideoRecorder(
          canvas,
          modelRef.current,
          cameraRef.current,
          settingsRef.current.background,
          options
        );
        recorderRef.current = rec;
        return rec.getInfo();
      },
      async stopRecording() {
        const rec = recorderRef.current;
        recorderRef.current = null;
        if (!rec) return null;
        return rec.stop();
      },
      warmUpPhysicsForLoop(opts) {
        const links = smartLinksRef.current;
        runSeamlessLoopWarmUp(
          opts.durationSec,
          60,
          (timeSec, dt) => {
            const { params: ep } = opts.evaluateAt(timeSec);
            if (links && links.length > 0) {
              applySmartLinksAtTime(ep, links, timeSec, (t) => opts.evaluateAt(t).params);
            }
            stepPhysics(physicsRef.current, ep, dt, settingsRef.current.physicsEnabled);
          },
          () => {
            physicsRef.current = createInitialPhysicsState();
          }
        );
      },
      computeTimelineUnionLayout(opts) {
        const canvas = canvasRef.current;
        const renderer = rendererRef.current;
        if (!canvas || !renderer) return null;
        const scanPhys = createInitialPhysicsState();
        const links = smartLinksRef.current;
        const layout = computeTimelineUnionLayout(
          canvas,
          modelRef.current,
          cameraRef.current,
          opts.durationSec,
          (timeSec, dt) => {
            const { params: ep, visibility, zOverrides, customPins } = opts.evaluateAt(timeSec);
            if (links && links.length > 0) {
              applySmartLinksAtTime(ep, links, timeSec, (t) => opts.evaluateAt(t).params);
            }
            stepPhysics(scanPhys, ep, dt, settingsRef.current.physicsEnabled);
            const baseCam = cameraRef.current;
            const shakeAmt = (ep.camShake ?? 0) * 0.015;
            const effCam: CameraTransform = {
              zoom: Math.max(0.5, Math.min(3.0, baseCam.zoom * (ep.camZoom ?? 1.0))),
              panX: baseCam.panX + (ep.camPanX ?? 0) + Math.sin(timeSec * 42) * shakeAmt,
              panY: baseCam.panY + (ep.camPanY ?? 0) + Math.cos(timeSec * 53) * shakeAmt,
            };
            renderer.render(modelRef.current, ep, scanPhys, effCam, {
              showMesh: false,
              highlightedPartId: null,
              ultraMesh: settingsRef.current.ultraMesh,
              visibilityOverrides: visibility,
              zOverrides,
              customPins,
            });
          },
          opts.resolution
        );
        return layout;
      },
      async exportPngSequence(opts) {
        const canvas = canvasRef.current;
        const renderer = rendererRef.current;
        if (!canvas || !renderer) {
          throw new Error(tRef.current('stage.notReady'));
        }
        let exportPhys = createInitialPhysicsState();
        const steppedExportPhys = createInitialPhysicsState();
        let lastExportBucket = -1;
        let lastSecExportBucket = -1;
        let lastEvalRes: StageTimelineEvalResult | null = null;
        let prevExAngleX = 0;
        let prevExAngleY = 0;
        let prevExBodyX = 0;
        const exSmearVec: [number, number] = [0, 0];
        const links = smartLinksRef.current;
        const renderAtTime = (timeSec: number, dt: number) => {
          const postFx = settingsRef.current.postFx;
          const stepFps = stepFpsForPostFx(postFx);
          const secFps =
            postFx?.secondaryFps && postFx.secondaryFps > 0
              ? Math.min(60, Math.max(1, Math.round(postFx.secondaryFps)))
              : 0;
          const rawEval = opts.evaluateAt(timeSec);
          if (settingsRef.current.autoBlink) {
            const blinkMul = evaluateDeterministicBlink(timeSec, timelineSeedRef.current);
            rawEval.params.eyeLOpen *= blinkMul;
            rawEval.params.eyeROpen *= blinkMul;
          }
          if (links && links.length > 0) {
            applySmartLinksAtTime(rawEval.params, links, timeSec, (t) => opts.evaluateAt(t).params);
          }
          const bakedTrack = bakedPhysicsRefRef.current?.current ?? null;
          if (bakedTrack) {
            sampleBakedPhysics(bakedTrack, timeSec, exportPhys, rawEval.params.physicsMix ?? 1);
          } else {
            stepPhysics(exportPhys, rawEval.params, dt, settingsRef.current.physicsEnabled);
          }

          let drawEval = rawEval;
          let drawPhys = exportPhys;
          let drawTime = timeSec;
          let bucketAdvanced = false;
          if (stepFps > 0) {
            const bucket = Math.floor(timeSec * stepFps);
            if (bucket !== lastExportBucket || !lastEvalRes) {
              lastExportBucket = bucket;
              bucketAdvanced = true;
              const qTime = bucket / stepFps;
              const qEval = opts.evaluateAt(qTime);
              if (settingsRef.current.autoBlink) {
                const blinkMul = evaluateDeterministicBlink(qTime, timelineSeedRef.current);
                qEval.params.eyeLOpen *= blinkMul;
                qEval.params.eyeROpen *= blinkMul;
              }
              if (links && links.length > 0) {
                applySmartLinksAtTime(qEval.params, links, qTime, (t) => opts.evaluateAt(t).params);
              }
              lastEvalRes = qEval;
              if (secFps === 0) copyPhysicsInto(steppedExportPhys, exportPhys);
            }
            drawEval = lastEvalRes;
            drawTime = lastExportBucket / stepFps;
          }
          if (secFps > 0) {
            const secBucket = Math.floor(timeSec * secFps);
            if (secBucket !== lastSecExportBucket) {
              lastSecExportBucket = secBucket;
              copyPhysicsInto(steppedExportPhys, exportPhys);
            }
            drawPhys = steppedExportPhys;
          } else if (stepFps > 0) {
            drawPhys = steppedExportPhys;
          }

          const invDt = dt > 0.001 ? 1 / dt : 60;
          const liveVx = Math.max(
            -2.5,
            Math.min(
              2.5,
              ((rawEval.params.angleX - prevExAngleX) * 0.06 +
                (rawEval.params.bodyAngleX - prevExBodyX) * 0.08) *
                invDt *
                0.04
            )
          );
          const liveVy = Math.max(
            -2.5,
            Math.min(2.5, (rawEval.params.angleY - prevExAngleY) * 0.06 * invDt * 0.04)
          );
          prevExAngleX = rawEval.params.angleX;
          prevExAngleY = rawEval.params.angleY;
          prevExBodyX = rawEval.params.bodyAngleX;
          if (stepFps === 0 || bucketAdvanced) {
            exSmearVec[0] = stepFps > 0 ? exSmearVec[0] * 0.45 + liveVx * 0.55 : liveVx;
            exSmearVec[1] = stepFps > 0 ? exSmearVec[1] * 0.45 + liveVy * 0.55 : liveVy;
          }

          const ep = drawEval.params;
          const baseCam = cameraRef.current;
          const shakeAmt = (ep.camShake ?? 0) * 0.015;
          const effCam: CameraTransform = {
            zoom: Math.max(0.5, Math.min(3.0, baseCam.zoom * (ep.camZoom ?? 1.0))),
            panX: baseCam.panX + (ep.camPanX ?? 0) + Math.sin(drawTime * 42) * shakeAmt,
            panY: baseCam.panY + (ep.camPanY ?? 0) + Math.cos(drawTime * 53) * shakeAmt,
          };
          renderer.render(modelRef.current, ep, drawPhys, effCam, {
            showMesh: false,
            highlightedPartId: null,
            ultraMesh: settingsRef.current.ultraMesh,
            visibilityOverrides: drawEval.visibility,
            zOverrides: drawEval.zOverrides,
            customPins: drawEval.customPins,
            postFx,
            timeSec: drawTime,
            smearVec: exSmearVec,
          });
        };
        const resetBeforeRender = () => {
          exportPhys = createInitialPhysicsState();
          lastExportBucket = -1;
          lastSecExportBucket = -1;
          lastEvalRes = null;
          prevExAngleX = 0;
          prevExAngleY = 0;
          prevExBodyX = 0;
          exSmearVec[0] = 0;
          exSmearVec[1] = 0;
        };

        if (opts.target === 'folder') {
          return exportPngSequenceToDirectory(
            canvas,
            modelRef.current,
            cameraRef.current,
            settingsRef.current.background,
            {
              transparent: opts.transparent,
              fps: opts.fps,
              durationSec: opts.durationSec,
              startSec: opts.startSec,
              framing: opts.framing,
              resolution: opts.resolution,
              seamlessLoop: opts.seamlessLoop,
              folderPrefix: modelRef.current.name,
              onProgress: opts.onProgress,
              renderAtTime,
              resetBeforeRender,
            }
          );
        }

        return exportPngSequenceZip(
          canvas,
          modelRef.current,
          cameraRef.current,
          settingsRef.current.background,
          {
            transparent: opts.transparent,
            fps: opts.fps,
            durationSec: opts.durationSec,
            startSec: opts.startSec,
            framing: opts.framing,
            resolution: opts.resolution,
            seamlessLoop: opts.seamlessLoop,
            onProgress: opts.onProgress,
            renderAtTime,
            resetBeforeRender,
          }
        );
      },
      async exportRangePngBlobs(opts) {
        const canvas = canvasRef.current;
        const renderer = rendererRef.current;
        if (!canvas || !renderer) {
          throw new Error(tRef.current('stage.notReady'));
        }
        let exportPhys = createInitialPhysicsState();
        const steppedExportPhys = createInitialPhysicsState();
        let lastExportBucket = -1;
        let lastSecExportBucket = -1;
        let lastEvalRes: StageTimelineEvalResult | null = null;
        let prevExAngleX = 0;
        let prevExAngleY = 0;
        let prevExBodyX = 0;
        const exSmearVec: [number, number] = [0, 0];
        const links = smartLinksRef.current;
        const renderAtTime = (timeSec: number, dt: number) => {
          const postFx = settingsRef.current.postFx;
          const stepFps = stepFpsForPostFx(postFx);
          const secFps =
            postFx?.secondaryFps && postFx.secondaryFps > 0
              ? Math.min(60, Math.max(1, Math.round(postFx.secondaryFps)))
              : 0;
          const rawEval = opts.evaluateAt(timeSec);
          if (settingsRef.current.autoBlink) {
            const blinkMul = evaluateDeterministicBlink(timeSec, timelineSeedRef.current);
            rawEval.params.eyeLOpen *= blinkMul;
            rawEval.params.eyeROpen *= blinkMul;
          }
          if (links && links.length > 0) {
            applySmartLinksAtTime(rawEval.params, links, timeSec, (t) => opts.evaluateAt(t).params);
          }
          const bakedTrack = bakedPhysicsRefRef.current?.current ?? null;
          if (bakedTrack) {
            sampleBakedPhysics(bakedTrack, timeSec, exportPhys, rawEval.params.physicsMix ?? 1);
          } else {
            stepPhysics(exportPhys, rawEval.params, dt, settingsRef.current.physicsEnabled);
          }
          let drawEval = rawEval;
          let drawPhys = exportPhys;
          let drawTime = timeSec;
          let bucketAdvanced = false;
          if (stepFps > 0) {
            const bucket = Math.floor(timeSec * stepFps);
            if (bucket !== lastExportBucket || !lastEvalRes) {
              lastExportBucket = bucket;
              bucketAdvanced = true;
              const qTime = bucket / stepFps;
              const qEval = opts.evaluateAt(qTime);
              if (settingsRef.current.autoBlink) {
                const blinkMul = evaluateDeterministicBlink(qTime, timelineSeedRef.current);
                qEval.params.eyeLOpen *= blinkMul;
                qEval.params.eyeROpen *= blinkMul;
              }
              if (links && links.length > 0) {
                applySmartLinksAtTime(qEval.params, links, qTime, (t) => opts.evaluateAt(t).params);
              }
              lastEvalRes = qEval;
              if (secFps === 0) copyPhysicsInto(steppedExportPhys, exportPhys);
            }
            drawEval = lastEvalRes;
            drawTime = lastExportBucket / stepFps;
          }
          if (secFps > 0) {
            const secBucket = Math.floor(timeSec * secFps);
            if (secBucket !== lastSecExportBucket) {
              lastSecExportBucket = secBucket;
              copyPhysicsInto(steppedExportPhys, exportPhys);
            }
            drawPhys = steppedExportPhys;
          } else if (stepFps > 0) {
            drawPhys = steppedExportPhys;
          }

          const invDt = dt > 0.001 ? 1 / dt : 60;
          const liveVx = Math.max(
            -2.5,
            Math.min(
              2.5,
              ((rawEval.params.angleX - prevExAngleX) * 0.06 +
                (rawEval.params.bodyAngleX - prevExBodyX) * 0.08) *
                invDt *
                0.04
            )
          );
          const liveVy = Math.max(
            -2.5,
            Math.min(2.5, (rawEval.params.angleY - prevExAngleY) * 0.06 * invDt * 0.04)
          );
          prevExAngleX = rawEval.params.angleX;
          prevExAngleY = rawEval.params.angleY;
          prevExBodyX = rawEval.params.bodyAngleX;
          if (stepFps === 0 || bucketAdvanced) {
            exSmearVec[0] = stepFps > 0 ? exSmearVec[0] * 0.45 + liveVx * 0.55 : liveVx;
            exSmearVec[1] = stepFps > 0 ? exSmearVec[1] * 0.45 + liveVy * 0.55 : liveVy;
          }

          const ep = drawEval.params;
          const baseCam = cameraRef.current;
          const shakeAmt = (ep.camShake ?? 0) * 0.015;
          const effCam: CameraTransform = {
            zoom: Math.max(0.5, Math.min(3.0, baseCam.zoom * (ep.camZoom ?? 1.0))),
            panX: baseCam.panX + (ep.camPanX ?? 0) + Math.sin(drawTime * 42) * shakeAmt,
            panY: baseCam.panY + (ep.camPanY ?? 0) + Math.cos(drawTime * 53) * shakeAmt,
          };
          renderer.render(modelRef.current, ep, drawPhys, effCam, {
            showMesh: false,
            highlightedPartId: null,
            ultraMesh: settingsRef.current.ultraMesh,
            visibilityOverrides: drawEval.visibility,
            zOverrides: drawEval.zOverrides,
            customPins: drawEval.customPins,
            postFx,
            timeSec: drawTime,
            smearVec: exSmearVec,
          });
        };
        const resetBeforeRender = () => {
          exportPhys = createInitialPhysicsState();
          lastExportBucket = -1;
          lastSecExportBucket = -1;
          lastEvalRes = null;
          prevExAngleX = 0;
          prevExAngleY = 0;
          prevExBodyX = 0;
          exSmearVec[0] = 0;
          exSmearVec[1] = 0;
        };
        return renderPngFramesBatch(
          canvas,
          modelRef.current,
          cameraRef.current,
          settingsRef.current.background,
          {
            transparent: opts.transparent,
            fps: opts.fps,
            startSec: opts.startSec,
            endSec: opts.endSec,
            framing: opts.framing,
            resolution: opts.resolution,
            seamlessLoop: opts.seamlessLoop,
            onProgress: opts.onProgress,
            renderAtTime,
            resetBeforeRender,
          }
        );
      },
      async exportAnimated(opts) {
        const canvas = canvasRef.current;
        const renderer = rendererRef.current;
        if (!canvas || !renderer) {
          throw new Error(tRef.current('stage.notReady'));
        }
        let exportPhys = createInitialPhysicsState();
        const steppedExportPhys = createInitialPhysicsState();
        let lastExportBucket = -1;
        let lastSecExportBucket = -1;
        let lastEvalRes: StageTimelineEvalResult | null = null;
        let prevExAngleX = 0;
        let prevExAngleY = 0;
        let prevExBodyX = 0;
        const exSmearVec: [number, number] = [0, 0];
        const links = smartLinksRef.current;
        const renderAtTime = (timeSec: number, dt: number) => {
          const postFx = settingsRef.current.postFx;
          const stepFps = stepFpsForPostFx(postFx);
          const secFps =
            postFx?.secondaryFps && postFx.secondaryFps > 0
              ? Math.min(60, Math.max(1, Math.round(postFx.secondaryFps)))
              : 0;
          const rawEval = opts.evaluateAt(timeSec);
          if (settingsRef.current.autoBlink) {
            const blinkMul = evaluateDeterministicBlink(timeSec, timelineSeedRef.current);
            rawEval.params.eyeLOpen *= blinkMul;
            rawEval.params.eyeROpen *= blinkMul;
          }
          if (links && links.length > 0) {
            applySmartLinksAtTime(rawEval.params, links, timeSec, (t) => opts.evaluateAt(t).params);
          }
          const bakedTrack = bakedPhysicsRefRef.current?.current ?? null;
          if (bakedTrack) {
            sampleBakedPhysics(bakedTrack, timeSec, exportPhys, rawEval.params.physicsMix ?? 1);
          } else {
            stepPhysics(exportPhys, rawEval.params, dt, settingsRef.current.physicsEnabled);
          }

          let drawEval = rawEval;
          let drawPhys = exportPhys;
          let drawTime = timeSec;
          let bucketAdvanced = false;
          if (stepFps > 0) {
            const bucket = Math.floor(timeSec * stepFps);
            if (bucket !== lastExportBucket || !lastEvalRes) {
              lastExportBucket = bucket;
              bucketAdvanced = true;
              const qTime = bucket / stepFps;
              const qEval = opts.evaluateAt(qTime);
              if (settingsRef.current.autoBlink) {
                const blinkMul = evaluateDeterministicBlink(qTime, timelineSeedRef.current);
                qEval.params.eyeLOpen *= blinkMul;
                qEval.params.eyeROpen *= blinkMul;
              }
              if (links && links.length > 0) {
                applySmartLinksAtTime(qEval.params, links, qTime, (t) => opts.evaluateAt(t).params);
              }
              lastEvalRes = qEval;
              if (secFps === 0) copyPhysicsInto(steppedExportPhys, exportPhys);
            }
            drawEval = lastEvalRes;
            drawTime = lastExportBucket / stepFps;
          }
          if (secFps > 0) {
            const secBucket = Math.floor(timeSec * secFps);
            if (secBucket !== lastSecExportBucket) {
              lastSecExportBucket = secBucket;
              copyPhysicsInto(steppedExportPhys, exportPhys);
            }
            drawPhys = steppedExportPhys;
          } else if (stepFps > 0) {
            drawPhys = steppedExportPhys;
          }

          const invDt = dt > 0.001 ? 1 / dt : 60;
          const liveVx = Math.max(
            -2.5,
            Math.min(
              2.5,
              ((rawEval.params.angleX - prevExAngleX) * 0.06 +
                (rawEval.params.bodyAngleX - prevExBodyX) * 0.08) *
                invDt *
                0.04
            )
          );
          const liveVy = Math.max(
            -2.5,
            Math.min(2.5, (rawEval.params.angleY - prevExAngleY) * 0.06 * invDt * 0.04)
          );
          prevExAngleX = rawEval.params.angleX;
          prevExAngleY = rawEval.params.angleY;
          prevExBodyX = rawEval.params.bodyAngleX;
          if (stepFps === 0 || bucketAdvanced) {
            exSmearVec[0] = stepFps > 0 ? exSmearVec[0] * 0.45 + liveVx * 0.55 : liveVx;
            exSmearVec[1] = stepFps > 0 ? exSmearVec[1] * 0.45 + liveVy * 0.55 : liveVy;
          }

          const ep = drawEval.params;
          const baseCam = cameraRef.current;
          const shakeAmt = (ep.camShake ?? 0) * 0.015;
          const effCam: CameraTransform = {
            zoom: Math.max(0.5, Math.min(3.0, baseCam.zoom * (ep.camZoom ?? 1.0))),
            panX: baseCam.panX + (ep.camPanX ?? 0) + Math.sin(drawTime * 42) * shakeAmt,
            panY: baseCam.panY + (ep.camPanY ?? 0) + Math.cos(drawTime * 53) * shakeAmt,
          };
          renderer.render(modelRef.current, ep, drawPhys, effCam, {
            showMesh: false,
            highlightedPartId: null,
            ultraMesh: settingsRef.current.ultraMesh,
            visibilityOverrides: drawEval.visibility,
            zOverrides: drawEval.zOverrides,
            customPins: drawEval.customPins,
            postFx,
            timeSec: drawTime,
            smearVec: exSmearVec,
          });
        };
        const resetBeforeRender = () => {
          exportPhys = createInitialPhysicsState();
          lastExportBucket = -1;
          lastSecExportBucket = -1;
          lastEvalRes = null;
          prevExAngleX = 0;
          prevExAngleY = 0;
          prevExBodyX = 0;
          exSmearVec[0] = 0;
          exSmearVec[1] = 0;
        };

        return exportAnimatedClip(
          canvas,
          modelRef.current,
          cameraRef.current,
          settingsRef.current.background,
          {
            format: opts.format,
            transparent: opts.transparent,
            fps: opts.fps,
            maxDimension: opts.maxDimension,
            durationSec: opts.durationSec,
            framing: opts.framing,
            seamlessLoop: opts.seamlessLoop,
            onProgress: opts.onProgress,
            renderAtTime,
            resetBeforeRender,
          }
        );
      },
    }),
    []
  );

  // Pointer tracking state (auto-releases after ~1.8s of mouse stillness so idle playback resumes!)
  const pointerTargetRef = useRef({ active: false, nx: 0, ny: 0, lastMovedAt: 0 });
  const lastClientPosRef = useRef({ x: -9999, y: -9999 });
  const dragStateRef = useRef<{
    mode: 'none' | 'look' | 'pan';
    startX: number;
    startY: number;
    moved: boolean;
    origPanX: number;
    origPanY: number;
  }>({ mode: 'none', startX: 0, startY: 0, moved: false, origPanX: 0, origPanY: 0 });

  const [draggingPin, setDraggingPin] = useState<LandmarkPinKey | null>(null);

  // Reset camera when requested
  useEffect(() => {
    if (resetCameraTrigger > 0) {
      setCamera({ panX: 0, panY: 0.015, zoom: 1.0 });
    }
  }, [resetCameraTrigger]);

  // Trigger bounce impulse when bounce motion starts
  useEffect(() => {
    if (activeMotion?.id === 'bounce') {
      triggerBounceImpulse(physicsRef.current, 1.15);
    }
  }, [activeMotion]);

  // Register global Phase-2 Motion Capture Bus (for future webcam / MediaPipe FaceLandmarker)
  useEffect(() => {
    window.__NANO_LIVE2D_BUS__ = {
      pushFrame(frame: MocapFrame) {
        externalMocapRef.current = { frame, receivedAt: performance.now() };
      },
      clearExternal() {
        externalMocapRef.current = null;
      },
      getLastParams() {
        return { ...smoothParamsRef.current };
      },
    };
    return () => {
      delete window.__NANO_LIVE2D_BUS__;
    };
  }, []);

  // Initialize WebGL Renderer & main animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let renderer: Live2DWebGLRenderer;
    try {
      renderer = new Live2DWebGLRenderer(canvas);
      rendererRef.current = renderer;
      setWebglError(null);
    } catch (err: any) {
      setWebglError(err?.message || tRef.current('stage.webglInitFailed'));
      return;
    }

    renderer.syncParts(modelRef.current.parts, Boolean(settingsRef.current.ultraMesh));

    let rafId = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsLastReport = performance.now();
    let lastUiSync = 0;
    const steppedParams: RigParams = { ...smoothParamsRef.current };
    const steppedPhys = createInitialPhysicsState();
    let lastStepBucket = -1;
    let lastSecStepBucket = -1;
    let prevSmearAngleX = smoothParamsRef.current.angleX;
    let prevSmearAngleY = smoothParamsRef.current.angleY;
    let prevSmearBodyX = smoothParamsRef.current.bodyAngleX;
    const smearVecPool: [number, number] = [0, 0];

    // Auto-blink state machine
    let nextBlinkAt = performance.now() + 2600;
    let blinkStartAt = -1;
    const blinkDuration = 220;

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.resize(rect.width, rect.height, dpr);
    };
    handleResize();
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const s = settingsRef.current;
      const isTl = timelineActiveRef.current;
      const base = (isTl && timelineParamsRefRef.current?.current) || manualParamsRef.current;
      const target: RigParams = { ...base };

      // 1) Auto Breathing
      if (s.autoBreath) {
        const breathWave = 0.5 + 0.5 * Math.sin(now * 0.0021);
        target.breath = Math.min(1, Math.max(0, base.breath + breathWave * 0.65));
      }

      // 2) Cursor / Drag Follow (Circular Soft-Clamp; auto-yields after 1.8s of mouse stillness,
      // and ignores passive hover while recording so clicking "Stop Record" never jerks the gaze!)
      const isDraggingLook = dragStateRef.current.mode === 'look';
      const pointerFresh =
        pointerTargetRef.current.active &&
        (isDraggingLook || (!isRecordingRef.current && now - pointerTargetRef.current.lastMovedAt < 1800));
      const pointerTracking = Boolean(s.dragFollow && !s.editLandmarks && pointerFresh);
      if (pointerTracking) {
        const { nx, ny } = pointerTargetRef.current;
        const r = Math.hypot(nx, ny);
        const softScale = r > 1e-4 ? Math.tanh(r * 1.05) / r : 0;
        const mx = nx * softScale;
        const my = ny * softScale;
        target.angleX = Math.max(-30, Math.min(30, base.angleX + mx * 20));
        target.angleY = Math.max(-30, Math.min(30, base.angleY - my * 16));
        target.angleZ = Math.max(-30, Math.min(30, base.angleZ + mx * 6.5));
        target.eyeBallX = Math.max(-1, Math.min(1, base.eyeBallX + mx * 0.95));
        target.eyeBallY = Math.max(-1, Math.min(1, base.eyeBallY - my * 0.85));
        target.bodyAngleX = Math.max(-10, Math.min(10, base.bodyAngleX + mx * 3.4));
        target.bodyAngleZ = Math.max(-10, Math.min(10, base.bodyAngleZ + mx * 2.0));
      }

      // 2.5) Subtle continuous organic sway between dock combos so the character always feels alive
      const desiredMicro = !isTl && (s.autoIdle || isRecordingRef.current) && !s.editLandmarks && !pointerTracking ? 1 : 0;
      const microRate = desiredMicro < idleMicroWeightRef.current ? 10 : 4;
      idleMicroWeightRef.current +=
        (desiredMicro - idleMicroWeightRef.current) * (1 - Math.exp(-microRate * dt));
      if (idleMicroWeightRef.current > 0.005) {
        const micro = evaluateOrganicIdle(now * 0.001);
        const mw = idleMicroWeightRef.current * (activeMotionRef.current ? 0.35 : 0.65);
        if (micro.angleX !== undefined) target.angleX = Math.max(-30, Math.min(30, target.angleX + micro.angleX * mw));
        if (micro.angleY !== undefined) target.angleY = Math.max(-30, Math.min(30, target.angleY + micro.angleY * mw));
        if (micro.angleZ !== undefined) target.angleZ = Math.max(-30, Math.min(30, target.angleZ + micro.angleZ * mw));
        if (micro.bodyAngleX !== undefined) target.bodyAngleX = Math.max(-10, Math.min(10, target.bodyAngleX + micro.bodyAngleX * mw));
        if (micro.bodyAngleZ !== undefined) target.bodyAngleZ = Math.max(-10, Math.min(10, target.bodyAngleZ + micro.bodyAngleZ * mw));
        if (micro.eyeBallX !== undefined) target.eyeBallX = Math.max(-1, Math.min(1, target.eyeBallX + micro.eyeBallX * mw));
        if (micro.eyeBallY !== undefined) target.eyeBallY = Math.max(-1, Math.min(1, target.eyeBallY + micro.eyeBallY * mw));
      }

      // 3) Procedural Motion Override
      const motion = activeMotionRef.current;
      if (motion) {
        const preset = MOTION_PRESETS.find((m) => m.id === motion.id);
        const dur = preset?.durationMs || 1500;
        const t = (now - motion.startedAt) / dur;
        if (t >= 1) {
          onMotionComplete();
        } else {
          const ov = evaluateMotion(motion.id, t);
          if (ov.angleX !== undefined) target.angleX = Math.max(-30, Math.min(30, target.angleX + ov.angleX));
          if (ov.angleY !== undefined) target.angleY = Math.max(-30, Math.min(30, target.angleY + ov.angleY));
          if (ov.angleZ !== undefined) target.angleZ = Math.max(-30, Math.min(30, target.angleZ + ov.angleZ));
          if (ov.bodyAngleX !== undefined) target.bodyAngleX = Math.max(-10, Math.min(10, target.bodyAngleX + ov.bodyAngleX));
          if (ov.bodyAngleZ !== undefined) target.bodyAngleZ = Math.max(-10, Math.min(10, target.bodyAngleZ + ov.bodyAngleZ));
          if (ov.eyeLOpen !== undefined) target.eyeLOpen = Math.max(0, Math.min(1, target.eyeLOpen * ov.eyeLOpen));
          if (ov.eyeROpen !== undefined) target.eyeROpen = Math.max(0, Math.min(1, target.eyeROpen * ov.eyeROpen));
          if (ov.mouthOpenY !== undefined) target.mouthOpenY = Math.max(target.mouthOpenY, ov.mouthOpenY);
          if (ov.browY !== undefined) target.browY = Math.max(-1, Math.min(1, target.browY + ov.browY));
          if (ov.eyeBallX !== undefined) target.eyeBallX = Math.max(-1, Math.min(1, target.eyeBallX + ov.eyeBallX));
          if (ov.eyeBallY !== undefined) target.eyeBallY = Math.max(-1, Math.min(1, target.eyeBallY + ov.eyeBallY));
          if (ov.cheekBlush !== undefined) target.cheekBlush = Math.max(0, Math.min(1, target.cheekBlush + ov.cheekBlush));
          if (ov.wind !== undefined) target.wind = Math.max(target.wind, ov.wind);
        }
      }

      // 4) Auto Blink (deterministic Mulberry32 in Timeline mode; organic in Studio mode)
      if (s.autoBlink) {
        if (isTl && timelineTimeRefRef.current) {
          const blinkMul = evaluateDeterministicBlink(
            timelineTimeRefRef.current.current,
            timelineSeedRef.current
          );
          target.eyeLOpen *= blinkMul;
          target.eyeROpen *= blinkMul;
        } else {
          if (blinkStartAt < 0 && now >= nextBlinkAt) {
            blinkStartAt = now;
          }
          if (blinkStartAt >= 0) {
            const bt = (now - blinkStartAt) / blinkDuration;
            if (bt >= 1) {
              blinkStartAt = -1;
              const doubleBlink = Math.random() < 0.22;
              nextBlinkAt = now + (doubleBlink ? 240 : 2400 + Math.random() * 3200);
            } else {
              const closeAmt = Math.sin(bt * Math.PI);
              target.eyeLOpen *= 1 - closeAmt;
              target.eyeROpen *= 1 - closeAmt;
            }
          }
        }
      }

      // 5) Future Phase-2 External MoCap Frame Override (if fresh within 250ms)
      if (externalMocapRef.current && now - externalMocapRef.current.receivedAt < 250) {
        Object.assign(target, externalMocapRef.current.frame.params);
      }

      // 6) Lightweight 0-GC Smart Links with Follow-Through Auto-Delay
      if (smartLinksRef.current && smartLinksRef.current.length > 0) {
        const evalTlAt = isTl ? evaluateTimelineParamsAtRefRef.current?.current : null;
        if (isTl && evalTlAt && timelineTimeRefRef.current) {
          applySmartLinksAtTime(
            target,
            smartLinksRef.current,
            timelineTimeRefRef.current.current,
            evalTlAt
          );
        } else {
          applySmartLinksWithDelay(
            target,
            smartLinksRef.current,
            smartLinkDelayBufRef.current,
            now * 0.001
          );
        }
      }

      // Smooth exponential damping for silky Live2D feel (snappier in Timeline mode for crisp Pop beats & scrubbing)
      const lerpFast = 1 - Math.exp((isTl ? -40 : -18) * dt);
      const lerpMed = 1 - Math.exp((isTl ? -34 : -11) * dt);
      const lerpHead = 1 - Math.exp((isTl ? -30 : -8.5) * dt);
      const sp = smoothParamsRef.current;

      sp.angleX += (target.angleX - sp.angleX) * lerpHead;
      sp.angleY += (target.angleY - sp.angleY) * lerpHead;
      sp.angleZ += (target.angleZ - sp.angleZ) * lerpHead;
      sp.eyeLOpen += (target.eyeLOpen - sp.eyeLOpen) * lerpFast;
      sp.eyeROpen += (target.eyeROpen - sp.eyeROpen) * lerpFast;
      sp.eyeBallX += (target.eyeBallX - sp.eyeBallX) * lerpFast;
      sp.eyeBallY += (target.eyeBallY - sp.eyeBallY) * lerpFast;
      sp.browY += (target.browY - sp.browY) * lerpMed;
      sp.browL = (sp.browL ?? 0) + ((target.browL ?? 0) - (sp.browL ?? 0)) * lerpFast;
      sp.browR = (sp.browR ?? 0) + ((target.browR ?? 0) - (sp.browR ?? 0)) * lerpFast;
      sp.browAngle = (sp.browAngle ?? 0) + ((target.browAngle ?? 0) - (sp.browAngle ?? 0)) * lerpMed;
      sp.eyeWide = (sp.eyeWide ?? 0) + ((target.eyeWide ?? 0) - (sp.eyeWide ?? 0)) * lerpFast;
      sp.pupilScale = (sp.pupilScale ?? 0) + ((target.pupilScale ?? 0) - (sp.pupilScale ?? 0)) * lerpFast;
      sp.mouthOpenY += (target.mouthOpenY - sp.mouthOpenY) * lerpFast;
      sp.mouthForm = (sp.mouthForm ?? 0) + ((target.mouthForm ?? 0) - (sp.mouthForm ?? 0)) * lerpFast;
      sp.mouthX = (sp.mouthX ?? 0) + ((target.mouthX ?? 0) - (sp.mouthX ?? 0)) * lerpFast;
      sp.noseY = (sp.noseY ?? 0) + ((target.noseY ?? 0) - (sp.noseY ?? 0)) * lerpMed;
      sp.eyeSmile = (sp.eyeSmile ?? 0) + ((target.eyeSmile ?? 0) - (sp.eyeSmile ?? 0)) * lerpFast;
      sp.cheekBlush += (target.cheekBlush - sp.cheekBlush) * lerpMed;
      sp.bodyAngleX += (target.bodyAngleX - sp.bodyAngleX) * lerpHead;
      sp.bodyAngleY = (sp.bodyAngleY ?? 0) + ((target.bodyAngleY ?? 0) - (sp.bodyAngleY ?? 0)) * lerpHead;
      sp.bodyAngleZ += (target.bodyAngleZ - sp.bodyAngleZ) * lerpHead;
      sp.hipSwayX = (sp.hipSwayX ?? 0) + ((target.hipSwayX ?? 0) - (sp.hipSwayX ?? 0)) * lerpHead;
      sp.hipTiltZ = (sp.hipTiltZ ?? 0) + ((target.hipTiltZ ?? 0) - (sp.hipTiltZ ?? 0)) * lerpHead;
      sp.breath += (target.breath - sp.breath) * lerpMed;
      sp.physicsStrength = target.physicsStrength;
      sp.bustPhysics = target.bustPhysics;
      sp.hairPhysics = target.hairPhysics;
      sp.wind += (target.wind - sp.wind) * lerpMed;
      sp.camZoom = (sp.camZoom ?? 1) + ((target.camZoom ?? 1) - (sp.camZoom ?? 1)) * lerpFast;
      sp.camPanX = (sp.camPanX ?? 0) + ((target.camPanX ?? 0) - (sp.camPanX ?? 0)) * lerpFast;
      sp.camPanY = (sp.camPanY ?? 0) + ((target.camPanY ?? 0) - (sp.camPanY ?? 0)) * lerpFast;
      sp.camShake = (sp.camShake ?? 0) + ((target.camShake ?? 0) - (sp.camShake ?? 0)) * lerpFast;
      sp.fxRimLight = (sp.fxRimLight ?? 0) + ((target.fxRimLight ?? 0) - (sp.fxRimLight ?? 0)) * lerpFast;
      sp.fxLineBoil = (sp.fxLineBoil ?? 0) + ((target.fxLineBoil ?? 0) - (sp.fxLineBoil ?? 0)) * lerpFast;
      sp.fxChromatic = (sp.fxChromatic ?? 0) + ((target.fxChromatic ?? 0) - (sp.fxChromatic ?? 0)) * lerpFast;
      sp.fxImpact = (sp.fxImpact ?? 0) + ((target.fxImpact ?? 0) - (sp.fxImpact ?? 0)) * lerpFast;
      sp.fxBloom = (sp.fxBloom ?? 0) + ((target.fxBloom ?? 0) - (sp.fxBloom ?? 0)) * lerpFast;
      sp.squashStretch =
        (sp.squashStretch ?? 0) + ((target.squashStretch ?? 0) - (sp.squashStretch ?? 0)) * lerpFast;
      sp.physicsMix =
        (sp.physicsMix ?? 1) + ((target.physicsMix ?? 1) - (sp.physicsMix ?? 1)) * lerpFast;

      // Sample puppet overdub frame (captures mouse drag-look + XY pad + manual edits)
      if (isPuppetRecordingRef.current && onPuppetFrameSampleRef.current) {
        onPuppetFrameSampleRef.current(sp);
      }

      // Advance spring-damper physics OR sample 0-GC Baked Physics Track in Timeline mode
      const bakedTrack = isTl ? bakedPhysicsRefRef.current?.current ?? null : null;
      if (bakedTrack && timelineTimeRefRef.current) {
        sampleBakedPhysics(
          bakedTrack,
          timelineTimeRefRef.current.current,
          physicsRef.current,
          sp.physicsMix ?? 1
        );
      } else {
        stepPhysics(physicsRef.current, sp, dt, s.physicsEnabled);
      }

      // Quantize rendered pose/physics when Stepped Anime Timing (0..60 FPS + optional On-Twos secondaryFps) is active
      const postFx = s.postFx;
      const stepFps = stepFpsForPostFx(postFx);
      const secFps =
        postFx?.secondaryFps && postFx.secondaryFps > 0
          ? Math.min(60, Math.max(1, Math.round(postFx.secondaryFps)))
          : 0;
      let drawParams = sp;
      let drawPhys = physicsRef.current;
      let drawTimeSec = now * 0.001;
      let stepBucketAdvanced = false;
      if (stepFps > 0) {
        const bucket = Math.floor(drawTimeSec * stepFps);
        if (bucket !== lastStepBucket) {
          lastStepBucket = bucket;
          stepBucketAdvanced = true;
          Object.assign(steppedParams, sp);
          if (secFps === 0) copyPhysicsInto(steppedPhys, physicsRef.current);
        }
        drawParams = steppedParams;
        drawTimeSec = bucket / stepFps;
      } else {
        lastStepBucket = -1;
      }
      if (secFps > 0) {
        const secBucket = Math.floor((now * 0.001) * secFps);
        if (secBucket !== lastSecStepBucket) {
          lastSecStepBucket = secBucket;
          copyPhysicsInto(steppedPhys, physicsRef.current);
        }
        drawPhys = steppedPhys;
      } else if (stepFps > 0) {
        drawPhys = steppedPhys;
      } else {
        lastSecStepBucket = -1;
      }

      // Compute lightweight 0-GC head/body velocity vector for 2D Velocity Smear
      // Use live unquantized `sp` and hold across stepped anime frames so smear never flickers at 12/24fps
      const invDt = dt > 0.001 ? 1 / dt : 60;
      const liveVx = Math.max(
        -2.5,
        Math.min(2.5, ((sp.angleX - prevSmearAngleX) * 0.06 + (sp.bodyAngleX - prevSmearBodyX) * 0.08) * invDt * 0.04)
      );
      const liveVy = Math.max(-2.5, Math.min(2.5, ((sp.angleY - prevSmearAngleY) * 0.06) * invDt * 0.04));
      prevSmearAngleX = sp.angleX;
      prevSmearAngleY = sp.angleY;
      prevSmearBodyX = sp.bodyAngleX;
      if (stepFps === 0 || stepBucketAdvanced) {
        smearVecPool[0] = stepFps > 0 ? smearVecPool[0] * 0.45 + liveVx * 0.55 : liveVx;
        smearVecPool[1] = stepFps > 0 ? smearVecPool[1] * 0.45 + liveVy * 0.55 : liveVy;
      }

      // Combine user camera with Timeline Camera Track (zoom/pan/beat shake)
      const baseCam = cameraRef.current;
      const shakeAmt = isTl ? (drawParams.camShake ?? 0) * 0.015 : 0;
      const effCam: CameraTransform = isTl
        ? {
            zoom: Math.max(0.5, Math.min(3.0, baseCam.zoom * (drawParams.camZoom ?? 1.0))),
            panX:
              baseCam.panX +
              (drawParams.camPanX ?? 0) +
              (shakeAmt > 0.0002 ? Math.sin(drawTimeSec * 42) * shakeAmt : 0),
            panY:
              baseCam.panY +
              (drawParams.camPanY ?? 0) +
              (shakeAmt > 0.0002 ? Math.cos(drawTimeSec * 53) * shakeAmt : 0),
          }
        : baseCam;
      effCamRef.current = effCam;

      // Render WebGL Live2D ArtMeshes + Single-FBO Post-FX + Onion Skinning (preview only)
      const activeGhosts =
        !recorderRef.current && isTl ? onionSkinGhostsRefRef.current?.current ?? undefined : undefined;
      renderer.render(modelRef.current, drawParams, drawPhys, effCam, {
        showMesh: s.showMesh,
        highlightedPartId: recorderRef.current ? null : highlightedPartRef.current,
        ultraMesh: s.ultraMesh,
        visibilityOverrides: isTl ? timelineVisRefRef.current?.current ?? null : null,
        zOverrides: isTl ? timelineZOverridesRefRef.current?.current ?? null : null,
        customPins: isTl ? timelinePinsRefRef.current?.current : modelRef.current.customPins,
        postFx,
        timeSec: drawTimeSec,
        smearVec: smearVecPool,
        ghostPasses: activeGhosts,
      });

      // Synchronously composite fresh WebGL backbuffer onto tight-framed portrait recording canvas
      if (recorderRef.current) {
        recorderRef.current.captureFrame(canvas, now);
      }

      // Report live FPS
      fpsFrames++;
      if (now - fpsLastReport >= 450) {
        const fps = Math.round((fpsFrames * 1000) / (now - fpsLastReport));
        onFpsUpdate(fps);
        fpsFrames = 0;
        fpsLastReport = now;
      }

      // Throttled live readout callback (15Hz)
      if (onEffectiveParamsSample && now - lastUiSync > 66) {
        lastUiSync = now;
        onEffectiveParamsSample({ ...sp });
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      if (recorderRef.current) {
        void recorderRef.current.stop();
        recorderRef.current = null;
      }
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  // Sync textures & mesh density whenever parts or ultraMesh change
  useEffect(() => {
    rendererRef.current?.syncParts(model.parts, Boolean(settings.ultraMesh));
  }, [model.parts, settings.ultraMesh]);

  // Coordinate conversions for interactive Landmark Calibration overlay
  const normToStagePercent = (nx: number, ny: number): { left: string; top: string } => {
    const el = containerRef.current;
    if (!el) return { left: `${nx * 100}%`, top: `${ny * 100}%` };
    const rect = el.getBoundingClientRect();
    const mw = model.width || 864;
    const mh = model.height || 1152;
    const activeCam = timelineActive ? effCamRef.current : camera;
    const scale = Math.min(rect.width / mw, rect.height / mh) * 0.92 * activeCam.zoom;
    const px = (nx - 0.5) * mw * scale + rect.width * 0.5 + activeCam.panX * rect.width;
    const py = (ny - 0.5) * mh * scale + rect.height * 0.5 + activeCam.panY * rect.height;
    return {
      left: `${(px / Math.max(1, rect.width)) * 100}%`,
      top: `${(py / Math.max(1, rect.height)) * 100}%`,
    };
  };

  const clientToNorm = (clientX: number, clientY: number): { x: number; y: number } => {
    const el = containerRef.current;
    if (!el) return { x: 0.5, y: 0.5 };
    const rect = el.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const mw = model.width || 864;
    const mh = model.height || 1152;
    const activeCam = timelineActive ? effCamRef.current : camera;
    const scale = Math.min(rect.width / mw, rect.height / mh) * 0.92 * activeCam.zoom;
    const nx = (px - rect.width * 0.5 - activeCam.panX * rect.width) / (mw * scale) + 0.5;
    const ny = (py - rect.height * 0.5 - activeCam.panY * rect.height) / (mh * scale) + 0.5;
    return {
      x: Math.max(0.02, Math.min(0.98, nx)),
      y: Math.max(0.02, Math.min(0.98, ny)),
    };
  };

  const updatePointerLook = (clientX: number, clientY: number, forceActivate = false) => {
    const el = containerRef.current;
    if (!el) return;
    const dist = Math.hypot(clientX - lastClientPosRef.current.x, clientY - lastClientPosRef.current.y);
    if (!forceActivate && dist < 2.5) return;
    lastClientPosRef.current = { x: clientX, y: clientY };
    const rect = el.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
    pointerTargetRef.current = {
      active: true,
      nx: Math.max(-1.8, Math.min(1.8, nx * 1.2)),
      ny: Math.max(-1.8, Math.min(1.8, ny * 1.2)),
      lastMovedAt: performance.now(),
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (draggingPin) return;

    // Track touch pointers for pinch-to-zoom & two-finger pan
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } catch {
        // ignore synthetic/unsupported pointer capture
      }
      if (activeTouchesRef.current.size === 2) {
        const pts = Array.from(activeTouchesRef.current.values());
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        pinchStateRef.current = {
          startDist: dist,
          startMidX: midX,
          startMidY: midY,
          origZoom: cameraRef.current.zoom,
          origPanX: cameraRef.current.panX,
          origPanY: cameraRef.current.panY,
        };
        dragStateRef.current.mode = 'none';
        return;
      }
    }

    if (e.button === 2 || e.button === 1) {
      e.preventDefault();
      dragStateRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
        origPanX: camera.panX,
        origPanY: camera.panY,
      };
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    } else if (e.button === 0) {
      dragStateRef.current = {
        mode: 'look',
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
        origPanX: camera.panX,
        origPanY: camera.panY,
      };
      updatePointerLook(e.clientX, e.clientY, true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    // Handle two-finger pinch zoom & pan on touch screens
    if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size >= 2 && pinchStateRef.current) {
        const pts = Array.from(activeTouchesRef.current.values());
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const ps = pinchStateRef.current;
        const el = containerRef.current;
        const rect = el?.getBoundingClientRect();
        const scaleRatio = dist / ps.startDist;
        const nextZoom = Math.max(0.45, Math.min(2.6, Number((ps.origZoom * scaleRatio).toFixed(3))));
        const dx = rect ? (midX - ps.startMidX) / Math.max(1, rect.width) : 0;
        const dy = rect ? (midY - ps.startMidY) / Math.max(1, rect.height) : 0;
        setCamera({
          zoom: nextZoom,
          panX: ps.origPanX + dx,
          panY: ps.origPanY + dy,
        });
        return;
      }
    }

    if (draggingPin && settings.editLandmarks) {
      const pt = clientToNorm(e.clientX, e.clientY);
      const next: AvatarLandmarks = { ...model.landmarks };
      if (draggingPin === 'leftEye') {
        next.leftEye = { ...next.leftEye, x: pt.x, y: pt.y };
        next.leftBrow = { ...next.leftBrow, x: pt.x, y: Math.max(0.05, pt.y - 0.055) };
        next.leftCheek = { x: pt.x - 0.01, y: Math.min(0.95, pt.y + 0.048) };
      } else if (draggingPin === 'rightEye') {
        next.rightEye = { ...next.rightEye, x: pt.x, y: pt.y };
        next.rightBrow = { ...next.rightBrow, x: pt.x, y: Math.max(0.05, pt.y - 0.055) };
        next.rightCheek = { x: pt.x + 0.01, y: Math.min(0.95, pt.y + 0.048) };
      } else if (draggingPin === 'mouth') {
        next.mouth = { ...next.mouth, x: pt.x, y: pt.y };
      } else if (draggingPin === 'bustCenter') {
        next.bustCenter = { ...next.bustCenter, x: pt.x, y: pt.y };
      } else if (draggingPin === 'waistPivot') {
        next.waistPivot = { x: pt.x, y: pt.y };
      } else {
        next[draggingPin] = { x: pt.x, y: pt.y };
      }
      onLandmarksChange(next);
      return;
    }

    const ds = dragStateRef.current;
    if (ds.mode === 'pan') {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dx = (e.clientX - ds.startX) / rect.width;
      const dy = (e.clientY - ds.startY) / rect.height;
      ds.moved = true;
      setCamera((c) => ({ ...c, panX: ds.origPanX + dx, panY: ds.origPanY + dy }));
      return;
    }

    if (ds.mode === 'look') {
      if (Math.hypot(e.clientX - ds.startX, e.clientY - ds.startY) > 6) {
        ds.moved = true;
      }
      updatePointerLook(e.clientX, e.clientY, true);
    } else if (settings.dragFollow && !settings.editLandmarks) {
      updatePointerLook(e.clientX, e.clientY, true);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
      if (activeTouchesRef.current.size < 2) {
        pinchStateRef.current = null;
      }
    }
    if (draggingPin) {
      setDraggingPin(null);
      return;
    }
    const ds = dragStateRef.current;
    if (ds.mode === 'look' && !ds.moved && !settings.editLandmarks) {
      // Cute click-to-bounce ("ぴょん")
      triggerBounceImpulse(physicsRef.current, 1.0);
    }
    dragStateRef.current.mode = 'none';
    if ((e.currentTarget as HTMLElement).hasPointerCapture?.(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
  };

  const handlePointerLeave = () => {
    if (dragStateRef.current.mode === 'none') {
      pointerTargetRef.current = { active: false, nx: 0, ny: 0, lastMovedAt: 0 };
    }
  };

  // Non-passive native wheel listener for smooth zoom without browser passive-event warnings
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      setCamera((c) => ({
        ...c,
        zoom: Math.max(0.45, Math.min(2.6, Number((c.zoom * factor).toFixed(3)))),
      }));
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, []);

  const bgClass =
    settings.background === 'chroma'
      ? 'bg-stage-chroma'
      : settings.background === 'grid'
      ? 'bg-stage-grid'
      : settings.background === 'ink'
      ? 'bg-stage-ink'
      : 'bg-stage-paper';

  const isDarkStage = settings.background === 'ink';
  const cropColor = isDarkStage ? 'border-white/20' : 'border-[#1a1917]/15';

  const getPinCoord = (key: LandmarkPinKey) => {
    const lm = model.landmarks;
    if (key === 'leftEye') return { x: lm.leftEye.x, y: lm.leftEye.y };
    if (key === 'rightEye') return { x: lm.rightEye.x, y: lm.rightEye.y };
    if (key === 'mouth') return { x: lm.mouth.x, y: lm.mouth.y };
    if (key === 'bustCenter') return { x: lm.bustCenter.x, y: lm.bustCenter.y };
    if (key === 'waistPivot') return lm.waistPivot ?? { x: 0.48, y: 0.8 };
    return lm[key];
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden select-none touch-none transition-colors duration-300 ${bgClass}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Subtle architectural drafting crop marks (hidden on chroma key) */}
      {settings.background !== 'chroma' && (
        <div className="pointer-events-none absolute inset-3 sm:inset-6 z-0">
          <div className={`absolute top-0 left-0 w-3.5 h-3.5 sm:w-4 sm:h-4 border-t-2 border-l-2 ${cropColor}`} />
          <div className={`absolute top-0 right-0 w-3.5 h-3.5 sm:w-4 sm:h-4 border-t-2 border-r-2 ${cropColor}`} />
          <div className={`absolute bottom-3 sm:bottom-14 left-0 w-3.5 h-3.5 sm:w-4 sm:h-4 border-b-2 border-l-2 ${cropColor}`} />
          <div className={`absolute bottom-3 sm:bottom-14 right-0 w-3.5 h-3.5 sm:w-4 sm:h-4 border-b-2 border-r-2 ${cropColor}`} />
          <div
            className={`hidden lg:block absolute top-1 right-6 font-mono-num text-[10px] tracking-widest uppercase ${
              isDarkStage ? 'text-white/50' : 'text-[var(--kr-muted)]'
            }`}
          >
            ARTBOARD · {model.width}×{model.height} · ZOOM {Math.round(camera.zoom * 100)}%{fpsDisplay ? ` · ${fpsDisplay} FPS` : ''}
          </div>
        </div>
      )}

      {/* Static Reference BG overlay (DOM-only behind WebGL canvas; 100% excluded from Alpha/Video export) */}
      {referenceBg && referenceBg.visible && !isRecording && (
        <div
          className="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center overflow-hidden"
          style={{ opacity: referenceBg.opacity }}
        >
          {referenceBg.kind === 'video' ? (
            <video
              src={referenceBg.url}
              autoPlay
              loop
              muted
              playsInline
              className="max-w-full max-h-full object-contain"
            />
          ) : (
            <img
              src={referenceBg.url}
              alt={referenceBg.name || 'Reference BG'}
              className="max-w-full max-h-full object-contain"
            />
          )}
        </div>
      )}

      <canvas ref={canvasRef} className="relative z-10 w-full h-full block cursor-grab active:cursor-grabbing touch-none" />

      {/* Live Puppet Overdub Recording Indicator */}
      {isPuppetRecording && !isRecording && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#7C3AED]/40 bg-[#1A1917]/90 backdrop-blur-sm px-3 py-1 text-[11px] font-semibold text-[#DDD6FE] shadow-lg">
            <span className="w-2 h-2 rounded-full bg-[#A78BFA] animate-ping" />
            <span>PUPPET OVERDUB · Kéo chuột hoặc XY Pad để múa</span>
          </div>
        </div>
      )}

      {/* Optional Export Safe-Frame Guide Overlay (hidden while recording) */}
      {showSafeFrame && !isRecording && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div
            className={`relative border-2 border-dashed ${
              exportFraming === 'full-stage'
                ? 'w-[96%] h-[96%] border-[#254EDB]/60'
                : exportFraming === 'timeline-union'
                  ? 'w-[82%] h-[92%] border-[#0D9488]/65'
                  : 'w-[72%] h-[88%] border-[#E85D2A]/65'
            } rounded-md`}
          >
            <span className="absolute top-1.5 left-2 rounded bg-[#1A1917]/75 px-1.5 py-0.5 text-[9.5px] font-mono-num text-white">
              SAFE FRAME · {exportFraming === 'full-stage' ? 'FULL STAGE' : exportFraming === 'timeline-union' ? 'GỘP TIMELINE' : 'CẮT GỌN'}
            </span>
          </div>
        </div>
      )}

      {webglError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#f4f1ea]/85 backdrop-blur-sm p-6">
          <div className="max-w-md rounded-2xl border border-[#e85d2a]/35 bg-white p-5 text-center shadow-lg">
            <p className="text-[#e85d2a] font-semibold mb-1">{t('stage.webglErrorTitle')}</p>
            <p className="text-xs text-[#66615b]">{webglError}</p>
          </div>
        </div>
      )}

      {/* Interactive Custom Rig Pins Overlay (hidden while recording) */}
      {(showRigPins || placingRigPin) && !isRecording && (
        <div
          className={`absolute inset-0 z-30 ${placingRigPin || draggingCustomPin ? 'pointer-events-auto' : 'pointer-events-none'} ${placingRigPin ? 'cursor-crosshair' : ''}`}
          onPointerDown={(e) => {
            if (!placingRigPin || !onPlaceRigPin || !containerRef.current) return;
            // Only left-click places a bone; right-click / middle-click bubbles to Stage pan!
            if (e.button !== 0) return;
            e.stopPropagation();
            const pt = clientToNorm(e.clientX, e.clientY);
            const nx = Number(pt.x.toFixed(3));
            const ny = Number(pt.y.toFixed(3));
            const hitPart =
              rendererRef.current?.pickPartAt(
                modelRef.current,
                nx,
                ny,
                settingsRef.current.ultraMesh,
                timelineVisRefRef.current?.current ?? null
              ) ?? null;
            setPlaceHover(null);
            onPlaceRigPin(nx, ny, hitPart);
          }}
          onPointerMove={(e) => {
            if (placingRigPin && containerRef.current) {
              const pt = clientToNorm(e.clientX, e.clientY);
              const nx = Number(pt.x.toFixed(3));
              const ny = Number(pt.y.toFixed(3));
              const hitPart =
                rendererRef.current?.pickPartAt(
                  modelRef.current,
                  nx,
                  ny,
                  settingsRef.current.ultraMesh,
                  timelineVisRefRef.current?.current ?? null
                ) ?? null;
              setPlaceHover({ nx, ny, partName: hitPart?.name ?? null });
              return;
            }
            if (!draggingCustomPin || !onUpdateRigPin || !containerRef.current) return;
            const rect = containerRef.current.getBoundingClientRect();
            const mw = model.width || 864;
            const mh = model.height || 1152;
            const activeCam = timelineActive ? effCamRef.current : camera;
            const scale = Math.min(rect.width / mw, rect.height / mh) * 0.92 * activeCam.zoom;

            if (draggingCustomPin.mode === 'rotate') {
              const cxPx = draggingCustomPin.centerPxX ?? draggingCustomPin.startX;
              const cyPx = draggingCustomPin.centerPxY ?? draggingCustomPin.startY;
              let deltaRad =
                Math.atan2(e.clientY - cyPx, e.clientX - cxPx) -
                (draggingCustomPin.parentWorldAngleRad ?? 0);
              while (deltaRad > Math.PI) deltaRad -= Math.PI * 2;
              while (deltaRad < -Math.PI) deltaRad += Math.PI * 2;
              const deg = Math.max(-90, Math.min(90, Math.round((deltaRad * 180) / Math.PI)));
              onUpdateRigPin(draggingCustomPin.id, { rotDeg: deg }, draggingCustomPin.undoKey);
              return;
            }

            const dnx = (e.clientX - draggingCustomPin.startX) / Math.max(1, mw * scale);
            const dny = (e.clientY - draggingCustomPin.startY) / Math.max(1, mh * scale);

            if (draggingCustomPin.mode === 'aimParent' && draggingCustomPin.parentId) {
              const pt = clientToNorm(e.clientX, e.clientY);
              const aspect = mw / Math.max(1, mh);
              const solvedNow = solvePinChainWorld(model.customPins || [], aspect);
              const parentSolved = solvedNow.find((s) => s.pin.id === draggingCustomPin.parentId);
              const childPin = (model.customPins || []).find((p) => p.id === draggingCustomPin.id);
              if (parentSolved && childPin) {
                const nextRot = computeParentRotForChildAim(
                  parentSolved,
                  childPin,
                  pt.x,
                  pt.y,
                  aspect,
                  draggingCustomPin.grandParentAngleRad ?? 0
                );
                onUpdateRigPin(parentSolved.pin.id, { rotDeg: nextRot }, draggingCustomPin.undoKey);
              }
              return;
            }

            if (draggingCustomPin.mode === 'anchor') {
              onUpdateRigPin(
                draggingCustomPin.id,
                {
                  x: Number(Math.max(0.02, Math.min(0.98, draggingCustomPin.origValX + dnx)).toFixed(3)),
                  y: Number(Math.max(0.02, Math.min(0.98, draggingCustomPin.origValY + dny)).toFixed(3)),
                },
                draggingCustomPin.undoKey
              );
            } else {
              onUpdateRigPin(
                draggingCustomPin.id,
                {
                  dx: Number(Math.max(-0.25, Math.min(0.25, draggingCustomPin.origValX + dnx)).toFixed(3)),
                  dy: Number(Math.max(-0.25, Math.min(0.25, draggingCustomPin.origValY + dny)).toFixed(3)),
                },
                draggingCustomPin.undoKey
              );
            }
          }}
          onPointerLeave={() => {
            if (placingRigPin) setPlaceHover(null);
          }}
          onPointerUp={() => setDraggingCustomPin(null)}
          onPointerCancel={() => setDraggingCustomPin(null)}
        >
          {/* Subtle Move Position Mode banner when repositioning bones */}
          {!placingRigPin && rigPinDragMode === 'move' && (model.customPins?.length ?? 0) > 0 && (
            <div className="pointer-events-auto absolute top-3 sm:top-5 left-1/2 -translate-x-1/2 max-w-[92%] rounded-full border border-amber-400/60 bg-[#1A1917]/92 px-3.5 py-1 text-[11px] font-semibold text-amber-200 shadow-lg backdrop-blur-md flex items-center gap-2">
              <span>Chế độ Dời vị trí khớp (X/Y) — kéo bất kỳ khớp nào để chỉnh tọa độ gốc</span>
              {onChangeRigPinDragMode && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeRigPinDragMode('pose');
                  }}
                  className="rounded-full bg-amber-500 hover:bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                >
                  Về Diễn hoạt
                </button>
              )}
            </div>
          )}

          {/* Clear status banner when placing / chaining bones */}
          {placingRigPin && (() => {
            const parentBone = selectedPinId
              ? (model.customPins || []).find((p) => p.id === selectedPinId)
              : null;
            const lockedPartName =
              rigTargetPartId === 'all'
                ? 'Tất cả bộ phận'
                : rigTargetPartId !== 'auto'
                  ? model.parts.find((p) => p.id === rigTargetPartId)?.name ?? null
                  : null;
            return (
              <div className="pointer-events-auto absolute top-3 sm:top-5 left-1/2 -translate-x-1/2 max-w-[94%] rounded-full border border-[#E85D2A]/55 bg-[#1A1917]/94 px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md flex items-center gap-2">
                <span>
                  {parentBone
                    ? `Đang nối xương từ "${parentBone.name}"`
                    : 'Đặt khớp xương gốc mới'}
                  {lockedPartName ? ` · Gắn vào: ${lockedPartName}` : ''}
                </span>
                {parentBone && onSelectRigPin && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectRigPin(null);
                    }}
                    className="rounded-full bg-white/15 hover:bg-white/25 px-2 py-0.5 text-[10px] text-[#FDBA74] cursor-pointer"
                  >
                    Tách gốc mới
                  </button>
                )}
                {onFinishPlacingRigPin ? (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPlaceHover(null);
                      onFinishPlacingRigPin();
                    }}
                    className="rounded-full bg-[#E85D2A] hover:bg-[#D4501F] px-2.5 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                  >
                    Xong (Esc)
                  </button>
                ) : (
                  <span className="text-[#FDBA74] text-[10px] font-normal">Esc: Xong</span>
                )}
              </div>
            );
          })()}

          {/* Live crosshair, dashed bone preview & coordinate HUD while placing */}
          {placingRigPin && placeHover && (() => {
            const rect = containerRef.current?.getBoundingClientRect();
            const mw = model.width || 864;
            const mh = model.height || 1152;
            const aspect = mw / Math.max(1, mh);
            const activeCam = timelineActive ? effCamRef.current : camera;
            const scale = rect ? Math.min(rect.width / mw, rect.height / mh) * 0.92 * activeCam.zoom : 0;
            const toPx = (nx: number, ny: number) => ({
              x: rect ? (nx - 0.5) * mw * scale + rect.width * 0.5 + activeCam.panX * rect.width : 0,
              y: rect ? (ny - 0.5) * mh * scale + rect.height * 0.5 + activeCam.panY * rect.height : 0,
            });
            const hp = normToStagePercent(placeHover.nx, placeHover.ny);
            const solvedPrev = selectedPinId
              ? solvePinChainWorld(model.customPins || [], aspect).find((s) => s.pin.id === selectedPinId)
              : null;
            const pPx = solvedPrev && rect ? toPx(solvedPrev.worldX, solvedPrev.worldY) : null;
            const cPx = rect ? toPx(placeHover.nx, placeHover.ny) : null;
            return (
              <>
                {pPx && cPx && (
                  <svg className="pointer-events-none absolute inset-0 w-full h-full overflow-visible">
                    <line
                      x1={pPx.x}
                      y1={pPx.y}
                      x2={cPx.x}
                      y2={cPx.y}
                      stroke="#E85D2A"
                      strokeWidth="2.5"
                      strokeDasharray="5 4"
                      strokeOpacity="0.9"
                    />
                  </svg>
                )}
                <div
                  style={{ left: hp.left, top: hp.top }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                >
                  <div className="w-5 h-5 rounded-full border-2 border-[#E85D2A] bg-[#E85D2A]/18 shadow" />
                  <div className="absolute left-4 top-4 whitespace-nowrap rounded-md bg-[#1A1917]/94 border border-[#E85D2A]/50 px-2 py-0.5 text-[10px] font-mono text-white shadow-lg">
                    <span>({placeHover.nx.toFixed(2)}, {placeHover.ny.toFixed(2)})</span>
                    {(() => {
                      const label =
                        rigTargetPartId === 'all'
                          ? 'Tất cả bộ phận'
                          : rigTargetPartId !== 'auto'
                            ? model.parts.find((p) => p.id === rigTargetPartId)?.name ?? placeHover.partName
                            : placeHover.partName;
                      return label ? (
                        <span className="ml-1.5 text-[#FDBA74] font-sans font-semibold">
                          → {label}
                        </span>
                      ) : null;
                    })()}
                  </div>
                </div>
              </>
            );
          })()}

          {/* AE-style tapered Bone Skeleton, exact MLS radius ring & interactive joint handles */}
          {(() => {
            const rect = containerRef.current?.getBoundingClientRect();
            const mw = model.width || 864;
            const mh = model.height || 1152;
            const aspect = mw / Math.max(1, mh);
            const activeCam = timelineActive ? effCamRef.current : camera;
            const scale = rect ? Math.min(rect.width / mw, rect.height / mh) * 0.92 * activeCam.zoom : 0;
            // Exact match to live2dRenderer MLS radius (normalized height units: pin.r * mh * scale)
            const radiusUnitPx = mh * scale;
            const activePins =
              timelineActive && timelinePinsRef?.current ? timelinePinsRef.current : model.customPins || [];
            const solvedList = solvePinChainWorld(activePins, aspect);
            const solvedById = new Map<string, SolvedBonePin>();
            for (const s of solvedList) solvedById.set(s.pin.id, s);

            const toPx = (nx: number, ny: number) => ({
              x: rect ? (nx - 0.5) * mw * scale + rect.width * 0.5 + activeCam.panX * rect.width : 0,
              y: rect ? (ny - 0.5) * mh * scale + rect.height * 0.5 + activeCam.panY * rect.height : 0,
            });

            return (
              <>
                {/* Tapered Bone Polygons (Parent -> Child) */}
                {rect && solvedList.some((s) => s.parentId) && (
                  <svg className="pointer-events-none absolute inset-0 w-full h-full overflow-visible">
                    {solvedList.map((sb) => {
                      if (!sb.parentId) return null;
                      const parent = solvedById.get(sb.parentId);
                      if (!parent) return null;
                      const p1 = toPx(parent.worldX, parent.worldY);
                      const p2 = toPx(sb.worldX, sb.worldY);
                      const vx = p2.x - p1.x;
                      const vy = p2.y - p1.y;
                      const len = Math.hypot(vx, vy);
                      if (len < 4) return null;
                      const ux = vx / len;
                      const uy = vy / len;
                      const nx = -uy;
                      const ny = ux;
                      const halfW = Math.max(4.5, Math.min(10, len * 0.11));
                      const shoulder = Math.min(len * 0.22, 18);
                      const sX = p1.x + ux * shoulder;
                      const sY = p1.y + uy * shoulder;
                      const pts = [
                        `${p1.x.toFixed(1)},${p1.y.toFixed(1)}`,
                        `${(sX + nx * halfW).toFixed(1)},${(sY + ny * halfW).toFixed(1)}`,
                        `${p2.x.toFixed(1)},${p2.y.toFixed(1)}`,
                        `${(sX - nx * halfW).toFixed(1)},${(sY - ny * halfW).toFixed(1)}`,
                      ].join(' ');
                      const isBoneSelected =
                        selectedPinId === parent.pin.id || selectedPinId === sb.pin.id;
                      const fill = isBoneSelected
                        ? 'rgba(232, 93, 42, 0.26)'
                        : 'rgba(37, 78, 219, 0.20)';
                      const stroke = isBoneSelected ? '#E85D2A' : '#254EDB';
                      return (
                        <g key={`bone-${parent.pin.id}-${sb.pin.id}`}>
                          <polygon
                            points={pts}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={isBoneSelected ? 2 : 1.5}
                            strokeLinejoin="round"
                            className="pointer-events-auto cursor-pointer"
                            onPointerDown={(e) => {
                              if (placingRigPin || e.button !== 0) return;
                              e.stopPropagation();
                              onSelectRigPin?.(parent.pin.id);
                            }}
                          />
                          <line
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                            stroke="#FFFFFF"
                            strokeWidth="0.9"
                            strokeOpacity="0.65"
                          />
                        </g>
                      );
                    })}
                  </svg>
                )}

                {/* Joint Handles, MLS Radius Ring & Rotation Knobs */}
                {solvedList.map((sb) => {
                  const pin = sb.pin;
                  const parentSolved = sb.parentId ? solvedById.get(sb.parentId) : undefined;
                  const grandParentSolved = parentSolved?.parentId
                    ? solvedById.get(parentSolved.parentId)
                    : undefined;
                  const originPos = normToStagePercent(pin.x, pin.y);
                  const pos = normToStagePercent(sb.worldX, sb.worldY);
                  const isSel = selectedPinId === pin.id;
                  const isDraggingThis =
                    draggingCustomPin?.id === pin.id ||
                    (draggingCustomPin?.mode === 'aimParent' && draggingCustomPin.parentId === pin.id);
                  const pulled = Math.hypot(sb.worldDx, sb.worldDy) > 0.002;
                  const radiusPx = isSel && radiusUnitPx > 0 ? Math.max(20, pin.radius * radiusUnitPx * 2) : 0;
                  const rotRad = sb.worldAngleRad;
                  const rotArmPx = Math.max(26, Math.min(54, radiusPx * 0.45));
                  const rotKnobDx = Math.cos(rotRad) * rotArmPx;
                  const rotKnobDy = Math.sin(rotRad) * rotArmPx;
                  const springPct = Math.round((pin.spring ?? 0) * 100);
                  const isRoot = !parentSolved;
                  return (
                    <React.Fragment key={pin.id}>
                      {/* Exact MLS influence radius circle anchored at pin rest origin */}
                      {isSel && radiusPx > 0 && (
                        <div
                          style={{
                            left: originPos.left,
                            top: originPos.top,
                            width: `${radiusPx}px`,
                            height: `${radiusPx}px`,
                          }}
                          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-[#E85D2A]/80 bg-[#E85D2A]/[0.04]"
                        />
                      )}
                      {/* Rest-to-deformed tether line for standalone root pins */}
                      {isRoot && pulled && (
                        <svg className="pointer-events-none absolute inset-0 w-full h-full overflow-visible">
                          <line
                            x1={originPos.left}
                            y1={originPos.top}
                            x2={pos.left}
                            y2={pos.top}
                            stroke={isSel ? '#E85D2A' : '#254EDB'}
                            strokeWidth="1.5"
                            strokeDasharray="3 3"
                            strokeOpacity="0.85"
                          />
                        </svg>
                      )}
                      {/* Draggable Rest Anchor dot (when pulled or selected: drag directly to reposition rest x/y) */}
                      {(pulled || isSel) && (
                        <div
                          style={{ left: originPos.left, top: originPos.top }}
                          title="Tâm neo gốc (kéo để dời vị trí khớp X/Y)"
                          onPointerDown={(e) => {
                            if (placingRigPin || e.button !== 0) return;
                            e.stopPropagation();
                            try {
                              e.currentTarget.setPointerCapture(e.pointerId);
                            } catch {
                              // ignore
                            }
                            onSelectRigPin?.(pin.id);
                            setDraggingCustomPin({
                              id: pin.id,
                              mode: 'anchor',
                              undoKey: `drag:pin:${pin.id}:${performance.now()}`,
                              startX: e.clientX,
                              startY: e.clientY,
                              origValX: pin.x,
                              origValY: pin.y,
                            });
                          }}
                          onPointerUp={(e) => {
                            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                              e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                            setDraggingCustomPin(null);
                          }}
                          onPointerCancel={() => setDraggingCustomPin(null)}
                          className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 p-1 cursor-grab active:cursor-grabbing touch-none"
                        >
                          <div className="w-2.5 h-2.5 rounded-full border-[1.5px] border-white bg-[#1A1917]/85 shadow" />
                        </div>
                      )}
                      {/* Interactive Bone Joint Handle */}
                      <div
                        style={{ left: pos.left, top: pos.top }}
                        title={
                          parentSolved
                            ? `${pin.name} (Khớp con) · Kéo để xoay xương cha · Shift+Kéo để kéo dãn · Alt+Kéo đổi tâm · Double-click reset`
                            : `${pin.name} (Khớp gốc) · Kéo để di chuyển · Alt+Kéo đổi tâm · Double-click về gốc`
                        }
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onUpdateRigPin?.(pin.id, { dx: 0, dy: 0, rotDeg: 0 });
                          if (parentSolved) {
                            onUpdateRigPin?.(parentSolved.pin.id, { rotDeg: 0 });
                          }
                        }}
                        onPointerDown={(e) => {
                          if (placingRigPin || e.button !== 0) return;
                          e.stopPropagation();
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            // ignore
                          }
                          onSelectRigPin?.(pin.id);
                          const dragUndoKey = `drag:pin:${pin.id}:${performance.now()}`;
                          if (e.altKey || rigPinDragMode === 'move') {
                            setDraggingCustomPin({
                              id: pin.id,
                              mode: 'anchor',
                              undoKey: dragUndoKey,
                              startX: e.clientX,
                              startY: e.clientY,
                              origValX: pin.x,
                              origValY: pin.y,
                            });
                            return;
                          }
                          if (parentSolved && !e.shiftKey) {
                            // AE-style direct bone aiming: dragging a child joint rotates its parent bone cleanly!
                            setDraggingCustomPin({
                              id: pin.id,
                              mode: 'aimParent',
                              undoKey: dragUndoKey,
                              parentId: parentSolved.pin.id,
                              grandParentAngleRad: grandParentSolved?.worldAngleRad ?? 0,
                              startX: e.clientX,
                              startY: e.clientY,
                              origValX: parentSolved.pin.rotDeg,
                              origValY: 0,
                            });
                            return;
                          }
                          setDraggingCustomPin({
                            id: pin.id,
                            mode: 'pull',
                            undoKey: dragUndoKey,
                            startX: e.clientX,
                            startY: e.clientY,
                            origValX: pin.dx,
                            origValY: pin.dy,
                          });
                        }}
                        onPointerUp={(e) => {
                          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                          setDraggingCustomPin(null);
                        }}
                        onPointerCancel={() => setDraggingCustomPin(null)}
                        className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 p-1.5 group cursor-move touch-none"
                      >
                        <div
                          className={`${isRoot ? 'w-4 h-4' : 'w-3.5 h-3.5'} rounded-full border-2 border-white shadow-md transition-transform ${
                            isSel
                              ? 'bg-[#E85D2A] scale-120 ring-2 ring-[#E85D2A]/45'
                              : isRoot
                                ? 'bg-[#254EDB] group-hover:scale-115'
                                : 'bg-[#06B6D4] group-hover:scale-115'
                          }`}
                        />
                        {/* Interactive Rotation arm & knob for selected bone */}
                        {isSel && (
                          <>
                            <div
                              style={{
                                width: `${rotArmPx}px`,
                                transform: `rotate(${sb.worldAngleDeg}deg)`,
                              }}
                              className="pointer-events-none absolute left-1/2 top-1/2 h-[1.5px] origin-left bg-[#06B6D4]/90"
                            />
                            <div
                              style={{
                                transform: `translate(${rotKnobDx}px, ${rotKnobDy}px)`,
                              }}
                              title={`Xoay khớp (${pin.rotDeg || 0}°) · Kéo để xoay · Double-click về 0°`}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                onUpdateRigPin?.(pin.id, { rotDeg: 0 });
                              }}
                              onPointerDown={(e) => {
                                if (e.button !== 0) return;
                                e.stopPropagation();
                                try {
                                  e.currentTarget.setPointerCapture(e.pointerId);
                                } catch {
                                  // ignore
                                }
                                const parentRect = e.currentTarget.parentElement?.getBoundingClientRect();
                                const centerPxX = parentRect
                                  ? parentRect.left + parentRect.width / 2
                                  : e.clientX;
                                const centerPxY = parentRect
                                  ? parentRect.top + parentRect.height / 2
                                  : e.clientY;
                                setDraggingCustomPin({
                                  id: pin.id,
                                  mode: 'rotate',
                                  undoKey: `drag:rot:${pin.id}:${performance.now()}`,
                                  startX: e.clientX,
                                  startY: e.clientY,
                                  origValX: pin.rotDeg || 0,
                                  origValY: 0,
                                  centerPxX,
                                  centerPxY,
                                  parentWorldAngleRad: parentSolved?.worldAngleRad ?? 0,
                                });
                              }}
                              onPointerUp={(e) => {
                                if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                                  e.currentTarget.releasePointerCapture(e.pointerId);
                                }
                                setDraggingCustomPin(null);
                              }}
                              className="pointer-events-auto absolute left-1/2 top-1/2 -ml-1.5 -mt-1.5 w-3 h-3 rounded-full border-[1.5px] border-white bg-[#06B6D4] shadow cursor-grab active:cursor-grabbing"
                            />
                          </>
                        )}
                        <span className="absolute left-1/2 top-6 -translate-x-1/2 whitespace-nowrap rounded bg-[#1a1917]/90 px-1.5 py-0.5 text-[9.5px] font-medium text-white shadow pointer-events-none flex items-center gap-1">
                          <span>{pin.name}</span>
                          {springPct > 0 && (
                            <span className="text-[8.5px] text-emerald-300 font-mono">~{springPct}%</span>
                          )}
                          {isDraggingThis && (
                            <span className="text-[8.5px] text-[#FDBA74] font-mono">
                              {draggingCustomPin?.mode === 'anchor'
                                ? `(${pin.x.toFixed(2)},${pin.y.toFixed(2)})`
                                : draggingCustomPin?.mode === 'rotate' ||
                                    draggingCustomPin?.mode === 'aimParent'
                                  ? `${pin.rotDeg}°`
                                  : `Δ(${pin.dx.toFixed(2)},${pin.dy.toFixed(2)})`}
                            </span>
                          )}
                        </span>
                      </div>
                    </React.Fragment>
                  );
                })}
              </>
            );
          })()}
        </div>
      )}

      {/* Interactive Landmark Calibration Pins */}
      {settings.editLandmarks && (
        <div className="absolute inset-0 pointer-events-none z-30">
          <div className="absolute top-3 sm:top-5 left-1/2 -translate-x-1/2 max-w-[92%] rounded-lg border border-[#254edb]/30 bg-white/95 px-3 sm:px-4 py-1.5 text-[11px] sm:text-xs font-medium text-[#1e3a8a] backdrop-blur-md shadow-md text-center">
            {t('stage.calibrateBanner')}
          </div>
          {LANDMARK_PINS.map((pin) => {
            const pt = getPinCoord(pin.key);
            const pos = normToStagePercent(pt.x, pt.y);
            const isActive = draggingPin === pin.key;
            return (
              <div
                key={pin.key}
                style={{ left: pos.left, top: pos.top }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  setDraggingPin(pin.key);
                }}
                className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 p-2 group cursor-move touch-none"
              >
                <div
                  className={`w-4 h-4 rounded-full border-2 border-white shadow-md transition-transform ${
                    isActive ? 'scale-135' : 'group-hover:scale-125'
                  }`}
                  style={{ backgroundColor: pin.color }}
                />
                <span className="absolute left-1/2 top-7 -translate-x-1/2 whitespace-nowrap rounded bg-[#1a1917]/90 px-1.5 py-0.5 text-[10px] font-medium text-white shadow">
                  {t(pin.labelKey)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
