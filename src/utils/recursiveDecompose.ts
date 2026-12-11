import type { AvatarLandmarks, PartRole, Point2D, RectNorm, RigPart } from '../types/rig';
import {
  recursiveDecomposeApi,
  recursiveEditApi,
  recursivePlanApi,
  regeneratePartApi,
} from '../services/api';
import { computeNearestAspectRatio } from './partRegistration';

export interface RecursiveNodeSpec {
  id: string;
  name: string;
  bone: string;
  physics: string;
  anchorSide?: 'top' | 'bottom' | 'inner' | 'center';
  pivot?: [number, number];
  layer_description: string;
}

export interface RecursiveDecomposeCheckpoint {
  sourceImageUrl: string;
  workingImage?: string;
  landmarks?: AvatarLandmarks;
  rootPlan?: {
    decomposition_prompt?: string;
    children: RecursiveNodeSpec[];
  };
  d1DataUrls?: string[];
  completedBranches: Record<number, RigPart[]>;
  completedExprParts: Record<string, RigPart>;
}

/**
 * Detect billing / quota / insufficient-balance errors so we pause cleanly,
 * preserve all completed checkpoint parts, and prompt the user to top up & resume.
 */
export function isQuotaOrBillingError(errOrMsg: unknown): boolean {
  const msg =
    typeof errOrMsg === 'string'
      ? errOrMsg
      : errOrMsg instanceof Error
      ? errOrMsg.message
      : String(errOrMsg || '');
  return /\b402\b|insufficient|quota|credit|balance|payment\s*required|billing|exceeded|out\s*of\s*funds|余额|额度|欠费|充值|积分不足|配额/i.test(
    msg
  );
}

interface AlphaStats {
  bbox: { x0: number; y0: number; x1: number; y1: number } | null;
  nonEmptyPixels: number;
  ratio: number;
  bounds: RectNorm;
}

interface RoiBox {
  rx0: number;
  ry0: number;
  side: number;
  fullW: number;
  fullH: number;
  cropDataUrl: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法加载中间图层图像'));
    img.src = src;
  });
}

async function imageUrlToCanvas(src: string, targetW?: number, targetH?: number): Promise<HTMLCanvasElement> {
  const img = await loadImage(src);
  const w = targetW || img.naturalWidth || 864;
  const h = targetH || img.naturalHeight || 1152;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

/**
 * Render RGBA image onto a neutral light-gray checkerboard JPEG so Gemini 4 can clearly see dark hair/outfits.
 */
async function renderOnCheckerJpeg(src: string, maxSide = 640): Promise<string> {
  const img = await loadImage(src);
  const w = img.naturalWidth || 864;
  const h = img.naturalHeight || 1152;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const nw = Math.max(1, Math.round(w * scale));
  const nh = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = nw;
  canvas.height = nh;
  const ctx = canvas.getContext('2d')!;
  const cell = 16;
  for (let y = 0; y < nh; y += cell) {
    for (let x = 0; x < nw; x += cell) {
      ctx.fillStyle = ((x / cell + y / cell) & 1) === 0 ? '#f2f2f2' : '#e1e1e1';
      ctx.fillRect(x, y, cell, cell);
    }
  }
  ctx.drawImage(img, 0, 0, nw, nh);
  return canvas.toDataURL('image/jpeg', 0.9);
}

function scanAlphaStats(canvas: HTMLCanvasElement, alphaThresh = 16): AlphaStats {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d')!;
  const data = ctx.getImageData(0, 0, w, h).data;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  let nonEmpty = 0;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[rowOff + x * 4 + 3] >= alphaThresh) {
        nonEmpty++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }

  if (nonEmpty === 0 || x1 < x0 || y1 < y0) {
    return {
      bbox: null,
      nonEmptyPixels: 0,
      ratio: 0,
      bounds: { x: 0, y: 0, w: 1, h: 1 },
    };
  }

  return {
    bbox: { x0, y0, x1: x1 + 1, y1: y1 + 1 },
    nonEmptyPixels: nonEmpty,
    ratio: nonEmpty / (w * h),
    bounds: {
      x: x0 / w,
      y: y0 / h,
      w: (x1 + 1 - x0) / w,
      h: (y1 + 1 - y0) / h,
    },
  };
}

