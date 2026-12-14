import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Blend,
  Brush,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Droplet,
  Eraser,
  Expand,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Ghost,
  Grid3x3,
  GripVertical,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Minus,
  Moon,
  Move,
  PaintBucket,
  Pipette,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Scan,
  Sparkles,
  Stamp,
  Sun,
  Undo2,
  Unlock,
  Wand2,
} from 'lucide-react';
import type { AvatarModel, PartBlendMode, RigPart } from '../types/rig';
import { useI18n } from '../i18n/I18nContext';
import {
  PaintStrokeEngine,
  cleanStrayAlpha,
  defringeCanvas,
  samplePixelColor,
  type CloneAnchor,
  type PaintBrushConfig,
  type PaintSampleSource,
  type PaintToolId,
} from '../engine/paintCanvasEngine';

export interface PaintWorkspaceProps {
  model: AvatarModel;
  selectedPartId: string | null;
  onSelectPart: (partId: string) => void;
  onApplyPaintedCanvas: (
    partId: string,
    canvas: HTMLCanvasElement,
    silent?: boolean
  ) => Promise<void> | void;
  onSavePaintedPartToDisk: (partId: string, canvas: HTMLCanvasElement) => Promise<void> | void;
  canOverwriteDisk: boolean;
  diskTargetLabel?: string | null;
  pipStageNode?: React.ReactNode;
  onTogglePartVisible?: (partId: string) => void;
  onReorderPart?: (
    draggedPartId: string,
    targetPartId: string,
    position: 'before' | 'after'
  ) => void;
  onExpandModelCanvas?: (padPx?: number) => Promise<void> | void;
  onAddNewPartImage?: (file: File) => Promise<string | null> | void;
}

type WorkspaceTool = PaintToolId | 'move';

type ViewportBgMode = 'checker' | 'dark' | 'light';

interface ViewTransform {
  zoom: number;
  panX: number;
  panY: number;
  flippedH: boolean;
}

interface PartTransformState {
  dx: number;
  dy: number;
  scale: number;
  rotDeg: number;
  flipX: boolean;
  flipY: boolean;
}

const DEFAULT_PART_TRANSFORM: PartTransformState = {
  dx: 0,
  dy: 0,
  scale: 1,
  rotDeg: 0,
  flipX: false,
  flipY: false,
};

function isIdentityPartTransform(t: PartTransformState): boolean {
  return (
    t.dx === 0 &&
    t.dy === 0 &&
    Math.abs(t.scale - 1) < 1e-4 &&
    t.rotDeg === 0 &&
    !t.flipX &&
    !t.flipY
  );
}

