import { readPsd, type Layer } from 'ag-psd';
import type { AvatarModel, RectNorm, RigPart } from '../types/rig';
import {
  classifyAndAssembleLayers,
  isBackgroundLayerName,
  type RawImportedLayer,
} from './layerClassifier';

export interface ImportedModelWithStats {
  model: AvatarModel;
  warnings: string[];
  variantGroups: string[];
  layerCount: number;
}

export interface FileSystemFileHandleLike {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
}

export interface FileSystemDirectoryHandleLike {
  readonly kind: 'directory';
  readonly name: string;
  values(): AsyncIterable<FileSystemFileHandleLike | FileSystemDirectoryHandleLike>;
}

const MAX_IMPORT_DIM = 2048;
const NATURAL_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const IGNORED_NAMES = new Set(['__MACOSX', 'node_modules', 'Thumbs.db']);

export function supportsLiveFilePicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker === 'function'
  );
}

export function supportsLiveDirectoryPicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

export async function pickPsdFileWithHandle(): Promise<{
  file: File;
  handle: FileSystemFileHandleLike;
} | null> {
  const picker = (
    window as unknown as {
      showOpenFilePicker?: (opts?: {
        multiple?: boolean;
        excludeAcceptAllOption?: boolean;
        types?: Array<{ description?: string; accept: Record<string, string[]> }>;
      }) => Promise<FileSystemFileHandleLike[]>;
    }
  ).showOpenFilePicker;

  if (typeof picker !== 'function') {
    throw new Error('Current browser does not support File System Access file picker (Chrome/Edge required).');
  }

  let handles: FileSystemFileHandleLike[];
  try {
    handles = await picker({
      multiple: false,
      excludeAcceptAllOption: false,
      types: [
        {
          description: 'Photoshop PSD',
          accept: { 'image/vnd.adobe.photoshop': ['.psd'] },
        },
      ],
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }

  const handle = handles[0];
  if (!handle) return null;
  const file = await handle.getFile();
  return { file, handle };
}

export async function pickPngDirectoryWithHandle(): Promise<FileSystemDirectoryHandleLike | null> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandleLike>;
    }
  ).showDirectoryPicker;

  if (typeof picker !== 'function') {
    throw new Error('Current browser does not support File System Access directory picker (Chrome/Edge required).');
  }

  try {
    return await picker({ mode: 'read' });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

export function measureCanvasAlphaBounds(canvas: HTMLCanvasElement): {
  bounds: RectNorm;
  pixelCoverage: number;
  hasPixels: boolean;
} {
  const w = canvas.width;
  const h = canvas.height;
  if (w <= 0 || h <= 0) {
    return {
      bounds: { x: 0, y: 0, w: 0, h: 0 },
      pixelCoverage: 0,
      hasPixels: false,
    };
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      bounds: { x: 0, y: 0, w: 0, h: 0 },
      pixelCoverage: 0,
      hasPixels: false,
    };
  }

  const data = ctx.getImageData(0, 0, w, h).data;
  const stride = Math.max(w, h) > 1600 ? 2 : 1;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let nonEmptySamples = 0;
  let totalSamples = 0;

  for (let y = 0; y < h; y += stride) {
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x += stride) {
      totalSamples++;
      const alpha = data[rowOffset + x * 4 + 3];
      if (alpha > 4) {
        nonEmptySamples++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY || nonEmptySamples === 0) {
    return {
      bounds: { x: 0, y: 0, w: 0, h: 0 },
      pixelCoverage: 0,
      hasPixels: false,
    };
  }

  const right = Math.min(w, maxX + stride);
  const bottom = Math.min(h, maxY + stride);

  return {
    bounds: {
      x: minX / w,
      y: minY / h,
      w: Math.max(1 / w, (right - minX) / w),
      h: Math.max(1 / h, (bottom - minY) / h),
    },
    pixelCoverage: totalSamples > 0 ? nonEmptySamples / totalSamples : 0,
    hasPixels: true,
  };
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 1;
  return Math.max(0, Math.min(1, v));
}

function cleanModelName(rawName: string, fallback: string): string {
  const withoutExt = rawName.replace(/\.(psd|png|webp)$/i, '').trim();
  return withoutExt || fallback;
}

function createRandomSuffix(): string {
  return Math.random().toString(36).slice(2, 8);
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode layer canvas to PNG Blob.'));
        }
      },
      'image/png'
    );
  });
}

