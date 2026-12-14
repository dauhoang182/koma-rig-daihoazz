import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  FlipHorizontal2,
  Layers,
  MapPin,
  Plus,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CustomRigPin, PartBlendMode, RigParams, RigPart } from '../types/rig';
import {
  BEZIER_PRESETS,
  PARAM_META,
  type ClipCurve,
  type TimelineClip,
} from '../engine/timelineEngine';
import { useI18n } from '../i18n/I18nContext';
import { buildPinTreeList, collectPinChainIds, isDescendantPin } from '../engine/pinChainSolver';

export interface AudioTrackClipConfig {
  startSec: number;
  volume: number; // 0 .. 2 (1 = 100%)
  fadeInSec: number;
  fadeOutSec: number;
  muted: boolean;
}

export interface DeepInspectorPanelProps {
  selectedClip: { trackId: string; clip: TimelineClip } | null;
  selectedPart: RigPart | null;
  selectedPin: CustomRigPin | null;
  parts?: RigPart[];
  pins?: CustomRigPin[];
  allClips?: Array<{ trackId: string; trackName: string; clip: TimelineClip }>;
  timelineDurationSec?: number;
  audioName: string | null;
  audioDurationSec: number;
  audioConfig: AudioTrackClipConfig;
  onSelectPart?: (partId: string) => void;
  onSelectPin?: (pinId: string) => void;
  onSelectClip?: (clipId: string) => void;
  onPreviewClip?: (trackId: string, clipId: string) => void;
  onPushClipUndo?: () => void;
  onUpdateClip?: (
    trackId: string,
    clipId: string,
    patch: Partial<TimelineClip>,
    opts?: { recordHistory?: boolean }
  ) => void;
  onUpdatePart?: (partId: string, patch: Partial<RigPart>) => void;
  onUpdatePin?: (pinId: string, patch: Partial<CustomRigPin>) => void;
  editLandmarks?: boolean;
  onToggleEditLandmarks?: () => void;
  onAutoCalibrateLandmarks?: () => void;
  onSmartAutoRigBones?: () => void;
  showRigPins?: boolean;
  placingRigPin?: boolean;
  rigTargetPartId?: string;
  onChangeRigTargetPartId?: (partId: string) => void;
  rigPinDragMode?: 'pose' | 'move';
  onChangeRigPinDragMode?: (mode: 'pose' | 'move') => void;
  rigSavedAt?: number | null;
  onToggleShowRigPins?: () => void;
  onTogglePlacingRigPin?: () => void;
  onDeletePin?: (pinId: string) => void;
  onMirrorDuplicatePin?: (pinId: string) => void;
  onKeyPinToTimeline?: (pin: CustomRigPin) => void;
  onKeyPinChainToTimeline?: (pinId: string) => void;
  onResetPinChain?: (pinId: string) => void;
  onUpdateAudioConfig?: (patch: Partial<AudioTrackClipConfig>) => void;
  onReopenAudioTrim?: () => void;
  className?: string;
}

type InspectorContext = 'clip' | 'part' | 'pin' | 'audio';
type BezierTuple = [number, number, number, number];

const DEFAULT_BEZIER: BezierTuple = [...BEZIER_PRESETS.easeInOut] as BezierTuple;

const CURVE_OPTIONS: Array<{ id: ClipCurve; label: string; tip: string }> = [
  { id: 'peak', label: 'Peak', tip: 'Đường chuông lên đỉnh tại peakPos rồi hạ về 0' },
  { id: 'ramp', label: 'Ramp', tip: 'Chuyển mượt từ 0 lên 1 theo đường cong Bézier' },
  { id: 'hold', label: 'Hold', tip: 'Giữ nguyên giá trị 100% suốt thời lượng clip' },
  { id: 'bounce', label: 'Bounce', tip: 'Bật nảy tới đỉnh peakPos rồi hồi về 0' },
];

const QUICK_BEZIER_BUTTONS: Array<{
  id: string;
  label: string;
  tuple: BezierTuple;
  tip: string;
}> = [
  { id: 'linear', label: 'Linear', tuple: [...BEZIER_PRESETS.linear], tip: 'Tuyến tính đều [0, 0, 1, 1]' },
  { id: 'easeInOut', label: 'Ease', tuple: [...BEZIER_PRESETS.easeInOut], tip: 'Vào chậm ra chậm [0.42, 0, 0.58, 1]' },
  { id: 'snapOut', label: 'Snap', tuple: [...BEZIER_PRESETS.snapOut], tip: 'Bật nhanh hãm mượt [0.16, 1, 0.3, 1]' },
  { id: 'overshoot', label: 'Overshoot', tuple: [...BEZIER_PRESETS.overshoot], tip: 'Vượt đỉnh rồi hồi [0.34, 1.56, 0.64, 1]' },
  { id: 'bounce', label: 'Bounce', tuple: [0.28, 1.42, 0.44, 0.94], tip: 'Nảy đàn hồi nhanh [0.28, 1.42, 0.44, 0.94]' },
];

const EASE_SELECT_OPTIONS: Array<{
  id: keyof typeof BEZIER_PRESETS;
  label: string;
  tuple: BezierTuple;
}> = [
  { id: 'linear', label: 'Linear (Đều)', tuple: [...BEZIER_PRESETS.linear] },
  { id: 'easeInOut', label: 'Ease In-Out (Mượt)', tuple: [...BEZIER_PRESETS.easeInOut] },
  { id: 'snapOut', label: 'Snap Out (Nhanh)', tuple: [...BEZIER_PRESETS.snapOut] },
  { id: 'overshoot', label: 'Overshoot (Vượt đỉnh)', tuple: [...BEZIER_PRESETS.overshoot] },
  { id: 'anticipate', label: 'Anticipate (Lấy đà)', tuple: [...BEZIER_PRESETS.anticipate] },
];

const BLEND_MODES: Array<{ id: PartBlendMode; label: string; tip: string }> = [
  { id: 'normal', label: 'Normal', tip: 'Hoà trộn chuẩn alpha' },
  { id: 'multiply', label: 'Multiply', tip: 'Nhân tối màu (bóng đổ / má hồng)' },
  { id: 'additive', label: 'Additive', tip: 'Cộng sáng (hào quang / mắt lấp lánh)' },
  { id: 'screen', label: 'Screen', tip: 'Lọc sáng dịu (ánh sáng / highlight)' },
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function roundTo(v: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(v * f) / f;
}

function approxTupleEqual(a: BezierTuple | undefined, b: readonly number[]): boolean {
  if (!a) return false;
  return (
    Math.abs(a[0] - b[0]) < 0.02 &&
    Math.abs(a[1] - b[1]) < 0.02 &&
    Math.abs(a[2] - b[2]) < 0.02 &&
    Math.abs(a[3] - b[3]) < 0.02
  );
}

interface CompactSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display?: string;
  tooltip: string;
  warm?: boolean;
  disabled?: boolean;
  defaultValue?: number;
  onChange: (value: number) => void;
}

