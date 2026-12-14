export type PartRole =
  | 'back_hair'
  | 'skirt_back'
  | 'twin_tail_l'
  | 'twin_tail_r'
  | 'body'
  | 'arm_l'
  | 'arm_r'
  | 'skirt_front'
  | 'head_base'
  | 'eye_l'
  | 'eye_r'
  | 'eye_l_pupil'
  | 'eye_r_pupil'
  | 'eye_closed'
  | 'eyebrows'
  | 'mouth'
  | 'mouth_open'
  | 'front_hair'
  | 'sidelock_l'
  | 'sidelock_r'
  | 'accessory'
  | 'custom';

export interface RigParams {
  // Head / Face Angle (Live2D ParamAngleX/Y/Z)
  angleX: number; // -30 .. 30
  angleY: number; // -30 .. 30
  angleZ: number; // -30 .. 30

  // Eyes & Face Expressions
  eyeLOpen: number; // 0 .. 1
  eyeROpen: number; // 0 .. 1
  eyeBallX: number; // -1 .. 1
  eyeBallY: number; // -1 .. 1
  browY: number; // -1 .. 1 (-1 angry/tsun, 0 normal, +1 surprised)
  browL?: number; // -1 .. 1 (independent left brow Y)
  browR?: number; // -1 .. 1 (independent right brow Y)
  browAngle?: number; // -1 .. 1 (-1 angry frown, +1 worried/cute tilt)
  eyeWide?: number; // 0 .. 1 (surprised wide eyes)
  pupilScale?: number; // -0.35 .. 0.35 (shrink shock / dilate sparkle)
  mouthOpenY: number; // 0 .. 1
  mouthForm?: number; // -1 .. 1 (-1 pucker/O, 0 normal, +1 smile/wide)
  mouthX?: number; // -1 .. 1 (horizontal mouth shift)
  noseY?: number; // -1 .. 1 (subtle nose lift)
  eyeSmile?: number; // 0 .. 1 (lower lid upward smile curve)
  cheekBlush: number; // 0 .. 1

  // Body, Hip & Physics Controls
  bodyAngleX: number; // -10 .. 10
  bodyAngleY?: number; // -10 .. 10 (vertical body bounce / dip)
  bodyAngleZ: number; // -10 .. 10
  hipSwayX?: number; // -10 .. 10 (horizontal hip sway with planted feet)
  hipTiltZ?: number; // -15 .. 15 (hip tilt counter-sway around waistPivot)
  breath: number; // 0 .. 1
  physicsStrength: number; // 0 .. 2
  bustPhysics: number; // 0 .. 1
  hairPhysics: number; // 0 .. 1
  wind: number; // 0 .. 2

  // Timeline Camera Controls (defaults neutral: zoom 1, pan 0, shake 0)
  camZoom?: number; // 0.6 .. 2.2
  camPanX?: number; // -0.4 .. 0.4
  camPanY?: number; // -0.4 .. 0.4
  camShake?: number; // 0 .. 1

  // V3.0 Anime Post-FX Keyframable Channels (optional, default 0 for 100% V2 compat)
  fxRimLight?: number; // 0 .. 1
  fxLineBoil?: number; // 0 .. 1
  fxChromatic?: number; // 0 .. 1
  fxImpact?: number; // 0 .. 1
  fxBloom?: number; // 0 .. 1

  // V3.0 Sprint 2: 1-Slider Area-Preserving Squash & Stretch (-1 .. 1, default 0)
  squashStretch?: number;
  // V3.0 Sprint 3: Physics Mix (0..1, default 1 — set to 0 at hard scene cuts)
  physicsMix?: number;
}

export interface CustomRigPin {
  id: string;
  name: string;
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  radius: number; // 0.04..0.5
  partIds: string[]; // empty = applies to all parts
  dx: number; // -0.25..0.25
  dy: number; // -0.25..0.25
  rotDeg: number; // -90..90
  spring?: number; // 0..1 optional inertial spring sway
  parentPinId?: string; // optional parent bone ID for AE-style FK bone chain
}

export interface Point2D {
  x: number;
  y: number;
}

