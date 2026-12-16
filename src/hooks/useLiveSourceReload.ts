import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarModel, HistoryRecordMeta } from '../types/rig';
import { useI18n } from '../i18n/I18nContext';
import { loadPsdHandle, saveHistoryModel, savePsdHandle } from '../services/historyStorage';
import {
  importPngFileList,
  importPngFolderHandle,
  importPsdFile,
  measureCanvasAlphaBounds,
  pickPngDirectoryWithHandle,
  pickPsdFileWithHandle,
  supportsLiveDirectoryPicker,
  supportsLiveFilePicker,
} from '../utils/psdImporter';
import {
  type LiveLinkStatus,
  type LiveSourceTarget,
  LiveSourceWatcher,
  mergeHotReloadModel,
} from '../utils/liveSourceWatcher';
import { exportPsdFromModel, savePsdBlob } from '../utils/psdExporter';

export interface UseLiveSourceReloadOptions {
  activeModelId: string;
  activeModelCreatedWith?: AvatarModel['createdWith'];
  modelRef: React.MutableRefObject<AvatarModel>;
  psdInputRef: React.RefObject<HTMLInputElement | null>;
  folderInputRef: React.RefObject<HTMLInputElement | null>;
  isImporting: boolean;
  setIsImporting: React.Dispatch<React.SetStateAction<boolean>>;
  setModel: React.Dispatch<React.SetStateAction<AvatarModel>>;
  applyModelCore: (nextModel: AvatarModel) => void;
  refreshHistoryLists: () => Promise<HistoryRecordMeta[]>;
  setHistoryOpen: React.Dispatch<React.SetStateAction<boolean>>;
  schedulePersistModelEdit: (updatedModel: AvatarModel) => void;
  showToast: (msg: string) => void;
}

