import type {
  AvatarLandmarks,
  AvatarModel,
  CustomRigPin,
  HistoryRecordMeta,
  HistorySourceType,
  PartBlendMode,
  RigPart,
  UploadDraftRecord,
} from '../types/rig';

const DB_NAME = 'komarig_atelier_history_v1';
const DB_VERSION = 2;
const STORE_META = 'models_meta';
const STORE_PAYLOAD = 'models_payload';
const STORE_DRAFTS = 'upload_drafts';
const STORE_PSD_HANDLES = 'psd_handles';
const ACTIVE_MODEL_STORAGE_KEY = 'komarig_active_model_id_v1';
const MAX_UPLOAD_DRAFTS = 12;

interface StoredRigPartPayload extends Omit<RigPart, 'imageUrl'> {
  imageUrl?: string;
  blob?: Blob;
}

interface StoredModelPayload {
  id: string;
  model: Omit<AvatarModel, 'sourceImageUrl' | 'parts'> & {
    sourceImageUrl?: string;
    sourceBlob?: Blob;
    parts: StoredRigPartPayload[];
  };
}

interface StoredUploadDraft {
  id: string;
  name: string;
  blob?: Blob;
  imageUrl?: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  createdAt: number;
  sizeBytes: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

// Cache object URLs for drafts so repeated list calls stay stable and leak-free
const draftObjectUrlMap = new Map<string, string>();

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error('当前浏览器环境不支持 IndexedDB 本地存储'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        const metaStore = db.createObjectStore(STORE_META, { keyPath: 'id' });
        metaStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PAYLOAD)) {
        db.createObjectStore(STORE_PAYLOAD, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        const draftStore = db.createObjectStore(STORE_DRAFTS, { keyPath: 'id' });
        draftStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      // v2: persist FileSystemFileHandle of the original PSD per model id.
      // Only created when missing so existing stores/data are untouched.
      if (!db.objectStoreNames.contains(STORE_PSD_HANDLES)) {
        db.createObjectStore(STORE_PSD_HANDLES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('打开本地历史数据库失败'));
    };
  });

  return dbPromise;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB 请求失败'));
  });
}

function txComplete(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 事务已中止'));
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) {
    return new Blob([], { type: 'image/png' });
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const isBase64 = header.includes(';base64');

  if (!isBase64) {
    return new Blob([decodeURIComponent(body)], { type: mime });
  }

  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

async function urlToBlob(url: string): Promise<Blob | null> {
  if (!url) return null;
  if (url.startsWith('data:')) {
    return dataUrlToBlob(url);
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

async function createThumbnailDataUrl(
  source: Blob | string,
  maxW = 192,
  maxH = 240
): Promise<string> {
  let tempUrl: string | null = null;
  try {
    const imgSrc =
      typeof source === 'string'
        ? source
        : (tempUrl = URL.createObjectURL(source));

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('thumbnail load failed'));
      el.src = imgSrc;
    });

    const natW = img.naturalWidth || 1;
    const natH = img.naturalHeight || 1;
    const scale = Math.min(1, maxW / natW, maxH / natH);
    const w = Math.max(24, Math.round(natW * scale));
    const h = Math.max(24, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const webp = canvas.toDataURL('image/webp', 0.82);
    if (webp.startsWith('data:image/webp')) return webp;
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  } finally {
    if (tempUrl) URL.revokeObjectURL(tempUrl);
  }
}

function hydratePayload(record: StoredModelPayload): AvatarModel {
  const { sourceBlob, sourceImageUrl, parts, ...rest } = record.model;
  const resolvedSourceUrl = sourceBlob
    ? URL.createObjectURL(sourceBlob)
    : sourceImageUrl || '';

  const resolvedParts: RigPart[] = parts.map((p) => {
    const { blob, imageUrl, ...partRest } = p;
    return {
      ...partRest,
      imageUrl: blob ? URL.createObjectURL(blob) : imageUrl || '',
    };
  });

  return {
    ...rest,
    sourceImageUrl: resolvedSourceUrl,
    parts: resolvedParts,
  };
}

export function getActiveModelId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_MODEL_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setActiveModelId(id: string | null): void {
  try {
    if (!id) {
      localStorage.removeItem(ACTIVE_MODEL_STORAGE_KEY);
    } else {
      localStorage.setItem(ACTIVE_MODEL_STORAGE_KEY, id);
    }
  } catch {
    // ignore storage errors
  }
}

export async function listHistoryMeta(): Promise<HistoryRecordMeta[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_META, 'readonly');
    const all = await requestToPromise<HistoryRecordMeta[]>(
      tx.objectStore(STORE_META).getAll()
    );
    return all.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
  } catch {
    return [];
  }
}

