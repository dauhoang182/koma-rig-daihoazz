export type PaintToolId =
  | 'brush'
  | 'eraser'
  | 'clone'
  | 'smudge'
  | 'fill'
  | 'eyedropper';

export type PaintSampleSource = 'part' | 'composite' | 'visual';

export type PaintBrushConfig = {
  size: number;
  opacity: number;
  flow: number;
  hardness: number;
  stabilizer: number;
  spacing?: number;
  alphaLock: boolean;
  pressureSize: boolean;
  pressureOpacity: boolean;
  fillTolerance: number;
  fillExpand: number;
  sampleSource: PaintSampleSource;
  color: string;
};

export type PaintPoint = {
  x: number;
  y: number;
  pressure: number;
};

export type CloneAnchor = { x: number; y: number } | null;

const MAX_UNDO_STEPS = 30;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clampByte(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function hexToRgba(hex: string): [number, number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3 || clean.length === 4) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    const a = clean.length === 4 ? parseInt(clean[3] + clean[3], 16) : 255;
    if ([r, g, b, a].some(Number.isNaN)) return [0, 0, 0, 255];
    return [r, g, b, a];
  }
  if (clean.length === 6 || clean.length === 8) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const a = clean.length === 8 ? parseInt(clean.slice(6, 8), 16) : 255;
    if ([r, g, b, a].some(Number.isNaN)) return [0, 0, 0, 255];
    return [r, g, b, a];
  }
  return [0, 0, 0, 255];
}

export function rgbaToHex(r: number, g: number, b: number): string {
  const hr = clampByte(r).toString(16).padStart(2, '0');
  const hg = clampByte(g).toString(16).padStart(2, '0');
  const hb = clampByte(b).toString(16).padStart(2, '0');
  return `#${hr}${hg}${hb}`;
}

export function getSafe2dContext(
  canvas: HTMLCanvasElement,
  willReadFrequently = false
): CanvasRenderingContext2D | null {
  try {
    const ctx = canvas.getContext('2d', {
      willReadFrequently,
      colorSpace: 'srgb',
    } as CanvasRenderingContext2DSettings);
    if (ctx) return ctx;
  } catch {
    // Fallback for browsers that do not support colorSpace option
  }
  return canvas.getContext('2d', willReadFrequently ? { willReadFrequently: true } : undefined);
}

export function samplePixelColor(
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  options?: { radius?: number; minAlpha?: number }
): string | null {
  const px = Math.floor(x);
  const py = Math.floor(y);
  if (
    !Number.isFinite(px) ||
    !Number.isFinite(py) ||
    px < 0 ||
    py < 0 ||
    px >= canvas.width ||
    py >= canvas.height
  ) {
    return null;
  }
  const ctx = getSafe2dContext(canvas, true);
  if (!ctx) return null;

  const radius = Math.max(0, Math.min(4, Math.floor(options?.radius ?? 0)));
  const minAlpha = Math.max(1, Math.min(255, Math.floor(options?.minAlpha ?? 16)));

  if (radius === 0) {
    const d = ctx.getImageData(px, py, 1, 1).data;
    if (d[3] < minAlpha) return null;
    return rgbaToHex(d[0], d[1], d[2]);
  }

  const x0 = Math.max(0, px - radius);
  const y0 = Math.max(0, py - radius);
  const x1 = Math.min(canvas.width - 1, px + radius);
  const y1 = Math.min(canvas.height - 1, py + radius);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const data = ctx.getImageData(x0, y0, w, h).data;

  // Alpha-weighted average so stray/semi-transparent edge pixels never corrupt RGB
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumW = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < minAlpha) continue;
    const weight = a / 255;
    sumR += data[i] * weight;
    sumG += data[i + 1] * weight;
    sumB += data[i + 2] * weight;
    sumW += weight;
  }
  if (sumW <= 0) return null;
  return rgbaToHex(sumR / sumW, sumG / sumW, sumB / sumW);
}

