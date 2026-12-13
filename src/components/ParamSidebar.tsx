import React, { useRef, useState } from 'react';
import {
  RotateCcw,
  Sliders,
  Wind,
  Smile,
  X,
  GripVertical,
  ChevronDown,
  ChevronRight,
  Link2,
  Unlink2,
  Sparkles,
  Camera,
  Activity,
  Search,
  Plus,
  FlipHorizontal2,
  Copy,
  ClipboardPaste,
  Crosshair,
  Bookmark,
  Wrench,
  Layers,
  Eye,
  EyeOff,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_POST_FX,
  type EmotionStickerKind,
  type OnionSkinConfig,
  type PostFxSettings,
  type ReferenceBgConfig,
  type RigParams,
  type SocketSticker,
  type SteppedTimingMode,
} from '../types/rig';
import { useI18n } from '../i18n/I18nContext';
import { DEFAULT_RIG_PARAMS } from '../engine/presets';
import { PARAM_META } from '../engine/timelineEngine';
import type { CustomExpressionSlot } from '../utils/poseAndExpressionUtils';
import type { SmartLinkRule } from '../utils/smartLinks';
import { XYJoystickPad } from './XYJoystickPad';
import { Tip } from './ui/Tip';

interface ParamSidebarProps {
  params: RigParams;
  liveParams: RigParams;
  onParamChange: <K extends keyof RigParams>(key: K, value: RigParams[K]) => void;
  onParamDragStart?: (key: keyof RigParams) => void;
  onParamDragEnd?: (key: keyof RigParams) => void;
  onResetParams: () => void;
  className?: string;
  onClose?: () => void;
  activeClipBadge?: {
    label: string;
    color: string;
    rangeText: string;
    boundKeys: Set<keyof RigParams>;
  } | null;
  preferManualReadout?: boolean;
  enableDragToTimeline?: boolean;
  showCameraSection?: boolean;
  onToggleBindParam?: (key: keyof RigParams) => void;
  animatedParamKeys?: Set<keyof RigParams>;
  onQuickKeyParam?: (key: keyof RigParams) => void;
  customExpressions?: CustomExpressionSlot[];
  onApplyCustomExpression?: (slot: number) => void;
  onSaveCustomExpression?: (slot: number) => void;
  onClearCustomExpression?: (slot: number) => void;
  onMirrorPose?: () => void;
  onCopyPose?: () => void;
  onPastePose?: () => void;
  smartLinks?: SmartLinkRule[];
  onChangeSmartLinks?: (next: SmartLinkRule[]) => void;
  postFx?: PostFxSettings;
  onChangePostFx?: (next: PostFxSettings) => void;
  onionSkin?: OnionSkinConfig;
  onChangeOnionSkin?: (next: OnionSkinConfig) => void;
  referenceBg?: ReferenceBgConfig | null;
  onLoadReferenceBg?: (file: File) => void;
  onChangeReferenceBg?: (patch: Partial<ReferenceBgConfig>) => void;
  onClearReferenceBg?: () => void;
  stickers?: SocketSticker[];
  onAddSticker?: (kind: EmotionStickerKind) => void;
  onUpdateSticker?: (id: string, patch: Partial<SocketSticker>) => void;
  onRemoveSticker?: (id: string) => void;
}

type SidebarMode = 'params' | 'tools';
type InspectorTab = 'face' | 'physics' | 'all';
type ParamFilterMode = 'all' | 'clip' | 'modified';

interface FaderRowProps {
  paramKey: keyof RigParams;
  label: string;
  paramCode: string;
  value: number;
  liveValue?: number;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  warm?: boolean;
  boundInClip?: boolean;
  clipColor?: string;
  showBindToggle?: boolean;
  draggableToTimeline?: boolean;
  isAnimatedNow?: boolean;
  filterQuery?: string;
  filterMode?: ParamFilterMode;
  onToggleBind?: () => void;
  onQuickKey?: () => void;
  onDragStartParam?: () => void;
  onDragEndParam?: () => void;
  onChange: (val: number) => void;
}

const FaderRow: React.FC<FaderRowProps> = ({
  paramKey,
  label,
  paramCode,
  value,
  liveValue,
  min,
  max,
  step,
  decimals = 2,
  warm = false,
  boundInClip = false,
  clipColor = '#254EDB',
  showBindToggle = false,
  draggableToTimeline = false,
  isAnimatedNow = false,
  filterQuery = '',
  filterMode = 'all',
  onToggleBind,
  onQuickKey,
  onDragStartParam,
  onDragEndParam,
  onChange,
}) => {
  const draggingRef = React.useRef(false);
  const startSliderDrag = () => {
    if (draggingRef.current) return;
    draggingRef.current = true;
    onDragStartParam?.();
    const finish = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      onDragEndParam?.();
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
    };
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
  };
  const defaultVal = DEFAULT_RIG_PARAMS[paramKey] ?? 0;
  const isModified = Math.abs(value - defaultVal) > 0.005;
  if (filterMode === 'clip' && !boundInClip && !isAnimatedNow) return null;
  if (filterMode === 'modified' && !isModified) return null;
  if (filterQuery) {
    const q = filterQuery.toLowerCase();
    if (
      !label.toLowerCase().includes(q) &&
      !paramCode.toLowerCase().includes(q) &&
      !paramKey.toLowerCase().includes(q)
    ) {
      return null;
    }
  }

  const displayVal = liveValue !== undefined ? liveValue : value;
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const hasCenterZero = min < 0 && max > 0;
  const zeroPct = hasCenterZero ? ((0 - min) / (max - min)) * 100 : 0;
  const fillColor = warm ? '#E85D2A' : 'var(--kr-accent)';

  const trackBg = hasCenterZero
    ? `linear-gradient(to right, var(--kr-border) 0%, var(--kr-border) ${Math.min(zeroPct, pct)}%, ${fillColor} ${Math.min(
        zeroPct,
        pct
      )}%, ${fillColor} ${Math.max(zeroPct, pct)}%, var(--kr-border) ${Math.max(zeroPct, pct)}%, var(--kr-border) 100%)`
    : `linear-gradient(to right, ${fillColor} 0%, ${fillColor} ${pct}%, var(--kr-border) ${pct}%, var(--kr-border) 100%)`;

  const resetOne = () => onChange(defaultVal);
  const handleDoubleClickRow = () => {
    if (draggableToTimeline && onQuickKey) {
      onQuickKey();
      return;
    }
    resetOne();
  };

  return (
    <div className="py-1">
      <div
        draggable={draggableToTimeline}
        onDoubleClick={handleDoubleClickRow}
        title={
          draggableToTimeline
            ? 'Kéo thanh trượt để xem trước · Double-click hoặc kéo xuống Track để nhập'
            : 'Double-click để đặt lại mặc định'
        }
        onDragStart={(e) => {
          if (!draggableToTimeline) return;
          e.dataTransfer.setData('application/x-komarig-param', paramKey);
          e.dataTransfer.setData('text/plain', paramKey);
          e.dataTransfer.effectAllowed = 'copy';
        }}
        className={`flex items-center justify-between mb-0.5 rounded ${
          draggableToTimeline ? 'cursor-grab active:cursor-grabbing hover:bg-[#F3F6FE] px-0.5 -mx-0.5' : ''
        }`}
      >
        <div className="flex items-center gap-1 min-w-0">
          {draggableToTimeline && <GripVertical className="w-3 h-3 text-[#B5AEA2] shrink-0" />}
          {isAnimatedNow && (
            <span
              title="Đang hoạt động tại playhead"
              className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0"
            />
          )}
          {showBindToggle && (
            <Tip text={boundInClip ? 'Gỡ khỏi clip' : 'Gắn vào clip'}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleBind?.();
                }}
                style={boundInClip ? { backgroundColor: clipColor } : undefined}
                className={`w-3.5 h-3.5 rounded flex items-center justify-center text-[9px] font-bold transition cursor-pointer shrink-0 ${
                  boundInClip
                    ? 'text-white'
                    : 'border border-[#D5CFC3] bg-white text-[#8C867C] hover:border-[#254EDB] hover:text-[#254EDB]'
                }`}
              >
                {boundInClip ? '✓' : '+'}
              </button>
            </Tip>
          )}
          <span className="text-[11.5px] font-medium text-[#2A2825] truncate">{label}</span>
          <span className="text-[9px] font-mono-num text-[#9B958B] truncate">{paramCode}</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={Number(displayVal.toFixed(decimals))}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (!Number.isNaN(parsed)) {
                onChange(Math.max(min, Math.min(max, parsed)));
              }
            }}
            className="font-mono-num text-[10.5px] font-medium text-[#1A1917] bg-[#F2EFE8] border border-[#E4DFD5] focus:border-[#254EDB] focus:bg-white rounded px-1 py-0.5 w-[60px] text-right focus:outline-none"
          />
          {draggableToTimeline && onQuickKey && (
            <Tip text="Key nhanh tham số này vào Timeline tại playhead">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickKey();
                }}
                className="p-0.5 rounded border border-[#E4DFD5] bg-white text-[#7A746B] hover:text-[#254EDB] hover:border-[#254EDB]/40 transition cursor-pointer"
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
            </Tip>
          )}
        </div>
      </div>
      <div className="relative flex items-center">
        {hasCenterZero && (
          <div
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 w-[1px] h-2.5 bg-[#B8B1A5]"
            style={{ left: `${zeroPct}%` }}
          />
        )}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onPointerDown={(e) => {
            if (e.shiftKey) e.currentTarget.dataset.shift = '1';
            else delete e.currentTarget.dataset.shift;
            startSliderDrag();
          }}
          onPointerMove={(e) => {
            if (e.buttons) {
              if (e.shiftKey) e.currentTarget.dataset.shift = '1';
              else delete e.currentTarget.dataset.shift;
            }
          }}
          onDoubleClick={handleDoubleClickRow}
          title={
            draggableToTimeline
              ? 'Kéo để xem trước · Giữ Shift để kéo mịn · Double-click để nhập vào Track'
              : 'Kéo để chỉnh · Giữ Shift để kéo mịn · Double-click để đặt lại'
          }
          onChange={(e) => {
            const nextVal = parseFloat(e.target.value);
            if (e.currentTarget.dataset.shift === '1') {
              const fine = value + (nextVal - value) * 0.25;
              onChange(Math.max(min, Math.min(max, Number(fine.toFixed(3)))));
            } else {
              onChange(nextVal);
            }
          }}
          className={`atelier-slider ${warm ? 'atelier-slider-warm' : ''}`}
          style={{ background: trackBg }}
        />
      </div>
    </div>
  );
};