/**
 * Measure exact normalized anchor point from real opaque edge pixels along `anchorSide`.
 * Pins hanging hair roots (top), upward animal ears/ahoge (bottom), or side wings/tails (inner) to the exact pixel!
 */
function computePixelAnchor(
  canvas: HTMLCanvasElement,
  anchorSide: 'top' | 'bottom' | 'inner' | 'center' | undefined,
  fallbackPivot: [number, number] | undefined
): Point2D {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d')!;
  const data = ctx.getImageData(0, 0, w, h).data;
  const stats = scanAlphaStats(canvas, 50);
  if (!stats.bbox) {
    return { x: fallbackPivot?.[0] ?? 0.5, y: fallbackPivot?.[1] ?? 0.5 };
  }
  const { x0, y0, x1, y1 } = stats.bbox;

  if (anchorSide === 'top') {
    const band = Math.max(8, Math.round((y1 - y0) * 0.045));
    let sumX = 0;
    let cnt = 0;
    for (let y = y0; y < Math.min(y1, y0 + band); y++) {
      const rowOff = y * w * 4;
      for (let x = x0; x < x1; x++) {
        if (data[rowOff + x * 4 + 3] >= 50) {
          sumX += x;
          cnt++;
        }
      }
    }
    if (cnt > 0) {
      return {
        x: Math.max(0.02, Math.min(0.98, sumX / cnt / w)),
        y: Math.max(0.02, Math.min(0.98, (y0 + Math.min(10, band * 0.45)) / h)),
      };
    }
  } else if (anchorSide === 'bottom') {
    const band = Math.max(8, Math.round((y1 - y0) * 0.05));
    let sumX = 0;
    let cnt = 0;
    for (let y = Math.max(y0, y1 - band); y < y1; y++) {
      const rowOff = y * w * 4;
      for (let x = x0; x < x1; x++) {
        if (data[rowOff + x * 4 + 3] >= 50) {
          sumX += x;
          cnt++;
        }
      }
    }
    if (cnt > 0) {
      return {
        x: Math.max(0.02, Math.min(0.98, sumX / cnt / w)),
        y: Math.max(0.02, Math.min(0.98, (y1 - Math.min(8, band * 0.4)) / h)),
      };
    }
  } else if (anchorSide === 'inner') {
    const cx = (x0 + x1) * 0.5;
    const isLeftHalf = cx < w * 0.5;
    const band = Math.max(8, Math.round((x1 - x0) * 0.08));
    let sumY = 0;
    let cnt = 0;
    const sx0 = isLeftHalf ? Math.max(x0, x1 - band) : x0;
    const sx1 = isLeftHalf ? x1 : Math.min(x1, x0 + band);
    for (let y = y0; y < y1; y++) {
      const rowOff = y * w * 4;
      for (let x = sx0; x < sx1; x++) {
        if (data[rowOff + x * 4 + 3] >= 50) {
          sumY += y;
          cnt++;
        }
      }
    }
    if (cnt > 0) {
      return {
        x: Math.max(0.02, Math.min(0.98, (isLeftHalf ? x1 - 4 : x0 + 4) / w)),
        y: Math.max(0.02, Math.min(0.98, sumY / cnt / h)),
      };
    }
  }

  if (fallbackPivot && Number.isFinite(fallbackPivot[0]) && Number.isFinite(fallbackPivot[1])) {
    return {
      x: Math.max(0.02, Math.min(0.98, fallbackPivot[0])),
      y: Math.max(0.02, Math.min(0.98, fallbackPivot[1])),
    };
  }
  return {
    x: ((x0 + x1) * 0.5) / w,
    y: ((y0 + y1) * 0.5) / h,
  };
}

