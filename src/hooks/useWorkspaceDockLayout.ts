import { useCallback, useEffect, useRef, useState } from 'react';
import type { TimelineLayoutMode } from '../components/TimelinePanel';

export type WorkspacePanelId = 'tools' | 'stage' | 'params';
export type DockDragPanelId = WorkspacePanelId | 'timeline';
export type DockToolTabId = 'parts' | 'params' | 'inspector' | 'anime';

export const DOCK_PANEL_MIME = 'application/x-komarig-dock-panel';
export const DOCK_TAB_MIME = 'application/x-komarig-dock-tab';

export interface WorkspaceDockState {
  columnOrder: [WorkspacePanelId, WorkspacePanelId, WorkspacePanelId];
  toolsWidthPx: number;
  paramsWidthPx: number;
  portraitSubLeftPx: number;
  timelineHeightPx: number;
  timelineSplitPct: number;
  portraitSwapTop: boolean;
  collapsedTools: boolean;
  collapsedParams: boolean;
  leftTabs: DockToolTabId[];
  rightTabs: DockToolTabId[];
  activeLeftTab: DockToolTabId;
  activeRightTab: DockToolTabId;
}

const STORAGE_KEY = 'komarig_ws_dock_v2';

const DEFAULT_DOCK_STATE: WorkspaceDockState = {
  columnOrder: ['tools', 'stage', 'params'],
  toolsWidthPx: 276,
  paramsWidthPx: 312,
  portraitSubLeftPx: 232,
  timelineHeightPx: 280,
  timelineSplitPct: 52,
  portraitSwapTop: false,
  collapsedTools: false,
  collapsedParams: false,
  leftTabs: ['parts', 'anime'],
  rightTabs: ['params', 'inspector'],
  activeLeftTab: 'parts',
  activeRightTab: 'params',
};

function computeAutoFitForViewport(): Partial<WorkspaceDockState> {
  if (typeof window === 'undefined') return {};
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let toolsWidthPx = 264;
  let paramsWidthPx = 304;
  let portraitSubLeftPx = 228;
  let timelineSplitPct = 52;
  if (vw >= 1680) {
    toolsWidthPx = 284;
    paramsWidthPx = 326;
    portraitSubLeftPx = 248;
    timelineSplitPct = 50;
  } else if (vw >= 1360) {
    toolsWidthPx = 258;
    paramsWidthPx = 294;
    portraitSubLeftPx = 224;
    timelineSplitPct = 52;
  } else {
    toolsWidthPx = 218;
    paramsWidthPx = 254;
    portraitSubLeftPx = 196;
    timelineSplitPct = 55;
  }
  const timelineHeightPx = Math.max(190, Math.min(340, Math.round(vh * 0.3)));
  return {
    toolsWidthPx,
    paramsWidthPx,
    portraitSubLeftPx,
    timelineHeightPx,
    timelineSplitPct,
  };
}

function isValidOrder(arr: unknown): arr is [WorkspacePanelId, WorkspacePanelId, WorkspacePanelId] {
  if (!Array.isArray(arr) || arr.length !== 3) return false;
  const set = new Set(arr);
  return set.has('tools') && set.has('stage') && set.has('params');
}