interface SectionCardProps {
  id: string;
  title: string;
  colorClass: string;
  icon: React.ReactNode;
  rightBadge?: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const SectionCard: React.FC<SectionCardProps> = ({
  title,
  colorClass,
  icon,
  rightBadge,
  open,
  onToggle,
  children,
}) => (
  <section className="rounded-xl border border-[#E5E0D6] bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(26,25,23,0.03)]">
    <div
      onClick={onToggle}
      className={`flex items-center justify-between cursor-pointer select-none ${open ? 'mb-1.5 pb-1.5 border-b border-[#F1EDE5]' : ''}`}
    >
      <h3 className={`text-[10.5px] font-semibold uppercase tracking-wider flex items-center gap-1.5 ${colorClass}`}>
        {open ? <ChevronDown className="w-3 h-3 opacity-70" /> : <ChevronRight className="w-3 h-3 opacity-70" />}
        {icon}
        <span>{title}</span>
      </h3>
      {rightBadge && <div onClick={(e) => e.stopPropagation()}>{rightBadge}</div>}
    </div>
    {open && <div>{children}</div>}
  </section>
);

const ACCORDION_KEY = 'komarig_param_sections_v2';

function loadSections(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(ACCORDION_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    head: true,
    face: true,
    facialExt: false,
    hip: true,
    physics: true,
    camera: false,
  };
}

export const ParamSidebar: React.FC<ParamSidebarProps> = ({
  params,
  liveParams,
  onParamChange,
  onParamDragStart,
  onParamDragEnd,
  onResetParams,
  className,
  onClose,
  activeClipBadge = null,
  preferManualReadout = false,
  enableDragToTimeline = false,
  showCameraSection = false,
  onToggleBindParam,
  animatedParamKeys,
  onQuickKeyParam,
  customExpressions,
  onApplyCustomExpression,
  onSaveCustomExpression,
  onClearCustomExpression,
  onMirrorPose,
  onCopyPose,
  onPastePose,
  smartLinks,
  onChangeSmartLinks,
  postFx,
  onChangePostFx,
  onionSkin,
  onChangeOnionSkin,
  referenceBg,
  onLoadReferenceBg,
  onChangeReferenceBg,
  onClearReferenceBg,
  stickers,
  onAddSticker,
  onUpdateSticker,
  onRemoveSticker,
}) => {
  const refBgInputRef = useRef<HTMLInputElement>(null);
  const activeFx = postFx ?? DEFAULT_POST_FX;
  const activeFxCount =
    (activeFx.castShadow ? 1 : 0) +
    (activeFx.rimLight > 0.01 ? 1 : 0) +
    (activeFx.lineBoil > 0.01 ? 1 : 0) +
    (activeFx.chromatic > 0.01 ? 1 : 0) +
    (activeFx.impactFrame > 0.01 ? 1 : 0) +
    (activeFx.bloom > 0.01 ? 1 : 0);
  const isFxDefault =
    !activeFx.castShadow &&
    activeFx.steppedTiming === 'smooth' &&
    activeFx.rimLight <= 0.005 &&
    activeFx.lineBoil <= 0.005 &&
    activeFx.chromatic <= 0.005 &&
    activeFx.impactFrame <= 0.005 &&
    activeFx.bloom <= 0.005;
  const postFxBadgeText =
    activeFx.steppedTiming !== 'smooth'
      ? activeFx.steppedTiming
      : activeFxCount > 0
        ? `${activeFxCount} FX`
        : null;
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>('params');
  const [tab, setTab] = useState<InspectorTab>('all');
  const [sections, setSections] = useState<Record<string, boolean>>(loadSections);
  const [linkBrows, setLinkBrows] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterMode, setFilterMode] = useState<ParamFilterMode>('all');
  const [newLinkSource, setNewLinkSource] = useState<keyof RigParams>('angleX');
  const [newLinkTarget, setNewLinkTarget] = useState<keyof RigParams>('bodyAngleX');
  const [newLinkRatio, setNewLinkRatio] = useState<number>(0.3);
  const { t } = useI18n();

  const forceOpenAll = searchQuery.trim().length > 0 || filterMode !== 'all';

