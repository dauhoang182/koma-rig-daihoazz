import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Download,
  RefreshCw,
  Layers,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  Loader2,
  Image as ImageIcon,
  ImagePlus,
  ImageUp,
  ArrowLeftRight,
  Upload,
  History,
  Sparkles,
  AlertTriangle,
  X,
  FileCode2,
  FolderOpen,
  Pause,
  Play,
  Unlink,
  Plus,
  GripVertical,
  Trash2,
} from 'lucide-react';
import type { AvatarModel, HistoryRecordMeta, PartBlendMode, PartRole, RigPart } from '../types/rig';
import { PART_ROLE_META } from '../engine/presets';
import { BUILTIN_PRESET_MODELS } from '../engine/defaultPreset';
import { useI18n } from '../i18n/I18nContext';
import { getPartRoleKey } from '../i18n/translations';

export interface LiveLinkStatus {
  active: boolean;
  watching: boolean;
  kind: 'psd' | 'png-folder' | null;
  label: string;
  lastReloadAt: number | null;
  reloading: boolean;
  error: string | null;
}

interface PartsLayerRailProps {
  model: AvatarModel;
  historyRecords: HistoryRecordMeta[];
  loadingRecordId: string | null;
  highlightedPartId: string | null;
  selectedPartId?: string | null;
  hasApiKey: boolean;
  onTogglePartVisible: (partId: string) => void;
  onUpdatePartTint?: (partId: string, tint: string | undefined) => void;
  onMovePartZ: (partId: string, dir: 'up' | 'down') => void;
  onReorderPart?: (draggedPartId: string, targetPartId: string, position: 'before' | 'after') => void;
  onHighlightPart: (partId: string | null) => void;
  onSelectPart?: (partId: string) => void;
  onRegeneratePart: (part: RigPart) => Promise<void>;
  onOpenCreator: () => void;
  onSelectHistoryRecord: (id: string) => void;
  onDeleteHistoryRecord?: (id: string) => Promise<void> | void;
  onSelectPreset: (presetId: string) => void;
  onOpenHistory: () => void;
  onQuickImport: () => void;
  onImportPsdLive?: () => void;
  onImportFolderLive?: () => void;
  liveLinkStatus?: LiveLinkStatus | null;
  onLiveReloadNow?: () => void;
  onToggleLiveWatch?: () => void;
  onDisconnectLiveLink?: () => void;
  onSelectVariant?: (groupName: string, partId: string | null) => void;
  onChangePartRole?: (partId: string, role: PartRole) => void;
  onChangePartBlendMode?: (partId: string, mode: PartBlendMode) => void;
  onReplacePartImage?: (partId: string, file: File) => Promise<void> | void;
  className?: string;
  onClose?: () => void;
}

const PART_DRAG_MIME = 'application/x-komarig-part-id';

const isExternalFileDrag = (dt: DataTransfer | null | undefined): boolean => {
  if (!dt) return false;
  const types = Array.from(dt.types || []);
  if (!types.includes('Files')) return false;
  if (
    types.some(
      (t) =>
        t.startsWith('application/x-komarig-') ||
        t === 'text/html' ||
        t === 'text/uri-list'
    )
  ) {
    return false;
  }
  return true;
};

const BLEND_CYCLE: PartBlendMode[] = ['normal', 'multiply', 'additive', 'screen'];
const BLEND_LABELS: Record<PartBlendMode, string> = {
  normal: 'N',
  multiply: 'Mul',
  additive: 'Add',
  screen: 'Scr',
};

