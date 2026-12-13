import { useCallback, useRef, useState } from 'react';
import { createDefaultTimeline, type TimelineProject } from '../engine/timelineEngine';

export interface TimelineUndoRedoState {
  canUndo: boolean;
  canRedo: boolean;
}

export function useTimelineUndoHistory() {
  const [timelineProject, setTimelineProject] = useState<TimelineProject>(() =>
    createDefaultTimeline()
  );
  const [undoRedoState, setUndoRedoState] = useState<TimelineUndoRedoState>({
    canUndo: false,
    canRedo: false,
  });

  const undoStackRef = useRef<TimelineProject[]>([]);
  const redoStackRef = useRef<TimelineProject[]>([]);
  const lastUndoPushRef = useRef<number>(0);
  const timelineProjectRef = useRef<TimelineProject>(timelineProject);
  timelineProjectRef.current = timelineProject;

  const pushTimelineUndoSnapshot = useCallback(() => {
    undoStackRef.current = [...undoStackRef.current.slice(-39), timelineProjectRef.current];
    redoStackRef.current = [];
    lastUndoPushRef.current = performance.now();
    setUndoRedoState({ canUndo: true, canRedo: false });
  }, []);

  const updateTimelineProject = useCallback(
    (updater: (prev: TimelineProject) => TimelineProject, opts?: { recordHistory?: boolean }) => {
      const recordHistory = opts?.recordHistory !== false;
      setTimelineProject((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        if (recordHistory) {
          const now = performance.now();
          if (now - lastUndoPushRef.current > 350) {
            undoStackRef.current = [...undoStackRef.current.slice(-39), prev];
            redoStackRef.current = [];
            lastUndoPushRef.current = now;
            setUndoRedoState({ canUndo: true, canRedo: false });
          }
        }
        return next;
      });
    },
    []
  );

  const handleTimelineUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1];
    undoStackRef.current = stack.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current.slice(-39), timelineProjectRef.current];
    setTimelineProject(prev);
    setUndoRedoState({ canUndo: undoStackRef.current.length > 0, canRedo: true });
  }, []);

  const handleTimelineRedo = useCallback(() => {
    const stack = redoStackRef.current;
    if (stack.length === 0) return;
    const next = stack[stack.length - 1];
    redoStackRef.current = stack.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current.slice(-39), timelineProjectRef.current];
    setTimelineProject(next);
    setUndoRedoState({ canUndo: true, canRedo: redoStackRef.current.length > 0 });
  }, []);

  const resetTimelineProject = useCallback((nextProject?: TimelineProject) => {
    setTimelineProject(nextProject ?? createDefaultTimeline());
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoRedoState({ canUndo: false, canRedo: false });
  }, []);

  return {
    timelineProject,
    setTimelineProject,
    timelineProjectRef,
    undoStackRef,
    redoStackRef,
    undoRedoState,
    pushTimelineUndoSnapshot,
    updateTimelineProject,
    handleTimelineUndo,
    handleTimelineRedo,
    resetTimelineProject,
  };
}
