import React, { useState } from 'react';
import {
  ChevronDown,
  Film,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  DEFAULT_POST_FX,
  PostFxSettings,
  SteppedTimingMode,
} from '../types/rig';

export interface AnimeLabPanelProps {
  postFx: PostFxSettings;
  onChangePostFx: (next: PostFxSettings) => void;
  className?: string;
}

interface StylePreset {
  id: string;
  label: string;
  title: string;
  isReset?: boolean;
  values: PostFxSettings;
}

const syncSteppedTiming = (fps: number): SteppedTimingMode =>
  fps === 12 ? '2s' : fps === 8 ? '3s' : 'smooth';

const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'reset',
    label: 'Mặc định (Reset)',
    title: 'Đặt lại toàn bộ thông số Anime Lab về mặc định mượt 60fps',
    isReset: true,
    values: { ...DEFAULT_POST_FX },
  },
  {
    id: 'cel-90s',
    label: 'Cel 90s (12fps)',
    title: 'Nhịp 12fps On-Twos cổ điển, rung cổng phim 35mm, hạt phim & viền nét gắt',
    values: {
      ...DEFAULT_POST_FX,
      steppedTiming: '2s',
      targetFps: 12,
      secondaryFps: 0,
      gateWeave: 0.25,
      celCrisp: 0.55,
      lineBoil: 0.22,
      filmGrain: 0.28,
      vignette: 0.2,
      castShadow: true,
      castShadowOpacity: 0.24,
      colorContrast: 1.08,
      colorSaturation: 0.92,
      colorTemp: 0.12,
    },
  },
  {
    id: 'movie-24',
    label: 'Movie 24fps',
    title: 'Điện ảnh 24fps kết hợp tóc/vật lý 12fps, ánh sáng khuếch tán mềm & rim light',
    values: {
      ...DEFAULT_POST_FX,
      steppedTiming: 'smooth',
      targetFps: 24,
      secondaryFps: 12,
      castShadow: true,
      castShadowOpacity: 0.26,
      rimLight: 0.45,
      rimAngleDeg: 35,
      rimColor: '#FFF3C4',
      diffusion: 0.42,
      bloom: 0.28,
      vignette: 0.24,
      celCrisp: 0.2,
      colorContrast: 1.1,
      colorSaturation: 1.08,
      colorTemp: 0.08,
    },
  },
  {
    id: 'sakuga',
    label: 'Sakuga Action',
    title: 'Nhịp 18fps hành động, vệt tốc độ 2D Smear, viền RGB & tia speedlines',
    values: {
      ...DEFAULT_POST_FX,
      steppedTiming: 'smooth',
      targetFps: 18,
      secondaryFps: 12,
      smearStrength: 0.65,
      celCrisp: 0.45,
      lineBoil: 0.18,
      chromatic: 0.38,
      bloom: 0.4,
      speedlines: 0.52,
      impactFrame: 0.12,
      rimLight: 0.35,
      rimAngleDeg: 25,
      rimColor: '#E0EEFF',
      colorContrast: 1.22,
      colorSaturation: 1.15,
    },
  },
  {
    id: 'manga-tone',
    label: 'Manga Tone',
    title: 'Tương phản cao kiểu truyện tranh, chấm halftone, speedlines & khử bão hòa nhẹ',
    values: {
      ...DEFAULT_POST_FX,
      steppedTiming: '2s',
      targetFps: 12,
      secondaryFps: 0,
      celCrisp: 0.8,
      lineBoil: 0.3,
      halftone: 0.6,
      speedlines: 0.28,
      vignette: 0.3,
      filmGrain: 0.2,
      colorExposure: 0.04,
      colorContrast: 1.38,
      colorSaturation: 0.25,
      colorTemp: -0.1,
    },
  },
];

const FPS_CHIPS: { label: string; value: number; title: string }[] = [
  { label: 'Mượt', value: 0, title: '0 = mượt gốc 60fps' },
  { label: '8', value: 8, title: '8 fps (On-Threes chậm)' },
  { label: '12', value: 12, title: '12 fps (Anime On-Twos chuẩn)' },
  { label: '18', value: 18, title: '18 fps (Sakuga linh hoạt)' },
  { label: '24', value: 24, title: '24 fps (Điện ảnh Anime Movie)' },
  { label: '30', value: 30, title: '30 fps (Web / Game mượt)' },
];

