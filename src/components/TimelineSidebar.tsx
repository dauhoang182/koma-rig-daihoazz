import React, { useState } from 'react';
import {
  Sparkles,
  Eye,
  Wind,
  Activity,
  Grid3X3,
  RotateCcw,
  Layers,
  Clapperboard,
  Magnet,
  MousePointer2,
  MapPin,
  Plus,
  Trash2,
  Bookmark,
  Zap,
  FlipHorizontal2,
  KeyRound,
  Crosshair,
} from 'lucide-react';
import type { CustomRigPin, RigPart, StageBackground, ViewerSettings } from '../types/rig';
import {
  type SavedTimelineMacro,
  type TimelineClip,
  createBlinkClip,
  createHappyBounceClip,
  createHeadSwayClip,
  createHipSwayClips,
  createNodClip,
  createPopClip,
  createWindGustClip,
  createWinkClip,
  createZoomPopClip,
} from '../engine/timelineEngine';
import { Tip } from './ui/Tip';
import { buildPinTreeList, collectPinChainIds, isDescendantPin } from '../engine/pinChainSolver';

interface TimelineSidebarProps {
  className?: string;
  currentTime: number;
  fps: number;
  settings: ViewerSettings;
  snapSec: number;
  autoCreateClip: boolean;
  customPins: CustomRigPin[];
  showRigPins: boolean;
  placingRigPin: boolean;
  selectedPinId: string | null;
  showSafeFrame?: boolean;
  onToggleSafeFrame?: () => void;
  parts?: RigPart[];
  rigTargetPartId?: string;
  onChangeRigTargetPartId?: (partId: string) => void;
  rigPinDragMode?: 'pose' | 'move';
  onChangeRigPinDragMode?: (mode: 'pose' | 'move') => void;
  onMirrorDuplicatePin?: (pinId: string) => void;
  onKeyPinToTimeline?: (pin: CustomRigPin) => void;
  onKeyPinChainToTimeline?: (pinId: string) => void;
  onResetPinChain?: (pinId: string) => void;
  macros: SavedTimelineMacro[];
  onChangeSnap: (snap: number) => void;
  onToggleAutoCreateClip: () => void;
  onToggleSetting: (
    key:
      | 'autoIdle'
      | 'dragFollow'
      | 'autoBlink'
      | 'autoBreath'
      | 'physicsEnabled'
      | 'showMesh'
      | 'editLandmarks'
      | 'ultraMesh'
  ) => void;
  onChangeBackground: (bg: StageBackground) => void;
  onResetCamera: () => void;
  onInsertPreset: (clips: TimelineClip[], preferredTrackId?: string) => void;
  onToggleShowRigPins: () => void;
  onTogglePlacingRigPin: () => void;
  onSelectRigPin: (id: string | null) => void;
  onUpdateRigPin: (id: string, patch: Partial<CustomRigPin>) => void;
  onDeleteRigPin: (id: string) => void;
  onSaveMacro: () => void;
  onInsertMacro: (macro: SavedTimelineMacro) => void;
  onDeleteMacro: (id: string) => void;
  renderPartsRail: () => React.ReactNode;
}

const BG_SWATCHES: Array<{ id: StageBackground; label: string; color: string; ring: string }> = [
  { id: 'paper', label: 'Paper', color: '#F3F0E8', ring: '#CFC8BC' },
  { id: 'grid', label: 'Grid', color: '#E2DDD2', ring: '#BFB8AA' },
  { id: 'chroma', label: 'Chroma Green', color: '#00D62B', ring: '#059669' },
  { id: 'ink', label: 'Ink Dark', color: '#181C26', ring: '#334155' },
];

