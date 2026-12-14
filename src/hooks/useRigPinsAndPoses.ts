import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarModel, CustomRigPin, ExpressionId, RigParams } from '../types/rig';
import { DEFAULT_RIG_PARAMS } from '../engine/presets';
import { createPinChainClip, createPinClip, type TimelineProject, uid } from '../engine/timelineEngine';
import { collectPinChainIds } from '../engine/pinChainSolver';
import {
  type CustomExpressionSlot,
  extractModifiedParams,
  loadCustomExpressions,
  mirrorCustomPin,
  mirrorRigParams,
  parsePoseClipboard,
  parseTimelineClipboard,
  saveCustomExpressions,
  serializePoseClipboard,
  serializeTimelineClipboard,
} from '../utils/poseAndExpressionUtils';
import { type SmartLinkRule, loadSmartLinks, saveSmartLinks } from '../utils/smartLinks';

export interface UseRigPinsAndPosesOptions {
  modelRef: React.MutableRefObject<AvatarModel>;
  paramsRef: React.MutableRefObject<RigParams>;
  timelineProjectRef: React.MutableRefObject<TimelineProject>;
  timelineTimeRef: React.MutableRefObject<number>;
  selectedTrackIdRef: React.MutableRefObject<string>;
  setModel: React.Dispatch<React.SetStateAction<AvatarModel>>;
  setParams: React.Dispatch<React.SetStateAction<RigParams>>;
  setActiveExpression: React.Dispatch<React.SetStateAction<ExpressionId>>;
  selectedPinId?: string | null;
  rigTargetPartId?: string;
  setSelectedPinId: React.Dispatch<React.SetStateAction<string | null>>;
  setPlacingRigPin: React.Dispatch<React.SetStateAction<boolean>>;
  setShowRigPins: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedClipId: React.Dispatch<React.SetStateAction<string | null>>;
  updateTimelineProject: (
    updater: (prev: TimelineProject) => TimelineProject,
    opts?: { recordHistory?: boolean }
  ) => void;
  schedulePersistModelEdit: (updatedModel: AvatarModel) => void;
  onBeforePinMutate?: (coalesceKey?: string) => void;
  showToast: (msg: string) => void;
  creatorOpen: boolean;
  settingsOpen: boolean;
  historyOpen: boolean;
}