export function floodFillCanvas(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string,
  opacity: number,
  tolerance: number,
  expandPx: number,
  alphaLock: boolean
): boolean {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  if (width <= 0 || height <= 0) return false;

  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (
    !Number.isFinite(sx) ||
    !Number.isFinite(sy) ||
    sx < 0 ||
    sy < 0 ||
    sx >= width ||
    sy >= height
  ) {
    return false;
  }

  const [fr, fg, fb, fa] = hexToRgba(fillHex);
  const effAlpha = Math.round(clamp(opacity, 0, 1) * (fa / 255) * 255);
  if (effAlpha <= 0) return false;

  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  const startPos = sy * width + sx;
  const startIdx = startPos * 4;
  const tr = data[startIdx];
  const tg = data[startIdx + 1];
  const tb = data[startIdx + 2];
  const ta = data[startIdx + 3];

  if (alphaLock && ta === 0) return false;

  const tol = clamp(Math.round(tolerance), 0, 255);
  const mask = new Uint8Array(width * height);

  const matches = (pos: number): boolean => {
    if (mask[pos] !== 0) return false;
    const idx = pos * 4;
    const a = data[idx + 3];
    if (alphaLock && a === 0) return false;
    if (ta === 0) {
      return a <= tol;
    }
    return (
      Math.abs(data[idx] - tr) <= tol &&
      Math.abs(data[idx + 1] - tg) <= tol &&
      Math.abs(data[idx + 2] - tb) <= tol &&
      Math.abs(a - ta) <= tol
    );
  };

  // Iterative scanline BFS queue (stores packed pixel indices)
  const queue: number[] = [startPos];
  let head = 0;

  while (head < queue.length) {
    const seed = queue[head++];
    if (mask[seed] !== 0) continue;

    const y = Math.floor(seed / width);
    let x = seed - y * width;
    if (!matches(seed)) continue;

    let left = x;
    while (left > 0 && matches(y * width + left - 1)) {
      left--;
    }
    let right = x;
    while (right + 1 < width && matches(y * width + right + 1)) {
      right++;
    }

    const rowOffset = y * width;
    let spanAbove = false;
    let spanBelow = false;

    for (x = left; x <= right; x++) {
      mask[rowOffset + x] = 1;

      if (y > 0) {
        const upPos = (y - 1) * width + x;
        const upMatch = matches(upPos);
        if (!spanAbove && upMatch) {
          queue.push(upPos);
          spanAbove = true;
        } else if (spanAbove && !upMatch) {
          spanAbove = false;
        }
      }

      if (y + 1 < height) {
        const downPos = (y + 1) * width + x;
        const downMatch = matches(downPos);
        if (!spanBelow && downMatch) {
          queue.push(downPos);
          spanBelow = true;
        } else if (spanBelow && !downMatch) {
          spanBelow = false;
        }
      }
    }
  }

  const expand = clamp(Math.round(expandPx), 0, 2);
  let activeMask = mask;
  for (let step = 0; step < expand; step++) {
    const nextMask = new Uint8Array(activeMask);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const pos = row + x;
        if (activeMask[pos] === 1) continue;
        if (alphaLock && data[pos * 4 + 3] === 0) continue;
        if (
          (x > 0 && activeMask[pos - 1] === 1) ||
          (x + 1 < width && activeMask[pos + 1] === 1) ||
          (y > 0 && activeMask[pos - width] === 1) ||
          (y + 1 < height && activeMask[pos + width] === 1)
        ) {
          nextMask[pos] = 1;
        }
      }
    }
    activeMask = nextMask;
  }

  const srcA = effAlpha / 255;
  const invSrcA = 1 - srcA;
  let changed = false;

  for (let pos = 0; pos < activeMask.length; pos++) {
    if (activeMask[pos] === 0) continue;
    const idx = pos * 4;
    const dstR = data[idx];
    const dstG = data[idx + 1];
    const dstB = data[idx + 2];
    const dstA = data[idx + 3];

    let outR: number;
    let outG: number;
    let outB: number;
    let outA: number;

    if (alphaLock) {
      if (dstA === 0) continue;
      outR = Math.round(fr * srcA + dstR * invSrcA);
      outG = Math.round(fg * srcA + dstG * invSrcA);
      outB = Math.round(fb * srcA + dstB * invSrcA);
      outA = dstA;
    } else if (effAlpha === 255) {
      outR = fr;
      outG = fg;
      outB = fb;
      outA = 255;
    } else {
      const da = dstA / 255;
      const compA = srcA + da * invSrcA;
      if (compA <= 0) continue;
      outR = Math.round((fr * srcA + dstR * da * invSrcA) / compA);
      outG = Math.round((fg * srcA + dstG * da * invSrcA) / compA);
      outB = Math.round((fb * srcA + dstB * da * invSrcA) / compA);
      outA = Math.round(compA * 255);
    }

    if (outR !== dstR || outG !== dstG || outB !== dstB || outA !== dstA) {
      data[idx] = outR;
      data[idx + 1] = outG;
      data[idx + 2] = outB;
      data[idx + 3] = outA;
      changed = true;
    }
  }

  if (changed) {
    ctx.putImageData(img, 0, 0);
  }
  return changed;
}