function buildSquareRoi(canvas: HTMLCanvasElement, padRatio = 0.16, force = false): RoiBox | null {
  const fullW = canvas.width;
  const fullH = canvas.height;
  const stats = scanAlphaStats(canvas);
  if (!stats.bbox) return null;
  const { x0, y0, x1, y1 } = stats.bbox;
  const bw = x1 - x0;
  const bh = y1 - y0;
  const areaRatio = (bw * bh) / (fullW * fullH);
  if (!force && areaRatio >= 0.55) return null;

  let side = Math.round(Math.max(bw, bh) * (1 + padRatio * 2));
  side = Math.max(256, Math.min(Math.max(fullW, fullH), side));
  const cx = (x0 + x1) * 0.5;
  const cy = (y0 + y1) * 0.5;
  const rx0 = Math.round(cx - side * 0.5);
  const ry0 = Math.round(cy - side * 0.5);

  const crop = document.createElement('canvas');
  crop.width = side;
  crop.height = side;
  const ctx = crop.getContext('2d')!;
  const sx0 = Math.max(0, rx0);
  const sy0 = Math.max(0, ry0);
  const sx1 = Math.min(fullW, rx0 + side);
  const sy1 = Math.min(fullH, ry0 + side);
  ctx.drawImage(canvas, sx0, sy0, sx1 - sx0, sy1 - sy0, sx0 - rx0, sy0 - ry0, sx1 - sx0, sy1 - sy0);

  return {
    rx0,
    ry0,
    side,
    fullW,
    fullH,
    cropDataUrl: crop.toDataURL('image/png'),
  };
}

async function uncropRoiToFullCanvas(roiDataUrl: string, roi: RoiBox): Promise<HTMLCanvasElement> {
  const img = await loadImage(roiDataUrl);
  const full = document.createElement('canvas');
  full.width = roi.fullW;
  full.height = roi.fullH;
  const ctx = full.getContext('2d')!;
  ctx.clearRect(0, 0, roi.fullW, roi.fullH);
  ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, roi.rx0, roi.ry0, roi.side, roi.side);
  return full;
}

function preserveOriginalPixelsCanvas(
  origCanvas: HTMLCanvasElement,
  completedCanvas: HTMLCanvasElement
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = origCanvas.width;
  out.height = origCanvas.height;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(completedCanvas, 0, 0, out.width, out.height);
  ctx.drawImage(origCanvas, 0, 0, out.width, out.height);
  return out;
}

function inferRoleFromNode(spec: RecursiveNodeSpec, pivot: Point2D): PartRole {
  const id = (spec.id || '').toLowerCase();
  const bone = (spec.bone || '').toLowerCase();
  const phys = (spec.physics || '').toLowerCase();

  if (id.includes('eye_closed')) return 'eye_closed';
  if (id.includes('mouth_open')) return 'mouth_open';
  if (bone === 'mouth' || id.includes('mouth')) return 'mouth';
  if (bone === 'brow' || id.includes('eyebrow') || id.includes('brow')) return 'eyebrows';
  if (bone === 'eye_l' || id.includes('eye_l')) return 'eye_l';
  if (bone === 'eye_r' || id.includes('eye_r')) return 'eye_r';
  if (id.includes('head_base') || id.includes('face_skin') || (bone === 'head' && phys === 'none' && id.includes('head'))) {
    return 'head_base';
  }
  if (phys === 'arm_l' || id.includes('arm_left') || id.includes('arm_l')) return 'arm_l';
  if (phys === 'arm_r' || id.includes('arm_right') || id.includes('arm_r')) return 'arm_r';
  if (phys === 'accessory' || id.includes('ribbon') || id.includes('bow') || id.includes('tie')) return 'accessory';
  if (phys === 'hair_long' || id.includes('twintail') || id.includes('twin_tail')) {
    if (id.includes('left') || id.includes('_l') || pivot.x < 0.45) return 'twin_tail_l';
    if (id.includes('right') || id.includes('_r') || pivot.x > 0.55) return 'twin_tail_r';
    return 'back_hair';
  }
  if (phys === 'hair_front' || id.includes('sidelock') || id.includes('side_')) {
    if (id.includes('left') || id.includes('_l') || pivot.x < 0.45) return 'sidelock_l';
    if (id.includes('right') || id.includes('_r') || pivot.x > 0.55) return 'sidelock_r';
    return 'front_hair';
  }
  if (bone === 'body' || id.includes('torso') || id.includes('body')) return 'body';
  if (id.includes('back_hair')) return 'back_hair';
  if (id.includes('bangs') || id.includes('front_hair')) return 'front_hair';
  return 'custom';
}

