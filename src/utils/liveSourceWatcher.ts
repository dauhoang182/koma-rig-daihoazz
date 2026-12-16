import type { AvatarModel, RigPart } from '../types/rig';
import {
  importPngFolderHandle,
  importPsdFile,
  type FileSystemDirectoryHandleLike,
  type FileSystemFileHandleLike,
} from './psdImporter';
import { exportPsdFromModel } from './psdExporter';

export type LiveSourceTarget =
  | { kind: 'psd'; label: string; handle: FileSystemFileHandleLike }
  | { kind: 'png-folder'; label: string; handle: FileSystemDirectoryHandleLike };

export interface LiveLinkStatus {
  active: boolean;
  watching: boolean;
  kind: 'psd' | 'png-folder' | null;
  label: string;
  lastReloadAt: number | null;
  reloading: boolean;
  error: string | null;
}

export interface HotReloadMergeResult {
  model: AvatarModel;
  updatedCount: number;
  addedCount: number;
  removedCount: number;
  revokedUrls: string[];
}

export interface LiveSourceWatcherOptions {
  target: LiveSourceTarget;
  pollIntervalMs?: number;
  debounceMs?: number;
  onReload: (incomingModel: AvatarModel, changedKeys: Set<string> | null) => void;
  onStatusChange?: (patch: Partial<LiveLinkStatus>) => void;
  onError?: (err: Error) => void;
}

const IGNORED_NAMES = new Set(['__MACOSX', 'node_modules', 'Thumbs.db']);

function pushBlobUrlIfRevocable(url: string | undefined, list: string[], seen: Set<string>): void {
  if (url && url.startsWith('blob:') && !seen.has(url)) {
    seen.add(url);
    list.push(url);
  }
}