export function defringeCanvas(
  ctx: CanvasRenderingContext2D,
  radiusPx = 1
): boolean {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  if (width <= 0 || height <= 0) return false;

  const radius = clamp(Math.round(radiusPx), 1, 4);
  const img = ctx.getImageData(0, 0, width, height);
  const src = new Uint8ClampedArray(img.data);
  const dst = img.data;
  let changed = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = src[idx + 3];
      if (a === 0 || a >= 245) continue;

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let weightSum = 0;
      let hasSolidNeighbor = false;
      let hasTransparentNeighbor = false;

      const minY = Math.max(0, y - radius);
      const maxY = Math.min(height - 1, y + radius);
      const minX = Math.max(0, x - radius);
      const maxX = Math.min(width - 1, x + radius);

      for (let ny = minY; ny <= maxY; ny++) {
        for (let nx = minX; nx <= maxX; nx++) {
          if (nx === x && ny === y) continue;
          const nIdx = (ny * width + nx) * 4;
          const na = src[nIdx + 3];
          const dx = nx - x;
          const dy = ny - y;
          const distSq = dx * dx + dy * dy;

          if (na === 0 && distSq <= 2) {
            hasTransparentNeighbor = true;
          }
          if (na >= 220) {
            hasSolidNeighbor = true;
          }
          if (na >= Math.max(200, a + 24)) {
            const w = na / distSq;
            sumR += src[nIdx] * w;
            sumG += src[nIdx + 1] * w;
            sumB += src[nIdx + 2] * w;
            weightSum += w;
          }
        }
      }

      // Trim very faint outer fringe adjacent to transparent background
      if (a < 18 && hasTransparentNeighbor && !hasSolidNeighbor) {
        dst[idx] = 0;
        dst[idx + 1] = 0;
        dst[idx + 2] = 0;
        dst[idx + 3] = 0;
        changed = true;
        continue;
      }

      if (weightSum > 0) {
        const nr = Math.round(sumR / weightSum);
        const ng = Math.round(sumG / weightSum);
        const nb = Math.round(sumB / weightSum);
        if (nr !== src[idx] || ng !== src[idx + 1] || nb !== src[idx + 2]) {
          dst[idx] = nr;
          dst[idx + 1] = ng;
          dst[idx + 2] = nb;
          changed = true;
        }
      }
    }
  }

  if (changed) {
    ctx.putImageData(img, 0, 0);
  }
  return changed;
}

export function cleanStrayAlpha(
  ctx: CanvasRenderingContext2D,
  threshold = 20
): boolean {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  if (width <= 0 || height <= 0) return false;

  const thresh = clamp(Math.round(threshold), 0, 255);
  if (thresh === 0) return false;

  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  let changed = false;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a > 0 && a < thresh) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
      changed = true;
    }
  }

  if (changed) {
    ctx.putImageData(img, 0, 0);
  }
  return changed;
}

