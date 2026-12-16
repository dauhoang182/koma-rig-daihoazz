import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Film,
  FileImage,
  Flame,
  FolderOutput,
  Images,
  Info,
  Layers,
  Maximize2,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { BatchExportShot } from '../types/rig';
import type { ExportResolutionPreset, RecordingFramingMode } from '../utils/stageRecorder';
import type { LintIssue, LintReport } from '../utils/animationLinter';
import type { FfmpegStatus } from '../utils/ffmpegBridge';

export type DeliverExportMode = 'video' | 'png-seq' | 'png-folder' | 'gif' | 'webp' | 'psd';

export interface DeliverWorkspaceProps {
  durationSec: number;
  projectSeed: number;
  onChangeSeed: (seed: number) => void;
  exportFraming: RecordingFramingMode;
  onChangeExportFraming: (mode: RecordingFramingMode) => void;
  exportResolution: ExportResolutionPreset;
  onChangeExportResolution: (res: ExportResolutionPreset) => void;
  showSafeFrame: boolean;
  onToggleSafeFrame: () => void;
  seamlessLoopExport: boolean;
  onToggleSeamlessLoop: () => void;
  isPhysicsBaked: boolean;
  physicsMix: number;
  onChangePhysicsMix: (mix: number) => void;
  onBakePhysics: () => void;
  onClearBakedPhysics: () => void;
  hasAudio: boolean;
  audioName: string | null;
  audioMuted: boolean;
  audioVolume: number;
  onToggleAudioMuted: () => void;
  onChangeAudioVolume: (vol: number) => void;
  lintReport: LintReport | null;
  onRunLinter: () => void;
  onSeekToSec: (sec: number) => void;
  batchShots: BatchExportShot[];
  batchExportProgress: string | null;
  ffmpegStatus: FfmpegStatus | null;
  isTimelineRecording: boolean;
  pngExportProgress: string | null;
  onExportNow: (mode: 'video' | 'alpha' | 'png-seq' | 'png-folder' | 'gif' | 'webp' | 'psd') => void;
  onAddWorkAreaToBatch: () => void;
  onRemoveBatchShot: (id: string) => void;
  onUpdateBatchShotFormat: (id: string, format: BatchExportShot['format']) => void;
  onRunBatchExport: () => void;
  stageNode?: React.ReactNode;
  section?: 'left' | 'right' | 'full';
}

interface ExportPresetMeta {
  id: DeliverExportMode;
  label: string;
  badge: string;
  specText: string;
  tooltip: string;
  icon: React.ComponentType<{ className?: string }>;
}

const EXPORT_PRESETS: ExportPresetMeta[] = [
  {
    id: 'video',
    label: 'WebM',
    badge: 'VP9·α',
    specText: 'WebM · Alpha',
    tooltip: 'Xuất video WebM VP9 giữ kênh trong suốt Alpha kèm Audio (nếu có)',
    icon: Film,
  },
  {
    id: 'png-seq',
    label: 'PNG Zip',
    badge: '.ZIP',
    specText: 'PNG Seq · Alpha',
    tooltip: 'Đóng gói chuỗi khung hình PNG 32-bit vào tệp .zip cho After Effects / Resolve',
    icon: Images,
  },
  {
    id: 'png-folder',
    label: 'PNG Dir',
    badge: 'DIR',
    specText: 'PNG Dir · Alpha',
    tooltip: 'Ghi trực tiếp từng khung hình PNG vào thư mục cục bộ trên ổ đĩa',
    icon: FolderOutput,
  },
  {
    id: 'webp',
    label: 'WebP',
    badge: 'α',
    specText: 'WebP · Alpha',
    tooltip: 'Xuất ảnh động WebP dung lượng nhẹ giữ kênh trong suốt Alpha',
    icon: Sparkles,
  },
  {
    id: 'gif',
    label: 'GIF',
    badge: '256c',
    specText: 'GIF · 256c',
    tooltip: 'Xuất ảnh động GIF 256 màu tương thích mọi nền tảng chat & web',
    icon: Layers,
  },
  {
    id: 'psd',
    label: 'PSD',
    badge: 'Layers',
    specText: 'PSD · Layers',
    tooltip: 'Xuất file Photoshop PSD với các lớp riêng biệt cho từng bộ phận nhân vật',
    icon: FileImage,
  },
];

