import React, { useCallback, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { RigParams } from '../types/rig';

export interface XYJoystickPadProps {
  params: RigParams;
  onParamChange: <K extends keyof RigParams>(key: K, value: RigParams[K]) => void;
  showCameraMode?: boolean;
}

type JoystickModeId = 'head' | 'eyes' | 'body' | 'hip' | 'camera';

interface JoystickModeConfig {
  id: JoystickModeId;
  label: string;
  xKey: keyof RigParams;
  xMin: number;
  xMax: number;
  yKey: keyof RigParams;
  yMin: number;
  yMax: number;
  decimals: number;
  invertY: boolean;
}

const JOYSTICK_MODES: readonly JoystickModeConfig[] = [
  {
    id: 'head',
    label: 'Đầu',
    xKey: 'angleX',
    xMin: -30,
    xMax: 30,
    yKey: 'angleY',
    yMin: -30,
    yMax: 30,
    decimals: 1,
    invertY: true,
  },
  {
    id: 'eyes',
    label: 'Mắt',
    xKey: 'eyeBallX',
    xMin: -1,
    xMax: 1,
    yKey: 'eyeBallY',
    yMin: -1,
    yMax: 1,
    decimals: 2,
    invertY: true,
  },
  {
    id: 'body',
    label: 'Thân',
    xKey: 'bodyAngleX',
    xMin: -10,
    xMax: 10,
    yKey: 'bodyAngleY',
    yMin: -10,
    yMax: 10,
    decimals: 1,
    invertY: true,
  },
  {
    id: 'hip',
    label: 'Hông',
    xKey: 'hipSwayX',
    xMin: -10,
    xMax: 10,
    yKey: 'hipTiltZ',
    yMin: -15,
    yMax: 15,
    decimals: 1,
    invertY: true,
  },
  {
    id: 'camera',
    label: 'Cam',
    xKey: 'camPanX',
    xMin: -0.4,
    xMax: 0.4,
    yKey: 'camPanY',
    yMin: -0.4,
    yMax: 0.4,
    decimals: 2,
    invertY: true,
  },
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function formatSigned(value: number, decimals: number): string {
  const clean = Math.abs(value) < Math.pow(10, -(decimals + 1)) ? 0 : value;
  const fixed = clean.toFixed(decimals);
  return clean > 0 ? `+${fixed}` : fixed;
}

export const XYJoystickPad: React.FC<XYJoystickPadProps> = ({
  params,
  onParamChange,
  showCameraMode = false,
}) => {
  const [modeId, setModeId] = useState<JoystickModeId>('head');
  const [isDragging, setIsDragging] = useState(false);
  const padRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const visibleModes = useMemo(
    () => (showCameraMode ? JOYSTICK_MODES : JOYSTICK_MODES.filter((m) => m.id !== 'camera')),
    [showCameraMode]
  );

  const activeMode = useMemo(() => {
    const resolvedId: JoystickModeId = !showCameraMode && modeId === 'camera' ? 'head' : modeId;
    return visibleModes.find((m) => m.id === resolvedId) ?? visibleModes[0];
  }, [modeId, showCameraMode, visibleModes]);

  const rawX = Number(params[activeMode.xKey] ?? 0);
  const rawY = Number(params[activeMode.yKey] ?? 0);
  const xVal = clamp(rawX, activeMode.xMin, activeMode.xMax);
  const yVal = clamp(rawY, activeMode.yMin, activeMode.yMax);

  const nx = (xVal - activeMode.xMin) / (activeMode.xMax - activeMode.xMin);
  const ny = activeMode.invertY
    ? (activeMode.yMax - yVal) / (activeMode.yMax - activeMode.yMin)
    : (yVal - activeMode.yMin) / (activeMode.yMax - activeMode.yMin);

  const updateFromClientPos = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const u = clamp((clientX - rect.left) / rect.width, 0, 1);
      const v = clamp((clientY - rect.top) / rect.height, 0, 1);

      const nextXRaw = activeMode.xMin + u * (activeMode.xMax - activeMode.xMin);
      const nextYRaw = activeMode.invertY
        ? activeMode.yMax - v * (activeMode.yMax - activeMode.yMin)
        : activeMode.yMin + v * (activeMode.yMax - activeMode.yMin);

      const nextX = Math.round(nextXRaw * 1000) / 1000;
      const nextY = Math.round(nextYRaw * 1000) / 1000;

      onParamChange(activeMode.xKey, nextX);
      onParamChange(activeMode.yKey, nextY);
    },
    [activeMode, onParamChange]
  );

  const handleReset = useCallback(() => {
    onParamChange(activeMode.xKey, 0);
    onParamChange(activeMode.yKey, 0);
  }, [activeMode, onParamChange]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    setIsDragging(true);
    updateFromClientPos(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromClientPos(e.clientX, e.clientY);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const isNonZero = Math.abs(xVal) > 0.002 || Math.abs(yVal) > 0.002;

  return (
    <div className="rounded-xl border border-[#E5E0D6] bg-[#FAF8F4] p-2.5 select-none">
      {/* Segmented mode pills + Reset */}
      <div className="flex items-center justify-between gap-1.5 mb-2">
        <div className="flex items-center gap-0.5 rounded-lg bg-[#EFECE4] p-0.5 border border-[#E5E0D6]/70 min-w-0 flex-1">
          {visibleModes.map((m) => {
            const active = m.id === activeMode.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setModeId(m.id)}
                className={`flex-1 px-1.5 py-1 rounded-md text-[10px] leading-none font-medium transition-all truncate ${
                  active
                    ? 'bg-[#FFFFFF] text-[#254EDB] shadow-xs font-semibold'
                    : 'text-[#6E685F] hover:text-[#1C1B18]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleReset}
          disabled={!isNonZero}
          title="Reset X & Y (Double-click pad)"
          className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-md border text-[10px] font-medium transition-colors shrink-0 ${
            isNonZero
              ? 'bg-[#FFFFFF] border-[#E5E0D6] text-[#3F3B34] hover:border-[#254EDB] hover:text-[#254EDB]'
              : 'bg-[#FAF8F4] border-[#E5E0D6]/60 text-[#B3ACA0] cursor-default'
          }`}
        >
          <RotateCcw className="w-2.5 h-2.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* 2D Interactive Pad */}
      <div
        ref={padRef}
        role="slider"
        aria-label={`${activeMode.label} XY Joystick`}
        aria-valuetext={`X ${formatSigned(xVal, activeMode.decimals)}, Y ${formatSigned(yVal, activeMode.decimals)}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={handleReset}
        className="relative w-full h-[140px] rounded-lg bg-[#FFFFFF] border border-[#E5E0D6] cursor-crosshair touch-none overflow-hidden shadow-[inset_0_1px_3px_rgba(28,27,24,0.05)]"
      >
        {/* Crosshair center lines */}
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-[#E5E0D6]" />
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-[#E5E0D6]" />

        {/* Concentric ring guides */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 w-[96px] h-[96px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#E5E0D6]/85" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 w-[48px] h-[48px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-[#E5E0D6]/80" />

        {/* Center anchor dot */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#D2CBC0]" />

        {/* Vector tether from center to thumb */}
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <line
            x1={50}
            y1={50}
            x2={nx * 100}
            y2={ny * 100}
            stroke="#254EDB"
            strokeOpacity={isDragging ? 0.45 : 0.25}
            strokeWidth={1.2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {/* Draggable glowing blue thumb dot */}
        <div
          style={{
            left: `${nx * 100}%`,
            top: `${ny * 100}%`,
          }}
          className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#254EDB] border-2 border-[#FFFFFF] transition-transform duration-75 ${
            isDragging
              ? 'w-4 h-4 scale-110 shadow-[0_0_0_4px_rgba(37,78,219,0.22),0_0_14px_rgba(37,78,219,0.6)]'
              : 'w-3.5 h-3.5 shadow-[0_0_0_3px_rgba(37,78,219,0.14),0_0_10px_rgba(37,78,219,0.45)]'
          }`}
        />
      </div>

      {/* Live numeric readout row */}
      <div className="mt-2 flex items-center justify-between px-0.5 text-[11px] font-mono tabular-nums text-[#534E46]">
        <div className="flex items-center gap-1.5">
          <span className="text-[#8A8377] font-sans text-[10px]">X:</span>
          <span className={Math.abs(xVal) > 0.002 ? 'text-[#254EDB] font-semibold' : 'text-[#534E46]'}>
            {formatSigned(xVal, activeMode.decimals)}
          </span>
        </div>
        <div className="text-[10px] font-sans text-[#9A9386] truncate">
          {String(activeMode.xKey)} / {String(activeMode.yKey)}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[#8A8377] font-sans text-[10px]">Y:</span>
          <span className={Math.abs(yVal) > 0.002 ? 'text-[#254EDB] font-semibold' : 'text-[#534E46]'}>
            {formatSigned(yVal, activeMode.decimals)}
          </span>
        </div>
      </div>
    </div>
  );
};
