import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Music,
  Play,
  Pause,
  Square,
  Repeat,
  Scissors,
  X,
  Check,
  RotateCcw,
} from 'lucide-react';
import {
  encodeAudioBufferToWavFile,
  extractWaveformPeaks,
  getSharedAudioContext,
  sliceAudioBuffer,
  type LoadedAudioTrack,
} from '../engine/audioTimeline';

export interface AudioTrimConfirmPayload {
  trimmedTrack: LoadedAudioTrack;
  trimmedFile: File;
  startSec: number;
  endSec: number;
  isTrimmed: boolean;
  syncTimelineDuration: boolean;
}

interface AudioTrimModalProps {
  sourceFile: File;
  loadedTrack: LoadedAudioTrack;
  currentTimelineDurationSec: number;
  onConfirm: (payload: AudioTrimConfirmPayload) => void;
  onCancel: () => void;
}

const MIN_SEGMENT_SEC = 0.15;

function formatTimeSec(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${mins}:${rem.toFixed(2).padStart(5, '0')}`;
}

export const AudioTrimModal: React.FC<AudioTrimModalProps> = ({
  sourceFile,
  loadedTrack,
  currentTimelineDurationSec,
  onConfirm,
  onCancel,
}) => {
  const totalDur = Math.max(0.1, loadedTrack.durationSec);
  const defaultEnd = totalDur > 30 ? Math.min(totalDur, Math.max(5, currentTimelineDurationSec)) : totalDur;

  const [startSec, setStartSec] = useState<number>(0);
  const [endSec, setEndSec] = useState<number>(Number(defaultEnd.toFixed(2)));
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loopPreview, setLoopPreview] = useState<boolean>(true);
  const [syncTimelineDuration, setSyncTimelineDuration] = useState<boolean>(true);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragModeRef = useRef<'none' | 'start' | 'end' | 'move' | 'scrub'>('none');
  const dragAnchorXRef = useRef<number>(0);
  const dragAnchorStartRef = useRef<number>(0);
  const dragAnchorEndRef = useRef<number>(0);

  // Preview audio engine refs
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const playStartCtxTimeRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);
  const playRangeEndRef = useRef<number>(defaultEnd);
  const isPlayingRef = useRef<boolean>(false);
  const startSecRef = useRef<number>(startSec);
  const endSecRef = useRef<number>(endSec);
  const loopRef = useRef<boolean>(loopPreview);
  const rafRef = useRef<number | null>(null);

  startSecRef.current = startSec;
  endSecRef.current = endSec;
  loopRef.current = loopPreview;

  // High-resolution waveform peaks for the trimmer canvas
  const densePeaks = useMemo(
    () => extractWaveformPeaks(loadedTrack.buffer, 640),
    [loadedTrack.buffer]
  );

  const stopPreview = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.onended = null;
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore already stopped
      }
      sourceNodeRef.current = null;
    }
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, []);

  const startPreviewFrom = useCallback(
    (fromSec: number) => {
      stopPreview();
      const rangeStart = startSecRef.current;
      const rangeEnd = endSecRef.current;
      const clampedStart =
        fromSec >= rangeStart && fromSec < rangeEnd - 0.03 ? fromSec : rangeStart;
      const playDur = Math.max(0.05, rangeEnd - clampedStart);

      const ctx = getSharedAudioContext();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const src = ctx.createBufferSource();
      src.buffer = loadedTrack.buffer;
      src.connect(ctx.destination);

      playStartCtxTimeRef.current = ctx.currentTime;
      playStartOffsetRef.current = clampedStart;
      playRangeEndRef.current = rangeEnd;
      sourceNodeRef.current = src;
      isPlayingRef.current = true;
      setIsPlaying(true);
      setPlayheadSec(clampedStart);

      src.onended = () => {
        if (sourceNodeRef.current !== src) return;
        sourceNodeRef.current = null;
        if (loopRef.current && isPlayingRef.current) {
          startPreviewFrom(startSecRef.current);
        } else {
          if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          isPlayingRef.current = false;
          setIsPlaying(false);
          setPlayheadSec(startSecRef.current);
        }
      };

      src.start(0, clampedStart, playDur);

      const tick = () => {
        if (!isPlayingRef.current || sourceNodeRef.current !== src) return;
        const elapsed = Math.max(0, ctx.currentTime - playStartCtxTimeRef.current);
        const cur = Math.min(playRangeEndRef.current, playStartOffsetRef.current + elapsed);
        setPlayheadSec(cur);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [loadedTrack.buffer, stopPreview]
  );

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      stopPreview();
    } else {
      startPreviewFrom(playheadSec);
    }
  }, [playheadSec, startPreviewFrom, stopPreview]);

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, [stopPreview]);

  // Keyboard shortcuts inside modal (Space = play/pause, Escape = close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        stopPreview();
        onCancel();
      } else if (e.code === 'Space' && !isInput) {
        e.preventDefault();
        e.stopPropagation();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onCancel, stopPreview, togglePlay]);

  // Draw waveform + selection + handles + playhead
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width));
    const h = Math.max(96, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const rulerH = 20;
    const waveH = h - rulerH;
    const midY = waveH * 0.5;

    // Background
    ctx.fillStyle = '#F7F4EE';
    ctx.fillRect(0, 0, w, h);

    // Subtle center line
    ctx.strokeStyle = '#E4DFD5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    const startX = (startSec / totalDur) * w;
    const endX = (endSec / totalDur) * w;

    // Selected region tint
    ctx.fillStyle = 'rgba(37, 78, 219, 0.11)';
    ctx.fillRect(startX, 0, Math.max(1, endX - startX), waveH);

    // Waveform bars
    const n = densePeaks.length;
    const barStep = w / n;
    const barW = Math.max(1, barStep - 0.5);
    for (let i = 0; i < n; i++) {
      const x = i * barStep;
      const peak = densePeaks[i];
      const barH = Math.max(2, peak * (waveH * 0.84));
      const inRange = x + barW >= startX && x <= endX;
      ctx.fillStyle = inRange ? '#254EDB' : '#C5BFB4';
      ctx.fillRect(x, midY - barH * 0.5, barW, barH);
    }

    // Dimmed masks outside selection
    ctx.fillStyle = 'rgba(26, 25, 23, 0.08)';
    if (startX > 0) ctx.fillRect(0, 0, startX, waveH);
    if (endX < w) ctx.fillRect(endX, 0, w - endX, waveH);

    // Top & bottom border of selection window
    ctx.fillStyle = '#254EDB';
    ctx.fillRect(startX, 0, Math.max(1, endX - startX), 2);
    ctx.fillRect(startX, waveH - 2, Math.max(1, endX - startX), 2);

    // Left (IN) & Right (OUT) handles
    const drawHandle = (hx: number, side: 'left' | 'right') => {
      const clampedX = Math.max(0, Math.min(w, hx));
      ctx.fillStyle = '#254EDB';
      ctx.fillRect(clampedX - 1.5, 0, 3, waveH);
      const tabW = 12;
      const tabH = 26;
      const tabX = side === 'left' ? Math.max(0, clampedX - 2) : Math.min(w - tabW, clampedX - tabW + 2);
      const tabY = midY - tabH * 0.5;
      ctx.fillStyle = '#254EDB';
      ctx.beginPath();
      ctx.roundRect(tabX, tabY, tabW, tabH, 4);
      ctx.fill();
      // Grip lines inside handle
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(tabX + 4, tabY + 7, 1.5, 12);
      ctx.fillRect(tabX + 7, tabY + 7, 1.5, 12);
    };
    drawHandle(startX, 'left');
    drawHandle(endX, 'right');

    // Playhead line
    const phX = (playheadSec / totalDur) * w;
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(phX, 0);
    ctx.lineTo(phX, waveH);
    ctx.stroke();
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.moveTo(phX - 5, 0);
    ctx.lineTo(phX + 5, 0);
    ctx.lineTo(phX, 7);
    ctx.closePath();
    ctx.fill();

    // Bottom time ruler
    ctx.fillStyle = '#EFECE5';
    ctx.fillRect(0, waveH, w, rulerH);
    ctx.strokeStyle = '#DFD9CE';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, waveH + 0.5);
    ctx.lineTo(w, waveH + 0.5);
    ctx.stroke();

    const targetTicks = Math.max(4, Math.min(10, Math.floor(w / 72)));
    const rawStep = totalDur / targetTicks;
    const niceSteps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
    const tickStep = niceSteps.find((s) => s >= rawStep) ?? Math.ceil(rawStep);

    ctx.fillStyle = '#6F6A62';
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    for (let t = 0; t <= totalDur + 0.001; t += tickStep) {
      const tx = (t / totalDur) * w;
      ctx.strokeStyle = '#CFC8BC';
      ctx.beginPath();
      ctx.moveTo(tx, waveH);
      ctx.lineTo(tx, waveH + 5);
      ctx.stroke();
      const label = t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}` : `${t.toFixed(tickStep < 1 ? 1 : 0)}s`;
      const textX = Math.min(w - 30, Math.max(3, tx + 3));
      ctx.fillText(label, textX, waveH + rulerH * 0.56);
    }
  }, [densePeaks, endSec, playheadSec, startSec, totalDur]);

  const xToSec = (clientX: number): number => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * totalDur;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const startX = (startSec / totalDur) * rect.width;
    const endX = (endSec / totalDur) * rect.width;

    const hitRadius = 14;
    if (Math.abs(relX - startX) <= hitRadius) {
      dragModeRef.current = 'start';
    } else if (Math.abs(relX - endX) <= hitRadius) {
      dragModeRef.current = 'end';
    } else if (relX > startX + hitRadius && relX < endX - hitRadius && e.shiftKey) {
      // Shift+drag inside selection moves the whole window
      dragModeRef.current = 'move';
    } else if (relX > startX + hitRadius && relX < endX - hitRadius) {
      // Dragging top 26px bar moves the whole window, clicking lower seeks playhead
      const relY = e.clientY - rect.top;
      if (relY <= 24) {
        dragModeRef.current = 'move';
      } else {
        dragModeRef.current = 'scrub';
        const sec = xToSec(e.clientX);
        setPlayheadSec(sec);
        if (isPlayingRef.current) {
          startPreviewFrom(sec);
        }
      }
    } else {
      dragModeRef.current = 'scrub';
      const sec = xToSec(e.clientX);
      // Clicking outside selection moves playhead inside or nudges nearest edge
      const clamped = Math.max(startSec, Math.min(endSec, sec));
      setPlayheadSec(clamped);
      if (isPlayingRef.current) {
        startPreviewFrom(clamped);
      }
    }

    dragAnchorXRef.current = e.clientX;
    dragAnchorStartRef.current = startSec;
    dragAnchorEndRef.current = endSec;
    canvas.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const mode = dragModeRef.current;
    if (mode === 'none') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();

    if (mode === 'start') {
      const next = Math.max(0, Math.min(endSec - MIN_SEGMENT_SEC, xToSec(e.clientX)));
      const rounded = Number(next.toFixed(2));
      setStartSec(rounded);
      if (playheadSec < rounded) setPlayheadSec(rounded);
    } else if (mode === 'end') {
      const next = Math.min(totalDur, Math.max(startSec + MIN_SEGMENT_SEC, xToSec(e.clientX)));
      const rounded = Number(next.toFixed(2));
      setEndSec(rounded);
      if (playheadSec > rounded) setPlayheadSec(rounded);
    } else if (mode === 'move') {
      const deltaSec = ((e.clientX - dragAnchorXRef.current) / Math.max(1, rect.width)) * totalDur;
      const span = dragAnchorEndRef.current - dragAnchorStartRef.current;
      let nextStart = dragAnchorStartRef.current + deltaSec;
      nextStart = Math.max(0, Math.min(totalDur - span, nextStart));
      const nextEnd = nextStart + span;
      setStartSec(Number(nextStart.toFixed(2)));
      setEndSec(Number(nextEnd.toFixed(2)));
      setPlayheadSec(Number(nextStart.toFixed(2)));
    } else if (mode === 'scrub') {
      const sec = Math.max(startSec, Math.min(endSec, xToSec(e.clientX)));
      setPlayheadSec(sec);
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const mode = dragModeRef.current;
    dragModeRef.current = 'none';
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    if (isPlayingRef.current && (mode === 'start' || mode === 'end' || mode === 'move')) {
      startPreviewFrom(startSecRef.current);
    } else if (isPlayingRef.current && mode === 'scrub') {
      startPreviewFrom(playheadSec);
    }
  };

  const applyQuickLength = (lenSec: number) => {
    const clampedLen = Math.min(totalDur, Math.max(MIN_SEGMENT_SEC, lenSec));
    let nextStart = startSec;
    let nextEnd = nextStart + clampedLen;
    if (nextEnd > totalDur) {
      nextEnd = totalDur;
      nextStart = Math.max(0, totalDur - clampedLen);
    }
    setStartSec(Number(nextStart.toFixed(2)));
    setEndSec(Number(nextEnd.toFixed(2)));
    setPlayheadSec(Number(nextStart.toFixed(2)));
    if (isPlayingRef.current) {
      startPreviewFrom(nextStart);
    }
  };

  const handleConfirmClick = () => {
    if (isProcessing) return;
    stopPreview();
    setIsProcessing(true);

    const isTrimmed = startSec > 0.01 || endSec < totalDur - 0.01;
    try {
      if (!isTrimmed) {
        onConfirm({
          trimmedTrack: loadedTrack,
          trimmedFile: sourceFile,
          startSec: 0,
          endSec: totalDur,
          isTrimmed: false,
          syncTimelineDuration,
        });
        return;
      }

      const slicedBuffer = sliceAudioBuffer(loadedTrack.buffer, startSec, endSec);
      const slicedPeaks = extractWaveformPeaks(slicedBuffer, 420);
      const trimmedFile = encodeAudioBufferToWavFile(slicedBuffer, loadedTrack.name);
      const baseName = loadedTrack.name.replace(/\.[^/.]+$/, '');
      const trimmedName = `${baseName} [${startSec.toFixed(1)}s-${endSec.toFixed(1)}s]`;
      const trimmedTrack: LoadedAudioTrack = {
        name: trimmedName,
        durationSec: slicedBuffer.duration,
        buffer: slicedBuffer,
        peaks: slicedPeaks,
      };
      onConfirm({
        trimmedTrack,
        trimmedFile,
        startSec,
        endSec,
        isTrimmed: true,
        syncTimelineDuration,
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const selectedDuration = Math.max(0, endSec - startSec);
  const sampleRateKhz = (loadedTrack.buffer.sampleRate / 1000).toFixed(1);
  const channelLabel = loadedTrack.buffer.numberOfChannels > 1 ? 'Stereo' : 'Mono';

  return (
    <div
      className="fixed inset-0 z-[9995] bg-[#1A1917]/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      onClick={() => {
        stopPreview();
        onCancel();
      }}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[#DFD9CE] bg-[#FAF8F4] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-white border-b border-[#E4DFD5] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#EEF2FD] border border-[#254EDB]/20 text-[#254EDB] flex items-center justify-center shrink-0">
              <Scissors className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[13.5px] font-bold text-[#1A1917] leading-tight">
                Cắt & Nghe thử âm thanh trước khi nhập Track
              </h2>
              <div className="flex items-center gap-1.5 text-[11px] text-[#7A746C] truncate mt-0.5">
                <Music className="w-3 h-3 shrink-0 text-[#254EDB]" />
                <span className="truncate font-medium text-[#3B3834]">{loadedTrack.name}</span>
                <span>·</span>
                <span className="font-mono-num shrink-0">{formatTimeSec(totalDur)}</span>
                <span>·</span>
                <span className="shrink-0">
                  {sampleRateKhz}kHz {channelLabel}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onCancel();
            }}
            className="p-1.5 rounded-lg text-[#6F6A62] hover:bg-[#F2EFE8] hover:text-[#1A1917] transition cursor-pointer"
            title="Đóng (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5">
          {/* Waveform Trimmer */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#6F6A62]">
              <span>
                Kéo 2 tay cầm xanh để cắt · Kéo mép trên vùng chọn (hoặc <kbd className="px-1 py-0.5 rounded bg-white border border-[#DCD6C9] text-[10px]">Shift</kbd>+kéo) để trượt cả đoạn
              </span>
              <span className="font-mono-num font-semibold text-[#254EDB]">
                Đoạn chọn: {selectedDuration.toFixed(2)}s
              </span>
            </div>
            <div className="rounded-xl border border-[#DCD6C9] overflow-hidden bg-[#F7F4EE] shadow-inner">
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                className="block w-full h-[136px] cursor-ew-resize touch-none select-none"
              />
            </div>
          </div>

          {/* Playback Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4DFD5] bg-white px-3 py-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#254EDB] hover:bg-[#1E40B8] text-white px-3 py-1.5 text-[12px] font-semibold transition cursor-pointer shadow-xs"
                title="Phát / Tạm dừng đoạn chọn (Space)"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Tạm dừng' : 'Nghe thử'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopPreview();
                  setPlayheadSec(startSec);
                }}
                className="p-1.5 rounded-lg border border-[#DFD9CE] bg-[#FAF8F4] hover:border-[#254EDB]/40 text-[#4C4843] hover:text-[#1A1917] transition cursor-pointer"
                title="Dừng và quay về điểm bắt đầu"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLoopPreview((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                  loopPreview
                    ? 'border-[#254EDB] bg-[#EEF2FD] text-[#254EDB]'
                    : 'border-[#DFD9CE] bg-[#FAF8F4] text-[#5C5750] hover:text-[#1A1917]'
                }`}
                title="Lặp lại đoạn chọn khi nghe thử"
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>Lặp đoạn</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-mono-num text-[#4C4843]">
              <span className="px-2 py-1 rounded-md bg-[#F4F1EA] border border-[#E4DFD5]">
                {formatTimeSec(playheadSec)}
              </span>
              <span className="text-[#9E978D]">/</span>
              <span className="text-[#7A746C]">{formatTimeSec(totalDur)}</span>
            </div>
          </div>

          {/* Numeric Inputs & Quick Presets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-[#E4DFD5] bg-white px-3 py-2">
              <label className="flex-1 flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7A746C]">
                  Bắt đầu (giây)
                </span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, Number((endSec - MIN_SEGMENT_SEC).toFixed(2)))}
                  step={0.1}
                  value={startSec}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isFinite(v)) return;
                    const clamped = Math.max(0, Math.min(endSec - MIN_SEGMENT_SEC, v));
                    setStartSec(Number(clamped.toFixed(2)));
                    if (playheadSec < clamped) setPlayheadSec(clamped);
                  }}
                  className="w-full rounded-md border border-[#DCD6C9] bg-[#FAF8F4] px-2 py-1 text-[12px] font-mono-num text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
                />
              </label>
              <label className="flex-1 flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7A746C]">
                  Kết thúc (giây)
                </span>
                <input
                  type="number"
                  min={Number((startSec + MIN_SEGMENT_SEC).toFixed(2))}
                  max={Number(totalDur.toFixed(2))}
                  step={0.1}
                  value={endSec}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isFinite(v)) return;
                    const clamped = Math.min(totalDur, Math.max(startSec + MIN_SEGMENT_SEC, v));
                    setEndSec(Number(clamped.toFixed(2)));
                    if (playheadSec > clamped) setPlayheadSec(clamped);
                  }}
                  className="w-full rounded-md border border-[#DCD6C9] bg-[#FAF8F4] px-2 py-1 text-[12px] font-mono-num text-[#1A1917] focus:outline-none focus:border-[#254EDB]"
                />
              </label>
            </div>

            <div className="rounded-xl border border-[#E4DFD5] bg-white px-3 py-2 flex flex-col justify-between gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7A746C]">
                Chọn nhanh độ dài từ điểm đầu
              </span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setStartSec(0);
                    setEndSec(Number(totalDur.toFixed(2)));
                    setPlayheadSec(0);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCD6C9] bg-[#FAF8F4] hover:border-[#254EDB]/50 hover:text-[#254EDB] px-2 py-1 text-[10.5px] font-medium text-[#3B3834] transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Toàn bộ
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickLength(currentTimelineDurationSec)}
                  className="rounded-md border border-[#254EDB]/30 bg-[#EEF2FD] hover:bg-[#E0E8FC] px-2 py-1 text-[10.5px] font-semibold text-[#254EDB] transition cursor-pointer"
                >
                  Khớp Timeline ({currentTimelineDurationSec.toFixed(1)}s)
                </button>
                {[3, 5, 10, 15].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={totalDur < sec * 0.5}
                    onClick={() => applyQuickLength(sec)}
                    className="rounded-md border border-[#DCD6C9] bg-[#FAF8F4] hover:border-[#254EDB]/50 hover:text-[#254EDB] disabled:opacity-40 px-2 py-1 text-[10.5px] font-mono-num font-medium text-[#3B3834] transition cursor-pointer"
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Sync Timeline Checkbox */}
          <label className="flex items-center gap-2 text-[11.5px] text-[#4C4843] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={syncTimelineDuration}
              onChange={(e) => setSyncTimelineDuration(e.target.checked)}
              className="rounded border-[#CFC8BC] text-[#254EDB] focus:ring-[#254EDB] cursor-pointer"
            />
            <span>
              Tự điều chỉnh độ dài Timeline khớp đoạn âm thanh ({Math.max(1, Math.min(120, Math.ceil(selectedDuration * 2) / 2)).toFixed(1)}s)
            </span>
          </label>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-white border-t border-[#E4DFD5] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onCancel();
            }}
            className="rounded-lg border border-[#DCD6C9] bg-[#FAF8F4] hover:bg-[#F2EFE8] px-3.5 py-1.5 text-[12px] font-medium text-[#4C4843] transition cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleConfirmClick}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#254EDB] hover:bg-[#1E40B8] disabled:opacity-50 text-white px-4 py-1.5 text-[12px] font-semibold transition cursor-pointer shadow-xs"
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              {isProcessing ? 'Đang cắt...' : `Nhập đoạn này vào Track (${selectedDuration.toFixed(1)}s)`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