function buildRigPartFromLeaf(
  spec: RecursiveNodeSpec,
  canvas: HTMLCanvasElement,
  zIndex: number,
  landmarks: AvatarLandmarks
): RigPart {
  const stats = scanAlphaStats(canvas);
  const anchorSide =
    spec.anchorSide ||
    (spec.physics === 'hair_long' || spec.physics === 'hair_front' || spec.physics === 'accessory'
      ? 'top'
      : 'center');
  const pivot = computePixelAnchor(canvas, anchorSide, spec.pivot);
  const role = inferRoleFromNode(spec, pivot);
  const isHeadBone =
    spec.bone === 'head' ||
    spec.bone === 'eye_l' ||
    spec.bone === 'eye_r' ||
    spec.bone === 'brow' ||
    spec.bone === 'mouth';

  let followHead = isHeadBone ? 1.0 : 0.0;
  if (role === 'body') followHead = 0.08;
  else if (role === 'arm_l' || role === 'arm_r') followHead = 0.0;
  else if (role === 'accessory' && spec.bone === 'body') followHead = 0.05;

  let physicsWeight = 0.0;
  if (role === 'twin_tail_l' || role === 'twin_tail_r') physicsWeight = 1.0;
  else if (role === 'sidelock_l' || role === 'sidelock_r') physicsWeight = 0.85;
  else if (role === 'back_hair') physicsWeight = 0.7;
  else if (role === 'front_hair') physicsWeight = 0.45;
  else if (role === 'accessory') physicsWeight = 0.65;
  else if (role === 'arm_l' || role === 'arm_r') physicsWeight = 0.55;
  else if (role === 'body') physicsWeight = 0.35;
  else if (spec.physics && spec.physics !== 'none') physicsWeight = 0.6;

  const depth =
    role === 'twin_tail_l' || role === 'twin_tail_r' || role === 'back_hair'
      ? -0.5
      : role === 'arm_l' || role === 'arm_r'
      ? -0.22
      : role === 'body'
      ? -0.15
      : role === 'head_base'
      ? 0.02
      : role === 'sidelock_l' || role === 'sidelock_r' || role === 'front_hair'
      ? 0.58
      : role === 'accessory'
      ? spec.bone === 'body'
        ? 0.1
        : 0.65
      : 0.36;

  // For head_base, anchor pivot at neck hub
  const finalPivot = role === 'head_base' ? landmarks.headPivot : pivot;

  return {
    id: `rec_${spec.id.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Math.round(zIndex)}`,
    name: spec.name || spec.id,
    role,
    imageUrl: canvas.toDataURL('image/png'),
    zIndex: Math.round(zIndex),
    visible: true,
    opacity: 1,
    depth,
    pivot: finalPivot,
    bounds: stats.bounds,
    meshCols: role === 'body' || role === 'head_base' ? 18 : 14,
    meshRows: role === 'body' || role === 'twin_tail_l' || role === 'twin_tail_r' ? 20 : 14,
    physicsWeight,
    followHead,
    physicsGroup: (spec.physics as RigPart['physicsGroup']) || 'none',
    anchorSide,
    source: 'nano-banana-3',
  };
}