  const toggleSec = (k: string) => {
    setSections((prev) => {
      const next = { ...prev, [k]: !prev[k] };
      try {
        localStorage.setItem(ACCORDION_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const isBound = (k: keyof RigParams) => Boolean(activeClipBadge?.boundKeys.has(k));
  const showBind = Boolean(activeClipBadge && onToggleBindParam);
  const lv = (k: keyof RigParams) => (preferManualReadout ? undefined : liveParams[k]);
  const rowExtra = (k: keyof RigParams) => ({
    paramKey: k,
    liveValue: lv(k),
    boundInClip: isBound(k),
    clipColor: activeClipBadge?.color || '#254EDB',
    showBindToggle: showBind,
    draggableToTimeline: enableDragToTimeline,
    isAnimatedNow: Boolean(animatedParamKeys?.has(k)),
    filterQuery: searchQuery.trim(),
    filterMode,
    onToggleBind: onToggleBindParam ? () => onToggleBindParam(k) : undefined,
    onQuickKey: onQuickKeyParam ? () => onQuickKeyParam(k) : undefined,
    onDragStartParam: onParamDragStart ? () => onParamDragStart(k) : undefined,
    onDragEndParam: onParamDragEnd ? () => onParamDragEnd(k) : undefined,
  });

  const showFace = tab === 'face' || tab === 'all';
  const showPhysics = tab === 'physics' || tab === 'all';
  const activeToolsCount =
    (customExpressions?.length ?? 0) + (smartLinks?.filter((r) => r.enabled).length ?? 0);

  return (
    <aside
      className={
        className ||
        'w-[306px] shrink-0 h-full bg-[#FAF8F4] border-l border-[#E4DFD5] flex flex-col z-20'
      }
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-[#E4DFD5] bg-white/85 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sliders className="w-3.5 h-3.5 text-[#254EDB] shrink-0" />
          <span className="text-[12.5px] font-semibold tracking-tight text-[#1A1917] truncate">
            {t('param.title')}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Tip text="Đặt lại toàn bộ thanh trượt về mặc định (Double-click từng thanh để reset lẻ)">
            <button
              onClick={onResetParams}
              className="inline-flex items-center gap-1 rounded-md border border-[#DFD9CE] bg-white hover:border-[#254EDB]/50 hover:text-[#254EDB] px-2 py-1 text-[10.5px] font-medium text-[#4C4843] transition cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              {t('param.reset')}
            </button>
          </Tip>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('mobile.close')}
              className="p-1.5 rounded-md border border-[#DFD9CE] bg-white text-[#66615B] hover:text-[#1A1917] transition cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Top 2-Tab Switcher: Tham số (Sliders) | Công cụ (XY Pad + Biểu cảm + Smart Links) */}
      <div className="px-3 py-2 border-b border-[#EAE5DC] bg-[#F5F2EB] shrink-0 space-y-1.5">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#E9E4DA] p-0.5">
          <button
            type="button"
            onClick={() => setSidebarMode('params')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1 text-[11px] font-medium transition cursor-pointer ${
              sidebarMode === 'params'
                ? 'bg-white text-[#1A1917] shadow-xs font-semibold'
                : 'text-[#6D675F] hover:text-[#1A1917]'
            }`}
          >
            <Sliders className="w-3 h-3 shrink-0" />
            <span>Tham số</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarMode('tools')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1 text-[11px] font-medium transition cursor-pointer ${
              sidebarMode === 'tools'
                ? 'bg-white text-[#254EDB] shadow-xs font-semibold'
                : 'text-[#6D675F] hover:text-[#1A1917]'
            }`}
          >
            <Wrench className="w-3 h-3 shrink-0" />
            <span>Công cụ</span>
            {activeToolsCount > 0 && (
              <span className="rounded bg-[#254EDB]/12 px-1 py-0.2 font-mono-num text-[9.5px] font-semibold text-[#254EDB] leading-tight">
                {activeToolsCount}
              </span>
            )}
          </button>
        </div>

        {activeClipBadge && (
          <div className="flex items-center justify-between gap-1.5 rounded-md bg-white border border-[#E2DDD3] px-2 py-1 text-[10.5px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activeClipBadge.color }}
              />
              <span className="font-semibold text-[#1A1917] truncate">{activeClipBadge.label}</span>
            </div>
            <span className="font-mono-num text-[9.5px] text-[#7D776E] shrink-0">
              {activeClipBadge.rangeText}
            </span>
          </div>
        )}

        {sidebarMode === 'params' && (
          <>
            {/* Quick Search & Filter Bar for 33 Params */}
            <div className="flex items-center gap-1">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3 h-3 text-[#8C867C] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tham số..."
                  className="w-full rounded-md border border-[#DFD9CE] bg-white pl-6 pr-5 py-0.5 text-[10.5px] text-[#1A1917] placeholder:text-[#A39D93] focus:outline-none focus:border-[#254EDB]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#8C867C] hover:text-[#1A1917] cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
              <div className="inline-flex rounded-md bg-[#E9E4DA] p-0.5 shrink-0 text-[9.5px]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'clip', label: 'Clip' },
                    { id: 'modified', label: 'Đổi' },
                  ] as Array<{ id: ParamFilterMode; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterMode(f.id)}
                    className={`px-1.5 py-0.5 rounded font-medium cursor-pointer ${
                      filterMode === f.id ? 'bg-white text-[#254EDB] font-semibold shadow-xs' : 'text-[#6D675F]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Slim Group Filter inside Tham số */}
            <div className="grid grid-cols-3 gap-1 rounded-md bg-[#EDE8DE] p-0.5">
              {[
                { id: 'all' as InspectorTab, label: t('param.tabAll') },
                { id: 'face' as InspectorTab, label: t('param.tabFace') },
                { id: 'physics' as InspectorTab, label: t('param.tabPhysics') },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`rounded py-0.5 text-[10px] font-medium transition cursor-pointer ${
                    tab === item.id
                      ? 'bg-white text-[#1A1917] shadow-xs font-semibold'
                      : 'text-[#6D675F] hover:text-[#1A1917]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </>
        )}

        {sidebarMode === 'tools' && (onMirrorPose || onCopyPose || onPastePose) && (
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={onMirrorPose}
              disabled={!onMirrorPose}
              title="Lật đối xứng pose trái ↔ phải"
              className="inline-flex items-center justify-center gap-1 rounded-md border border-[#DFD9CE] bg-white hover:border-[#254EDB]/50 hover:text-[#254EDB] disabled:opacity-45 disabled:pointer-events-none px-1.5 py-1 text-[10px] font-medium text-[#4C4843] transition cursor-pointer"
            >
              <FlipHorizontal2 className="w-3 h-3 shrink-0" />
              <span className="truncate">Đối xứng</span>
            </button>
            <button
              type="button"
              onClick={onCopyPose}
              disabled={!onCopyPose}
              title="Sao chép toàn bộ tham số pose hiện tại"
              className="inline-flex items-center justify-center gap-1 rounded-md border border-[#DFD9CE] bg-white hover:border-[#254EDB]/50 hover:text-[#254EDB] disabled:opacity-45 disabled:pointer-events-none px-1.5 py-1 text-[10px] font-medium text-[#4C4843] transition cursor-pointer"
            >
              <Copy className="w-3 h-3 shrink-0" />
              <span className="truncate">Copy</span>
            </button>
            <button
              type="button"
              onClick={onPastePose}
              disabled={!onPastePose}
              title="Dán pose đã sao chép"
              className="inline-flex items-center justify-center gap-1 rounded-md border border-[#DFD9CE] bg-white hover:border-[#254EDB]/50 hover:text-[#254EDB] disabled:opacity-45 disabled:pointer-events-none px-1.5 py-1 text-[10px] font-medium text-[#4C4843] transition cursor-pointer"
            >
              <ClipboardPaste className="w-3 h-3 shrink-0" />
              <span className="truncate">Paste</span>
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Body: Tab Tham số (Sliders) OR Tab Công cụ (XY Pad + Biểu cảm + Smart Links) */}
      <div className="flex-1 overflow-y-auto atelier-scroll p-2.5 space-y-2">
        {sidebarMode === 'tools' && (
          <>
            <SectionCard
              id="xyPad"
              title="Joystick 2D (XY Pad)"
              colorClass="text-[#254EDB]"
              icon={<Crosshair className="w-3 h-3" />}
              open={sections.xyPad !== false}
              onToggle={() => toggleSec('xyPad')}
            >
              <XYJoystickPad
                params={params}
                onParamChange={onParamChange}
                showCameraMode={showCameraSection}
              />
            </SectionCard>

            {(onApplyCustomExpression || onSaveCustomExpression) && (
              <SectionCard
                id="expressions"
                title="Biểu cảm (1–9)"
                colorClass="text-[#254EDB]"
                icon={<Bookmark className="w-3 h-3" />}
                rightBadge={
                  <span className="font-mono-num text-[9.5px] text-[#7D776E] bg-[#F2EFE8] border border-[#E5E0D6] rounded px-1.5 py-0.5">
                    {customExpressions?.length ?? 0}/9
                  </span>
                }
                open={sections.expressions !== false}
                onToggle={() => toggleSec('expressions')}
              >
                <div className="grid grid-cols-9 gap-1">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
                    const slot = customExpressions?.find((s) => s.slot === n);
                    if (slot) {
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={(e) => {
                            if (e.shiftKey) {
                              onSaveCustomExpression?.(n);
                            } else {
                              onApplyCustomExpression?.(n);
                            }
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onClearCustomExpression?.(n);
                          }}
                          title={`${slot.name} — Click: áp · Shift+Click: lưu đè · Chuột phải: xóa`}
                          className="h-7 rounded-md border border-[#254EDB] bg-[#EEF3FF] text-[#254EDB] hover:bg-[#E1EAFF] text-[11px] font-mono-num font-semibold transition cursor-pointer"
                        >
                          {n}
                        </button>
                      );
                    }
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => onSaveCustomExpression?.(n)}
                        title={`Ô trống ${n} — Click để lưu biểu cảm hiện tại (phím ${n})`}
                        className="h-7 rounded-md border border-dashed border-[#D5CFC3] bg-[#FAF8F4] text-[#8C867C] hover:border-[#254EDB]/60 hover:text-[#254EDB] text-[11px] font-mono-num font-medium transition cursor-pointer"
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[9.5px] text-[#8C867C] leading-tight">
                  Click: áp/lưu · Shift+Click: lưu đè · Chuột phải: xóa
                </p>
              </SectionCard>
            )}

            {smartLinks && onChangeSmartLinks && (
              <SectionCard
                id="smartLinks"
                title="Smart Links"
                colorClass="text-[#0D9488]"
                icon={<Link2 className="w-3 h-3" />}
                rightBadge={
                  <span className="font-mono-num text-[9.5px] text-[#254EDB] bg-[#EEF3FF] border border-[#254EDB]/20 rounded px-1.5 py-0.5">
                    {smartLinks.filter((r) => r.enabled).length} bật
                  </span>
                }
                open={sections.smartLinks !== false}
                onToggle={() => toggleSec('smartLinks')}
              >
                <div className="space-y-1.5">
                  {smartLinks.length === 0 && (
                    <p className="text-[10px] text-[#8C867C] italic py-0.5">
                      Chưa có liên kết tham số nào.
                    </p>
                  )}
                  {smartLinks.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center gap-1.5 rounded-md border border-[#ECE7DE] bg-[#FAF8F4] px-1.5 py-1"
                    >
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) => {
                          const next = smartLinks.map((r) =>
                            r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                          );
                          onChangeSmartLinks(next);
                        }}
                        className="accent-[#254EDB] cursor-pointer shrink-0"
                      />
                      <span
                        title={rule.name}
                        className="flex-1 min-w-0 text-[10px] font-medium text-[#2A2825] truncate"
                      >
                        {PARAM_META[rule.source]?.short ?? rule.source} →{' '}
                        {PARAM_META[rule.target]?.short ?? rule.target}
                      </span>
                      <input
                        type="number"
                        min={-2}
                        max={2}
                        step={0.05}
                        value={Number(rule.ratio.toFixed(2))}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          if (Number.isNaN(parsed)) return;
                          const clamped = Math.max(-2, Math.min(2, parsed));
                          const next = smartLinks.map((r) =>
                            r.id === rule.id ? { ...r, ratio: clamped } : r
                          );
                          onChangeSmartLinks(next);
                        }}
                        className="font-mono-num text-[10px] text-[#1A1917] bg-white border border-[#DFD9CE] focus:border-[#254EDB] rounded px-1 py-0.5 w-[46px] text-right focus:outline-none shrink-0"
                      />
                      <input
                        type="number"
                        min={0}
                        max={1}
                        step={0.02}
                        value={rule.delaySec ? Number(rule.delaySec.toFixed(2)) : 0}
                        placeholder="0s"
                        title="Độ trễ Follow-Through (giây)"
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          if (Number.isNaN(parsed)) return;
                          const clamped = Math.max(0, Math.min(1, parsed));
                          const next = smartLinks.map((r) =>
                            r.id === rule.id ? { ...r, delaySec: clamped } : r
                          );
                          onChangeSmartLinks(next);
                        }}
                        className="font-mono-num text-[10px] text-[#1A1917] bg-white border border-[#DFD9CE] focus:border-[#254EDB] rounded px-1 py-0.5 w-[42px] text-right focus:outline-none shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onChangeSmartLinks(smartLinks.filter((r) => r.id !== rule.id))
                        }
                        title="Xóa liên kết"
                        className="text-[#9B958B] hover:text-[#DC2626] px-1 text-[12px] leading-none font-semibold cursor-pointer shrink-0"
                      >
                        ×
                      </button>
                    </div>
                  ))}

                  <div className="pt-1 border-t border-[#F1EDE5] space-y-1">
                    <div className="text-[9.5px] font-semibold text-[#7D776E]">+ Thêm liên kết</div>
                    <div className="flex items-center gap-1">
                      <select
                        value={newLinkSource}
                        onChange={(e) => setNewLinkSource(e.target.value as keyof RigParams)}
                        className="flex-1 min-w-0 rounded border border-[#DFD9CE] bg-white px-1 py-0.5 text-[10px] text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
                      >
                        {(Object.keys(PARAM_META) as Array<keyof RigParams>).map((k) => (
                          <option key={k} value={k}>
                            {PARAM_META[k].short}
                          </option>
                        ))}
                      </select>
                      <span className="text-[10px] text-[#8C867C] shrink-0">→</span>
                      <select
                        value={newLinkTarget}
                        onChange={(e) => setNewLinkTarget(e.target.value as keyof RigParams)}
                        className="flex-1 min-w-0 rounded border border-[#DFD9CE] bg-white px-1 py-0.5 text-[10px] text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
                      >
                        {(Object.keys(PARAM_META) as Array<keyof RigParams>).map((k) => (
                          <option key={k} value={k}>
                            {PARAM_META[k].short}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={-2}
                        max={2}
                        step={0.05}
                        value={newLinkRatio}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          if (!Number.isNaN(parsed)) {
                            setNewLinkRatio(Math.max(-2, Math.min(2, parsed)));
                          }
                        }}
                        className="font-mono-num text-[10px] text-[#1A1917] bg-white border border-[#DFD9CE] focus:border-[#254EDB] rounded px-1 py-0.5 w-[44px] text-right focus:outline-none shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const srcMeta = PARAM_META[newLinkSource];
                          const dstMeta = PARAM_META[newLinkTarget];
                          const nextRule: SmartLinkRule = {
                            id: 'link_' + Date.now(),
                            name: `${srcMeta.short} → ${dstMeta.short}`,
                            enabled: true,
                            source: newLinkSource,
                            target: newLinkTarget,
                            ratio: newLinkRatio,
                          };
                          onChangeSmartLinks([...smartLinks, nextRule]);
                        }}
                        title="Thêm liên kết mới"
                        className="inline-flex items-center justify-center rounded border border-[#254EDB] bg-[#254EDB] text-white hover:bg-[#1E40B8] w-6 h-[22px] text-[12px] font-semibold transition cursor-pointer shrink-0"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </SectionCard>
            )}

            {onAddSticker && (
              <SectionCard
                id="stickers"
                title="Nhãn cảm xúc (Stickers)"
                colorClass="text-[#DB2777]"
                icon={<Smile className="w-3 h-3" />}
                rightBadge={
                  <span className="font-mono-num text-[9.5px] text-[#DB2777] bg-[#FDF2F8] border border-[#DB2777]/20 rounded px-1.5 py-0.5">
                    {stickers?.length ?? 0}
                  </span>
                }
                open={Boolean(sections.stickers)}
                onToggle={() => toggleSec('stickers')}
              >
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { kind: 'sweat', label: '💧 Mồ hôi' },
                        { kind: 'anger', label: '💢 Tức' },
                        { kind: 'sparkle', label: '✨ Lấp lánh' },
                        { kind: 'question', label: '❓ Hỏi' },
                        { kind: 'heart', label: '💖 Tim' },
                        { kind: 'shock', label: '⚡ Sốc' },
                      ] as Array<{ kind: EmotionStickerKind; label: string }>
                    ).map((item) => (
                      <button
                        key={item.kind}
                        type="button"
                        onClick={() => onAddSticker(item.kind)}
                        className="px-1.5 py-1 rounded-md border border-[#E5E0D6] bg-[#FAF8F4] hover:border-[#DB2777]/50 hover:bg-[#FDF2F8] text-[10px] font-medium text-[#2A2825] transition cursor-pointer truncate"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  {stickers && stickers.length > 0 && (
                    <div className="space-y-1.5">
                      {stickers.map((st) => (
                        <div
                          key={st.id}
                          className="rounded-md border border-[#ECE7DE] bg-[#FAF8F4] px-1.5 py-1 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10.5px] font-medium text-[#1A1917] truncate">
                              {st.name}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateSticker?.(st.id, { visible: !st.visible })
                                }
                                title={st.visible ? 'Ẩn sticker' : 'Hiện sticker'}
                                className="p-0.5 rounded border border-[#DFD9CE] bg-white hover:bg-[#F1EDE5] text-[#4C4843] cursor-pointer"
                              >
                                {st.visible ? (
                                  <Eye className="w-3 h-3" />
                                ) : (
                                  <EyeOff className="w-3 h-3 text-[#9E978D]" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateSticker?.(st.id, {
                                    anchorPartRole:
                                      st.anchorPartRole === 'head_base' ? 'body' : 'head_base',
                                  })
                                }
                                title="Gắn theo Đầu hoặc Thân"
                                className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold cursor-pointer ${
                                  st.anchorPartRole === 'head_base'
                                    ? 'border-[#DB2777]/35 bg-[#FDF2F8] text-[#BE185D]'
                                    : 'border-[#254EDB]/35 bg-[#EEF2FD] text-[#254EDB]'
                                }`}
                              >
                                {st.anchorPartRole === 'head_base' ? 'Đầu' : 'Thân'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveSticker?.(st.id)}
                                title="Xóa sticker"
                                className="text-[#9B958B] hover:text-[#DC2626] px-1 text-[12px] leading-none font-semibold cursor-pointer"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-1 text-[9.5px]">
                            <label className="flex items-center gap-1 bg-white border border-[#DFD9CE] rounded px-1 py-0.5">
                              <span className="text-[#7A746B]">X</span>
                              <input
                                type="number"
                                min={0}
                                max={1}
                                step={0.02}
                                value={Number(st.anchorX.toFixed(2))}
                                onChange={(e) => {
                                  const v = parseFloat(e.target.value);
                                  if (!Number.isNaN(v)) {
                                    onUpdateSticker?.(st.id, {
                                      anchorX: Math.max(0, Math.min(1, v)),
                                    });
                                  }
                                }}
                                className="w-full min-w-0 font-mono-num text-right text-[#1A1917] focus:outline-none"
                              />
                            </label>
                            <label className="flex items-center gap-1 bg-white border border-[#DFD9CE] rounded px-1 py-0.5">
                              <span className="text-[#7A746B]">Y</span>
                              <input
                                type="number"
                                min={0}
                                max={1}
                                step={0.02}
                                value={Number(st.anchorY.toFixed(2))}
                                onChange={(e) => {
                                  const v = parseFloat(e.target.value);
                                  if (!Number.isNaN(v)) {
                                    onUpdateSticker?.(st.id, {
                                      anchorY: Math.max(0, Math.min(1, v)),
                                    });
                                  }
                                }}
                                className="w-full min-w-0 font-mono-num text-right text-[#1A1917] focus:outline-none"
                              />
                            </label>
                            <label className="flex items-center gap-1 bg-white border border-[#DFD9CE] rounded px-1 py-0.5">
                              <span className="text-[#7A746B]">S</span>
                              <input
                                type="number"
                                min={0.4}
                                max={2}
                                step={0.05}
                                value={Number(st.scale.toFixed(2))}
                                onChange={(e) => {
                                  const v = parseFloat(e.target.value);
                                  if (!Number.isNaN(v)) {
                                    onUpdateSticker?.(st.id, {
                                      scale: Math.max(0.4, Math.min(2, v)),
                                    });
                                  }
                                }}
                                className="w-full min-w-0 font-mono-num text-right text-[#1A1917] focus:outline-none"
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </SectionCard>
            )}

            {onChangePostFx && (
              <SectionCard
                id="postFx"
                title="Anime Post-FX & Timing"
                colorClass="text-[#7C3AED]"
                icon={<Sparkles className="w-3 h-3" />}
                rightBadge={
                  postFxBadgeText ? (
                    <span className="font-mono-num text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-[#F5F3FF] text-[#6D28D9]">
                      {postFxBadgeText}
                    </span>
                  ) : undefined
                }
                open={Boolean(sections.postFx)}
                onToggle={() => toggleSec('postFx')}
              >
                <div className="space-y-2.5 pt-1 text-[10.5px]">
                  <div>
                    <div className="text-[10px] font-medium text-[#7A746B] mb-1">
                      Nhịp Anime (Stepped Timing)
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'smooth', label: '60fps' },
                          { id: '2s', label: '2s (12fps)' },
                          { id: '3s', label: '3s (8fps)' },
                        ] as Array<{ id: SteppedTimingMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangePostFx({ ...activeFx, steppedTiming: opt.id })}
                          className={`px-1.5 py-1 rounded text-[10px] font-mono-num font-semibold cursor-pointer transition-colors ${
                            activeFx.steppedTiming === opt.id
                              ? 'bg-[#7C3AED] text-white'
                              : 'bg-[#F5F2EB] text-[#4C4843] hover:bg-[#EAE5DC]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#EAE5DC] bg-[#FAF8F4] px-2 py-1.5 space-y-1.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="text-[10.5px] font-medium text-[#1A1917]">
                        Bóng tóc mái (Cast Shadow)
                      </span>
                      <input
                        type="checkbox"
                        checked={activeFx.castShadow}
                        onChange={(e) =>
                          onChangePostFx({ ...activeFx, castShadow: e.target.checked })
                        }
                        className="accent-[#7C3AED] cursor-pointer"
                      />
                    </label>
                    {activeFx.castShadow && (
                      <div className="flex items-center gap-2">
                        <span className="text-[9.5px] text-[#7A746B] w-14 shrink-0">Đậm bóng</span>
                        <input
                          type="range"
                          min={0.05}
                          max={0.45}
                          step={0.01}
                          value={activeFx.castShadowOpacity}
                          onChange={(e) =>
                            onChangePostFx({
                              ...activeFx,
                              castShadowOpacity: parseFloat(e.target.value),
                            })
                          }
                          className="flex-1 accent-[#7C3AED] cursor-pointer"
                        />
                        <span className="font-mono-num text-[9.5px] text-[#4C4843] w-8 text-right">
                          {activeFx.castShadowOpacity.toFixed(2)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-[#4C4843] font-medium">Rim Light</span>
                        <span className="font-mono-num text-[#7A746B]">
                          {activeFx.rimLight.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={activeFx.rimLight}
                        onChange={(e) =>
                          onChangePostFx({ ...activeFx, rimLight: parseFloat(e.target.value) })
                        }
                        className="w-full accent-[#7C3AED] cursor-pointer"
                      />
                      {activeFx.rimLight > 0 && (
                        <div className="flex items-center gap-2 mt-1 pl-1">
                          <span className="text-[9.5px] text-[#7A746B] shrink-0">Góc</span>
                          <input
                            type="range"
                            min={0}
                            max={360}
                            step={5}
                            value={activeFx.rimAngleDeg}
                            onChange={(e) =>
                              onChangePostFx({
                                ...activeFx,
                                rimAngleDeg: parseFloat(e.target.value),
                              })
                            }
                            className="flex-1 accent-[#7C3AED] cursor-pointer"
                          />
                          <span className="font-mono-num text-[9.5px] text-[#4C4843] w-8 text-right">
                            {Math.round(activeFx.rimAngleDeg)}°
                          </span>
                          <input
                            type="color"
                            value={activeFx.rimColor}
                            onChange={(e) =>
                              onChangePostFx({ ...activeFx, rimColor: e.target.value })
                            }
                            title="Màu Rim Light"
                            className="w-5 h-5 rounded border border-[#DFD9CE] bg-white p-0 cursor-pointer shrink-0"
                          />
                        </div>
                      )}
                    </div>

                    {(
                      [
                        { key: 'lineBoil', label: 'Line Boil (6-8Hz)' },
                        { key: 'chromatic', label: 'Chromatic' },
                        { key: 'impactFrame', label: 'Impact Frame' },
                        { key: 'bloom', label: 'Bloom' },
                      ] as const
                    ).map((item) => (
                      <div key={item.key}>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-[#4C4843] font-medium">{item.label}</span>
                          <span className="font-mono-num text-[#7A746B]">
                            {activeFx[item.key].toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={activeFx[item.key]}
                          onChange={(e) =>
                            onChangePostFx({
                              ...activeFx,
                              [item.key]: parseFloat(e.target.value),
                            })
                          }
                          className="w-full accent-[#7C3AED] cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>

                  {!isFxDefault && (
                    <button
                      type="button"
                      onClick={() => onChangePostFx({ ...DEFAULT_POST_FX })}
                      className="w-full inline-flex items-center justify-center gap-1 rounded-md border border-[#DFD9CE] bg-[#FAF8F4] hover:bg-[#F1EDE5] px-2 py-1 text-[10px] font-semibold text-[#5C5750] cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset FX</span>
                    </button>
                  )}
                </div>
              </SectionCard>
            )}

            {(onChangeOnionSkin || onLoadReferenceBg) && (
              <SectionCard
                id="stageGuides"
                title="Giấy can & Nền mẫu"
                colorClass="text-[#0D9488]"
                icon={<Layers className="w-3 h-3" />}
                open={Boolean(sections.stageGuides)}
                onToggle={() => toggleSec('stageGuides')}
              >
                <div className="space-y-2.5 pt-1 text-[10.5px]">
                  {onionSkin && onChangeOnionSkin && (
                    <div className="rounded-lg border border-[#EAE5DC] bg-[#FAF8F4] px-2 py-1.5 space-y-1.5">
                      <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                        <span className="font-medium text-[#1A1917]">Onion Skinning (Timeline)</span>
                        <input
                          type="checkbox"
                          checked={onionSkin.enabled}
                          onChange={(e) =>
                            onChangeOnionSkin({ ...onionSkin, enabled: e.target.checked })
                          }
                          className="accent-[#0D9488] cursor-pointer"
                        />
                      </label>
                      {onionSkin.enabled && (
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[9.5px] text-[#7A746B] w-14 shrink-0">Bước (s)</span>
                            <input
                              type="range"
                              min={0.08}
                              max={0.35}
                              step={0.01}
                              value={onionSkin.stepSec}
                              onChange={(e) =>
                                onChangeOnionSkin({
                                  ...onionSkin,
                                  stepSec: parseFloat(e.target.value),
                                })
                              }
                              className="flex-1 accent-[#0D9488] cursor-pointer"
                            />
                            <span className="font-mono-num text-[9.5px] text-[#4C4843] w-9 text-right">
                              {onionSkin.stepSec.toFixed(2)}s
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[9.5px] text-[#7A746B] w-14 shrink-0">Độ mờ</span>
                            <input
                              type="range"
                              min={0.1}
                              max={0.5}
                              step={0.02}
                              value={onionSkin.opacity}
                              onChange={(e) =>
                                onChangeOnionSkin({
                                  ...onionSkin,
                                  opacity: parseFloat(e.target.value),
                                })
                              }
                              className="flex-1 accent-[#0D9488] cursor-pointer"
                            />
                            <span className="font-mono-num text-[9.5px] text-[#4C4843] w-9 text-right">
                              {Math.round(onionSkin.opacity * 100)}%
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {onLoadReferenceBg && (
                    <div className="rounded-lg border border-[#EAE5DC] bg-[#FAF8F4] px-2 py-1.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#1A1917]">Reference BG tĩnh</span>
                        <span className="text-[9px] text-[#8C867C]">Tự ẩn khi xuất Alpha/Video</span>
                      </div>
                      <input
                        ref={refBgInputRef}
                        type="file"
                        accept="image/*,video/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) onLoadReferenceBg(file);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => refBgInputRef.current?.click()}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[#0D9488]/35 bg-white hover:bg-[#F0FDFA] px-2 py-1 text-[10.5px] font-semibold text-[#0F766E] cursor-pointer transition-colors"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Nạp ảnh / video mẫu</span>
                      </button>

                      {referenceBg && (
                        <div className="space-y-1 pt-0.5">
                          <div className="flex items-center justify-between gap-1.5">
                            <span
                              className="truncate text-[10px] font-medium text-[#1A1917]"
                              title={referenceBg.name || referenceBg.url}
                            >
                              {referenceBg.name ||
                                (referenceBg.kind === 'video' ? 'Video mẫu' : 'Ảnh mẫu')}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {onChangeReferenceBg && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onChangeReferenceBg({ visible: !referenceBg.visible })
                                  }
                                  title={referenceBg.visible ? 'Ẩn nền mẫu' : 'Hiện nền mẫu'}
                                  className="p-1 rounded border border-[#DFD9CE] bg-white hover:bg-[#F1EDE5] text-[#4C4843] cursor-pointer"
                                >
                                  {referenceBg.visible ? (
                                    <Eye className="w-3 h-3" />
                                  ) : (
                                    <EyeOff className="w-3 h-3 text-[#9E978D]" />
                                  )}
                                </button>
                              )}
                              {onClearReferenceBg && (
                                <button
                                  type="button"
                                  onClick={onClearReferenceBg}
                                  title="Xóa nền mẫu"
                                  className="p-1 rounded border border-[#DFD9CE] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          {onChangeReferenceBg && (
                            <div className="flex items-center gap-2">
                              <span className="text-[9.5px] text-[#7A746B] w-14 shrink-0">
                                Độ mờ
                              </span>
                              <input
                                type="range"
                                min={0.1}
                                max={1}
                                step={0.02}
                                value={referenceBg.opacity}
                                onChange={(e) =>
                                  onChangeReferenceBg({ opacity: parseFloat(e.target.value) })
                                }
                                className="flex-1 accent-[#0D9488] cursor-pointer"
                              />
                              <span className="font-mono-num text-[9.5px] text-[#4C4843] w-9 text-right">
                                {Math.round(referenceBg.opacity * 100)}%
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </SectionCard>
            )}
          </>
        )}
        {sidebarMode === 'params' && showFace && (
          <>
            <SectionCard
              id="head"
              title={t('param.secHead')}
              colorClass="text-[#254EDB]"
              icon={<span className="w-1.5 h-1.5 rounded-full bg-[#254EDB]" />}
              rightBadge={<span className="font-mono-num text-[9.5px] text-[#9E978D]">±30°</span>}
              open={forceOpenAll || sections.head !== false}
              onToggle={() => toggleSec('head')}
            >
              <FaderRow
                {...rowExtra('angleX')}
                label={t('param.angleX')}
                paramCode="AngleX"
                value={params.angleX}
                min={-30}
                max={30}
                step={0.1}
                decimals={1}
                onChange={(v) => onParamChange('angleX', v)}
              />
              <FaderRow
                {...rowExtra('angleY')}
                label={t('param.angleY')}
                paramCode="AngleY"
                value={params.angleY}
                min={-30}
                max={30}
                step={0.1}
                decimals={1}
                onChange={(v) => onParamChange('angleY', v)}
              />
              <FaderRow
                {...rowExtra('angleZ')}
                label={t('param.angleZ')}
                paramCode="AngleZ"
                value={params.angleZ}
                min={-30}
                max={30}
                step={0.1}
                decimals={1}
                onChange={(v) => onParamChange('angleZ', v)}
              />
            </SectionCard>

            <SectionCard
              id="face"
              title={t('param.secFace')}
              colorClass="text-[#0D9488]"
              icon={<Smile className="w-3 h-3" />}
              open={forceOpenAll || sections.face !== false}
              onToggle={() => toggleSec('face')}
            >
              <FaderRow
                {...rowExtra('eyeLOpen')}
                label={t('param.eyeLOpen')}
                paramCode="EyeL"
                value={params.eyeLOpen}
                min={0}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('eyeLOpen', v)}
              />
              <FaderRow
                {...rowExtra('eyeROpen')}
                label={t('param.eyeROpen')}
                paramCode="EyeR"
                value={params.eyeROpen}
                min={0}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('eyeROpen', v)}
              />
              <FaderRow
                {...rowExtra('eyeBallX')}
                label={t('param.eyeBallX')}
                paramCode="EyeBallX"
                value={params.eyeBallX}
                min={-1}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('eyeBallX', v)}
              />
              <FaderRow
                {...rowExtra('eyeBallY')}
                label={t('param.eyeBallY')}
                paramCode="EyeBallY"
                value={params.eyeBallY}
                min={-1}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('eyeBallY', v)}
              />
              <FaderRow
                {...rowExtra('browY')}
                label={t('param.browY')}
                paramCode="BrowY"
                value={params.browY}
                min={-1}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('browY', v)}
              />
              <FaderRow
                {...rowExtra('mouthOpenY')}
                label={t('param.mouthOpenY')}
                paramCode="MouthY"
                value={params.mouthOpenY}
                min={0}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('mouthOpenY', v)}
              />
              <FaderRow
                {...rowExtra('mouthForm')}
                label="Mouth Form"
                paramCode="MouthForm"
                value={params.mouthForm ?? 0}
                min={-1}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('mouthForm', v)}
              />
              <FaderRow
                {...rowExtra('eyeSmile')}
                label="Eye Smile"
                paramCode="EyeSmile"
                value={params.eyeSmile ?? 0}
                min={0}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('eyeSmile', v)}
              />
              <FaderRow
                {...rowExtra('cheekBlush')}
                label={t('param.cheekBlush')}
                paramCode="Cheek"
                value={params.cheekBlush}
                min={0}
                max={1}
                step={0.01}
                warm
                onChange={(v) => onParamChange('cheekBlush', v)}
              />
            </SectionCard>

            {/* Advanced Facial Features (Ngũ quan nâng cao) */}
            <SectionCard
              id="facialExt"
              title="Ngũ quan nâng cao"
              colorClass="text-[#7C3AED]"
              icon={<Sparkles className="w-3 h-3" />}
              rightBadge={
                <Tip text={linkBrows ? 'Đang liên kết BrowL & BrowR' : 'Chỉnh tách rời BrowL & BrowR'}>
                  <button
                    type="button"
                    onClick={() => setLinkBrows((v) => !v)}
                    className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9.5px] font-medium cursor-pointer ${
                      linkBrows ? 'bg-[#EEF2FF] text-[#4F46E5]' : 'bg-[#F5F2EB] text-[#7D776E]'
                    }`}
                  >
                    {linkBrows ? <Link2 className="w-2.5 h-2.5" /> : <Unlink2 className="w-2.5 h-2.5" />}
                    <span>Brow</span>
                  </button>
                </Tip>
              }
              open={forceOpenAll || Boolean(sections.facialExt)}
              onToggle={() => toggleSec('facialExt')}
            >
              <FaderRow
                {...rowExtra('browL')}
                label="Brow Left"
                paramCode="BrowL"
                value={params.browL ?? 0}
                min={-1}
                max={1}
                step={0.01}
                onChange={(v) => {
                  onParamChange('browL', v);
                  if (linkBrows) onParamChange('browR', v);
                }}
              />
              <FaderRow
                {...rowExtra('browR')}
                label="Brow Right"
                paramCode="BrowR"
                value={params.browR ?? 0}
                min={-1}
                max={1}
                step={0.01}
                onChange={(v) => {
                  onParamChange('browR', v);
                  if (linkBrows) onParamChange('browL', v);
                }}
              />
              <FaderRow
                {...rowExtra('browAngle')}
                label="Brow Tilt"
                paramCode="BrowTilt"
                value={params.browAngle ?? 0}
                min={-1}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('browAngle', v)}
              />
              <FaderRow
                {...rowExtra('eyeWide')}
                label="Eye Wide"
                paramCode="EyeWide"
                value={params.eyeWide ?? 0}
                min={0}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('eyeWide', v)}
              />
              <FaderRow
                {...rowExtra('pupilScale')}
                label="Pupil Size"
                paramCode="PupilSize"
                value={params.pupilScale ?? 0}
                min={-0.35}
                max={0.35}
                step={0.01}
                onChange={(v) => onParamChange('pupilScale', v)}
              />
              <FaderRow
                {...rowExtra('mouthX')}
                label="Mouth Shift X"
                paramCode="MouthX"
                value={params.mouthX ?? 0}
                min={-1}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('mouthX', v)}
              />
              <FaderRow
                {...rowExtra('noseY')}
                label="Nose Lift"
                paramCode="NoseY"
                value={params.noseY ?? 0}
                min={-1}
                max={1}
                step={0.01}
                onChange={(v) => onParamChange('noseY', v)}
              />
            </SectionCard>
          </>
        )}

        {sidebarMode === 'params' && showPhysics && (
          <>
            <SectionCard
              id="hip"
              title="Hông & Thân dưới"
              colorClass="text-[#D97706]"
              icon={<Activity className="w-3 h-3" />}
              open={forceOpenAll || sections.hip !== false}
              onToggle={() => toggleSec('hip')}
            >
              <FaderRow
                {...rowExtra('hipSwayX')}
                label="Hip Sway X"
                paramCode="HipX"
                value={params.hipSwayX ?? 0}
                min={-10}
                max={10}
                step={0.1}
                decimals={1}
                warm
                onChange={(v) => onParamChange('hipSwayX', v)}
              />
              <FaderRow
                {...rowExtra('hipTiltZ')}
                label="Hip Tilt Z"
                paramCode="HipZ"
                value={params.hipTiltZ ?? 0}
                min={-15}
                max={15}
                step={0.1}
                decimals={1}
                warm
                onChange={(v) => onParamChange('hipTiltZ', v)}
              />
            </SectionCard>

            <SectionCard
              id="physics"
              title={t('param.secPhysics')}
              colorClass="text-[#E85D2A]"
              icon={<Wind className="w-3 h-3" />}
              open={forceOpenAll || sections.physics !== false}
              onToggle={() => toggleSec('physics')}
            >
              <FaderRow
                {...rowExtra('bodyAngleX')}
                label={t('param.bodyAngleX')}
                paramCode="BodyX"
                value={params.bodyAngleX}
                min={-10}
                max={10}
                step={0.1}
                decimals={1}
                warm
                onChange={(v) => onParamChange('bodyAngleX', v)}
              />
              <FaderRow
                {...rowExtra('bodyAngleY')}
                label="Body Bounce Y"
                paramCode="BodyY"
                value={params.bodyAngleY ?? 0}
                min={-10}
                max={10}
                step={0.1}
                decimals={1}
                warm
                onChange={(v) => onParamChange('bodyAngleY', v)}
              />
              <FaderRow
                {...rowExtra('bodyAngleZ')}
                label={t('param.bodyAngleZ')}
                paramCode="BodyZ"
                value={params.bodyAngleZ}
                min={-10}
                max={10}
                step={0.1}
                decimals={1}
                warm
                onChange={(v) => onParamChange('bodyAngleZ', v)}
              />
              <FaderRow
                {...rowExtra('breath')}
                label={t('param.breath')}
                paramCode="Breath"
                value={params.breath}
                min={0}
                max={1}
                step={0.01}
                warm
                onChange={(v) => onParamChange('breath', v)}
              />
              <FaderRow
                {...rowExtra('physicsStrength')}
                label={t('param.physicsStrength')}
                paramCode="PhysGain"
                value={params.physicsStrength}
                min={0}
                max={2}
                step={0.05}
                warm
                onChange={(v) => onParamChange('physicsStrength', v)}
              />
              <FaderRow
                {...rowExtra('bustPhysics')}
                label={t('param.bustPhysics')}
                paramCode="Bust"
                value={params.bustPhysics}
                min={0}
                max={1}
                step={0.05}
                warm
                onChange={(v) => onParamChange('bustPhysics', v)}
              />
              <FaderRow
                {...rowExtra('hairPhysics')}
                label={t('param.hairPhysics')}
                paramCode="HairPhys"
                value={params.hairPhysics}
                min={0}
                max={1}
                step={0.05}
                warm
                onChange={(v) => onParamChange('hairPhysics', v)}
              />
              <FaderRow
                {...rowExtra('wind')}
                label={t('param.wind')}
                paramCode="Wind"
                value={params.wind}
                min={0}
                max={2}
                step={0.05}
                warm
                onChange={(v) => onParamChange('wind', v)}
              />
              <FaderRow
                {...rowExtra('squashStretch')}
                label="Squash & Stretch"
                paramCode="Squash"
                value={params.squashStretch ?? 0}
                min={-1}
                max={1}
                step={0.02}
                warm
                onChange={(v) => onParamChange('squashStretch', v)}
              />
              <FaderRow
                {...rowExtra('physicsMix')}
                label="Physics Mix"
                paramCode="PhysMix"
                value={params.physicsMix ?? 1}
                min={0}
                max={1}
                step={0.02}
                warm
                onChange={(v) => onParamChange('physicsMix', v)}
              />
            </SectionCard>
          </>
        )}

        {sidebarMode === 'params' && showCameraSection && (
          <SectionCard
            id="camera"
            title="Camera Track"
            colorClass="text-[#0284C7]"
            icon={<Camera className="w-3 h-3" />}
            open={forceOpenAll || Boolean(sections.camera)}
            onToggle={() => toggleSec('camera')}
          >
            <FaderRow
              {...rowExtra('camZoom')}
              label="Cam Zoom"
              paramCode="CamZoom"
              value={params.camZoom ?? 1}
              min={0.6}
              max={2.2}
              step={0.02}
              onChange={(v) => onParamChange('camZoom', v)}
            />
            <FaderRow
              {...rowExtra('camPanX')}
              label="Cam Pan X"
              paramCode="CamPanX"
              value={params.camPanX ?? 0}
              min={-0.4}
              max={0.4}
              step={0.01}
              onChange={(v) => onParamChange('camPanX', v)}
            />
            <FaderRow
              {...rowExtra('camPanY')}
              label="Cam Pan Y"
              paramCode="CamPanY"
              value={params.camPanY ?? 0}
              min={-0.4}
              max={0.4}
              step={0.01}
              onChange={(v) => onParamChange('camPanY', v)}
            />
            <FaderRow
              {...rowExtra('camShake')}
              label="Cam Shake"
              paramCode="CamShake"
              value={params.camShake ?? 0}
              min={0}
              max={1}
              step={0.02}
              warm
              onChange={(v) => onParamChange('camShake', v)}
            />
          </SectionCard>
        )}

        {sidebarMode === 'params' && showCameraSection && (
          <SectionCard
            id="postFxTrack"
            title="Post-FX Track"
            colorClass="text-[#7C3AED]"
            icon={<Sparkles className="w-3 h-3" />}
            open={forceOpenAll || Boolean(sections.postFxTrack)}
            onToggle={() => toggleSec('postFxTrack')}
          >
            <FaderRow
              {...rowExtra('fxRimLight')}
              label="Rim Light"
              paramCode="RimLight"
              value={params.fxRimLight ?? 0}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => onParamChange('fxRimLight', v)}
            />
            <FaderRow
              {...rowExtra('fxLineBoil')}
              label="Line Boil"
              paramCode="LineBoil"
              value={params.fxLineBoil ?? 0}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => onParamChange('fxLineBoil', v)}
            />
            <FaderRow
              {...rowExtra('fxChromatic')}
              label="Chromatic"
              paramCode="ChromaFX"
              value={params.fxChromatic ?? 0}
              min={0}
              max={1}
              step={0.02}
              warm
              onChange={(v) => onParamChange('fxChromatic', v)}
            />
            <FaderRow
              {...rowExtra('fxImpact')}
              label="Impact Frame"
              paramCode="ImpactFX"
              value={params.fxImpact ?? 0}
              min={0}
              max={1}
              step={0.02}
              warm
              onChange={(v) => onParamChange('fxImpact', v)}
            />
            <FaderRow
              {...rowExtra('fxBloom')}
              label="Bloom"
              paramCode="BloomFX"
              value={params.fxBloom ?? 0}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => onParamChange('fxBloom', v)}
            />
          </SectionCard>
        )}
      </div>
    </aside>
  );
};