function loadInitialDockState(): WorkspaceDockState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceDockState>;
      return {
        columnOrder: isValidOrder(parsed.columnOrder)
          ? parsed.columnOrder
          : DEFAULT_DOCK_STATE.columnOrder,
        toolsWidthPx: clampNum(parsed.toolsWidthPx, 190, 440, DEFAULT_DOCK_STATE.toolsWidthPx),
        paramsWidthPx: clampNum(parsed.paramsWidthPx, 220, 480, DEFAULT_DOCK_STATE.paramsWidthPx),
        portraitSubLeftPx: clampNum(
          parsed.portraitSubLeftPx,
          170,
          380,
          DEFAULT_DOCK_STATE.portraitSubLeftPx
        ),
        timelineHeightPx: clampNum(
          parsed.timelineHeightPx,
          170,
          560,
          DEFAULT_DOCK_STATE.timelineHeightPx
        ),
        timelineSplitPct: clampNum(
          parsed.timelineSplitPct,
          34,
          72,
          DEFAULT_DOCK_STATE.timelineSplitPct
        ),
        portraitSwapTop: Boolean(parsed.portraitSwapTop),
        collapsedTools: Boolean(parsed.collapsedTools),
        collapsedParams: Boolean(parsed.collapsedParams),
        ...(() => {
          const validIds = new Set<DockToolTabId>(['parts', 'anime', 'params', 'inspector']);
          const rawL = Array.isArray(parsed.leftTabs)
            ? (parsed.leftTabs as DockToolTabId[]).filter((id) => validIds.has(id))
            : null;
          const rawR = Array.isArray(parsed.rightTabs)
            ? (parsed.rightTabs as DockToolTabId[]).filter((id) => validIds.has(id))
            : null;
          if (rawL && rawR && rawL.length + rawR.length > 0) {
            const seen = new Set<DockToolTabId>();
            const leftTabs = rawL.filter((id) => !seen.has(id) && Boolean(seen.add(id)));
            const rightTabs = rawR.filter((id) => !seen.has(id) && Boolean(seen.add(id)));
            const activeL = parsed.activeLeftTab as DockToolTabId | undefined;
            const activeR = parsed.activeRightTab as DockToolTabId | undefined;
            return {
              leftTabs,
              rightTabs,
              activeLeftTab:
                activeL && leftTabs.includes(activeL)
                  ? activeL
                  : (leftTabs[0] ?? DEFAULT_DOCK_STATE.activeLeftTab),
              activeRightTab:
                activeR && rightTabs.includes(activeR)
                  ? activeR
                  : (rightTabs[0] ?? DEFAULT_DOCK_STATE.activeRightTab),
            };
          }
          return {
            leftTabs: DEFAULT_DOCK_STATE.leftTabs,
            rightTabs: DEFAULT_DOCK_STATE.rightTabs,
            activeLeftTab: DEFAULT_DOCK_STATE.activeLeftTab,
            activeRightTab: DEFAULT_DOCK_STATE.activeRightTab,
          };
        })(),
      };
    }
    // Migrate legacy keys if present
    const legacySplit = Number(localStorage.getItem('komarig_tl_split_v2'));
    const legacyHeight = Number(localStorage.getItem('komarig_tl_height_v2'));
    const auto = computeAutoFitForViewport();
    return {
      ...DEFAULT_DOCK_STATE,
      ...auto,
      timelineSplitPct: clampNum(
        legacySplit,
        34,
        72,
        auto.timelineSplitPct ?? DEFAULT_DOCK_STATE.timelineSplitPct
      ),
      timelineHeightPx: clampNum(
        legacyHeight,
        170,
        560,
        auto.timelineHeightPx ?? DEFAULT_DOCK_STATE.timelineHeightPx
      ),
    };
  } catch {
    return { ...DEFAULT_DOCK_STATE, ...computeAutoFitForViewport() };
  }
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(min, Math.min(max, n));
}

export type SplitterKind =
  | { type: 'tools'; sign: 1 | -1 }
  | { type: 'params'; sign: 1 | -1 }
  | { type: 'portrait-sub'; sign: 1 | -1 }
  | { type: 'timeline-h' }
  | { type: 'timeline-split'; layout: TimelineLayoutMode };