function drawClampedSourceRegion(
  dstCtx: CanvasRenderingContext2D,
  srcCanvas: HTMLCanvasElement,
  srcCenterX: number,
  srcCenterY: number,
  stampSize: number
): void {
  const r = stampSize / 2;
  const rawSx = srcCenterX - r;
  const rawSy = srcCenterY - r;
  const rawEx = rawSx + stampSize;
  const rawEy = rawSy + stampSize;

  const sx = Math.max(0, rawSx);
  const sy = Math.max(0, rawSy);
  const ex = Math.min(srcCanvas.width, rawEx);
  const ey = Math.min(srcCanvas.height, rawEy);
  const sw = ex - sx;
  const sh = ey - sy;

  if (sw <= 0 || sh <= 0) return;
  const dx = sx - rawSx;
  const dy = sy - rawSy;
  dstCtx.drawImage(srcCanvas, sx, sy, sw, sh, dx, dy, sw, sh);
}

export class PaintStrokeEngine {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;

  private undoStack: ImageData[] = [];
  private redoStack: ImageData[] = [];

  // Cached radial stamp for brush/eraser & feather mask for clone/smudge
  private stampCanvas: HTMLCanvasElement;
  private stampCtx: CanvasRenderingContext2D;
  private stampCacheKey = '';

  private featherCanvas: HTMLCanvasElement;
  private featherCtx: CanvasRenderingContext2D;
  private featherCacheKey = '';

  // Scratch canvases for opacity-capped strokes, clone, and smudge
  private baseCanvas: HTMLCanvasElement | null = null;
  private baseCtx: CanvasRenderingContext2D | null = null;
  private strokeCanvas: HTMLCanvasElement | null = null;
  private strokeCtx: CanvasRenderingContext2D | null = null;

  private cloneBufCanvas: HTMLCanvasElement;
  private cloneBufCtx: CanvasRenderingContext2D;
  private smudgeBufCanvas: HTMLCanvasElement;
  private smudgeBufCtx: CanvasRenderingContext2D;

  // Active stroke state
  private isDrawing = false;
  private activeTool: PaintToolId = 'brush';
  private strokeDirty = false;
  private usesStrokeBuffer = false;
  private preStrokeSnapshot: ImageData | null = null;
  private smoothedPt: PaintPoint = { x: 0, y: 0, pressure: 1 };
  private distanceResidual = 0;
  private cloneOffset: { x: number; y: number } | null = null;
  private smudgeSize = 1;
  private dirtyMinX = 0;
  private dirtyMinY = 0;
  private dirtyMaxX = 0;
  private dirtyMaxY = 0;

  constructor(width: number, height: number) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    const ctx = getSafe2dContext(this.canvas, true);
    if (!ctx) {
      throw new Error('Failed to create 2D context for PaintStrokeEngine');
    }
    this.ctx = ctx;

    this.stampCanvas = document.createElement('canvas');
    const sCtx = getSafe2dContext(this.stampCanvas, false);
    if (!sCtx) throw new Error('Failed to create stamp 2D context');
    this.stampCtx = sCtx;

    this.featherCanvas = document.createElement('canvas');
    const fCtx = getSafe2dContext(this.featherCanvas, false);
    if (!fCtx) throw new Error('Failed to create feather 2D context');
    this.featherCtx = fCtx;

    this.cloneBufCanvas = document.createElement('canvas');
    const cCtx = getSafe2dContext(this.cloneBufCanvas, false);
    if (!cCtx) throw new Error('Failed to create clone buffer 2D context');
    this.cloneBufCtx = cCtx;