function computeCanvasAlphaBounds(
  canvas: HTMLCanvasElement
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const { width: w, height: h } = canvas;
  const data = ctx.getImageData(0, 0, w, h).data;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[rowOff + x * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { minX, minY, maxX: maxX + 1, maxY: maxY + 1 };
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 16;

const DEFAULT_SWATCHES = [
  '#1A1917',
  '#FFFFFF',
  '#E11D48',
  '#254EDB',
  '#F59E0B',
  '#10B981',
  '#8B5CF6',
  '#FDE4CF',
];

const TOOL_ITEMS: Array<{
  id: WorkspaceTool;
  label: string;
  shortLabel?: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'move',
    label: 'Di chuyển / Phóng to / Xoay Part',
    shortLabel: 'Biến đổi Part',
    shortcut: 'V',
    icon: Move,
  },
  { id: 'brush', label: 'Cọ vẽ', shortcut: 'B', icon: Brush },
  { id: 'eraser', label: 'Tẩy', shortcut: 'E', icon: Eraser },
  { id: 'clone', label: 'Clone Stamp (Alt+Click lấy mẫu)', shortLabel: 'Clone Stamp', shortcut: 'S', icon: Stamp },
  { id: 'smudge', label: 'Làm mịn / Miết màu', shortLabel: 'Làm mịn', shortcut: 'U', icon: Droplet },
  { id: 'fill', label: 'Đổ màu vùng kín', shortLabel: 'Đổ màu', shortcut: 'G', icon: PaintBucket },
  { id: 'eyedropper', label: 'Chấm màu', shortcut: 'I', icon: Pipette },
];

function mapBlendMode(mode?: PartBlendMode): GlobalCompositeOperation {
  switch (mode) {
    case 'multiply':
      return 'multiply';
    case 'additive':
      return 'lighter';
    case 'screen':
      return 'screen';
    default:
      return 'source-over';
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function createSizedCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    return type !== 'range' && type !== 'checkbox' && type !== 'button' && type !== 'color';
  }
  return false;
}

export const PaintWorkspace: React.FC<PaintWorkspaceProps> = ({
  model,
  selectedPartId,
  onSelectPart,
  onApplyPaintedCanvas,
  onSavePaintedPartToDisk,
  canOverwriteDisk,
  diskTargetLabel,
  pipStageNode,
  onTogglePartVisible,
  onReorderPart,
  onExpandModelCanvas,
  onAddNewPartImage,
}) => {
  const { getPartDisplayName } = useI18n();

  const sortedParts = useMemo(
    () => [...model.parts].sort((a, b) => b.zIndex - a.zIndex),
    [model.parts]
  );

  const partsRefSignature = useMemo(
    () =>
      model.parts
        .map(
          (p) =>
            `${p.id}:${p.visible ? 1 : 0}:${p.zIndex}:${p.opacity}:${p.blendMode ?? ''}:${p.imageUrl ?? ''}`
        )
        .join('|'),
    [model.parts]
  );

  const activePart: RigPart | null = useMemo(() => {
    if (sortedParts.length === 0) return null;
    return sortedParts.find((p) => p.id === selectedPartId) ?? sortedParts[0];
  }, [sortedParts, selectedPartId]);

  const activePartIndex = useMemo(() => {
    if (!activePart) return -1;
    return sortedParts.findIndex((p) => p.id === activePart.id);
  }, [sortedParts, activePart]);

  // Tool & Brush configuration
  const [tool, setTool] = useState<WorkspaceTool>('brush');
  const [partsDockOpen, setPartsDockOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [isAddingPart, setIsAddingPart] = useState<boolean>(false);
  const [isExpandingCanvas, setIsExpandingCanvas] = useState<boolean>(false);
  const [draggedPartId, setDraggedPartId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    targetId: string;
    position: 'before' | 'after';
  } | null>(null);
  const [partTransform, setPartTransform] = useState<PartTransformState>(DEFAULT_PART_TRANSFORM);
  const [brushSize, setBrushSize] = useState<number>(22);
  const [opacity, setOpacity] = useState<number>(100);
  const [hardness, setHardness] = useState<number>(80);
  const [stabilizer, setStabilizer] = useState<number>(30);
  const [fillTolerance, setFillTolerance] = useState<number>(28);
  const [fillExpand, setFillExpand] = useState<number>(1);
  const [sampleSource, setSampleSource] = useState<PaintSampleSource>('part');
  const [alphaLock, setAlphaLock] = useState<boolean>(false);
  const [pressureEnabled, setPressureEnabled] = useState<boolean>(true);
  const [color, setColor] = useState<string>('#1A1917');
  const [recentColors, setRecentColors] = useState<string[]>(DEFAULT_SWATCHES);
  const [cloneAnchor, setCloneAnchor] = useState<CloneAnchor>(null);

  // Viewport & Overlay toggles
  const [bgMode, setBgMode] = useState<ViewportBgMode>('checker');
  const [showAlphaMask, setShowAlphaMask] = useState<boolean>(false);
  const [showGhostRef, setShowGhostRef] = useState<boolean>(true);
  const [refOpacity, setRefOpacity] = useState<number>(38);
  const [viewUi, setViewUi] = useState<ViewTransform>({
    zoom: 1,
    panX: 0,
    panY: 0,
    flippedH: false,
  });

  // Sync / Save / History UI states
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [autoSync, setAutoSync] = useState<boolean>(false);
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [isSavingDisk, setIsSavingDisk] = useState<boolean>(false);
  const [isLoadingPart, setIsLoadingPart] = useState<boolean>(false);
  const [historyState, setHistoryState] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const [pendingPartSwitchId, setPendingPartSwitchId] = useState<string | null>(null);
  const [pipExpanded, setPipExpanded] = useState<boolean>(true);
  const [spacePressed, setSpacePressed] = useState<boolean>(false);

  // Mutable refs for 60fps painting & rendering
  const viewportWrapRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokeEngineRef = useRef<PaintStrokeEngine | null>(null);
  const originalSnapshotRef = useRef<ImageData | null>(null);
  const belowRefCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const aboveRefCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cloneSnapshotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const alphaMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const checkerPatternRef = useRef<CanvasPattern | null>(null);

  const viewRef = useRef<ViewTransform>({ zoom: 1, panX: 0, panY: 0, flippedH: false });
  const spacePressedRef = useRef<boolean>(false);
  const isPanningRef = useRef<boolean>(false);
  const panStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number }>({
    clientX: 0,
    clientY: 0,
    panX: 0,
    panY: 0,
  });
  const isStrokingRef = useRef<boolean>(false);
  const activePointerIdRef = useRef<number | null>(null);
  const cursorScreenRef = useRef<{ x: number; y: number; inside: boolean }>({
    x: 0,
    y: 0,
    inside: false,
  });
  const cloneOriginRef = useRef<{ x: number; y: number } | null>(null);
  const cloneDragDeltaRef = useRef<{ dx: number; dy: number } | null>(null);

  const addPartInputRef = useRef<HTMLInputElement | null>(null);
  const partTransformRef = useRef<PartTransformState>(DEFAULT_PART_TRANSFORM);
  const transformSrcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const transformSrcBoundsRef = useRef<{
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  } | null>(null);
  const isDraggingMoveRef = useRef<boolean>(false);
  const moveDragStartRef = useRef<{
    startX: number;
    startY: number;
    origDx: number;
    origDy: number;
  } | null>(null);
  const lastStrokeEndRef = useRef<{ x: number; y: number } | null>(null);
  const currentStrokeLastPtRef = useRef<{ x: number; y: number } | null>(null);

  const loadedPartKeyRef = useRef<string>('');
  const skipNextUrlReloadRef = useRef<boolean>(false);
  const hintTimerRef = useRef<number | null>(null);
  const rafDrawRef = useRef<number | null>(null);

  // Latest state refs for event handlers / keyboard shortcuts
  const latestStateRef = useRef({
    tool,
    brushSize,
    opacity,
    hardness,
    stabilizer,
    fillTolerance,
    fillExpand,
    sampleSource,
    alphaLock,
    pressureEnabled,
    color,
    cloneAnchor,
    bgMode,
    showAlphaMask,
    showGhostRef,
    refOpacity,
    autoSync,
    isDirty,
    activePart,
  });
  latestStateRef.current = {
    tool,
    brushSize,
    opacity,
    hardness,
    stabilizer,
    fillTolerance,
    fillExpand,
    sampleSource,
    alphaLock,
    pressureEnabled,
    color,
    cloneAnchor,
    bgMode,
    showAlphaMask,
    showGhostRef,
    refOpacity,
    autoSync,
    isDirty,
    activePart,
  };

  const flashHint = useCallback((msg: string) => {
    setStatusHint(msg);
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
    }
    hintTimerRef.current = window.setTimeout(() => {
      setStatusHint(null);
      hintTimerRef.current = null;
    }, 2400);
  }, []);

  const pushRecentColor = useCallback((hex: string) => {
    const normalized = hex.toUpperCase();
    setColor(normalized);
    setRecentColors((prev) => {
      const next = [normalized, ...prev.filter((c) => c.toUpperCase() !== normalized)];
      return next.slice(0, 8);
    });
  }, []);

  const buildBrushConfig = useCallback((): PaintBrushConfig => {
    const s = latestStateRef.current;
    return {
      size: s.brushSize,
      opacity: s.opacity / 100,
      flow: 1,
      hardness: s.hardness / 100,
      stabilizer: s.stabilizer / 10,
      alphaLock: s.alphaLock,
      pressureSize: s.pressureEnabled,
      pressureOpacity: s.pressureEnabled,
      fillTolerance: s.fillTolerance,
      fillExpand: s.fillExpand,
      sampleSource: s.sampleSource,
      color: s.color,
    };
  }, []);

  const syncHistoryState = useCallback(() => {
    const engine = strokeEngineRef.current;
    setHistoryState({
      canUndo: engine ? engine.canUndo : false,
      canRedo: engine ? engine.canRedo : false,
    });
  }, []);

  const rebuildAlphaMaskCache = useCallback(() => {
    const src = strokeEngineRef.current?.canvas;
    if (!src) return;
    let mask = alphaMaskCanvasRef.current;
    if (!mask || mask.width !== src.width || mask.height !== src.height) {
      mask = createSizedCanvas(src.width, src.height);
      alphaMaskCanvasRef.current = mask;
    }
    const ctx = mask.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, mask.width, mask.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(0, 0, mask.width, mask.height);
    ctx.globalCompositeOperation = 'source-over';
  }, []);

  const rebuildCompositeCache = useCallback(() => {
    const partCanvas = strokeEngineRef.current?.canvas;
    if (!partCanvas) return;
    const w = partCanvas.width;
    const h = partCanvas.height;
    let comp = compositeCanvasRef.current;
    if (!comp || comp.width !== w || comp.height !== h) {
      comp = createSizedCanvas(w, h);
      compositeCanvasRef.current = comp;
    }
    const ctx = comp.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (belowRefCanvasRef.current) {
      ctx.drawImage(belowRefCanvasRef.current, 0, 0);
    }
    const part = latestStateRef.current.activePart;
    ctx.save();
    ctx.globalAlpha = part?.opacity ?? 1;
    ctx.globalCompositeOperation = mapBlendMode(part?.blendMode);
    ctx.drawImage(partCanvas, 0, 0);
    ctx.restore();
    if (aboveRefCanvasRef.current) {
      ctx.drawImage(aboveRefCanvasRef.current, 0, 0);
    }
  }, []);

  const drawViewportNow = useCallback(() => {
    const canvas = displayCanvasRef.current;
    const wrap = viewportWrapRef.current;
    if (!canvas || !wrap) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = wrap.getBoundingClientRect();
    const cssW = Math.max(1, Math.floor(rect.width));
    const cssH = Math.max(1, Math.floor(rect.height));
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { zoom, panX, panY, flippedH } = viewRef.current;
    const {
      bgMode: curBg,
      showAlphaMask: curAlphaMask,
      showGhostRef: curGhost,
      refOpacity: curRefOp,
      tool: curTool,
      brushSize: curBrushSize,
      cloneAnchor: curCloneAnchor,
    } = latestStateRef.current;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outer viewport backdrop
    ctx.fillStyle = curBg === 'light' ? '#E9E4DA' : curBg === 'dark' ? '#0F131A' : '#252932';
    ctx.fillRect(0, 0, cssW, cssH);

    const artW = model.width;
    const artH = model.height;

    ctx.save();
    ctx.translate(cssW / 2 + panX, cssH / 2 + panY);
    ctx.scale(flippedH ? -zoom : zoom, zoom);
    ctx.translate(-artW / 2, -artH / 2);

    // Artboard background
    if (curBg === 'checker') {
      if (!checkerPatternRef.current) {
        const tile = createSizedCanvas(32, 32);
        const tctx = tile.getContext('2d');
        if (tctx) {
          tctx.fillStyle = '#EAE6DD';
          tctx.fillRect(0, 0, 32, 32);
          tctx.fillStyle = '#D5CFC3';
          tctx.fillRect(0, 0, 16, 16);
          tctx.fillRect(16, 16, 16, 16);
          checkerPatternRef.current = ctx.createPattern(tile, 'repeat');
        }
      }
      ctx.fillStyle = checkerPatternRef.current ?? '#EAE6DD';
    } else if (curBg === 'dark') {
      ctx.fillStyle = '#171B24';
    } else {
      ctx.fillStyle = '#FFFFFF';
    }
    ctx.fillRect(0, 0, artW, artH);

    ctx.imageSmoothingEnabled = zoom < 3;

    // Below-parts Ghost Reference
    if (curGhost && curRefOp > 0 && belowRefCanvasRef.current) {
      ctx.save();
      ctx.globalAlpha = curRefOp / 100;
      ctx.drawImage(belowRefCanvasRef.current, 0, 0);
      ctx.restore();
    }

    // Active editable part canvas
    const partCanvas = strokeEngineRef.current?.canvas;
    if (partCanvas) {
      ctx.drawImage(partCanvas, 0, 0);
    }

    // Above-parts Ghost Reference
    if (curGhost && curRefOp > 0 && aboveRefCanvasRef.current) {
      ctx.save();
      ctx.globalAlpha = curRefOp / 100;
      ctx.drawImage(aboveRefCanvasRef.current, 0, 0);
      ctx.restore();
    }

    // Red Alpha Mask Overlay
    if (curAlphaMask && alphaMaskCanvasRef.current) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.drawImage(alphaMaskCanvasRef.current, 0, 0);
      ctx.restore();
    }

    // Pixel grid when zoomed >= 6x
    if (zoom >= 6) {
      const invZoom = 1 / zoom;
      const halfW = cssW / 2;
      const halfH = cssH / 2;
      const viewLeft = ((-halfW - panX) * (flippedH ? -1 : 1)) / zoom + artW / 2;
      const viewRight = ((halfW - panX) * (flippedH ? -1 : 1)) / zoom + artW / 2;
      const minX = Math.max(0, Math.floor(Math.min(viewLeft, viewRight)));
      const maxX = Math.min(artW, Math.ceil(Math.max(viewLeft, viewRight)));
      const minY = Math.max(0, Math.floor((-halfH - panY) / zoom + artH / 2));
      const maxY = Math.min(artH, Math.ceil((halfH - panY) / zoom + artH / 2));

      ctx.strokeStyle = curBg === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(26,25,23,0.16)';
      ctx.lineWidth = invZoom;
      ctx.beginPath();
      for (let x = minX; x <= maxX; x++) {
        ctx.moveTo(x, minY);
        ctx.lineTo(x, maxY);
      }
      for (let y = minY; y <= maxY; y++) {
        ctx.moveTo(minX, y);
        ctx.lineTo(maxX, y);
      }
      ctx.stroke();
    }

    // Crisp artboard frame border
    ctx.strokeStyle = curBg === 'light' ? 'rgba(26,25,23,0.22)' : 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 1 / zoom;
    ctx.strokeRect(0, 0, artW, artH);

    // Move / Transform dashed cyan frame
    if (curTool === 'move') {
      const t = partTransformRef.current;
      const bounds = transformSrcBoundsRef.current ?? {
        minX: 0,
        minY: 0,
        maxX: artW,
        maxY: artH,
      };
      const cxCenter = artW / 2 + t.dx;
      const cyCenter = artH / 2 + t.dy;
      const rad = (t.rotDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const sxSign = t.flipX ? -1 : 1;
      const sySign = t.flipY ? -1 : 1;
      const projectCorner = (px: number, py: number) => {
        const rx = (px - artW / 2) * t.scale * sxSign;
        const ry = (py - artH / 2) * t.scale * sySign;
        return {
          x: cxCenter + rx * cos - ry * sin,
          y: cyCenter + rx * sin + ry * cos,
        };
      };
      const corners = [
        projectCorner(bounds.minX, bounds.minY),
        projectCorner(bounds.maxX, bounds.minY),
        projectCorner(bounds.maxX, bounds.maxY),
        projectCorner(bounds.minX, bounds.maxY),
      ];

      ctx.save();
      ctx.strokeStyle = '#06B6D4';
      ctx.lineWidth = 1.5 / zoom;
      ctx.setLineDash([6 / zoom, 4 / zoom]);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      ctx.lineTo(corners[1].x, corners[1].y);
      ctx.lineTo(corners[2].x, corners[2].y);
      ctx.lineTo(corners[3].x, corners[3].y);
      ctx.closePath();
      ctx.stroke();

      ctx.setLineDash([]);
      const handleSize = 5 / zoom;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#06B6D4';
      ctx.lineWidth = 1.25 / zoom;
      for (const c of corners) {
        ctx.fillRect(c.x - handleSize / 2, c.y - handleSize / 2, handleSize, handleSize);
        ctx.strokeRect(c.x - handleSize / 2, c.y - handleSize / 2, handleSize, handleSize);
      }
      ctx.beginPath();
      ctx.arc(cxCenter, cyCenter, 3.5 / zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Screen-space Clone Stamp '+' source reticle
    if (curTool === 'clone' && curCloneAnchor) {
      const delta = cloneDragDeltaRef.current;
      const ax = curCloneAnchor.x + (delta ? delta.dx : 0);
      const ay = curCloneAnchor.y + (delta ? delta.dy : 0);
      const sx = cssW / 2 + panX + (flippedH ? -(ax - artW / 2) : ax - artW / 2) * zoom;
      const sy = cssH / 2 + panY + (ay - artH / 2) * zoom;

      ctx.save();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.moveTo(sx - 12, sy);
      ctx.lineTo(sx + 12, sy);
      ctx.moveTo(sx, sy - 12);
      ctx.lineTo(sx, sy + 12);
      ctx.stroke();

      ctx.strokeStyle = '#254EDB';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.moveTo(sx - 12, sy);
      ctx.lineTo(sx + 12, sy);
      ctx.moveTo(sx, sy - 12);
      ctx.lineTo(sx, sy + 12);
      ctx.stroke();

      ctx.font = '600 9px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#254EDB';
      ctx.fillRect(sx + 10, sy - 14, 24, 13);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('SRC', sx + 12, sy - 4);
      ctx.restore();
    }

    // Screen-space circular Brush cursor
    const cursor = cursorScreenRef.current;
    if (cursor.inside && !isPanningRef.current && !spacePressedRef.current && curTool !== 'move') {
      const isBrushLike =
        curTool === 'brush' ||
        curTool === 'eraser' ||
        curTool === 'clone' ||
        curTool === 'smudge';
      ctx.save();
      if (isBrushLike) {
        const radius = Math.max(2, (curBrushSize * zoom) / 2);
        ctx.strokeStyle = 'rgba(0,0,0,0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cursor.x, cursor.y, radius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cursor.x, cursor.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cursor.x - 7, cursor.y);
        ctx.lineTo(cursor.x + 7, cursor.y);
        ctx.moveTo(cursor.x, cursor.y - 7);
        ctx.lineTo(cursor.x, cursor.y + 7);
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cursor.x - 7, cursor.y);
        ctx.lineTo(cursor.x + 7, cursor.y);
        ctx.moveTo(cursor.x, cursor.y - 7);
        ctx.lineTo(cursor.x, cursor.y + 7);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }, [model.height, model.width]);

  const scheduleDraw = useCallback(() => {
    if (rafDrawRef.current !== null) return;
    rafDrawRef.current = window.requestAnimationFrame(() => {
      rafDrawRef.current = null;
      drawViewportNow();
    });
  }, [drawViewportNow]);

  const setViewTransform = useCallback(
    (updater: ViewTransform | ((prev: ViewTransform) => ViewTransform)) => {
      const next = typeof updater === 'function' ? updater(viewRef.current) : updater;
      viewRef.current = next;
      setViewUi(next);
      scheduleDraw();
    },
    [scheduleDraw]
  );

  const fitView = useCallback(() => {
    const wrap = viewportWrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const pad = 48;
    const fitZoom = Math.min(
      Math.max(rect.width - pad, 100) / Math.max(1, model.width),
      Math.max(rect.height - pad, 100) / Math.max(1, model.height),
      2
    );
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(fitZoom.toFixed(3))));
    setViewTransform((prev) => ({
      ...prev,
      zoom: clamped,
      panX: 0,
      panY: 0,
    }));
  }, [model.height, model.width, setViewTransform]);

  const zoomAroundCenter = useCallback(
    (factor: number) => {
      setViewTransform((prev) => {
        const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.zoom * factor));
        const ratio = nextZoom / prev.zoom;
        return {
          ...prev,
          zoom: nextZoom,
          panX: prev.panX * ratio,
          panY: prev.panY * ratio,
        };
      });
    },
    [setViewTransform]
  );

  // Build Ghost Reference offscreen caches whenever model parts or activePart changes
  useEffect(() => {
    let cancelled = false;
    const w = model.width;
    const h = model.height;

    const buildRefs = async () => {
      const belowCanvas = createSizedCanvas(w, h);
      const aboveCanvas = createSizedCanvas(w, h);
      const bCtx = belowCanvas.getContext('2d');
      const aCtx = aboveCanvas.getContext('2d');
      if (!bCtx || !aCtx) return;

      const ascParts = [...model.parts].sort((a, b) => a.zIndex - b.zIndex);
      const activeZ = activePart?.zIndex ?? 0;

      for (const p of ascParts) {
        if (!p.visible || p.id === activePart?.id || !p.imageUrl) continue;
        try {
          const img = await loadImageElement(p.imageUrl);
          if (cancelled) return;
          const targetCtx = p.zIndex <= activeZ ? bCtx : aCtx;
          targetCtx.save();
          targetCtx.globalAlpha = p.opacity;
          targetCtx.globalCompositeOperation = mapBlendMode(p.blendMode);
          targetCtx.drawImage(img, 0, 0, w, h);
          targetCtx.restore();
        } catch {
          // ignore unloadable reference part
        }
      }

      if (cancelled) return;
      belowRefCanvasRef.current = belowCanvas;
      aboveRefCanvasRef.current = aboveCanvas;
      rebuildCompositeCache();
      scheduleDraw();
    };

    void buildRefs();
    return () => {
      cancelled = true;
    };
  }, [
    model.id,
    model.parts,
    partsRefSignature,
    model.width,
    model.height,
    activePart?.id,
    activePart?.zIndex,
    rebuildCompositeCache,
    scheduleDraw,
  ]);

  // Load active part image into PaintStrokeEngine
  useEffect(() => {
    if (!activePart) return;
    const key = `${model.id}:${activePart.id}`;
    if (skipNextUrlReloadRef.current && loadedPartKeyRef.current === key) {
      skipNextUrlReloadRef.current = false;
      return;
    }

    let cancelled = false;
    loadedPartKeyRef.current = key;
    setIsLoadingPart(true);
    setPendingPartSwitchId(null);
    transformSrcCanvasRef.current = null;
    transformSrcBoundsRef.current = null;
    partTransformRef.current = { ...DEFAULT_PART_TRANSFORM };
    setPartTransform(DEFAULT_PART_TRANSFORM);
    lastStrokeEndRef.current = null;
    currentStrokeLastPtRef.current = null;

    const loadActive = async () => {
      let engine = strokeEngineRef.current;
      if (!engine || engine.width !== model.width || engine.height !== model.height) {
        engine = new PaintStrokeEngine(model.width, model.height);
        strokeEngineRef.current = engine;
      }

      if (activePart.imageUrl) {
        try {
          const img = await loadImageElement(activePart.imageUrl);
          if (cancelled) return;
          engine.resetToImage(img);
        } catch {
          if (cancelled) return;
          engine.resetToImage(createSizedCanvas(model.width, model.height));
        }
      } else {
        engine.resetToImage(createSizedCanvas(model.width, model.height));
      }
      if (cancelled) return;

      originalSnapshotRef.current = engine.ctx.getImageData(0, 0, engine.width, engine.height);
      syncHistoryState();
      setIsDirty(false);
      setIsLoadingPart(false);

      rebuildAlphaMaskCache();
      rebuildCompositeCache();
      scheduleDraw();
    };

    void loadActive();
    return () => {
      cancelled = true;
    };
  }, [
    model.id,
    model.width,
    model.height,
    activePart?.id,
    activePart?.imageUrl,
    rebuildAlphaMaskCache,
    rebuildCompositeCache,
    scheduleDraw,
    syncHistoryState,
  ]);

  // Fit view when model changes or viewport resizes
  useEffect(() => {
    fitView();
    const wrap = viewportWrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => {
      scheduleDraw();
    });
    ro.observe(wrap);
    return () => {
      ro.disconnect();
    };
  }, [model.id, fitView, scheduleDraw]);

  // Redraw when visual overlay states change
  useEffect(() => {
    scheduleDraw();
  }, [bgMode, showAlphaMask, showGhostRef, refOpacity, tool, brushSize, cloneAnchor, scheduleDraw]);

  // Cleanup on unmount (reset refs for React 18 StrictMode double-mount safety!)
  useEffect(() => {
    return () => {
      if (rafDrawRef.current !== null) {
        window.cancelAnimationFrame(rafDrawRef.current);
        rafDrawRef.current = null;
      }
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
        hintTimerRef.current = null;
      }
    };
  }, []);

  const refreshAfterMutation = useCallback(() => {
    syncHistoryState();
    setIsDirty(true);
    rebuildAlphaMaskCache();
    rebuildCompositeCache();
    scheduleDraw();
  }, [rebuildAlphaMaskCache, rebuildCompositeCache, scheduleDraw, syncHistoryState]);

  const ensureTransformSession = useCallback((): HTMLCanvasElement | null => {
    const engine = strokeEngineRef.current;
    if (!engine) return null;
    let src = transformSrcCanvasRef.current;
    if (!src || src.width !== engine.width || src.height !== engine.height) {
      src = createSizedCanvas(engine.width, engine.height);
      const sctx = src.getContext('2d');
      if (sctx) {
        sctx.clearRect(0, 0, src.width, src.height);
        sctx.drawImage(engine.canvas, 0, 0);
      }
      transformSrcCanvasRef.current = src;
      transformSrcBoundsRef.current = computeCanvasAlphaBounds(src);
      partTransformRef.current = { ...DEFAULT_PART_TRANSFORM };
      setPartTransform(DEFAULT_PART_TRANSFORM);
    }
    return src;
  }, []);

  const renderTransformToEngine = useCallback(
    (t: PartTransformState) => {
      const engine = strokeEngineRef.current;
      const src = ensureTransformSession();
      if (!engine || !src) return;
      const w = engine.width;
      const h = engine.height;
      const ctx = engine.ctx;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.translate(w / 2 + t.dx, h / 2 + t.dy);
      ctx.rotate((t.rotDeg * Math.PI) / 180);
      ctx.scale(t.scale * (t.flipX ? -1 : 1), t.scale * (t.flipY ? -1 : 1));
      ctx.drawImage(src, -w / 2, -h / 2);
      ctx.restore();
    },
    [ensureTransformSession]
  );

  const applyLivePartTransform = useCallback(
    (updater: PartTransformState | ((prev: PartTransformState) => PartTransformState)) => {
      ensureTransformSession();
      const next = typeof updater === 'function' ? updater(partTransformRef.current) : updater;
      partTransformRef.current = next;
      setPartTransform(next);
      renderTransformToEngine(next);
      rebuildAlphaMaskCache();
      rebuildCompositeCache();
      scheduleDraw();
    },
    [
      ensureTransformSession,
      rebuildAlphaMaskCache,
      rebuildCompositeCache,
      renderTransformToEngine,
      scheduleDraw,
    ]
  );

  useEffect(() => {
    if (tool === 'move' && !isLoadingPart && strokeEngineRef.current) {
      ensureTransformSession();
      scheduleDraw();
    }
  }, [tool, isLoadingPart, activePart?.id, ensureTransformSession, scheduleDraw]);

  const applyToRig = useCallback(
    async (silent = false) => {
      const part = latestStateRef.current.activePart;
      const engine = strokeEngineRef.current;
      if (!part || !engine) return;
      if (
        latestStateRef.current.tool === 'move' &&
        transformSrcCanvasRef.current &&
        !isIdentityPartTransform(partTransformRef.current)
      ) {
        const src = transformSrcCanvasRef.current;
        const cur = partTransformRef.current;
        engine.ctx.save();
        engine.ctx.globalCompositeOperation = 'source-over';
        engine.ctx.globalAlpha = 1;
        engine.ctx.clearRect(0, 0, engine.width, engine.height);
        engine.ctx.drawImage(src, 0, 0);
        engine.ctx.restore();
        engine.pushSnapshot();
        renderTransformToEngine(cur);
        transformSrcCanvasRef.current = null;
        transformSrcBoundsRef.current = null;
        partTransformRef.current = { ...DEFAULT_PART_TRANSFORM };
        setPartTransform(DEFAULT_PART_TRANSFORM);
        syncHistoryState();
        rebuildAlphaMaskCache();
        rebuildCompositeCache();
        scheduleDraw();
      }
      setIsApplying(true);
      skipNextUrlReloadRef.current = true;
      try {
        await onApplyPaintedCanvas(part.id, engine.canvas, silent);
        setIsDirty(false);
        if (!silent) {
          flashHint('Đã áp dụng lớp vẽ vào Rig');
        }
      } finally {
        setIsApplying(false);
      }
    },
    [
      flashHint,
      onApplyPaintedCanvas,
      rebuildAlphaMaskCache,
      rebuildCompositeCache,
      renderTransformToEngine,
      scheduleDraw,
      syncHistoryState,
    ]
  );

  const commitMoveTransform = useCallback(
    (silent = false) => {
      const engine = strokeEngineRef.current;
      const src = transformSrcCanvasRef.current;
      const cur = partTransformRef.current;
      if (!engine || !src || isIdentityPartTransform(cur)) {
        transformSrcCanvasRef.current = null;
        transformSrcBoundsRef.current = null;
        partTransformRef.current = { ...DEFAULT_PART_TRANSFORM };
        setPartTransform(DEFAULT_PART_TRANSFORM);
        scheduleDraw();
        return false;
      }

      engine.ctx.save();
      engine.ctx.globalCompositeOperation = 'source-over';
      engine.ctx.globalAlpha = 1;
      engine.ctx.clearRect(0, 0, engine.width, engine.height);
      engine.ctx.drawImage(src, 0, 0);
      engine.ctx.restore();

      engine.pushSnapshot();
      renderTransformToEngine(cur);

      transformSrcCanvasRef.current = null;
      transformSrcBoundsRef.current = null;
      partTransformRef.current = { ...DEFAULT_PART_TRANSFORM };
      setPartTransform(DEFAULT_PART_TRANSFORM);

      refreshAfterMutation();
      if (latestStateRef.current.autoSync) {
        void applyToRig(true);
      }
      if (!silent) {
        flashHint('Đã áp dụng biến đổi layer');
      }
      return true;
    },
    [applyToRig, flashHint, refreshAfterMutation, renderTransformToEngine, scheduleDraw]
  );

  const cancelMoveTransform = useCallback(
    (silent = false) => {
      const engine = strokeEngineRef.current;
      const src = transformSrcCanvasRef.current;
      if (engine && src) {
        engine.ctx.save();
        engine.ctx.globalCompositeOperation = 'source-over';
        engine.ctx.globalAlpha = 1;
        engine.ctx.clearRect(0, 0, engine.width, engine.height);
        engine.ctx.drawImage(src, 0, 0);
        engine.ctx.restore();
        rebuildAlphaMaskCache();
        rebuildCompositeCache();
      }
      transformSrcCanvasRef.current = null;
      transformSrcBoundsRef.current = null;
      partTransformRef.current = { ...DEFAULT_PART_TRANSFORM };
      setPartTransform(DEFAULT_PART_TRANSFORM);
      scheduleDraw();
      if (!silent) {
        flashHint('Đã hủy biến đổi layer');
      }
    },
    [flashHint, rebuildAlphaMaskCache, rebuildCompositeCache, scheduleDraw]
  );

  const selectTool = useCallback(
    (nextTool: WorkspaceTool) => {
      if (latestStateRef.current.tool === 'move' && nextTool !== 'move') {
        if (
          transformSrcCanvasRef.current &&
          !isIdentityPartTransform(partTransformRef.current)
        ) {
          commitMoveTransform(true);
        } else {
          transformSrcCanvasRef.current = null;
          transformSrcBoundsRef.current = null;
          partTransformRef.current = { ...DEFAULT_PART_TRANSFORM };
          setPartTransform(DEFAULT_PART_TRANSFORM);
        }
      }
      if (nextTool !== latestStateRef.current.tool) {
        lastStrokeEndRef.current = null;
        currentStrokeLastPtRef.current = null;
      }
      setTool(nextTool);
    },
    [commitMoveTransform]
  );

  const handleExpandCanvas = useCallback(async () => {
    if (!onExpandModelCanvas || isExpandingCanvas) return;
    if (
      latestStateRef.current.tool === 'move' &&
      transformSrcCanvasRef.current &&
      !isIdentityPartTransform(partTransformRef.current)
    ) {
      commitMoveTransform(true);
    }
    if (latestStateRef.current.isDirty && latestStateRef.current.activePart) {
      await applyToRig(true);
    }
    setIsExpandingCanvas(true);
    try {
      await onExpandModelCanvas(128);
      flashHint('Đã mở rộng khung vẽ thêm +128px mỗi cạnh');
    } finally {
      setIsExpandingCanvas(false);
    }
  }, [applyToRig, commitMoveTransform, flashHint, isExpandingCanvas, onExpandModelCanvas]);

  const handleAddPartFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !onAddNewPartImage) return;
      if (
        latestStateRef.current.tool === 'move' &&
        transformSrcCanvasRef.current &&
        !isIdentityPartTransform(partTransformRef.current)
      ) {
        commitMoveTransform(true);
      }
      if (latestStateRef.current.isDirty && latestStateRef.current.activePart) {
        await applyToRig(true);
      }
      setIsAddingPart(true);
      try {
        const newId = await onAddNewPartImage(file);
        if (typeof newId === 'string' && newId.length > 0) {
          onSelectPart(newId);
          setTool('move');
          flashHint('Đã nhập layer mới — kéo để căn chỉnh vị trí');
        }
      } finally {
        setIsAddingPart(false);
      }
    },
    [applyToRig, commitMoveTransform, flashHint, onAddNewPartImage, onSelectPart]
  );

  const handleSaveToDisk = useCallback(async () => {
    const part = latestStateRef.current.activePart;
    const engine = strokeEngineRef.current;
    if (!part || !engine) return;
    setIsSavingDisk(true);
    try {
      await onSavePaintedPartToDisk(part.id, engine.canvas);
      flashHint(canOverwriteDisk ? 'Đã ghi đè file PNG' : 'Đã lưu file PNG');
    } finally {
      setIsSavingDisk(false);
    }
  }, [canOverwriteDisk, flashHint, onSavePaintedPartToDisk]);

  const handleUndo = useCallback(() => {
    if (
      latestStateRef.current.tool === 'move' &&
      transformSrcCanvasRef.current &&
      !isIdentityPartTransform(partTransformRef.current)
    ) {
      cancelMoveTransform(true);
      return;
    }
    const engine = strokeEngineRef.current;
    if (!engine || !engine.undo()) return;
    transformSrcCanvasRef.current = null;
    transformSrcBoundsRef.current = null;
    refreshAfterMutation();
    if (latestStateRef.current.tool === 'move') {
      ensureTransformSession();
    }
    if (latestStateRef.current.autoSync) {
      void applyToRig(true);
    }
  }, [applyToRig, cancelMoveTransform, ensureTransformSession, refreshAfterMutation]);

  const handleRedo = useCallback(() => {
    const engine = strokeEngineRef.current;
    if (!engine || !engine.redo()) return;
    transformSrcCanvasRef.current = null;
    transformSrcBoundsRef.current = null;
    refreshAfterMutation();
    if (latestStateRef.current.tool === 'move') {
      ensureTransformSession();
    }
    if (latestStateRef.current.autoSync) {
      void applyToRig(true);
    }
  }, [applyToRig, ensureTransformSession, refreshAfterMutation]);

  const clearTransformAndResyncIfMove = useCallback(() => {
    transformSrcCanvasRef.current = null;
    transformSrcBoundsRef.current = null;
    partTransformRef.current = { ...DEFAULT_PART_TRANSFORM };
    setPartTransform(DEFAULT_PART_TRANSFORM);
    if (latestStateRef.current.tool === 'move') {
      ensureTransformSession();
    }
  }, [ensureTransformSession]);

  // 1-Click AI Cleanup actions
  const handleDefringe = useCallback(() => {
    const engine = strokeEngineRef.current;
    if (!engine) return;
    if (
      latestStateRef.current.tool === 'move' &&
      transformSrcCanvasRef.current &&
      !isIdentityPartTransform(partTransformRef.current)
    ) {
      commitMoveTransform(true);
    }
    engine.pushSnapshot();
    const changed = defringeCanvas(engine.ctx, 1);
    if (changed) {
      clearTransformAndResyncIfMove();
      refreshAfterMutation();
      flashHint('Đã xử lý Defringe 1px');
      if (latestStateRef.current.autoSync) {
        void applyToRig(true);
      }
    } else {
      engine.undo();
      syncHistoryState();
      flashHint('Không phát hiện viền mờ cần Defringe');
    }
  }, [
    applyToRig,
    clearTransformAndResyncIfMove,
    commitMoveTransform,
    flashHint,
    refreshAfterMutation,
    syncHistoryState,
  ]);

  const handleCleanStrayAlpha = useCallback(() => {
    const engine = strokeEngineRef.current;
    if (!engine) return;
    if (
      latestStateRef.current.tool === 'move' &&
      transformSrcCanvasRef.current &&
      !isIdentityPartTransform(partTransformRef.current)
    ) {
      commitMoveTransform(true);
    }
    engine.pushSnapshot();
    const changed = cleanStrayAlpha(engine.ctx, 20);
    if (changed) {
      clearTransformAndResyncIfMove();
      refreshAfterMutation();
      flashHint('Đã lọc bụi Alpha mờ');
      if (latestStateRef.current.autoSync) {
        void applyToRig(true);
      }
    } else {
      engine.undo();
      syncHistoryState();
      flashHint('Layer đã sạch bụi Alpha');
    }
  }, [
    applyToRig,
    clearTransformAndResyncIfMove,
    commitMoveTransform,
    flashHint,
    refreshAfterMutation,
    syncHistoryState,
  ]);

  const handleResetOriginal = useCallback(() => {
    const engine = strokeEngineRef.current;
    const orig = originalSnapshotRef.current;
    if (!engine || !orig) return;
    engine.pushSnapshot();
    engine.ctx.putImageData(orig, 0, 0);
    clearTransformAndResyncIfMove();
    refreshAfterMutation();
    flashHint('Đã khôi phục ảnh gốc của part');
    if (latestStateRef.current.autoSync) {
      void applyToRig(true);
    }
  }, [applyToRig, clearTransformAndResyncIfMove, flashHint, refreshAfterMutation]);

  // Part switching with unsaved protection
  const requestSwitchPart = useCallback(
    (nextPartId: string) => {
      if (!nextPartId || nextPartId === activePart?.id) return;
      let dirtyNow = latestStateRef.current.isDirty;
      if (
        latestStateRef.current.tool === 'move' &&
        transformSrcCanvasRef.current &&
        !isIdentityPartTransform(partTransformRef.current)
      ) {
        if (commitMoveTransform(true)) {
          dirtyNow = true;
        }
      }
      if (dirtyNow) {
        if (latestStateRef.current.autoSync) {
          void applyToRig(true).then(() => onSelectPart(nextPartId));
        } else {
          setPendingPartSwitchId(nextPartId);
        }
        return;
      }
      onSelectPart(nextPartId);
    },
    [activePart?.id, applyToRig, commitMoveTransform, onSelectPart]
  );

  const handleStepPart = useCallback(
    (dir: -1 | 1) => {
      if (sortedParts.length === 0 || activePartIndex < 0) return;
      const nextIdx = (activePartIndex + dir + sortedParts.length) % sortedParts.length;
      requestSwitchPart(sortedParts[nextIdx].id);
    },
    [activePartIndex, requestSwitchPart, sortedParts]
  );

  // Convert client coordinates -> canvas pixel coordinates
  const clientToCanvas = useCallback(
    (clientX: number, clientY: number): { x: number; y: number; sx: number; sy: number } => {
      const wrap = viewportWrapRef.current;
      if (!wrap) return { x: 0, y: 0, sx: 0, sy: 0 };
      const rect = wrap.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const { zoom, panX, panY, flippedH } = viewRef.current;
      const dx = sx - (rect.width / 2 + panX);
      const dy = sy - (rect.height / 2 + panY);
      const cx = (flippedH ? -dx : dx) / zoom + model.width / 2;
      const cy = dy / zoom + model.height / 2;
      return { x: cx, y: cy, sx, sy };
    },
    [model.height, model.width]
  );

  const pickColorAt = useCallback(
    (cx: number, cy: number) => {
      const s = latestStateRef.current;
      const sourceCanvas =
        s.sampleSource === 'composite' && compositeCanvasRef.current
          ? compositeCanvasRef.current
          : strokeEngineRef.current?.canvas;
      if (!sourceCanvas) return;
      const sampled = samplePixelColor(sourceCanvas, cx, cy);
      if (sampled) {
        pushRecentColor(sampled);
        flashHint(`Đã chấm màu ${sampled.toUpperCase()}`);
      }
    },
    [flashHint, pushRecentColor]
  );

  // Wheel cursor-anchored zoom (non-passive listener)
  useEffect(() => {
    const wrap = viewportWrapRef.current;
    if (!wrap) return;
    const onWheel = (e: WheelEvent) => {
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('[data-paint-pip="true"]')
      ) {
        return;
      }
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const rect = wrap.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      setViewTransform((prev) => {
        const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.zoom * factor));
        const dx = sx - (rect.width / 2 + prev.panX);
        const dy = sy - (rect.height / 2 + prev.panY);
        const cx = (prev.flippedH ? -dx : dx) / prev.zoom + model.width / 2;
        const cy = dy / prev.zoom + model.height / 2;
        const nextPanX =
          sx -
          rect.width / 2 -
          (prev.flippedH ? -(cx - model.width / 2) : cx - model.width / 2) * nextZoom;
        const nextPanY = sy - rect.height / 2 - (cy - model.height / 2) * nextZoom;
        return {
          ...prev,
          zoom: nextZoom,
          panX: nextPanX,
          panY: nextPanY,
        };
      });
    };
    wrap.addEventListener('wheel', onWheel, { passive: false });
    return () => wrap.removeEventListener('wheel', onWheel);
  }, [model.height, model.width, setViewTransform]);

  // Scoped keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;
      const lower = e.key.toLowerCase();

      if (mod && lower === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (mod && lower === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        void applyToRig(false);
        return;
      }

      if (mod || e.altKey) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (!spacePressedRef.current) {
          spacePressedRef.current = true;
          setSpacePressed(true);
          scheduleDraw();
        }
        return;
      }

      if (latestStateRef.current.tool === 'move') {
        const isRangeInput =
          e.target instanceof HTMLInputElement && e.target.type === 'range';
        const step = e.shiftKey ? 10 : 1;
        if (!isRangeInput && e.key === 'ArrowLeft') {
          e.preventDefault();
          applyLivePartTransform((prev) => ({ ...prev, dx: prev.dx - step }));
          return;
        }
        if (!isRangeInput && e.key === 'ArrowRight') {
          e.preventDefault();
          applyLivePartTransform((prev) => ({ ...prev, dx: prev.dx + step }));
          return;
        }
        if (!isRangeInput && e.key === 'ArrowUp') {
          e.preventDefault();
          applyLivePartTransform((prev) => ({ ...prev, dy: prev.dy - step }));
          return;
        }
        if (!isRangeInput && e.key === 'ArrowDown') {
          e.preventDefault();
          applyLivePartTransform((prev) => ({ ...prev, dy: prev.dy + step }));
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          commitMoveTransform(false);
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          cancelMoveTransform(false);
          return;
        }
      }

      switch (lower) {
        case 'v':
          selectTool('move');
          break;
        case 'b':
          selectTool('brush');
          break;
        case 'e':
          selectTool('eraser');
          break;
        case 's':
          selectTool('clone');
          break;
        case 'u':
          selectTool('smudge');
          break;
        case 'g':
          selectTool('fill');
          break;
        case 'i':
          selectTool('eyedropper');
          break;
        case 'a':
          setShowAlphaMask((v) => !v);
          break;
        case 'r':
          setShowGhostRef((v) => !v);
          break;
        case 'h':
          setViewTransform((prev) => ({ ...prev, flippedH: !prev.flippedH }));
          break;
        case '0':
          fitView();
          break;
        case '[':
          setBrushSize((s) => Math.max(1, s - (s > 30 ? 5 : 2)));
          break;
        case ']':
          setBrushSize((s) => Math.min(200, s + (s >= 30 ? 5 : 2)));
          break;
        default:
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePressedRef.current = false;
        setSpacePressed(false);
        scheduleDraw();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    applyLivePartTransform,
    applyToRig,
    cancelMoveTransform,
    commitMoveTransform,
    fitView,
    handleRedo,
    handleUndo,
    scheduleDraw,
    selectTool,
    setViewTransform,
  ]);

  const getCloneSourceCanvas = useCallback((): HTMLCanvasElement | null => {
    const s = latestStateRef.current;
    if (s.sampleSource === 'composite') {
      return compositeCanvasRef.current;
    }
    return cloneSnapshotCanvasRef.current ?? strokeEngineRef.current?.canvas ?? null;
  }, []);

  // Pointer handlers on canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current;
    const engine = strokeEngineRef.current;
    if (!canvas || !engine) return;

    const { x: cx, y: cy, sx, sy } = clientToCanvas(e.clientX, e.clientY);
    cursorScreenRef.current = { x: sx, y: sy, inside: true };

    // Middle mouse or Space+Drag -> Pan
    if (e.button === 1 || (e.button === 0 && spacePressedRef.current)) {
      e.preventDefault();
      isPanningRef.current = true;
      activePointerIdRef.current = e.pointerId;
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: viewRef.current.panX,
        panY: viewRef.current.panY,
      };
      canvas.setPointerCapture(e.pointerId);
      scheduleDraw();
      return;
    }

    if (e.button !== 0) return;

    const s = latestStateRef.current;

    // Move / Transform tool
    if (s.tool === 'move') {
      ensureTransformSession();
      isDraggingMoveRef.current = true;
      activePointerIdRef.current = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      moveDragStartRef.current = {
        startX: cx,
        startY: cy,
        origDx: partTransformRef.current.dx,
        origDy: partTransformRef.current.dy,
      };
      return;
    }

    // Alt + Click: set Clone Stamp anchor OR Eyedrop color
    if (e.altKey) {
      e.preventDefault();
      if (s.tool === 'clone') {
        const anchor = { x: Math.round(cx), y: Math.round(cy) };
        setCloneAnchor(anchor);
        cloneDragDeltaRef.current = null;
        flashHint(`Điểm lấy mẫu Clone: (${anchor.x}, ${anchor.y})`);
      } else {
        pickColorAt(cx, cy);
      }
      return;
    }

    // Eyedropper tool
    if (s.tool === 'eyedropper') {
      isStrokingRef.current = true;
      activePointerIdRef.current = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      pickColorAt(cx, cy);
      return;
    }

    // Clone Stamp guard
    if (s.tool === 'clone' && !s.cloneAnchor) {
      flashHint('Giữ Alt + Click trên canvas để chọn điểm lấy mẫu Clone');
      return;
    }

    // Snapshot part canvas cleanly before clone stroke so self-sampling doesn't smear new stamps
    if (s.tool === 'clone' && s.sampleSource === 'part') {
      let snap = cloneSnapshotCanvasRef.current;
      if (!snap || snap.width !== engine.width || snap.height !== engine.height) {
        snap = createSizedCanvas(engine.width, engine.height);
        cloneSnapshotCanvasRef.current = snap;
      }
      const sctx = snap.getContext('2d');
      if (sctx) {
        sctx.clearRect(0, 0, snap.width, snap.height);
        sctx.drawImage(engine.canvas, 0, 0);
      }
    }

    const pressure = s.pressureEnabled && e.pointerType === 'pen' ? e.pressure || 0.5 : 1;
    const cfg = buildBrushConfig();
    const cloneSource = getCloneSourceCanvas();

    if (s.tool === 'fill') {
      engine.beginStroke({ x: cx, y: cy, pressure }, 'fill', cfg);
      const changed = engine.endStroke();
      if (changed) {
        refreshAfterMutation();
        if (s.autoSync) {
          void applyToRig(true);
        }
      }
      return;
    }

    isStrokingRef.current = true;
    activePointerIdRef.current = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    currentStrokeLastPtRef.current = { x: cx, y: cy };

    const isBrushLike =
      s.tool === 'brush' || s.tool === 'eraser' || s.tool === 'clone' || s.tool === 'smudge';
    const straightFrom = isBrushLike && e.shiftKey ? lastStrokeEndRef.current : null;

    if (straightFrom) {
      if (s.tool === 'clone' && s.cloneAnchor) {
        cloneOriginRef.current = { x: straightFrom.x, y: straightFrom.y };
        cloneDragDeltaRef.current = {
          dx: cx - straightFrom.x,
          dy: cy - straightFrom.y,
        };
      }
      const straightCfg: PaintBrushConfig = { ...cfg, stabilizer: 0 };
      engine.beginStroke(
        { x: straightFrom.x, y: straightFrom.y, pressure },
        s.tool,
        straightCfg,
        cloneSource,
        s.cloneAnchor
      );
      engine.continueStroke(
        { x: cx, y: cy, pressure },
        s.tool,
        straightCfg,
        cloneSource
      );
    } else {
      if (s.tool === 'clone' && s.cloneAnchor) {
        cloneOriginRef.current = { x: cx, y: cy };
        cloneDragDeltaRef.current = { dx: 0, dy: 0 };
      }
      engine.beginStroke(
        { x: cx, y: cy, pressure },
        s.tool,
        cfg,
        cloneSource,
        s.cloneAnchor
      );
    }
    scheduleDraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;

    const { sx, sy, x: cx, y: cy } = clientToCanvas(e.clientX, e.clientY);
    cursorScreenRef.current = { x: sx, y: sy, inside: true };

    if (isPanningRef.current && activePointerIdRef.current === e.pointerId) {
      const dx = e.clientX - panStartRef.current.clientX;
      const dy = e.clientY - panStartRef.current.clientY;
      setViewTransform((prev) => ({
        ...prev,
        panX: panStartRef.current.panX + dx,
        panY: panStartRef.current.panY + dy,
      }));
      return;
    }

    if (
      isDraggingMoveRef.current &&
      activePointerIdRef.current === e.pointerId &&
      moveDragStartRef.current
    ) {
      const dx = Math.round(moveDragStartRef.current.origDx + (cx - moveDragStartRef.current.startX));
      const dy = Math.round(moveDragStartRef.current.origDy + (cy - moveDragStartRef.current.startY));
      applyLivePartTransform((prev) => ({ ...prev, dx, dy }));
      return;
    }

    if (!isStrokingRef.current || activePointerIdRef.current !== e.pointerId) {
      scheduleDraw();
      return;
    }

    const s = latestStateRef.current;
    if (s.tool === 'eyedropper') {
      pickColorAt(cx, cy);
      scheduleDraw();
      return;
    }
    if (s.tool === 'move') return;

    const engine = strokeEngineRef.current;
    if (!engine) return;

    const cfg = buildBrushConfig();
    const cloneSource = getCloneSourceCanvas();
    const coalesced = e.nativeEvent.getCoalescedEvents?.();
    const events = coalesced && coalesced.length > 0 ? coalesced : [e.nativeEvent];

    for (const ev of events) {
      const pt = clientToCanvas(ev.clientX, ev.clientY);
      const pressure = s.pressureEnabled && ev.pointerType === 'pen' ? ev.pressure || 0.5 : 1;
      engine.continueStroke(
        { x: pt.x, y: pt.y, pressure },
        s.tool,
        cfg,
        cloneSource
      );
      currentStrokeLastPtRef.current = { x: pt.x, y: pt.y };
    }

    if (s.tool === 'clone' && cloneOriginRef.current) {
      cloneDragDeltaRef.current = {
        dx: cx - cloneOriginRef.current.x,
        dy: cy - cloneOriginRef.current.y,
      };
    }

    scheduleDraw();
  };

  const finishPointerStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current;
    if (canvas && activePointerIdRef.current === e.pointerId) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    }

    if (isPanningRef.current && activePointerIdRef.current === e.pointerId) {
      isPanningRef.current = false;
      activePointerIdRef.current = null;
      scheduleDraw();
      return;
    }

    if (isDraggingMoveRef.current && activePointerIdRef.current === e.pointerId) {
      isDraggingMoveRef.current = false;
      moveDragStartRef.current = null;
      activePointerIdRef.current = null;
      scheduleDraw();
      return;
    }

    if (!isStrokingRef.current || activePointerIdRef.current !== e.pointerId) return;

    isStrokingRef.current = false;
    activePointerIdRef.current = null;
    cloneOriginRef.current = null;
    cloneDragDeltaRef.current = null;

    const s = latestStateRef.current;
    if (s.tool === 'eyedropper' || s.tool === 'move') {
      currentStrokeLastPtRef.current = null;
      return;
    }

    if (currentStrokeLastPtRef.current) {
      lastStrokeEndRef.current = currentStrokeLastPtRef.current;
      currentStrokeLastPtRef.current = null;
    }

    const changed = strokeEngineRef.current?.endStroke() ?? false;
    if (changed) {
      refreshAfterMutation();
      if (s.autoSync) {
        void applyToRig(true);
      }
    } else {
      scheduleDraw();
    }
  };

  const isBrushLikeTool =
    tool === 'brush' || tool === 'eraser' || tool === 'clone' || tool === 'smudge';

  const cursorClass = spacePressed
    ? 'cursor-grab'
    : tool === 'move'
      ? 'cursor-move'
      : tool === 'eyedropper'
        ? 'cursor-crosshair'
        : 'cursor-none';

  return (
    <div className="flex w-full h-full min-h-0 overflow-hidden bg-[#F5F2EB] text-[#1A1917] select-none">
      {/* 1. Left Icon Tool Rail (w-12) */}
      <aside className="w-12 shrink-0 flex flex-col items-center py-2 gap-1 bg-[#FAF8F4] border-r border-[#E4DFD5] z-10">
        <button
          type="button"
          onClick={() => setPartsDockOpen((v) => !v)}
          title={partsDockOpen ? 'Ẩn danh sách Bộ phận' : 'Hiện danh sách Bộ phận'}
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
            partsDockOpen
              ? 'bg-[#EEF2FD] text-[#254EDB] border border-[#254EDB]/30'
              : 'text-[#7A746C] hover:bg-white hover:text-[#1A1917]'
          }`}
        >
          <Layers className="w-4 h-4" />
        </button>

        <div className="w-6 h-px bg-[#E4DFD5] my-0.5" />

        {TOOL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTool(item.id)}
              title={`${item.label} (${item.shortcut})`}
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                active
                  ? 'bg-[#254EDB] text-white shadow-xs'
                  : 'text-[#7A746C] hover:bg-white hover:text-[#1A1917]'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}

        <div className="w-6 h-px bg-[#E4DFD5] my-1" />

        <button
          type="button"
          onClick={() => setAlphaLock((v) => !v)}
          title="Khóa kênh Alpha (chỉ vẽ lên vùng đã có nét)"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
            alphaLock
              ? 'bg-[#EEF2FD] text-[#254EDB] border border-[#254EDB]/30'
              : 'text-[#7A746C] hover:bg-white hover:text-[#1A1917]'
          }`}
        >
          {alphaLock ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => setShowAlphaMask((v) => !v)}
          title="Phủ mặt nạ Alpha đỏ (A)"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
            showAlphaMask
              ? 'bg-rose-50 text-rose-600 border border-rose-300'
              : 'text-[#7A746C] hover:bg-white hover:text-[#1A1917]'
          }`}
        >
          <Scan className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowGhostRef((v) => !v)}
          title="Hiện/Ẩn các lớp tham chiếu mờ (R)"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
            showGhostRef
              ? 'bg-[#EEF2FD] text-[#254EDB] border border-[#254EDB]/30'
              : 'text-[#7A746C] hover:bg-white hover:text-[#1A1917]'
          }`}
        >
          <Ghost className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setViewTransform((p) => ({ ...p, flippedH: !p.flippedH }))}
          title="Lật ngang góc nhìn Canvas (H)"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
            viewUi.flippedH
              ? 'bg-[#EEF2FD] text-[#254EDB] border border-[#254EDB]/30'
              : 'text-[#7A746C] hover:bg-white hover:text-[#1A1917]'
          }`}
        >
          <FlipHorizontal2 className="w-4 h-4" />
        </button>

        <div className="w-6 h-px bg-[#E4DFD5] my-1" />

        <button
          type="button"
          onClick={handleUndo}
          disabled={!historyState.canUndo}
          title="Hoàn tác (Ctrl+Z)"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[#7A746C] hover:bg-white hover:text-[#1A1917] disabled:opacity-35 disabled:pointer-events-none transition-colors"
        >
          <Undo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          disabled={!historyState.canRedo}
          title="Làm lại (Ctrl+Y)"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[#7A746C] hover:bg-white hover:text-[#1A1917] disabled:opacity-35 disabled:pointer-events-none transition-colors"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={fitView}
          title="Vừa khung nhìn (0)"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[#7A746C] hover:bg-white hover:text-[#1A1917] transition-colors"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </aside>

      {/* 1b. Collapsible Left Parts Dock (w-[224px]) */}
      {partsDockOpen && (
        <aside className="w-[224px] shrink-0 bg-[#FAF8F4] border-r border-[#E4DFD5] flex flex-col min-h-0">
          <div className="h-10 px-2.5 border-b border-[#E4DFD5] flex items-center justify-between gap-1.5 shrink-0">
            <span className="text-[11px] font-semibold text-[#1A1917] truncate">
              Bộ phận ({sortedParts.length})
            </span>
            <input
              ref={addPartInputRef}
              type="file"
              accept="image/png,image/webp,image/jpeg"
              className="hidden"
              onChange={(e) => void handleAddPartFileChange(e)}
            />
            <button
              type="button"
              disabled={!onAddNewPartImage || isAddingPart}
              onClick={() => addPartInputRef.current?.click()}
              title="Nhập thêm ảnh PNG/WebP/JPEG làm layer mới"
              className="px-2 py-1 rounded-md bg-white border border-[#E4DFD5] hover:border-[#254EDB]/50 hover:text-[#254EDB] text-[10px] font-semibold text-[#1A1917] flex items-center gap-1 shrink-0 disabled:opacity-45 disabled:pointer-events-none transition-colors"
            >
              {isAddingPart && <Loader2 className="w-3 h-3 animate-spin text-[#254EDB]" />}
              <span>+ Nhập PNG</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto atelier-scroll p-1.5 space-y-1">
            {sortedParts.map((part) => {
              const isActive = part.id === activePart?.id;
              const partDirty = isActive && isDirty;
              const showBefore =
                dropIndicator?.targetId === part.id && dropIndicator.position === 'before';
              const showAfter =
                dropIndicator?.targetId === part.id && dropIndicator.position === 'after';

              return (
                <div
                  key={part.id}
                  draggable={Boolean(onReorderPart)}
                  onDragStart={(e) => {
                    if (!onReorderPart) return;
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', part.id);
                    setDraggedPartId(part.id);
                  }}
                  onDragOver={(e) => {
                    if (!onReorderPart) return;
                    if (!draggedPartId || draggedPartId === part.id) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    const rect = e.currentTarget.getBoundingClientRect();
                    const position: 'before' | 'after' =
                      e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                    setDropIndicator((prev) =>
                      prev?.targetId === part.id && prev.position === position
                        ? prev
                        : { targetId: part.id, position }
                    );
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDropIndicator((prev) => (prev?.targetId === part.id ? null : prev));
                    }
                  }}
                  onDrop={(e) => {
                    if (!onReorderPart) return;
                    e.preventDefault();
                    const dragId = draggedPartId || e.dataTransfer.getData('text/plain');
                    const rect = e.currentTarget.getBoundingClientRect();
                    const position: 'before' | 'after' =
                      e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                    setDraggedPartId(null);
                    setDropIndicator(null);
                    if (dragId && dragId !== part.id) {
                      onReorderPart(dragId, part.id, position);
                    }
                  }}
                  onDragEnd={() => {
                    setDraggedPartId(null);
                    setDropIndicator(null);
                  }}
                  onClick={() => requestSwitchPart(part.id)}
                  className={`relative group flex items-center gap-1.5 px-1.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[#EEF2FD] border-[#254EDB]/45 text-[#1A1917]'
                      : 'bg-white border-[#E4DFD5]/80 hover:border-[#254EDB]/30 text-[#1A1917]'
                  } ${!part.visible ? 'opacity-55' : ''} ${
                    draggedPartId === part.id ? 'opacity-40' : ''
                  }`}
                >
                  {showBefore && (
                    <div className="absolute -top-0.5 left-1 right-1 h-0.5 bg-[#254EDB] rounded-full pointer-events-none z-10" />
                  )}
                  {showAfter && (
                    <div className="absolute -bottom-0.5 left-1 right-1 h-0.5 bg-[#254EDB] rounded-full pointer-events-none z-10" />
                  )}

                  {onReorderPart && (
                    <GripVertical className="w-3 h-3 text-[#7A746C]/60 shrink-0 cursor-grab" />
                  )}

                  <div
                    className="w-8 h-9 rounded-md border border-[#E4DFD5] shrink-0 overflow-hidden flex items-center justify-center"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg, #E5E0D6 25%, transparent 25%), linear-gradient(-45deg, #E5E0D6 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #E5E0D6 75%), linear-gradient(-45deg, transparent 75%, #E5E0D6 75%)',
                      backgroundSize: '8px 8px',
                      backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
                      backgroundColor: '#FAF8F4',
                    }}
                  >
                    {part.imageUrl ? (
                      <img
                        src={part.imageUrl}
                        alt={getPartDisplayName(part)}
                        draggable={false}
                        className="w-full h-full object-contain pointer-events-none"
                      />
                    ) : null}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      {partDirty && (
                        <span
                          className="text-amber-500 text-[10px] leading-none shrink-0"
                          title="Chưa áp dụng vào Rig"
                        >
                          ●
                        </span>
                      )}
                      <span className="text-[11px] font-medium truncate">
                        {getPartDisplayName(part)}
                      </span>
                    </div>
                    <div className="text-[9px] text-[#7A746C] tabular-nums">Z{part.zIndex}</div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePartVisible?.(part.id);
                    }}
                    title={part.visible ? 'Ẩn bộ phận' : 'Hiện bộ phận'}
                    className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                      part.visible
                        ? 'text-[#7A746C] hover:bg-[#F5F2EB] hover:text-[#1A1917]'
                        : 'text-rose-500 bg-rose-50 hover:bg-rose-100'
                    }`}
                  >
                    {part.visible ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </aside>
      )}

      {/* 2. Center 60fps Interactive Canvas Viewport */}
      <main className="flex-1 min-w-0 flex flex-col relative overflow-hidden">
        {/* Top Slim Bar (smartly grouped — zero overlap on narrow viewports) */}
        <header className="h-10 shrink-0 px-2 bg-[#FAF8F4] border-b border-[#E4DFD5] flex items-center justify-between gap-2 text-[11px] overflow-x-auto no-scrollbar">
          {/* Compact Cycling Background Switcher */}
          <div className="flex items-center gap-1.5 shrink-0">
            {(() => {
              const nextBg: ViewportBgMode =
                bgMode === 'checker' ? 'dark' : bgMode === 'dark' ? 'light' : 'checker';
              const CurIcon = bgMode === 'checker' ? Grid3x3 : bgMode === 'dark' ? Moon : Sun;
              const curLabel = bgMode === 'checker' ? 'Caro' : bgMode === 'dark' ? 'Tối' : 'Sáng';
              return (
                <button
                  type="button"
                  onClick={() => setBgMode(nextBg)}
                  title="Bấm để đổi nền khung vẽ (Caro → Tối → Sáng)"
                  className="h-7 px-2 rounded-md bg-white border border-[#E4DFD5] hover:border-[#254EDB]/50 text-[#1A1917] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <CurIcon className="w-3.5 h-3.5 text-[#254EDB] shrink-0" />
                  <span>{curLabel}</span>
                </button>
              );
            })()}

            <div className="flex items-center gap-1.5 pl-1" title="Độ mờ lớp nhân vật tham chiếu (R để bật/tắt)">
              <span className="text-[#7A746C] font-medium whitespace-nowrap">Ref</span>
              <input
                type="range"
                min={0}
                max={100}
                value={refOpacity}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setRefOpacity(val);
                  if (val > 0 && !showGhostRef) setShowGhostRef(true);
                }}
                className="atelier-slider w-14"
              />
              <span className="w-8 text-right tabular-nums text-[#7A746C]">{refOpacity}%</span>
            </div>
          </div>

          {/* Bleed Expansion & Zoom Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleExpandCanvas()}
              disabled={!onExpandModelCanvas || isExpandingCanvas || isApplying || isLoadingPart}
              title="Mở rộng khung vẽ thêm +128px mỗi cạnh để vẽ tràn rìa tóc/áo — giữ nguyên khớp Rig"
              className="h-7 px-2 rounded-md bg-white border border-[#E4DFD5] hover:border-[#254EDB]/50 hover:text-[#254EDB] text-[#1A1917] font-medium inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              {isExpandingCanvas ? (
                <Loader2 className="w-3 h-3 animate-spin text-[#254EDB]" />
              ) : (
                <Expand className="w-3 h-3 text-[#254EDB]" />
              )}
              <span>+ Biên</span>
            </button>

            {viewUi.flippedH && (
              <button
                type="button"
                onClick={() => setViewTransform((p) => ({ ...p, flippedH: false }))}
                title="Đang lật ngang góc nhìn (H để tắt)"
                className="h-7 px-1.5 rounded-md bg-[#EEF2FD] text-[#254EDB] font-semibold inline-flex items-center gap-1 border border-[#254EDB]/25 cursor-pointer"
              >
                <FlipHorizontal2 className="w-3 h-3" />
                <span className="hidden xl:inline">Lật H</span>
              </button>
            )}

            <div className="h-7 inline-flex items-center rounded-md bg-white border border-[#E4DFD5] overflow-hidden">
              <button
                type="button"
                onClick={() => zoomAroundCenter(1 / 1.25)}
                title="Thu nhỏ"
                className="h-full px-1.5 text-[#7A746C] hover:bg-[#F5F2EB] hover:text-[#1A1917] cursor-pointer"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={fitView}
                title="Bấm để Fit vừa khung nhìn (0)"
                className="h-full px-2 tabular-nums font-semibold text-[#1A1917] hover:bg-[#F5F2EB] border-x border-[#E4DFD5] min-w-[48px] text-center cursor-pointer"
              >
                {Math.round(viewUi.zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => zoomAroundCenter(1.25)}
                title="Phóng to"
                className="h-full px-1.5 text-[#7A746C] hover:bg-[#F5F2EB] hover:text-[#1A1917] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
        </header>

        {/* Interactive Canvas Surface */}
        <div
          ref={viewportWrapRef}
          className="flex-1 min-h-0 relative overflow-hidden"
        >
          <canvas
            ref={displayCanvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointerStroke}
            onPointerCancel={finishPointerStroke}
            onPointerLeave={() => {
              cursorScreenRef.current.inside = false;
              scheduleDraw();
            }}
            onContextMenu={(e) => e.preventDefault()}
            className={`w-full h-full block touch-none ${cursorClass}`}
          />

          {/* Loading overlay when switching parts */}
          {isLoadingPart && (
            <div className="absolute inset-0 bg-[#FAF8F4]/50 backdrop-blur-[1px] flex items-center justify-center pointer-events-none">
              <div className="px-3 py-1.5 rounded-full bg-white border border-[#E4DFD5] shadow-xs flex items-center gap-2 text-xs font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#254EDB]" />
                <span>Đang nạp layer...</span>
              </div>
            </div>
          )}

          {/* Transient status toast */}
          {statusHint && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#1A1917]/88 text-white text-[11px] font-medium shadow-md pointer-events-none">
              {statusHint}
            </div>
          )}

          {/* Unsaved Part Switch Prompt */}
          {pendingPartSwitchId && (
            <div className="absolute top-3 left-3 z-20 max-w-xs rounded-xl bg-white border border-[#E4DFD5] shadow-lg p-3 text-xs">
              <p className="font-semibold text-[#1A1917] mb-1">
                Layer hiện tại có nét vẽ chưa áp dụng
              </p>
              <p className="text-[#7A746C] mb-2.5">
                Áp dụng vào Rig trước khi chuyển sang layer khác?
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const target = pendingPartSwitchId;
                    setPendingPartSwitchId(null);
                    void applyToRig(true).then(() => onSelectPart(target));
                  }}
                  className="px-2.5 py-1 rounded-md bg-[#254EDB] text-white font-medium hover:opacity-95"
                >
                  Áp dụng &amp; Chuyển
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = pendingPartSwitchId;
                    setPendingPartSwitchId(null);
                    setIsDirty(false);
                    onSelectPart(target);
                  }}
                  className="px-2 py-1 rounded-md bg-[#F5F2EB] text-[#1A1917] border border-[#E4DFD5] hover:bg-white"
                >
                  Bỏ thay đổi
                </button>
                <button
                  type="button"
                  onClick={() => setPendingPartSwitchId(null)}
                  className="px-2 py-1 rounded-md text-[#7A746C] hover:text-[#1A1917]"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}

          {/* Bottom-left subtle canvas dimensions & Clone hint */}
          <div className="absolute bottom-2.5 left-3 px-2 py-0.5 rounded-md bg-white/85 border border-[#E4DFD5] text-[10px] text-[#7A746C] pointer-events-none flex items-center gap-2">
            <span className="tabular-nums">
              {model.width}×{model.height}
            </span>
            <span>· Space+Kéo để di chuyển</span>
            {tool === 'clone' && (
              <span className="text-[#254EDB] font-medium">
                {cloneAnchor ? `· Mẫu (${cloneAnchor.x}, ${cloneAnchor.y})` : '· Alt+Click lấy mẫu'}
              </span>
            )}
          </div>

          {/* Bottom-right PiP Live WebGL Preview */}
          {pipStageNode && (
            <div
              data-paint-pip="true"
              className="absolute bottom-3 right-3 z-20"
            >
              {pipExpanded ? (
                <div className="w-[220px] h-[250px] rounded-xl bg-[#FAF8F4] border border-[#E4DFD5] shadow-lg flex flex-col overflow-hidden">
                  <div className="h-7 px-2.5 bg-white border-b border-[#E4DFD5] flex items-center justify-between shrink-0">
                    <span className="text-[11px] font-semibold text-[#1A1917] flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Live Rig
                    </span>
                    <button
                      type="button"
                      onClick={() => setPipExpanded(false)}
                      title="Thu gọn PiP"
                      className="p-0.5 rounded text-[#7A746C] hover:text-[#1A1917] hover:bg-[#F5F2EB]"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex-1 min-h-0 relative overflow-hidden">
                    {pipStageNode}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setPipExpanded(true)}
                  className="px-3 py-1.5 rounded-full bg-white border border-[#E4DFD5] shadow-md text-[11px] font-semibold text-[#1A1917] hover:bg-[#FAF8F4] flex items-center gap-1.5"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>Live Rig</span>
                  <ChevronUp className="w-3.5 h-3.5 text-[#7A746C]" />
                </button>
              )}
            </div>
          )}
        </div>
      </main>

      {/* 3. Right Inspector (w-[288px]) */}
      <aside className="w-[288px] shrink-0 bg-[#FAF8F4] border-l border-[#E4DFD5] flex flex-col min-h-0">
        <div className="flex-1 min-h-0 overflow-y-auto atelier-scroll p-3 space-y-3.5">
          {/* Part Selector */}
          <section className="rounded-xl bg-white border border-[#E4DFD5] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#1A1917]">Layer đang sửa</span>
              {isDirty && (
                <span className="text-[10px] font-medium text-amber-600 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  Chưa áp dụng
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleStepPart(-1)}
                disabled={sortedParts.length <= 1}
                title="Layer phía trên"
                className="w-7 h-8 rounded-lg bg-[#F5F2EB] border border-[#E4DFD5] flex items-center justify-center text-[#7A746C] hover:text-[#1A1917] disabled:opacity-40 shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                value={activePart?.id ?? ''}
                onChange={(e) => requestSwitchPart(e.target.value)}
                className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-[#FAF8F4] border border-[#E4DFD5] text-xs font-medium text-[#1A1917] truncate focus:outline-none focus:border-[#254EDB]"
              >
                {sortedParts.map((part) => {
                  const dirtyMark = part.id === activePart?.id && isDirty ? '● ' : '';
                  return (
                    <option key={part.id} value={part.id}>
                      {dirtyMark}
                      {getPartDisplayName(part)} (z:{part.zIndex})
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                onClick={() => handleStepPart(1)}
                disabled={sortedParts.length <= 1}
                title="Layer phía dưới"
                className="w-7 h-8 rounded-lg bg-[#F5F2EB] border border-[#E4DFD5] flex items-center justify-center text-[#7A746C] hover:text-[#1A1917] disabled:opacity-40 shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </section>

          {/* Tool Settings */}
          <section className="rounded-xl bg-white border border-[#E4DFD5] p-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#1A1917]">
                Thiết lập công cụ
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F5F2EB] text-[#7A746C] font-medium truncate">
                {(() => {
                  const item = TOOL_ITEMS.find((t) => t.id === tool);
                  return item?.shortLabel ?? item?.label;
                })()}
              </span>
            </div>

            {tool === 'move' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#7A746C] block">X (px)</span>
                    <input
                      type="number"
                      value={partTransform.dx}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          applyLivePartTransform((prev) => ({ ...prev, dx: Math.round(val) }));
                        }
                      }}
                      className="w-full h-7 px-2 rounded-md bg-[#FAF8F4] border border-[#E4DFD5] text-xs tabular-nums text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#7A746C] block">Y (px)</span>
                    <input
                      type="number"
                      value={partTransform.dy}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          applyLivePartTransform((prev) => ({ ...prev, dy: Math.round(val) }));
                        }
                      }}
                      className="w-full h-7 px-2 rounded-md bg-[#FAF8F4] border border-[#E4DFD5] text-xs tabular-nums text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
                    />
                  </label>
                </div>

                <SliderRow
                  label="Tỉ lệ (25%–250%)"
                  value={Math.round(partTransform.scale * 100)}
                  min={25}
                  max={250}
                  unit="%"
                  onChange={(pct) =>
                    applyLivePartTransform((prev) => ({ ...prev, scale: pct / 100 }))
                  }
                />

                <SliderRow
                  label="Xoay (-180°..+180°)"
                  value={partTransform.rotDeg}
                  min={-180}
                  max={180}
                  unit="°"
                  onChange={(deg) => applyLivePartTransform((prev) => ({ ...prev, rotDeg: deg }))}
                />

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      applyLivePartTransform((prev) => ({ ...prev, flipX: !prev.flipX }))
                    }
                    className={`h-7 px-2 rounded-md border text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
                      partTransform.flipX
                        ? 'bg-[#EEF2FD] border-[#254EDB]/45 text-[#254EDB]'
                        : 'bg-[#F5F2EB] border-[#E4DFD5] text-[#1A1917] hover:bg-white'
                    }`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    <span>Lật ngang</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyLivePartTransform((prev) => ({ ...prev, flipY: !prev.flipY }))
                    }
                    className={`h-7 px-2 rounded-md border text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
                      partTransform.flipY
                        ? 'bg-[#EEF2FD] border-[#254EDB]/45 text-[#254EDB]'
                        : 'bg-[#F5F2EB] border-[#E4DFD5] text-[#1A1917] hover:bg-white'
                    }`}
                  >
                    <FlipVertical2 className="w-3.5 h-3.5" />
                    <span>Lật dọc</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#E4DFD5]">
                  <button
                    type="button"
                    onClick={() => commitMoveTransform(false)}
                    disabled={isIdentityPartTransform(partTransform)}
                    className="h-8 px-2 rounded-md bg-[#254EDB] text-white text-[11px] font-semibold flex items-center justify-center gap-1 hover:opacity-95 disabled:opacity-45 disabled:pointer-events-none"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Áp dụng (Enter)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => cancelMoveTransform(false)}
                    disabled={isIdentityPartTransform(partTransform)}
                    className="h-8 px-2 rounded-md bg-[#F5F2EB] border border-[#E4DFD5] text-[#1A1917] text-[11px] font-medium hover:bg-white disabled:opacity-45 disabled:pointer-events-none"
                  >
                    Hủy (Esc)
                  </button>
                </div>
              </div>
            )}

            {isBrushLikeTool && (
              <>
                <SliderRow
                  label="Cỡ nét (Size)"
                  value={brushSize}
                  min={1}
                  max={200}
                  unit="px"
                  onChange={setBrushSize}
                />
                <SliderRow
                  label="Độ đậm (Opacity)"
                  value={opacity}
                  min={1}
                  max={100}
                  unit="%"
                  onChange={setOpacity}
                />
                <SliderRow
                  label="Độ sắc (Hardness)"
                  value={hardness}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={setHardness}
                />
                <SliderRow
                  label="Chống rung (Stabilizer)"
                  value={stabilizer}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={setStabilizer}
                />
              </>
            )}

            {tool === 'fill' && (
              <>
                <SliderRow
                  label="Ngưỡng màu (Tolerance)"
                  value={fillTolerance}
                  min={0}
                  max={128}
                  unit=""
                  onChange={setFillTolerance}
                />
                <SliderRow
                  label="Mở rộng viền (Expand)"
                  value={fillExpand}
                  min={0}
                  max={8}
                  unit="px"
                  onChange={setFillExpand}
                />
                <SliderRow
                  label="Độ đậm (Opacity)"
                  value={opacity}
                  min={1}
                  max={100}
                  unit="%"
                  onChange={setOpacity}
                />
              </>
            )}

            {(tool === 'clone' || tool === 'eyedropper') && (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] text-[#7A746C]">Nguồn lấy mẫu</span>
                <div className="inline-flex rounded-lg bg-[#F5F2EB] border border-[#E4DFD5] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSampleSource('part')}
                    className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                      sampleSource === 'part'
                        ? 'bg-white text-[#1A1917] shadow-xs'
                        : 'text-[#7A746C] hover:text-[#1A1917]'
                    }`}
                  >
                    Part
                  </button>
                  <button
                    type="button"
                    onClick={() => setSampleSource('composite')}
                    className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                      sampleSource === 'composite'
                        ? 'bg-white text-[#1A1917] shadow-xs'
                        : 'text-[#7A746C] hover:text-[#1A1917]'
                    }`}
                  >
                    Toàn thân
                  </button>
                </div>
              </div>
            )}

            {/* Toggles */}
            {tool !== 'move' && (
              <div className="pt-1 border-t border-[#E4DFD5] space-y-1.5">
                <label className="flex items-center justify-between text-[11px] cursor-pointer">
                  <span className="text-[#1A1917] flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-[#7A746C]" />
                    Alpha Lock (khóa trong suốt)
                  </span>
                  <input
                    type="checkbox"
                    checked={alphaLock}
                    onChange={(e) => setAlphaLock(e.target.checked)}
                    className="accent-[#254EDB]"
                  />
                </label>

                <label className="flex items-center justify-between text-[11px] cursor-pointer">
                  <span className="text-[#1A1917] flex items-center gap-1.5">
                    <Blend className="w-3 h-3 text-[#7A746C]" />
                    Lực nhấn bảng vẽ (Stylus)
                  </span>
                  <input
                    type="checkbox"
                    checked={pressureEnabled}
                    onChange={(e) => setPressureEnabled(e.target.checked)}
                    className="accent-[#254EDB]"
                  />
                </label>
              </div>
            )}
          </section>

          {/* Color Picker & Recent Swatches */}
          <section className="rounded-xl bg-white border border-[#E4DFD5] p-2.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#1A1917]">Màu vẽ</span>
              <span className="text-[11px] font-mono text-[#7A746C] uppercase">{color}</span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="color"
                value={color}
                onChange={(e) => pushRecentColor(e.target.value)}
                className="w-10 h-8 rounded-lg border border-[#E4DFD5] bg-transparent cursor-pointer p-0.5 shrink-0"
              />
              <div className="flex-1 grid grid-cols-4 gap-1.5">
                {recentColors.slice(0, 8).map((swatch) => {
                  const selected = swatch.toUpperCase() === color.toUpperCase();
                  return (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setColor(swatch)}
                      title={swatch}
                      style={{ backgroundColor: swatch }}
                      className={`h-6 rounded-md border transition-transform ${
                        selected
                          ? 'border-[#254EDB] ring-2 ring-[#254EDB]/30 scale-105'
                          : 'border-[#E4DFD5] hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          </section>

          {/* 1-Click AI Cleanup Row */}
          <section className="rounded-xl bg-white border border-[#E4DFD5] p-2.5 space-y-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#254EDB]" />
              <span className="text-[11px] font-semibold text-[#1A1917]">Làm sạch nhanh</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={handleDefringe}
                title="Khử viền trắng/viền răng cưa 1px quanh biên alpha"
                className="px-2 py-1.5 rounded-lg bg-[#F5F2EB] border border-[#E4DFD5] hover:bg-white text-[11px] font-medium text-[#1A1917] flex flex-col items-center gap-0.5"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#254EDB]" />
                <span>Defringe 1px</span>
              </button>
              <button
                type="button"
                onClick={handleCleanStrayAlpha}
                title="Xóa hạt bụi alpha mờ thừa quanh layer"
                className="px-2 py-1.5 rounded-lg bg-[#F5F2EB] border border-[#E4DFD5] hover:bg-white text-[11px] font-medium text-[#1A1917] flex flex-col items-center gap-0.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>Lọc bụi Alpha</span>
              </button>
              <button
                type="button"
                onClick={handleResetOriginal}
                title="Khôi phục pixel gốc trước khi chỉnh sửa"
                className="px-2 py-1.5 rounded-lg bg-[#F5F2EB] border border-[#E4DFD5] hover:bg-white text-[11px] font-medium text-[#1A1917] flex flex-col items-center gap-0.5"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#7A746C]" />
                <span>Reset gốc</span>
              </button>
            </div>
          </section>
        </div>

        {/* Bottom Sticky Action Footer */}
        <footer className="shrink-0 p-3 bg-white border-t border-[#E4DFD5] space-y-2">
          <label className="flex items-center justify-between text-[11px] cursor-pointer">
            <span className="font-medium text-[#1A1917]">Tự áp dụng sau mỗi nét</span>
            <input
              type="checkbox"
              checked={autoSync}
              onChange={(e) => setAutoSync(e.target.checked)}
              className="accent-[#254EDB]"
            />
          </label>

          <button
            type="button"
            onClick={() => void applyToRig(false)}
            disabled={!activePart || isApplying || !isDirty}
            title="Cập nhật texture vào Rig WebGL ngay (Ctrl+Enter)"
            className="w-full h-9 rounded-lg bg-[#254EDB] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs hover:opacity-95 disabled:opacity-45 disabled:pointer-events-none transition-opacity"
          >
            {isApplying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>Áp dụng vào Rig</span>
            <span className="text-[10px] opacity-75 font-normal">(Ctrl+Enter)</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveToDisk()}
            disabled={!activePart || isSavingDisk}
            title={
              diskTargetLabel
                ? `Đích lưu: ${diskTargetLabel}`
                : canOverwriteDisk
                  ? 'Ghi đè trực tiếp tệp PNG gốc'
                  : 'Tải xuống tệp PNG của layer này'
            }
            className="w-full h-8 rounded-lg bg-[#F5F2EB] border border-[#E4DFD5] text-xs font-medium text-[#1A1917] hover:bg-[#FAF8F4] flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:pointer-events-none transition-colors"
          >
            {isSavingDisk ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#254EDB]" />
            ) : (
              <Save className="w-3.5 h-3.5 text-[#7A746C]" />
            )}
            <span>{canOverwriteDisk ? 'Ghi đè file PNG' : 'Lưu file PNG'}</span>
          </button>
        </footer>
      </aside>
    </div>
  );
};

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (next: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({ label, value, min, max, unit, onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-[#7A746C]">{label}</span>
      <span className="font-medium tabular-nums text-[#1A1917]">
        {value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="atelier-slider w-full"
    />
  </div>
);

export default PaintWorkspace;