function revokeBlobUrls(urls: Iterable<string>): void {
  for (const url of urls) {
    if (url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }
}

function makeUniqueLayerKey(baseKey: string, counts: Map<string, number>): string {
  const prev = counts.get(baseKey) ?? 0;
  const next = prev + 1;
  counts.set(baseKey, next);
  return next === 1 ? baseKey : `${baseKey}#${next}`;
}

interface FlattenedPsdLayer {
  layer: Layer;
  name: string;
  folderPath: string[];
  visible: boolean;
  opacity: number;
  sourceLayerKey: string;
}

function collectPsdLeafLayers(
  children: Layer[],
  folderPath: string[],
  parentVisible: boolean,
  parentOpacity: number,
  keyCounts: Map<string, number>,
  out: FlattenedPsdLayer[]
): void {
  // ag-psd stores children in bottom-to-top order (index 0 is bottommost).
  for (let i = 0; i < children.length; i++) {
    const layer = children[i];
    const effectiveVisible = parentVisible && !layer.hidden;
    const layerOpacity = typeof layer.opacity === 'number' ? clamp01(layer.opacity) : 1;
    const effectiveOpacity = clamp01(parentOpacity * layerOpacity);

    if (Array.isArray(layer.children)) {
      const groupName = (layer.name || '').trim() || `Group_${i + 1}`;
      collectPsdLeafLayers(
        layer.children,
        [...folderPath, groupName],
        effectiveVisible,
        effectiveOpacity,
        keyCounts,
        out
      );
      continue;
    }

    const rawName = (layer.name || '').trim() || `Layer_${out.length + 1}`;
    const baseKey = [...folderPath, rawName].join('/');
    const sourceLayerKey = makeUniqueLayerKey(baseKey, keyCounts);

    out.push({
      layer,
      name: rawName,
      folderPath,
      visible: effectiveVisible,
      opacity: effectiveOpacity,
      sourceLayerKey,
    });
  }
}

export async function importPsdFile(file: File): Promise<ImportedModelWithStats> {
  const buffer = await file.arrayBuffer();
  const psd = readPsd(buffer, {
    skipCompositeImageData: true,
    skipThumbnail: true,
  });

  if (!psd || !(psd.width > 0) || !(psd.height > 0)) {
    throw new Error('无效的 PSD 文件：画布尺寸不可用。');
  }
  if (!Array.isArray(psd.children) || psd.children.length === 0) {
    throw new Error('PSD 文件中不包含任何可解析的图层。');
  }

  const warnings: string[] = [];
  const maxDim = Math.max(psd.width, psd.height);
  const scale = maxDim > MAX_IMPORT_DIM ? MAX_IMPORT_DIM / maxDim : 1;
  const outW = Math.max(1, Math.round(psd.width * scale));
  const outH = Math.max(1, Math.round(psd.height * scale));

  if (scale < 1) {
    warnings.push(
      `PSD 原图尺寸为 ${psd.width}×${psd.height}，已安全等比缩放至 ${outW}×${outH} 以避免 WebGL 纹理超限。`
    );
  }

  const flattened: FlattenedPsdLayer[] = [];
  collectPsdLeafLayers(psd.children, [], true, 1, new Map<string, number>(), flattened);

  const scratchCanvas = createCanvas(outW, outH);
  const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  const compositeCanvas = createCanvas(outW, outH);
  const compositeCtx = compositeCanvas.getContext('2d', { willReadFrequently: true });
  const fallbackCompositeCanvas = createCanvas(outW, outH);
  const fallbackCompositeCtx = fallbackCompositeCanvas.getContext('2d');

  if (!scratchCtx || !compositeCtx || !fallbackCompositeCtx) {
    throw new Error('无法初始化 2D Canvas 上下文来解析 PSD 图层。');
  }

  const rawLayers: RawImportedLayer[] = [];
  const createdUrls: string[] = [];
  let hasVisibleComposite = false;

  try {
    for (const item of flattened) {
      const layerCanvas = item.layer.canvas;
      if (!layerCanvas || layerCanvas.width <= 0 || layerCanvas.height <= 0) {
        continue;
      }

      scratchCtx.clearRect(0, 0, outW, outH);
      const dx = (item.layer.left ?? 0) * scale;
      const dy = (item.layer.top ?? 0) * scale;
      const dw = layerCanvas.width * scale;
      const dh = layerCanvas.height * scale;
      scratchCtx.drawImage(layerCanvas, dx, dy, dw, dh);

      const { bounds, pixelCoverage, hasPixels } = measureCanvasAlphaBounds(scratchCanvas);
      if (!hasPixels) {
        continue;
      }

      const isBg = isBackgroundLayerName(item.name, item.folderPath);
      if (!isBg) {
        if (item.visible && item.opacity > 0) {
          compositeCtx.save();
          compositeCtx.globalAlpha = item.opacity;
          compositeCtx.drawImage(scratchCanvas, 0, 0);
          compositeCtx.restore();
          hasVisibleComposite = true;
        }
        fallbackCompositeCtx.drawImage(scratchCanvas, 0, 0);
      }

      const blob = await canvasToPngBlob(scratchCanvas);
      const imageUrl = URL.createObjectURL(blob);
      createdUrls.push(imageUrl);

      rawLayers.push({
        sourceLayerKey: item.sourceLayerKey,
        name: item.name,
        folderPath: item.folderPath,
        bounds,
        pixelCoverage,
        visible: item.visible,
        opacity: item.opacity,
        stackIndex: rawLayers.length,
        imageUrl,
      });
    }

    if (rawLayers.length === 0) {
      throw new Error('PSD 文件中没有包含有效非空像素的图层。');
    }

    const finalComposite = hasVisibleComposite ? compositeCanvas : fallbackCompositeCanvas;
    const compBlob = await canvasToPngBlob(finalComposite);
    const sourceImageUrl = URL.createObjectURL(compBlob);
    createdUrls.push(sourceImageUrl);

    const classified = classifyAndAssembleLayers(rawLayers, 'psd', outW, outH);
    const usedUrls = new Set(classified.parts.map((part: RigPart) => part.imageUrl));
    usedUrls.add(sourceImageUrl);
    for (const url of createdUrls) {
      if (!usedUrls.has(url)) {
        revokeBlobUrls([url]);
      }
    }

    const model: AvatarModel = {
      id: `psd-${Date.now()}-${createRandomSuffix()}`,
      name: cleanModelName(file.name, 'PSD Character'),
      sourceImageUrl,
      width: outW,
      height: outH,
      parts: classified.parts,
      landmarks: classified.landmarks,
      createdWith: 'psd',
      createdAt: Date.now(),
    };

    return {
      model,
      warnings,
      variantGroups: classified.variantGroups,
      layerCount: classified.parts.length,
    };
  } catch (err) {
    revokeBlobUrls(createdUrls);
    throw err;
  }
}

interface PngEntry {
  file: File;
  name: string;
  folderPath: string[];
  sourceLayerKey: string;
}

function isSupportedImageFileName(name: string): boolean {
  return /\.(png|webp)$/i.test(name);
}

function shouldIgnoreEntryName(name: string): boolean {
  return !name || name.startsWith('.') || IGNORED_NAMES.has(name);
}

async function collectPngEntriesFromDirectory(
  dirHandle: FileSystemDirectoryHandleLike,
  folderPath: string[],
  out: PngEntry[]
): Promise<void> {
  for await (const entry of dirHandle.values()) {
    if (shouldIgnoreEntryName(entry.name)) {
      continue;
    }
    if (entry.kind === 'directory') {
      await collectPngEntriesFromDirectory(entry, [...folderPath, entry.name], out);
    } else if (entry.kind === 'file' && isSupportedImageFileName(entry.name)) {
      const file = await entry.getFile();
      const sourceLayerKey = [...folderPath, entry.name].join('/');
      out.push({
        file,
        name: cleanModelName(entry.name, entry.name),
        folderPath,
        sourceLayerKey,
      });
    }
  }
}

interface DecodedImageAsset {
  width: number;
  height: number;
  drawTo: (ctx: CanvasRenderingContext2D, dx: number, dy: number, dw: number, dh: number) => void;
  release: () => void;
}

async function decodeImageFile(file: File): Promise<DecodedImageAsset> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      drawTo: (ctx, dx, dy, dw, dh) => ctx.drawImage(bitmap, dx, dy, dw, dh),
      release: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`无法加载图片图层：${file.name}`));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      drawTo: (ctx, dx, dy, dw, dh) => ctx.drawImage(img, dx, dy, dw, dh),
      release: () => {},
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function importPngEntries(
  entries: PngEntry[],
  modelName: string
): Promise<ImportedModelWithStats> {
  if (entries.length === 0) {
    throw new Error('目录中未找到任何 .png 或 .webp 图层文件。');
  }

  const sorted = [...entries].sort((a, b) =>
    NATURAL_COLLATOR.compare(a.sourceLayerKey, b.sourceLayerKey)
  );

  const decodedItems: Array<{ entry: PngEntry; asset: DecodedImageAsset }> = [];
  const warnings: string[] = [];
  const createdUrls: string[] = [];

  try {
    for (const entry of sorted) {
      const asset = await decodeImageFile(entry.file);
      if (asset.width > 0 && asset.height > 0) {
        decodedItems.push({ entry, asset });
      } else {
        asset.release();
      }
    }

    if (decodedItems.length === 0) {
      throw new Error('所选 PNG/WebP 文件均无法读取有效尺寸。');
    }

    let maxW = 0;
    let maxH = 0;
    for (const { asset } of decodedItems) {
      if (asset.width > maxW) maxW = asset.width;
      if (asset.height > maxH) maxH = asset.height;
    }

    const maxDim = Math.max(maxW, maxH);
    const scale = maxDim > MAX_IMPORT_DIM ? MAX_IMPORT_DIM / maxDim : 1;
    const outW = Math.max(1, Math.round(maxW * scale));
    const outH = Math.max(1, Math.round(maxH * scale));

    if (scale < 1) {
      warnings.push(
        `图层目录最大尺寸为 ${maxW}×${maxH}，已自动等比缩放至 ${outW}×${outH} 以确保 WebGL 渲染稳定。`
      );
    }

    const scratchCanvas = createCanvas(outW, outH);
    const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
    const compositeCanvas = createCanvas(outW, outH);
    const compositeCtx = compositeCanvas.getContext('2d');

    if (!scratchCtx || !compositeCtx) {
      throw new Error('无法初始化 2D Canvas 上下文来处理 PNG 图层。');
    }

    const rawLayers: RawImportedLayer[] = [];
    let hasComposite = false;

    for (const { entry, asset } of decodedItems) {
      scratchCtx.clearRect(0, 0, outW, outH);

      const isExactMatch = asset.width === maxW && asset.height === maxH;
      const dw = isExactMatch ? outW : Math.max(1, Math.round(asset.width * scale));
      const dh = isExactMatch ? outH : Math.max(1, Math.round(asset.height * scale));
      const dx = isExactMatch ? 0 : Math.round((outW - dw) * 0.5);
      const dy = isExactMatch ? 0 : Math.round((outH - dh) * 0.5);

      asset.drawTo(scratchCtx, dx, dy, dw, dh);

      const { bounds, pixelCoverage, hasPixels } = measureCanvasAlphaBounds(scratchCanvas);
      if (!hasPixels) {
        continue;
      }

      if (!isBackgroundLayerName(entry.name, entry.folderPath)) {
        compositeCtx.drawImage(scratchCanvas, 0, 0);
        hasComposite = true;
      }

      const blob = await canvasToPngBlob(scratchCanvas);
      const imageUrl = URL.createObjectURL(blob);
      createdUrls.push(imageUrl);

      rawLayers.push({
        sourceLayerKey: entry.sourceLayerKey,
        name: entry.name,
        folderPath: entry.folderPath,
        bounds,
        pixelCoverage,
        visible: true,
        opacity: 1,
        stackIndex: rawLayers.length,
        imageUrl,
      });
    }

    if (rawLayers.length === 0) {
      throw new Error('所选图片图层全部为全透明像素。');
    }

    if (!hasComposite) {
      // Fallback if every image looked like a background layer name
      for (const { asset } of decodedItems) {
        const isExactMatch = asset.width === maxW && asset.height === maxH;
        const dw = isExactMatch ? outW : Math.max(1, Math.round(asset.width * scale));
        const dh = isExactMatch ? outH : Math.max(1, Math.round(asset.height * scale));
        const dx = isExactMatch ? 0 : Math.round((outW - dw) * 0.5);
        const dy = isExactMatch ? 0 : Math.round((outH - dh) * 0.5);
        asset.drawTo(compositeCtx, dx, dy, dw, dh);
      }
    }

    const compBlob = await canvasToPngBlob(compositeCanvas);
    const sourceImageUrl = URL.createObjectURL(compBlob);
    createdUrls.push(sourceImageUrl);

    const classified = classifyAndAssembleLayers(rawLayers, 'png-folder', outW, outH);
    const usedUrls = new Set(classified.parts.map((part: RigPart) => part.imageUrl));
    usedUrls.add(sourceImageUrl);
    for (const url of createdUrls) {
      if (!usedUrls.has(url)) {
        revokeBlobUrls([url]);
      }
    }

    const model: AvatarModel = {
      id: `pngf-${Date.now()}-${createRandomSuffix()}`,
      name: modelName,
      sourceImageUrl,
      width: outW,
      height: outH,
      parts: classified.parts,
      landmarks: classified.landmarks,
      createdWith: 'png-folder',
      createdAt: Date.now(),
    };

    return {
      model,
      warnings,
      variantGroups: classified.variantGroups,
      layerCount: classified.parts.length,
    };
  } catch (err) {
    revokeBlobUrls(createdUrls);
    throw err;
  } finally {
    for (const { asset } of decodedItems) {
      asset.release();
    }
  }
}