export function mergeHotReloadModel(
  currentModel: AvatarModel,
  incomingModel: AvatarModel,
  changedKeys?: Set<string> | null
): HotReloadMergeResult {
  const currentParts = currentModel.parts;
  const incomingParts = incomingModel.parts;

  const matchedCurrentIdxByIncomingIdx = new Map<number, number>();
  const usedCurrentIndices = new Set<number>();

  // Pass 1: exact sourceLayerKey match
  for (let i = 0; i < incomingParts.length; i++) {
    const incKey = incomingParts[i].sourceLayerKey;
    if (!incKey) continue;
    const curIdx = currentParts.findIndex(
      (cur, idx) => !usedCurrentIndices.has(idx) && cur.sourceLayerKey === incKey
    );
    if (curIdx !== -1) {
      matchedCurrentIdxByIncomingIdx.set(i, curIdx);
      usedCurrentIndices.add(curIdx);
    }
  }

  // Pass 2: fallback by name + role
  for (let i = 0; i < incomingParts.length; i++) {
    if (matchedCurrentIdxByIncomingIdx.has(i)) continue;
    const inc = incomingParts[i];
    const curIdx = currentParts.findIndex(
      (cur, idx) => !usedCurrentIndices.has(idx) && cur.name === inc.name && cur.role === inc.role
    );
    if (curIdx !== -1) {
      matchedCurrentIdxByIncomingIdx.set(i, curIdx);
      usedCurrentIndices.add(curIdx);
    }
  }

  // Pass 3: fallback by name
  for (let i = 0; i < incomingParts.length; i++) {
    if (matchedCurrentIdxByIncomingIdx.has(i)) continue;
    const inc = incomingParts[i];
    const curIdx = currentParts.findIndex(
      (cur, idx) => !usedCurrentIndices.has(idx) && cur.name === inc.name
    );
    if (curIdx !== -1) {
      matchedCurrentIdxByIncomingIdx.set(i, curIdx);
      usedCurrentIndices.add(curIdx);
    }
  }

  const revokedUrls: string[] = [];
  const revokedSeen = new Set<string>();
  const mergedParts: RigPart[] = [];

  let updatedCount = 0;
  let addedCount = 0;
  let removedCount = 0;

  for (let i = 0; i < incomingParts.length; i++) {
    const incomingPart = incomingParts[i];
    const matchedCurIdx = matchedCurrentIdxByIncomingIdx.get(i);

    if (matchedCurIdx === undefined) {
      mergedParts.push(incomingPart);
      addedCount++;
      continue;
    }

    const currentPart = currentParts[matchedCurIdx];
    const lookupKey =
      incomingPart.sourceLayerKey || currentPart.sourceLayerKey || incomingPart.name;
    const shouldSkipIncrementalSwap =
      changedKeys !== undefined && changedKeys !== null && !changedKeys.has(lookupKey);

    let nextImageUrl: string;
    let nextBounds = incomingPart.bounds;
    let nextAlignmentWarning = incomingPart.alignmentWarning;

    if (shouldSkipIncrementalSwap) {
      nextImageUrl = currentPart.imageUrl;
      nextBounds = currentPart.bounds;
      nextAlignmentWarning = currentPart.alignmentWarning;
      if (incomingPart.imageUrl !== currentPart.imageUrl) {
        pushBlobUrlIfRevocable(incomingPart.imageUrl, revokedUrls, revokedSeen);
      }
    } else {
      nextImageUrl = incomingPart.imageUrl;
      if (currentPart.imageUrl !== incomingPart.imageUrl) {
        pushBlobUrlIfRevocable(currentPart.imageUrl, revokedUrls, revokedSeen);
      }
      updatedCount++;
    }

    mergedParts.push({
      id: currentPart.id,
      name: currentPart.name,
      role: currentPart.role,
      imageUrl: nextImageUrl,
      zIndex: currentPart.zIndex,
      visible: currentPart.visible,
      opacity: currentPart.opacity,
      tint: currentPart.tint,
      depth: currentPart.depth,
      pivot: currentPart.pivot,
      bounds: nextBounds,
      meshCols: currentPart.meshCols,
      meshRows: currentPart.meshRows,
      physicsWeight: currentPart.physicsWeight,
      followHead: currentPart.followHead,
      physicsGroup: currentPart.physicsGroup,
      anchorSide: currentPart.anchorSide,
      source: incomingPart.source ?? currentPart.source,
      promptHint: currentPart.promptHint,
      alignmentWarning: nextAlignmentWarning,
      variantGroup: currentPart.variantGroup,
      sourceLayerKey: incomingPart.sourceLayerKey ?? currentPart.sourceLayerKey,
    });
  }

  for (let i = 0; i < currentParts.length; i++) {
    if (!usedCurrentIndices.has(i)) {
      pushBlobUrlIfRevocable(currentParts[i].imageUrl, revokedUrls, revokedSeen);
      removedCount++;
    }
  }

  if (currentModel.sourceImageUrl !== incomingModel.sourceImageUrl) {
    pushBlobUrlIfRevocable(currentModel.sourceImageUrl, revokedUrls, revokedSeen);
  }

  const mergedModel: AvatarModel = {
    id: currentModel.id,
    name: currentModel.name,
    sourceImageUrl: incomingModel.sourceImageUrl,
    width: incomingModel.width,
    height: incomingModel.height,
    parts: mergedParts,
    landmarks: currentModel.landmarks,
    customPins: currentModel.customPins,
    createdWith: currentModel.createdWith,
    createdAt: currentModel.createdAt,
    modelNote: currentModel.modelNote,
  };

  return {
    model: mergedModel,
    updatedCount,
    addedCount,
    removedCount,
    revokedUrls,
  };
}

function isSupportedImageFileName(name: string): boolean {
  return /\.(png|webp)$/i.test(name);
}

function shouldIgnoreEntryName(name: string): boolean {
  return !name || name.startsWith('.') || IGNORED_NAMES.has(name);
}

