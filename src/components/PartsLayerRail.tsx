import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Download,
  RefreshCw,
  Layers,
  ChevronUp,
  ChevronDown,
  Loader2,
  Image as ImageIcon,
  ImagePlus,
  ArrowLeftRight,
  Upload,
  History,
  Sparkles,
  AlertTriangle,
  X,
} from 'lucide-react';
import type { AvatarModel, HistoryRecordMeta, RigPart } from '../types/rig';
import { PART_ROLE_META } from '../engine/presets';
import { BUILTIN_PRESET_MODELS } from '../engine/defaultPreset';
import { useI18n } from '../i18n/I18nContext';

interface PartsLayerRailProps {
  model: AvatarModel;
  historyRecords: HistoryRecordMeta[];
  loadingRecordId: string | null;
  highlightedPartId: string | null;
  hasApiKey: boolean;
  onTogglePartVisible: (partId: string) => void;
  onUpdatePartTint?: (partId: string, tint: string | undefined) => void;
  onMovePartZ: (partId: string, dir: 'up' | 'down') => void;
  onHighlightPart: (partId: string | null) => void;
  onRegeneratePart: (part: RigPart) => Promise<void>;
  onOpenCreator: () => void;
  onSelectHistoryRecord: (id: string) => void;
  onSelectPreset: (presetId: string) => void;
  onOpenHistory: () => void;
  onQuickImport: () => void;
  className?: string;
  onClose?: () => void;
}

