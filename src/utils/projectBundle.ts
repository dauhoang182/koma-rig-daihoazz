import JSZip from 'jszip';
import type {
  AvatarLandmarks,
  AvatarModel,
  CustomRigPin,
  PartRole,
  Point2D,
  RectNorm,
  RigPart,
} from '../types/rig';
import {
  createDefaultTimeline,
  type SavedTimelineMacro,
  type TimelineProject,
} from '../engine/timelineEngine';
import { DEFAULT_PRESET_MODEL, isBuiltinPresetId } from '../engine/defaultPreset';
import type { CustomExpressionSlot } from './poseAndExpressionUtils';
import type { SmartLinkRule } from './smartLinks';

export interface KomaProjectBundleData {
  model: AvatarModel;
  timeline: TimelineProject;
  audioFile?: File | null;
  audioName?: string | null;
  customExpressions?: CustomExpressionSlot[];
  smartLinks?: SmartLinkRule[];
  macros?: SavedTimelineMacro[];
}

interface ProjectManifest {
  schema: 'komarig-project/v1';
  generator: string;
  exportedAt: string;
  modelName: string;
  hasAudio: boolean;
  audioFile?: string;
  audioName?: string;
}

const VALID_ROLES = new Set<PartRole>([
  'back_hair',
  'skirt_back',
  'twin_tail_l',
  'twin_tail_r',
  'body',
  'arm_l',
  'arm_r',
  'skirt_front',
  'head_base',
  'eye_l',
  'eye_r',
  'eye_l_pupil',
  'eye_r_pupil',
  'eye_closed',
  'eyebrows',
  'mouth',
  'mouth_open',
  'front_hair',
  'sidelock_l',
  'sidelock_r',
  'accessory',
  'custom',
]);

const VALID_PHYSICS_GROUPS = new Set<NonNullable<RigPart['physicsGroup']>>([
  'none',
  'hair_long',
  'hair_front',
  'arm_l',
  'arm_r',
  'accessory',
  'bust',
]);

const VALID_ANCHOR_SIDES = new Set<NonNullable<RigPart['anchorSide']>>([
  'top',
  'bottom',
  'inner',
  'center',
]);

const AUDIO_MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/opus',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  webm: 'audio/webm',
  weba: 'audio/webm',
};

async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`无法读取素材资源 (${res.status})`);
  }
  return res.blob();
}

function sanitizeFileSegment(name: string, fallback: string): string {
  const cleaned = (name || '')
    .trim()
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function sanitizeAudioFilename(name: string): string {
  const base = (name || '').trim().split(/[/\\]/).pop() || '';
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < base.length - 1) {
    const stem = sanitizeFileSegment(base.slice(0, dotIdx), 'audio');
    const ext = base
      .slice(dotIdx + 1)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
    return ext ? `${stem}.${ext}` : stem;
  }
  return sanitizeFileSegment(base, 'audio.wav');
}