export function useRigPinsAndPoses(options: UseRigPinsAndPosesOptions) {
  const {
    modelRef,
    paramsRef,
    timelineProjectRef,
    timelineTimeRef,
    selectedTrackIdRef,
    setModel,
    setParams,
    setActiveExpression,
    selectedPinId = null,
    rigTargetPartId = 'auto',
    setSelectedPinId,
    setShowRigPins,
    setSelectedClipId,
    updateTimelineProject,
    schedulePersistModelEdit,
    onBeforePinMutate,
    showToast,
    creatorOpen,
    settingsOpen,
    historyOpen,
  } = options;

  const selectedPinIdRef = useRef<string | null>(selectedPinId);
  selectedPinIdRef.current = selectedPinId;
  const rigTargetPartIdRef = useRef<string>(rigTargetPartId);
  rigTargetPartIdRef.current = rigTargetPartId;

  const [customExpressions, setCustomExpressions] = useState<CustomExpressionSlot[]>(() =>
    loadCustomExpressions()
  );
  const [smartLinks, setSmartLinks] = useState<SmartLinkRule[]>(() => loadSmartLinks());

  // Custom Rig Bone/Pin Chain CRUD (pixel-accurate auto-binding or locked target part + Parent -> Child FK chaining!)
  const handlePlaceRigPin = useCallback(
    (x: number, y: number, hitPart?: { id: string; name: string } | null) => {
      onBeforePinMutate?.();
      const existingPins = modelRef.current.customPins || [];
      const parentPin = selectedPinIdRef.current
        ? existingPins.find((p) => p.id === selectedPinIdRef.current)
        : undefined;

      const targetPref = rigTargetPartIdRef.current || 'auto';
      let partIds: string[];
      let resolvedPartName: string | null = null;

      if (targetPref === 'all') {
        partIds = [];
      } else if (targetPref !== 'auto') {
        const lockedPart = modelRef.current.parts.find((p) => p.id === targetPref);
        if (lockedPart) {
          partIds = [lockedPart.id];
          resolvedPartName = lockedPart.name;
        } else {
          partIds = hitPart ? [hitPart.id] : parentPin ? [...parentPin.partIds] : [];
          resolvedPartName = hitPart?.name ?? null;
        }
      } else {
        partIds = hitPart ? [hitPart.id] : parentPin ? [...parentPin.partIds] : [];
        resolvedPartName = hitPart?.name ?? null;
      }

      const baseNum = existingPins.length + 1;
      const pinName = parentPin
        ? `${resolvedPartName || 'Khớp'} #${baseNum}`
        : resolvedPartName
          ? `${resolvedPartName} Gốc`
          : `Xương ${baseNum}`;

      const boundPartObj =
        partIds.length === 1
          ? modelRef.current.parts.find((p) => p.id === partIds[0])
          : undefined;
      // Avoid double-sway on parts that already have strong built-in hair/skirt physics
      const defaultSpring =
        boundPartObj && boundPartObj.physicsWeight > 0.25 ? 0.15 : 0.45;

      const newPin: CustomRigPin = {
        id: uid('pin'),
        name: pinName,
        x,
        y,
        radius: parentPin ? Math.max(0.08, Number((parentPin.radius * 0.9).toFixed(2))) : 0.14,
        partIds,
        dx: 0,
        dy: 0,
        rotDeg: 0,
        spring: defaultSpring,
        parentPinId: parentPin?.id,
      };
      setModel((m) => {
        const next: AvatarModel = { ...m, customPins: [...(m.customPins || []), newPin] };
        schedulePersistModelEdit(next);
        return next;
      });
      // Keep placingRigPin active so user can chain Root -> Mid -> Tip in 3 clicks (Esc to finish)
      setShowRigPins(true);
      setSelectedPinId(newPin.id);
      showToast(
        parentPin
          ? `Đã nối xương "${parentPin.name}" → "${newPin.name}" (click tiếp để nối, Esc để xong)`
          : `Đã đặt khớp gốc "${newPin.name}" — click tiếp để nối xương con (Esc để xong)`
      );
    },
    [
      modelRef,
      onBeforePinMutate,
      schedulePersistModelEdit,
      setModel,
      setSelectedPinId,
      setShowRigPins,
      showToast,
    ]
  );

  const handleUpdateRigPin = useCallback(
    (pinId: string, patch: Partial<CustomRigPin>, undoKey?: string) => {
      onBeforePinMutate?.(undoKey ?? `pin:${pinId}`);
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          customPins: (m.customPins || []).map((p) => (p.id === pinId ? { ...p, ...patch } : p)),
        };
        schedulePersistModelEdit(next);
        return next;
      });
    },
    [onBeforePinMutate, schedulePersistModelEdit, setModel]
  );

  const handleDeleteRigPin = useCallback(
    (pinId: string) => {
      onBeforePinMutate?.();
      setModel((m) => {
        const list = m.customPins || [];
        const target = list.find((p) => p.id === pinId);
        const fallbackParentId = target?.parentPinId;
        const nextPins = list
          .filter((p) => p.id !== pinId)
          .map((p) =>
            p.parentPinId === pinId ? { ...p, parentPinId: fallbackParentId } : p
          );
        const next: AvatarModel = { ...m, customPins: nextPins };
        schedulePersistModelEdit(next);
        return next;
      });
      setSelectedPinId((curr) => (curr === pinId ? null : curr));
    },
    [onBeforePinMutate, schedulePersistModelEdit, setModel, setSelectedPinId]
  );

  const handleMirrorDuplicatePin = useCallback(
    (pinId: string) => {
      const curr = modelRef.current;
      const existing = curr.customPins || [];
      const chainIds = collectPinChainIds(existing, pinId);
      if (chainIds.length === 0) return;
      onBeforePinMutate?.();

      const workingList = [...existing];
      const idMap = new Map<string, string>();
      const created: CustomRigPin[] = [];

      for (const oldId of chainIds) {
        const src = existing.find((p) => p.id === oldId);
        if (!src) continue;
        const mirrored = mirrorCustomPin(src, curr.parts, workingList);
        if (src.parentPinId && idMap.has(src.parentPinId)) {
          mirrored.parentPinId = idMap.get(src.parentPinId);
        }
        idMap.set(oldId, mirrored.id);
        workingList.push(mirrored);
        created.push(mirrored);
      }

      if (created.length === 0) return;
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          customPins: [...(m.customPins || []), ...created],
        };
        schedulePersistModelEdit(next);
        return next;
      });
      setSelectedPinId(idMap.get(pinId) ?? created[0].id);
      setShowRigPins(true);
      showToast(
        created.length > 1
          ? `Đã nhân bản đối xứng chuỗi ${created.length} khớp (Trái ↔ Phải)`
          : `Đã nhân bản đối xứng khớp "${created[0].name}"`
      );
    },
    [modelRef, onBeforePinMutate, schedulePersistModelEdit, setModel, setSelectedPinId, setShowRigPins, showToast]
  );

  const handleKeyPinToTimeline = useCallback(
    (pin: CustomRigPin) => {
      const clip = createPinClip(
        timelineTimeRef.current,
        pin.id,
        { dx: pin.dx, dy: pin.dy, rotDeg: pin.rotDeg },
        pin.name
      );
      updateTimelineProject((prev) => {
        const target =
          prev.tracks.find((tr) => tr.id === selectedTrackIdRef.current && !tr.locked) ||
          prev.tracks.find((tr) => !tr.locked) ||
          prev.tracks[0];
        if (!target) return prev;
        return {
          ...prev,
          tracks: prev.tracks.map((tr) =>
            tr.id === target.id ? { ...tr, clips: [...tr.clips, clip] } : tr
          ),
        };
      });
      // Auto-reset base pose to 0 so base offset never double-stacks with the new Timeline clip
      if (Math.abs(pin.dx) > 0.0005 || Math.abs(pin.dy) > 0.0005 || Math.abs(pin.rotDeg) > 0.05) {
        onBeforePinMutate?.();
        setModel((m) => {
          const next: AvatarModel = {
            ...m,
            customPins: (m.customPins || []).map((p) =>
              p.id === pin.id ? { ...p, dx: 0, dy: 0, rotDeg: 0 } : p
            ),
          };
          schedulePersistModelEdit(next);
          return next;
        });
      }
      setSelectedClipId(clip.id);
      showToast(
        `Đã chèn clip khớp "${pin.name}" @ ${timelineTimeRef.current.toFixed(2)}s & đưa nền về 0°`
      );
    },
    [
      onBeforePinMutate,
      schedulePersistModelEdit,
      selectedTrackIdRef,
      setModel,
      setSelectedClipId,
      showToast,
      timelineTimeRef,
      updateTimelineProject,
    ]
  );

  const handleKeyPinChainToTimeline = useCallback(
    (pinId: string) => {
      const pins = modelRef.current.customPins || [];
      const chainIds = collectPinChainIds(pins, pinId);
      if (chainIds.length === 0) return;
      const chainPins = chainIds
        .map((id) => pins.find((p) => p.id === id))
        .filter((p): p is CustomRigPin => Boolean(p));
      if (chainPins.length === 0) return;

      const movedPins = chainPins.filter(
        (p) => Math.abs(p.dx) > 0.0005 || Math.abs(p.dy) > 0.0005 || Math.abs(p.rotDeg) > 0.05
      );
      const targetPins = movedPins.length > 0 ? movedPins : chainPins;
      const offsets: Record<string, { dx: number; dy: number; rotDeg: number }> = {};
      for (const p of targetPins) {
        offsets[p.id] = { dx: p.dx, dy: p.dy, rotDeg: p.rotDeg };
      }

      const rootName = chainPins[0].name;
      const clip = createPinChainClip(
        timelineTimeRef.current,
        offsets,
        chainPins.length > 1 ? `Chuỗi ${rootName} (${targetPins.length})` : rootName
      );
      updateTimelineProject((prev) => {
        const target =
          prev.tracks.find((tr) => tr.id === selectedTrackIdRef.current && !tr.locked) ||
          prev.tracks.find((tr) => !tr.locked) ||
          prev.tracks[0];
        if (!target) return prev;
        return {
          ...prev,
          tracks: prev.tracks.map((tr) =>
            tr.id === target.id ? { ...tr, clips: [...tr.clips, clip] } : tr
          ),
        };
      });
      // Auto-reset entire chain base pose to 0 so playback matches the keyed pose 1:1
      if (movedPins.length > 0) {
        const chainSet = new Set(chainIds);
        onBeforePinMutate?.();
        setModel((m) => {
          const next: AvatarModel = {
            ...m,
            customPins: (m.customPins || []).map((p) =>
              chainSet.has(p.id) ? { ...p, dx: 0, dy: 0, rotDeg: 0 } : p
            ),
          };
          schedulePersistModelEdit(next);
          return next;
        });
      }
      setSelectedClipId(clip.id);
      showToast(
        `Đã chèn clip chuỗi "${rootName}" (${targetPins.length} khớp) @ ${timelineTimeRef.current.toFixed(2)}s & đưa nền về 0°`
      );
    },
    [
      modelRef,
      onBeforePinMutate,
      schedulePersistModelEdit,
      selectedTrackIdRef,
      setModel,
      setSelectedClipId,
      showToast,
      timelineTimeRef,
      updateTimelineProject,
    ]
  );

  const handleResetPinChain = useCallback(
    (pinId: string) => {
      const pins = modelRef.current.customPins || [];
      const chainSet = new Set(collectPinChainIds(pins, pinId));
      if (chainSet.size === 0) return;
      onBeforePinMutate?.();
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          customPins: (m.customPins || []).map((p) =>
            chainSet.has(p.id) ? { ...p, dx: 0, dy: 0, rotDeg: 0 } : p
          ),
        };
        schedulePersistModelEdit(next);
        return next;
      });
      showToast(`Đã đưa cả chuỗi (${chainSet.size} khớp) về tư thế gốc 0°`);
    },
    [modelRef, onBeforePinMutate, schedulePersistModelEdit, setModel, showToast]
  );

  const handleChangeSmartLinks = useCallback((next: SmartLinkRule[]) => {
    setSmartLinks(next);
    saveSmartLinks(next);
  }, []);

  const handleSaveCustomExpression = useCallback(
    (slot: number) => {
      const currModel = modelRef.current;
      const variantSelections: Record<string, string | null> = {};
      for (const p of currModel.parts) {
        if (!p.variantGroup) continue;
        if (!(p.variantGroup in variantSelections)) {
          variantSelections[p.variantGroup] = null;
        }
        if (p.visible) {
          variantSelections[p.variantGroup] = p.id;
        }
      }
      const nextSlot: CustomExpressionSlot = {
        slot,
        name: `Biểu cảm ${slot}`,
        params: extractModifiedParams(paramsRef.current),
        ...(Object.keys(variantSelections).length > 0 ? { variantSelections } : {}),
        updatedAt: Date.now(),
      };
      setCustomExpressions((prev) => {
        const updated = [...prev.filter((s) => s.slot !== slot), nextSlot].sort(
          (a, b) => a.slot - b.slot
        );
        saveCustomExpressions(updated);
        return updated;
      });
      showToast(`Đã lưu Biểu cảm #${slot} (bấm phím ${slot} để gọi nhanh)`);
    },
    [modelRef, paramsRef, showToast]
  );

  const handleApplyCustomExpression = useCallback(
    (slot: number) => {
      const found = customExpressions.find((s) => s.slot === slot);
      if (!found) return;
      setActiveExpression('normal');
      setParams({ ...DEFAULT_RIG_PARAMS, ...found.params });
      if (found.variantSelections && Object.keys(found.variantSelections).length > 0) {
        const vs = found.variantSelections;
        setModel((m) => {
          let changed = false;
          const nextParts = m.parts.map((p) => {
            if (!p.variantGroup || !(p.variantGroup in vs)) return p;
            const wantVis = vs[p.variantGroup] !== null && vs[p.variantGroup] === p.id;
            if (p.visible !== wantVis) changed = true;
            return { ...p, visible: wantVis };
          });
          if (!changed) return m;
          const next = { ...m, parts: nextParts };
          schedulePersistModelEdit(next);
          return next;
        });
      }
      showToast(`Biểu cảm #${slot}: ${found.name}`);
    },
    [
      customExpressions,
      schedulePersistModelEdit,
      setActiveExpression,
      setModel,
      setParams,
      showToast,
    ]
  );

  const handleClearCustomExpression = useCallback(
    (slot: number) => {
      setCustomExpressions((prev) => {
        const updated = prev.filter((s) => s.slot !== slot);
        saveCustomExpressions(updated);
        return updated;
      });
      showToast(`Đã xóa ô Biểu cảm #${slot}`);
    },
    [showToast]
  );

  // Global hotkeys 1-9 for Custom Expressions
  useEffect(() => {
    if (creatorOpen || settingsOpen || historyOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        const slotNum = Number(e.key);
        if (customExpressions.some((s) => s.slot === slotNum)) {
          e.preventDefault();
          handleApplyCustomExpression(slotNum);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [creatorOpen, customExpressions, handleApplyCustomExpression, historyOpen, settingsOpen]);

  const handleMirrorPose = useCallback(() => {
    setParams((prev) => mirrorRigParams(prev));
    showToast('Đã lật đối xứng Pose (Trái ↔ Phải)');
  }, [setParams, showToast]);

  const handleCopyPose = useCallback(async () => {
    try {
      const variantSelections: Record<string, string | null> = {};
      for (const p of modelRef.current.parts) {
        if (!p.variantGroup) continue;
        if (!(p.variantGroup in variantSelections)) variantSelections[p.variantGroup] = null;
        if (p.visible) variantSelections[p.variantGroup] = p.id;
      }
      const payload = serializePoseClipboard(
        paramsRef.current,
        Object.keys(variantSelections).length > 0 ? variantSelections : undefined
      );
      await navigator.clipboard.writeText(payload);
      showToast('Đã copy Pose vào clipboard (có thể dán sang nhân vật khác)');
    } catch {
      showToast('Không thể truy cập clipboard để copy Pose.');
    }
  }, [modelRef, paramsRef, showToast]);

  const handlePastePose = useCallback(async () => {
    try {
      const raw = await navigator.clipboard.readText();
      const parsed = parsePoseClipboard(raw);
      if (!parsed) {
        showToast('Clipboard không chứa dữ liệu Pose KomaRig hợp lệ.');
        return;
      }
      setActiveExpression('normal');
      setParams({ ...DEFAULT_RIG_PARAMS, ...parsed.params });
      showToast('Đã dán Pose thành công!');
    } catch {
      showToast('Không thể đọc clipboard để dán Pose.');
    }
  }, [setActiveExpression, setParams, showToast]);

  const handleCopyTimeline = useCallback(async () => {
    try {
      const payload = serializeTimelineClipboard(timelineProjectRef.current);
      await navigator.clipboard.writeText(payload);
      showToast('Đã copy toàn bộ Timeline (có thể dán sang nhân vật khác)');
    } catch {
      showToast('Không thể truy cập clipboard để copy Timeline.');
    }
  }, [showToast, timelineProjectRef]);

  const handlePasteTimeline = useCallback(async () => {
    try {
      const raw = await navigator.clipboard.readText();
      const parsed = parseTimelineClipboard(raw);
      if (!parsed) {
        showToast('Clipboard không chứa dữ liệu Timeline KomaRig hợp lệ.');
        return;
      }
      updateTimelineProject(() => parsed);
      showToast(`Đã dán Timeline (${parsed.tracks.length} track, ${parsed.durationSec}s)`);
    } catch {
      showToast('Không thể đọc clipboard để dán Timeline.');
    }
  }, [showToast, updateTimelineProject]);

  return {
    customExpressions,
    setCustomExpressions,
    smartLinks,
    setSmartLinks,
    handleChangeSmartLinks,
    handlePlaceRigPin,
    handleUpdateRigPin,
    handleDeleteRigPin,
    handleMirrorDuplicatePin,
    handleKeyPinToTimeline,
    handleKeyPinChainToTimeline,
    handleResetPinChain,
    handleSaveCustomExpression,
    handleApplyCustomExpression,
    handleClearCustomExpression,
    handleMirrorPose,
    handleCopyPose,
    handlePastePose,
    handleCopyTimeline,
    handlePasteTimeline,
  };
}