export async function runRecursiveDecomposePipeline(options: {
  sourceImageUrl: string;
  landmarks: AvatarLandmarks;
  maxDepth?: number;
  imageSize?: '1K' | '2K';
  checkpoint?: RecursiveDecomposeCheckpoint;
  signal?: AbortSignal;
  onProgress: (info: { step: number; total: number; message: string; part?: RigPart }) => void;
}): Promise<{ parts: RigPart[] }> {
  const {
    sourceImageUrl,
    landmarks,
    maxDepth = 2,
    imageSize = '1K',
    checkpoint,
    signal,
    onProgress,
  } = options;
  const checkAbort = () => {
    if (signal?.aborted) {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    }
  };

  const rootCanvas = await imageUrlToCanvas(sourceImageUrl);
  const fullW = rootCanvas.width;
  const fullH = rootCanvas.height;
  const fullAr = computeNearestAspectRatio(fullW, fullH);
  const rootCheckerJpeg = await renderOnCheckerJpeg(sourceImageUrl, 768);
  const totalSteps = 10;

  // Step 1: Depth-0 Root Planning with Gemini 4 (resumable from checkpoint)
  checkAbort();
  let rootPlan = checkpoint?.rootPlan;
  if (!rootPlan) {
    onProgress({
      step: 1,
      total: totalSteps,
      message: 'Gemini 4 正在按物理可动第一性原理分析角色结构并规划顶层拆分...',
    });
    const rootPlanRes = await recursivePlanApi(
      { mode: 'root', images: [rootCheckerJpeg], depth: 0, maxDepth },
      signal
    );
    const rawPlan = rootPlanRes.plan || {};
    const children: RecursiveNodeSpec[] = Array.isArray(rawPlan.children) ? rawPlan.children : [];
    if (children.length < 2) {
      throw new Error('视觉模型未能生成有效的顶层拆解规划');
    }
    rootPlan = {
      decomposition_prompt: rawPlan.decomposition_prompt,
      children,
    };
    if (checkpoint) checkpoint.rootPlan = rootPlan;
  }
  const d1Specs = rootPlan.children;

  // Step 2: Depth-1 Native Layer Decomposition (resumable from checkpoint)
  checkAbort();
  let d1DataUrls = checkpoint?.d1DataUrls;
  if (!d1DataUrls || d1DataUrls.length === 0) {
    onProgress({
      step: 2,
      total: totalSteps,
      message: `正在调用原生多图层模型拆出 ${d1Specs.length} 个顶层物理区域（${d1Specs.map((s) => s.name).join('、')}）...`,
    });
    const d1Decomp = await recursiveDecomposeApi(
      {
        inputImage: sourceImageUrl,
        prompt:
          rootPlan.decomposition_prompt ||
          `Decompose character into ${d1Specs.length} mutually exclusive pixel-registered RGBA layers.`,
        layerDescriptions: d1Specs.map((s) => s.layer_description),
        aspectRatio: fullAr,
        imageSize,
      },
      signal
    );
    d1DataUrls = d1Decomp.images;
    if (checkpoint) checkpoint.d1DataUrls = d1DataUrls;
  }

  const d1Canvases = await Promise.all(
    d1DataUrls.map((url) => imageUrlToCanvas(url, fullW, fullH))
  );

  // Step 3: Parallel Depth-1 Inspection, Cleanup/Completion & Depth-2 Recursive Refinement
  checkAbort();
  const pendingBranches = d1Canvases.filter((_, idx) => !checkpoint?.completedBranches[idx]).length;
  onProgress({
    step: 4,
    total: totalSteps,
    message:
      pendingBranches < d1Canvases.length
        ? `已从断点恢复 ${d1Canvases.length - pendingBranches} 个已完成分支，正在继续细化剩余 ${pendingBranches} 个区域...`
        : `Gemini 4 正在并行审片 ${d1Canvases.length} 个顶层区域并递归细化五官、发束与三维手臂实体...`,
  });

  const collectedParts: RigPart[] = [];
  const zStep = 100 / Math.max(1, d1Canvases.length);

  const getBranchZBand = (spec: RecursiveNodeSpec, idx: number): [number, number] => {
    const id = (spec.id || '').toLowerCase();
    const bone = (spec.bone || '').toLowerCase();
    if (spec.physics === 'hair_long' || id.includes('back_hair') || id.includes('twintail')) {
      return [8, 19];
    }
    if (bone === 'body' || id.includes('body') || id.includes('outfit')) {
      return [20, 36];
    }
    if (id.includes('head') || id.includes('face')) {
      return [38, 66];
    }
    if (spec.physics === 'hair_front' || id.includes('sidelock') || id.includes('front')) {
      return [70, 88];
    }
    return [idx * zStep + 5, (idx + 1) * zStep + 5];
  };

  let finishedBranches = 0;

  await Promise.all(
    d1Canvases.map(async (nodeCanvas, branchIdx) => {
      checkAbort();

      // Resume: reuse already-completed branch directly without re-spending quota!
      const cachedBranchParts = checkpoint?.completedBranches[branchIdx];
      if (cachedBranchParts && cachedBranchParts.length > 0) {
        collectedParts.push(...cachedBranchParts);
        finishedBranches++;
        for (const p of cachedBranchParts) {
          onProgress({
            step: 4 + Math.min(4, finishedBranches),
            total: totalSteps,
            message: `已复用断点部件：${p.name}`,
            part: p,
          });
        }
        return;
      }

      const spec: RecursiveNodeSpec = d1Specs[branchIdx] || {
        id: `d1_${branchIdx}`,
        name: `区域 ${branchIdx + 1}`,
        bone: 'body',
        physics: 'none',
        layer_description: '',
      };
      const [zStart, zEnd] = getBranchZBand(spec, branchIdx);
      const stats = scanAlphaStats(nodeCanvas);
      if (stats.nonEmptyPixels < 30) {
        if (checkpoint) checkpoint.completedBranches[branchIdx] = [];
        return;
      }

      let workingCanvas = nodeCanvas;
      const nodeCheckerJpeg = await renderOnCheckerJpeg(nodeCanvas.toDataURL('image/png'), 640);

      // VLM Inspect & Plan Depth 2
      let decision: Record<string, any> = { should_split: false };
      try {
        const planRes = await recursivePlanApi(
          {
            mode: 'inspect',
            images: [rootCheckerJpeg, nodeCheckerJpeg],
            nodeMeta: { id: spec.id, name: spec.name, bone: spec.bone, physics: spec.physics },
            depth: 1,
            maxDepth,
          },
          signal
        );
        decision = planRes.plan || { should_split: false };
      } catch (err: any) {
        if (err?.name === 'AbortError' || isQuotaOrBillingError(err)) throw err;
        decision = { should_split: false };
      }
      checkAbort();

      // Optional Cleanup / Inpaint fix before splitting
      const fixMode = decision.fix_mode;
      if ((fixMode === 'cleanup' || fixMode === 'inpaint') && decision.fix_prompt) {
        try {
          const fixRoi = buildSquareRoi(workingCanvas, 0.18);
          const editRes = await recursiveEditApi(
            {
              inputImage: fixRoi ? fixRoi.cropDataUrl : workingCanvas.toDataURL('image/png'),
              prompt: decision.fix_prompt,
              aspectRatio: fixRoi ? '1:1' : fullAr,
              imageSize,
            },
            signal
          );
          const fixedFull = fixRoi
            ? await uncropRoiToFullCanvas(editRes.imageUrl, fixRoi)
            : await imageUrlToCanvas(editRes.imageUrl, fullW, fullH);
          workingCanvas =
            fixMode === 'inpaint'
              ? preserveOriginalPixelsCanvas(workingCanvas, fixedFull)
              : fixedFull;
        } catch (err: any) {
          if (err?.name === 'AbortError' || isQuotaOrBillingError(err)) throw err;
        }
      }
      checkAbort();

      const childSpecs: RecursiveNodeSpec[] = Array.isArray(decision.children)
        ? decision.children
        : [];
      const shouldSplit =
        Boolean(decision.should_split) &&
        maxDepth >= 2 &&
        childSpecs.length >= 2 &&
        childSpecs.length <= 5;

      if (!shouldSplit) {
        const part = buildRigPartFromLeaf(spec, workingCanvas, (zStart + zEnd) * 0.5, landmarks);
        collectedParts.push(part);
        if (checkpoint) checkpoint.completedBranches[branchIdx] = [part];
        finishedBranches++;
        onProgress({
          step: 4 + Math.min(4, finishedBranches),
          total: totalSteps,
          message: `部件就绪：${part.name}`,
          part,
        });
        return;
      }

      // Auto 1:1 ROI zoom for compact branches (head, sidelocks, torso)
      const roi = buildSquareRoi(workingCanvas, 0.16);
      let subCanvases: HTMLCanvasElement[] = [];
      try {
        const subRes = await recursiveDecomposeApi(
          {
            inputImage: roi ? roi.cropDataUrl : workingCanvas.toDataURL('image/png'),
            prompt:
              decision.decomposition_prompt ||
              `Decompose ${spec.name} into ${childSpecs.length} clean pixel-registered RGBA parts.`,
            layerDescriptions: childSpecs.map((c) => c.layer_description),
            aspectRatio: roi ? '1:1' : fullAr,
            imageSize,
          },
          signal
        );
        subCanvases = await Promise.all(
          subRes.images.map((u) =>
            roi ? uncropRoiToFullCanvas(u, roi) : imageUrlToCanvas(u, fullW, fullH)
          )
        );
      } catch (err: any) {
        if (err?.name === 'AbortError' || isQuotaOrBillingError(err)) throw err;
        const fallbackPart = buildRigPartFromLeaf(
          spec,
          workingCanvas,
          (zStart + zEnd) * 0.5,
          landmarks
        );
        collectedParts.push(fallbackPart);
        if (checkpoint) checkpoint.completedBranches[branchIdx] = [fallbackPart];
        finishedBranches++;
        onProgress({
          step: 4 + Math.min(4, finishedBranches),
          total: totalSteps,
          message: `已保留父层部件：${fallbackPart.name}`,
          part: fallbackPart,
        });
        return;
      }
      checkAbort();

      const validPairs: Array<{ cSpec: RecursiveNodeSpec; canvas: HTMLCanvasElement }> = [];
      for (let i = 0; i < subCanvases.length; i++) {
        const sStats = scanAlphaStats(subCanvases[i]);
        if (sStats.nonEmptyPixels >= 25) {
          const baseChild = childSpecs[i] || {
            id: `sub_${i}`,
            name: `${spec.name}_${i + 1}`,
            bone: spec.bone,
            physics: spec.physics,
            layer_description: '',
          };
          validPairs.push({
            cSpec: { ...baseChild, id: `${spec.id}__${baseChild.id}` },
            canvas: subCanvases[i],
          });
        }
      }

      if (validPairs.length < 2) {
        const fallbackPart = buildRigPartFromLeaf(
          spec,
          workingCanvas,
          (zStart + zEnd) * 0.5,
          landmarks
        );
        collectedParts.push(fallbackPart);
        if (checkpoint) checkpoint.completedBranches[branchIdx] = [fallbackPart];
        finishedBranches++;
        onProgress({
          step: 4 + Math.min(4, finishedBranches),
          total: totalSteps,
          message: `部件就绪：${fallbackPart.name}`,
          part: fallbackPart,
        });
        return;
      }

      const branchParts: RigPart[] = [];
      const subStep = (zEnd - zStart) / validPairs.length;
      await Promise.all(
        validPairs.map(async ({ cSpec, canvas: subCanvas }, subIdx) => {
          checkAbort();
          let finalCanvas = subCanvas;
          const lowerId = cSpec.id.toLowerCase();
          const isArmLeaf =
            cSpec.physics === 'arm_l' ||
            cSpec.physics === 'arm_r' ||
            lowerId.includes('arm') ||
            cSpec.name.includes('臂') ||
            cSpec.name.includes('袖');

          if (isArmLeaf) {
            try {
              const armChecker = await renderOnCheckerJpeg(subCanvas.toDataURL('image/png'), 512);
              const qaRes = await recursivePlanApi(
                {
                  mode: 'arm_qa',
                  images: [rootCheckerJpeg, armChecker],
                  nodeMeta: {
                    id: cSpec.id,
                    name: cSpec.name,
                    bone: cSpec.bone,
                    physics: cSpec.physics,
                  },
                },
                signal
              );
              const qa = qaRes.plan || {};
              if (qa.needs_completion && qa.completion_prompt) {
                onProgress({
                  step: 7,
                  total: totalSteps,
                  message: `Gemini 4 检测到「${cSpec.name}」肩部关节裁切，正在自动补全完整三维袖头...`,
                });
                const armRoi = buildSquareRoi(subCanvas, 0.3, true);
                const editRes = await recursiveEditApi(
                  {
                    inputImage: armRoi ? armRoi.cropDataUrl : subCanvas.toDataURL('image/png'),
                    prompt: `${qa.completion_prompt} Keep lower sleeve, colors, and exact canvas position unchanged on transparent PNG background.`,
                    aspectRatio: armRoi ? '1:1' : fullAr,
                    imageSize,
                  },
                  signal
                );
                finalCanvas = armRoi
                  ? await uncropRoiToFullCanvas(editRes.imageUrl, armRoi)
                  : await imageUrlToCanvas(editRes.imageUrl, fullW, fullH);
              }
            } catch (err: any) {
              if (err?.name === 'AbortError' || isQuotaOrBillingError(err)) throw err;
            }
          }

          let zVal = zStart + (subIdx + 0.5) * subStep;
          const previewRole = inferRoleFromNode(cSpec, { x: 0.5, y: 0.5 });
          if (previewRole === 'head_base') zVal = 40;
          else if (previewRole === 'eye_l') zVal = 50;
          else if (previewRole === 'eye_r') zVal = 51;
          else if (previewRole === 'mouth') zVal = 56;
          else if (previewRole === 'eyebrows') zVal = 58;

          const part = buildRigPartFromLeaf(cSpec, finalCanvas, zVal, landmarks);
          branchParts.push(part);
          collectedParts.push(part);
          onProgress({
            step: 4 + Math.min(4, finishedBranches),
            total: totalSteps,
            message: `精细部件已拆出：${part.name}`,
            part,
          });
        })
      );

      if (checkpoint) checkpoint.completedBranches[branchIdx] = branchParts;
      finishedBranches++;
    })
  );

  // Step 4: Parallel Differential Expression Layers (Closed Eyes + Open Mouth, resumable)
  checkAbort();
  onProgress({
    step: 9,
    total: totalSteps,
    message: '正在并行生成像素对齐的闭眼与张嘴差分图层...',
  });

  const exprRoles: Array<{ role: PartRole; z: number }> = [
    { role: 'eye_closed', z: 54 },
    { role: 'mouth_open', z: 57 },
  ];
  await Promise.all(
    exprRoles.map(async ({ role, z }) => {
      const cachedExpr = checkpoint?.completedExprParts[role];
      if (cachedExpr) {
        collectedParts.push(cachedExpr);
        onProgress({
          step: 9,
          total: totalSteps,
          message: `已复用断点差分：${cachedExpr.name}`,
          part: cachedExpr,
        });
        return;
      }
      try {
        const res = await regeneratePartApi(
          {
            sourceImageUrl,
            role,
            landmarks,
            imageSize,
            aspectRatio: fullAr,
          },
          signal
        );
        const exprPart: RigPart = { ...res.part, zIndex: z };
        collectedParts.push(exprPart);
        if (checkpoint) checkpoint.completedExprParts[role] = exprPart;
        onProgress({
          step: 9,
          total: totalSteps,
          message: `表情差分已就绪：${exprPart.name}`,
          part: exprPart,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError' || isQuotaOrBillingError(err)) throw err;
      }
    })
  );

  collectedParts.sort((a, b) => a.zIndex - b.zIndex);
  return { parts: collectedParts };
}