export async function saveHistoryModel(
  model: AvatarModel,
  sourceType?: HistorySourceType
): Promise<HistoryRecordMeta> {
  const db = await openDb();

  // Check if metadata already exists to preserve sourceType & createdAt
  let existingMeta: HistoryRecordMeta | undefined;
  try {
    const readTx = db.transaction(STORE_META, 'readonly');
    existingMeta = await requestToPromise<HistoryRecordMeta | undefined>(
      readTx.objectStore(STORE_META).get(model.id)
    );
  } catch {
    // ignore
  }

  let totalBytes = 0;

  // Convert source image
  const isStaticPresetSource = model.sourceImageUrl.startsWith('/presets/');
  let sourceBlob: Blob | undefined;
  if (!isStaticPresetSource && model.sourceImageUrl) {
    const fetched = await urlToBlob(model.sourceImageUrl);
    if (fetched) {
      sourceBlob = fetched;
      totalBytes += fetched.size;
    }
  }

  // Convert parts
  const storedParts: StoredRigPartPayload[] = [];
  for (const part of model.parts) {
    const { imageUrl, ...partRest } = part;
    if (imageUrl.startsWith('/presets/')) {
      storedParts.push({ ...partRest, imageUrl });
    } else {
      const blob = await urlToBlob(imageUrl);
      if (blob) {
        totalBytes += blob.size;
        storedParts.push({ ...partRest, blob });
      } else {
        storedParts.push({ ...partRest, imageUrl });
      }
    }
  }

  // Generate thumbnail from source image or first visible part
  const thumbSource: Blob | string =
    sourceBlob ||
    (model.sourceImageUrl ? model.sourceImageUrl : '') ||
    storedParts.find((p) => p.blob)?.blob ||
    storedParts[0]?.imageUrl ||
    '';
  const thumbnailUrl =
    (thumbSource ? await createThumbnailDataUrl(thumbSource) : '') ||
    existingMeta?.thumbnailUrl ||
    '';

  const now = Date.now();
  const meta: HistoryRecordMeta = {
    id: model.id,
    name: model.name,
    thumbnailUrl,
    width: model.width,
    height: model.height,
    partCount: model.parts.length,
    createdWith: model.createdWith,
    createdAt: existingMeta?.createdAt || model.createdAt || now,
    updatedAt: now,
    modelNote: model.modelNote,
    sizeBytes: totalBytes,
    sourceType: sourceType || existingMeta?.sourceType || 'created',
  };

  const payload: StoredModelPayload = {
    id: model.id,
    model: {
      id: model.id,
      name: model.name,
      width: model.width,
      height: model.height,
      landmarks: model.landmarks,
      createdWith: model.createdWith,
      createdAt: meta.createdAt,
      modelNote: model.modelNote,
      sourceBlob,
      sourceImageUrl: isStaticPresetSource ? model.sourceImageUrl : undefined,
      parts: storedParts,
    },
  };

  const writeTx = db.transaction([STORE_META, STORE_PAYLOAD], 'readwrite');
  writeTx.objectStore(STORE_META).put(meta);
  writeTx.objectStore(STORE_PAYLOAD).put(payload);
  await txComplete(writeTx);

  return meta;
}

