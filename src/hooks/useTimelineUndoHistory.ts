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

  const commitTimelineUndoSnapshot = useCallback((snapshot: TimelineProject) => {
    undoStackRef.current = [...undoStackRef.current.slice(-39), snapshot];
    redoStackRef.current = [];
    lastUndoPushRef.current = performance.now();
    setUndoRedoState({ canUndo: true, canRedo: false });
  }, []);

  const updateTimelineProject = useCallback(
    (updater: (prev: TimelineProject) => TimelineProject, opts?: { recordHistory?: boolean }) => {
      const recordHistory = opts?.recordHistory !== false;
      const prev = timelineProjectRef.current;
      const next = updater(prev);
      if (next === prev) return;
      timelineProjectRef.current = next;
      if (recordHistory) {
        undoStackRef.current = [...undoStackRef.current.slice(-39), prev];
        redoStackRef.current = [];
        lastUndoPushRef.current = performance.now();
        setUndoRedoState({ canUndo: true, canRedo: false });
      }
      setTimelineProject(next);
    },
    []
  );

  const handleTimelineUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1];
    const current = timelineProjectRef.current;
    undoStackRef.current = stack.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current.slice(-39), current];
    timelineProjectRef.current = prev;
    setTimelineProject(prev);
    setUndoRedoState({ canUndo: undoStackRef.current.length > 0, canRedo: true });
  }, []);

  const handleTimelineRedo = useCallback(() => {
    const stack = redoStackRef.current;
    if (stack.length === 0) return;
    const next = stack[stack.length - 1];
    const current = timelineProjectRef.current;
    redoStackRef.current = stack.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current.slice(-39), current];
    timelineProjectRef.current = next;
    setTimelineProject(next);
    setUndoRedoState({ canUndo: true, canRedo: redoStackRef.current.length > 0 });
  }, []);

  const resetTimelineProject = useCallback((nextProject?: TimelineProject) => {
    const resolved = nextProject ?? createDefaultTimeline();
    timelineProjectRef.current = resolved;
    setTimelineProject(resolved);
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
    commitTimelineUndoSnapshot,
    updateTimelineProject,
    handleTimelineUndo,
    handleTimelineRedo,
    resetTimelineProject,
  };
}