export const TimelineSidebar: React.FC<TimelineSidebarProps> = ({
  className,
  currentTime,
  fps,
  settings,
  snapSec,
  autoCreateClip,
  customPins,
  showRigPins,
  placingRigPin,
  selectedPinId,
  showSafeFrame = false,
  onToggleSafeFrame,
  parts,
  rigTargetPartId = 'auto',
  onChangeRigTargetPartId,
  rigPinDragMode = 'pose',
  onChangeRigPinDragMode,
  onMirrorDuplicatePin,
  onKeyPinToTimeline,
  onKeyPinChainToTimeline,
  onResetPinChain,
  macros,
  onChangeSnap,
  onToggleAutoCreateClip,
  onToggleSetting,
  onChangeBackground,
  onResetCamera,
  onInsertPreset,
  onToggleShowRigPins,
  onTogglePlacingRigPin,
  onSelectRigPin,
  onUpdateRigPin,
  onDeleteRigPin,
  onSaveMacro,
  onInsertMacro,
  onDeleteMacro,
  renderPartsRail,
}) => {
  const [leftTab, setLeftTab] = useState<'anim' | 'pins' | 'parts'>('anim');
  const [showPinPartsPicker, setShowPinPartsPicker] = useState(false);
  const selectedPin = customPins.find((p) => p.id === selectedPinId) || null;

  return (
    <aside
      className={
        className ||
        'flex w-[252px] shrink-0 h-full bg-[#FAF8F4] border-r border-[#E4DFD5] flex-col z-20'
      }
    >
      {/* Clean 3-tab Switcher */}
      <div className="px-2.5 py-2 border-b border-[#E4DFD5] bg-white/85 flex items-center gap-1.5 shrink-0">
        <div className="flex-1 grid grid-cols-3 gap-0.5 rounded-lg bg-[#EAE5DC] p-0.5">
          {[
            { id: 'anim' as const, label: 'Presets', icon: Clapperboard },
            { id: 'pins' as const, label: 'Pins', icon: MapPin },
            { id: 'parts' as const, label: 'Parts', icon: Layers },
          ].map((item) => {
            const Icon = item.icon;
            const active = leftTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setLeftTab(item.id)}
                className={`inline-flex items-center justify-center gap-1 rounded-md py-1 text-[10.5px] font-semibold transition cursor-pointer ${
                  active ? 'bg-white text-[#1A1917] shadow-xs' : 'text-[#6D675F] hover:text-[#1A1917]'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
        <span className="font-mono-num text-[10px] font-semibold text-[#1F8A5B] shrink-0">{fps}</span>
      </div>

      {leftTab === 'parts' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{renderPartsRail()}</div>
      ) : leftTab === 'pins' ? (
        <div className="flex-1 overflow-y-auto atelier-scroll p-2.5 space-y-2.5">
          {/* Built-in 8 Landmark Calibration Pins (always available from start) */}
          <div className="rounded-lg border border-[#E5E0D6] bg-white p-2 flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] font-semibold text-[#2A2825] truncate">
              Khớp gốc (8 Pins)
            </span>
            <button
              type="button"
              onClick={() => onToggleSetting('editLandmarks')}
              title="Bật để hiện toàn bộ 8 điểm Khớp gốc (Đầu, Mắt, Miệng, Tóc, Ngực) trên nhân vật"
              className={`h-6 inline-flex items-center gap-1 rounded-md px-2 text-[10.5px] font-semibold transition cursor-pointer shrink-0 ${
                settings.editLandmarks
                  ? 'bg-[#E85D2A] text-white'
                  : 'border border-[#DFD9CE] bg-[#FAF8F4] text-[#1A1917] hover:border-[#E85D2A]'
              }`}
            >
              <Crosshair className="w-3 h-3 shrink-0" />
              <span>{settings.editLandmarks ? 'Đang hiện' : 'Hiện 8 Pin'}</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <Tip text="Bấm rồi click lên vị trí muốn rig trên nhân vật">
              <button
                type="button"
                onClick={onTogglePlacingRigPin}
                className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                  placingRigPin
                    ? 'bg-[#E85D2A] text-white'
                    : 'bg-[#254EDB] hover:bg-[#1D40BC] text-white'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {placingRigPin
                    ? 'Đang nối xương...'
                    : selectedPin
                      ? 'Nối xương con'
                      : 'Đặt xương gốc'}
                </span>
              </button>
            </Tip>
            {selectedPin && (
              <Tip text="Bắt đầu một chuỗi xương gốc mới độc lập">
                <button
                  type="button"
                  onClick={() => {
                    onSelectRigPin(null);
                    if (!placingRigPin) onTogglePlacingRigPin();
                  }}
                  className="px-2 py-1.5 rounded-lg border border-[#DFD9CE] bg-white text-[10.5px] font-medium text-[#5C5750] hover:text-[#1A1917] hover:border-[#254EDB]/40 transition cursor-pointer shrink-0"
                >
                  + Gốc mới
                </button>
              </Tip>
            )}
            <Tip text="Hiện/ẩn các điểm Rig Pin trên sân khấu">
              <button
                type="button"
                onClick={onToggleShowRigPins}
                className={`p-1.5 rounded-lg border transition cursor-pointer ${
                  showRigPins
                    ? 'border-[#254EDB]/40 bg-[#EEF2FD] text-[#254EDB]'
                    : 'border-[#DFD9CE] bg-white text-[#6D675F]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
            </Tip>
          </div>

          {onChangeRigPinDragMode && customPins.length > 0 && (
            <div className="rounded-lg border border-[#E5E0D6] bg-white px-2 py-1.5 flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-medium text-[#6D675F] shrink-0">Kéo khớp:</span>
              <div className="inline-flex rounded-md bg-[#F5F2EB] border border-[#E4DFD5] p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => onChangeRigPinDragMode('pose')}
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

          {onChangeRigTargetPartId && parts && parts.length > 0 && (
            <div className="rounded-lg border border-[#E5E0D6] bg-white px-2 py-1.5 flex items-center gap-1.5">
              <span className="text-[10px] font-medium text-[#6D675F] shrink-0">Đặt vào:</span>
              <select
                value={rigTargetPartId}
                onChange={(e) => onChangeRigTargetPartId(e.target.value)}
                title="Chọn trước bộ phận sẽ gắn xương khi click lên sân khấu"
                className="flex-1 min-w-0 h-6 rounded border border-[#DFD9CE] bg-[#FAF8F4] px-1.5 text-[10.5px] text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
              >
                <option value="auto">Tự nhận theo điểm click</option>
                <option value="all">Tất cả bộ phận</option>
                {[...parts].sort((a, b) => b.zIndex - a.zIndex).map((part) => (
                  <option key={part.id} value={part.id}>
                    {part.name} (z:{part.zIndex})
                  </option>
                ))}
              </select>
            </div>
          )}

          {customPins.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#D8D2C6] p-3 text-center text-[11px] text-[#8C867C]">
              Chưa có Rig Xương nào
            </div>
          ) : (
            <div className="space-y-1">
              {buildPinTreeList(customPins).map(({ pin, depth }) => {
                const active = pin.id === selectedPinId;
                return (
                  <div
                    key={pin.id}
                    onClick={() => onSelectRigPin(pin.id)}
                    style={depth > 0 ? { marginLeft: `${Math.min(depth, 4) * 10}px` } : undefined}
                    className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-1 text-[11px] cursor-pointer ${
                      active
                        ? 'border-[#254EDB] bg-[#EEF2FD] text-[#1E3A8A] font-semibold'
                        : 'border-[#E5E0D6] bg-white text-[#2A2825] hover:border-[#254EDB]/40'
                    }`}
                  >
                    <span className="truncate">
                      {depth > 0 ? `↳ ${pin.name}` : `● ${pin.name}`}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {onMirrorDuplicatePin && (
                        <Tip text="Nhân bản Pin đối xứng Trái ↔ Phải">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMirrorDuplicatePin(pin.id);
                            }}
                            className="p-0.5 text-[#7D776E] hover:text-[#254EDB] cursor-pointer"
                          >
                            <FlipHorizontal2 className="w-3 h-3" />
                          </button>
                        </Tip>
                      )}
                      <Tip text="Đặt lại biến dạng Pin về 0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateRigPin(pin.id, { dx: 0, dy: 0, rotDeg: 0 });
                          }}
                          className="p-0.5 text-[#7D776E] hover:text-[#254EDB] cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      </Tip>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteRigPin(pin.id);
                        }}
                        className="p-0.5 text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {selectedPin && (
            <div className="rounded-xl border border-[#E5E0D6] bg-white p-2.5 space-y-2 text-[11px]">
              <input
                type="text"
                value={selectedPin.name}
                onChange={(e) => onUpdateRigPin(selectedPin.id, { name: e.target.value })}
                className="w-full rounded border border-[#DFD9CE] px-2 py-1 text-[11px] font-semibold focus:outline-none focus:border-[#254EDB]"
              />
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-medium text-[#6D675F] shrink-0">Xương cha:</span>
                <select
                  value={selectedPin.parentPinId ?? ''}
                  onChange={(e) =>
                    onUpdateRigPin(selectedPin.id, { parentPinId: e.target.value || undefined })
                  }
                  className="flex-1 min-w-0 h-6 rounded border border-[#DFD9CE] bg-[#FAF8F4] px-1.5 text-[10.5px] text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
                >
                  <option value="">(Khớp gốc)</option>
                  {customPins
                    .filter((p) => !isDescendantPin(customPins, selectedPin.id, p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </div>
              {(onMirrorDuplicatePin || onKeyPinToTimeline) && (
                <div className="flex items-center gap-1.5">
                  {onMirrorDuplicatePin && (
                    <button
                      type="button"
                      onClick={() => onMirrorDuplicatePin(selectedPin.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#DFD9CE] bg-[#FAF8F4] hover:border-[#254EDB]/40 hover:text-[#254EDB] px-2 py-1 text-[10.5px] font-medium text-[#2A2825] transition cursor-pointer"
                    >
                      <FlipHorizontal2 className="w-3 h-3" />
                      <span>Đối xứng L↔R</span>
                    </button>
                  )}
                  {onKeyPinToTimeline && (
                    <button
                      type="button"
                      onClick={() => onKeyPinToTimeline(selectedPin)}
                      title="Chèn clip diễn hoạt khớp này tại vị trí playhead hiện tại"
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#7C3AED]/35 bg-[#F5F3FF] hover:bg-[#EDE9FE] px-2 py-1 text-[10.5px] font-semibold text-[#6D28D9] transition cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>+ Key khớp</span>
                    </button>
                  )}
                </div>
              )}
              {(onKeyPinChainToTimeline || onResetPinChain) &&
                collectPinChainIds(customPins, selectedPin.id).length > 1 && (
                  <div className="flex items-center gap-1.5">
                    {onKeyPinChainToTimeline && (
                      <button
                        type="button"
                        onClick={() => onKeyPinChainToTimeline(selectedPin.id)}
                        title="Gói toàn bộ chuỗi xương vào 1 Clip duy nhất tại Playhead"
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] px-2 py-1 text-[10.5px] font-semibold text-white transition cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>
                          + Key chuỗi ({collectPinChainIds(customPins, selectedPin.id).length})
                        </span>
                      </button>
                    )}
                    {onResetPinChain && (
                      <button
                        type="button"
                        onClick={() => onResetPinChain(selectedPin.id)}
                        title="Đưa cả chuỗi xương về 0°"
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#DFD9CE] bg-[#FAF8F4] hover:border-[#254EDB]/40 hover:text-[#254EDB] px-2 py-1 text-[10.5px] font-medium text-[#5C5750] transition cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset chuỗi</span>
                      </button>
                    )}
                  </div>
                )}
              <div className="rounded bg-[#F7F4EE] px-2 py-1 space-y-1.5 text-[10px]">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[#5C5750] truncate">
                    {selectedPin.partIds.length > 0
                      ? `Gắn riêng (${selectedPin.partIds.length} lớp)`
                      : 'Áp dụng: Tất cả bộ phận'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {selectedPin.partIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onUpdateRigPin(selectedPin.id, { partIds: [] })}
                        className="text-[#254EDB] hover:underline font-medium cursor-pointer"
                      >
                        Mở tất cả
                      </button>
                    )}
                    {parts && parts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowPinPartsPicker((v) => !v)}
                        className={`rounded border px-1.5 py-0.5 font-medium transition cursor-pointer ${
                          showPinPartsPicker
                            ? 'border-[#254EDB]/40 bg-[#EEF2FD] text-[#254EDB]'
                            : 'border-[#DFD9CE] bg-white text-[#5C5750] hover:text-[#254EDB]'
                        }`}
                      >
                        Chọn lớp
                      </button>
                    )}
                  </div>
                </div>
                {showPinPartsPicker && parts && parts.length > 0 && (
                  <div className="max-h-28 overflow-y-auto atelier-scroll space-y-0.5 pt-1 border-t border-[#E5E0D6]">
                    {parts.map((part) => {
                      const checked = selectedPin.partIds.includes(part.id);
                      return (
                        <label
                          key={part.id}
                          className="flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-white/80 cursor-pointer text-[10.5px] text-[#2A2825]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const nextIds = checked
                                ? selectedPin.partIds.filter((id) => id !== part.id)
                                : [...selectedPin.partIds, part.id];
                              onUpdateRigPin(selectedPin.id, { partIds: nextIds });
                            }}
                            className="accent-[#254EDB] rounded cursor-pointer"
                          />
                          <span className="truncate">{part.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
              {[
                { label: 'Radius', key: 'radius' as const, min: 0.04, max: 0.5, step: 0.01, val: selectedPin.radius },
                { label: 'Xoay khớp (FK)°', key: 'rotDeg' as const, min: -90, max: 90, step: 1, val: selectedPin.rotDeg },
                { label: 'Lò xo (Spring)', key: 'spring' as const, min: 0, max: 1, step: 0.05, val: selectedPin.spring ?? 0 },
                { label: 'Offset X', key: 'dx' as const, min: -0.25, max: 0.25, step: 0.005, val: selectedPin.dx },
                { label: 'Offset Y', key: 'dy' as const, min: -0.25, max: 0.25, step: 0.005, val: selectedPin.dy },
              ].map((s) => (
                <div key={s.key}>
                  <div className="flex justify-between text-[10px] text-[#5C5750] mb-0.5">
                    <span>{s.label}</span>
                    <span className="font-mono-num">
                      {s.key === 'rotDeg'
                        ? s.val.toFixed(0)
                        : s.key === 'spring'
                          ? `${Math.round(s.val * 100)}%`
                          : s.val.toFixed(3)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={s.val}
                    onChange={(e) => onUpdateRigPin(selectedPin.id, { [s.key]: parseFloat(e.target.value) })}
                    className="atelier-slider"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto atelier-scroll p-2.5 space-y-2.5">
          {/* 1-line Compact Motion Presets (descriptions live in hover tooltips!) */}
          <section className="rounded-xl border border-[#E5E0D6] bg-white p-2.5">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#254EDB] flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                Clips
              </h3>
              <span className="font-mono-num text-[9.5px] text-[#9E978D]">@{currentTime.toFixed(2)}s</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'pop', label: 'Pop!', tip: 'Miệng bật O + nhún nhẹ + má hồng', dot: '#E85D2A', fn: () => onInsertPreset([createPopClip(currentTime)], 'track_mouth') },
                { id: 'pop2', label: 'Pop ×2', tip: '2 nhịp Pop liên tiếp', dot: '#E85D2A', fn: () => onInsertPreset([createPopClip(currentTime), createPopClip(currentTime + 0.48)], 'track_mouth') },
                { id: 'hip', label: 'Hip Sway', tip: 'Lắc hông trái → phải', dot: '#D97706', fn: () => onInsertPreset(createHipSwayClips(currentTime), 'track_body') },
                { id: 'zoom', label: 'Zoom Pop', tip: 'Zoom cận + rung nhẹ + bật Pop', dot: '#3B82F6', fn: () => onInsertPreset([createZoomPopClip(currentTime)], 'track_mouth') },
                { id: 'blink', label: 'Blink', tip: 'Chớp 2 mắt nhanh', dot: '#14B8A6', fn: () => onInsertPreset([createBlinkClip(currentTime)], 'track_eyes') },
                { id: 'wink', label: 'Wink L', tip: 'Nháy mắt trái + cười', dot: '#06B6D4', fn: () => onInsertPreset([createWinkClip(currentTime)], 'track_eyes') },
                { id: 'head', label: 'Head Sway', tip: 'Nghiêng đầu + thân mượt', dot: '#6366F1', fn: () => onInsertPreset([createHeadSwayClip(currentTime)], 'track_body') },
                { id: 'nod', label: 'Nod', tip: 'Gật đầu bật nảy', dot: '#8B5CF6', fn: () => onInsertPreset([createNodClip(currentTime)], 'track_body') },
                { id: 'happy', label: 'Happy', tip: 'Nhún vui + mắt cười', dot: '#EC4899', fn: () => onInsertPreset([createHappyBounceClip(currentTime)], 'track_body') },
                { id: 'wind', label: 'Wind', tip: 'Gió thổi tóc & váy', dot: '#10B981', fn: () => onInsertPreset([createWindGustClip(currentTime)], 'track_body') },
              ].map((p) => (
                <Tip key={p.id} text={p.tip}>
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-komarig-preset', p.id);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={p.fn}
                    className="h-7 w-full inline-flex items-center gap-1.5 rounded-md border border-[#DFD9CE] bg-white hover:border-[#254EDB] hover:text-[#254EDB] px-2 text-[11px] font-medium text-[#1A1917] text-left transition cursor-grab active:cursor-grabbing truncate"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: p.dot }}
                    />
                    <span className="truncate">{p.label}</span>
                  </button>
                </Tip>
              ))}
            </div>

            {/* User Saved Macros */}
            <div className="mt-2 pt-2 border-t border-[#F1EDE5] space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-semibold uppercase tracking-wider text-[#8C867C] flex items-center gap-1">
                  <Bookmark className="w-2.5 h-2.5" />
                  Macros
                </span>
                <Tip text="Lưu toàn bộ clip hiện tại thành Macro dùng lại">
                  <button
                    type="button"
                    onClick={onSaveMacro}
                    className="text-[10px] font-semibold text-[#254EDB] hover:underline cursor-pointer"
                  >
                    + Lưu
                  </button>
                </Tip>
              </div>
              {macros.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {macros.map((m) => (
                    <span
                      key={m.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-komarig-macro', m.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      title="Click chèn tại playhead hoặc kéo thả xuống bất kỳ track nào"
                      className="inline-flex items-center gap-1 rounded-md border border-[#E2DDD3] bg-[#FAF8F4] px-1.5 py-0.5 text-[10px] font-medium text-[#2A2825] cursor-grab active:cursor-grabbing"
                    >
                      <button
                        type="button"
                        onClick={() => onInsertMacro(m)}
                        className="hover:text-[#254EDB] cursor-pointer"
                      >
                        {m.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMacro(m.id)}
                        className="text-[#9E978D] hover:text-[#DC2626] cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Compact Stage, Physics & Hardware Controls */}
          <section className="rounded-xl border border-[#E5E0D6] bg-white p-2.5 space-y-2">
            <div className="grid grid-cols-2 gap-1">
              {[
                { key: 'physicsEnabled' as const, label: 'Physics', tip: 'Vật lý tóc & váy', icon: Wind, active: settings.physicsEnabled },
                { key: 'ultraMesh' as const, label: 'Ultra 2×', tip: 'Nhân đôi mật độ lưới GPU (28×32) siêu mịn', icon: Zap, active: Boolean(settings.ultraMesh) },
                { key: 'autoBlink' as const, label: 'Auto Blink', tip: 'Chớp mắt tự động', icon: Eye, active: settings.autoBlink },
                { key: 'autoBreath' as const, label: 'Breath', tip: 'Hơi thở tự nhiên', icon: Activity, active: settings.autoBreath },
                { key: 'dragFollow' as const, label: 'Mouse Gaze', tip: 'Mắt liếc theo chuột', icon: MousePointer2, active: settings.dragFollow },
                { key: 'showMesh' as const, label: 'Mesh', tip: 'Hiện lưới tam giác WebGL', icon: Grid3X3, active: settings.showMesh },
                { key: 'editLandmarks' as const, label: 'Khớp (Pins)', tip: 'Hiện 8 điểm Khớp căn chỉnh (Đầu, Mắt, Miệng, Tóc, Ngực)', icon: Crosshair, active: settings.editLandmarks },
                { key: 'autoIdle' as const, label: 'Auto Idle', tip: 'Tự diễn chuyển động nền khi rảnh', icon: Sparkles, active: settings.autoIdle },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Tip key={item.key} text={item.tip}>
                    <button
                      type="button"
                      onClick={() => onToggleSetting(item.key)}
                      className={`w-full inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium transition cursor-pointer ${
                        item.active
                          ? 'border-[#254EDB]/35 bg-[#EEF2FD] text-[#254EDB]'
                          : 'border-[#E5E0D6] bg-[#FAF8F4] text-[#66615B] hover:text-[#1A1917]'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  </Tip>
                );
              })}
            </div>

            {/* Snap + Auto-Clip + Background + Reset Cam */}
            <div className="flex items-center justify-between pt-1 border-t border-[#F1EDE5]">
              <Tip text="Tự tạo clip mới khi kéo thanh trượt nếu chưa chọn clip">
                <label className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-[#2A2825] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoCreateClip}
                    onChange={onToggleAutoCreateClip}
                    className="accent-[#254EDB] cursor-pointer"
                  />
                  <span>Auto-Clip</span>
                </label>
              </Tip>
              <div className="inline-flex items-center gap-0.5 rounded border border-[#E2DDD3] bg-[#F5F2EB] p-0.5">
                <Magnet className="w-2.5 h-2.5 text-[#8C867C] mx-0.5" />
                {[
                  { v: 0, l: 'Off' },
                  { v: 0.05, l: '.05' },
                  { v: 0.1, l: '.1' },
                ].map((opt) => (
                  <button
                    key={opt.l}
                    type="button"
                    onClick={() => onChangeSnap(opt.v)}
                    className={`px-1 py-0.5 rounded text-[9.5px] font-mono-num cursor-pointer ${
                      snapSec === opt.v ? 'bg-white text-[#254EDB] font-semibold shadow-xs' : 'text-[#6D675F]'
                    }`}
                  >
                    {opt.l}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-[#F1EDE5]">
              <div className="flex items-center gap-1.5">
                {BG_SWATCHES.map((sw) => (
                  <Tip key={sw.id} text={sw.label}>
                    <button
                      type="button"
                      onClick={() => onChangeBackground(sw.id)}
                      className={`w-4 h-4 rounded-full transition cursor-pointer ${
                        settings.background === sw.id ? 'ring-2 ring-offset-1 ring-[#254EDB] scale-110' : ''
                      }`}
                      style={{ backgroundColor: sw.color, border: `1px solid ${sw.ring}` }}
                    />
                  </Tip>
                ))}
              </div>
              <Tip text="Đặt lại góc nhìn Camera">
                <button
                  type="button"
                  onClick={onResetCamera}
                  className="inline-flex items-center gap-1 rounded border border-[#E5E0D6] bg-[#FAF8F4] hover:bg-[#EFECE4] px-2 py-0.5 text-[10px] font-medium text-[#4C4843] cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Cam</span>
                </button>
              </Tip>
            </div>
            {onToggleSafeFrame && (
              <Tip text="Hiện khung an toàn xuất hình khớp chế độ Full Stage / Cắt gọn / Gộp TL">
                <button
                  type="button"
                  onClick={onToggleSafeFrame}
                  className={`w-full rounded-md border px-2 py-1 text-[10.5px] font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    showSafeFrame
                      ? 'border-[#254EDB]/40 bg-[#EEF2FD] text-[#254EDB]'
                      : 'border-[#E5E0D6] bg-[#FAF8F4] text-[#5C5750] hover:border-[#CFC8BC]'
                  }`}
                >
                  <Grid3X3 className="w-3 h-3" />
                  <span>Khung an toàn (Safe Frame)</span>
                </button>
              </Tip>
            )}
          </section>
        </div>
      )}
    </aside>
  );
};