function inferAudioMime(filename: string, blobType?: string): string {
  if (blobType && blobType.startsWith('audio/')) {
    return blobType;
  }
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return AUDIO_MIME_BY_EXT[ext] || 'audio/mpeg';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function asNumber(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function normalizePoint(raw: unknown, fallback: Point2D): Point2D {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  return {
    x: asNumber(obj?.x, fallback.x),
    y: asNumber(obj?.y, fallback.y),
  };
}

function normalizeRect(raw: unknown, fallback: RectNorm): RectNorm {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  return {
    x: asNumber(obj?.x, fallback.x),
    y: asNumber(obj?.y, fallback.y),
    w: asNumber(obj?.w, fallback.w),
    h: asNumber(obj?.h, fallback.h),
  };
}

function normalizeLandmarks(raw: unknown): AvatarLandmarks {
  const d = DEFAULT_PRESET_MODEL.landmarks;
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const faceRadius =
    obj?.faceRadius && typeof obj.faceRadius === 'object'
      ? (obj.faceRadius as Record<string, unknown>)
      : null;
  const leftBrow =
    obj?.leftBrow && typeof obj.leftBrow === 'object'
      ? (obj.leftBrow as Record<string, unknown>)
      : null;
  const rightBrow =
    obj?.rightBrow && typeof obj.rightBrow === 'object'
      ? (obj.rightBrow as Record<string, unknown>)
      : null;

  return {
    headPivot: normalizePoint(obj?.headPivot, d.headPivot),
    headCenter: normalizePoint(obj?.headCenter, d.headCenter),
    faceRadius: {
      rx: asNumber(faceRadius?.rx, d.faceRadius.rx),
      ry: asNumber(faceRadius?.ry, d.faceRadius.ry),
    },
    leftEye: normalizeRect(obj?.leftEye, d.leftEye),
    rightEye: normalizeRect(obj?.rightEye, d.rightEye),
    mouth: normalizeRect(obj?.mouth, d.mouth),
    leftBrow: {
      x: asNumber(leftBrow?.x, d.leftBrow.x),
      y: asNumber(leftBrow?.y, d.leftBrow.y),
      w: asNumber(leftBrow?.w, d.leftBrow.w),
    },
    rightBrow: {
      x: asNumber(rightBrow?.x, d.rightBrow.x),
      y: asNumber(rightBrow?.y, d.rightBrow.y),
      w: asNumber(rightBrow?.w, d.rightBrow.w),
    },
    leftCheek: normalizePoint(obj?.leftCheek, d.leftCheek),
    rightCheek: normalizePoint(obj?.rightCheek, d.rightCheek),
    bustCenter: normalizeRect(obj?.bustCenter, d.bustCenter),
    hairRootL: normalizePoint(obj?.hairRootL, d.hairRootL),
    hairRootR: normalizePoint(obj?.hairRootR, d.hairRootR),
    bangsRoot: normalizePoint(obj?.bangsRoot, d.bangsRoot),
    ...(obj?.waistPivot
      ? { waistPivot: normalizePoint(obj.waistPivot, d.waistPivot ?? { x: 0.5, y: 0.65 }) }
      : d.waistPivot
        ? { waistPivot: d.waistPivot }
        : {}),
  };
}

function normalizeCustomPins(raw: unknown): CustomRigPin[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const pins: CustomRigPin[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    pins.push({
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : `pin_${i}_${Date.now()}`,
      name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `Pin ${i + 1}`,
      x: asNumber(p.x, 0.5),
      y: asNumber(p.y, 0.5),
      radius: asNumber(p.radius, 0.12),
      partIds: Array.isArray(p.partIds)
        ? p.partIds.filter((id): id is string => typeof id === 'string')
        : [],
      dx: asNumber(p.dx, 0),
      dy: asNumber(p.dy, 0),
      rotDeg: asNumber(p.rotDeg, 0),
      ...(typeof p.spring === 'number' && Number.isFinite(p.spring) ? { spring: p.spring } : {}),
    });
  }
  return pins.length > 0 ? pins : undefined;
}

function normalizeRole(raw: unknown): PartRole {
  return typeof raw === 'string' && VALID_ROLES.has(raw as PartRole)
    ? (raw as PartRole)
    : 'custom';
}

function normalizeSource(raw: unknown): RigPart['source'] {
  if (
    raw === 'nano-banana-3' ||
    raw === 'local-smart' ||
    raw === 'preset' ||
    raw === 'psd' ||
    raw === 'png-folder'
  ) {
    return raw;
  }
  return 'local-smart';
}

function normalizePhysicsGroup(raw: unknown): RigPart['physicsGroup'] | undefined {
  return typeof raw === 'string' && VALID_PHYSICS_GROUPS.has(raw as NonNullable<RigPart['physicsGroup']>)
    ? (raw as RigPart['physicsGroup'])
    : undefined;
}

function normalizeAnchorSide(raw: unknown): RigPart['anchorSide'] | undefined {
  return typeof raw === 'string' && VALID_ANCHOR_SIDES.has(raw as NonNullable<RigPart['anchorSide']>)
    ? (raw as RigPart['anchorSide'])
    : undefined;
}

function normalizeCreatedAt(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

function joinZipPath(prefix: string, rel: string): string {
  const cleanRel = rel.replace(/^\.?\//, '').replace(/^\/+/, '');
  if (!prefix) return cleanRel;
  return `${prefix.replace(/\/+$/, '')}/${cleanRel}`;
}

function findEntryByFilename(zip: JSZip, targetName: string): { path: string; prefix: string } | null {
  const exact = zip.file(targetName);
  if (exact) return { path: exact.name, prefix: '' };

  const candidates = Object.keys(zip.files)
    .filter((name) => {
      if (zip.files[name].dir) return false;
      if (name.startsWith('__MACOSX/')) return false;
      return name === targetName || name.endsWith(`/${targetName}`);
    })
    .sort((a, b) => a.split('/').length - b.split('/').length);

  if (candidates.length === 0) return null;
  const best = candidates[0];
  const idx = best.lastIndexOf('/');
  const prefix = idx >= 0 ? best.slice(0, idx + 1) : '';
  return { path: best, prefix };
}

async function writeModelToZipFolder(folder: JSZip, model: AvatarModel): Promise<void> {
  const partsFolder = folder.folder('parts')!;
  const usedNames = new Set<string>();
  const manifestParts = [];

  const sortedParts = [...model.parts].sort((a, b) => a.zIndex - b.zIndex);
  for (let i = 0; i < sortedParts.length; i++) {
    const part = sortedParts[i];
    const baseName = `${String(part.zIndex).padStart(2, '0')}_${part.role}`;
    let filename = `${baseName}.png`;
    let suffix = 2;
    while (usedNames.has(filename)) {
      filename = `${baseName}_${suffix}.png`;
      suffix++;
    }
    usedNames.add(filename);

    const blob = await fetchBlob(part.imageUrl);
    partsFolder.file(filename, blob);

    manifestParts.push({
      id: part.id,
      name: part.name,
      role: part.role,
      file: `parts/${filename}`,
      zIndex: part.zIndex,
      depth: part.depth,
      pivot: part.pivot,
      bounds: part.bounds,
      followHead: part.followHead,
      physicsWeight: part.physicsWeight,
      ...(part.physicsGroup ? { physicsGroup: part.physicsGroup } : {}),
      ...(part.anchorSide ? { anchorSide: part.anchorSide } : {}),
      meshCols: part.meshCols,
      meshRows: part.meshRows,
      opacity: part.opacity,
      ...(part.tint && part.tint !== '#ffffff' ? { tint: part.tint } : {}),
      visible: part.visible,
      source: part.source,
      ...(part.variantGroup ? { variantGroup: part.variantGroup } : {}),
      ...(part.sourceLayerKey ? { sourceLayerKey: part.sourceLayerKey } : {}),
      ...(part.promptHint ? { promptHint: part.promptHint } : {}),
    });
  }

  if (model.sourceImageUrl) {
    try {
      const srcBlob = await fetchBlob(model.sourceImageUrl);
      folder.file('source.png', srcBlob);
    } catch {
      // optional source image
    }
  }

  const rigJson = {
    schema: 'komarig/v1',
    generator: 'KomaRig Studio',
    id: model.id,
    name: model.name,
    width: model.width,
    height: model.height,
    createdWith: model.createdWith,
    createdAt: new Date(model.createdAt || Date.now()).toISOString(),
    ...(model.modelNote ? { modelNote: model.modelNote } : {}),
    ...(model.customPins && model.customPins.length > 0 ? { customPins: model.customPins } : {}),
    landmarks: model.landmarks,
    parts: manifestParts,
  };

  folder.file('rig.model.json', JSON.stringify(rigJson, null, 2));
}

async function readZipBlobUrl(
  zip: JSZip,
  fullPath: string,
  createdBlobUrls: string[],
  mimeFallback = 'image/png'
): Promise<string | null> {
  const entry = zip.file(fullPath);
  if (!entry) return null;
  const rawBlob = await entry.async('blob');
  const typedBlob =
    rawBlob.type && rawBlob.type.startsWith('image/')
      ? rawBlob
      : new Blob([rawBlob], { type: mimeFallback });
  const url = URL.createObjectURL(typedBlob);
  createdBlobUrls.push(url);
  return url;
}

async function parseModelFromZipFolder(
  zip: JSZip,
  modelPrefix: string,
  fallbackName: string,
  createdBlobUrls: string[]
): Promise<AvatarModel> {
  const manifestPath = joinZipPath(modelPrefix, 'rig.model.json');
  const manifestEntry = zip.file(manifestPath);
  if (!manifestEntry) {
    throw new Error(`工程包内缺少 ${manifestPath}`);
  }

  let rigJson: Record<string, unknown>;
  try {
    rigJson = JSON.parse(await manifestEntry.async('text')) as Record<string, unknown>;
  } catch {
    throw new Error('rig.model.json 格式损坏，无法解析 JSON。');
  }

  if (!Array.isArray(rigJson?.parts) || rigJson.parts.length === 0) {
    throw new Error('rig.model.json 中未包含任何有效部件图层。');
  }

  const parts: RigPart[] = [];
  for (let i = 0; i < rigJson.parts.length; i++) {
    const rawItem = rigJson.parts[i];
    if (!rawItem || typeof rawItem !== 'object') continue;
    const rawPart = rawItem as Record<string, unknown>;

    let imageUrl: string | null = null;
    if (typeof rawPart.file === 'string' && rawPart.file.trim()) {
      imageUrl = await readZipBlobUrl(
        zip,
        joinZipPath(modelPrefix, rawPart.file.trim()),
        createdBlobUrls
      );
    }
    if (!imageUrl && typeof rawPart.imageUrl === 'string' && rawPart.imageUrl.trim()) {
      imageUrl = rawPart.imageUrl.trim();
    }
    if (!imageUrl) continue;

    const physicsGroup = normalizePhysicsGroup(rawPart.physicsGroup);
    const anchorSide = normalizeAnchorSide(rawPart.anchorSide);

    parts.push({
      id:
        typeof rawPart.id === 'string' && rawPart.id.trim()
          ? rawPart.id.trim()
          : `part_${i}_${Date.now()}`,
      name:
        typeof rawPart.name === 'string' && rawPart.name.trim()
          ? rawPart.name.trim()
          : `部件 ${i + 1}`,
      role: normalizeRole(rawPart.role),
      imageUrl,
      zIndex: asNumber(rawPart.zIndex, (i + 1) * 10),
      visible: typeof rawPart.visible === 'boolean' ? rawPart.visible : true,
      opacity: asNumber(rawPart.opacity, 1),
      ...(typeof rawPart.tint === 'string' && /^#[0-9a-f]{6}$/i.test(rawPart.tint)
        ? { tint: rawPart.tint }
        : {}),
      depth: asNumber(rawPart.depth, 0),
      pivot: normalizePoint(rawPart.pivot, { x: 0.5, y: 0.5 }),
      bounds: normalizeRect(rawPart.bounds, { x: 0, y: 0, w: 1, h: 1 }),
      meshCols: Math.max(4, Math.min(28, Math.round(asNumber(rawPart.meshCols, 14)))),
      meshRows: Math.max(4, Math.min(28, Math.round(asNumber(rawPart.meshRows, 14)))),
      physicsWeight: asNumber(rawPart.physicsWeight, 0),
      followHead: asNumber(rawPart.followHead, 1),
      ...(physicsGroup ? { physicsGroup } : {}),
      ...(anchorSide ? { anchorSide } : {}),
      source: normalizeSource(rawPart.source),
      ...(typeof rawPart.variantGroup === 'string' && rawPart.variantGroup.trim()
        ? { variantGroup: rawPart.variantGroup.trim() }
        : {}),
      ...(typeof rawPart.sourceLayerKey === 'string' && rawPart.sourceLayerKey.trim()
        ? { sourceLayerKey: rawPart.sourceLayerKey.trim() }
        : {}),
      ...(typeof rawPart.promptHint === 'string' ? { promptHint: rawPart.promptHint } : {}),
    });
  }

  if (parts.length === 0) {
    throw new Error('未能从工程包中加载到有效的部件 PNG 图片。');
  }

  const sourceImageUrl =
    (await readZipBlobUrl(zip, joinZipPath(modelPrefix, 'source.png'), createdBlobUrls)) ||
    (await readZipBlobUrl(
      zip,
      joinZipPath(modelPrefix, 'source.webp'),
      createdBlobUrls,
      'image/webp'
    )) ||
    (await readZipBlobUrl(
      zip,
      joinZipPath(modelPrefix, 'source.jpg'),
      createdBlobUrls,
      'image/jpeg'
    )) ||
    parts.find((p) => p.visible)?.imageUrl ||
    parts[0].imageUrl;

  const rawId = typeof rigJson.id === 'string' && rigJson.id.trim() ? rigJson.id.trim() : '';
  const uniqueId =
    rawId && !isBuiltinPresetId(rawId)
      ? rawId
      : `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const customPins = normalizeCustomPins(rigJson.customPins);

  return {
    id: uniqueId,
    name:
      typeof rigJson.name === 'string' && rigJson.name.trim()
        ? rigJson.name.trim()
        : fallbackName,
    sourceImageUrl,
    width: Math.max(64, Math.round(asNumber(rigJson.width, 1024))),
    height: Math.max(64, Math.round(asNumber(rigJson.height, 1024))),
    parts,
    landmarks: normalizeLandmarks(rigJson.landmarks),
    ...(customPins ? { customPins } : {}),
    createdWith: normalizeSource(rigJson.createdWith),
    createdAt: normalizeCreatedAt(rigJson.createdAt),
    modelNote:
      typeof rigJson.modelNote === 'string' ? rigJson.modelNote : '从 KomaRig 工程包导入',
  };
}

/**
 * Export a complete KomaRig Studio project (.komaproj.zip) containing the rigged model,
 * timeline, custom expressions, smart links, saved macros, and optional audio track.
 */
export async function exportKomaProjectZip(data: KomaProjectBundleData): Promise<void> {
  const zip = new JSZip();

  const modelFolder = zip.folder('model')!;
  await writeModelToZipFolder(modelFolder, data.model);

  zip.file('timeline.json', JSON.stringify(data.timeline, null, 2));

  const extras = {
    customExpressions: data.customExpressions ?? [],
    smartLinks: data.smartLinks ?? [],
    macros: data.macros ?? [],
  };
  zip.file('extras.json', JSON.stringify(extras, null, 2));

  let audioRelativePath: string | undefined;
  if (data.audioFile) {
    const safeAudioName = sanitizeAudioFilename(data.audioName || data.audioFile.name);
    const audioFolder = zip.folder('audio')!;
    audioFolder.file(safeAudioName, data.audioFile);
    audioRelativePath = `audio/${safeAudioName}`;
  }

  const manifest: ProjectManifest = {
    schema: 'komarig-project/v1',
    generator: 'KomaRig Studio',
    exportedAt: new Date().toISOString(),
    modelName: data.model.name,
    hasAudio: Boolean(data.audioFile),
    ...(audioRelativePath ? { audioFile: audioRelativePath } : {}),
    ...(data.audioName ? { audioName: data.audioName } : {}),
  };
  zip.file('project.manifest.json', JSON.stringify(manifest, null, 2));

  const content = await zip.generateAsync({ type: 'blob' });
  const safeModelName = sanitizeFileSegment(data.model.name, 'komarig_project');
  triggerBlobDownload(content, `${safeModelName}.komaproj.zip`);
}

/**
 * Fast check whether an uploaded File is a KomaRig Studio project archive (.komaproj.zip).
 */
export async function isKomaProjectZip(file: File): Promise<boolean> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.komaproj.zip')) {
    return true;
  }
  if (!lower.endsWith('.zip')) {
    return false;
  }
  try {
    const zip = await JSZip.loadAsync(file);
    return findEntryByFilename(zip, 'project.manifest.json') !== null;
  } catch {
    return false;
  }
}

/**
 * Import a complete KomaRig Studio project (.komaproj.zip), restoring the model,
 * timeline, optional extras, and optional audio File ready for decodeAudioFile().
 */
export async function importKomaProjectZip(file: File): Promise<KomaProjectBundleData> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error('无法读取该工程文件，请上传有效的 .komaproj.zip 工程压缩包。');
  }

  const manifestMatch = findEntryByFilename(zip, 'project.manifest.json');
  if (!manifestMatch) {
    throw new Error('压缩包内未找到 project.manifest.json，请确认这是 KomaRig Studio 导出的工程包。');
  }

  let manifest: Partial<ProjectManifest> | null = null;
  try {
    manifest = JSON.parse(await zip.file(manifestMatch.path)!.async('text')) as Partial<ProjectManifest>;
  } catch {
    throw new Error('project.manifest.json 格式损坏，无法解析。');
  }

  const prefix = manifestMatch.prefix;
  const baseName =
    (typeof manifest?.modelName === 'string' && manifest.modelName.trim()) ||
    file.name.replace(/\.komaproj\.zip$/i, '').replace(/\.zip$/i, '') ||
    '导入工程';

  const createdBlobUrls: string[] = [];

  try {
    const modelPrefix = zip.file(joinZipPath(prefix, 'model/rig.model.json'))
      ? joinZipPath(prefix, 'model/')
      : prefix;
    const model = await parseModelFromZipFolder(zip, modelPrefix, baseName, createdBlobUrls);

    let timeline: TimelineProject = createDefaultTimeline();
    const timelineEntry = zip.file(joinZipPath(prefix, 'timeline.json'));
    if (timelineEntry) {
      try {
        const parsed = JSON.parse(await timelineEntry.async('text')) as Partial<TimelineProject>;
        if (parsed && parsed.version === 1 && Array.isArray(parsed.tracks)) {
          timeline = {
            ...parsed,
            version: 1,
            durationSec:
              typeof parsed.durationSec === 'number' &&
              Number.isFinite(parsed.durationSec) &&
              parsed.durationSec > 0
                ? parsed.durationSec
                : 3.0,
            tracks: parsed.tracks,
          };
        }
      } catch {
        // Fall back to default timeline if timeline.json is corrupted
      }
    }

    let customExpressions: CustomExpressionSlot[] | undefined;
    let smartLinks: SmartLinkRule[] | undefined;
    let macros: SavedTimelineMacro[] | undefined;

    const extrasEntry = zip.file(joinZipPath(prefix, 'extras.json'));
    if (extrasEntry) {
      try {
        const extras = JSON.parse(await extrasEntry.async('text')) as Record<string, unknown>;
        if (extras && typeof extras === 'object') {
          if (Array.isArray(extras.customExpressions)) {
            customExpressions = extras.customExpressions as CustomExpressionSlot[];
          }
          if (Array.isArray(extras.smartLinks)) {
            smartLinks = extras.smartLinks as SmartLinkRule[];
          }
          if (Array.isArray(extras.macros)) {
            macros = extras.macros as SavedTimelineMacro[];
          }
        }
      } catch {
        // Ignore corrupted optional extras
      }
    }

    let audioFile: File | null = null;
    let audioName: string | null = null;

    let audioZipEntry: JSZip.JSZipObject | null = null;
    if (typeof manifest?.audioFile === 'string' && manifest.audioFile.trim()) {
      const candidate = manifest.audioFile.trim();
      audioZipEntry =
        zip.file(joinZipPath(prefix, candidate)) ||
        zip.file(joinZipPath(prefix, `audio/${candidate}`));
    }

    if (!audioZipEntry) {
      const audioDirPrefix = joinZipPath(prefix, 'audio/');
      const audioEntryName = Object.keys(zip.files).find(
        (name) =>
          !zip.files[name].dir &&
          !name.startsWith('__MACOSX/') &&
          name.startsWith(audioDirPrefix)
      );
      if (audioEntryName) {
        audioZipEntry = zip.file(audioEntryName);
      }
    }

    if (audioZipEntry) {
      const rawBlob = await audioZipEntry.async('blob');
      const filename = audioZipEntry.name.split('/').pop() || 'audio.wav';
      const mime = inferAudioMime(filename, rawBlob.type);
      audioFile = new File([rawBlob], filename, { type: mime });
      audioName =
        typeof manifest?.audioName === 'string' && manifest.audioName.trim()
          ? manifest.audioName.trim()
          : filename;
    }

    return {
      model,
      timeline,
      audioFile,
      audioName,
      ...(customExpressions !== undefined ? { customExpressions } : {}),
      ...(smartLinks !== undefined ? { smartLinks } : {}),
      ...(macros !== undefined ? { macros } : {}),
    };
  } catch (err) {
    for (const url of createdBlobUrls) {
      URL.revokeObjectURL(url);
    }
    throw err;
  }
}