export interface RectNorm {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AvatarLandmarks {
  headPivot: Point2D; // Neck / head rotation center
  headCenter: Point2D; // Center of face
  faceRadius: { rx: number; ry: number };
  leftEye: RectNorm; // Viewer's left eye (character's right)
  rightEye: RectNorm; // Viewer's right eye (character's left)
  mouth: RectNorm;
  leftBrow: { x: number; y: number; w: number };
  rightBrow: { x: number; y: number; w: number };
  leftCheek: Point2D;
  rightCheek: Point2D;
  bustCenter: RectNorm;
  hairRootL: Point2D;
  hairRootR: Point2D;
  bangsRoot: Point2D;
  waistPivot?: Point2D;
}

export type PartBlendMode = 'normal' | 'multiply' | 'additive' | 'screen';

export type EmotionStickerKind = 'sweat' | 'anger' | 'sparkle' | 'question' | 'heart' | 'shock';

export interface SocketSticker {
  id: string;
  name: string;
  kind: EmotionStickerKind;
  anchorPartRole: 'head_base' | 'body';
  anchorX: number; // 0..1 normalized character coords
  anchorY: number; // 0..1 normalized character coords
  scale: number; // 0.4..2.0
  rotationDeg?: number;
  visible: boolean;
}

export interface BatchExportShot {
  id: string;
  name: string;
  startSec: number;
  endSec: number;
  format: 'png-seq' | 'png-folder' | 'webp' | 'gif' | 'ffmpeg-prores' | 'ffmpeg-mp4';
}

export interface RigPart {
  id: string;
  name: string;
  role: PartRole;
  imageUrl: string;
  zIndex: number;
  visible: boolean;
  opacity: number;
  tint?: string; // optional hex tint color e.g. '#ffffff'
  depth: number; // -1 (far back) .. +1 (foreground) for 2.5D head parallax
  pivot: Point2D; // Normalized 0..1 anchor point
  bounds: RectNorm; // Non-empty region in normalized 0..1 coords
  meshCols: number;
  meshRows: number;
  physicsWeight: number; // 0..1 sway factor
  followHead: number; // 0 = body space, 1 = full head space
  physicsGroup?: 'none' | 'hair_long' | 'hair_front' | 'arm_l' | 'arm_r' | 'accessory' | 'bust';
  anchorSide?: 'top' | 'bottom' | 'inner' | 'center';
  source: 'nano-banana-3' | 'local-smart' | 'preset' | 'psd' | 'png-folder';
  promptHint?: string;
  alignmentWarning?: string;
  variantGroup?: string;
  sourceLayerKey?: string;
  blendMode?: PartBlendMode; // V3.0 optional blend mode (default 'normal')
  /** V3.5 Deep Inspector per-part physics tuning multipliers (1.0 = default) */
  physicsScale?: {
    stiffness?: number; // 0.3 .. 2.5
    damping?: number; // 0.3 .. 2.5
    wind?: number; // 0 .. 2.5
    amplitude?: number; // 0 .. 2.5
  };
}

export interface AvatarModel {
  id: string;
  name: string;
  sourceImageUrl: string;
  width: number;
  height: number;
  parts: RigPart[];
  landmarks: AvatarLandmarks;
  customPins?: CustomRigPin[];
  stickers?: SocketSticker[]; // V3.0 Socket-Attached 2D Emotion Stickers
  createdWith: 'nano-banana-3' | 'local-smart' | 'preset' | 'psd' | 'png-folder';
  createdAt: number;
  modelNote?: string;
}

export type ExpressionId = 'normal' | 'tsun' | 'blush' | 'wink' | 'surprised' | 'sleepy';
export type MotionId = 'nod' | 'tilt' | 'talk' | 'breeze' | 'bounce';
export type StageBackground = 'paper' | 'grid' | 'chroma' | 'ink';
export type SteppedTimingMode = 'smooth' | '2s' | '3s';

export interface PostFxSettings {
  castShadow: boolean; // 2D Alpha-Offset bangs cast shadow on head_base
  castShadowOpacity: number; // 0.05 .. 0.45
  rimLight: number; // 0 .. 1
  rimAngleDeg: number; // 0 .. 360 light direction
  rimColor: string; // hex color e.g. '#FFF3C4'
  lineBoil: number; // 0 .. 1 (6-8 Hz quantized edge noise)
  chromatic: number; // 0 .. 1 RGB split
  impactFrame: number; // 0 .. 1 anime high-contrast impact frame
  bloom: number; // 0 .. 1 selective bloom
  steppedTiming: SteppedTimingMode; // Legacy 'smooth' | '2s' (12fps) | '3s' (8fps)
  /** V3.5 Traditional Anime Lab continuous FPS (0 = smooth 60fps, 1..60 = exact stepped FPS) */
  targetFps?: number;
  /** V3.5 On-Ones / On-Twos split: optional separate FPS for secondary physics/hair (0 = follow targetFps) */
  secondaryFps?: number;
  /** V3.5 35mm cel film gate weave subtle frame jitter (0..1) */
  gateWeave?: number;
  /** V3.5 Cel ink edge crispness (0..1) */
  celCrisp?: number;
  /** V3.5 Anime soft diffusion glow (Shinkai/Ufotable style, 0..1) */
  diffusion?: number;
  /** V3.5 35mm film grain texture (0..1) */
  filmGrain?: number;
  /** V3.5 Action manga radial speedlines (0..1) */
  speedlines?: number;
  /** V3.5 Cinematic vignette (0..1) */
  vignette?: number;
  /** V3.5 Manga halftone screen dots (0..1) */
  halftone?: number;
  /** V3.5 Lightweight GPU Color Grading */
  colorExposure?: number; // -0.5 .. +0.5
  colorContrast?: number; // 0.6 .. 1.6 (default 1)
  colorSaturation?: number; // 0 .. 2 (default 1)
  colorTemp?: number; // -1 (cool) .. +1 (warm)
  /** V3.5 2D Velocity Smear / Motion trail intensity (0..1) */
  smearStrength?: number;
  /** V4.0 Authentic 2D Animation FX: Genga Pencil Contour & 90s Cel Shading Posterize */
  sketchEdge?: number; // 0 .. 1
  celPosterize?: number; // 0 .. 1
}

export const DEFAULT_POST_FX: PostFxSettings = {
  castShadow: false,
  castShadowOpacity: 0.22,
  rimLight: 0,
  rimAngleDeg: 35,
  rimColor: '#FFF3C4',
  lineBoil: 0,
  chromatic: 0,
  impactFrame: 0,
  bloom: 0,
  steppedTiming: 'smooth',
  targetFps: 0,
  secondaryFps: 0,
  gateWeave: 0,
  celCrisp: 0,
  diffusion: 0,
  filmGrain: 0,
  speedlines: 0,
  vignette: 0,
  halftone: 0,
  colorExposure: 0,
  colorContrast: 1,
  colorSaturation: 1,
  colorTemp: 0,
  smearStrength: 0,
};

export interface ReferenceBgConfig {
  url: string;
  kind: 'image' | 'video';
  opacity: number; // 0.1 .. 1
  visible: boolean;
  name?: string;
}

export interface OnionSkinConfig {
  enabled: boolean;
  stepSec: number; // default 0.15s
  opacity: number; // default 0.26
}

export interface ViewerSettings {
  autoIdle: boolean;
  dragFollow: boolean;
  autoBlink: boolean;
  autoBreath: boolean;
  physicsEnabled: boolean;
  showMesh: boolean;
  editLandmarks: boolean;
  ultraMesh?: boolean;
  background: StageBackground;
  postFx?: PostFxSettings;
}

export interface PhysicsState {
  hairL: { angle: number; vel: number };
  hairR: { angle: number; vel: number };
  bangs: { angle: number; vel: number };
  backHair: { angle: number; vel: number };
  skirtFront: { angle: number; vel: number };
  skirtBack: { angle: number; vel: number };
  accessory: { angle: number; vel: number };
  // Coupled 2nd-segment tip pendulums for organic S-curve follow-through
  hairLTip: { angle: number; vel: number };
  hairRTip: { angle: number; vel: number };
  backHairTip: { angle: number; vel: number };
  skirtFrontTip: { angle: number; vel: number };
  skirtBackTip: { angle: number; vel: number };
  bust: { offsetY: number; velY: number; offsetX: number; velX: number };
  bounce: { offsetY: number; velY: number };
  prevAngleX: number;
  prevAngleY: number;
  prevAngleZ: number;
  prevBodyX: number;
  windPhase: number;
  windGust: number;
}

export interface DecomposeProgressEvent {
  step: number;
  totalSteps: number;
  stage: string;
  message: string;
  part?: RigPart;
  landmarks?: AvatarLandmarks;
  error?: string;
  done?: boolean;
}

/**
 * Future Phase-2 Webcam & Motion Capture input bus.
 * Designed so MediaPipe FaceLandmarker / Kalidokit can stream normalized
 * Live2D parameters directly into the same rig solver without refactoring.
 */
export interface MocapFrame {
  timestamp: number;
  source: 'webcam' | 'vmc' | 'custom';
  params: Partial<RigParams>;
}

export type HistorySourceType = 'created' | 'imported' | 'preset';

export interface HistoryRecordMeta {
  id: string;
  name: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  partCount: number;
  createdWith: AvatarModel['createdWith'];
  createdAt: number;
  updatedAt: number;
  modelNote?: string;
  sizeBytes: number;
  sourceType: HistorySourceType;
}

export interface UploadDraftRecord {
  id: string;
  name: string;
  imageUrl: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  createdAt: number;
  sizeBytes: number;
}