export async function loadHistoryModel(id: string): Promise<AvatarModel | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_PAYLOAD, 'readonly');
    const record = await requestToPromise<StoredModelPayload | undefined>(
      tx.objectStore(STORE_PAYLOAD).get(id)
    );
    if (!record) return null;
    return hydratePayload(record);
  } catch {
    return null;
  }
}

export async function loadAllHistoryModels(): Promise<AvatarModel[]> {
  if (!isIndexedDbAvailable()) return [];
  const metas = await listHistoryMeta();
  const models: AvatarModel[] = [];
  for (const meta of metas) {
    const loaded = await loadHistoryModel(meta.id);
    if (loaded) models.push(loaded);
  }
  return models;
}

export async function renameHistoryModel(id: string, nextName: string): Promise<void> {
  const trimmed = nextName.trim();
  if (!trimmed) return;
  const db = await openDb();
  const tx = db.transaction([STORE_META, STORE_PAYLOAD], 'readwrite');
  const metaStore = tx.objectStore(STORE_META);
  const payloadStore = tx.objectStore(STORE_PAYLOAD);

  const [meta, payload] = await Promise.all([
    requestToPromise<HistoryRecordMeta | undefined>(metaStore.get(id)),
    requestToPromise<StoredModelPayload | undefined>(payloadStore.get(id)),
  ]);

  if (meta) {
    metaStore.put({ ...meta, name: trimmed, updatedAt: Date.now() });
  }
  if (payload) {
    payloadStore.put({
      ...payload,
      model: { ...payload.model, name: trimmed },
    });
  }
  await txComplete(tx);
}

export async function deleteHistoryModel(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_META, STORE_PAYLOAD], 'readwrite');
  tx.objectStore(STORE_META).delete(id);
  tx.objectStore(STORE_PAYLOAD).delete(id);
  await txComplete(tx);
}

export async function clearAllHistory(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_META, STORE_PAYLOAD], 'readwrite');
  tx.objectStore(STORE_META).clear();
  tx.objectStore(STORE_PAYLOAD).clear();
  await txComplete(tx);
}

// ---------------------------------------------------------------------------
// PSD file handle persistence (Phase 2.1)
// Stores the FileSystemFileHandle of the original PSD per model id so the
// handle survives a page reload and the PSD can later be overwritten in place.
// All functions fail silently (never throw) so they cannot break the import
// flow on browsers where structured clone of handles is unsupported
// (e.g. Firefox / Safari).
// ---------------------------------------------------------------------------

export async function savePsdHandle(
  modelId: string,
  handle: FileSystemFileHandle
): Promise<void> {
  if (!isIndexedDbAvailable() || !modelId || !handle) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_PSD_HANDLES, 'readwrite');
    tx.objectStore(STORE_PSD_HANDLES).put(handle, modelId);
    await txComplete(tx);
  } catch (err) {
    // Structured clone may fail for FileSystemFileHandle on some browsers.
    console.warn('[historyStorage] Failed to persist PSD file handle:', err);
  }
}

export async function loadPsdHandle(
  modelId: string
): Promise<FileSystemFileHandle | null> {
  if (!isIndexedDbAvailable() || !modelId) return null;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_PSD_HANDLES, 'readonly');
    const handle = await requestToPromise<FileSystemFileHandle | undefined>(
      tx.objectStore(STORE_PSD_HANDLES).get(modelId)
    );
    return handle ?? null;
  } catch (err) {
    console.warn('[historyStorage] Failed to load PSD file handle:', err);
    return null;
  }
}

export async function deletePsdHandle(modelId: string): Promise<void> {
  if (!isIndexedDbAvailable() || !modelId) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_PSD_HANDLES, 'readwrite');
    tx.objectStore(STORE_PSD_HANDLES).delete(modelId);
    await txComplete(tx);
  } catch (err) {
    console.warn('[historyStorage] Failed to delete PSD file handle:', err);
  }
}