export const PartsLayerRail: React.FC<PartsLayerRailProps> = ({
  model,
  historyRecords,
  loadingRecordId,
  highlightedPartId,
  selectedPartId = null,
  hasApiKey,
  onTogglePartVisible,
  onUpdatePartTint,
  onMovePartZ,
  onReorderPart,
  onHighlightPart,
  onSelectPart,
  onRegeneratePart,
  onOpenCreator,
  onSelectHistoryRecord,
  onDeleteHistoryRecord,
  onSelectPreset,
  onOpenHistory,
  onQuickImport,
  onImportPsdLive,
  onImportFolderLive,
  liveLinkStatus,
  onLiveReloadNow,
  onToggleLiveWatch,
  onDisconnectLiveLink,
  onSelectVariant,
  onChangePartRole,
  onChangePartBlendMode,
  onReplacePartImage,
  className,
  onClose,
}) => {
  const { t, getPartDisplayName, getPresetDisplayName } = useI18n();
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [showSourcePreview, setShowSourcePreview] = useState(false);
  const [showQuickSwitcher, setShowQuickSwitcher] = useState(false);
  const [confirmDeleteRecordId, setConfirmDeleteRecordId] = useState<string | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);
  const [showImportMenu, setShowImportMenu] = useState(false);
  const [variantsExpanded, setVariantsExpanded] = useState(true);
  const [dragOverPartId, setDragOverPartId] = useState<string | null>(null);
  const [draggingPartId, setDraggingPartId] = useState<string | null>(null);
  const [reorderTarget, setReorderTarget] = useState<{
    partId: string;
    position: 'before' | 'after';
  } | null>(null);
  const draggingPartIdRef = useRef<string | null>(null);
  const importMenuRef = useRef<HTMLDivElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetPartIdRef = useRef<string | null>(null);

  const displayModelName = getPresetDisplayName(model.id, model.name);

  const sortedPartsDesc = [...model.parts].sort((a, b) => b.zIndex - a.zIndex);
  const visibleCount = model.parts.filter((p) => p.visible).length;
  const totalAvailableModels = historyRecords.length + BUILTIN_PRESET_MODELS.length;

  const variantGroups = useMemo(() => {
    const map = new Map<string, RigPart[]>();
    for (const part of model.parts) {
      const group = part.variantGroup?.trim();
      if (!group) continue;
      const list = map.get(group);
      if (list) {
        list.push(part);
      } else {
        map.set(group, [part]);
      }
    }
    return Array.from(map.entries()).map(([name, parts]) => ({ name, parts }));
  }, [model.parts]);

  const roleOptions = useMemo(
    () =>
      (Object.keys(PART_ROLE_META) as PartRole[]).map((role) => ({
        role,
        label: t(getPartRoleKey(role)),
      })),
    [t]
  );

  const formattedReloadTime = useMemo(() => {
    if (!liveLinkStatus?.lastReloadAt) return null;
    try {
      return new Date(liveLinkStatus.lastReloadAt).toLocaleTimeString([], {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return null;
    }
  }, [liveLinkStatus?.lastReloadAt]);

  useEffect(() => {
    if (!showQuickSwitcher && !showImportMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        showImportMenu &&
        importMenuRef.current &&
        !importMenuRef.current.contains(e.target as Node)
      ) {
        setShowImportMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowQuickSwitcher(false);
        setShowImportMenu(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showQuickSwitcher, showImportMenu]);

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
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const targetId = replaceTargetPartIdRef.current;
          e.target.value = '';
          replaceTargetPartIdRef.current = null;
          if (file && targetId && onReplacePartImage) {
            void onReplacePartImage(targetId, file);
          }
        }}
      />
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
              draggable={false}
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
                  : model.createdWith === 'psd'
                  ? 'PSD'
                  : model.createdWith === 'png-folder'
                  ? 'PNG'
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

        {/* 1-Click Primary Actions: Replace Illustration + Switch + Unified + Nhập Dropdown */}
        <div className="mt-2.5 flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenCreator}
            className="flex-1 min-w-0 inline-flex items-center justify-center gap-1 rounded-lg bg-[#254EDB] hover:bg-[#1D40BC] px-2 py-1.5 text-[11px] font-semibold text-white shadow-xs transition cursor-pointer whitespace-nowrap"
          >
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('rail.replaceArt')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowImportMenu(false);
              setShowQuickSwitcher((v) => !v);
            }}
            className={`shrink-0 inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition cursor-pointer whitespace-nowrap ${
              showQuickSwitcher
                ? 'border-[#254EDB] bg-[#EEF2FD] text-[#254EDB]'
                : 'border-[#DFD9CE] bg-[#FAF8F4] hover:border-[#254EDB]/40 hover:text-[#254EDB] text-[#3B3834]'
            }`}
          >
            <ArrowLeftRight className="w-3 h-3 shrink-0" />
            <span>{t('rail.switch')}</span>
            <span className="font-mono-num text-[10px] opacity-75">({totalAvailableModels})</span>
          </button>

          <div className="relative shrink-0" ref={importMenuRef}>
            <button
              type="button"
              onClick={() => {
                setShowQuickSwitcher(false);
                setShowImportMenu((v) => !v);
              }}
              title="Nhập PSD, Folder PNG (Live Reload) hoặc gói .zip / .komaproj"
              className={`inline-flex items-center justify-center gap-0.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition cursor-pointer whitespace-nowrap ${
                showImportMenu
                  ? 'border-[#254EDB] bg-[#EEF2FD] text-[#254EDB]'
                  : 'border-[#DFD9CE] bg-[#FAF8F4] hover:border-[#254EDB]/40 hover:text-[#254EDB] text-[#3B3834]'
              }`}
            >
              <Plus className="w-3 h-3 shrink-0" />
              <span>Nhập</span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            </button>

            {showImportMenu && (
              <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-[#DFD9CE] bg-white p-1 shadow-xl z-40 text-left">
                {onImportPsdLive && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowImportMenu(false);
                      onImportPsdLive();
                    }}
                    className="w-full flex items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[#F5F2EB] transition cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[#254EDB] mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[#1A1917] truncate">
                        Nhập file .psd
                      </div>
                      <div className="text-[9.5px] text-[#7A746C] leading-tight">
                        Live Hot-Reload Ctrl+S
                      </div>
                    </div>
                  </button>
                )}
                {onImportFolderLive && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowImportMenu(false);
                      onImportFolderLive();
                    }}
                    className="w-full flex items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[#F5F2EB] transition cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#254EDB] mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[#1A1917] truncate">
                        Nhập Folder PNG
                      </div>
                      <div className="text-[9.5px] text-[#7A746C] leading-tight">
                        Tự cập nhật khi sửa lớp
                      </div>
                    </div>
                  </button>
                )}
                {(onImportPsdLive || onImportFolderLive) && (
                  <div className="my-1 border-t border-[#ECE7DE]" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowImportMenu(false);
                    onQuickImport();
                  }}
                  className="w-full flex items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[#F5F2EB] transition cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0 text-[#5C5750] mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#1A1917] truncate">
                      Nhập .zip / .komaproj
                    </div>
                    <div className="text-[9.5px] text-[#7A746C] leading-tight">
                      Gói nhân vật hoặc dự án
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Hot-Reload Status Banner */}
      {liveLinkStatus?.active && (
        <div
          className={`px-3 py-1.5 border-b text-[11px] transition-colors ${
            liveLinkStatus.error
              ? 'bg-[#FFF1F2] border-[#FECDD3] text-[#9F1239]'
              : liveLinkStatus.watching
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 flex items-center justify-center w-3 h-3">
              {liveLinkStatus.reloading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : liveLinkStatus.error ? (
                <span className="w-2 h-2 rounded-full bg-[#E11D48]" />
              ) : liveLinkStatus.watching ? (
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#059669]" />
                </span>
              ) : (
                <span className="w-2 h-2 rounded-full bg-[#D97706]" />
              )}
            </span>

            <span className="flex-1 min-w-0 font-medium truncate" title={liveLinkStatus.label}>
              {liveLinkStatus.label}
            </span>

            {formattedReloadTime && (
              <span className="shrink-0 font-mono-num text-[9.5px] opacity-75">
                {formattedReloadTime}
              </span>
            )}

            <div className="flex items-center gap-0.5 shrink-0">
              {onLiveReloadNow && (
                <button
                  type="button"
                  onClick={onLiveReloadNow}
                  disabled={liveLinkStatus.reloading}
                  title="Tải lại ngay (Reload Now)"
                  className="p-1 rounded hover:bg-black/5 transition cursor-pointer disabled:opacity-40"
                >
                  <RefreshCw className={`w-3 h-3 ${liveLinkStatus.reloading ? 'animate-spin' : ''}`} />
                </button>
              )}
              {onToggleLiveWatch && (
                <button
                  type="button"
                  onClick={onToggleLiveWatch}
                  title={liveLinkStatus.watching ? 'Tạm dừng theo dõi' : 'Tiếp tục theo dõi'}
                  className="p-1 rounded hover:bg-black/5 transition cursor-pointer"
                >
                  {liveLinkStatus.watching ? (
                    <Pause className="w-3 h-3" />
                  ) : (
                    <Play className="w-3 h-3" />
                  )}
                </button>
              )}
              {onDisconnectLiveLink && (
                <button
                  type="button"
                  onClick={onDisconnectLiveLink}
                  title="Ngắt liên kết Live"
                  className="p-1 rounded hover:bg-black/5 transition cursor-pointer"
                >
                  <Unlink className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {liveLinkStatus.error && (
            <div
              className="mt-0.5 text-[10px] text-[#BE123C] truncate"
              title={liveLinkStatus.error}
            >
              {liveLinkStatus.error}
            </div>
          )}
        </div>
      )}

      {/* Inline Quick Avatar Switcher */}
      {showQuickSwitcher && (
        <div className="border-b border-[#E4DFD5] bg-[#F2EFE8] p-2.5 space-y-2">
          <div className="max-h-[210px] overflow-y-auto atelier-scroll space-y-1 pr-0.5">
            {historyRecords.map((rec) => {
              const active = model.id === rec.id;
              const loading = loadingRecordId === rec.id;
              const isConfirmingDelete = confirmDeleteRecordId === rec.id;
              const isDeleting = deletingRecordId === rec.id;
              return (
                <div
                  key={rec.id}
                  className={`w-full rounded-lg border p-1.5 flex items-center gap-1.5 transition ${
                    active
                      ? 'border-[#254EDB] bg-[#EEF2FD]'
                      : 'border-[#E2DDD3] bg-white hover:border-[#254EDB]/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteRecordId(null);
                      onSelectHistoryRecord(rec.id);
                      setShowQuickSwitcher(false);
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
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
                  {onDeleteHistoryRecord && (
                    <button
                      type="button"
                      disabled={isDeleting}
                      title={isConfirmingDelete ? 'Bấm lần nữa để xóa' : 'Xóa khỏi danh sách'}
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (!isConfirmingDelete) {
                          setConfirmDeleteRecordId(rec.id);
                          return;
                        }
                        setDeletingRecordId(rec.id);
                        try {
                          await onDeleteHistoryRecord(rec.id);
                        } finally {
                          setDeletingRecordId(null);
                          setConfirmDeleteRecordId(null);
                        }
                      }}
                      className={`shrink-0 rounded px-1.5 py-1 text-[9.5px] font-semibold transition cursor-pointer flex items-center justify-center ${
                        isConfirmingDelete
                          ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
                          : 'text-[#8C867C] hover:text-[#DC2626] hover:bg-[#FEE2E2]/70'
                      }`}
                    >
                      {isDeleting ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : isConfirmingDelete ? (
                        'Xóa?'
                      ) : (
                        <Trash2 className="w-3 h-3" />
                      )}
                    </button>
                  )}
                </div>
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
              draggable={false}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        </div>
      )}

      {/* Variant / Switch Groups Panel */}
      {variantGroups.length > 0 && (
        <div className="border-b border-[#E4DFD5] bg-[#F7F4EE]">
          <button
            type="button"
            onClick={() => setVariantsExpanded((v) => !v)}
            className="w-full px-3.5 py-1.5 flex items-center justify-between text-left hover:bg-[#F1EDE4] transition cursor-pointer"
          >
            <span className="text-[11px] font-semibold text-[#3B3834]">
              Biến thể / Switch ({variantGroups.length})
            </span>
            {variantsExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#7A746C]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#7A746C]" />
            )}
          </button>
          {variantsExpanded && (
            <div className="px-3 pb-2.5 pt-0.5 space-y-2 max-h-[168px] overflow-y-auto atelier-scroll">
              {variantGroups.map((group) => {
                const allHidden = group.parts.every((p) => !p.visible);
                return (
                  <div key={group.name} className="space-y-1">
                    <div className="text-[10px] font-semibold text-[#66615B] truncate" title={group.name}>
                      {group.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {group.parts.map((part) => {
                        const partName = getPartDisplayName(part);
                        return (
                          <button
                            key={part.id}
                            type="button"
                            onClick={() => onSelectVariant?.(group.name, part.id)}
                            title={partName}
                            className={`px-2 py-0.5 rounded-full border text-[10.5px] font-medium transition cursor-pointer max-w-[112px] truncate ${
                              part.visible
                                ? 'bg-[#254EDB] text-white border-[#254EDB]'
                                : 'bg-white text-[#4C4843] border-[#DDD7CB] hover:border-[#254EDB]/50'
                            }`}
                          >
                            {partName}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => onSelectVariant?.(group.name, null)}
                        className={`px-1.5 py-0.5 rounded-full border text-[10px] font-medium transition cursor-pointer ${
                          allHidden
                            ? 'bg-[#254EDB] text-white border-[#254EDB]'
                            : 'bg-white text-[#7A746C] border-[#DDD7CB] hover:border-[#254EDB]/50'
                        }`}
                      >
                        Tắt
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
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
          const isSelected = selectedPartId === part.id;
          const isDragOver = dragOverPartId === part.id;
          const isDraggingSelf = draggingPartId === part.id;
          const isReorderBefore =
            reorderTarget?.partId === part.id && reorderTarget.position === 'before';
          const isReorderAfter =
            reorderTarget?.partId === part.id && reorderTarget.position === 'after';
          const isRegen = regeneratingId === part.id;
          const partLabel = getPartDisplayName(part);

          return (
            <div
              key={part.id}
              draggable={Boolean(onReorderPart)}
              onMouseEnter={() => onHighlightPart(part.id)}
              onMouseLeave={() => onHighlightPart(null)}
              onMouseDown={() => {
                onSelectPart?.(part.id);
              }}
              onClick={() => {
                onSelectPart?.(part.id);
              }}
              onDragStart={(e) => {
                if (!onReorderPart) {
                  e.preventDefault();
                  return;
                }
                const targetEl = e.target as HTMLElement | null;
                if (targetEl?.closest('button, select, input, label')) {
                  e.preventDefault();
                  return;
                }
                draggingPartIdRef.current = part.id;
                setDraggingPartId(part.id);
                setDragOverPartId(null);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData(PART_DRAG_MIME, part.id);
              }}
              onDragOver={(e) => {
                const isInternalPartDrag =
                  Boolean(draggingPartIdRef.current) ||
                  Boolean(e.dataTransfer?.types?.includes(PART_DRAG_MIME));
                if (isInternalPartDrag && onReorderPart) {
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'move';
                  if (draggingPartIdRef.current === part.id) {
                    if (reorderTarget) setReorderTarget(null);
                    return;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position: 'before' | 'after' =
                    e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  if (
                    reorderTarget?.partId !== part.id ||
                    reorderTarget?.position !== position
                  ) {
                    setReorderTarget({ partId: part.id, position });
                  }
                  return;
                }
                if (onReplacePartImage && isExternalFileDrag(e.dataTransfer)) {
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'copy';
                  if (dragOverPartId !== part.id) {
                    setDragOverPartId(part.id);
                  }
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  if (dragOverPartId === part.id) {
                    setDragOverPartId(null);
                  }
                  if (reorderTarget?.partId === part.id) {
                    setReorderTarget(null);
                  }
                }
              }}
              onDrop={(e) => {
                const draggedId =
                  draggingPartIdRef.current || e.dataTransfer?.getData(PART_DRAG_MIME);
                if (draggedId && onReorderPart) {
                  e.preventDefault();
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position: 'before' | 'after' =
                    e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  draggingPartIdRef.current = null;
                  setDraggingPartId(null);
                  setReorderTarget(null);
                  setDragOverPartId(null);
                  if (draggedId !== part.id) {
                    onReorderPart(draggedId, part.id, position);
                  }
                  return;
                }
                if (!onReplacePartImage || !isExternalFileDrag(e.dataTransfer)) return;
                e.preventDefault();
                e.stopPropagation();
                setDragOverPartId(null);
                const files = Array.from(e.dataTransfer?.files || []);
                const imageFile = files.find(
                  (file) => file.type.startsWith('image/') || /\.(png|webp|jpe?g)$/i.test(file.name)
                );
                if (imageFile) {
                  void onReplacePartImage(part.id, imageFile);
                }
              }}
              onDragEnd={() => {
                draggingPartIdRef.current = null;
                setDraggingPartId(null);
                setReorderTarget(null);
                setDragOverPartId(null);
              }}
              className={`group relative flex items-center gap-2.5 rounded-lg border px-2 py-1.5 h-[62px] transition overflow-hidden ${
                onReorderPart ? 'cursor-grab active:cursor-grabbing' : ''
              } ${
                isDragOver
                  ? 'border-[#254EDB] border-dashed bg-[#EEF2FD] ring-1 ring-[#254EDB]/40'
                  : isSelected || isHighlighted
                  ? 'border-[#254EDB]/55 bg-[#EEF2FD] shadow-xs'
                  : 'border-[#E6E1D8] bg-white hover:border-[#CFC8BC]'
              } ${isDraggingSelf ? 'opacity-45 scale-[0.99]' : ''} ${
                !part.visible ? 'opacity-50 bg-[#F4F1EA]' : ''
              }`}
            >
              {isReorderBefore && (
                <div className="pointer-events-none absolute inset-x-1 top-0 z-20 h-[3px] rounded-full bg-[#254EDB]" />
              )}
              {isReorderAfter && (
                <div className="pointer-events-none absolute inset-x-1 bottom-0 z-20 h-[3px] rounded-full bg-[#254EDB]" />
              )}
              {isDragOver && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#EEF2FD]/80 backdrop-blur-[1px]">
                  <span className="rounded-full bg-[#254EDB] px-2.5 py-0.5 text-[10.5px] font-semibold text-white shadow-xs">
                    Thả PNG để thay lớp
                  </span>
                </div>
              )}
              {onReorderPart && (
                <GripVertical
                  className="w-3 h-3 shrink-0 -ml-1 text-[#C2BCB2] group-hover:text-[#7A746C] transition"
                  aria-hidden="true"
                />
              )}
              {/* Larger Checkerboard Part Thumbnail for Clear Visual Identification */}
              <div className="w-11 h-12 rounded-md checker-thumb-light border border-[#DFD9CE] overflow-hidden shrink-0 flex items-center justify-center p-0.5">
                <img
                  src={part.imageUrl}
                  alt={partLabel}
                  draggable={false}
                  className="w-full h-full object-contain select-none"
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
                {onChangePartRole && (isSelected || isHighlighted) ? (
                  <div
                    className="mt-0.5 flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <select
                      value={part.role}
                      aria-label="Part role"
                      onChange={(e) => onChangePartRole(part.id, e.target.value as PartRole)}
                      className="h-[16px] max-w-full rounded border border-[#CFC8BC] bg-white px-1 text-[10px] leading-none text-[#3B3834] focus:outline-none focus:border-[#254EDB] cursor-pointer"
                    >
                      {roleOptions.map((opt) => (
                        <option key={opt.role} value={opt.role}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {onChangePartBlendMode && (() => {
                      const currBlend: PartBlendMode = part.blendMode ?? 'normal';
                      const nextBlend =
                        BLEND_CYCLE[(BLEND_CYCLE.indexOf(currBlend) + 1) % BLEND_CYCLE.length];
                      return (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onChangePartBlendMode(part.id, nextBlend);
                          }}
                          title="Chế độ hòa trộn WebGL (Normal / Multiply / Additive / Screen)"
                          className={`h-[16px] px-1 rounded border text-[9px] font-mono-num font-semibold leading-none cursor-pointer shrink-0 transition ${
                            currBlend !== 'normal'
                              ? 'bg-[#254EDB] text-white border-[#254EDB]'
                              : 'bg-white text-[#5C5750] border-[#CFC8BC] hover:border-[#254EDB]/50'
                          }`}
                        >
                          {BLEND_LABELS[currBlend]}
                        </button>
                      );
                    })()}
                  </div>
                ) : (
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
                          : part.source === 'psd' || part.source === 'png-folder'
                          ? 'text-[#059669] font-medium'
                          : 'text-[#8C867D]'
                      }`}
                    >
                      {part.source === 'nano-banana-3'
                        ? 'NB3'
                        : part.source === 'preset'
                        ? t('rail.sourcePresetPart')
                        : part.source === 'psd'
                        ? 'PSD'
                        : part.source === 'png-folder'
                        ? 'PNG'
                        : t('rail.sourceLocal')}
                    </span>
                    {onChangePartBlendMode && part.blendMode && part.blendMode !== 'normal' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const currBlend: PartBlendMode = part.blendMode ?? 'normal';
                          const nextBlend =
                            BLEND_CYCLE[(BLEND_CYCLE.indexOf(currBlend) + 1) % BLEND_CYCLE.length];
                          onChangePartBlendMode(part.id, nextBlend);
                        }}
                        title="Chế độ hòa trộn WebGL (Normal / Multiply / Additive / Screen)"
                        className="px-1 rounded bg-[#254EDB] text-white text-[9px] font-mono-num font-semibold leading-tight cursor-pointer shrink-0"
                      >
                        {BLEND_LABELS[part.blendMode]}
                      </button>
                    )}
                    {part.variantGroup && (
                      <span
                        title={part.variantGroup}
                        className="px-1 rounded bg-[#EEF2FD] text-[#254EDB] border border-[#254EDB]/20 text-[9px] leading-tight truncate max-w-[70px]"
                      >
                        {part.variantGroup}
                      </span>
                    )}
                  </div>
                )}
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
                  {onReplacePartImage && (
                    <button
                      type="button"
                      title="Thay ảnh PNG cho lớp này (hoặc kéo thả file ảnh vào đây)"
                      onClick={() => {
                        replaceTargetPartIdRef.current = part.id;
                        replaceInputRef.current?.click();
                      }}
                      className="p-1 rounded hover:bg-white text-[#5D5851] hover:text-[#254EDB] transition cursor-pointer"
                    >
                      <ImageUp className="w-3.5 h-3.5" />
                    </button>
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
