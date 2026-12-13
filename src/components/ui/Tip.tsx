import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TipProps {
  text?: string;
  delayMs?: number;
  children: React.ReactElement;
}

/**
 * Lightweight hover-delay portal tooltip (~600ms).
 * Never alters layout height, auto-hides on pointerdown/drag, and stays inside viewport.
 */
export const Tip: React.FC<TipProps> = ({ text, delayMs = 600, children }) => {
  const [pos, setPos] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const timerRef = useRef<number | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPos(null);
  }, []);

  useEffect(() => clear, [clear]);

  if (!text) return children;

  const onEnter = () => {
    clear();
    timerRef.current = window.setTimeout(() => {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      const below = rect.top < 48;
      const x = Math.max(124, Math.min(window.innerWidth - 124, rect.left + rect.width * 0.5));
      const y = below ? rect.bottom + 6 : rect.top - 6;
      setPos({ x, y, below });
    }, delayMs);
  };

  return (
    <span
      ref={anchorRef}
      onMouseEnter={onEnter}
      onMouseLeave={clear}
      onPointerDown={clear}
      onDragStart={clear}
      className="inline-flex items-center"
    >
      {children}
      {pos &&
        createPortal(
          <div
            style={{
              left: pos.x,
              top: pos.y,
              transform: pos.below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
            }}
            className="pointer-events-none fixed z-[9999] max-w-[240px] rounded-md bg-[#1A1917]/95 px-2 py-1 text-[10.5px] leading-snug text-[#FAF8F4] shadow-lg border border-white/10"
          >
            {text}
          </div>,
          document.body
        )}
    </span>
  );
};