    this.smudgeBufCanvas = document.createElement('canvas');
    const mCtx = getSafe2dContext(this.smudgeBufCanvas, false);
    if (!mCtx) throw new Error('Failed to create smudge buffer 2D context');
    this.smudgeBufCtx = mCtx;
  }

  get width(): number {
    return this.canvas.width;
  }

  get height(): number {
    return this.canvas.height;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  pushSnapshot(): void {
    const snap = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
    this.pushUndoImageData(snap);
    this.redoStack.length = 0;
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    const current = this.ctx.getImageData(
      0,
      0,
      this.canvas.width,
      this.canvas.height
    );
    this.redoStack.push(current);
    if (this.redoStack.length > MAX_UNDO_STEPS) {
      this.redoStack.shift();
    }
    this.ctx.putImageData(prev, 0, 0);
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    const current = this.ctx.getImageData(
      0,
      0,
      this.canvas.width,
      this.canvas.height
    );
    this.pushUndoImageData(current);
    this.ctx.putImageData(next, 0, 0);
    return true;
  }

  resetToImage(img: CanvasImageSource): void {
    this.isDrawing = false;
    this.strokeDirty = false;
    this.preStrokeSnapshot = null;
    this.undoStack.length = 0;
    this.redoStack.length = 0;

    this.ctx.save();
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.globalAlpha = 1;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
  }

  beginStroke(
    pt: PaintPoint,
    tool: PaintToolId,
    cfg: PaintBrushConfig,
    cloneSourceCanvas?: HTMLCanvasElement | null,
    cloneAnchor?: CloneAnchor
  ): void {
    this.activeTool = tool;
    this.strokeDirty = false;
    this.usesStrokeBuffer = false;
    this.distanceResidual = 0;
    this.cloneOffset = null;
    this.dirtyMinX = this.canvas.width;
    this.dirtyMinY = this.canvas.height;
    this.dirtyMaxX = 0;
    this.dirtyMaxY = 0;

    if (tool === 'eyedropper') {
      this.isDrawing = false;
      this.preStrokeSnapshot = null;
      return;
    }

    this.preStrokeSnapshot = this.ctx.getImageData(
      0,
      0,
      this.canvas.width,
      this.canvas.height
    );

    if (tool === 'fill') {
      this.isDrawing = false;
      this.strokeDirty = floodFillCanvas(
        this.ctx,
        pt.x,
        pt.y,
        cfg.color,
        cfg.opacity,
        cfg.fillTolerance,
        cfg.fillExpand,
        cfg.alphaLock
      );
      return;
    }

    this.isDrawing = true;
    const startPt: PaintPoint = {
      x: pt.x,
      y: pt.y,
      pressure: clamp(pt.pressure || 1, 0.05, 1),
    };
    this.smoothedPt = { ...startPt };

    if (tool === 'clone') {
      if (cloneAnchor && cloneSourceCanvas) {
        this.cloneOffset = {
          x: cloneAnchor.x - startPt.x,
          y: cloneAnchor.y - startPt.y,
        };
        this.stampClone(startPt, cfg, cloneSourceCanvas);
      }
      return;
    }

    if (tool === 'smudge') {
      const size = Math.max(2, Math.ceil(cfg.size));
      this.smudgeSize = size;
      this.ensureBufferSize(this.smudgeBufCanvas, size, size);
      this.pickupSmudge(startPt.x, startPt.y, size, cfg.hardness);
      return;
    }

    // Brush or Eraser
    const opacity = clamp(cfg.opacity, 0, 1);
    if (opacity < 0.999) {
      this.ensureStrokeBuffers();
      if (this.baseCtx && this.strokeCtx) {
        this.usesStrokeBuffer = true;
        this.baseCtx.globalCompositeOperation = 'copy';
        this.baseCtx.globalAlpha = 1;
        this.baseCtx.drawImage(this.canvas, 0, 0);
        this.strokeCtx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
    }

    this.stampBrushOrEraser(startPt, tool, cfg);
    if (this.usesStrokeBuffer) {
      this.flushStrokeBuffer(tool, cfg);
    }
  }

  continueStroke(
    pt: PaintPoint,
    tool: PaintToolId,
    cfg: PaintBrushConfig,
    cloneSourceCanvas?: HTMLCanvasElement | null
  ): void {
    if (!this.isDrawing) return;
    if (tool === 'eyedropper' || tool === 'fill') return;

    const stab = clamp(cfg.stabilizer, 0, 10);
    const smoothFactor = stab <= 0 ? 1 : 1 / (1 + stab * 0.65);

    const nextPt: PaintPoint = {
      x: this.smoothedPt.x + (pt.x - this.smoothedPt.x) * smoothFactor,
      y: this.smoothedPt.y + (pt.y - this.smoothedPt.y) * smoothFactor,
      pressure:
        this.smoothedPt.pressure +
        (clamp(pt.pressure || 1, 0.05, 1) - this.smoothedPt.pressure) *
          Math.max(0.35, smoothFactor),
    };

    const dx = nextPt.x - this.smoothedPt.x;
    const dy = nextPt.y - this.smoothedPt.y;
    const dp = nextPt.pressure - this.smoothedPt.pressure;
    const segLen = Math.hypot(dx, dy);

    if (segLen < 1e-4) return;

    const baseSize = Math.max(1, cfg.size);
    const spacingRatio = clamp(cfg.spacing ?? 0.14, 0.04, 0.8);
    const getSpacing = (pressure: number): number => {
      const s =
        tool !== 'smudge' && cfg.pressureSize
          ? Math.max(1, baseSize * (0.2 + 0.8 * pressure))
          : baseSize;
      return Math.max(0.75, s * spacingRatio);
    };

    let spacing = getSpacing(this.smoothedPt.pressure);
    let dist = spacing - this.distanceResidual;
    let stampedAny = false;

    while (dist <= segLen) {
      const t = dist / segLen;
      const interp: PaintPoint = {
        x: this.smoothedPt.x + dx * t,
        y: this.smoothedPt.y + dy * t,
        pressure: this.smoothedPt.pressure + dp * t,
      };

      if (tool === 'clone') {
        if (cloneSourceCanvas && this.cloneOffset) {
          this.stampClone(interp, cfg, cloneSourceCanvas);
          stampedAny = true;
        }
      } else if (tool === 'smudge') {
        this.stampSmudge(interp, cfg);
        stampedAny = true;
      } else {
        this.stampBrushOrEraser(interp, tool, cfg);
        stampedAny = true;
      }

      spacing = getSpacing(interp.pressure);
      dist += spacing;
    }

    this.distanceResidual = segLen - (dist - spacing);
    this.smoothedPt = nextPt;

    if (stampedAny && this.usesStrokeBuffer) {
      this.flushStrokeBuffer(tool, cfg);
    }
  }

  endStroke(): boolean {
    if (this.activeTool === 'eyedropper') {
      this.isDrawing = false;
      this.preStrokeSnapshot = null;
      return false;
    }

    this.isDrawing = false;
    this.usesStrokeBuffer = false;
    this.cloneOffset = null;

    const changed = this.strokeDirty;
    if (changed && this.preStrokeSnapshot) {
      this.pushUndoImageData(this.preStrokeSnapshot);
      this.redoStack.length = 0;
    }

    this.preStrokeSnapshot = null;
    this.strokeDirty = false;
    return changed;
  }

  private pushUndoImageData(snap: ImageData): void {
    this.undoStack.push(snap);
    if (this.undoStack.length > MAX_UNDO_STEPS) {
      this.undoStack.shift();
    }
  }

  private ensureStrokeBuffers(): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (!this.baseCanvas || this.baseCanvas.width !== w || this.baseCanvas.height !== h) {
      this.baseCanvas = document.createElement('canvas');
      this.baseCanvas.width = w;
      this.baseCanvas.height = h;
      this.baseCtx = getSafe2dContext(this.baseCanvas, false);
    }
    if (
      !this.strokeCanvas ||
      this.strokeCanvas.width !== w ||
      this.strokeCanvas.height !== h
    ) {
      this.strokeCanvas = document.createElement('canvas');
      this.strokeCanvas.width = w;
      this.strokeCanvas.height = h;
      this.strokeCtx = getSafe2dContext(this.strokeCanvas, false);
    }
  }

  private ensureBufferSize(
    buf: HTMLCanvasElement,
    w: number,
    h: number
  ): void {
    if (buf.width !== w || buf.height !== h) {
      buf.width = w;
      buf.height = h;
    }
  }

  private rebuildStampIfNeeded(
    tool: PaintToolId,
    size: number,
    hardness: number,
    color: string
  ): void {
    const s = Math.max(1, Math.round(size));
    const h = Math.round(clamp(hardness, 0, 1) * 100);
    const c = tool === 'eraser' ? 'eraser' : color.trim().toLowerCase();
    const key = `${tool}|${s}|${h}|${c}`;
    if (key === this.stampCacheKey) return;

    this.stampCacheKey = key;
    this.ensureBufferSize(this.stampCanvas, s, s);
    this.stampCtx.clearRect(0, 0, s, s);

    const r = s / 2;
    const [cr, cg, cb] = tool === 'eraser' ? [0, 0, 0] : hexToRgba(color);
    const stop = clamp(hardness, 0, 0.98);
    const grad = this.stampCtx.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 1)`);
    if (stop > 0) {
      grad.addColorStop(stop, `rgba(${cr}, ${cg}, ${cb}, 1)`);
    }
    grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);

    this.stampCtx.fillStyle = grad;
    this.stampCtx.fillRect(0, 0, s, s);
  }

  private rebuildFeatherIfNeeded(size: number, hardness: number): void {
    const s = Math.max(2, Math.ceil(size));
    const h = Math.round(clamp(hardness, 0, 1) * 100);
    const key = `${s}|${h}`;
    if (key === this.featherCacheKey) return;

    this.featherCacheKey = key;
    this.ensureBufferSize(this.featherCanvas, s, s);
    this.featherCtx.clearRect(0, 0, s, s);

    const r = s / 2;
    const stop = clamp(hardness, 0, 0.98);
    const grad = this.featherCtx.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
    if (stop > 0) {
      grad.addColorStop(stop, 'rgba(0, 0, 0, 1)');
    }
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    this.featherCtx.fillStyle = grad;
    this.featherCtx.fillRect(0, 0, s, s);
  }

  private expandDirtyRect(x: number, y: number, drawSize: number): void {
    const pad = drawSize / 2 + 2;
    const minX = Math.max(0, Math.floor(x - pad));
    const minY = Math.max(0, Math.floor(y - pad));
    const maxX = Math.min(this.canvas.width, Math.ceil(x + pad));
    const maxY = Math.min(this.canvas.height, Math.ceil(y + pad));
    if (minX < this.dirtyMinX) this.dirtyMinX = minX;
    if (minY < this.dirtyMinY) this.dirtyMinY = minY;
    if (maxX > this.dirtyMaxX) this.dirtyMaxX = maxX;
    if (maxY > this.dirtyMaxY) this.dirtyMaxY = maxY;
  }

  private stampBrushOrEraser(
    pt: PaintPoint,
    tool: PaintToolId,
    cfg: PaintBrushConfig
  ): void {
    const baseSize = Math.max(1, cfg.size);
    this.rebuildStampIfNeeded(tool, baseSize, cfg.hardness, cfg.color);

    const drawSize = cfg.pressureSize
      ? Math.max(1, baseSize * (0.2 + 0.8 * pt.pressure))
      : baseSize;
    const half = drawSize / 2;

    const flow = clamp(cfg.flow, 0.01, 1);
    const pAlpha = cfg.pressureOpacity ? pt.pressure : 1;
    const dabAlpha = clamp(flow * pAlpha, 0, 1);
    if (dabAlpha <= 0) return;

    this.expandDirtyRect(pt.x, pt.y, drawSize);

    if (this.usesStrokeBuffer && this.strokeCtx) {
      this.strokeCtx.save();
      this.strokeCtx.globalCompositeOperation = 'source-over';
      this.strokeCtx.globalAlpha = dabAlpha;
      this.strokeCtx.drawImage(
        this.stampCanvas,
        pt.x - half,
        pt.y - half,
        drawSize,
        drawSize
      );
      this.strokeCtx.restore();
      this.strokeDirty = true;
      return;
    }

    const gco: GlobalCompositeOperation =
      tool === 'eraser'
        ? 'destination-out'
        : cfg.alphaLock
          ? 'source-atop'
          : 'source-over';

    this.ctx.save();
    this.ctx.globalCompositeOperation = gco;
    this.ctx.globalAlpha = clamp(cfg.opacity * dabAlpha, 0, 1);
    this.ctx.drawImage(
      this.stampCanvas,
      pt.x - half,
      pt.y - half,
      drawSize,
      drawSize
    );
    this.ctx.restore();
    this.strokeDirty = true;
  }

  private flushStrokeBuffer(tool: PaintToolId, cfg: PaintBrushConfig): void {
    if (!this.baseCanvas || !this.strokeCanvas) return;
    const x = this.dirtyMinX;
    const y = this.dirtyMinY;
    const w = this.dirtyMaxX - x;
    const h = this.dirtyMaxY - y;
    if (w <= 0 || h <= 0) return;

    const gco: GlobalCompositeOperation =
      tool === 'eraser'
        ? 'destination-out'
        : cfg.alphaLock
          ? 'source-atop'
          : 'source-over';

    this.ctx.save();
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.globalAlpha = 1;
    this.ctx.clearRect(x, y, w, h);
    this.ctx.drawImage(this.baseCanvas, x, y, w, h, x, y, w, h);
    this.ctx.globalCompositeOperation = gco;
    this.ctx.globalAlpha = clamp(cfg.opacity, 0, 1);
    this.ctx.drawImage(this.strokeCanvas, x, y, w, h, x, y, w, h);
    this.ctx.restore();
  }

  private stampClone(
    pt: PaintPoint,
    cfg: PaintBrushConfig,
    sourceCanvas: HTMLCanvasElement
  ): void {
    if (!this.cloneOffset) return;
    const baseSize = Math.max(2, Math.ceil(cfg.size));
    const drawSize = cfg.pressureSize
      ? Math.max(2, Math.ceil(baseSize * (0.2 + 0.8 * pt.pressure)))
      : baseSize;
    const r = drawSize / 2;

    const srcX = pt.x + this.cloneOffset.x;
    const srcY = pt.y + this.cloneOffset.y;
    if (
      srcX + r <= 0 ||
      srcY + r <= 0 ||
      srcX - r >= sourceCanvas.width ||
      srcY - r >= sourceCanvas.height
    ) {
      return;
    }

    this.rebuildFeatherIfNeeded(drawSize, cfg.hardness);
    this.ensureBufferSize(this.cloneBufCanvas, drawSize, drawSize);

    const bCtx = this.cloneBufCtx;
    bCtx.save();
    bCtx.globalCompositeOperation = 'source-over';
    bCtx.globalAlpha = 1;
    bCtx.clearRect(0, 0, drawSize, drawSize);
    drawClampedSourceRegion(bCtx, sourceCanvas, srcX, srcY, drawSize);
    bCtx.globalCompositeOperation = 'destination-in';
    bCtx.drawImage(this.featherCanvas, 0, 0, drawSize, drawSize);
    bCtx.restore();

    const alpha = clamp(
      cfg.opacity * cfg.flow * (cfg.pressureOpacity ? pt.pressure : 1),
      0,
      1
    );
    if (alpha <= 0) return;

    this.ctx.save();
    this.ctx.globalCompositeOperation = cfg.alphaLock
      ? 'source-atop'
      : 'source-over';
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(
      this.cloneBufCanvas,
      pt.x - r,
      pt.y - r,
      drawSize,
      drawSize
    );
    this.ctx.restore();
    this.strokeDirty = true;
  }

  private pickupSmudge(
    cx: number,
    cy: number,
    size: number,
    hardness: number
  ): void {
    this.rebuildFeatherIfNeeded(size, hardness);
    const mCtx = this.smudgeBufCtx;
    mCtx.save();
    mCtx.globalCompositeOperation = 'source-over';
    mCtx.globalAlpha = 1;
    mCtx.clearRect(0, 0, size, size);
    drawClampedSourceRegion(mCtx, this.canvas, cx, cy, size);
    mCtx.globalCompositeOperation = 'destination-in';
    mCtx.drawImage(this.featherCanvas, 0, 0, size, size);
    mCtx.restore();
  }

  private stampSmudge(pt: PaintPoint, cfg: PaintBrushConfig): void {
    const size = this.smudgeSize;
    const r = size / 2;
    const blendAlpha = clamp(
      cfg.opacity * 0.65 * (cfg.pressureOpacity ? pt.pressure : 1),
      0,
      1
    );
    if (blendAlpha <= 0) return;

    this.ctx.save();
    this.ctx.globalCompositeOperation = cfg.alphaLock
      ? 'source-atop'
      : 'source-over';
    this.ctx.globalAlpha = blendAlpha;
    this.ctx.drawImage(this.smudgeBufCanvas, pt.x - r, pt.y - r, size, size);
    this.ctx.restore();
    this.strokeDirty = true;

    this.pickupSmudge(pt.x, pt.y, size, cfg.hardness);
  }
}