export async function saveUploadDraft(input: {
  imageUrl: string;
  name: string;
  width: number;
  height: number;
}): Promise<UploadDraftRecord | null> {
  if (!isIndexedDbAvailable() || !input.imageUrl) return null;
  try {
    const db = await openDb();
    const isPresetPath = input.imageUrl.startsWith('/presets/');
    const blob = isPresetPath ? undefined : (await urlToBlob(input.imageUrl)) || undefined;
    const sizeBytes = blob?.size || 0;
    const safeName = input.name.trim() || '未命名立绘';

    // Avoid storing duplicate consecutive draft with identical name, dims, and byte size
    const existing = await listRawUploadDrafts(db);
    const duplicate = existing.find(
      (d) =>
        d.name === safeName &&
        d.width === input.width &&
        d.height === input.height &&
        d.sizeBytes === sizeBytes &&
        (isPresetPath ? d.imageUrl === input.imageUrl : true)
    );
    if (duplicate) {
      const updated: StoredUploadDraft = { ...duplicate, createdAt: Date.now() };
      const tx = db.transaction(STORE_DRAFTS, 'readwrite');
      tx.objectStore(STORE_DRAFTS).put(updated);
      await txComplete(tx);
      return hydrateDraft(updated);
    }

    const thumbnailUrl = await createThumbnailDataUrl(blob || input.imageUrl, 160, 200);
    const record: StoredUploadDraft = {
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: safeName,
      blob,
      imageUrl: isPresetPath ? input.imageUrl : undefined,
      thumbnailUrl,
      width: input.width,
      height: input.height,
      createdAt: Date.now(),
      sizeBytes,
    };

    const tx = db.transaction(STORE_DRAFTS, 'readwrite');
    const store = tx.objectStore(STORE_DRAFTS);
    store.put(record);

    // Prune older drafts beyond MAX_UPLOAD_DRAFTS
    const sorted = [...existing, record].sort((a, b) => b.createdAt - a.createdAt);
    for (const stale of sorted.slice(MAX_UPLOAD_DRAFTS)) {
      store.delete(stale.id);
      const oldUrl = draftObjectUrlMap.get(stale.id);
      if (oldUrl) {
        URL.revokeObjectURL(oldUrl);
        draftObjectUrlMap.delete(stale.id);
      }
    }

    await txComplete(tx);
    return hydrateDraft(record);
  } catch {
    return null;
  }
}

async function listRawUploadDrafts(db: IDBDatabase): Promise<StoredUploadDraft[]> {
  const tx = db.transaction(STORE_DRAFTS, 'readonly');
  const all = await requestToPromise<StoredUploadDraft[]>(
    tx.objectStore(STORE_DRAFTS).getAll()
  );
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

function hydrateDraft(record: StoredUploadDraft): UploadDraftRecord {
  let resolvedUrl = record.imageUrl || '';
  if (record.blob) {
    const cached = draftObjectUrlMap.get(record.id);
    if (cached) {
      resolvedUrl = cached;
    } else {
      resolvedUrl = URL.createObjectURL(record.blob);
      draftObjectUrlMap.set(record.id, resolvedUrl);
    }
  }
  return {
    id: record.id,
    name: record.name,
    imageUrl: resolvedUrl,
    thumbnailUrl: record.thumbnailUrl || resolvedUrl,
    width: record.width,
    height: record.height,
    createdAt: record.createdAt,
    sizeBytes: record.sizeBytes,
  };
}

export async function listUploadDrafts(): Promise<UploadDraftRecord[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openDb();
    const raw = await listRawUploadDrafts(db);
    return raw.map(hydrateDraft);
  } catch {
    return [];
  }
}

export async function deleteUploadDraft(id: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, 'readwrite');
  tx.objectStore(STORE_DRAFTS).delete(id);
  await txComplete(tx);
  const oldUrl = draftObjectUrlMap.get(id);
  if (oldUrl) {
    URL.revokeObjectURL(oldUrl);
    draftObjectUrlMap.delete(id);
  }
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ============================================================================
// Instant Synchronous Rig Overrides Backup (localStorage)
// Preserves customPins (bones), landmarks & part meta across HMR / F5 / Builtin presets
// ============================================================================

