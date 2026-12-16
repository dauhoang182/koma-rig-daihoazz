import { writePsd, type BlendMode, type Layer } from 'ag-psd';
import type { AvatarModel, RigPart } from '../types/rig';

/**
 * Local type for File System Access API handle (compatible with psdImporter's FileSystemFileHandleLike).
 * Defined here to avoid modifying psdImporter.ts.
 */
export interface FileSystemFileHandleLike {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable?: () => Promise<{
    write(data: Blob): Promise<void>;
    close(): Promise<void>;
  }>;
  queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
}

/**
 * Local type for File System Access API directory handle (showDirectoryPicker).
 * Defined here to avoid depending on lib.dom directory handle typings.
 */
export interface FileSystemDirectoryHandleLike {
  kind?: 'directory';
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandleLike>;
  queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
}

/**
 * Map app's PartBlendMode to ag-psd BlendMode.
 * App types: 'normal' | 'multiply' | 'additive' | 'screen'
 * ag-psd types: 'normal' | 'multiply' | 'screen' | 'lighter color' | ...
 * 'additive' maps to 'lighter color' (additive blending in PSD).
 */
export function mapBlendModeToPsd(mode?: string): BlendMode | undefined {
  switch (mode) {
    case 'normal':
      return 'normal';
    case 'multiply':
      return 'multiply';
    case 'screen':
      return 'screen';
    case 'additive':
      return 'lighter color';
    default:
      return undefined;
  }
}

/**
 * Check if the browser supports the File System Access API showSaveFilePicker.
 */
export function supportsPsdSavePicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as any).showSaveFilePicker === 'function';
}

/**
 * Check if the browser supports the File System Access API showDirectoryPicker.
 */
export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function';
}

/**
 * Open a directory picker so the user can choose a default PSD output directory.
 * Returns the directory handle, or null if unsupported or the user cancelled.
 */
export async function pickOutputDirectory(): Promise<FileSystemDirectoryHandleLike | null> {
  if (!supportsDirectoryPicker()) return null;
  try {
    const handle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
    return handle as FileSystemDirectoryHandleLike;
  } catch (err: any) {
    // User cancelled (AbortError) or picker unavailable
    if (err?.name === 'AbortError') return null;
    console.warn('Failed to pick output directory:', err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// IndexedDB persistence for the default output directory handle.
// Directory handles are not serializable to localStorage, so we store them
// in a dedicated IndexedDB database. All operations are best-effort: errors
// are logged via console.warn and never thrown.
// ---------------------------------------------------------------------------

const EXPORT_PREFS_DB_NAME = 'komarig_export_prefs_v1';
const EXPORT_PREFS_STORE_NAME = 'output_dir';
const EXPORT_PREFS_KEY = 'default';

function openExportPrefsDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const request = indexedDB.open(EXPORT_PREFS_DB_NAME, 1);
      request.onupgradeneeded = () => {
        try {
          const db = request.result;
          if (!db.objectStoreNames.contains(EXPORT_PREFS_STORE_NAME)) {
            db.createObjectStore(EXPORT_PREFS_STORE_NAME);
          }
        } catch (err) {
          console.warn('Failed to create export prefs object store:', err);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        console.warn('Failed to open export prefs database:', request.error);
        resolve(null);
      };
    } catch (err) {
      console.warn('Failed to open export prefs database:', err);
      resolve(null);
    }
  });
}

/**
 * Persist the chosen output directory handle for future PSD exports.
 */
export async function saveOutputDirectoryHandle(handle: FileSystemDirectoryHandleLike): Promise<void> {
  try {
    const db = await openExportPrefsDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(EXPORT_PREFS_STORE_NAME, 'readwrite');
        tx.objectStore(EXPORT_PREFS_STORE_NAME).put(handle, EXPORT_PREFS_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          console.warn('Failed to save output directory handle:', tx.error);
          resolve();
        };
      } catch (err) {
        console.warn('Failed to save output directory handle:', err);
        resolve();
      }
    });
    db.close();
  } catch (err) {
    console.warn('Failed to save output directory handle:', err);
  }
}

/**
 * Load the previously persisted output directory handle, or null if none / IndexedDB unavailable.
 */