export async function importPngFolderHandle(
  dirHandle: FileSystemDirectoryHandleLike
): Promise<ImportedModelWithStats> {
  const entries: PngEntry[] = [];
  await collectPngEntriesFromDirectory(dirHandle, [], entries);
  return importPngEntries(entries, dirHandle.name.trim() || 'PNG Folder Character');
}

export async function importPngFileList(
  files: FileList | File[],
  folderNameFallback?: string
): Promise<ImportedModelWithStats> {
  const list = Array.from(files);
  const parsed: Array<{ file: File; segments: string[] }> = [];

  for (const file of list) {
    if (!isSupportedImageFileName(file.name)) continue;
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const segments = rel
      ? rel.split('/').filter(Boolean)
      : [file.name];
    if (segments.some((seg) => shouldIgnoreEntryName(seg))) {
      continue;
    }
    parsed.push({ file, segments });
  }

  let sharedRoot: string | null = null;
  if (parsed.length > 0 && parsed.every((item) => item.segments.length > 1)) {
    const firstRoot = parsed[0].segments[0];
    if (parsed.every((item) => item.segments[0] === firstRoot)) {
      sharedRoot = firstRoot;
    }
  }

  const keyCounts = new Map<string, number>();
  const entries: PngEntry[] = parsed.map(({ file, segments }) => {
    const trimmedSegments = sharedRoot ? segments.slice(1) : segments;
    const folderPath = trimmedSegments.slice(0, -1);
    const fileName = trimmedSegments[trimmedSegments.length - 1] || file.name;
    const rawKey = [...folderPath, fileName].join('/');
    const sourceLayerKey = makeUniqueLayerKey(rawKey, keyCounts);

    return {
      file,
      name: cleanModelName(fileName, fileName),
      folderPath,
      sourceLayerKey,
    };
  });

  const modelName =
    folderNameFallback?.trim() || sharedRoot || 'PNG Folder Character';
  return importPngEntries(entries, modelName);
}