async function collectFolderSignatures(
  dirHandle: FileSystemDirectoryHandleLike,
  folderPath: string[] = [],
  out: Map<string, string> = new Map()
): Promise<Map<string, string>> {
  for await (const entry of dirHandle.values()) {
    if (shouldIgnoreEntryName(entry.name)) continue;
    if (entry.kind === 'directory') {
      await collectFolderSignatures(entry, [...folderPath, entry.name], out);
    } else if (entry.kind === 'file' && isSupportedImageFileName(entry.name)) {
      const file = await entry.getFile();
      const key = [...folderPath, entry.name].join('/');
      out.set(key, `${file.lastModified}:${file.size}`);
    }
  }
  return out;
}

function diffFolderSignatures(
  prev: Map<string, string> | null,
  next: Map<string, string>
): { changed: boolean; changedKeys: Set<string> } {
  if (!prev) {
    return { changed: true, changedKeys: new Set(next.keys()) };
  }
  const changedKeys = new Set<string>();
  let changed = false;

  for (const [key, sig] of next.entries()) {
    if (prev.get(key) !== sig) {
      changedKeys.add(key);
      changed = true;
    }
  }

  for (const key of prev.keys()) {
    if (!next.has(key)) {
      changed = true;
    }
  }

  return { changed, changedKeys };
}

export class LiveSourceWatcher {
  private readonly options: LiveSourceWatcherOptions;
  private readonly pollIntervalMs: number;
  private readonly debounceMs: number;

  private watching = false;
  private disposed = false;
  private inFlight = false;
  private pendingRecheck = false;

  private lastPsdSig: string | null = null;
  private lastFolderSigs: Map<string, string> | null = null;
  private pendingChangedKeys: Set<string> | null = null;

  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly handleWindowWake = (): void => {
    void this.checkForChanges();
  };

  private readonly handleVisibilityWake = (): void => {
    if (typeof document !== 'undefined' && !document.hidden) {
      void this.checkForChanges();
    }
  };

  constructor(options: LiveSourceWatcherOptions) {
    this.options = options;
    this.pollIntervalMs = Math.max(300, options.pollIntervalMs ?? 1200);
    this.debounceMs = Math.max(50, options.debounceMs ?? 350);
  }

  async start(): Promise<void> {
    if (this.disposed) return;

    await this.captureBaselineSignature();
    if (this.disposed) return;

    this.watching = true;
    this.attachListeners();
    this.startPollTimer();

    this.options.onStatusChange?.({
      active: true,
      watching: true,
      kind: this.options.target.kind,
      label: this.options.target.label,
      error: null,
    });
  }

  pause(): void {
    if (this.disposed) return;
    this.watching = false;
    this.clearTimers();
    this.options.onStatusChange?.({ watching: false });
  }

  resume(): void {
    if (this.disposed || this.watching) return;
    this.watching = true;
    this.startPollTimer();
    this.options.onStatusChange?.({ watching: true });
    void this.checkForChanges();
  }

  isWatching(): boolean {
    return this.watching && !this.disposed;
  }

  getTarget(): LiveSourceTarget {
    return this.options.target;
  }

  async reloadNow(): Promise<void> {
    if (this.disposed) return;
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    let keys: Set<string> | null = null;
    if (this.options.target.kind === 'png-folder') {
      const nextSigs = await collectFolderSignatures(this.options.target.handle);
      const diff = diffFolderSignatures(this.lastFolderSigs, nextSigs);
      keys = diff.changed ? diff.changedKeys : null;
    }

    await this.executeReload(keys);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.watching = false;
    this.pendingRecheck = false;
    this.clearTimers();
    this.detachListeners();
    this.options.onStatusChange?.({
      active: false,
      watching: false,
      reloading: false,
    });
  }

  private async captureBaselineSignature(): Promise<void> {
    const { target } = this.options;
    if (target.kind === 'psd') {
      const file = await target.handle.getFile();
      this.lastPsdSig = `${file.lastModified}:${file.size}`;
    } else {
      this.lastFolderSigs = await collectFolderSignatures(target.handle);
    }
  }

