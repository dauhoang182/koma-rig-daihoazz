import JSZip from 'jszip';
import type { AvatarModel, StageBackground } from '../types/rig';
import type { CameraTransform } from '../engine/live2dRenderer';

export type RecordingFramingMode = 'tight' | 'full-stage' | 'timeline-union';
export type ExportResolutionPreset = '720p' | '1080p' | '2k' | '4k';

export const EXPORT_RESOLUTION_HEIGHT: Record<ExportResolutionPreset, number> = {
  '720p': 720,
  '1080p': 1080,
  '2k': 1440,
  '4k': 2160,
};

export function resolveExportHeight(preset?: ExportResolutionPreset): number {
  return preset ? (EXPORT_RESOLUTION_HEIGHT[preset] ?? 1080) : 1080;
}

function resolveVideoBitrate(preset: ExportResolutionPreset | undefined, highBitrate?: boolean): number {
  const base = highBitrate ? 18_000_000 : 6_000_000;
  if (preset === '720p') return highBitrate ? 10_000_000 : 4_000_000;
  if (preset === '2k') return highBitrate ? 28_000_000 : 12_000_000;
  if (preset === '4k') return highBitrate ? 45_000_000 : 20_000_000;
  return base;
}

export interface RecordingLayout {
  crop: CropRect;
  outW: number;
  outH: number;
}

export interface RecordingOptions {
  transparent?: boolean;
  audioTrack?: MediaStreamTrack | null;
  fps?: number;
  highBitrate?: boolean;
  framing?: RecordingFramingMode;
  resolution?: ExportResolutionPreset;
  customLayout?: RecordingLayout;
}

export interface RecordingStartInfo {
  width: number;
  height: number;
  mimeType: string;
  ext: 'mp4' | 'webm';
}

export interface RecordingResult {
  blob: Blob;
  durationMs: number;
  width: number;
  height: number;
  mimeType: string;
  ext: 'mp4' | 'webm';
}

interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function pickSupportedMimeType(transparent = false): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('当前浏览器不支持 MediaRecorder 视频录制，请使用最新版 Chrome / Edge / Safari。');
  }
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = transparent
    ? [
        { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
        { mimeType: 'video/webm', ext: 'webm' },
      ]
    : [
        { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
        { mimeType: 'video/mp4;codecs=h264', ext: 'mp4' },
        { mimeType: 'video/mp4', ext: 'mp4' },
        { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
        { mimeType: 'video/webm', ext: 'webm' },
      ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // continue
    }
  }
  return { mimeType: '', ext: 'webm' };
}

/**
 * Full-stage layout: records the entire WebGL viewport with zero cropping so
 * camera zoom/pan and wide movements never clip the character's head or hands.
 */
export function computeFullStageLayout(
  webglCanvas: HTMLCanvasElement,
  resolution?: ExportResolutionPreset
): RecordingLayout {
  const cw = Math.max(1, webglCanvas.width);
  const ch = Math.max(1, webglCanvas.height);
  const outH = resolveExportHeight(resolution);
  const maxW = Math.round((outH * 16) / 9 / 2) * 2;
  const minW = Math.round((outH * 4) / 9 / 2) * 2;
  const outW = Math.max(minW, Math.min(maxW, Math.round((outH * (cw / ch)) / 2) * 2));
  return {
    crop: { sx: 0, sy: 0, sw: cw, sh: ch },
    outW,
    outH,
  };
}

function sampleSilhouetteBounds(
  webglCanvas: HTMLCanvasElement,
  sc: HTMLCanvasElement,
  sctx: CanvasRenderingContext2D
): { sx0: number; sy0: number; sx1: number; sy1: number; isFlatBottomCut: boolean } | null {
  const sampleW = sc.width;
  const sampleH = sc.height;
  sctx.clearRect(0, 0, sampleW, sampleH);
  sctx.drawImage(webglCanvas, 0, 0, sampleW, sampleH);
  const data = sctx.getImageData(0, 0, sampleW, sampleH).data;
  let sx0 = sampleW;
  let sy0 = sampleH;
  let sx1 = 0;
  let sy1 = 0;
  let count = 0;
  for (let y = 0; y < sampleH; y++) {
    const rowOff = y * sampleW * 4;
    for (let x = 0; x < sampleW; x++) {
      if (data[rowOff + x * 4 + 3] > 20) {
        count++;
        if (x < sx0) sx0 = x;
        if (x > sx1) sx1 = x;
        if (y < sy0) sy0 = y;
        if (y > sy1) sy1 = y;
      }
    }
  }
  if (count <= 24 || sx1 <= sx0 || sy1 <= sy0) return null;
  const checkRow = Math.max(sy0, sy1 - 1);
  let bottomOpaque = 0;
  const rowOff = checkRow * sampleW * 4;
  for (let x = sx0; x <= sx1; x++) {
    if (data[rowOff + x * 4 + 3] > 28) bottomOpaque++;
  }
  const isFlatBottomCut = bottomOpaque / Math.max(1, sx1 - sx0 + 1) >= 0.32;
  return { sx0, sy0, sx1, sy1, isFlatBottomCut };
}

/**
 * Union-of-Timeline layout: pre-scans evenly spaced timestamps across the full
 * timeline and computes one bounding crop that encloses every pose/camera move.
 */
export function computeTimelineUnionLayout(
  webglCanvas: HTMLCanvasElement,
  model: AvatarModel,
  camera: CameraTransform,
  durationSec: number,
  renderAtTime: (timeSec: number, dt: number) => void,
  resolution?: ExportResolutionPreset
): RecordingLayout {
  const cw = Math.max(1, webglCanvas.width);
  const ch = Math.max(1, webglCanvas.height);
  const sampleW = 160;
  const sampleH = Math.max(64, Math.round((ch / cw) * sampleW));
  const sc = document.createElement('canvas');
  sc.width = sampleW;
  sc.height = sampleH;
  const sctx = sc.getContext('2d', { willReadFrequently: true });
  if (!sctx) return computeFullStageLayout(webglCanvas, resolution);

  const steps = Math.max(8, Math.min(24, Math.ceil(durationSec * 3)));
  const stepDt = durationSec / steps;
  let uMinX = sampleW;
  let uMinY = sampleH;
  let uMaxX = 0;
  let uMaxY = 0;
  let anyFound = false;
  let flatBottomHits = 0;
  let totalHits = 0;

  for (let i = 0; i <= steps; i++) {
    const t = Math.min(durationSec, i * stepDt);
    renderAtTime(t, Math.min(0.05, Math.max(1 / 60, stepDt)));
    try {
      const b = sampleSilhouetteBounds(webglCanvas, sc, sctx);
      if (b) {
        anyFound = true;
        totalHits++;
        if (b.isFlatBottomCut) flatBottomHits++;
        if (b.sx0 < uMinX) uMinX = b.sx0;
        if (b.sy0 < uMinY) uMinY = b.sy0;
        if (b.sx1 > uMaxX) uMaxX = b.sx1;
        if (b.sy1 > uMaxY) uMaxY = b.sy1;
      }
    } catch {
      // ignore sample error
    }
  }

  if (!anyFound || uMaxX <= uMinX || uMaxY <= uMinY) {
    renderAtTime(0, 1 / 60);
    return computeTightRecordingLayout(webglCanvas, model, camera, resolution);
  }

  const isFlatBottomCut = totalHits > 0 && flatBottomHits / totalHits >= 0.6;
  const minX = (uMinX / sampleW) * cw;
  const maxX = ((uMaxX + 1) / sampleW) * cw;
  const minY = (uMinY / sampleH) * ch;
  const maxY = ((isFlatBottomCut ? uMaxY : uMaxY + 1) / sampleH) * ch;

  const paintW = Math.max(64, maxX - minX);
  const paintH = Math.max(64, maxY - minY);
  const padL = paintW * 0.08;
  const padR = paintW * 0.08;
  const padT = paintH * 0.08;
  const nearBottom = maxY > ch * 0.88;
  const padB = isFlatBottomCut ? 0 : nearBottom ? paintH * 0.02 : paintH * 0.05;

  let sx = Math.max(0, minX - padL);
  let sy = Math.max(0, minY - padT);
  let sw = Math.min(cw - sx, paintW + padL + padR);
  let sh = Math.min(ch - sy, paintH + padT + padB);

  const outH = resolveExportHeight(resolution);
  const maxW = Math.round((outH * 16) / 9 / 2) * 2;
  const minW = Math.round((outH * 4) / 9 / 2) * 2;
  const outW = Math.max(minW, Math.min(maxW, Math.round((outH * (sw / Math.max(1, sh))) / 2) * 2));
  return { crop: { sx, sy, sw, sh }, outW, outH };
}

/**
 * Scan the live WebGL canvas once (downsampled) to find the true painted character
 * silhouette so the recorded video crops tightly around the character with generous
 * headroom for hair/skirt physics and zero wasted empty sidebars.
 */
function computeTightRecordingLayout(
  webglCanvas: HTMLCanvasElement,
  model: AvatarModel,
  camera: CameraTransform,
  resolution?: ExportResolutionPreset
): RecordingLayout {
  const cw = Math.max(1, webglCanvas.width);
  const ch = Math.max(1, webglCanvas.height);
  const mw = model.width || 864;
  const mh = model.height || 1152;

  // Fallback theoretical artboard rect on the WebGL canvas (matches live2dRenderer.ts VERT_SRC)
  const scale = Math.min(cw / mw, ch / mh) * 0.92 * camera.zoom;
  const artW = mw * scale;
  const artH = mh * scale;
  let minX = cw * 0.5 + camera.panX * cw - artW * 0.5;
  let maxX = minX + artW;
  let minY = ch * 0.5 + camera.panY * ch - artH * 0.5;
  let maxY = minY + artH;

  // Measure actual rendered non-transparent silhouette so extra transparent margins inside the PNG are trimmed
  let isFlatBottomCut = false;
  try {
    const sampleW = 160;
    const sampleH = Math.max(64, Math.round((ch / cw) * sampleW));
    const sc = document.createElement('canvas');
    sc.width = sampleW;
    sc.height = sampleH;
    const sctx = sc.getContext('2d', { willReadFrequently: true });
    if (sctx) {
      sctx.clearRect(0, 0, sampleW, sampleH);
      sctx.drawImage(webglCanvas, 0, 0, sampleW, sampleH);
      const data = sctx.getImageData(0, 0, sampleW, sampleH).data;
      let sx0 = sampleW;
      let sy0 = sampleH;
      let sx1 = 0;
      let sy1 = 0;
      let count = 0;
      for (let y = 0; y < sampleH; y++) {
        const rowOff = y * sampleW * 4;
        for (let x = 0; x < sampleW; x++) {
          if (data[rowOff + x * 4 + 3] > 20) {
            count++;
            if (x < sx0) sx0 = x;
            if (x > sx1) sx1 = x;
            if (y < sy0) sy0 = y;
            if (y > sy1) sy1 = y;
          }
        }
      }
      if (count > 24 && sx1 > sx0 && sy1 > sy0) {
        // Detect flat-cut bust/half-body portraits: wide opaque row at the bottom edge of the silhouette
        const checkRow = Math.max(sy0, sy1 - 1);
        let bottomOpaque = 0;
        const rowOff = checkRow * sampleW * 4;
        for (let x = sx0; x <= sx1; x++) {
          if (data[rowOff + x * 4 + 3] > 28) bottomOpaque++;
        }
        isFlatBottomCut = bottomOpaque / Math.max(1, sx1 - sx0 + 1) >= 0.32;

        minX = (sx0 / sampleW) * cw;
        maxX = ((sx1 + 1) / sampleW) * cw;
        minY = (sy0 / sampleH) * ch;
        maxY = ((isFlatBottomCut ? sy1 : sy1 + 1) / sampleH) * ch;
      }
    }
  } catch {
    // Keep theoretical artboard bounds
  }

  const paintW = Math.max(64, maxX - minX);
  const paintH = Math.max(64, maxY - minY);

  // Add calibrated breathing room for head tilt, twin-tail swing, wind, and vertical bounce
  const padL = paintW * 0.13;
  const padR = paintW * 0.13;
  const padT = paintH * 0.1;
  // Flush-anchor flat-cut bust/half-body portraits to the bottom frame edge so there is no floating gap;
  // for full-body standing characters, leave a gentle floor margin.
  const nearBottom = maxY > ch * 0.88;
  const padB = isFlatBottomCut ? -paintH * 0.008 : nearBottom ? paintH * 0.02 : paintH * 0.055;

  let sx = minX - padL;
  let sy = minY - padT;
  let sw = paintW + padL + padR;
  let sh = paintH + padT + padB;

  // Clamp aspect ratio to a handsome portrait/square showcase frame [0.62 .. 0.92]
  const rawAr = sw / Math.max(1, sh);
  const targetAr = Math.max(0.62, Math.min(0.92, rawAr));

  if (rawAr < targetAr) {
    // Slightly widen crop centered on character
    const nextW = sh * targetAr;
    sx -= (nextW - sw) * 0.5;
    sw = nextW;
  } else if (rawAr > targetAr) {
    // Slightly heighten crop biased toward top headroom (keep flat-cut bottom flush!)
    const nextH = sw / targetAr;
    sy -= (nextH - sh) * (isFlatBottomCut ? 1.0 : 0.7);
    sh = nextH;
  }

  // Keep crop within WebGL canvas bounds without distorting aspect ratio
  if (sw > cw) {
    const shrink = cw / sw;
    sw = cw;
    sh *= shrink;
  }
  if (sh > ch) {
    const shrink = ch / sh;
    sh = ch;
    sw *= shrink;
  }
  sx = Math.max(0, Math.min(cw - sw, sx));
  sy = Math.max(0, Math.min(ch - sh, sy));

  // Crisp portrait/HD output (strictly even width/height for H.264/VP9 encoders)
  const outH = resolveExportHeight(resolution);
  const minW = Math.round((outH * 4) / 9 / 2) * 2;
  const outW = Math.max(minW, Math.round((outH * (sw / Math.max(1, sh))) / 2) * 2);

  return {
    crop: { sx, sy, sw, sh },
    outW,
    outH,
  };
}

/**
 * Pre-render a studio-crafted backdrop onto an offscreen canvas so every recorded
 * frame looks rich, full, and intentional instead of a flat empty void.
 * Chroma mode stays 100% pure solid #00D62B green for effortless video keying.
 */
export function createStyledBackdropCanvas(
  w: number,
  h: number,
  background: StageBackground
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  if (background === 'chroma') {
    ctx.fillStyle = '#00D62B';
    ctx.fillRect(0, 0, w, h);
    return c;
  }

  if (background === 'ink') {
    // Deep studio spotlight vignette
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.06, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    grad.addColorStop(0, '#273047');
    grad.addColorStop(0.55, '#191E2B');
    grad.addColorStop(1, '#10131C');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Soft cobalt studio rim halo behind character
    const halo = ctx.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.42, w * 0.48);
    halo.addColorStop(0, 'rgba(79, 125, 255, 0.16)');
    halo.addColorStop(1, 'rgba(79, 125, 255, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    drawDotGrid(ctx, w, h, 26, 'rgba(255, 255, 255, 0.055)');
    drawFrameAccents(ctx, w, h, 'rgba(255, 255, 255, 0.14)');
    return c;
  }

  if (background === 'grid') {
    const tile = 24;
    ctx.fillStyle = '#F7F5F0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#EAE5DC';
    for (let y = 0; y < h; y += tile) {
      for (let x = 0; x < w; x += tile) {
        if (((x / tile) + (y / tile)) % 2 === 0) {
          ctx.fillRect(x, y, tile, tile);
        }
      }
    }
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(255, 255, 255, 0)');
    vig.addColorStop(1, 'rgba(26, 25, 23, 0.08)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
    drawFrameAccents(ctx, w, h, 'rgba(26, 25, 23, 0.12)');
    return c;
  }

  // Default 'paper': Warm Atelier studio card with soft spotlight & subtle drafting texture
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.4, w * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.74);
  grad.addColorStop(0, '#FDFBF7');
  grad.addColorStop(0.58, '#F3EFE6');
  grad.addColorStop(1, '#E5DED0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle warm cobalt + rose ambient studio aura behind the character so the frame feels full & vibrant
  const glowA = ctx.createRadialGradient(w * 0.32, h * 0.34, 0, w * 0.32, h * 0.34, w * 0.52);
  glowA.addColorStop(0, 'rgba(37, 78, 219, 0.065)');
  glowA.addColorStop(1, 'rgba(37, 78, 219, 0)');
  ctx.fillStyle = glowA;
  ctx.fillRect(0, 0, w, h);

  const glowB = ctx.createRadialGradient(w * 0.72, h * 0.62, 0, w * 0.72, h * 0.62, w * 0.48);
  glowB.addColorStop(0, 'rgba(232, 93, 42, 0.055)');
  glowB.addColorStop(1, 'rgba(232, 93, 42, 0)');
  ctx.fillStyle = glowB;
  ctx.fillRect(0, 0, w, h);

  drawDotGrid(ctx, w, h, 26, 'rgba(26, 25, 23, 0.055)');
  drawFrameAccents(ctx, w, h, 'rgba(26, 25, 23, 0.13)');
  return c;
}

function drawDotGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  step: number,
  color: string
): void {
  ctx.fillStyle = color;
  for (let y = step; y < h; y += step) {
    for (let x = step; x < w; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawFrameAccents(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string
): void {
  const m = 24;
  const len = 18;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(m, m + len);
  ctx.lineTo(m, m);
  ctx.lineTo(m + len, m);
  // Top-right
  ctx.moveTo(w - m - len, m);
  ctx.lineTo(w - m, m);
  ctx.lineTo(w - m, m + len);
  // Bottom-left
  ctx.moveTo(m, h - m - len);
  ctx.lineTo(m, h - m);
  ctx.lineTo(m + len, h - m);
  // Bottom-right
  ctx.moveTo(w - m - len, h - m);
  ctx.lineTo(w - m, h - m);
  ctx.lineTo(w - m, h - m - len);
  ctx.stroke();
}

export class StageVideoRecorder {
  private recCanvas: HTMLCanvasElement;
  private recCtx: CanvasRenderingContext2D;
  private backdropCanvas: HTMLCanvasElement | null;
  private crop: CropRect;
  private mediaRecorder: MediaRecorder;
  private stream: MediaStream;
  private chunks: Blob[] = [];
  private startedAt: number;
  private lastDrawAt = 0;
  private minIntervalMs: number;
  private mimeType: string;
  private ext: 'mp4' | 'webm';
  private stopped = false;

  public readonly width: number;
  public readonly height: number;

  constructor(
    webglCanvas: HTMLCanvasElement,
    model: AvatarModel,
    camera: CameraTransform,
    background: StageBackground,
    options: RecordingOptions = {}
  ) {
    const transparent = Boolean(options.transparent);
    const targetFps = options.fps ?? (options.highBitrate ? 60 : 30);
    this.minIntervalMs = Math.max(12, Math.floor(1000 / targetFps) - 2);

    const { mimeType, ext } = pickSupportedMimeType(transparent);
    this.mimeType = mimeType;
    this.ext = ext;

    const layout =
      options.customLayout ??
      (options.framing === 'full-stage'
        ? computeFullStageLayout(webglCanvas, options.resolution)
        : computeTightRecordingLayout(webglCanvas, model, camera, options.resolution));
    this.crop = layout.crop;
    this.width = layout.outW;
    this.height = layout.outH;

    this.recCanvas = document.createElement('canvas');
    this.recCanvas.width = this.width;
    this.recCanvas.height = this.height;
    const ctx = this.recCanvas.getContext('2d');
    if (!ctx) throw new Error('无法初始化视频录制画布上下文');
    this.recCtx = ctx;

    this.backdropCanvas = transparent ? null : createStyledBackdropCanvas(this.width, this.height, background);

    // Draw initial frame immediately before starting MediaRecorder so frame 0 is never blank
    this.drawFrame(webglCanvas);

    this.stream = this.recCanvas.captureStream(targetFps);
    if (options.audioTrack) {
      this.stream.addTrack(options.audioTrack);
    }
    const recorderOpts: MediaRecorderOptions = {
      videoBitsPerSecond: resolveVideoBitrate(options.resolution, options.highBitrate),
    };
    if (this.mimeType) {
      recorderOpts.mimeType = this.mimeType;
    }

    this.mediaRecorder = new MediaRecorder(this.stream, recorderOpts);
    this.mediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    this.startedAt = performance.now();
    this.mediaRecorder.start(250);
  }

  public getInfo(): RecordingStartInfo {
    return {
      width: this.width,
      height: this.height,
      mimeType: this.mimeType || 'video/webm',
      ext: this.ext,
    };
  }

  public captureFrame(webglCanvas: HTMLCanvasElement, now: number): void {
    if (this.stopped) return;
    if (now - this.lastDrawAt < this.minIntervalMs) return;
    this.lastDrawAt = now;
    this.drawFrame(webglCanvas);
  }

  private drawFrame(webglCanvas: HTMLCanvasElement): void {
    const ctx = this.recCtx;
    ctx.clearRect(0, 0, this.width, this.height);
    if (this.backdropCanvas) {
      ctx.drawImage(this.backdropCanvas, 0, 0);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      webglCanvas,
      this.crop.sx,
      this.crop.sy,
      this.crop.sw,
      this.crop.sh,
      0,
      0,
      this.width,
      this.height
    );
  }

  public stop(): Promise<RecordingResult> {
    if (this.stopped) {
      return Promise.resolve({
        blob: new Blob(this.chunks, { type: this.mimeType || 'video/webm' }),
        durationMs: Math.max(0, performance.now() - this.startedAt),
        width: this.width,
        height: this.height,
        mimeType: this.mimeType || 'video/webm',
        ext: this.ext,
      });
    }
    this.stopped = true;
    const durationMs = Math.max(100, performance.now() - this.startedAt);

    return new Promise<RecordingResult>((resolve) => {
      this.mediaRecorder.onstop = () => {
        for (const track of this.stream.getTracks()) {
          track.stop();
        }
        const finalMime =
          this.mediaRecorder.mimeType || this.mimeType || (this.ext === 'mp4' ? 'video/mp4' : 'video/webm');
        const finalExt: 'mp4' | 'webm' = finalMime.includes('mp4') ? 'mp4' : this.ext;
        const blob = new Blob(this.chunks, { type: finalMime });
        resolve({
          blob,
          durationMs,
          width: this.width,
          height: this.height,
          mimeType: finalMime,
          ext: finalExt,
        });
      };

      if (this.mediaRecorder.state !== 'inactive') {
        try {
          this.mediaRecorder.requestData();
        } catch {
          // ignore
        }
        this.mediaRecorder.stop();
      } else {
        for (const track of this.stream.getTracks()) {
          track.stop();
        }
        resolve({
          blob: new Blob(this.chunks, { type: this.mimeType || 'video/webm' }),
          durationMs,
          width: this.width,
          height: this.height,
          mimeType: this.mimeType || 'video/webm',
          ext: this.ext,
        });
      }
    });
  }
}

export function triggerVideoDownload(blob: Blob, modelName: string, ext: 'mp4' | 'webm'): string {
  const safeName =
    modelName
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .slice(0, 40) || 'komarig_avatar';
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `${safeName}_live2d_${ts}.${ext}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return filename;
}

interface FileSystemWritableFileStreamLike {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}

interface FileSystemFileHandleLike {
  createWritable(): Promise<FileSystemWritableFileStreamLike>;
}

interface FileSystemDirectoryHandleLike {
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandleLike>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FileSystemDirectoryHandleLike>;
}

export function supportsDirectoryExport(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export function resolveOfflineLayout(
  webglCanvas: HTMLCanvasElement,
  model: AvatarModel,
  camera: CameraTransform,
  framing: RecordingFramingMode | undefined,
  durationSec: number,
  renderAtTime: (timeSec: number, dt: number) => void,
  resetBeforeRender?: () => void,
  resolution?: ExportResolutionPreset
): RecordingLayout {
  if (framing === 'full-stage') {
    return computeFullStageLayout(webglCanvas, resolution);
  }
  if (framing === 'timeline-union') {
    const layout = computeTimelineUnionLayout(
      webglCanvas,
      model,
      camera,
      durationSec,
      renderAtTime,
      resolution
    );
    resetBeforeRender?.();
    return layout;
  }
  renderAtTime(0, 1 / 60);
  const layout = computeTightRecordingLayout(webglCanvas, model, camera, resolution);
  resetBeforeRender?.();
  return layout;
}

/**
 * Silently pre-warms physics (hair, skirt, bust, springs) across the tail window
 * of the loop so frame 0 begins with continuous periodic velocity and angle.
 */
export function runSeamlessLoopWarmUp(
  durationSec: number,
  fps: number,
  renderAtTime: (timeSec: number, dt: number) => void,
  resetBeforeRender?: () => void
): void {
  resetBeforeRender?.();
  const safeFps = Math.max(1, fps);
  const dt = 1 / safeFps;
  const warmDur = Math.min(Math.max(0, durationSec), 2.0);
  const steps = Math.max(0, Math.round(warmDur * safeFps));
  if (steps <= 0) return;

  const startT = Math.max(0, durationSec - warmDur);
  for (let i = 0; i < steps; i++) {
    const t = Math.min(durationSec, startT + i * dt);
    renderAtTime(t, dt);
  }
}

/**
 * Deterministic offline 60fps PNG Sequence exporter (transparent alpha or styled backdrop).
 * Steps the timeline frame-by-frame with zero dropped frames for After Effects / Premiere.
 */
export async function exportPngSequenceZip(
  webglCanvas: HTMLCanvasElement,
  model: AvatarModel,
  camera: CameraTransform,
  background: StageBackground,
  options: {
    transparent: boolean;
    fps: number;
    durationSec: number;
    startSec?: number;
    framing?: RecordingFramingMode;
    resolution?: ExportResolutionPreset;
    seamlessLoop?: boolean;
    renderAtTime: (timeSec: number, dt: number) => void;
    resetBeforeRender?: () => void;
    onProgress?: (frame: number, total: number) => void;
  }
): Promise<{ blob: Blob; frameCount: number; width: number; height: number }> {
  const fps = Math.max(15, Math.min(60, options.fps));
  const dt = 1 / fps;
  const rangeStart = Math.max(0, options.startSec ?? 0);
  const rangeEnd = Math.max(rangeStart + dt, options.durationSec);
  const span = rangeEnd - rangeStart;
  const totalFrames = Math.max(1, Math.round(span * fps));

  const layout = resolveOfflineLayout(
    webglCanvas,
    model,
    camera,
    options.framing,
    options.durationSec,
    options.renderAtTime,
    options.resetBeforeRender,
    options.resolution
  );
  if (options.seamlessLoop) {
    runSeamlessLoopWarmUp(options.durationSec, fps, options.renderAtTime, options.resetBeforeRender);
  }
  const outCanvas = document.createElement('canvas');
  outCanvas.width = layout.outW;
  outCanvas.height = layout.outH;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize PNG export canvas');
  const backdrop = options.transparent
    ? null
    : createStyledBackdropCanvas(layout.outW, layout.outH, background);

  const zip = new JSZip();
  const folder = zip.folder('frames')!;

  for (let i = 0; i < totalFrames; i++) {
    const t = Math.min(rangeEnd, rangeStart + i * dt);
    options.renderAtTime(t, dt);
    ctx.clearRect(0, 0, layout.outW, layout.outH);
    if (backdrop) ctx.drawImage(backdrop, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      webglCanvas,
      layout.crop.sx,
      layout.crop.sy,
      layout.crop.sw,
      layout.crop.sh,
      0,
      0,
      layout.outW,
      layout.outH
    );

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
    });
    const padded = String(i).padStart(4, '0');
    folder.file(`frame_${padded}.png`, pngBlob);
    options.onProgress?.(i + 1, totalFrames);

    // Yield briefly every 8 frames so UI progress stays responsive
    if (i % 8 === 7) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 3 } });
  return { blob, frameCount: totalFrames, width: layout.outW, height: layout.outH };
}

/**
 * Streaming PNG Sequence exporter directly to a local directory (Chrome/Edge File System Access API).
 * Writes each PNG immediately to disk so long 60fps clips use near-constant RAM.
 */
export async function exportPngSequenceToDirectory(
  webglCanvas: HTMLCanvasElement,
  model: AvatarModel,
  camera: CameraTransform,
  background: StageBackground,
  options: {
    transparent: boolean;
    fps: number;
    durationSec: number;
    startSec?: number;
    framing?: RecordingFramingMode;
    resolution?: ExportResolutionPreset;
    seamlessLoop?: boolean;
    folderPrefix?: string;
    renderAtTime: (timeSec: number, dt: number) => void;
    resetBeforeRender?: () => void;
    onProgress?: (frame: number, total: number) => void;
  }
): Promise<{ dirName: string; frameCount: number; width: number; height: number } | null> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandleLike>;
    }
  ).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error('Trình duyệt hiện tại không hỗ trợ ghi trực tiếp ra thư mục (chỉ hỗ trợ Chrome/Edge).');
  }

  let rootDir: FileSystemDirectoryHandleLike;
  try {
    rootDir = await picker({ mode: 'readwrite' });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }

  const safePrefix =
    (options.folderPrefix || model.name || 'komarig')
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .slice(0, 36) || 'komarig';
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const subName = `${safePrefix}_png_${ts}`;
  const outDir = await rootDir.getDirectoryHandle(subName, { create: true });

  const fps = Math.max(15, Math.min(60, options.fps));
  const dt = 1 / fps;
  const rangeStart = Math.max(0, options.startSec ?? 0);
  const rangeEnd = Math.max(rangeStart + dt, options.durationSec);
  const totalFrames = Math.max(1, Math.round((rangeEnd - rangeStart) * fps));

  const layout = resolveOfflineLayout(
    webglCanvas,
    model,
    camera,
    options.framing,
    options.durationSec,
    options.renderAtTime,
    options.resetBeforeRender,
    options.resolution
  );
  if (options.seamlessLoop) {
    runSeamlessLoopWarmUp(options.durationSec, fps, options.renderAtTime, options.resetBeforeRender);
  }
  const outCanvas = document.createElement('canvas');
  outCanvas.width = layout.outW;
  outCanvas.height = layout.outH;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize PNG export canvas');
  const backdrop = options.transparent
    ? null
    : createStyledBackdropCanvas(layout.outW, layout.outH, background);

  for (let i = 0; i < totalFrames; i++) {
    const t = Math.min(rangeEnd, rangeStart + i * dt);
    options.renderAtTime(t, dt);
    ctx.clearRect(0, 0, layout.outW, layout.outH);
    if (backdrop) ctx.drawImage(backdrop, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      webglCanvas,
      layout.crop.sx,
      layout.crop.sy,
      layout.crop.sw,
      layout.crop.sh,
      0,
      0,
      layout.outW,
      layout.outH
    );

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
    });
    const padded = String(i).padStart(4, '0');
    const fileHandle = await outDir.getFileHandle(`frame_${padded}.png`, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(pngBlob);
    await writable.close();
    options.onProgress?.(i + 1, totalFrames);

    if (i % 4 === 3) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return { dirName: `${rootDir.name}/${subName}`, frameCount: totalFrames, width: layout.outW, height: layout.outH };
}

/**
 * Renders a deterministic PNG Blob array for a [startSec, endSec] range (used by Local FFmpeg Bridge
 * for ProRes 4444 / MP4 H.264 with transparent fallback to PNG Sequence ZIP).
 */
export async function renderPngFramesBatch(
  webglCanvas: HTMLCanvasElement,
  model: AvatarModel,
  camera: CameraTransform,
  background: StageBackground,
  options: {
    transparent: boolean;
    fps: number;
    startSec: number;
    endSec: number;
    framing?: RecordingFramingMode;
    resolution?: ExportResolutionPreset;
    seamlessLoop?: boolean;
    renderAtTime: (timeSec: number, dt: number) => void;
    resetBeforeRender?: () => void;
    onProgress?: (frame: number, total: number) => void;
  }
): Promise<{ blobs: Blob[]; width: number; height: number }> {
  const fps = Math.max(15, Math.min(60, options.fps));
  const dt = 1 / fps;
  const rangeStart = Math.max(0, options.startSec);
  const rangeEnd = Math.max(rangeStart + dt, options.endSec);
  const totalFrames = Math.max(1, Math.round((rangeEnd - rangeStart) * fps));

  const layout = resolveOfflineLayout(
    webglCanvas,
    model,
    camera,
    options.framing,
    rangeEnd,
    options.renderAtTime,
    options.resetBeforeRender,
    options.resolution
  );
  if (options.seamlessLoop) {
    runSeamlessLoopWarmUp(rangeEnd, fps, options.renderAtTime, options.resetBeforeRender);
  }
  const outCanvas = document.createElement('canvas');
  outCanvas.width = layout.outW;
  outCanvas.height = layout.outH;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize PNG batch canvas');
  const backdrop = options.transparent
    ? null
    : createStyledBackdropCanvas(layout.outW, layout.outH, background);

  const blobs: Blob[] = [];
  for (let i = 0; i < totalFrames; i++) {
    const t = Math.min(rangeEnd, rangeStart + i * dt);
    options.renderAtTime(t, dt);
    ctx.clearRect(0, 0, layout.outW, layout.outH);
    if (backdrop) ctx.drawImage(backdrop, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      webglCanvas,
      layout.crop.sx,
      layout.crop.sy,
      layout.crop.sw,
      layout.crop.sh,
      0,
      0,
      layout.outW,
      layout.outH
    );
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
    });
    blobs.push(pngBlob);
    options.onProgress?.(i + 1, totalFrames);
    if (i % 8 === 7) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return { blobs, width: layout.outW, height: layout.outH };
}
