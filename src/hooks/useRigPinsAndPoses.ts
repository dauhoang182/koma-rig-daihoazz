import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarModel, CustomRigPin, ExpressionId, RigParams } from '../types/rig';
import { DEFAULT_RIG_PARAMS } from '../engine/presets';
import { createPinClip, type TimelineProject, uid } from '../engine/timelineEngine';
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

  const [customExpressions, setCustomExpressions] = useState<CustomExpressionSlot[]>(() =>
    loadCustomExpressions()
  );
  const [smartLinks, setSmartLinks] = useState<SmartLinkRule[]>(() => loadSmartLinks());

  // Custom Rig Bone/Pin Chain CRUD (pixel-accurate auto-binding + Parent -> Child FK chaining!)
  const handlePlaceRigPin = useCallback(
    (x: number, y: number, hitPart?: { id: string; name: string } | null) => {
      onBeforePinMutate?.();
      const existingPins = modelRef.current.customPins || [];
      const parentPin = selectedPinIdRef.current
        ? existingPins.find((p) => p.id === selectedPinIdRef.current)
        : undefined;
      const partIds = hitPart
        ? [hitPart.id]
        : parentPin
          ? [...parentPin.partIds]
          : [];
      const baseNum = existingPins.length + 1;
      const pinName = parentPin
        ? `${hitPart ? hitPart.name : 'Khớp'} #${baseNum}`
        : hitPart
          ? `${hitPart.name} Gốc`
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
    (pinId: string, patch: Partial<CustomRigPin>) => {
      onBeforePinMutate?.(`pin:${pinId}`);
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
      const src = (curr.customPins || []).find((p) => p.id === pinId);
      if (!src) return;
      onBeforePinMutate?.();
      const mirrored = mirrorCustomPin(src, curr.parts, curr.customPins || []);
      setModel((m) => {
        const next: AvatarModel = {
          ...m,
          customPins: [...(m.customPins || []), mirrored],
        };
        schedulePersistModelEdit(next);
        return next;
      });
      setSelectedPinId(mirrored.id);
      setShowRigPins(true);
      showToast(`Đã nhân bản đối xứng Pin "${mirrored.name}"`);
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
      setSelectedClipId(clip.id);
      showToast(`Đã chèn clip diễn hoạt Pin "${pin.name}" @ ${timelineTimeRef.current.toFixed(2)}s`);
    },
    [selectedTrackIdRef, setSelectedClipId, showToast, timelineTimeRef, updateTimelineProject]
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