export function useLiveSourceReload(options: UseLiveSourceReloadOptions) {
  const {
    activeModelId,
    activeModelCreatedWith,
    modelRef,
    psdInputRef,
    folderInputRef,
    isImporting,
    setIsImporting,
    setModel,
    applyModelCore,
    refreshHistoryLists,
    setHistoryOpen,
    schedulePersistModelEdit,
    showToast,
  } = options;
  const { t } = useI18n();

  const [liveLinkStatus, setLiveLinkStatus] = useState<LiveLinkStatus | null>(null);
  const liveWatcherRef = useRef<LiveSourceWatcher | null>(null);
  const liveLinkedModelIdRef = useRef<string | null>(null);
  // Tracks model ids we already attempted to restore a persisted PSD handle for,
  // so the restore effect below never loops or re-attaches for the same model.
  const psdHandleRestoreAttemptedRef = useRef<Set<string>>(new Set());

  const disconnectLiveLink = useCallback(
    (silent = false) => {
      if (liveWatcherRef.current) {
        liveWatcherRef.current.dispose();
        liveWatcherRef.current = null;
      }
      liveLinkedModelIdRef.current = null;
      setLiveLinkStatus(null);
      if (!silent) {
        showToast('Đã ngắt liên kết Live Hot-Reload');
      }
    },
    [showToast]
  );

  const disconnectIfModelChanged = useCallback((nextModelId: string) => {
    if (liveLinkedModelIdRef.current && liveLinkedModelIdRef.current !== nextModelId) {
      if (liveWatcherRef.current) {
        liveWatcherRef.current.dispose();
        liveWatcherRef.current = null;
      }
      liveLinkedModelIdRef.current = null;
      setLiveLinkStatus(null);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (liveWatcherRef.current) {
        liveWatcherRef.current.dispose();
        liveWatcherRef.current = null;
      }
    };
  }, []);

  const attachLiveWatcher = useCallback(
    (modelId: string, target: LiveSourceTarget) => {
      if (liveWatcherRef.current) {
        liveWatcherRef.current.dispose();
        liveWatcherRef.current = null;
      }
      liveLinkedModelIdRef.current = modelId;
      setLiveLinkStatus({
        active: true,
        watching: true,
        kind: target.kind,
        label: target.label,
        lastReloadAt: null,
        reloading: false,
        error: null,
      });

      const watcher = new LiveSourceWatcher({
        target,
        pollIntervalMs: 1200,
        debounceMs: 350,
        onReload: (incomingModel, changedKeys) => {
          const curr = modelRef.current;
          if (!curr || curr.id !== liveLinkedModelIdRef.current) {
            for (const p of incomingModel.parts) {
              if (p.imageUrl.startsWith('blob:')) {
                try {
                  URL.revokeObjectURL(p.imageUrl);
                } catch {
                  // ignore
                }
              }
            }
            if (incomingModel.sourceImageUrl.startsWith('blob:')) {
              try {
                URL.revokeObjectURL(incomingModel.sourceImageUrl);
              } catch {
                // ignore
              }
            }
            return;
          }

          const merged = mergeHotReloadModel(curr, incomingModel, changedKeys);
          setModel(merged.model);
          schedulePersistModelEdit(merged.model);

          if (merged.revokedUrls.length > 0) {
            const toRevoke = [...merged.revokedUrls];
            window.setTimeout(() => {
              for (const url of toRevoke) {
                try {
                  URL.revokeObjectURL(url);
                } catch {
                  // ignore
                }
              }
            }, 2000);
          }

          const summaryParts: string[] = [];
          if (merged.updatedCount > 0) summaryParts.push(`cập nhật ${merged.updatedCount} lớp`);
          if (merged.addedCount > 0) summaryParts.push(`thêm ${merged.addedCount} lớp`);
          if (merged.removedCount > 0) summaryParts.push(`xóa ${merged.removedCount} lớp`);
          const detail = summaryParts.length > 0 ? summaryParts.join(', ') : 'đã đồng bộ lại';
          showToast(`⚡ Live Reload: ${detail} (giữ nguyên Pins & Timeline)`);
        },
        onStatusChange: (patch) => {
          setLiveLinkStatus((prev) => (prev ? { ...prev, ...patch } : prev));
        },
        onError: (err) => {
          showToast(`Live Reload lỗi: ${err.message}`);
        },
      });
      liveWatcherRef.current = watcher;
      watcher.start();
    },
    [modelRef, schedulePersistModelEdit, setModel, showToast]
  );

  // Phase 2.2: when a PSD-based model is (re)loaded (e.g. restored from history
  // after a page reload), re-attach the live watcher using the persisted PSD
  // file handle. Runs whenever activeModelId changes and skips silently when no handle exists.
  useEffect(() => {
    if (!activeModelId || activeModelCreatedWith !== 'psd') return;
    if (liveWatcherRef.current && liveLinkedModelIdRef.current === activeModelId) return;
    if (psdHandleRestoreAttemptedRef.current.has(activeModelId)) return;
    psdHandleRestoreAttemptedRef.current.add(activeModelId);
    let cancelled = false;
    void (async () => {
      const handle = await loadPsdHandle(activeModelId);
      if (cancelled || !handle) return;
      if (liveWatcherRef.current && liveLinkedModelIdRef.current === activeModelId) return;
      if (modelRef.current?.id !== activeModelId) return;
      attachLiveWatcher(activeModelId, {
        kind: 'psd',
        label: handle.name,
        handle,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [activeModelId, activeModelCreatedWith, attachLiveWatcher, modelRef]);

  const handleLiveReloadNow = useCallback(() => {
    void liveWatcherRef.current?.reloadNow();
  }, []);

  const handleToggleLiveWatch = useCallback(() => {
    const w = liveWatcherRef.current;
    if (!w) return;
    if (w.isWatching()) {
      w.pause();
    } else {
      w.resume();
    }
  }, []);

  const handleImportPsdLive = useCallback(async () => {
    if (isImporting) return;
    if (!supportsLiveFilePicker()) {
      psdInputRef.current?.click();
      return;
    }
    try {
      const picked = await pickPsdFileWithHandle();
      if (!picked) return;
      setIsImporting(true);
      const res = await importPsdFile(picked.file);
      await saveHistoryModel(res.model, 'imported');
      await refreshHistoryLists();
      disconnectIfModelChanged(res.model.id);
      applyModelCore(res.model);
      attachLiveWatcher(res.model.id, {
        kind: 'psd',
        label: picked.handle.name,
        handle: picked.handle,
      });
      // Phase 2.2: persist the original PSD handle so it can be restored when
      // this model is reloaded from history. savePsdHandle never throws.
      await savePsdHandle(res.model.id, picked.handle as FileSystemFileHandle);
      setHistoryOpen(false);
      const groupNote =
        res.variantGroups.length > 0 ? `, ${res.variantGroups.length} nhóm biến thể` : '';
      showToast(
        `🟢 Đã nhập PSD + bật Live Hot-Reload (${res.layerCount} lớp${groupNote}) — Ctrl+S để cập nhật tức thì!`
      );
    } catch (err: any) {
      showToast(err?.message || 'Không thể nhập file PSD.');
    } finally {
      setIsImporting(false);
    }
  }, [
    applyModelCore,
    attachLiveWatcher,
    disconnectIfModelChanged,
    isImporting,
    psdInputRef,
    refreshHistoryLists,
    setHistoryOpen,
    setIsImporting,
    showToast,
  ]);

  const handleImportFolderLive = useCallback(async () => {
    if (isImporting) return;
    if (!supportsLiveDirectoryPicker()) {
      folderInputRef.current?.click();
      return;
    }
    try {
      const dirHandle = await pickPngDirectoryWithHandle();
      if (!dirHandle) return;
      setIsImporting(true);
      const res = await importPngFolderHandle(dirHandle);
      await saveHistoryModel(res.model, 'imported');
      await refreshHistoryLists();
      disconnectIfModelChanged(res.model.id);
      applyModelCore(res.model);
      attachLiveWatcher(res.model.id, {
        kind: 'png-folder',
        label: dirHandle.name,
        handle: dirHandle,
      });
      setHistoryOpen(false);
      const groupNote =
        res.variantGroups.length > 0 ? `, ${res.variantGroups.length} nhóm biến thể` : '';
      showToast(
        `🟢 Đã nhập thư mục "${dirHandle.name}" + bật Live Hot-Reload (${res.layerCount} lớp${groupNote})`
      );
    } catch (err: any) {
      showToast(err?.message || 'Không thể nhập thư mục PNG.');
    } finally {
      setIsImporting(false);
    }
  }, [
    applyModelCore,
    attachLiveWatcher,
    disconnectIfModelChanged,
    folderInputRef,
    isImporting,
    refreshHistoryLists,
    setHistoryOpen,
    setIsImporting,
    showToast,
  ]);

  const handleImportFolderFiles = useCallback(
    async (files: FileList) => {
      if (isImporting || files.length === 0) return;
      setIsImporting(true);
      try {
        const res = await importPngFileList(files);
        await saveHistoryModel(res.model, 'imported');
        await refreshHistoryLists();
        disconnectIfModelChanged(res.model.id);
        applyModelCore(res.model);
        setHistoryOpen(false);
        const groupNote =
          res.variantGroups.length > 0 ? `, ${res.variantGroups.length} nhóm biến thể` : '';
        showToast(
          `Đã nhập thư mục "${res.model.name}" (${res.layerCount} lớp${groupNote})`
        );
      } catch (err: any) {
        showToast(err?.message || 'Không thể nhập thư mục ảnh PNG.');
      } finally {
        setIsImporting(false);
      }
    },
    [
      applyModelCore,
      disconnectIfModelChanged,
      isImporting,
      refreshHistoryLists,
      setHistoryOpen,
      setIsImporting,
      showToast,
    ]
  );

  const handleReplacePartImage = useCallback(
    async (partId: string, file: File) => {
      const curr = modelRef.current;
      const targetPart = curr.parts.find((p) => p.id === partId);
      if (!targetPart) return;
      try {
        const tempUrl = URL.createObjectURL(file);
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Không thể đọc ảnh PNG này.'));
          el.src = tempUrl;
        });
        URL.revokeObjectURL(tempUrl);

        const targetW = Math.max(64, curr.width || img.naturalWidth || 1024);
        const targetH = Math.max(64, curr.height || img.naturalHeight || 1024);
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D không khả dụng.');

        // If exact same dimensions, draw 1:1; otherwise fit centered preserving aspect
        if (img.naturalWidth === targetW && img.naturalHeight === targetH) {
          ctx.drawImage(img, 0, 0);
        } else {
          const scale = Math.min(
            targetW / Math.max(1, img.naturalWidth),
            targetH / Math.max(1, img.naturalHeight)
          );
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          ctx.drawImage(img, (targetW - dw) * 0.5, (targetH - dh) * 0.5, dw, dh);
        }

        const { bounds, hasPixels } = measureCanvasAlphaBounds(canvas);
        if (!hasPixels) {
          showToast('Ảnh thả vào hoàn toàn trong suốt, không thể thay lớp.');
          return;
        }
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
        });
        const nextUrl = URL.createObjectURL(blob);
        const oldUrl = targetPart.imageUrl;

        setModel((m) => {
          const next: AvatarModel = {
            ...m,
            parts: m.parts.map((p) =>
              p.id === partId ? { ...p, imageUrl: nextUrl, bounds } : p
            ),
          };
          schedulePersistModelEdit(next);
          return next;
        });

        if (oldUrl.startsWith('blob:')) {
          window.setTimeout(() => {
            try {
              URL.revokeObjectURL(oldUrl);
            } catch {
              // ignore
            }
          }, 2000);
        }
        showToast(`Đã thay ảnh cho lớp "${targetPart.name}" (giữ nguyên Pins & Timeline)`);
      } catch (err: any) {
        showToast(err?.message || 'Không thể thay ảnh cho lớp này.');
      }
    },
    [modelRef, schedulePersistModelEdit, setModel, showToast]
  );

  const handleApplyPaintedCanvas = useCallback(
    async (partId: string, canvas: HTMLCanvasElement, silent = false) => {
      const curr = modelRef.current;
      const targetPart = curr.parts.find((p) => p.id === partId);
      if (!targetPart) return;
      try {
        const { bounds, hasPixels } = measureCanvasAlphaBounds(canvas);
        if (!hasPixels) {
          if (!silent) showToast('Lớp đang hoàn toàn trong suốt, không thể áp dụng.');
          return;
        }
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
        });
        const nextUrl = URL.createObjectURL(blob);
        const oldUrl = targetPart.imageUrl;

        // Compute the updated model synchronously and update modelRef immediately
        // so callers like handleSavePaintedPartToDisk never read a stale model.
        const next: AvatarModel = {
          ...curr,
          parts: curr.parts.map((p) =>
            p.id === partId ? { ...p, imageUrl: nextUrl, bounds } : p
          ),
        };
        modelRef.current = next;

        setModel(() => {
          schedulePersistModelEdit(next);
          return next;
        });

        if (oldUrl.startsWith('blob:')) {
          window.setTimeout(() => {
            try {
              URL.revokeObjectURL(oldUrl);
            } catch {
              // ignore
            }
          }, 2000);
        }

        // Only write back to the original PSD on manual "Apply" (silent === false).
        // When silent === true (autoSync per stroke, or handleSavePaintedPartToDisk),
        // disk writing is handled by the caller to avoid heavy per-stroke PSD exports.
        if (!silent && liveLinkStatus?.kind === 'psd' && liveWatcherRef.current) {
          const result = await liveWatcherRef.current.writePsdFromModel(next);
          if (result.written) {
            showToast(t('toast.psdOverwriteSuccess', { name: targetPart.name }));
          } else if (result.reason === 'permission-denied') {
            showToast(t('toast.psdOverwritePermissionDenied'));
          } else if (result.reason !== 'aborted') {
            console.warn('[LiveSource] writePsdFromModel failed:', result.reason);
            showToast(t('toast.psdOverwriteFailed', { reason: result.reason || 'lỗi không rõ' }));
          }
        } else if (!silent) {
          showToast(`Đã áp dụng nét vẽ vào lớp "${targetPart.name}"`);
        }
      } catch (err: any) {
        if (!silent) showToast(err?.message || 'Không thể áp dụng nét vẽ.');
      }
    },
    [modelRef, schedulePersistModelEdit, setModel, showToast, liveLinkStatus?.kind, t]
  );

  const handleSavePaintedPartToDisk = useCallback(
    async (partId: string, canvas: HTMLCanvasElement) => {
      const curr = modelRef.current;
      const targetPart = curr.parts.find((p) => p.id === partId);
      if (!targetPart) return;
      try {
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
        });
        // Always apply to active rig first so stage & disk stay 100% synced
        await handleApplyPaintedCanvas(partId, canvas, true);

        const watcher = liveWatcherRef.current;
        if (watcher && liveLinkStatus?.kind === 'png-folder') {
          const written = await watcher.writePartPngToDisk(targetPart, blob);
          if (written) {
            showToast(`Đã ghi đè trực tiếp file "${written}" & cập nhật Rig`);
            return;
          }
        }

        // PSD source: overwrite the original PSD file via the live watcher handle.
        // Read modelRef.current AFTER handleApplyPaintedCanvas so we never write a stale model.
        if (watcher && liveLinkStatus?.kind === 'psd') {
          const updatedModel = modelRef.current;
          const result = await watcher.writePsdFromModel(updatedModel);
          if (result.written) {
            showToast(t('toast.psdOverwriteSuccessRig'));
            return;
          }
          if (result.reason === 'permission-denied') {
            // Fallback: let the user save a new PSD copy via picker/download
            try {
              const psdBlob = await exportPsdFromModel(updatedModel);
              const suggestedName = `${(liveLinkStatus.label || 'rig').replace(/[^a-zA-Z0-9_-]+/g, '_')}.psd`;
              const saved = await savePsdBlob(psdBlob, suggestedName);
              if (saved.saved) {
                showToast(t('toast.psdOverwritePermissionDeniedCopy'));
              } else {
                showToast(t('toast.psdOverwriteCopyFailed'));
              }
            } catch (fallbackErr: any) {
              showToast(fallbackErr?.message || t('toast.psdOverwriteFailedShort'));
            }
            return;
          }
          // Other failure reasons: fall through to PNG save picker below
          console.warn('[LiveSource] writePsdFromModel failed:', result.reason);
        }

        const safeName = `${(targetPart.name || targetPart.id).replace(/[^a-zA-Z0-9_-]+/g, '_')}.png`;
        const winAny = window as unknown as {
          showSaveFilePicker?: (opts: any) => Promise<any>;
        };
        if (typeof winAny.showSaveFilePicker === 'function') {
          try {
            const fh = await winAny.showSaveFilePicker({
              suggestedName: safeName,
              types: [{ description: 'PNG Image', accept: { 'image/png': ['.png'] } }],
            });
            const writable = await fh.createWritable();
            await writable.write(blob);
            await writable.close();
            showToast(`Đã lưu file "${safeName}" & cập nhật Rig`);
            return;
          } catch (pickerErr: any) {
            if (pickerErr?.name === 'AbortError') return;
          }
        }

        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = safeName;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(dlUrl), 2000);
        showToast(`Đã tải xuống "${safeName}" & cập nhật Rig`);
      } catch (err: any) {
        showToast(err?.message || 'Không thể ghi file PNG.');
      }
    },
    [handleApplyPaintedCanvas, liveLinkStatus?.kind, modelRef, showToast, t]
  );

  const handleExpandModelCanvas = useCallback(
    async (padPx = 128) => {
      const curr = modelRef.current;
      const oldW = Math.max(64, curr.width || 864);
      const oldH = Math.max(64, curr.height || 1152);
      const safePad = Math.max(32, Math.min(256, Math.round(padPx)));
      if (oldW + safePad * 2 > 2600 || oldH + safePad * 2 > 2600) {
        showToast('Khung ảnh đã đạt kích thước tối đa (2600px).');
        return;
      }
      const newW = oldW + safePad * 2;
      const newH = oldH + safePad * 2;
      const mapX = (nx: number) => (nx * oldW + safePad) / newW;
      const mapY = (ny: number) => (ny * oldH + safePad) / newH;
      const sx = oldW / newW;
      const sy = oldH / newH;

      try {
        const loadImg = (url: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Không thể nạp ảnh lớp.'));
            img.src = url;
          });

        const oldBlobUrls: string[] = [];
        const nextParts = await Promise.all(
          curr.parts.map(async (part) => {
            const img = await loadImg(part.imageUrl);
            const canvas = document.createElement('canvas');
            canvas.width = newW;
            canvas.height = newH;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas 2D không khả dụng.');
            ctx.drawImage(img, safePad, safePad, oldW, oldH);
            const { bounds } = measureCanvasAlphaBounds(canvas);
            const blob = await new Promise<Blob>((resolve, reject) => {
              canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
            });
            const nextUrl = URL.createObjectURL(blob);
            if (part.imageUrl.startsWith('blob:')) oldBlobUrls.push(part.imageUrl);
            return {
              ...part,
              imageUrl: nextUrl,
              bounds,
              pivot: { x: mapX(part.pivot.x), y: mapY(part.pivot.y) },
            };
          })
        );

        const lm = curr.landmarks;
        const nextLandmarks = {
          ...lm,
          headPivot: { x: mapX(lm.headPivot.x), y: mapY(lm.headPivot.y) },
          headCenter: { x: mapX(lm.headCenter.x), y: mapY(lm.headCenter.y) },
          faceRadius: { rx: lm.faceRadius.rx * sx, ry: lm.faceRadius.ry * sy },
          leftEye: {
            x: mapX(lm.leftEye.x),
            y: mapY(lm.leftEye.y),
            w: lm.leftEye.w * sx,
            h: lm.leftEye.h * sy,
          },
          rightEye: {
            x: mapX(lm.rightEye.x),
            y: mapY(lm.rightEye.y),
            w: lm.rightEye.w * sx,
            h: lm.rightEye.h * sy,
          },
          mouth: {
            x: mapX(lm.mouth.x),
            y: mapY(lm.mouth.y),
            w: lm.mouth.w * sx,
            h: lm.mouth.h * sy,
          },
          leftBrow: {
            x: mapX(lm.leftBrow.x),
            y: mapY(lm.leftBrow.y),
            w: lm.leftBrow.w * sx,
          },
          rightBrow: {
            x: mapX(lm.rightBrow.x),
            y: mapY(lm.rightBrow.y),
            w: lm.rightBrow.w * sx,
          },
          leftCheek: { x: mapX(lm.leftCheek.x), y: mapY(lm.leftCheek.y) },
          rightCheek: { x: mapX(lm.rightCheek.x), y: mapY(lm.rightCheek.y) },
          bustCenter: {
            x: mapX(lm.bustCenter.x),
            y: mapY(lm.bustCenter.y),
            w: lm.bustCenter.w * sx,
            h: lm.bustCenter.h * sy,
          },
        };

        const nextPins = curr.customPins?.map((pin) => ({
          ...pin,
          x: mapX(pin.x),
          y: mapY(pin.y),
          dx: pin.dx * sx,
          dy: pin.dy * sy,
          radius: pin.radius * Math.min(sx, sy),
        }));

        const nextModel: AvatarModel = {
          ...curr,
          width: newW,
          height: newH,
          parts: nextParts,
          landmarks: nextLandmarks,
          customPins: nextPins,
        };
        setModel(nextModel);
        schedulePersistModelEdit(nextModel);

        if (oldBlobUrls.length > 0) {
          window.setTimeout(() => {
            for (const u of oldBlobUrls) {
              try {
                URL.revokeObjectURL(u);
              } catch {
                // ignore
              }
            }
          }, 2500);
        }
        showToast(`Đã mở rộng biên +${safePad}px mỗi cạnh (${newW}×${newH}) — giữ nguyên toàn bộ khớp Rig!`);
      } catch (err: any) {
        showToast(err?.message || 'Không thể mở rộng biên ảnh.');
      }
    },
    [modelRef, schedulePersistModelEdit, setModel, showToast]
  );

  const handleAddNewPartImage = useCallback(
    async (file: File): Promise<string | null> => {
      const curr = modelRef.current;
      const targetW = Math.max(64, curr.width || 864);
      const targetH = Math.max(64, curr.height || 1152);
      try {
        const tempUrl = URL.createObjectURL(file);
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Không thể đọc file ảnh PNG.'));
          el.src = tempUrl;
        });
        URL.revokeObjectURL(tempUrl);

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D không khả dụng.');

        const scale = Math.min(
          1,
          (targetW * 0.85) / Math.max(1, img.naturalWidth),
          (targetH * 0.85) / Math.max(1, img.naturalHeight)
        );
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, (targetW - dw) * 0.5, (targetH - dh) * 0.5, dw, dh);

        const { bounds, hasPixels } = measureCanvasAlphaBounds(canvas);
        if (!hasPixels) {
          showToast('File ảnh hoàn toàn trong suốt.');
          return null;
        }
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
        });
        const nextUrl = URL.createObjectURL(blob);
        const maxZ = curr.parts.reduce((acc, p) => Math.max(acc, p.zIndex), 10);
        const cleanName = file.name.replace(/\.(png|webp|jpe?g)$/i, '').trim() || 'New Part';
        const newId = `part_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const newPart = {
          id: newId,
          name: cleanName,
          role: 'accessory' as const,
          imageUrl: nextUrl,
          zIndex: maxZ + 2,
          depth: 0.25,
          pivot: {
            x: bounds.x + bounds.w * 0.5,
            y: bounds.y + bounds.h * 0.5,
          },
          bounds,
          followHead: 0.75,
          physicsWeight: 0.25,
          meshCols: 18,
          meshRows: 22,
          visible: true,
          opacity: 1,
          source: 'png-folder' as const,
        };

        setModel((m) => {
          const next: AvatarModel = {
            ...m,
            parts: [...m.parts, newPart],
          };
          schedulePersistModelEdit(next);
          return next;
        });
        showToast(`Đã nhập lớp mới "${cleanName}" — dùng công cụ Di chuyển (V) để căn chỉnh vị trí!`);
        return newId;
      } catch (err: any) {
        showToast(err?.message || 'Không thể nhập lớp PNG mới.');
        return null;
      }
    },
    [modelRef, schedulePersistModelEdit, setModel, showToast]
  );

  return {
    liveLinkStatus,
    liveWatcherRef,
    disconnectLiveLink,
    disconnectIfModelChanged,
    attachLiveWatcher,
    handleLiveReloadNow,
    handleToggleLiveWatch,
    handleImportPsdLive,
    handleImportFolderLive,
    handleImportFolderFiles,
    handleReplacePartImage,
    handleApplyPaintedCanvas,
    handleSavePaintedPartToDisk,
    handleExpandModelCanvas,
    handleAddNewPartImage,
  };
}