export function useWorkspaceDockLayout(
  containerRef: React.RefObject<HTMLDivElement | null>
) {
  const [dock, setDock] = useState<WorkspaceDockState>(loadInitialDockState);
  const dockRef = useRef<WorkspaceDockState>(dock);
  dockRef.current = dock;

  const [draggingDockPanel, setDraggingDockPanel] = useState<DockDragPanelId | null>(null);
  const [dockHoverZone, setDockHoverZone] = useState<string | null>(null);

  const activeSplitterRef = useRef<{
    kind: SplitterKind;
    startPos: number;
    origVal: number;
    latestVal: number;
  } | null>(null);

  const persistDock = useCallback((next: WorkspaceDockState) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem('komarig_tl_split_v2', String(next.timelineSplitPct));
      localStorage.setItem('komarig_tl_height_v2', String(next.timelineHeightPx));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const applyCssVars = useCallback(
    (s: WorkspaceDockState) => {
      const el = containerRef.current;
      if (!el) return;
      el.style.setProperty('--ws-tools-w', `${s.toolsWidthPx}px`);
      el.style.setProperty('--ws-params-w', `${s.paramsWidthPx}px`);
      el.style.setProperty('--ws-sub-left-w', `${s.portraitSubLeftPx}px`);
      el.style.setProperty('--ws-tl-h', `${s.timelineHeightPx}px`);
      el.style.setProperty('--ws-tl-split', `${s.timelineSplitPct}%`);
    },
    [containerRef]
  );

  // Sync CSS vars whenever committed dock state changes
  useEffect(() => {
    applyCssVars(dock);
  }, [dock, applyCssVars]);

  // Auto-clamp panel widths on window resize so Stage always retains >= 320px width & >= 200px height
  useEffect(() => {
    let rafId = 0;
    const clampToViewport = () => {
      rafId = 0;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1024) return;
      const cur = dockRef.current;
      const minStageW = 320;
      const isNarrowTwoPanel = rect.width < 1220;
      const leftHidden = isNarrowTwoPanel || cur.leftTabs.length === 0;
      const usedW =
        (leftHidden ? 0 : cur.collapsedTools ? 30 : cur.toolsWidthPx) +
        (cur.collapsedParams ? 30 : cur.paramsWidthPx) +
        16;
      let nextTools = cur.toolsWidthPx;
      let nextParams = cur.paramsWidthPx;
      if (rect.width - usedW < minStageW) {
        const overflow = minStageW - (rect.width - usedW);
        if (!leftHidden && !cur.collapsedTools && !cur.collapsedParams) {
          nextTools = Math.max(190, Math.round(cur.toolsWidthPx - overflow * 0.45));
          nextParams = Math.max(220, Math.round(cur.paramsWidthPx - overflow * 0.55));
        } else if (!leftHidden && !cur.collapsedTools) {
          nextTools = Math.max(190, Math.round(cur.toolsWidthPx - overflow));
        } else if (!cur.collapsedParams) {
          nextParams = Math.max(220, Math.round(cur.paramsWidthPx - overflow));
        }
      }
      const maxTlH = Math.max(180, Math.round(rect.height - 200));
      const nextTlH = Math.min(cur.timelineHeightPx, maxTlH);
      if (
        nextTools !== cur.toolsWidthPx ||
        nextParams !== cur.paramsWidthPx ||
        nextTlH !== cur.timelineHeightPx
      ) {
        setDock((prev) => ({
          ...prev,
          toolsWidthPx: nextTools,
          paramsWidthPx: nextParams,
          timelineHeightPx: nextTlH,
        }));
      }
    };
    const onResize = () => {
      if (!rafId) rafId = requestAnimationFrame(clampToViewport);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [containerRef]);

  // Zero-React-re-render 60fps Splitter Drag Loop (updates CSS vars directly; commits on pointerup)
  useEffect(() => {
    let rafId = 0;
    let latestE: PointerEvent | null = null;

    const flush = () => {
      rafId = 0;
      const drag = activeSplitterRef.current;
      const e = latestE;
      const el = containerRef.current;
      if (!drag || !e || !el) return;

      const rect = el.getBoundingClientRect();
      const cur = dockRef.current;
      const { kind, startPos, origVal } = drag;

      if (kind.type === 'tools') {
        const maxTools = Math.max(
          200,
          Math.min(440, Math.round(rect.width - (cur.collapsedParams ? 30 : cur.paramsWidthPx) - 320))
        );
        const next = Math.max(190, Math.min(maxTools, Math.round(origVal + (e.clientX - startPos) * kind.sign)));
        drag.latestVal = next;
        el.style.setProperty('--ws-tools-w', `${next}px`);
      } else if (kind.type === 'params') {
        const maxParams = Math.max(
          230,
          Math.min(480, Math.round(rect.width - (cur.collapsedTools ? 30 : cur.toolsWidthPx) - 320))
        );
        const next = Math.max(220, Math.min(maxParams, Math.round(origVal + (e.clientX - startPos) * kind.sign)));
        drag.latestVal = next;
        el.style.setProperty('--ws-params-w', `${next}px`);
      } else if (kind.type === 'portrait-sub') {
        const deckW = (rect.width * cur.timelineSplitPct) / 100;
        const maxSub = Math.max(190, Math.min(380, Math.round(deckW - 210)));
        const next = Math.max(170, Math.min(maxSub, Math.round(origVal + (e.clientX - startPos) * kind.sign)));
        drag.latestVal = next;
        el.style.setProperty('--ws-sub-left-w', `${next}px`);
      } else if (kind.type === 'timeline-h') {
        const maxH = Math.max(180, Math.min(560, Math.round(rect.height - 190)));
        const next = Math.max(170, Math.min(maxH, Math.round(origVal + (startPos - e.clientY))));
        drag.latestVal = next;
        el.style.setProperty('--ws-tl-h', `${next}px`);
      } else if (kind.type === 'timeline-split') {
        const deltaPct = ((e.clientX - startPos) / Math.max(1, rect.width)) * 100;
        const signed = kind.layout === 'portrait-left' ? -deltaPct : deltaPct;
        const next = Number(Math.max(34, Math.min(72, origVal + signed)).toFixed(1));
        drag.latestVal = next;
        el.style.setProperty('--ws-tl-split', `${next}%`);
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!activeSplitterRef.current) return;
      latestE = e;
      if (!rafId) rafId = requestAnimationFrame(flush);
    };

    const onUp = () => {
      const drag = activeSplitterRef.current;
      if (!drag) return;
      activeSplitterRef.current = null;
      latestE = null;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';

      setDock((prev) => {
        const next = { ...prev };
        if (drag.kind.type === 'tools') next.toolsWidthPx = drag.latestVal;
        else if (drag.kind.type === 'params') next.paramsWidthPx = drag.latestVal;
        else if (drag.kind.type === 'portrait-sub') next.portraitSubLeftPx = drag.latestVal;
        else if (drag.kind.type === 'timeline-h') next.timelineHeightPx = drag.latestVal;
        else if (drag.kind.type === 'timeline-split') next.timelineSplitPct = drag.latestVal;
        persistDock(next);
        return next;
      });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [containerRef, persistDock]);

  const startSplitterDrag = useCallback((kind: SplitterKind, e: React.PointerEvent) => {
    e.preventDefault();
    const cur = dockRef.current;
    let origVal = 0;
    if (kind.type === 'tools') origVal = cur.toolsWidthPx;
    else if (kind.type === 'params') origVal = cur.paramsWidthPx;
    else if (kind.type === 'portrait-sub') origVal = cur.portraitSubLeftPx;
    else if (kind.type === 'timeline-h') origVal = cur.timelineHeightPx;
    else if (kind.type === 'timeline-split') origVal = cur.timelineSplitPct;

    activeSplitterRef.current = {
      kind,
      startPos: kind.type === 'timeline-h' ? e.clientY : e.clientX,
      origVal,
      latestVal: origVal,
    };
    document.body.style.userSelect = 'none';
    document.body.style.cursor = kind.type === 'timeline-h' ? 'row-resize' : 'col-resize';
  }, []);

  const updateDock = useCallback(
    (updater: (prev: WorkspaceDockState) => WorkspaceDockState) => {
      setDock((prev) => {
        const next = updater(prev);
        persistDock(next);
        return next;
      });
    },
    [persistDock]
  );

  const swapColumns = useCallback(
    (a: WorkspacePanelId, b: WorkspacePanelId) => {
      if (a === b) return;
      updateDock((prev) => {
        const nextOrder = [...prev.columnOrder] as [
          WorkspacePanelId,
          WorkspacePanelId,
          WorkspacePanelId,
        ];
        const ia = nextOrder.indexOf(a);
        const ib = nextOrder.indexOf(b);
        if (ia === -1 || ib === -1) return prev;
        [nextOrder[ia], nextOrder[ib]] = [nextOrder[ib], nextOrder[ia]];
        return { ...prev, columnOrder: nextOrder };
      });
    },
    [updateDock]
  );

  const swapSidebars = useCallback(() => {
    swapColumns('tools', 'params');
  }, [swapColumns]);

  const toggleCollapse = useCallback(
    (panel: 'tools' | 'params') => {
      updateDock((prev) =>
        panel === 'tools'
          ? { ...prev, collapsedTools: !prev.collapsedTools }
          : { ...prev, collapsedParams: !prev.collapsedParams }
      );
    },
    [updateDock]
  );

  const toggleStageFocus = useCallback(() => {
    updateDock((prev) => {
      const bothCollapsed = prev.collapsedTools && prev.collapsedParams;
      return {
        ...prev,
        collapsedTools: !bothCollapsed,
        collapsedParams: !bothCollapsed,
      };
    });
  }, [updateDock]);

  const togglePortraitSwapTop = useCallback(() => {
    updateDock((prev) => ({ ...prev, portraitSwapTop: !prev.portraitSwapTop }));
  }, [updateDock]);

  const autoFitLayout = useCallback(() => {
    const fitted = computeAutoFitForViewport();
    updateDock((prev) => ({
      ...prev,
      ...fitted,
      collapsedTools: false,
      collapsedParams: false,
    }));
  }, [updateDock]);

  const resetLayout = useCallback(() => {
    const fitted = computeAutoFitForViewport();
    updateDock(() => ({
      ...DEFAULT_DOCK_STATE,
      ...fitted,
    }));
  }, [updateDock]);

  const resetSplitterToAutoFit = useCallback(
    (kind: SplitterKind['type']) => {
      const fitted = computeAutoFitForViewport();
      updateDock((prev) => {
        if (kind === 'tools') return { ...prev, toolsWidthPx: fitted.toolsWidthPx ?? 268 };
        if (kind === 'params') return { ...prev, paramsWidthPx: fitted.paramsWidthPx ?? 306 };
        if (kind === 'portrait-sub')
          return { ...prev, portraitSubLeftPx: fitted.portraitSubLeftPx ?? 228 };
        if (kind === 'timeline-h')
          return { ...prev, timelineHeightPx: fitted.timelineHeightPx ?? 260 };
        return { ...prev, timelineSplitPct: fitted.timelineSplitPct ?? 52 };
      });
    },
    [updateDock]
  );

  const setActiveGroupTab = useCallback(
    (side: 'left' | 'right', tab: DockToolTabId) => {
      updateDock((prev) =>
        side === 'left'
          ? { ...prev, activeLeftTab: tab, collapsedTools: false }
          : { ...prev, activeRightTab: tab, collapsedParams: false }
      );
    },
    [updateDock]
  );

  const moveTabToGroup = useCallback(
    (tab: DockToolTabId, targetSide: 'left' | 'right') => {
      updateDock((prev) => {
        const nextLeft = prev.leftTabs.filter((t) => t !== tab);
        const nextRight = prev.rightTabs.filter((t) => t !== tab);
        if (targetSide === 'left') {
          nextLeft.push(tab);
        } else {
          nextRight.push(tab);
        }
        return {
          ...prev,
          leftTabs: nextLeft,
          rightTabs: nextRight,
          activeLeftTab:
            targetSide === 'left'
              ? tab
              : nextLeft.includes(prev.activeLeftTab)
                ? prev.activeLeftTab
                : (nextLeft[0] ?? prev.activeLeftTab),
          activeRightTab:
            targetSide === 'right'
              ? tab
              : nextRight.includes(prev.activeRightTab)
                ? prev.activeRightTab
                : (nextRight[0] ?? prev.activeRightTab),
          collapsedTools: nextLeft.length === 0 ? true : targetSide === 'left' ? false : prev.collapsedTools,
          collapsedParams: nextRight.length === 0 ? true : targetSide === 'right' ? false : prev.collapsedParams,
        };
      });
    },
    [updateDock]
  );

  return {
    dock,
    draggingDockPanel,
    setDraggingDockPanel,
    dockHoverZone,
    setDockHoverZone,
    startSplitterDrag,
    swapColumns,
    swapSidebars,
    toggleCollapse,
    toggleStageFocus,
    togglePortraitSwapTop,
    setActiveGroupTab,
    moveTabToGroup,
    autoFitLayout,
    resetLayout,
    resetSplitterToAutoFit,
  };
}