export async function loadOutputDirectoryHandle(): Promise<FileSystemDirectoryHandleLike | null> {
  try {
    const db = await openExportPrefsDb();
    if (!db) return null;
    const handle = await new Promise<FileSystemDirectoryHandleLike | null>((resolve) => {
      try {
        const tx = db.transaction(EXPORT_PREFS_STORE_NAME, 'readonly');
        const request = tx.objectStore(EXPORT_PREFS_STORE_NAME).get(EXPORT_PREFS_KEY);
        request.onsuccess = () => resolve((request.result as FileSystemDirectoryHandleLike) ?? null);
        request.onerror = () => {
          console.warn('Failed to load output directory handle:', request.error);
          resolve(null);
        };
      } catch (err) {
        console.warn('Failed to load output directory handle:', err);
        resolve(null);
      }
    });
    db.close();
    return handle;
  } catch (err) {
    console.warn('Failed to load output directory handle:', err);
    return null;
  }
}

/**
 * Remove the persisted output directory handle.
 */
export async function clearOutputDirectoryHandle(): Promise<void> {
  try {
    const db = await openExportPrefsDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(EXPORT_PREFS_STORE_NAME, 'readwrite');
        tx.objectStore(EXPORT_PREFS_STORE_NAME).delete(EXPORT_PREFS_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          console.warn('Failed to clear output directory handle:', tx.error);
          resolve();
        };
      } catch (err) {
        console.warn('Failed to clear output directory handle:', err);
        resolve();
      }
    });
    db.close();
  } catch (err) {
    console.warn('Failed to clear output directory handle:', err);
  }
}

/**
 * Sanitize a filename to ensure it ends with .psd extension.
 */
function sanitizePsdFileName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'untitled.psd';
  if (trimmed.toLowerCase().endsWith('.psd')) return trimmed;
  return `${trimmed}.psd`;
}

/**
 * Load an image from URL (supports blob: and data: URLs).
 * Returns HTMLImageElement or ImageBitmap.
 */
async function loadImageFromUrl(url: string): Promise<HTMLImageElement | ImageBitmap> {
  // Try fetch -> blob -> createImageBitmap first (works for blob: and data: URLs)
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
    const blob = await response.blob();
    if (typeof createImageBitmap === 'function') {
      return await createImageBitmap(blob);
    }
  } catch {
    // Fallback to HTMLImageElement
  }

  // Fallback: HTMLImageElement with decode()
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => resolve(img)).catch(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

/**
 * Export a PSD file from an AvatarModel.
 * Iterates through model.parts, sorts by zIndex, loads each part's image,
 * draws it onto a canvas at the correct position, and writes the PSD buffer.
 */
export async function exportPsdFromModel(
  model: AvatarModel,
  options?: { outputName?: string }
): Promise<Blob> {
  const { width, height, parts } = model;
  if (!width || !height) {
    throw new Error('AvatarModel must have valid width and height');
  }

  // Sort parts by zIndex ascending (bottom layer first)
  const sortedParts = [...parts].sort((a, b) => a.zIndex - b.zIndex);

  const layers: Layer[] = [];

  for (const part of sortedParts) {
    let image: HTMLImageElement | ImageBitmap | null = null;
    try {
      // Load image (KomaRig part PNGs are already full-canvas width x height at their final coordinates)
      image = await loadImageFromUrl(part.imageUrl);
      const imgW = 'width' in image ? image.width : 0;
      const imgH = 'height' in image ? image.height : 0;
      if (imgW <= 0 || imgH <= 0) {
        console.warn(`Part ${part.id} has invalid image size, skipping`);
        continue;
      }

      // Create full-canvas scratch buffer and draw image at full canvas coordinates (0, 0, width, height)
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        console.warn(`Failed to get 2d context for part ${part.id}, skipping`);
        continue;
      }

      ctx.drawImage(image, 0, 0, width, height);

      // Get image data
      const imageData = ctx.getImageData(0, 0, width, height);

      // Create layer
      const layerName = part.name || part.role || part.id;
      const layer: Layer = {
        name: layerName,
        left: 0,
        top: 0,
        right: width,
        bottom: height,
        imageData,
        opacity: part.opacity ?? 1,
        hidden: part.visible === false,
        blendMode: mapBlendModeToPsd(part.blendMode),
      };

      layers.push(layer);
    } catch (err) {
      console.warn(`Failed to export part ${part.id} (${part.name}):`, err);
      // Continue with other parts, don't throw
    } finally {
      if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
        try {
          image.close();
        } catch {
          // ignore
        }
      }
    }
  }

  if (layers.length === 0) {
    throw new Error('No valid parts to export');
  }

  // Write PSD buffer
  const psd = {
    width,
    height,
    children: layers,
  };

  const arrayBuffer = writePsd(psd, { generateThumbnail: false });
  return new Blob([arrayBuffer], { type: 'image/vnd.adobe.photoshop' });
}