const CompactSlider: React.FC<CompactSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  display,
  tooltip,
  warm,
  disabled = false,
  defaultValue,
  onChange,
}) => {
  const clamped = clamp(value, min, max);
  const span = max - min || 1;
  const pct = Math.max(0, Math.min(100, ((clamped - min) / span) * 100));
  const fillColor = warm ? '#E85D2A' : 'var(--kr-accent)';
  const trackBg = `linear-gradient(to right, ${fillColor} 0%, ${fillColor} ${pct}%, var(--kr-border) ${pct}%, var(--kr-border) 100%)`;

  return (
    <div className={`space-y-0.5 ${disabled ? 'opacity-45 pointer-events-none' : ''}`} title={tooltip}>
      <div className="flex items-center justify-between text-[10.5px] leading-tight">
        <span className="text-[#7A746C] font-medium truncate">{label}</span>
        <span className="font-mono text-[10px] text-[#1A1917] tabular-nums">
          {display ?? value.toFixed(2)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={clamped}
        style={{ background: trackBg }}
        onDoubleClick={() => {
          if (defaultValue !== undefined) onChange(defaultValue);
        }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className={`atelier-slider ${warm ? 'atelier-slider-warm' : ''}`}
      />
    </div>
  );
};

interface BezierCurveEditorProps {
  bezier?: BezierTuple;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onChange: (next: BezierTuple | undefined, isDragging?: boolean) => void;
}

const SVG_W = 160;
const SVG_H = 96;
const PAD_X = 16;
const PLOT_W = SVG_W - PAD_X * 2; // 128
const Y_ZERO = 70;
const Y_ONE = 26;
const PLOT_H = Y_ZERO - Y_ONE; // 44 (supports y in [-0.5 .. 1.5])

const BezierCurveEditor: React.FC<BezierCurveEditorProps> = ({
  bezier,
  onDragStart,
  onDragEnd,
  onChange,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState<'p1' | 'p2' | null>(null);

  const [x1, y1, x2, y2] = bezier ?? DEFAULT_BEZIER;

  const toSvgX = (x: number) => PAD_X + x * PLOT_W;
  const toSvgY = (y: number) => Y_ZERO - y * PLOT_H;

  const updatePointFromPointer = (clientX: number, clientY: number, handle: 'p1' | 'p2') => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const localX = ((clientX - rect.left) / rect.width) * SVG_W;
    const localY = ((clientY - rect.top) / rect.height) * SVG_H;

    const nx = roundTo(clamp((localX - PAD_X) / PLOT_W, 0, 1), 2);
    const ny = roundTo(clamp((Y_ZERO - localY) / PLOT_H, -0.5, 1.5), 2);

    const next: BezierTuple =
      handle === 'p1' ? [nx, ny, x2, y2] : [x1, y1, nx, ny];
    onChange(next, true);
  };

  const p0x = toSvgX(0);
  const p0y = toSvgY(0);
  const p3x = toSvgX(1);
  const p3y = toSvgY(1);
  const c1x = toSvgX(x1);
  const c1y = toSvgY(y1);
  const c2x = toSvgX(x2);
  const c2y = toSvgY(y2);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[10px] font-semibold uppercase tracking-wider text-[#7A746C]"
          title="Kéo 2 điểm điều khiển để tinh chỉnh gia tốc Cubic-Bézier (kéo vượt khung để tạo Overshoot/Anticipate)"
        >
          Cubic-Bézier
        </span>
        <span className="font-mono text-[9.5px] text-[#7A746C] tabular-nums">
          [{x1.toFixed(2)}, {y1.toFixed(2)}, {x2.toFixed(2)}, {y2.toFixed(2)}]
        </span>
      </div>

      <div className="flex items-start gap-2">
        <svg
          ref={svgRef}
          width={SVG_W}
          height={SVG_H}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="shrink-0 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] select-none touch-none"
          onPointerMove={(e) => {
            if (!dragging) return;
            updatePointFromPointer(e.clientX, e.clientY, dragging);
          }}
          onPointerUp={(e) => {
            if (dragging) {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              setDragging(null);
              onDragEnd?.();
            }
          }}
          onPointerCancel={() => setDragging(null)}
        >
          {/* Unit square [0..1] reference box */}
          <rect
            x={p0x}
            y={p3y}
            width={PLOT_W}
            height={PLOT_H}
            fill="var(--kr-surface-2)"
            stroke="var(--kr-border)"
            strokeWidth={1}
          />
          {/* Midpoint crosshairs */}
          <line
            x1={toSvgX(0.5)}
            y1={p3y}
            x2={toSvgX(0.5)}
            y2={p0y}
            stroke="#EFECE6"
            strokeWidth={1}
          />
          <line
            x1={p0x}
            y1={toSvgY(0.5)}
            x2={p3x}
            y2={toSvgY(0.5)}
            stroke="#EFECE6"
            strokeWidth={1}
          />
          {/* Linear guide */}
          <line
            x1={p0x}
            y1={p0y}
            x2={p3x}
            y2={p3y}
            stroke="#E4DFD5"
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {/* Handle stems */}
          <line x1={p0x} y1={p0y} x2={c1x} y2={c1y} stroke="#254EDB" strokeOpacity={0.45} strokeWidth={1.2} />
          <line x1={p3x} y1={p3y} x2={c2x} y2={c2y} stroke="#E85D2A" strokeOpacity={0.45} strokeWidth={1.2} />

          {/* Cubic Bezier curve */}
          <path
            d={`M ${p0x} ${p0y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p3x} ${p3y}`}
            fill="none"
            stroke={bezier ? '#254EDB' : '#7A746C'}
            strokeWidth={2}
            strokeLinecap="round"
          />

          {/* Endpoints */}
          <circle cx={p0x} cy={p0y} r={2.5} fill="#7A746C" />
          <circle cx={p3x} cy={p3y} r={2.5} fill="#7A746C" />

          {/* Draggable P1 */}
          <circle
            cx={c1x}
            cy={c1y}
            r={dragging === 'p1' ? 6 : 5}
            fill="#254EDB"
            stroke="#FFFFFF"
            strokeWidth={1.5}
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.stopPropagation();
              svgRef.current?.setPointerCapture(e.pointerId);
              onDragStart?.();
              setDragging('p1');
              updatePointFromPointer(e.clientX, e.clientY, 'p1');
            }}
          />

          {/* Draggable P2 */}
          <circle
            cx={c2x}
            cy={c2y}
            r={dragging === 'p2' ? 6 : 5}
            fill="#E85D2A"
            stroke="#FFFFFF"
            strokeWidth={1.5}
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.stopPropagation();
              svgRef.current?.setPointerCapture(e.pointerId);
              onDragStart?.();
              setDragging('p2');
              updatePointFromPointer(e.clientX, e.clientY, 'p2');
            }}
          />
        </svg>

        <div className="flex-1 min-w-0 grid grid-cols-1 gap-1">
          {QUICK_BEZIER_BUTTONS.map((preset) => {
            const active = approxTupleEqual(bezier, preset.tuple);
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.tip}
                onClick={() => onChange([...preset.tuple] as BezierTuple, false)}
                className={`px-1.5 py-0.5 rounded border text-[10px] font-medium text-left truncate transition cursor-pointer ${
                  active
                    ? 'bg-[#254EDB] text-white border-[#254EDB]'
                    : 'bg-white text-[#1A1917] border-[#E4DFD5] hover:border-[#254EDB]/50'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const DeepInspectorPanel: React.FC<DeepInspectorPanelProps> = ({
  selectedClip,
  selectedPart,
  selectedPin,
  parts = [],
  pins = [],
  allClips = [],
  timelineDurationSec = 120,
  audioName,
  audioDurationSec,
  audioConfig,
  onSelectPart,
  onSelectPin,
  onSelectClip,
  onPreviewClip,
  onPushClipUndo,
  onUpdateClip,
  onUpdatePart,
  onUpdatePin,
  editLandmarks = false,
  onToggleEditLandmarks,
  onAutoCalibrateLandmarks,
  onSmartAutoRigBones,
  showRigPins = false,
  placingRigPin = false,
  rigTargetPartId = 'auto',
  onChangeRigTargetPartId,
  rigPinDragMode = 'pose',
  onChangeRigPinDragMode,
  rigSavedAt = null,
  onToggleShowRigPins,
  onTogglePlacingRigPin,
  onDeletePin,
  onMirrorDuplicatePin,
  onKeyPinToTimeline,
  onKeyPinChainToTimeline,
  onResetPinChain,
  onUpdateAudioConfig,
  onReopenAudioTrim,
  className = '',
}) => {
  const { getPartDisplayName } = useI18n();
  const sortedParts = useMemo(
    () => [...parts].sort((a, b) => b.zIndex - a.zIndex),
    [parts]
  );
  const [activeContext, setActiveContext] = useState<InspectorContext>(() => {
    if (selectedClip) return 'clip';
    if (selectedPart) return 'part';
    if (selectedPin) return 'pin';
    if (audioName) return 'audio';
    return 'clip';
  });
  const [showAdvancedPinCoords, setShowAdvancedPinCoords] = useState(false);

  const prevIdsRef = useRef<{
    clipId: string | null;
    partId: string | null;
    pinId: string | null;
    audioName: string | null;
  }>({
    clipId: selectedClip?.clip.id ?? null,
    partId: selectedPart?.id ?? null,
    pinId: selectedPin?.id ?? null,
    audioName,
  });

  useEffect(() => {
    const prev = prevIdsRef.current;
    const nextClipId = selectedClip?.clip.id ?? null;
    const nextPartId = selectedPart?.id ?? null;
    const nextPinId = selectedPin?.id ?? null;

    if (nextClipId && nextClipId !== prev.clipId) {
      setActiveContext('clip');
    } else if (nextPinId && nextPinId !== prev.pinId) {
      setActiveContext('pin');
    } else if (nextPartId && nextPartId !== prev.partId) {
      setActiveContext('part');
    } else if (audioName && audioName !== prev.audioName) {
      setActiveContext('audio');
    }

    prevIdsRef.current = {
      clipId: nextClipId,
      partId: nextPartId,
      pinId: nextPinId,
      audioName,
    };
  }, [selectedClip?.clip.id, selectedPart?.id, selectedPin?.id, audioName]);

  const contextPills: Array<{
    id: InspectorContext;
    label: string;
    hasTarget: boolean;
    icon: React.ReactNode;
    tip: string;
  }> = [
    {
      id: 'clip',
      label: 'Clip',
      hasTarget: Boolean(selectedClip),
      icon: <Sparkles className="w-3 h-3" />,
      tip: 'Tinh chỉnh đường cong Bézier, Peak và thông số Clip trên Timeline',
    },
    {
      id: 'part',
      label: 'Part',
      hasTarget: Boolean(selectedPart),
      icon: <Layers className="w-3 h-3" />,
      tip: 'Tinh chỉnh vật lý cục bộ, độ mờ, độ sâu và hoà trộn của Part',
    },
    {
      id: 'pin',
      label: 'Pin',
      hasTarget: Boolean(selectedPin),
      icon: <MapPin className="w-3 h-3" />,
      tip: 'Tinh chỉnh bán kính, lò xo và toạ độ Custom Rig Pin',
    },
    {
      id: 'audio',
      label: 'Audio',
      hasTarget: Boolean(audioName),
      icon: <Volume2 className="w-3 h-3" />,
      tip: 'Tinh chỉnh âm lượng, Fade In/Out, độ lệch và cắt lại sóng âm',
    },
  ];

  const renderClipTab = () => {
    if (!selectedClip) {
      return (
        <div className="space-y-2">
          {allClips.length > 0 && onSelectClip && (
            <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-1">
              <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-[#7A746C]">
                Chọn nhanh Clip
              </span>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) onSelectClip(e.target.value);
                }}
                className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-[11px] text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
              >
                <option value="">-- Chọn Clip ({allClips.length}) --</option>
                {allClips.map((entry) => (
                  <option key={entry.clip.id} value={entry.clip.id}>
                    {entry.clip.label} ({entry.clip.startSec.toFixed(1)}s–{entry.clip.endSec.toFixed(1)}s)
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="rounded-lg border border-dashed border-[#E4DFD5] bg-white p-3 text-center text-[11px] text-[#7A746C]">
            Chưa chọn Clip
          </div>
        </div>
      );
    }

    const { trackId, clip } = selectedClip;
    const matchedEaseKey =
      EASE_SELECT_OPTIONS.find((opt) => approxTupleEqual(clip.bezier, opt.tuple))?.id ?? '';
    const peakPos = clip.peakPos ?? (clip.curve === 'bounce' ? 0.45 : 0.5);
    const paramEntries = Object.entries(clip.params) as Array<[keyof RigParams, number | undefined]>;

    return (
      <div className="space-y-2.5">
        {/* Clip header */}
        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                style={{ backgroundColor: clip.color }}
              />
              {allClips.length > 1 && onSelectClip ? (
                <select
                  value={clip.id}
                  onChange={(e) => onSelectClip(e.target.value)}
                  title="Chuyển nhanh sang Clip khác trên Timeline"
                  className="flex-1 min-w-0 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 py-0.5 text-[11px] font-semibold text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer truncate"
                >
                  {allClips.map((entry) => (
                    <option key={entry.clip.id} value={entry.clip.id}>
                      {entry.clip.label} ({entry.clip.startSec.toFixed(1)}s)
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-[11.5px] font-semibold text-[#1A1917] truncate">
                  {clip.label}
                </span>
              )}
            </div>
            <span className="font-mono text-[10px] text-[#7A746C] shrink-0">
              {clip.startSec.toFixed(2)}s → {clip.endSec.toFixed(2)}s
            </span>
          </div>

          {/* Start / End Time inputs */}
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5" title="Thời điểm bắt đầu Clip (giây)">
              <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-[#7A746C]">
                Start (s)
              </span>
              <input
                type="number"
                step={0.05}
                min={0}
                max={Math.max(0, Number((clip.endSec - 0.05).toFixed(2)))}
                value={Number(clip.startSec.toFixed(2))}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isFinite(v)) return;
                  onUpdateClip?.(trackId, clip.id, {
                    startSec: Number(clamp(v, 0, Math.max(0, clip.endSec - 0.05)).toFixed(2)),
                  });
                }}
                className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 font-mono text-[11px] text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
              />
            </label>
            <label className="space-y-0.5" title="Thời điểm kết thúc Clip (giây)">
              <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-[#7A746C]">
                End (s)
              </span>
              <input
                type="number"
                step={0.05}
                min={Number((clip.startSec + 0.05).toFixed(2))}
                max={timelineDurationSec}
                value={Number(clip.endSec.toFixed(2))}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isFinite(v)) return;
                  onUpdateClip?.(trackId, clip.id, {
                    endSec: Number(clamp(v, clip.startSec + 0.05, timelineDurationSec).toFixed(2)),
                  });
                }}
                className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 font-mono text-[11px] text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
              />
            </label>
          </div>

          {/* Curve selector */}
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5" title="Hình dạng đường bao trọng số của Clip">
              <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-[#7A746C]">
                Curve
              </span>
              <select
                value={clip.curve}
                onChange={(e) => {
                  onUpdateClip?.(trackId, clip.id, { curve: e.target.value as ClipCurve });
                  onPreviewClip?.(trackId, clip.id);
                }}
                className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 py-1 text-[11px] text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
              >
                {CURVE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} title={opt.tip}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-0.5" title="Chọn nhanh Preset gia tốc Cubic-Bézier">
              <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-[#7A746C]">
                Ease
              </span>
              <select
                value={matchedEaseKey}
                onChange={(e) => {
                  const key = e.target.value as keyof typeof BEZIER_PRESETS | '';
                  onUpdateClip?.(trackId, clip.id, {
                    bezier: key ? ([...BEZIER_PRESETS[key]] as BezierTuple) : undefined,
                  });
                  onPreviewClip?.(trackId, clip.id);
                }}
                className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 py-1 text-[11px] text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
              >
                <option value="">Custom / Mặc định</option>
                {EASE_SELECT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Peak position + HoldAfter */}
          <div className="space-y-1.5 pt-1 border-t border-[#E4DFD5]/70">
            <CompactSlider
              label="Peak Pos"
              value={peakPos}
              min={0.1}
              max={0.9}
              step={0.01}
              display={`${Math.round(peakPos * 100)}%`}
              tooltip="Vị trí đạt đỉnh (0.1–0.9) cho đường cong Peak / Bounce"
              onChange={(val) => onUpdateClip?.(trackId, clip.id, { peakPos: val })}
            />

            <div className="flex items-center justify-between pt-0.5">
              <span
                className="text-[10.5px] text-[#7A746C]"
                title="Giữ nguyên giá trị cuối sau khi hết Clip Ramp (tắt sẽ nhả về 0)"
              >
                Hold After (Ramp)
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateClip?.(trackId, clip.id, { holdAfter: clip.holdAfter === false })
                }
                title="Bật: giữ giá trị sau clip · Tắt: nhả về 0 sau endSec"
                className={`px-2 py-0.5 rounded border text-[10px] font-semibold transition cursor-pointer ${
                  clip.holdAfter !== false
                    ? 'bg-[#254EDB] text-white border-[#254EDB]'
                    : 'bg-[#FAF8F4] text-[#7A746C] border-[#E4DFD5]'
                }`}
              >
                {clip.holdAfter !== false ? 'Hold ON' : 'Release'}
              </button>
            </div>
          </div>
        </div>

        {/* SVG Bezier Curve Editor */}
        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-1.5">
          <BezierCurveEditor
            bezier={clip.bezier}
            onDragStart={() => onPushClipUndo?.()}
            onDragEnd={() => onPreviewClip?.(trackId, clip.id)}
            onChange={(next, isDragging) => {
              onUpdateClip?.(trackId, clip.id, { bezier: next }, { recordHistory: !isDragging });
              if (!isDragging) onPreviewClip?.(trackId, clip.id);
            }}
          />
          {clip.bezier && (
            <button
              type="button"
              onClick={() => {
                onUpdateClip?.(trackId, clip.id, { bezier: undefined });
                onPreviewClip?.(trackId, clip.id);
              }}
              title="Xoá đường cong Bézier tuỳ chỉnh để quay về easing mặc định"
              className="inline-flex items-center gap-1 text-[10px] text-[#7A746C] hover:text-[#1A1917] cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Đặt lại Bézier mặc định
            </button>
          )}
        </div>

        {/* Fine numeric editing of clip.params */}
        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7A746C]">
              Clip Params ({paramEntries.length})
            </span>
            <span className="text-[9.5px] text-[#7A746C]">Fine Numeric</span>
          </div>

          {paramEntries.length === 0 ? (
            <div className="text-[10.5px] text-[#7A746C] py-1">
              Clip chưa chứa thông số RigParams nào.
            </div>
          ) : (
            <div className="space-y-1.5">
              {paramEntries.map(([key, rawVal]) => {
                if (typeof rawVal !== 'number') return null;
                const meta = PARAM_META[key];
                const min = meta?.min ?? -1;
                const max = meta?.max ?? 1;
                const span = max - min;
                const step = span <= 1 ? 0.01 : span <= 2 ? 0.02 : span <= 5 ? 0.05 : 0.5;
                const label = meta?.short ?? key;

                return (
                  <div
                    key={key}
                    className="grid grid-cols-[1fr_58px] items-center gap-1.5"
                    title={`${label} [${min} .. ${max}] (mode: ${meta?.mode ?? 'set'})`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[10px] text-[#1A1917] font-medium truncate">
                        {label}
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={clamp(rawVal, min, max)}
                        onChange={(e) => {
                          const nextVal = parseFloat(e.target.value);
                          onUpdateClip?.(trackId, clip.id, {
                            params: { ...clip.params, [key]: nextVal },
                          });
                        }}
                        className="atelier-slider"
                      />
                    </div>
                    <input
                      type="number"
                      min={min}
                      max={max}
                      step={step}
                      value={Number(rawVal.toFixed(3))}
                      onChange={(e) => {
                        const parsed = parseFloat(e.target.value);
                        if (Number.isNaN(parsed)) return;
                        onUpdateClip?.(trackId, clip.id, {
                          params: { ...clip.params, [key]: clamp(parsed, min, max) },
                        });
                      }}
                      className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 py-0.5 text-right font-mono text-[10.5px] text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderPartTab = () => {
    if (!selectedPart) {
      return (
        <div className="rounded-lg border border-dashed border-[#E4DFD5] bg-white p-3 text-center text-[11px] text-[#7A746C]">
          Chưa chọn Part
        </div>
      );
    }

    const ps = selectedPart.physicsScale ?? {};
    const stiffness = ps.stiffness ?? 1;
    const damping = ps.damping ?? 1;
    const wind = ps.wind ?? 1;
    const amplitude = ps.amplitude ?? 1;
    const currentBlend: PartBlendMode = selectedPart.blendMode ?? 'normal';

    const updatePhysicsScale = (
      field: 'stiffness' | 'damping' | 'wind' | 'amplitude',
      val: number
    ) => {
      onUpdatePart?.(selectedPart.id, {
        physicsScale: {
          ...selectedPart.physicsScale,
          [field]: val,
        },
      });
    };

    const currentPartIdx = sortedParts.findIndex((p) => p.id === selectedPart.id);
    const stepPart = (delta: number) => {
      if (!onSelectPart || sortedParts.length <= 1 || currentPartIdx < 0) return;
      const nextIdx = (currentPartIdx + delta + sortedParts.length) % sortedParts.length;
      onSelectPart(sortedParts[nextIdx].id);
    };

    return (
      <div className="space-y-2.5">
        {/* Part header + Part switcher */}
        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-1.5">
          {sortedParts.length > 0 && onSelectPart ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => stepPart(-1)}
                disabled={sortedParts.length <= 1}
                title="Part phía trên (Z cao hơn)"
                className="h-7 w-6 inline-flex items-center justify-center rounded border border-[#E4DFD5] bg-[#FAF8F4] text-[#7A746C] hover:text-[#1A1917] hover:border-[#254EDB]/50 disabled:opacity-35 transition cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <select
                value={selectedPart.id}
                onChange={(e) => onSelectPart(e.target.value)}
                title="Chọn bộ phận (Part) cần tinh chỉnh sâu"
                className="flex-1 min-w-0 h-7 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 text-[11.5px] font-semibold text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
              >
                {sortedParts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {getPartDisplayName(p)} (z:{p.zIndex})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => stepPart(1)}
                disabled={sortedParts.length <= 1}
                title="Part phía dưới (Z thấp hơn)"
                className="h-7 w-6 inline-flex items-center justify-center rounded border border-[#E4DFD5] bg-[#FAF8F4] text-[#7A746C] hover:text-[#1A1917] hover:border-[#254EDB]/50 disabled:opacity-35 transition cursor-pointer shrink-0"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="text-[11.5px] font-semibold text-[#1A1917] truncate">
              {getPartDisplayName(selectedPart)}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-mono text-[#7A746C] truncate">
              {selectedPart.role} · z:{selectedPart.zIndex}
            </div>
            <span className="px-1.5 py-0.5 rounded bg-[#FAF8F4] border border-[#E4DFD5] text-[9.5px] font-mono text-[#7A746C] shrink-0">
              {selectedPart.physicsGroup ?? 'none'}
            </span>
          </div>
        </div>

        {/* Per-part physicsScale */}
        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7A746C]">
              Physics Scale
            </span>
            <div className="flex items-center gap-1">
              {selectedPart.physicsWeight <= 0.01 ? (
                <button
                  type="button"
                  onClick={() => onUpdatePart?.(selectedPart.id, { physicsWeight: 0.55 })}
                  title="Lớp này đang tĩnh (physicsWeight = 0). Bấm để bật dao động vật lý cho lớp này."
                  className="inline-flex items-center gap-1 rounded border border-[#254EDB]/40 bg-[#EEF2FD] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#254EDB] hover:bg-[#254EDB] hover:text-white transition cursor-pointer"
                >
                  Bật vật lý
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onUpdatePart?.(selectedPart.id, { physicsScale: undefined })}
                  title="Đặt lại toàn bộ hệ số vật lý của Part về 1.0x"
                  className="inline-flex items-center gap-1 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 py-0.5 text-[9.5px] font-medium text-[#7A746C] hover:text-[#1A1917] hover:border-[#254EDB]/40 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  Reset
                </button>
              )}
            </div>
          </div>

          <CompactSlider
            label="Stiffness"
            value={stiffness}
            min={0.3}
            max={2.5}
            step={0.05}
            defaultValue={1}
            disabled={selectedPart.physicsWeight <= 0.01}
            display={`${stiffness.toFixed(2)}×`}
            tooltip="Độ cứng lò xo riêng của Part (0.3 = mềm dẻo .. 2.5 = cứng chắc)"
            warm
            onChange={(v) => updatePhysicsScale('stiffness', v)}
          />
          <CompactSlider
            label="Damping"
            value={damping}
            min={0.3}
            max={2.5}
            step={0.05}
            defaultValue={1}
            disabled={selectedPart.physicsWeight <= 0.01}
            display={`${damping.toFixed(2)}×`}
            tooltip="Hệ số cản dao động của Part (0.3 = bồng bềnh .. 2.5 = đằm nhanh)"
            warm
            onChange={(v) => updatePhysicsScale('damping', v)}
          />
          <CompactSlider
            label="Wind"
            value={wind}
            min={0}
            max={2.5}
            step={0.05}
            defaultValue={1}
            disabled={selectedPart.physicsWeight <= 0.01}
            display={`${wind.toFixed(2)}×`}
            tooltip="Độ nhạy gió & luồng gió cục bộ trên Part này (0–2.5×)"
            warm
            onChange={(v) => updatePhysicsScale('wind', v)}
          />
          <CompactSlider
            label="Amplitude"
            value={amplitude}
            min={0}
            max={2.5}
            step={0.05}
            defaultValue={1}
            disabled={selectedPart.physicsWeight <= 0.01}
            display={`${amplitude.toFixed(2)}×`}
            tooltip="Biên độ vung lắc tối đa của Part (0 = đứng yên .. 2.5 = rộng)"
            warm
            onChange={(v) => updatePhysicsScale('amplitude', v)}
          />
        </div>

        {/* Per-part WebGL Mesh Grid Density */}
        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7A746C]">
              Lưới WebGL Mesh
            </span>
            <span className="text-[9.5px] font-mono text-[#7A746C]">
              {selectedPart.meshCols || 14}×{selectedPart.meshRows || 14} ô
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <CompactSlider
              label="Cột (Cols)"
              value={selectedPart.meshCols || 14}
              min={6}
              max={32}
              step={2}
              defaultValue={14}
              display={`${selectedPart.meshCols || 14}`}
              tooltip="Số cột lưới chia ngang của Part (nhiều hơn = uốn cong mịn hơn)"
              onChange={(v) => onUpdatePart?.(selectedPart.id, { meshCols: Math.round(v) })}
            />
            <CompactSlider
              label="Hàng (Rows)"
              value={selectedPart.meshRows || 14}
              min={6}
              max={32}
              step={2}
              defaultValue={14}
              display={`${selectedPart.meshRows || 14}`}
              tooltip="Số hàng lưới chia dọc của Part (tăng lên 20–28 cho tóc dài/váy)"
              onChange={(v) => onUpdatePart?.(selectedPart.id, { meshRows: Math.round(v) })}
            />
          </div>
          <p className="text-[9.5px] text-[#7A746C] leading-snug">
            Bật nút <strong>Mesh</strong> trên sân khấu hoặc rê vào Part để xem lưới tam giác thực tế.
          </p>
        </div>

        {/* Render & Compositing */}
        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-2">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#7A746C]">
            Compositing &amp; Depth
          </span>

          <CompactSlider
            label="Opacity"
            value={selectedPart.opacity}
            min={0}
            max={1}
            step={0.01}
            display={`${Math.round(selectedPart.opacity * 100)}%`}
            tooltip="Độ mờ đục của Part (0–100%)"
            onChange={(v) => onUpdatePart?.(selectedPart.id, { opacity: v })}
          />

          <CompactSlider
            label="Depth (2.5D)"
            value={selectedPart.depth}
            min={-1}
            max={1}
            step={0.02}
            display={selectedPart.depth.toFixed(2)}
            tooltip="Độ sâu thị sai 2.5D (-1 nền sau .. +1 tiền cảnh)"
            onChange={(v) => onUpdatePart?.(selectedPart.id, { depth: v })}
          />

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <label className="space-y-0.5" title="Thứ tự vẽ Z-Index (lớn hơn nằm phía trên)">
              <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-[#7A746C]">
                Z-Index
              </span>
              <input
                type="number"
                step={1}
                value={selectedPart.zIndex}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!Number.isNaN(v)) onUpdatePart?.(selectedPart.id, { zIndex: v });
                }}
                className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 font-mono text-[11px] text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
              />
            </label>

            <label className="space-y-0.5" title="Chế độ hoà trộn màu khi render Part">
              <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-[#7A746C]">
                Blend Mode
              </span>
              <select
                value={currentBlend}
                onChange={(e) =>
                  onUpdatePart?.(selectedPart.id, { blendMode: e.target.value as PartBlendMode })
                }
                className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 py-1 text-[11px] text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
              >
                {BLEND_MODES.map((m) => (
                  <option key={m.id} value={m.id} title={m.tip}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-[#E4DFD5]/70">
            <span
              className="text-[10.5px] text-[#7A746C]"
              title="Màu nhuộm Tint phủ lên Part (#ffffff = không đổi)"
            >
              Tint Color
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={selectedPart.tint ?? '#ffffff'}
                onChange={(e) => onUpdatePart?.(selectedPart.id, { tint: e.target.value })}
                title="Chọn màu nhuộm cho Part"
                className="w-6 h-5 rounded border border-[#E4DFD5] bg-white cursor-pointer p-0"
              />
              <span className="font-mono text-[10px] text-[#1A1917] uppercase w-14">
                {selectedPart.tint ?? 'None'}
              </span>
              {selectedPart.tint && (
                <button
                  type="button"
                  onClick={() => onUpdatePart?.(selectedPart.id, { tint: undefined })}
                  title="Xoá màu Tint"
                  className="p-1 rounded border border-[#E4DFD5] bg-[#FAF8F4] text-[#7A746C] hover:text-[#1A1917] cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderPinTab = () => {
    const LANDMARK_BADGES: Array<{ label: string; color: string }> = [
      { label: 'Cổ/Đầu', color: '#e85d2a' },
      { label: 'Tâm đầu', color: '#254edb' },
      { label: 'Mắt trái', color: '#0d9488' },
      { label: 'Mắt phải', color: '#0d9488' },
      { label: 'Miệng', color: '#d97706' },
      { label: 'Tóc trái', color: '#4f46e5' },
      { label: 'Tóc phải', color: '#4f46e5' },
      { label: 'Ngực', color: '#be123c' },
      { label: 'Eo (Hip)', color: '#9333ea' },
    ];

    const landmarkCard = onToggleEditLandmarks ? (
      <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-1.5">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7A746C]">
            Khớp gốc (9 Landmarks)
          </span>
          <div className="flex items-center gap-1">
            {onAutoCalibrateLandmarks && (
              <button
                type="button"
                onClick={onAutoCalibrateLandmarks}
                title="Tự động căn lại toàn bộ 9 khớp gốc (gồm Eo/Ngực/Mắt/Miệng/Tóc) theo biên alpha thực tế"
                className="h-6 inline-flex items-center gap-1 rounded-md border border-[#254EDB]/35 bg-[#EEF2FD] px-1.5 text-[10px] font-semibold text-[#254EDB] hover:bg-[#254EDB] hover:text-white transition cursor-pointer"
              >
                <Sparkles className="w-2.5 h-2.5 shrink-0" />
                <span>Tự căn</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleEditLandmarks}
              title="Bật để hiện toàn bộ 9 điểm Khớp gốc (gồm Khớp Eo) trên nhân vật và kéo chỉnh trực tiếp"
              className={`h-6 inline-flex items-center gap-1 rounded-md px-2 text-[10.5px] font-semibold transition cursor-pointer ${
                editLandmarks
                  ? 'bg-[#E85D2A] text-white'
                  : 'border border-[#DFD9CE] bg-[#FAF8F4] text-[#1A1917] hover:border-[#E85D2A]'
              }`}
            >
              <Crosshair className="w-3 h-3 shrink-0" />
              <span>{editLandmarks ? 'Đang hiện 9' : 'Chỉnh 9 Khớp'}</span>
            </button>
          </div>
        </div>
        {editLandmarks && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {LANDMARK_BADGES.map((b) => (
              <span
                key={b.label}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-medium bg-[#FAF8F4] border border-[#E4DFD5] text-[#4C4843]"
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
                {b.label}
              </span>
            ))}
          </div>
        )}
      </div>
    ) : null;

    const pinToolbar = (
      <div className="space-y-2">
        {landmarkCard}
        {rigSavedAt !== null && (
          <div className="flex items-center justify-between px-1 text-[10px]">
            <span className="text-[#7A746C] font-medium">Trạng thái Rig</span>
            <span
              title={`Đã tự động lưu Rig cục bộ lúc ${new Date(rigSavedAt).toLocaleTimeString()}`}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 border border-emerald-500/30 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-700"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Đã lưu {new Date(rigSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          {onTogglePlacingRigPin && (
            <button
              type="button"
              onClick={onTogglePlacingRigPin}
              title={
                selectedPin
                  ? 'Nối thêm khớp xương con vào khớp đang chọn (bấm Esc để dừng)'
                  : 'Đặt khớp xương gốc mới lên sân khấu (click liên tiếp để nối chuỗi)'
              }
              className={`flex-1 h-7 inline-flex items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition cursor-pointer ${
                placingRigPin
                  ? 'bg-[#E85D2A] text-white'
                  : 'bg-[#254EDB] hover:bg-[#1D40BC] text-white'
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {placingRigPin
                  ? 'Đang nối xương...'
                  : selectedPin
                    ? 'Nối xương con'
                    : 'Đặt xương gốc'}
              </span>
            </button>
          )}
          {onTogglePlacingRigPin && selectedPin && onSelectPin && (
            <button
              type="button"
              onClick={() => {
                onSelectPin('');
                if (!placingRigPin) onTogglePlacingRigPin();
              }}
              title="Bắt đầu một chuỗi xương gốc mới độc lập"
              className="h-7 px-2 inline-flex items-center justify-center rounded-lg border border-[#DFD9CE] bg-white text-[10.5px] font-medium text-[#5C5750] hover:text-[#1A1917] hover:border-[#254EDB]/40 transition cursor-pointer shrink-0"
            >
              + Gốc mới
            </button>
          )}
          {onToggleShowRigPins && (
            <button
              type="button"
              onClick={onToggleShowRigPins}
              title={showRigPins ? 'Ẩn các điểm Rig Pin trên sân khấu' : 'Hiện các điểm Rig Pin trên sân khấu'}
              className={`h-7 px-2 inline-flex items-center justify-center gap-1 rounded-lg border text-[11px] font-medium transition cursor-pointer shrink-0 ${
                showRigPins
                  ? 'border-[#254EDB]/40 bg-[#EEF2FD] text-[#254EDB]'
                  : 'border-[#DFD9CE] bg-white text-[#6D675F] hover:text-[#1A1917]'
              }`}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>{showRigPins ? 'Hiện' : 'Ẩn'}</span>
            </button>
          )}
        </div>
        {onSmartAutoRigBones && (
          <button
            type="button"
            onClick={onSmartAutoRigBones}
            title="Tự động quét tay, đuôi, cánh, tai, ruy-băng, áo choàng chưa có xương và tạo chuỗi xương FK 2–3 khớp"
            className="w-full h-7 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/18 px-2 text-[10.5px] font-semibold text-emerald-700 transition cursor-pointer"
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>Tự tạo Xương thông minh (Tay / Đuôi / Phụ kiện)</span>
          </button>
        )}
        {onChangeRigPinDragMode && pins.length > 0 && (
          <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[#E4DFD5]/70">
            <span className="text-[10px] font-medium text-[#7A746C] shrink-0">Kéo khớp:</span>
            <div className="inline-flex rounded-md bg-[#F5F2EB] border border-[#E4DFD5] p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => onChangeRigPinDragMode('pose')}
                title="Kéo khớp trên sân khấu để xoay xương / diễn hoạt"
                className={`px-2 py-0.5 rounded font-medium transition cursor-pointer ${
                  rigPinDragMode === 'pose'
                    ? 'bg-white text-[#254EDB] shadow-xs'
                    : 'text-[#6D675F] hover:text-[#1A1917]'
                }`}
              >
                Diễn hoạt
              </button>
              <button
                type="button"
                onClick={() => onChangeRigPinDragMode('move')}
                title="Kéo bất kỳ khớp nào trên sân khấu để dời vị trí neo gốc (X, Y)"
                className={`px-2 py-0.5 rounded font-medium transition cursor-pointer ${
                  rigPinDragMode === 'move'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-[#6D675F] hover:text-[#1A1917]'
                }`}
              >
                Dời vị trí (X/Y)
              </button>
            </div>
          </div>
        )}
        {onChangeRigTargetPartId && sortedParts.length > 0 && (
          <div className="flex items-center gap-1.5 pt-1 border-t border-[#E4DFD5]/70">
            <span className="text-[10px] font-medium text-[#7A746C] shrink-0">Đặt vào:</span>
            <select
              value={rigTargetPartId}
              onChange={(e) => onChangeRigTargetPartId(e.target.value)}
              title="Chọn trước bộ phận sẽ gắn xương khi click lên sân khấu (hữu ích cho lớp nằm phía sau)"
              className="flex-1 min-w-0 h-6 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 text-[10.5px] text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
            >
              <option value="auto">Tự nhận theo điểm click</option>
              <option value="all">Tất cả bộ phận</option>
              {sortedParts.map((part) => (
                <option key={part.id} value={part.id}>
                  {getPartDisplayName(part)} (z:{part.zIndex})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    );

    if (!selectedPin) {
      return (
        <div className="space-y-2">
          {pinToolbar}
          {pins.length > 0 && onSelectPin && (
            <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-1">
              <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-[#7A746C]">
                Chọn nhanh Pin ({pins.length})
              </span>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) onSelectPin(e.target.value);
                }}
                className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-[11px] text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
              >
                <option value="">-- Chọn Custom Pin ({pins.length}) --</option>
                {pins.map((pin) => (
                  <option key={pin.id} value={pin.id}>
                    {pin.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="rounded-lg border border-dashed border-[#E4DFD5] bg-white p-3 text-center text-[11px] text-[#7A746C]">
            {pins.length === 0
              ? 'Chưa có Part Pin nào — bấm "Đặt Pin mới" rồi click lên bộ phận'
              : 'Chọn 1 Pin để tinh chỉnh bán kính, lò xo và độ lệch'}
          </div>
        </div>
      );
    }

    const boundPartId = selectedPin.partIds.length === 1 ? selectedPin.partIds[0] : '';
    const pinTree = buildPinTreeList(pins);
    const validParents = pins.filter((p) => !isDescendantPin(pins, selectedPin.id, p.id));

    return (
      <div className="space-y-2.5">
        {pinToolbar}
        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-1.5">
            {pins.length > 1 && onSelectPin ? (
              <select
                value={selectedPin.id}
                onChange={(e) => onSelectPin(e.target.value)}
                title="Chuyển sang khớp xương khác"
                className="flex-1 min-w-0 h-7 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 text-[11.5px] font-semibold text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
              >
                {pinTree.map(({ pin, depth }) => (
                  <option key={pin.id} value={pin.id}>
                    {depth > 0 ? `${'  '.repeat(depth)}↳ ${pin.name}` : `● ${pin.name}`}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-[11.5px] font-semibold text-[#1A1917] truncate flex-1">
                {selectedPin.name}
              </span>
            )}
            <div className="flex items-center gap-1 shrink-0">
              {onMirrorDuplicatePin && (
                <button
                  type="button"
                  onClick={() => onMirrorDuplicatePin(selectedPin.id)}
                  title="Nhân bản Pin đối xứng Trái ↔ Phải"
                  className="h-6 w-6 inline-flex items-center justify-center rounded border border-[#E4DFD5] bg-[#FAF8F4] text-[#5C5750] hover:text-[#254EDB] hover:border-[#254EDB]/40 transition cursor-pointer"
                >
                  <FlipHorizontal2 className="w-3 h-3" />
                </button>
              )}
              {onDeletePin && (
                <button
                  type="button"
                  onClick={() => onDeletePin(selectedPin.id)}
                  title="Xóa Pin này"
                  className="h-6 w-6 inline-flex items-center justify-center rounded border border-[#E4DFD5] bg-[#FAF8F4] text-[#5C5750] hover:text-[#DC2626] hover:border-[#DC2626]/40 transition cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-medium text-[#7A746C] shrink-0">Xương cha:</span>
            <select
              value={selectedPin.parentPinId ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                onUpdatePin?.(selectedPin.id, { parentPinId: v || undefined });
              }}
              title="Nối khớp này làm xương con của khớp khác (FK xoay theo chuỗi)"
              className="flex-1 min-w-0 h-6 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 text-[10.5px] text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
            >
              <option value="">(Khớp gốc — không có cha)</option>
              {validParents.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-medium text-[#7A746C] shrink-0">Gắn Part:</span>
            <select
              value={boundPartId}
              onChange={(e) => {
                const v = e.target.value;
                onUpdatePin?.(selectedPin.id, { partIds: v ? [v] : [] });
              }}
              title="Chọn bộ phận chịu ảnh hưởng của Pin này (hoặc Tất cả bộ phận)"
              className="flex-1 min-w-0 h-6 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 text-[10.5px] text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
            >
              <option value="">Tất cả bộ phận</option>
              {sortedParts.map((part) => (
                <option key={part.id} value={part.id}>
                  {getPartDisplayName(part)} (z:{part.zIndex})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7A746C]">
              Điều chỉnh Xương
            </span>
            <div className="flex items-center gap-1">
              {(Math.abs(selectedPin.dx) > 0.001 ||
                Math.abs(selectedPin.dy) > 0.001 ||
                Math.abs(selectedPin.rotDeg) > 0.1) && (
                <button
                  type="button"
                  onClick={() => onUpdatePin?.(selectedPin.id, { dx: 0, dy: 0, rotDeg: 0 })}
                  title="Đưa khớp này về 0°"
                  className="h-5 inline-flex items-center gap-1 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 text-[10px] font-medium text-[#5C5750] hover:text-[#1A1917] cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Về gốc</span>
                </button>
              )}
              {onResetPinChain && collectPinChainIds(pins, selectedPin.id).length > 1 && (
                <button
                  type="button"
                  onClick={() => onResetPinChain(selectedPin.id)}
                  title="Đưa toàn bộ các khớp trong chuỗi xương này về 0°"
                  className="h-5 inline-flex items-center gap-1 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 text-[10px] font-medium text-[#5C5750] hover:text-[#254EDB] cursor-pointer"
                >
                  <span>Reset chuỗi</span>
                </button>
              )}
            </div>
          </div>

          {(onKeyPinToTimeline || onKeyPinChainToTimeline) && (() => {
            const chainLen = collectPinChainIds(pins, selectedPin.id).length;
            return (
              <div className="flex items-center gap-1.5">
                {onKeyPinToTimeline && (
                  <button
                    type="button"
                    onClick={() => onKeyPinToTimeline(selectedPin)}
                    title="Chèn Clip diễn hoạt khớp này tại Playhead hiện tại trên Timeline"
                    className="flex-1 h-7 inline-flex items-center justify-center gap-1 rounded-lg border border-[#7C3AED]/35 bg-[#F5F3FF] hover:bg-[#EDE9FE] px-2 text-[10.5px] font-semibold text-[#6D28D9] transition cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span>+ Key khớp</span>
                  </button>
                )}
                {onKeyPinChainToTimeline && chainLen > 1 && (
                  <button
                    type="button"
                    onClick={() => onKeyPinChainToTimeline(selectedPin.id)}
                    title={`Gói toàn bộ chuỗi ${chainLen} khớp vào 1 Clip duy nhất tại Playhead`}
                    className="flex-1 h-7 inline-flex items-center justify-center gap-1 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] px-2 text-[10.5px] font-semibold text-white transition cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span>+ Key chuỗi ({chainLen})</span>
                  </button>
                )}
              </div>
            );
          })()}

          <CompactSlider
            label="Vùng kéo"
            value={selectedPin.radius}
            min={0.05}
            max={0.5}
            step={0.01}
            display={`${Math.round(selectedPin.radius * 100)}%`}
            tooltip="Độ rộng vùng bộ phận bị kéo theo quanh Pin (hiển thị bằng vòng nét đứt trên sân khấu)"
            onChange={(v) => onUpdatePin?.(selectedPin.id, { radius: v })}
          />

          <CompactSlider
            label="Độ nảy lò xo"
            value={selectedPin.spring ?? 0}
            min={0}
            max={1}
            step={0.02}
            display={`${Math.round((selectedPin.spring ?? 0) * 100)}%`}
            tooltip="Độ nảy quán tính mềm tự động khi nhân vật chuyển động (0% = cứng)"
            warm
            onChange={(v) => onUpdatePin?.(selectedPin.id, { spring: v })}
          />

          <CompactSlider
            label="Xoay khớp (FK)"
            value={selectedPin.rotDeg}
            min={-90}
            max={90}
            step={0.5}
            defaultValue={0}
            display={`${selectedPin.rotDeg.toFixed(1)}°`}
            tooltip="Xoay khớp cục bộ (-90° đến +90°). Các xương con phía dưới sẽ tự xoay theo!"
            onChange={(v) => onUpdatePin?.(selectedPin.id, { rotDeg: v })}
          />

          <div className="pt-1 border-t border-[#E4DFD5]/70">
            <button
              type="button"
              onClick={() => setShowAdvancedPinCoords((v) => !v)}
              className="w-full flex items-center justify-between text-[10px] font-medium text-[#7A746C] hover:text-[#1A1917] cursor-pointer py-0.5"
            >
              <span>Tọa độ số (nâng cao)</span>
              <span>{showAdvancedPinCoords ? '▾' : '▸'}</span>
            </button>
            {showAdvancedPinCoords && (
              <div className="mt-1.5 space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <CompactSlider
                    label="Gốc X"
                    value={selectedPin.x}
                    min={0}
                    max={1}
                    step={0.005}
                    display={selectedPin.x.toFixed(3)}
                    tooltip="Vị trí neo X trên nhân vật (hoặc giữ Alt + kéo chấm Pin trên sân khấu)"
                    onChange={(v) => onUpdatePin?.(selectedPin.id, { x: v })}
                  />
                  <CompactSlider
                    label="Gốc Y"
                    value={selectedPin.y}
                    min={0}
                    max={1}
                    step={0.005}
                    display={selectedPin.y.toFixed(3)}
                    tooltip="Vị trí neo Y trên nhân vật (hoặc giữ Alt + kéo chấm Pin trên sân khấu)"
                    onChange={(v) => onUpdatePin?.(selectedPin.id, { y: v })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <CompactSlider
                    label="Kéo dX"
                    value={selectedPin.dx}
                    min={-0.25}
                    max={0.25}
                    step={0.002}
                    display={selectedPin.dx.toFixed(3)}
                    tooltip="Độ kéo lệch ngang (kéo trực tiếp chấm Pin trên sân khấu cho nhanh)"
                    onChange={(v) => onUpdatePin?.(selectedPin.id, { dx: v })}
                  />
                  <CompactSlider
                    label="Kéo dY"
                    value={selectedPin.dy}
                    min={-0.25}
                    max={0.25}
                    step={0.002}
                    display={selectedPin.dy.toFixed(3)}
                    tooltip="Độ kéo lệch dọc (kéo trực tiếp chấm Pin trên sân khấu cho nhanh)"
                    onChange={(v) => onUpdatePin?.(selectedPin.id, { dy: v })}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderAudioTab = () => {
    const volPct = Math.round(audioConfig.volume * 100);

    return (
      <div className="space-y-2.5">
        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11.5px] font-semibold text-[#1A1917] truncate">
              {audioName ?? 'Chưa nạp Audio'}
            </div>
            <div className="text-[9.5px] font-mono text-[#7A746C]">
              Duration: {audioDurationSec > 0 ? `${audioDurationSec.toFixed(2)}s` : '—'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onUpdateAudioConfig?.({ muted: !audioConfig.muted })}
            title={audioConfig.muted ? 'Bỏ tắt tiếng Audio' : 'Tắt tiếng Audio'}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold transition cursor-pointer ${
              audioConfig.muted
                ? 'bg-[#E85D2A] text-white border-[#E85D2A]'
                : 'bg-[#FAF8F4] text-[#1A1917] border-[#E4DFD5] hover:border-[#254EDB]/50'
            }`}
          >
            {audioConfig.muted ? (
              <>
                <VolumeX className="w-3 h-3" />
                Muted
              </>
            ) : (
              <>
                <Volume2 className="w-3 h-3" />
                Active
              </>
            )}
          </button>
        </div>

        <div className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-2">
          <CompactSlider
            label="Volume"
            value={audioConfig.volume}
            min={0}
            max={2}
            step={0.01}
            display={`${volPct}%`}
            tooltip="Âm lượng phát lại (0–200%, 100% = mặc định)"
            onChange={(v) => onUpdateAudioConfig?.({ volume: v })}
          />

          <CompactSlider
            label="Fade In"
            value={audioConfig.fadeInSec}
            min={0}
            max={5}
            step={0.05}
            display={`${audioConfig.fadeInSec.toFixed(2)}s`}
            tooltip="Thời gian tăng dần âm lượng đầu đoạn (0–5s)"
            onChange={(v) => onUpdateAudioConfig?.({ fadeInSec: v })}
          />

          <CompactSlider
            label="Fade Out"
            value={audioConfig.fadeOutSec}
            min={0}
            max={5}
            step={0.05}
            display={`${audioConfig.fadeOutSec.toFixed(2)}s`}
            tooltip="Thời gian nhỏ dần âm lượng cuối đoạn (0–5s)"
            onChange={(v) => onUpdateAudioConfig?.({ fadeOutSec: v })}
          />

          <div
            className="flex items-center justify-between gap-2 pt-1 border-t border-[#E4DFD5]/70"
            title="Điểm bắt đầu phát Audio trên Timeline (giây)"
          >
            <span className="text-[10.5px] text-[#7A746C]">Start Offset (s)</span>
            <input
              type="number"
              min={0}
              step={0.05}
              value={Number(audioConfig.startSec.toFixed(2))}
              onChange={(e) => {
                const parsed = parseFloat(e.target.value);
                if (!Number.isNaN(parsed)) {
                  onUpdateAudioConfig?.({ startSec: Math.max(0, parsed) });
                }
              }}
              className="w-20 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-0.5 text-right font-mono text-[11px] text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={!audioName || !onReopenAudioTrim}
          onClick={() => onReopenAudioTrim?.()}
          title="Mở lại hộp thoại cắt sóng âm Audio Trim"
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1A1917] hover:border-[#254EDB] hover:text-[#254EDB] disabled:opacity-45 disabled:pointer-events-none transition cursor-pointer"
        >
          <Scissors className="w-3.5 h-3.5" />
          Cắt lại sóng âm
        </button>
      </div>
    );
  };

  return (
    <aside
      className={`flex flex-col bg-[#FAF8F4] text-[#1A1917] border-l border-[#E4DFD5] overflow-hidden ${className}`}
    >
      {/* Header + 4 context pills */}
      <div className="shrink-0 px-2.5 py-2 border-b border-[#E4DFD5] bg-white space-y-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#254EDB]" />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#1A1917]">
              Deep Inspector
            </h2>
          </div>
          <span className="text-[9.5px] font-mono uppercase text-[#7A746C]">
            {activeContext}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1">
          {contextPills.map((pill) => {
            const active = activeContext === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                title={pill.tip}
                onClick={() => setActiveContext(pill.id)}
                className={`relative inline-flex items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#254EDB] text-white border-[#254EDB]'
                    : 'bg-[#FAF8F4] text-[#7A746C] border-[#E4DFD5] hover:text-[#1A1917]'
                }`}
              >
                {pill.icon}
                <span>{pill.label}</span>
                {pill.hasTarget && !active && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#254EDB] shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto atelier-scroll p-2.5">
        {activeContext === 'clip' && renderClipTab()}
        {activeContext === 'part' && renderPartTab()}
        {activeContext === 'pin' && renderPinTab()}
        {activeContext === 'audio' && renderAudioTab()}
      </div>
    </aside>
  );
};

export default DeepInspectorPanel;