  private startPollTimer(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
    }
    this.pollTimer = setInterval(() => {
      void this.checkForChanges();
    }, this.pollIntervalMs);
  }

  private clearTimers(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  private attachListeners(): void {
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.handleWindowWake);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityWake);
    }
  }

  private detachListeners(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.handleWindowWake);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityWake);
    }
  }

  private async checkForChanges(): Promise<void> {
    if (this.disposed || !this.watching) return;
    if (this.inFlight) {
      this.pendingRecheck = true;
      return;
    }

    try {
      const { target } = this.options;
      if (target.kind === 'psd') {
        const file = await target.handle.getFile();
        const sig = `${file.lastModified}:${file.size}`;
        if (sig !== this.lastPsdSig) {
          this.scheduleReload(null);
        }
      } else {
        const nextSigs = await collectFolderSignatures(target.handle);
        const diff = diffFolderSignatures(this.lastFolderSigs, nextSigs);
        if (diff.changed) {
          this.scheduleReload(diff.changedKeys);
        }
      }
    } catch (err: unknown) {
      if (this.disposed) return;
      const error = err instanceof Error ? err : new Error(String(err));
      this.options.onStatusChange?.({ error: error.message });
      this.options.onError?.(error);
    }
  }

  private scheduleReload(changedKeys: Set<string> | null): void {
    if (this.disposed) return;

    if (changedKeys !== null) {
      if (!this.pendingChangedKeys) {
        this.pendingChangedKeys = new Set(changedKeys);
      } else {
        for (const k of changedKeys) {
          this.pendingChangedKeys.add(k);
        }
      }
    }

    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
    }

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      const keys = this.pendingChangedKeys;
      this.pendingChangedKeys = null;
      void this.executeReload(keys);
    }, this.debounceMs);
  }

  private async executeReload(changedKeys: Set<string> | null): Promise<void> {
    if (this.disposed) return;
    if (this.inFlight) {
      this.pendingRecheck = true;
      if (changedKeys) {
        if (!this.pendingChangedKeys) {
          this.pendingChangedKeys = new Set(changedKeys);
        } else {
          for (const k of changedKeys) {
            this.pendingChangedKeys.add(k);
          }
        }
      }
      return;
    }

    this.inFlight = true;
    this.options.onStatusChange?.({ reloading: true, error: null });

    try {
      const { target } = this.options;
      if (target.kind === 'psd') {
        const file = await target.handle.getFile();
        const sig = `${file.lastModified}:${file.size}`;
        const result = await importPsdFile(file);
        if (this.disposed) {
          this.revokeModelBlobs(result.model);
          return;
        }
        this.lastPsdSig = sig;
        this.options.onReload(result.model, null);
      } else {
        const nextSigs = await collectFolderSignatures(target.handle);
        const diff = diffFolderSignatures(this.lastFolderSigs, nextSigs);
        let effectiveChangedKeys: Set<string> | null = changedKeys;
        if (effectiveChangedKeys !== null || diff.changed) {
          effectiveChangedKeys = new Set(effectiveChangedKeys ?? []);
          for (const k of diff.changedKeys) {
            effectiveChangedKeys.add(k);
          }
        }
        const result = await importPngFolderHandle(target.handle);
        if (this.disposed) {
          this.revokeModelBlobs(result.model);
          return;
        }
        this.lastFolderSigs = nextSigs;
        this.options.onReload(result.model, effectiveChangedKeys);
      }

      this.options.onStatusChange?.({
        reloading: false,
        lastReloadAt: Date.now(),
        error: null,
      });
    } catch (err: unknown) {
      if (this.disposed) return;
      const error = err instanceof Error ? err : new Error(String(err));
      this.options.onStatusChange?.({
        reloading: false,
        error: error.message,
      });
      this.options.onError?.(error);
    } finally {
      this.inFlight = false;
      if (this.pendingRecheck && !this.disposed && this.watching) {
        this.pendingRecheck = false;
        void this.checkForChanges();
      }
    }
  }

  public async writePartPngToDisk(part: RigPart, blob: Blob): Promise<string | null> {
    const target = this.options.target;
    if (target.kind !== 'png-folder') return null;
    const rawRel = (part.sourceLayerKey || `${part.name}.png`).replace(/\\/g, '/').replace(/^\/+/, '');
    const segments = rawRel.split('/').filter(Boolean);
    if (segments.length === 0) return null;

    const dirAny = target.handle as unknown as {
      requestPermission?: (opts: { mode: 'readwrite' }) => Promise<string>;
      getDirectoryHandle?: (name: string, opts?: { create?: boolean }) => Promise<any>;
      getFileHandle?: (name: string, opts?: { create?: boolean }) => Promise<any>;
    };
    if (typeof dirAny.requestPermission === 'function') {
      const perm = await dirAny.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        throw new Error('Trình duyệt từ chối quyền ghi vào thư mục PNG.');
      }
    }

    const wasWatching = this.watching;
    if (wasWatching) this.pause();
    try {
      let curDir: any = dirAny;
      for (let i = 0; i < segments.length - 1; i++) {
        if (typeof curDir.getDirectoryHandle !== 'function') return null;
        curDir = await curDir.getDirectoryHandle(segments[i], { create: true });
      }
      const fileName = segments[segments.length - 1].endsWith('.png')
        ? segments[segments.length - 1]
        : `${segments[segments.length - 1]}.png`;
      if (typeof curDir.getFileHandle !== 'function') return null;
      const fh = await curDir.getFileHandle(fileName, { create: true });
      const writable = await fh.createWritable();
      await writable.write(blob);
      await writable.close();
      // Refresh cached folder signatures so Live Watcher does not trigger a redundant self-reload
      this.lastFolderSigs = await collectFolderSignatures(target.handle);
      return fileName;
    } finally {
      if (wasWatching && !this.disposed) this.resume();
    }
  }

  /**
   * Write the current model back to the original PSD file handle.
   * Only works when the watcher target is a PSD file and the handle supports createWritable.
   * Returns { written: true } on success, or { written: false, reason } on failure (never throws).
   * After a successful write, the watcher's baseline signature is updated so the poll loop
   * does not trigger a redundant self-reload.
   */
  public async writePsdFromModel(
    model: AvatarModel
  ): Promise<{ written: boolean; reason?: string }> {
    const target = this.options.target;
    if (target.kind !== 'psd') {
      return { written: false, reason: 'unsupported' };
    }

    const handle = target.handle as FileSystemFileHandleLike & {
      createWritable?: () => Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
      queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
      requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
    };

    if (typeof handle.createWritable !== 'function') {
      return { written: false, reason: 'unsupported' };
    }

    // Permission check
    try {
      if (typeof handle.queryPermission === 'function') {
        const perm = await handle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          if (typeof handle.requestPermission === 'function') {
            const newPerm = await handle.requestPermission({ mode: 'readwrite' });
            if (newPerm !== 'granted') {
              return { written: false, reason: 'permission-denied' };
            }
          } else {
            return { written: false, reason: 'permission-denied' };
          }
        }
      }
    } catch {
      return { written: false, reason: 'permission-denied' };
    }

    // Pause polling while writing to avoid racing with checkForChanges
    const wasWatching = this.watching;
    if (wasWatching) this.pause();

    try {
      const blob = await exportPsdFromModel(model);
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();

      // Update baseline signature so the watcher does not self-reload after our own write
      const file = await handle.getFile();
      this.lastPsdSig = `${file.lastModified}:${file.size}`;

      return { written: true };
    } catch (err: unknown) {
      const error = err instanceof Error ? err : new Error(String(err));
      // Map common DOMException names to stable reason codes
      if (error.name === 'NotAllowedError') {
        return { written: false, reason: 'permission-denied' };
      }
      if (error.name === 'AbortError') {
        return { written: false, reason: 'aborted' };
      }
      return { written: false, reason: error.message };
    } finally {
      if (wasWatching && !this.disposed) this.resume();
    }
  }

  private revokeModelBlobs(model: AvatarModel): void {
    if (model.sourceImageUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(model.sourceImageUrl);
      } catch {
        // ignore
      }
    }
    for (const part of model.parts) {
      if (part.imageUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(part.imageUrl);
        } catch {
          // ignore
        }
      }
    }
  }
}