/**
 * Save a PSD blob using File System Access API or fallback to download.
 * @param blob The PSD blob to save
 * @param suggestedName Suggested filename (will be sanitized to .psd)
 * @param existingHandle Optional existing file handle to reuse
 * @param outputDir Optional default output directory handle; when provided the
 *   file is written directly into that directory (no picker dialog).
 * @returns Object with saved status, handle (if available), and method used
 */
export async function savePsdBlob(
  blob: Blob,
  suggestedName: string,
  existingHandle?: FileSystemFileHandleLike | null,
  outputDir?: FileSystemDirectoryHandleLike | null
): Promise<{
  saved: boolean;
  handle?: FileSystemFileHandleLike;
  method: 'handle' | 'picker' | 'directory' | 'download';
  reason?: string;
}> {
  const fileName = sanitizePsdFileName(suggestedName);

  // Try writing directly into the default output directory (no picker dialog)
  if (outputDir && typeof outputDir.getFileHandle === 'function') {
    try {
      // Request readwrite permission if the handle supports it
      if (typeof outputDir.queryPermission === 'function') {
        const permission = await outputDir.queryPermission({ mode: 'readwrite' });
        if (permission !== 'granted') {
          if (typeof outputDir.requestPermission === 'function') {
            const newPermission = await outputDir.requestPermission({ mode: 'readwrite' });
            if (newPermission !== 'granted') {
              return { saved: false, method: 'directory', reason: 'permission-denied' };
            }
          } else {
            return { saved: false, method: 'directory', reason: 'permission-denied' };
          }
        }
      }

      const fileHandle = await outputDir.getFileHandle(fileName, { create: true });
      if (typeof fileHandle.createWritable !== 'function') {
        throw new Error('createWritable is not available on the file handle');
      }
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();

      return { saved: true, handle: fileHandle, method: 'directory' };
    } catch (err) {
      console.warn('Failed to save into output directory, falling back:', err);
      // Fall through to existing handle / picker / download
    }
  }

  // Try using existing handle
  if (existingHandle && typeof existingHandle.createWritable === 'function') {
    try {
      // Request permission if needed
      if (typeof existingHandle.queryPermission === 'function') {
        const permission = await existingHandle.queryPermission({ mode: 'readwrite' });
        if (permission !== 'granted') {
          if (typeof existingHandle.requestPermission === 'function') {
            const newPermission = await existingHandle.requestPermission({ mode: 'readwrite' });
            if (newPermission !== 'granted') {
              throw new Error('Permission denied');
            }
          }
        }
      }

      const writable = await existingHandle.createWritable();
      await writable.write(blob);
      await writable.close();

      return { saved: true, handle: existingHandle, method: 'handle' };
    } catch (err) {
      console.warn('Failed to save with existing handle, falling back:', err);
      // Fall through to picker or download
    }
  }

  // Try File System Access API picker
  if (supportsPsdSavePicker()) {
    try {
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: fileName,
        types: [
          {
            description: 'Photoshop Document',
            accept: {
              'image/vnd.adobe.photoshop': ['.psd'],
            },
          },
        ],
      });

      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();

      return { saved: true, handle: handle as FileSystemFileHandleLike, method: 'picker' };
    } catch (err: any) {
      // User cancelled (AbortError)
      if (err.name === 'AbortError') {
        return { saved: false, method: 'picker' };
      }
      console.warn('Failed to save with picker, falling back to download:', err);
      // Fall through to download
    }
  }

  // Fallback: download via anchor element
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    return { saved: true, method: 'download' };
  } catch (err) {
    console.error('Failed to save PSD via download:', err);
    return { saved: false, method: 'download' };
  }
}