const RESOLUTION_OPTIONS: Array<{
  id: ExportResolutionPreset;
  label: string;
  tooltip: string;
}> = [
  { id: '720p', label: '720p', tooltip: 'HD 1280×720 (chiều cao xuất 720px)' },
  { id: '1080p', label: '1080p', tooltip: 'Full HD 1920×1080 (chiều cao xuất 1080px)' },
  { id: '2k', label: '2K', tooltip: 'QHD 2560×1440 (chiều cao xuất 1440px)' },
  { id: '4k', label: '4K', tooltip: 'UHD 3840×2160 (chiều cao xuất 2160px)' },
];

const FRAMING_OPTIONS: Array<{
  id: RecordingFramingMode;
  label: string;
  tooltip: string;
}> = [
  {
    id: 'tight',
    label: 'Tight',
    tooltip: 'Cắt khung ôm sát biên nhân vật tại khung hình hiện tại',
  },
  {
    id: 'full-stage',
    label: 'Stage',
    tooltip: 'Xuất toàn bộ khung sân khấu 16:9 theo bố cục preview',
  },
  {
    id: 'timeline-union',
    label: 'Union',
    tooltip: 'Tính khung bao hợp nhất toàn bộ chuyển động nhân vật trên timeline',
  },
];

const BATCH_FORMAT_OPTIONS: Array<{
  value: BatchExportShot['format'];
  label: string;
}> = [
  { value: 'png-seq', label: 'PNG Sequence (.zip)' },
  { value: 'png-folder', label: 'Thư mục PNG' },
  { value: 'webp', label: 'WebP Alpha' },
  { value: 'gif', label: 'GIF' },
  { value: 'ffmpeg-prores', label: 'FFmpeg ProRes 4444 (.mov)' },
  { value: 'ffmpeg-mp4', label: 'FFmpeg MP4 H.264 (.mp4)' },
];

function parseProgressPercent(progressText: string | null): number | null {
  if (!progressText) return null;
  const pctMatch = progressText.match(/(\d{1,3})\s*%/);
  if (pctMatch) {
    return Math.max(0, Math.min(100, Number(pctMatch[1])));
  }
  const fracMatch = progressText.match(/(\d+)\s*\/\s*(\d+)/);
  if (fracMatch) {
    const cur = Number(fracMatch[1]);
    const total = Number(fracMatch[2]);
    if (total > 0) {
      return Math.max(0, Math.min(100, Math.round((cur / total) * 100)));
    }
  }
  return null;
}

function getIssueStyle(severity: LintIssue['severity']) {
  if (severity === 'error') {
    return {
      card: 'border-rose-300/80 bg-rose-500/10 hover:border-rose-400',
      text: 'text-rose-700 dark:text-rose-300',
      badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
      Icon: AlertCircle,
    };
  }
  if (severity === 'warning') {
    return {
      card: 'border-amber-300/80 bg-amber-500/10 hover:border-amber-400',
      text: 'text-amber-700 dark:text-amber-300',
      badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
      Icon: AlertTriangle,
    };
  }
  return {
    card: 'border-sky-300/80 bg-sky-500/10 hover:border-sky-400',
    text: 'text-sky-700 dark:text-sky-300',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    Icon: Info,
  };
}

