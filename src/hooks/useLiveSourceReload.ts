import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarModel, HistoryRecordMeta } from '../types/rig';
import { saveHistoryModel } from '../services/historyStorage';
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

export interface UseLiveSourceReloadOptions {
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

  const [liveLinkStatus, setLiveLinkStatus] = useState<LiveLinkStatus | null>(null);
  const liveWatcherRef = useRef<LiveSourceWatcher | null>(null);
  const liveLinkedModelIdRef = useRef<string | null>(null);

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
  };
}