const RIG_OVERRIDE_PREFIX = 'komarig_rig_overrides_v1:';

interface SavedPartOverride {
  id: string;
  visible?: boolean;
  zIndex?: number;
  depth?: number;
  opacity?: number;
  blendMode?: PartBlendMode;
  tint?: string;
  physicsWeight?: number;
  physicsScale?: RigPart['physicsScale'];
  meshCols?: number;
  meshRows?: number;
}

interface SavedRigOverridePayload {
  updatedAt: number;
  customPins?: CustomRigPin[];
  landmarks?: AvatarLandmarks;
  parts?: SavedPartOverride[];
}

export function saveRigOverridesSync(model: AvatarModel): number {
  const now = Date.now();
  if (typeof window === 'undefined' || !model?.id) return now;
  try {
    const payload: SavedRigOverridePayload = {
      updatedAt: now,
      customPins: (model.customPins || []).map((p) => ({
        ...p,
        partIds: [...p.partIds],
      })),
      landmarks: model.landmarks,
      parts: model.parts.map((p) => ({
        id: p.id,
        visible: p.visible,
        zIndex: p.zIndex,
        depth: p.depth,
        opacity: p.opacity,
        blendMode: p.blendMode,
        tint: p.tint,
        physicsWeight: p.physicsWeight,
        physicsScale: p.physicsScale,
        meshCols: p.meshCols,
        meshRows: p.meshRows,
      })),
    };
    window.localStorage.setItem(`${RIG_OVERRIDE_PREFIX}${model.id}`, JSON.stringify(payload));
  } catch {
    // ignore storage quota/private mode errors
  }
  return now;
}

export function applySavedRigOverrides(model: AvatarModel): AvatarModel {
  if (typeof window === 'undefined' || !model?.id) return model;
  try {
    const raw = window.localStorage.getItem(`${RIG_OVERRIDE_PREFIX}${model.id}`);
    if (!raw) return model;
    const parsed = JSON.parse(raw) as SavedRigOverridePayload | null;
    if (!parsed || typeof parsed !== 'object') return model;

    const partMap = new Map<string, SavedPartOverride>();
    if (Array.isArray(parsed.parts)) {
      for (const p of parsed.parts) {
        if (p && typeof p.id === 'string') partMap.set(p.id, p);
      }
    }

    const nextParts =
      partMap.size > 0
        ? model.parts.map((p) => {
            const ov = partMap.get(p.id);
            if (!ov) return p;
            return {
              ...p,
              ...(typeof ov.visible === 'boolean' ? { visible: ov.visible } : {}),
              ...(typeof ov.zIndex === 'number' ? { zIndex: ov.zIndex } : {}),
              ...(typeof ov.depth === 'number' ? { depth: ov.depth } : {}),
              ...(typeof ov.opacity === 'number' ? { opacity: ov.opacity } : {}),
              ...(ov.blendMode ? { blendMode: ov.blendMode } : {}),
              ...(ov.tint !== undefined ? { tint: ov.tint } : {}),
              ...(typeof ov.physicsWeight === 'number' ? { physicsWeight: ov.physicsWeight } : {}),
              ...(ov.physicsScale !== undefined ? { physicsScale: ov.physicsScale } : {}),
              ...(typeof ov.meshCols === 'number' ? { meshCols: ov.meshCols } : {}),
              ...(typeof ov.meshRows === 'number' ? { meshRows: ov.meshRows } : {}),
            };
          })
        : model.parts;

    return {
      ...model,
      ...(Array.isArray(parsed.customPins) ? { customPins: parsed.customPins } : {}),
      ...(parsed.landmarks ? { landmarks: parsed.landmarks } : {}),
      parts: nextParts,
    };
  } catch {
    return model;
  }
}