export const DeliverWorkspace: React.FC<DeliverWorkspaceProps> = ({
  durationSec,
  projectSeed,
  onChangeSeed,
  exportFraming,
  onChangeExportFraming,
  exportResolution,
  onChangeExportResolution,
  showSafeFrame,
  onToggleSafeFrame,
  seamlessLoopExport,
  onToggleSeamlessLoop,
  isPhysicsBaked,
  physicsMix,
  onChangePhysicsMix,
  onBakePhysics,
  onClearBakedPhysics,
  hasAudio,
  audioName,
  audioMuted,
  audioVolume,
  onToggleAudioMuted,
  onChangeAudioVolume,
  lintReport,
  onRunLinter,
  onSeekToSec,
  batchShots,
  batchExportProgress,
  ffmpegStatus,
  isTimelineRecording,
  pngExportProgress,
  onExportNow,
  onAddWorkAreaToBatch,
  onRemoveBatchShot,
  onUpdateBatchShotFormat,
  onRunBatchExport,
  stageNode,
  section = 'full',
}) => {
  const [selectedMode, setSelectedMode] = useState<DeliverExportMode>('video');

  const activePreset = useMemo(
    () => EXPORT_PRESETS.find((p) => p.id === selectedMode) ?? EXPORT_PRESETS[0],
    [selectedMode]
  );

  const activeResLabel = useMemo(
    () => RESOLUTION_OPTIONS.find((r) => r.id === exportResolution)?.label ?? exportResolution,
    [exportResolution]
  );

  const isBusy = isTimelineRecording || Boolean(pngExportProgress) || Boolean(batchExportProgress);
  const batchPercent = useMemo(() => parseProgressPercent(batchExportProgress), [batchExportProgress]);
  const singlePercent = useMemo(() => parseProgressPercent(pngExportProgress), [pngExportProgress]);

  const physicsMixPct = Math.round(Math.max(0, Math.min(1, physicsMix)) * 100);
  const audioVolPct = Math.round(Math.max(0, Math.min(2, audioVolume)) * 100);

  const showLeft = section === 'full' || section === 'left';
  const showCenter = section === 'full';
  const showRight = section === 'full' || section === 'right';

  return (
    <div
      className={
        section === 'full'
          ? 'flex-1 flex min-h-0 overflow-hidden bg-[#F4F1EA] text-[#1A1917] select-none'
          : 'contents select-none'
      }
    >
      {/* 1. LEFT COLUMN — Render Settings & Post-Process */}
      {showLeft && (
      <aside
        style={section === 'left' ? { order: 0 } : undefined}
        className="w-[322px] shrink-0 h-full border-r border-[#E4DFD5] bg-[#FAF8F4] flex flex-col min-h-0 z-20"
      >
        <div className="h-9 shrink-0 px-3 border-b border-[#E4DFD5] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#254EDB] shrink-0" />
            <span className="text-[11.5px] font-bold tracking-tight uppercase text-[#1A1917] truncate">
              Render Settings
            </span>
          </div>
          <span
            title="Tổng thời lượng timeline hiện tại"
            className="px-1.5 py-0.5 rounded bg-white border border-[#E4DFD5] text-[10px] font-mono-num text-[#7A746C] shrink-0"
          >
            {durationSec.toFixed(2)}s
          </span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto atelier-scroll p-3 space-y-3.5">
          {/* Quick 1-click Format / Preset chips */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A746C]">
                Định dạng
              </span>
              <span className="text-[10px] font-mono-num text-[#254EDB] font-semibold">
                {activePreset.badge}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {EXPORT_PRESETS.map((preset) => {
                const Icon = preset.icon;
                const active = selectedMode === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.tooltip}
                    onClick={() => setSelectedMode(preset.id)}
                    className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-md border text-left transition cursor-pointer ${
                      active
                        ? 'bg-[#254EDB] text-white border-[#254EDB] shadow-xs'
                        : 'bg-white text-[#1A1917] border-[#E4DFD5] hover:border-[#CFC8BC] hover:bg-[#F2EFE8]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white' : 'text-[#7A746C]'}`} />
                      <span className="text-[11px] font-semibold truncate">{preset.label}</span>
                    </span>
                    <span
                      className={`text-[9px] font-mono-num px-1 py-0.5 rounded shrink-0 ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-[#FAF8F4] text-[#7A746C] border border-[#E4DFD5]'
                      }`}
                    >
                      {preset.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Resolution + Framing + Safe Frame */}
          <section className="rounded-lg border border-[#E4DFD5] bg-white p-2.5 space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A746C]">
                  Độ phân giải
                </span>
                <span className="text-[10px] font-mono-num text-[#1A1917] font-semibold">
                  {activeResLabel}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {RESOLUTION_OPTIONS.map((opt) => {
                  const active = exportResolution === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.tooltip}
                      onClick={() => onChangeExportResolution(opt.id)}
                      className={`py-1 rounded border text-[10.5px] font-mono-num font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-[#254EDB] text-white border-[#254EDB]'
                          : 'bg-[#FAF8F4] text-[#1A1917] border-[#E4DFD5] hover:border-[#CFC8BC]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A746C]">
                  Khung cắt (Framing)
                </span>
                <span className="text-[10px] font-mono-num text-[#7A746C]">
                  {exportFraming}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {FRAMING_OPTIONS.map((opt) => {
                  const active = exportFraming === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.tooltip}
                      onClick={() => onChangeExportFraming(opt.id)}
                      className={`py-1 px-1.5 rounded border text-[10.5px] font-semibold transition truncate cursor-pointer ${
                        active
                          ? 'bg-[#EEF2FD] text-[#254EDB] border-[#254EDB]'
                          : 'bg-[#FAF8F4] text-[#4C4843] border-[#E4DFD5] hover:border-[#CFC8BC]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleSafeFrame}
              title="Hiển thị lưới Safe Frame (80% / 90%) trên sân khấu để canh biên an toàn khi xuất"
              className="w-full flex items-center justify-between pt-1.5 border-t border-[#E4DFD5] text-[11px] cursor-pointer group"
            >
              <span className="flex items-center gap-1.5 font-medium text-[#1A1917]">
                <Maximize2 className="w-3.5 h-3.5 text-[#7A746C] group-hover:text-[#254EDB]" />
                Safe Frame
              </span>
              <span
                className={`px-1.5 py-0.5 rounded font-mono-num text-[9.5px] font-bold border transition ${
                  showSafeFrame
                    ? 'bg-[#254EDB] text-white border-[#254EDB]'
                    : 'bg-[#FAF8F4] text-[#7A746C] border-[#E4DFD5]'
                }`}
              >
                {showSafeFrame ? 'ON' : 'OFF'}
              </span>
            </button>
          </section>

          {/* Post-Process (Hậu kỳ) */}
          <section className="rounded-lg border border-[#E4DFD5] bg-white p-2.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A746C]">
                Hậu kỳ (Post-Process)
              </span>
              <span
                title={
                  isPhysicsBaked
                    ? 'Vật lý đã được nung (baked) thành keyframe cố định'
                    : 'Vật lý mô phỏng thời gian thực'
                }
                className={`px-1.5 py-0.5 rounded font-mono-num text-[9.5px] font-semibold ${
                  isPhysicsBaked
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-[#FAF8F4] text-[#7A746C] border border-[#E4DFD5]'
                }`}
              >
                {isPhysicsBaked ? 'BAKED' : 'LIVE'}
              </span>
            </div>

            {/* Bake Physics / Clear Bake */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onBakePhysics}
                title="Nung mô phỏng vật lý (tóc, phụ kiện, lò xo) thành keyframe cố định để tua và xuất đồng nhất"
                className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] hover:border-[#254EDB] hover:bg-[#EEF2FD] text-[11px] font-semibold text-[#1A1917] transition cursor-pointer"
              >
                <Flame className="w-3.5 h-3.5 text-[#E85D2A]" />
                {isPhysicsBaked ? 'Re-Bake Physics' : 'Bake Physics'}
              </button>
              {isPhysicsBaked && (
                <button
                  type="button"
                  onClick={onClearBakedPhysics}
                  title="Xóa dữ liệu vật lý đã Bake, trả về mô phỏng thời gian thực"
                  className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] hover:border-rose-400 hover:text-rose-600 text-[11px] font-semibold text-[#7A746C] transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Xóa Bake
                </button>
              )}
            </div>

            {/* Physics Mix slider */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span
                  title="Tỉ lệ pha trộn cường độ vật lý (0% = tắt, 100% = toàn phần)"
                  className="font-medium text-[#1A1917]"
                >
                  Physics Mix
                </span>
                <span className="font-mono-num text-[10.5px] font-semibold text-[#E85D2A]">
                  {physicsMixPct}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={physicsMix}
                title={`Physics Mix: ${physicsMixPct}%`}
                onChange={(e) => onChangePhysicsMix(parseFloat(e.target.value))}
                className="atelier-slider atelier-slider-warm"
              />
            </div>

            {/* Seeded Idle # */}
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E4DFD5]">
              <label
                htmlFor="deliver-seed-input"
                title="Hạt giống cố định cho chuyển động Idle & chớp mắt (giúp render lặp lại giống hệt nhau)"
                className="text-[11px] font-medium text-[#1A1917] shrink-0"
              >
                Seeded Idle #
              </label>
              <div className="flex items-center gap-1 min-w-0">
                <input
                  id="deliver-seed-input"
                  type="number"
                  value={projectSeed}
                  title="Giá trị Seed số nguyên cho Idle/Blink ngẫu nhiên xác định"
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    onChangeSeed(Number.isFinite(parsed) ? parsed : 0);
                  }}
                  className="w-24 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-right text-[11px] font-mono-num text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
                />
                <button
                  type="button"
                  title="Tạo Seed ngẫu nhiên mới"
                  onClick={() => onChangeSeed(Math.floor(100000 + Math.random() * 899999))}
                  className="p-1.5 rounded border border-[#E4DFD5] bg-[#FAF8F4] hover:border-[#254EDB] hover:text-[#254EDB] text-[#7A746C] transition cursor-pointer"
                >
                  <Shuffle className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Seamless Loop Warm-up */}
            <button
              type="button"
              onClick={onToggleSeamlessLoop}
              title="Chạy khởi động (warm-up) 1 vòng trước khi xuất để khớp mượt trạng thái vật lý đầu & cuối"
              className="w-full flex items-center justify-between pt-1.5 border-t border-[#E4DFD5] text-[11px] cursor-pointer group"
            >
              <span className="flex items-center gap-1.5 font-medium text-[#1A1917]">
                <Repeat className="w-3.5 h-3.5 text-[#7A746C] group-hover:text-[#254EDB]" />
                Seamless Loop Warm-up
              </span>
              <span
                className={`px-1.5 py-0.5 rounded font-mono-num text-[9.5px] font-bold border transition ${
                  seamlessLoopExport
                    ? 'bg-[#254EDB] text-white border-[#254EDB]'
                    : 'bg-[#FAF8F4] text-[#7A746C] border-[#E4DFD5]'
                }`}
              >
                {seamlessLoopExport ? 'ON' : 'OFF'}
              </span>
            </button>
          </section>

          {/* Audio Output */}
          <section className="rounded-lg border border-[#E4DFD5] bg-white p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    !hasAudio
                      ? 'bg-[#CFC8BC]'
                      : audioMuted
                        ? 'bg-[#E85D2A]'
                        : 'bg-emerald-500'
                  }`}
                />
                <span
                  title={audioName ?? 'Chưa nạp tệp âm thanh'}
                  className="text-[11px] font-semibold text-[#1A1917] truncate"
                >
                  {hasAudio ? audioName || 'Audio Track' : 'Không có Audio'}
                </span>
              </div>
              <button
                type="button"
                disabled={!hasAudio}
                onClick={onToggleAudioMuted}
                title={
                  !hasAudio
                    ? 'Chưa có Audio track'
                    : audioMuted
                      ? 'Bỏ tắt tiếng Audio khi xuất'
                      : 'Tắt tiếng Audio khi xuất'
                }
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold transition shrink-0 ${
                  !hasAudio
                    ? 'opacity-45 cursor-not-allowed bg-[#FAF8F4] border-[#E4DFD5] text-[#7A746C]'
                    : audioMuted
                      ? 'bg-[#E85D2A] text-white border-[#E85D2A] cursor-pointer'
                      : 'bg-[#FAF8F4] text-[#1A1917] border-[#E4DFD5] hover:border-[#254EDB] cursor-pointer'
                }`}
              >
                {audioMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                {audioMuted ? 'Muted' : 'Audio'}
              </button>
            </div>

            <div className={`space-y-1 ${!hasAudio ? 'opacity-45 pointer-events-none' : ''}`}>
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="text-[#7A746C] font-medium">Volume</span>
                <span className="font-mono-num font-semibold text-[#1A1917]">{audioVolPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.01}
                disabled={!hasAudio}
                value={audioVolume}
                title={`Âm lượng xuất: ${audioVolPct}% (0–200%)`}
                onChange={(e) => onChangeAudioVolume(parseFloat(e.target.value))}
                className="atelier-slider"
              />
            </div>
          </section>
        </div>

        {/* Left Footer — Export Actions */}
        <div className="p-3 border-t border-[#E4DFD5] bg-white space-y-2 shrink-0">
          {pngExportProgress && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono-num text-[#254EDB]">
                <span className="truncate">{pngExportProgress}</span>
                {singlePercent !== null && <span className="shrink-0">{singlePercent}%</span>}
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#F2EFE8] overflow-hidden">
                <div
                  className={`h-full bg-[#254EDB] transition-all duration-200 ${
                    singlePercent === null ? 'w-1/2 animate-pulse' : ''
                  }`}
                  style={singlePercent !== null ? { width: `${singlePercent}%` } : undefined}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onExportNow(selectedMode === 'video' ? 'alpha' : selectedMode)}
            title={`Xuất ngay với cấu hình ${activeResLabel} · ${activePreset.label}`}
            className="w-full py-2 px-3 rounded-lg bg-[#254EDB] hover:bg-[#1E40AF] disabled:opacity-45 disabled:pointer-events-none text-white text-[12px] font-semibold flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {isBusy ? 'Đang xuất...' : 'Xuất Ngay'}
          </button>

          <button
            type="button"
            onClick={onAddWorkAreaToBatch}
            title="Thêm vùng Work Area hiện tại thành 1 job vào Render Queue"
            className="w-full py-1.5 px-3 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] hover:bg-[#F2EFE8] hover:border-[#CFC8BC] text-[#1A1917] text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#254EDB]" />
            + Hàng đợi (Batch)
          </button>
        </div>
      </aside>
      )}

      {/* 2. CENTER COLUMN — Technical Spec Bar + Stage Preview */}
      {showCenter && (
      <main className="flex-1 min-w-0 flex flex-col bg-[#F4F1EA]">
        <header className="h-9 shrink-0 px-3 border-b border-[#E4DFD5] bg-[#FAF8F4] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              title="Thông số kỹ thuật đầu ra đang chọn"
              className="text-[11px] font-mono-num font-semibold text-[#1A1917] truncate"
            >
              {activeResLabel} · {durationSec.toFixed(1)}s · {activePreset.specText}
            </span>
            {isPhysicsBaked && (
              <span
                title="Physics đã được nung trước khi xuất"
                className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9.5px] font-mono-num font-semibold shrink-0"
              >
                Baked
              </span>
            )}
            {seamlessLoopExport && (
              <span
                title="Đã bật Seamless Loop Warm-up"
                className="px-1.5 py-0.5 rounded bg-[#EEF2FD] text-[#254EDB] text-[9.5px] font-mono-num font-semibold shrink-0"
              >
                Loop
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(isTimelineRecording || pngExportProgress || batchExportProgress) && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#254EDB]/10 text-[#254EDB] text-[10px] font-mono-num font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#254EDB] animate-ping" />
                Rendering
              </span>
            )}

            <span
              title={
                ffmpegStatus?.available
                  ? `FFmpeg Bridge sẵn sàng (${ffmpegStatus.version ?? 'installed'}) — hỗ trợ ProRes 4444 & MP4 H.264`
                  : 'FFmpeg Bridge chưa khả dụng — các định dạng trình duyệt (WebM, PNG, WebP, GIF) vẫn hoạt động bình thường'
              }
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono-num font-semibold ${
                ffmpegStatus?.available
                  ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-white border-[#E4DFD5] text-[#7A746C]'
              }`}
            >
              <Cpu className="w-3 h-3" />
              {ffmpegStatus?.available
                ? `FFmpeg ${ffmpegStatus.version ? ffmpegStatus.version.split(' ')[0] : 'OK'}`
                : 'FFmpeg Offline'}
            </span>
          </div>
        </header>

        <div className="relative flex-1 min-h-0 w-full overflow-hidden">
          {stageNode}
        </div>
      </main>
      )}

      {/* 3. RIGHT COLUMN — Pre-Flight Linter & Render Queue (hidden on narrow < xl to keep Stage spacious) */}
      {showRight && (
      <aside
        style={section === 'right' ? { order: 4 } : undefined}
        className="hidden xl:flex w-[296px] shrink-0 h-full border-l border-[#E4DFD5] bg-[#FAF8F4] flex-col min-h-0 z-20"
      >
        {/* Pre-Flight Linter */}
        <section className="flex flex-col min-h-0 max-h-[45%] border-b border-[#E4DFD5]">
          <div className="h-9 shrink-0 px-3 border-b border-[#E4DFD5] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <ShieldCheck
                className={`w-3.5 h-3.5 shrink-0 ${
                  !lintReport
                    ? 'text-[#7A746C]'
                    : lintReport.errorCount > 0
                      ? 'text-rose-500'
                      : lintReport.warningCount > 0
                        ? 'text-amber-500'
                        : 'text-emerald-500'
                }`}
              />
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#1A1917] truncate">
                Pre-Flight
              </span>
              {lintReport && (
                <span className="text-[10px] font-mono-num text-[#7A746C] shrink-0">
                  {lintReport.errorCount}E·{lintReport.warningCount}W
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onRunLinter}
              title="Quét lỗi vòng lặp (loop seam), giật vận tốc, khung an toàn và tham chiếu mồ côi"
              className="px-2 py-1 rounded border border-[#E4DFD5] bg-white hover:border-[#254EDB] hover:text-[#254EDB] text-[10.5px] font-semibold text-[#1A1917] transition shrink-0 cursor-pointer"
            >
              Kiểm tra lỗi
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto atelier-scroll p-2.5 space-y-1.5">
            {!lintReport ? (
              <div className="rounded-md border border-dashed border-[#E4DFD5] bg-white/60 px-2.5 py-2.5 text-center text-[10.5px] font-mono-num text-[#7A746C]">
                Chưa kiểm tra
              </div>
            ) : lintReport.issues.length === 0 ? (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 flex items-center gap-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Sẵn sàng xuất · 0 lỗi</span>
              </div>
            ) : (
              lintReport.issues.map((issue) => {
                const style = getIssueStyle(issue.severity);
                const Icon = style.Icon;
                const clickable = issue.timeSec !== undefined;
                return (
                  <button
                    key={issue.id}
                    type="button"
                    disabled={!clickable}
                    onClick={() => {
                      if (issue.timeSec !== undefined) onSeekToSec(issue.timeSec);
                    }}
                    title={
                      clickable
                        ? `Nhấn để nhảy tới ${issue.timeSec!.toFixed(2)}s — ${issue.detail}`
                        : issue.detail
                    }
                    className={`w-full text-left rounded-md border p-2 transition space-y-0.5 ${style.card} ${
                      clickable ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={`flex items-center gap-1 min-w-0 text-[10.5px] font-semibold ${style.text}`}>
                        <Icon className="w-3 h-3 shrink-0" />
                        <span className="truncate">{issue.title}</span>
                      </span>
                      {issue.timeSec !== undefined && (
                        <span className={`px-1 py-0.5 rounded font-mono-num text-[9.5px] font-semibold shrink-0 ${style.badge}`}>
                          {issue.timeSec.toFixed(2)}s
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-[#7A746C] line-clamp-2 leading-snug">
                      {issue.detail}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Render Queue (Batch Shots) */}
        <section className="flex-1 flex flex-col min-h-0">
          <div className="h-9 shrink-0 px-3 border-b border-[#E4DFD5] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Layers className="w-3.5 h-3.5 text-[#254EDB] shrink-0" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#1A1917] truncate">
                Render Queue
              </span>
              <span className="px-1.5 py-0.5 rounded bg-white border border-[#E4DFD5] text-[10px] font-mono-num text-[#7A746C] shrink-0">
                {batchShots.length}
              </span>
            </div>

            <button
              type="button"
              onClick={onAddWorkAreaToBatch}
              title="Thêm vùng Work Area hiện tại vào Render Queue"
              className="p-1 rounded border border-[#E4DFD5] bg-white hover:border-[#254EDB] hover:text-[#254EDB] text-[#7A746C] transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto atelier-scroll p-2.5 space-y-2">
            {batchShots.length === 0 ? (
              <div className="rounded-md border border-dashed border-[#E4DFD5] bg-white/60 px-3 py-4 text-center text-[10.5px] font-mono-num text-[#7A746C]">
                Hàng đợi trống
              </div>
            ) : (
              batchShots.map((shot, idx) => {
                const shotDur = Math.max(0, shot.endSec - shot.startSec);
                return (
                  <div
                    key={shot.id}
                    className="rounded-lg border border-[#E4DFD5] bg-white p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[10px] font-mono-num text-[#7A746C] shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="text-[11px] font-semibold text-[#1A1917] truncate">
                          {shot.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          title={`Khoảng thời gian: ${shot.startSec.toFixed(2)}s → ${shot.endSec.toFixed(2)}s`}
                          className="text-[9.5px] font-mono-num text-[#7A746C] bg-[#FAF8F4] border border-[#E4DFD5] px-1 py-0.5 rounded"
                        >
                          {shot.startSec.toFixed(2)}–{shot.endSec.toFixed(2)}s ({shotDur.toFixed(1)}s)
                        </span>
                        <button
                          type="button"
                          title="Xóa job khỏi hàng đợi"
                          onClick={() => onRemoveBatchShot(shot.id)}
                          className="p-0.5 text-[#7A746C] hover:text-rose-500 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <select
                      value={shot.format}
                      title="Định dạng đầu ra cho shot này"
                      onChange={(e) =>
                        onUpdateBatchShotFormat(shot.id, e.target.value as BatchExportShot['format'])
                      }
                      className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-[10.5px] font-medium text-[#1A1917] focus:outline-none focus:border-[#254EDB] cursor-pointer"
                    >
                      {BATCH_FORMAT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3 border-t border-[#E4DFD5] bg-white space-y-2 shrink-0">
            {batchExportProgress && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-mono-num text-[#254EDB]">
                  <span className="truncate">{batchExportProgress}</span>
                  {batchPercent !== null && <span className="shrink-0">{batchPercent}%</span>}
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#F2EFE8] overflow-hidden">
                  <div
                    className={`h-full bg-[#254EDB] transition-all duration-200 ${
                      batchPercent === null ? 'w-1/2 animate-pulse' : ''
                    }`}
                    style={batchPercent !== null ? { width: `${batchPercent}%` } : undefined}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={batchShots.length === 0 || isBusy}
              onClick={onRunBatchExport}
              title="Thực thi tuần tự toàn bộ các job trong Render Queue"
              className="w-full py-2 px-3 rounded-lg bg-[#254EDB] hover:bg-[#1E40AF] disabled:bg-[#94A3B8] disabled:text-white/95 disabled:opacity-75 disabled:pointer-events-none text-white text-[12px] font-semibold flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {batchExportProgress ? 'Đang chạy...' : 'Chạy Hàng đợi'}
            </button>
          </div>
        </section>
      </aside>
      )}
    </div>
  );
};

export default DeliverWorkspace;