interface CompactSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  badge: string;
  title: string;
  defaultValue: number;
  onChange: (val: number) => void;
  centerZero?: boolean;
}

const CompactSlider: React.FC<CompactSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  badge,
  title,
  defaultValue,
  onChange,
  centerZero = false,
}) => {
  const span = max - min || 1;
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  const zeroPct = centerZero
    ? Math.max(0, Math.min(100, ((0 - min) / span) * 100))
    : 0;

  const trackBg = centerZero
    ? value >= 0
      ? `linear-gradient(to right, var(--kr-border) 0%, var(--kr-border) ${zeroPct}%, var(--kr-accent) ${zeroPct}%, var(--kr-accent) ${pct}%, var(--kr-border) ${pct}%, var(--kr-border) 100%)`
      : `linear-gradient(to right, var(--kr-border) 0%, var(--kr-border) ${pct}%, var(--kr-accent) ${pct}%, var(--kr-accent) ${zeroPct}%, var(--kr-border) ${zeroPct}%, var(--kr-border) 100%)`
    : `linear-gradient(to right, var(--kr-accent) 0%, var(--kr-accent) ${pct}%, var(--kr-border) ${pct}%, var(--kr-border) 100%)`;

  return (
    <div className="group py-0.5" title={title}>
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <span className="text-[11.5px] font-medium text-[#1A1917] truncate">
          {label}
        </span>
        <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-white border border-[#E4DFD5] text-[#4C4843] leading-none shrink-0">
          {badge}
        </span>
      </div>
      <div className="relative flex items-center h-4">
        {centerZero && (
          <div
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 w-[1px] h-2.5 bg-[#7A746C]/60"
            style={{ left: `${zeroPct}%` }}
          />
        )}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          title={`${title} · Double-click để đặt lại`}
          onDoubleClick={() => onChange(defaultValue)}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="atelier-slider"
          style={{ background: trackBg }}
        />
      </div>
    </div>
  );
};

interface LabSectionProps {
  title: string;
  icon: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  rightTag?: string;
  children: React.ReactNode;
}

const LabSection: React.FC<LabSectionProps> = ({
  title,
  icon,
  open,
  onToggle,
  rightTag,
  children,
}) => (
  <div className="shrink-0 rounded-lg bg-white border border-[#E4DFD5] overflow-hidden">
    <button
      type="button"
      onClick={onToggle}
      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-[#FAF8F4] transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="text-[#254EDB] shrink-0">{icon}</span>
        <span className="text-[12px] font-semibold tracking-tight text-[#1A1917] truncate">
          {title}
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {rightTag && (
          <span className="font-mono-num text-[10.5px] font-semibold text-[#7A746C] whitespace-nowrap">
            {rightTag}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#7A746C] transition-transform ${
            open ? 'rotate-0' : '-rotate-90'
          }`}
        />
      </div>
    </button>
    {open && (
      <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[#E4DFD5] space-y-2 bg-[#FAF8F4]">
        {children}
      </div>
    )}
  </div>
);

export const AnimeLabPanel: React.FC<AnimeLabPanelProps> = ({
  postFx,
  onChangePostFx,
  className = '',
}) => {
  const [openSections, setOpenSections] = useState({
    timing: true,
    gpuFx: true,
    color: true,
  });

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const patchFx = (partial: Partial<PostFxSettings>) => {
    onChangePostFx({ ...postFx, ...partial });
  };

  const setTargetFps = (fps: number) => {
    const clamped = Math.max(0, Math.min(60, Math.round(fps)));
    patchFx({
      targetFps: clamped,
      steppedTiming: syncSteppedTiming(clamped),
    });
  };

  const targetFps = postFx.targetFps ?? 0;
  const secondaryFps = postFx.secondaryFps ?? 0;
  const gateWeave = postFx.gateWeave ?? 0;
  const smearStrength = postFx.smearStrength ?? 0;
  const celCrisp = postFx.celCrisp ?? 0;
  const diffusion = postFx.diffusion ?? 0;
  const filmGrain = postFx.filmGrain ?? 0;
  const speedlines = postFx.speedlines ?? 0;
  const vignette = postFx.vignette ?? 0;
  const halftone = postFx.halftone ?? 0;
  const colorExposure = postFx.colorExposure ?? 0;
  const colorContrast = postFx.colorContrast ?? 1;
  const colorSaturation = postFx.colorSaturation ?? 1;
  const colorTemp = postFx.colorTemp ?? 0;

  const pctText = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <div
      className={`atelier-scroll overflow-y-auto flex flex-col gap-2 p-2.5 bg-[#FAF8F4] text-[#1A1917] select-none ${className}`}
    >
      {/* 1. Style Presets */}
      <div className="shrink-0 rounded-lg bg-white border border-[#E4DFD5] p-2">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-[#254EDB] shrink-0" />
            <span className="text-[12px] font-semibold text-[#1A1917] truncate">
              Preset
            </span>
          </div>
          <button
            type="button"
            title={STYLE_PRESETS[0].title}
            onClick={() => onChangePostFx({ ...STYLE_PRESETS[0].values })}
            className="h-6 inline-flex items-center justify-center gap-1 px-2 rounded text-[10.5px] font-semibold bg-[#FAF8F4] border border-[#E4DFD5] text-[#5C5750] hover:text-[#1A1917] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3 shrink-0" />
            <span>Reset</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {STYLE_PRESETS.slice(1).map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.title}
              onClick={() => onChangePostFx({ ...preset.values })}
              className="h-7 px-2 rounded text-[11px] font-medium text-left truncate bg-[#FAF8F4] border border-[#E4DFD5] text-[#1A1917] hover:border-[#254EDB] hover:text-[#254EDB] transition-colors cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Traditional Anime Timing */}
      <LabSection
        title="Nhịp Anime"
        icon={<Film className="w-3.5 h-3.5" />}
        open={openSections.timing}
        onToggle={() => toggleSection('timing')}
        rightTag={targetFps === 0 ? '60fps' : `${targetFps}fps`}
      >
        <CompactSlider
          label="FPS"
          value={targetFps}
          min={0}
          max={60}
          step={1}
          badge={targetFps === 0 ? '60 fps' : `${targetFps} fps`}
          title="0 = mượt gốc 60fps; 12 = anime On-Twos cổ điển; 24 = điện ảnh"
          defaultValue={0}
          onChange={setTargetFps}
        />

        <div className="grid grid-cols-6 gap-1 pb-0.5">
          {FPS_CHIPS.map((chip) => {
            const active = targetFps === chip.value;
            return (
              <button
                key={chip.value}
                type="button"
                title={chip.title}
                onClick={() => setTargetFps(chip.value)}
                className={`h-6 font-mono-num rounded text-[10.5px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#254EDB] border-[#254EDB] text-white'
                    : 'bg-white border-[#E4DFD5] text-[#5C5750] hover:text-[#1A1917]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <CompactSlider
          label="On-Twos"
          value={secondaryFps}
          min={0}
          max={30}
          step={1}
          badge={secondaryFps === 0 ? 'Auto' : `${secondaryFps} fps`}
          title="Tách nhịp riêng cho tóc và vật lý phụ so với thân (vd: thân 24fps + tóc 12fps; 0 = theo nhịp chính)"
          defaultValue={0}
          onChange={(v) => patchFx({ secondaryFps: Math.round(v) })}
        />

        <CompactSlider
          label="Gate Weave"
          value={gateWeave}
          min={0}
          max={1}
          step={0.01}
          badge={pctText(gateWeave)}
          title="Độ rung nhẹ khung hình kiểu máy chiếu cel 35mm (0 = tắt, 1 = rung mạnh)"
          defaultValue={0}
          onChange={(v) => patchFx({ gateWeave: v })}
        />

        <CompactSlider
          label="2D Smear"
          value={smearStrength}
          min={0}
          max={1}
          step={0.01}
          badge={pctText(smearStrength)}
          title="Vệt kéo giãn chuyển động theo vận tốc 2D cho pha vung/lướt nhanh (0..1)"
          defaultValue={0}
          onChange={(v) => patchFx({ smearStrength: v })}
        />

        <CompactSlider
          label="Cel Crisp"
          value={celCrisp}
          min={0}
          max={1}
          step={0.01}
          badge={pctText(celCrisp)}
          title="Tăng độ đanh sắc cạnh mực vẽ tay phong cách cel truyền thống (0..1)"
          defaultValue={0}
          onChange={(v) => patchFx({ celCrisp: v })}
        />

        <CompactSlider
          label="Line Boil"
          value={postFx.lineBoil}
          min={0}
          max={1}
          step={0.01}
          badge={pctText(postFx.lineBoil)}
          title="Nhiễu rung nét vẽ ở tần số 6-8 Hz mô phỏng nét chì vẽ tay từng frame (0..1)"
          defaultValue={0}
          onChange={(v) => patchFx({ lineBoil: v })}
        />
      </LabSection>

      {/* 3. GPU Lighting & Post-FX */}
      <LabSection
        title="Ánh sáng & FX"
        icon={<Sun className="w-3.5 h-3.5" />}
        open={openSections.gpuFx}
        onToggle={() => toggleSection('gpuFx')}
      >
        <div
          className="flex items-center justify-between py-0.5"
          title="Bật đổ bóng alpha 2D từ tóc mái lên khuôn mặt"
        >
          <span className="text-[11.5px] font-medium text-[#1A1917]">
            Cast Shadow
          </span>
          <button
            type="button"
            onClick={() => patchFx({ castShadow: !postFx.castShadow })}
            className={`h-6 px-2.5 rounded text-[10.5px] font-mono-num font-semibold border transition-colors cursor-pointer ${
              postFx.castShadow
                ? 'bg-[#254EDB] border-[#254EDB] text-white'
                : 'bg-white border-[#E4DFD5] text-[#5C5750]'
            }`}
          >
            {postFx.castShadow ? 'ON' : 'OFF'}
          </button>
        </div>

        {postFx.castShadow && (
          <CompactSlider
            label="Shadow Opacity"
            value={postFx.castShadowOpacity}
            min={0.05}
            max={0.45}
            step={0.01}
            badge={pctText(postFx.castShadowOpacity)}
            title="Cường độ bóng đổ tóc mái lên mặt (0.05 = mờ nhẹ, 0.45 = đậm rõ)"
            defaultValue={DEFAULT_POST_FX.castShadowOpacity}
            onChange={(v) => patchFx({ castShadowOpacity: v })}
          />
        )}

        <div className="pt-1 border-t border-[#E4DFD5]/70 space-y-1.5">
          <div className="flex items-center justify-between gap-2" title="Chọn màu ánh sáng viền Rim Light">
            <span className="text-[11.5px] font-medium text-[#1A1917]">
              Rim Color
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-num text-[10.5px] font-semibold text-[#7A746C]">
                {postFx.rimColor.toUpperCase()}
              </span>
              <input
                type="color"
                value={postFx.rimColor}
                title="Chọn màu ánh sáng viền Rim Light"
                onChange={(e) => patchFx({ rimColor: e.target.value })}
                className="w-5 h-5 p-0 rounded border border-[#E4DFD5] bg-white cursor-pointer"
              />
            </div>
          </div>

          <CompactSlider
            label="Rim Light"
            value={postFx.rimLight}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(postFx.rimLight)}
            title="Cường độ ánh sáng viền tách nhân vật khỏi nền (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ rimLight: v })}
          />

          <CompactSlider
            label="Rim Angle"
            value={postFx.rimAngleDeg}
            min={0}
            max={360}
            step={1}
            badge={`${Math.round(postFx.rimAngleDeg)}°`}
            title="Hướng chiếu nguồn sáng viền quanh nhân vật (0°..360°)"
            defaultValue={DEFAULT_POST_FX.rimAngleDeg}
            onChange={(v) => patchFx({ rimAngleDeg: Math.round(v) })}
          />
        </div>

        <div className="pt-1 border-t border-[#E4DFD5]/70 space-y-1.5">
          <CompactSlider
            label="Diffusion"
            value={diffusion}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(diffusion)}
            title="Khuếch tán ánh sáng anime mượt kiểu điện ảnh (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ diffusion: v })}
          />

          <CompactSlider
            label="Bloom"
            value={postFx.bloom}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(postFx.bloom)}
            title="Bloom chọn lọc làm rực vùng sáng mạnh và mắt nhân vật (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ bloom: v })}
          />

          <CompactSlider
            label="Chromatic"
            value={postFx.chromatic}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(postFx.chromatic)}
            title="Tách kênh màu RGB ở rìa khung hình tạo cảm giác ống kính/hành động (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ chromatic: v })}
          />

          <CompactSlider
            label="Impact Frame"
            value={postFx.impactFrame}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(postFx.impactFrame)}
            title="Hiệu ứng tương phản đen-trắng gắt kiểu khung hình đòn đánh Sakuga (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ impactFrame: v })}
          />

          <CompactSlider
            label="Film Grain"
            value={filmGrain}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(filmGrain)}
            title="Nhiễu hạt phim nhựa 35mm đồng nhất trên GPU (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ filmGrain: v })}
          />

          <CompactSlider
            label="Speedlines"
            value={speedlines}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(speedlines)}
            title="Tia tập trung hướng tâm kiểu manga/anime hành động (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ speedlines: v })}
          />

          <CompactSlider
            label="Vignette"
            value={vignette}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(vignette)}
            title="Làm tối nhẹ bốn góc khung hình để dồn trọng tâm vào nhân vật (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ vignette: v })}
          />

          <CompactSlider
            label="Halftone"
            value={halftone}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(halftone)}
            title="Phủ lưới chấm tram in ấn manga lên vùng tối và trung tính (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ halftone: v })}
          />

          <CompactSlider
            label="Nét chì Genga"
            value={postFx.sketchEdge ?? 0}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(postFx.sketchEdge ?? 0)}
            title="Giả lập bản vẽ chì key-animation (Genga/Douga) bắt nét toàn bộ đường viền trong & ngoài các layer (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ sketchEdge: v })}
          />

          <CompactSlider
            label="Màu Cel 90s"
            value={postFx.celPosterize ?? 0}
            min={0}
            max={1}
            step={0.01}
            badge={pctText(postFx.celPosterize ?? 0)}
            title="Phân dải màu phẳng kiểu phim nhựa Cel Anime thập niên 90 (0..1)"
            defaultValue={0}
            onChange={(v) => patchFx({ celPosterize: v })}
          />
        </div>
      </LabSection>

      {/* 4. Color Grade */}
      <LabSection
        title="Color Grade"
        icon={<Palette className="w-3.5 h-3.5" />}
        open={openSections.color}
        onToggle={() => toggleSection('color')}
      >
        <CompactSlider
          label="Exposure"
          value={colorExposure}
          min={-0.5}
          max={0.5}
          step={0.01}
          badge={`${colorExposure > 0 ? '+' : ''}${colorExposure.toFixed(2)}`}
          title="Bù trừ độ phơi sáng tổng thể (-0.5 tối hơn .. 0 mặc định .. +0.5 sáng hơn)"
          defaultValue={0}
          centerZero
          onChange={(v) => patchFx({ colorExposure: v })}
        />

        <CompactSlider
          label="Contrast"
          value={colorContrast}
          min={0.6}
          max={1.6}
          step={0.01}
          badge={`${colorContrast.toFixed(2)}x`}
          title="Độ tương phản sáng-tối (0.6 dịu phẳng .. 1.0 chuẩn .. 1.6 gắt)"
          defaultValue={1}
          onChange={(v) => patchFx({ colorContrast: v })}
        />

        <CompactSlider
          label="Saturation"
          value={colorSaturation}
          min={0}
          max={2}
          step={0.01}
          badge={`${Math.round(colorSaturation * 100)}%`}
          title="Độ rực màu sắc (0% đơn sắc .. 100% chuẩn .. 200% rực rỡ)"
          defaultValue={1}
          onChange={(v) => patchFx({ colorSaturation: v })}
        />

        <CompactSlider
          label="Temperature"
          value={colorTemp}
          min={-1}
          max={1}
          step={0.01}
          badge={`${colorTemp > 0 ? '+' : ''}${colorTemp.toFixed(2)}`}
          title="Cân bằng tông màu (-1.0 lạnh xanh .. 0 trung tính .. +1.0 ấm vàng)"
          defaultValue={0}
          centerZero
          onChange={(v) => patchFx({ colorTemp: v })}
        />
      </LabSection>
    </div>
  );
};