export const PartsLayerRail: React.FC<PartsLayerRailProps> = ({
  model,
  historyRecords,
  loadingRecordId,
  highlightedPartId,
  hasApiKey,
  onTogglePartVisible,
  onUpdatePartTint,
  onMovePartZ,
  onHighlightPart,
  onRegeneratePart,
  onOpenCreator,
  onSelectHistoryRecord,
  onSelectPreset,
  onOpenHistory,
  onQuickImport,
  className,
  onClose,
}) => {
  const { t, getPartDisplayName, getPresetDisplayName } = useI18n();
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [showSourcePreview, setShowSourcePreview] = useState(false);
  const [showQuickSwitcher, setShowQuickSwitcher] = useState(false);

  const displayModelName = getPresetDisplayName(model.id, model.name);

  const sortedPartsDesc = [...model.parts].sort((a, b) => b.zIndex - a.zIndex);
  const visibleCount = model.parts.filter((p) => p.visible).length;
  const totalAvailableModels = historyRecords.length + BUILTIN_PRESET_MODELS.length;

  useEffect(() => {
    if (!showQuickSwitcher) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowQuickSwitcher(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showQuickSwitcher]);

  const handleDownloadPart = (part: RigPart) => {
    const a = document.createElement('a');
    a.href = part.imageUrl;
    a.download = `${part.role}_${part.name}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleRegen = async (part: RigPart) => {
    if (regeneratingId) return;
    setRegeneratingId(part.id);
    try {
      await onRegeneratePart(part);
    } finally {
      setRegeneratingId(null);
    }
  };

  return (
    <aside
      className={
        className ||
        'w-[268px] shrink-0 h-full bg-[#FAF8F4] border-r border-[#E4DFD5] flex flex-col z-20'
      }
    >
      {/* TOP ACTIVE AVATAR CARD: 1-Click Replace & Inline Character Switcher */}
      <div className="p-3 border-b border-[#E4DFD5] bg-white">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowSourcePreview((v) => !v)}
            title={t('rail.sourcePreviewTitle')}
            className="w-10 h-12 rounded-lg checker-thumb-light border border-[#DFD9CE] hover:border-[#254EDB]/60 overflow-hidden shrink-0 flex items-center justify-center transition cursor-pointer"
          >
            <img
              src={model.sourceImageUrl}
              alt={displayModelName}
              className="w-full h-full object-contain"
            />
          </button>

          <div className="flex-1 min-w-0">
            <div className="text-[12.5px] font-bold text-[#1A1917] truncate" title={displayModelName}>
              {displayModelName}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-[#7A746C]">
              <span className="font-mono-num">{t('rail.layersRgba', { count: model.parts.length })}</span>
              <span>·</span>
              <span className="text-[#254EDB] font-medium">
                {model.createdWith === 'nano-banana-3'
                  ? 'NB3'
                  : model.createdWith === 'preset'
                  ? t('rail.sourcePreset')
                  : t('rail.sourceLocal')}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSourcePreview((v) => !v)}
            title={t('rail.sourcePreviewBtn')}
            className={`p-1.5 rounded-md border text-xs transition cursor-pointer shrink-0 ${
              showSourcePreview
                ? 'border-[#254EDB]/35 bg-[#254EDB]/10 text-[#254EDB]'
                : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#66615B] hover:text-[#1A1917]'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('mobile.close')}
              className="p-1.5 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] text-[#66615B] hover:text-[#1A1917] transition cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* 1-Click Primary Actions: Replace Illustration + Switch Saved Character */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onOpenCreator}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#254EDB] hover:bg-[#1D40BC] px-2.5 py-1.5 text-[11.5px] font-semibold text-white shadow-xs transition cursor-pointer whitespace-nowrap"
          >
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            {t('rail.replaceArt')}
          </button>

          <button
            type="button"
            onClick={() => setShowQuickSwitcher((v) => !v)}
            className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11.5px] font-medium transition cursor-pointer whitespace-nowrap ${
              showQuickSwitcher
                ? 'border-[#254EDB] bg-[#EEF2FD] text-[#254EDB]'
                : 'border-[#DFD9CE] bg-[#FAF8F4] hover:border-[#254EDB]/40 hover:text-[#254EDB] text-[#3B3834]'
            }`}
          >
            <ArrowLeftRight className="w-3 h-3 shrink-0" />
            <span>{t('rail.switch')}</span>
            <span className="font-mono-num text-[10px] opacity-75">({totalAvailableModels})</span>
          </button>
        </div>
      </div>

      {/* Inline Quick Avatar Switcher */}
      {showQuickSwitcher && (
        <div className="border-b border-[#E4DFD5] bg-[#F2EFE8] p-2.5 space-y-2">
          <div className="max-h-[210px] overflow-y-auto atelier-scroll space-y-1 pr-0.5">
            {historyRecords.map((rec) => {
              const active = model.id === rec.id;
              const loading = loadingRecordId === rec.id;
              return (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => {
                    onSelectHistoryRecord(rec.id);
                    setShowQuickSwitcher(false);
                  }}
                  className={`w-full rounded-lg border p-1.5 flex items-center gap-2 text-left transition cursor-pointer ${
                    active
                      ? 'border-[#254EDB] bg-[#EEF2FD]'
                      : 'border-[#E2DDD3] bg-white hover:border-[#254EDB]/50'
                  }`}
                >
                  <div className="relative w-7 h-9 rounded checker-thumb-light border border-[#DFD9CE] overflow-hidden shrink-0 flex items-center justify-center">
                    {rec.thumbnailUrl ? (
                      <img
                        src={rec.thumbnailUrl}
                        alt={rec.name}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <ImageIcon className="w-3 h-3 text-[#BFB8AA]" />
                    )}
                    {loading && (
                      <div className="absolute inset-0 bg-white/75 flex items-center justify-center">
                        <Loader2 className="w-3 h-3 animate-spin text-[#254EDB]" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] font-semibold text-[#1A1917] truncate">
                      {rec.name}
                    </div>
                    <div className="text-[9.5px] text-[#7A746C] font-mono-num">
                      {t('rail.partsCount', { count: rec.partCount })}
                    </div>
                  </div>
                  {active && (
                    <span className="shrink-0 rounded bg-[#254EDB] px-1.5 py-0.5 text-[9px] font-semibold text-white leading-none">
                      {t('rail.current')}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Built-in Preset Options */}
            {BUILTIN_PRESET_MODELS.map((preset) => {
              const active = model.id === preset.id;
              const presetLabel = getPresetDisplayName(preset.id, preset.name);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onSelectPreset(preset.id);
                    setShowQuickSwitcher(false);
                  }}
                  className={`w-full rounded-lg border p-1.5 flex items-center gap-2 text-left transition cursor-pointer ${
                    active
                      ? 'border-[#254EDB] bg-[#EEF2FD]'
                      : 'border-[#E2DDD3] bg-white hover:border-[#254EDB]/50'
                  }`}
                >
                  <div className="w-7 h-9 rounded checker-thumb-light border border-[#DFD9CE] overflow-hidden shrink-0 flex items-center justify-center">
                    <img
                      src={preset.sourceImageUrl}
                      alt={presetLabel}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] font-semibold text-[#1A1917] truncate">
                      {presetLabel}
                    </div>
                    <div className="flex items-center gap-1 text-[9.5px] text-[#254EDB]">
                      <Sparkles className="w-2.5 h-2.5" />
                      {t('rail.builtinDemo', { count: preset.parts.length })}
                    </div>
                  </div>
                  {active && (
                    <span className="shrink-0 rounded bg-[#254EDB] px-1.5 py-0.5 text-[9px] font-semibold text-white leading-none">
                      {t('rail.current')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 pt-1 border-t border-[#E2DDD3]">
            <button
              type="button"
              onClick={() => {
                setShowQuickSwitcher(false);
                onQuickImport();
              }}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-[#DCD6C9] bg-white hover:border-[#254EDB]/40 hover:text-[#254EDB] py-1 text-[10.5px] font-medium text-[#4C4843] transition cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              {t('rail.importZip')}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowQuickSwitcher(false);
                onOpenHistory();
              }}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-[#DCD6C9] bg-white hover:border-[#254EDB]/40 hover:text-[#254EDB] py-1 text-[10.5px] font-medium text-[#4C4843] transition cursor-pointer"
            >
              <History className="w-3 h-3" />
              {t('rail.manageHistory')}
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Source Reference Card */}
      {showSourcePreview && (
        <div className="p-3 border-b border-[#E4DFD5] bg-[#F2EFE8]">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#66615B]">
              {t('rail.sourceRefHeading')}
            </span>
            <button
              onClick={() => setShowSourcePreview(false)}
              className="text-[10px] font-medium text-[#7A746C] hover:text-[#1A1917] cursor-pointer"
            >
              {t('rail.collapse')}
            </button>
          </div>
          <div className="h-36 rounded-lg border border-[#DDD7CB] checker-thumb-light flex items-center justify-center p-1.5 overflow-hidden">
            <img
              src={model.sourceImageUrl}
              alt={displayModelName}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        </div>
      )}

      {/* Compact Layer Stack Subheader */}
      <div className="px-3.5 py-2 border-b border-[#E4DFD5] bg-[#FAF8F4] flex items-center justify-between">
        <div className="flex items-center gap-1.5 min-w-0">
          <Layers className="w-3.5 h-3.5 text-[#254EDB] shrink-0" />
          <span className="text-[11px] font-semibold text-[#3B3834]">{t('rail.layerStack')}</span>
        </div>
        <span className="text-[10px] text-[#7A746C] font-mono-num">
          {t('rail.visibleCount', { visible: visibleCount, total: model.parts.length })}
        </span>
      </div>

      {/* Layer Stack */}
      <div className="flex-1 overflow-y-auto atelier-scroll p-2.5 space-y-1.5">
        {sortedPartsDesc.map((part) => {
          const meta = PART_ROLE_META[part.role];
          const isHighlighted = highlightedPartId === part.id;
          const isRegen = regeneratingId === part.id;
          const partLabel = getPartDisplayName(part);

          return (
            <div
              key={part.id}
              onMouseEnter={() => onHighlightPart(part.id)}
              onMouseLeave={() => onHighlightPart(null)}
              onClick={() => onHighlightPart(isHighlighted ? null : part.id)}
              className={`group relative flex items-center gap-2.5 rounded-lg border px-2 py-1.5 h-[52px] transition overflow-hidden ${
                isHighlighted
                  ? 'border-[#254EDB]/55 bg-[#EEF2FD] shadow-xs'
                  : 'border-[#E6E1D8] bg-white hover:border-[#CFC8BC]'
              } ${!part.visible ? 'opacity-50 bg-[#F4F1EA]' : ''}`}
            >
              {/* Checkerboard Part Thumbnail */}
              <div className="w-8 h-9 rounded-md checker-thumb-light border border-[#DFD9CE] overflow-hidden shrink-0 flex items-center justify-center">
                <img
                  src={part.imageUrl}
                  alt={partLabel}
                  className="w-full h-full object-contain"
                  loading="lazy"
                />
              </div>

              {/* Layer Metadata (single-line safe, never wraps on hover) */}
              <div className="flex-1 min-w-0 pr-6">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: meta?.color || '#254EDB' }}
                  />
                  <span className="text-[12px] font-medium text-[#1A1917] truncate">
                    {partLabel}
                  </span>
                  {part.alignmentWarning && (
                    <span
                      title={t('rail.alignWarning', { reason: part.alignmentWarning })}
                      className="inline-flex items-center text-[#D97706] shrink-0"
                    >
                      <AlertTriangle className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-[#7D776E] whitespace-nowrap overflow-hidden">
                  <span className="font-mono-num shrink-0">Z{part.zIndex}</span>
                  <span className="shrink-0">·</span>
                  <span className="font-mono-num shrink-0">
                    D{part.depth >= 0 ? `+${part.depth.toFixed(1)}` : part.depth.toFixed(1)}
                  </span>
                  <span className="shrink-0">·</span>
                  <span
                    className={`shrink-0 ${
                      part.source === 'nano-banana-3'
                        ? 'text-[#254EDB] font-medium'
                        : 'text-[#8C867D]'
                    }`}
                  >
                    {part.source === 'nano-banana-3'
                      ? 'NB3'
                      : part.source === 'preset'
                      ? t('rail.sourcePresetPart')
                      : t('rail.sourceLocal')}
                  </span>
                </div>
              </div>

              {/* Floating Hover / Tap Action Pill (zero layout shift!) */}
              <div
                onClick={(e) => e.stopPropagation()}
                className={`absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded-md px-1 py-0.5 transition ${
                  isHighlighted ? 'bg-[#EEF2FD]/95 shadow-xs backdrop-blur-xs' : 'bg-transparent'
                }`}
              >
                <div
                  className={`${
                    isHighlighted ? 'flex' : 'hidden group-hover:flex'
                  } items-center gap-0.5`}
                >
                  <button
                    title={t('rail.moveUp')}
                    onClick={() => onMovePartZ(part.id, 'up')}
                    className="p-1 rounded hover:bg-white text-[#5D5851] hover:text-[#1A1917] transition cursor-pointer"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    title={t('rail.moveDown')}
                    onClick={() => onMovePartZ(part.id, 'down')}
                    className="p-1 rounded hover:bg-white text-[#5D5851] hover:text-[#1A1917] transition cursor-pointer"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  {hasApiKey && (
                    <button
                      title={t('rail.regenerate')}
                      onClick={() => handleRegen(part)}
                      disabled={Boolean(regeneratingId)}
                      className="p-1 rounded hover:bg-white text-[#5D5851] hover:text-[#254EDB] transition cursor-pointer disabled:opacity-40"
                    >
                      {isRegen ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#254EDB]" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                  {onUpdatePartTint && (
                    <label
                      title="Nhuộm màu bộ phận (nhấp chuột phải để reset về trắng)"
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onUpdatePartTint(part.id, undefined);
                      }}
                      className="p-0.5 rounded hover:bg-white cursor-pointer flex items-center"
                    >
                      <input
                        type="color"
                        value={part.tint || '#ffffff'}
                        onChange={(e) => {
                          const v = e.target.value.toLowerCase();
                          onUpdatePartTint(part.id, v === '#ffffff' ? undefined : v);
                        }}
                        className="w-3.5 h-3.5 rounded border border-[#D4CEC3] cursor-pointer bg-transparent p-0"
                      />
                    </label>
                  )}
                  <button
                    title={t('rail.downloadPng')}
                    onClick={() => handleDownloadPart(part)}
                    className="p-1 rounded hover:bg-white text-[#5D5851] hover:text-[#1A1917] transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  title={part.visible ? t('rail.hideLayer') : t('rail.showLayer')}
                  onClick={() => onTogglePartVisible(part.id)}
                  className="p-1 rounded hover:bg-white text-[#4C4843] hover:text-[#254EDB] transition cursor-pointer"
                >
                  {part.visible ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-[#A59F95]" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};
