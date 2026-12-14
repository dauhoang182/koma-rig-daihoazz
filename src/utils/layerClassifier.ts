import type { AvatarLandmarks, PartRole, Point2D, RectNorm, RigPart } from '../types/rig';
import { DEFAULT_LANDMARKS, PART_ROLE_META } from '../engine/presets';

export interface RawImportedLayer {
  sourceLayerKey: string;
  name: string;
  folderPath: string[];
  bounds: RectNorm;
  pixelCoverage: number;
  visible: boolean;
  opacity: number;
  stackIndex: number;
  imageUrl: string;
  alignmentWarning?: string;
}

export interface ClassifiedLayerResult {
  parts: RigPart[];
  landmarks: AvatarLandmarks;
  variantGroups: string[];
  stats: {
    namedCount: number;
    geometryFallbackCount: number;
    variantGroupCount: number;
    hiddenBackgroundCount: number;
  };
}

type PairedBaseRole = 'eye' | 'eye_pupil' | 'arm' | 'sidelock' | 'twin_tail';
type IntermediateRole = PartRole | PairedBaseRole | 'generic_hair';

const STRUCTURAL_HAIR_ROLES = new Set<PartRole>([
  'front_hair',
  'back_hair',
  'sidelock_l',
  'sidelock_r',
  'twin_tail_l',
  'twin_tail_r',
]);

const SWAPPABLE_VARIANT_ROLES = new Set<PartRole>([
  'mouth',
  'mouth_open',
  'eye_closed',
  'arm_l',
  'arm_r',
  'accessory',
  'custom',
]);

const GENERIC_STEM_IGNORE = new Set([
  'layer',
  'part',
  'copy',
  'group',
  'item',
  'img',
  'image',
  'png',
  'psd',
  'lop',
  'nhom',
  'ban',
  'レイヤー',
  '图层',
]);

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function normalizeBounds(b: RectNorm): RectNorm {
  const x = clamp01(b.x);
  const y = clamp01(b.y);
  const w = Math.max(0.001, Math.min(1 - x, Number.isFinite(b.w) ? b.w : 0.1));
  const h = Math.max(0.001, Math.min(1 - y, Number.isFinite(b.h) ? b.h : 0.1));
  return { x, y, w, h };
}

function splitCamelCase(input: string): string {
  return input.replace(/([a-z\d])([A-Z])/g, '$1 $2');
}

function normalizeText(input: string): string {
  return splitCamelCase(input)
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function tokenize(normalized: string): string[] {
  return normalized
    .split(/[\s_\-./\\|()[\]{}:;,]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

function compactText(normalized: string): string {
  return normalized.replace(/[\s_\-./\\|()[\]{}:;,]+/g, '');
}

const BG_TOKENS = new Set([
  'bg',
  'background',
  'backdrop',
  'paper',
  'canvas',
  'guide',
  'guides',
  'ref',
  'reference',
  'references',
  'draft',
  'sketch',
  'rough',
  'template',
  'watermark',
  'grid',
  'nen',
  'phac',
  'nhap',
]);

const BG_PHRASES = [
  'hinh nen',
  'anh nen',
  'nen trang',
  'giay ve',
  'ban phac',
  'tham khao',
  'khung hinh',
  'khung mau',
];

const BG_CJK_PATTERNS = [
  '背景',
  '用紙',
  '下書き',
  '下絵',
  'ラフ',
  'ガイド',
  '参考',
  '見本',
  'グリッド',
  '透かし',
  '底图',
  '底色',
  '画布',
  '纸张',
  '草稿',
  '辅助线',
  '参考图',
  '网格',
  '水印',
];

const NON_BG_GUARD_TOKENS = new Set([
  'back_hair',
  'backhair',
  'hair_back',
  'hairback',
  'skirt_back',
  'skirtback',
  'back_skirt',
  'backskirt',
]);

function matchesBackgroundSegment(rawSegment: string): boolean {
  const rawLower = rawSegment.toLowerCase();
  const norm = normalizeText(rawSegment);
  if (!norm) return false;

  const compact = compactText(norm);
  if (NON_BG_GUARD_TOKENS.has(compact)) return false;

  // Distinguish Vietnamese "giày/giầy" (shoes) from "giấy" (paper) or unaccented "giay".
  const hasShoeDiacritic = /\bgi[aà]y\b|\bgi[ầấ]y\b/i.test(rawLower) && !/\bgiấy\b/i.test(rawLower);
  const tokens = tokenize(norm);

  for (const tok of tokens) {
    if (tok === 'giay') {
      if (!hasShoeDiacritic) return true;
      continue;
    }
    if (BG_TOKENS.has(tok)) return true;
  }

  // Also check joined token phrases without separators (e.g. "bg1", "bg_layer", "ref01")
  for (const tok of tokens) {
    if (/^(bg|ref|paper|canvas|backdrop|guide)\d+$/.test(tok)) return true;
  }

  const spaced = tokens.join(' ');
  for (const phrase of BG_PHRASES) {
    if (spaced.includes(phrase)) return true;
  }

  for (const cjk of BG_CJK_PATTERNS) {
    if (rawSegment.includes(cjk) || norm.includes(cjk)) return true;
  }

  return false;
}

/**
 * Detects background / paper / guide / reference layers in EN / VI / JA / ZH.
 * Explicitly avoids matching structural layers like `back_hair` or `skirt_back`.
 */
export function isBackgroundLayerName(name: string, folderPath?: string[]): boolean {
  if (matchesBackgroundSegment(name)) return true;
  if (folderPath && folderPath.length > 0) {
    for (const folder of folderPath) {
      if (matchesBackgroundSegment(folder)) return true;
    }
  }
  return false;
}

function detectSideInText(raw: string): 'l' | 'r' | null {
  const norm = normalizeText(raw);
  const tokens = tokenize(norm);

  let hasL = false;
  let hasR = false;

  for (const t of tokens) {
    if (t === 'l' || t === 'left' || t === 'lt' || t === 'trai' || t === 'hidari') {
      hasL = true;
    } else if (t === 'r' || t === 'right' || t === 'rt' || t === 'phai' || t === 'migi') {
      hasR = true;
    } else if (/^l\d+$/.test(t) || /^left\d+$/.test(t)) {
      hasL = true;
    } else if (/^r\d+$/.test(t) || /^right\d+$/.test(t)) {
      hasR = true;
    }
  }

  const spaced = tokens.join(' ');
  if (spaced.includes('ben trai')) hasL = true;
  if (spaced.includes('ben phai')) hasR = true;

  if (
    raw.includes('左') ||
    raw.includes('ひだり') ||
    norm.includes('左') ||
    norm.includes('ひだり')
  ) {
    hasL = true;
  }
  if (
    raw.includes('右') ||
    raw.includes('みぎ') ||
    norm.includes('右') ||
    norm.includes('みぎ')
  ) {
    hasR = true;
  }

  if (hasL && !hasR) return 'l';
  if (hasR && !hasL) return 'r';
  return null;
}

function detectSide(name: string, folderPath: string[]): 'l' | 'r' | null {
  const fromName = detectSideInText(name);
  if (fromName) return fromName;
  for (let i = folderPath.length - 1; i >= 0; i--) {
    const fromFolder = detectSideInText(folderPath[i]);
    if (fromFolder) return fromFolder;
  }
  return null;
}

function hasAnyToken(tokens: string[], candidates: string[]): boolean {
  for (const c of candidates) {
    if (tokens.includes(c)) return true;
  }
  return false;
}

function hasAnyPhrase(spaced: string, compact: string, raw: string, phrases: string[]): boolean {
  for (const p of phrases) {
    if (spaced.includes(p) || compact.includes(p.replace(/\s+/g, '')) || raw.includes(p)) {
      return true;
    }
  }
  return false;
}

function isPureGenericName(raw: string): boolean {
  const norm = normalizeText(raw);
  const tokens = tokenize(norm);
  if (tokens.length === 0) return true;
  if (/^(layer|part|copy|group|item|img|image|lop|nhom|レイヤー|图层)[\s_-]*\d*$/.test(norm)) {
    return true;
  }
  if (/^\d+$/.test(norm)) return true;
  return tokens.every((t) => GENERIC_STEM_IGNORE.has(t) || /^\d+$/.test(t));
}

function classifySingleSegment(
  raw: string,
  parentRoleHint: IntermediateRole | null
): IntermediateRole | null {
  if (!raw || isPureGenericName(raw)) return null;

  const rawLower = raw.toLowerCase();
  const norm = normalizeText(raw);
  const tokens = tokenize(norm);
  const spaced = tokens.join(' ');
  const compact = compactText(norm);

  // 1. Hair/Head accessories first so "hair_ribbon", "hairpin", "髪飾り", "发饰" don't hit hair/head
  if (
    hasAnyToken(tokens, [
      'accessory',
      'accessories',
      'acc',
      'ribbon',
      'bow',
      'hairpin',
      'hairclip',
      'clip',
      'barrette',
      'hat',
      'cap',
      'beret',
      'crown',
      'tiara',
      'halo',
      'horn',
      'horns',
      'wing',
      'wings',
      'glasses',
      'eyeglasses',
      'sunglasses',
      'earring',
      'earrings',
      'necklace',
      'choker',
      'bell',
      'flower',
      'brooch',
      'badge',
      'headband',
      'hairband',
      'headdress',
      'veil',
      'headphone',
      'headphones',
      'mic',
      'nekomimi',
      'kemonomimi',
    ]) ||
    hasAnyPhrase(spaced, compact, raw, [
      'cat ear',
      'fox ear',
      'bunny ear',
      'rabbit ear',
      'animal ear',
      'hair ribbon',
      'hair bow',
      'phu kien',
      'ruy bang',
      'kep toc',
      'vuong mien',
      'khuyen tai',
      'vong co',
      'tai meo',
      'tai cao',
      'tai tho',
      'bang do',
      'アクセ',
      'アクセサリー',
      '小物',
      '装飾',
      '飾り',
      'リボン',
      'ヘアピン',
      '髪飾り',
      '帽子',
      '王冠',
      '角',
      '羽',
      '翼',
      '眼鏡',
      'メガネ',
      'ピアス',
      'イヤリング',
      'ネックレス',
      'チョーカー',
      '鈴',
      '猫耳',
      '狐耳',
      'うさ耳',
      'ケモ耳',
      'カチューシャ',
      'ヘッドドレス',
      '饰品',
      '配饰',
      '发饰',
      '头饰',
      '蝴蝶结',
      '发夹',
      '发卡',
      '帽子',
      '皇冠',
      '翅膀',
      '眼镜',
      '耳环',
      '耳坠',
      '项链',
      '项圈',
      '铃铛',
      '猫耳',
      '狐耳',
      '兔耳',
      '兽耳',
      '发箍',
      '头纱',
    ])
  ) {
    return 'accessory';
  }

  // 2. Eyebrows (must precede eye)
  if (
    hasAnyToken(tokens, ['eyebrow', 'eyebrows', 'brow', 'brows', 'mayu', 'mayuge']) ||
    hasAnyPhrase(spaced, compact, raw, [
      'long may',
      'chan may',
      '眉',
      'まゆ',
      'まゆ毛',
      '眉毛',
    ])
  ) {
    return 'eyebrows';
  }

  // 3. Closed eyes / blink / wink (must precede eye)
  if (
    hasAnyToken(tokens, ['blink', 'wink']) ||
    hasAnyPhrase(spaced, compact, raw, [
      'eye closed',
      'closed eye',
      'close eye',
      'sleepy eye',
      'sleep eye',
      'half eye',
      'eye smile',
      'smile eye',
      'nham mat',
      'mat nham',
      'chop mat',
      'nhay mat',
      '閉じ目',
      '閉目',
      'まばたき',
      'ウインク',
      'ウィンク',
      '笑顔目',
      'にっこり目',
      'とじ目',
      'とじめ',
      '目閉じ',
      '闭眼',
      '眨眼',
      '眯眼',
      '笑眼',
      '闭合眼',
    ]) ||
    ((hasAnyToken(tokens, ['eye', 'eyes', 'mat']) || parentRoleHint === 'eye') &&
      hasAnyToken(tokens, ['closed', 'close', 'nham', 'wink', 'blink']))
  ) {
    return 'eye_closed';
  }

  // 4. Pupils / iris (must precede eye)
  if (
    hasAnyToken(tokens, [
      'pupil',
      'pupils',
      'iris',
      'eyeball',
      'cornea',
      'catchlight',
      'hitomi',
      'kurome',
    ]) ||
    hasAnyPhrase(spaced, compact, raw, [
      'eye ball',
      'eye highlight',
      'eye shine',
      'con nguoi',
      'dong tu',
      'trong den',
      'nhan cau',
      '瞳',
      '黒目',
      'くろめ',
      '虹彩',
      '眼球',
      '目ハイライト',
      '瞳孔',
      '眼珠',
      '黑眼珠',
      '虹膜',
    ]) ||
    (parentRoleHint === 'eye' &&
      (hasAnyToken(tokens, ['highlight', 'shine', 'dot', 'light']) ||
        raw.includes('ハイライト') ||
        raw.includes('高光')))
  ) {
    return 'eye_pupil';
  }

  // 5. Eyes (sclera / lashes / eye base)
  const isViEye = /\bmắt\b/i.test(rawLower);
  const isViFace = /\bmặt\b/i.test(rawLower);
  const isJaEyeKanji = raw.includes('目') && !/\d目|[枚番]目|見た目/.test(raw);
  const isZhEyeKanji =
    (raw.includes('眼') || raw.includes('睛')) && !raw.includes('眼镜') && !raw.includes('眼鏡');

  if (
    isViEye ||
    isJaEyeKanji ||
    isZhEyeKanji ||
    hasAnyToken(tokens, [
      'eye',
      'eyes',
      'sclera',
      'eyelash',
      'eyelashes',
      'lash',
      'lashes',
      'eyelid',
      'eyeline',
      'shirome',
      'matsuge',
    ]) ||
    hasAnyPhrase(spaced, compact, raw, [
      'eye white',
      'eye line',
      'eye base',
      'long mi',
      'mi mat',
      'trong trang',
      'doi mat',
      'con mat',
      'mat trai',
      'mat phai',
      '白目',
      'しろめ',
      'まつ毛',
      'まつげ',
      'アイライン',
      '眼白',
      '眼线',
      '睫毛',
      '眼睑',
      '眼睛',
    ]) ||
    (parentRoleHint === 'eye' &&
      hasAnyToken(tokens, ['white', 'base', 'line', 'lid', 'lash', 'lashes', 'upper', 'lower']))
  ) {
    return 'eye';
  }

  // 6. Mouth open (must precede mouth)
  if (
    hasAnyToken(tokens, ['teeth', 'tooth', 'tongue']) ||
    hasAnyPhrase(spaced, compact, raw, [
      'mouth open',
      'open mouth',
      'talk mouth',
      'mouth a',
      'mouth o',
      'mouth e',
      'mouth i',
      'mouth u',
      'mouth wide',
      'inside mouth',
      'mouth inside',
      'mieng mo',
      'ha mieng',
      'mo mieng',
      '開いた口',
      '口開',
      '口あけ',
      '開口',
      'あ口',
      'お口',
      '口内',
      '口の中',
      'kuchi ake',
      '张嘴',
      '开口',
      '张口',
      '露齿',
      '舌头',
      '牙齿',
      '口腔',
    ]) ||
    (parentRoleHint === 'mouth' &&
      (hasAnyToken(tokens, ['open', 'a', 'o', 'ah', 'oh', 'ha', 'mo', 'wide', 'talk', 'talking']) ||
        raw.includes('あ') ||
        raw.includes('お') ||
        raw.includes('開') ||
        raw.includes('张')))
  ) {
    return 'mouth_open';
  }

  // 7. Mouth
  const hasJaMouthKanji =
    raw.includes('口') && !/[袖领襟入出]口/.test(raw) && !raw.includes('口紅');
  if (
    hasJaMouthKanji ||
    hasAnyToken(tokens, ['mouth', 'lip', 'lips', 'mieng', 'kuchi', 'kuchibiru']) ||
    hasAnyPhrase(spaced, compact, raw, [
      'mieng cuoi',
      'nu cuoi',
      'くち',
      '唇',
      'くちびる',
      '口元',
      '嘴巴',
      '嘴唇',
      '嘴',
    ]) ||
    (parentRoleHint === 'mouth' &&
      hasAnyToken(tokens, [
        'smile',
        'frown',
        'sad',
        'angry',
        'grin',
        'smirk',
        'pout',
        'closed',
        'close',
        'neutral',
        'normal',
        'cuoi',
        'buon',
        'tuc',
      ]))
  ) {
    return 'mouth';
  }

  // 8. Sidelocks (must precede generic front/side hair)
  if (
    hasAnyToken(tokens, ['sidelock', 'sidelocks', 'sidehair', 'sideburn', 'sideburns', 'momiage', 'yokogami']) ||
    hasAnyPhrase(spaced, compact, raw, [
      'side lock',
      'side hair',
      'cheek hair',
      'temple hair',
      'toc mai',
      'mai toc',
      'toc ben',
      'もみあげ',
      'モミアゲ',
      '横髪',
      'よこがみ',
      'サイドヘア',
      'サイド髪',
      'おくれ毛',
      '後れ毛',
      '触角',
      '鬓角',
      '侧发',
      '两鬓',
      '鬓发',
      '侧刘海',
      '脸侧发',
    ])
  ) {
    return 'sidelock';
  }

  // 9. Twin tails / braids / ponytails
  if (
    hasAnyToken(tokens, [
      'twintail',
      'twintails',
      'pigtail',
      'pigtails',
      'ponytail',
      'sidetail',
      'braid',
      'braids',
    ]) ||
    hasAnyPhrase(spaced, compact, raw, [
      'twin tail',
      'twin tails',
      'side tail',
      'hair tail',
      'drill hair',
      'toc hai ben',
      'toc cot hai ben',
      'toc duoi ngua',
      'toc tet',
      'duoi toc',
      'ツインテ',
      'ツインテール',
      'ポニーテール',
      'ポニテ',
      'おさげ',
      '三つ編み',
      'みつあみ',
      'サイドテール',
      '縦ロール',
      '双马尾',
      '马尾',
      '麻花辫',
      '辫子',
      '侧马尾',
    ])
  ) {
    return 'twin_tail';
  }

  // 10. Front hair / bangs / ahoge
  if (
    hasAnyToken(tokens, ['fronthair', 'bangs', 'bang', 'fringe', 'forelock', 'ahoge', 'maegami']) ||
    hasAnyPhrase(spaced, compact, raw, [
      'front hair',
      'hair front',
      'top hair',
      'crown hair',
      'toc truoc',
      'toc ngo',
      'mai ngo',
      'mai truoc',
      'chom toc',
      'toc dinh dau',
      '前髪',
      'まえがみ',
      'アホ毛',
      'あほ毛',
      'トップヘア',
      '前发',
      '刘海',
      '齐刘海',
      '斜刘海',
      '呆毛',
      '头顶发',
      '额发',
    ])
  ) {
    return 'front_hair';
  }

  // 11. Back hair
  if (
    hasAnyToken(tokens, ['backhair', 'hairback', 'ushirogami']) ||
    hasAnyPhrase(spaced, compact, raw, [
      'back hair',
      'hair back',
      'rear hair',
      'long hair',
      'under hair',
      'inner hair',
      'toc sau',
      'toc dai',
      'toc phia sau',
      'toc lung',
      '後ろ髪',
      'うしろがみ',
      '後髪',
      '裏髪',
      'ロングヘア',
      '后发',
      '背发',
      '长发',
      '里发',
      '后脑勺发',
    ])
  ) {
    return 'back_hair';
  }

  // 12. Skirt back (must precede skirt front)
  if (
    hasAnyToken(tokens, ['skirtback', 'backskirt']) ||
    hasAnyPhrase(spaced, compact, raw, [
      'skirt back',
      'back skirt',
      'rear skirt',
      'cape back',
      'back cape',
      'cloak back',
      'coat back',
      'dress back',
      'hem back',
      'ribbon back',
      'back ribbon',
      'vay sau',
      'ta ao sau',
      'ao choang sau',
      'ruy bang sau',
      '後ろスカート',
      '後スカート',
      'スカート裏',
      '後ろマント',
      '後ろリボン',
      '後ろ裾',
      '后裙摆',
      '裙后',
      '后裙',
      '后披风',
      '后衣摆',
      '后飘带',
    ])
  ) {
    return 'skirt_back';
  }

  // 13. Skirt front / apron / cape / sash
  if (
    hasAnyToken(tokens, [
      'skirt',
      'pleats',
      'apron',
      'hem',
      'obi',
      'sash',
      'cape',
      'cloak',
      'scarf',
      'coattail',
      'vay',
    ]) ||
    hasAnyPhrase(spaced, compact, raw, [
      'skirt front',
      'front skirt',
      'dress hem',
      'waist ribbon',
      'coat front',
      'chan vay',
      'vay truoc',
      'ta ao',
      'tap de',
      'khan choang',
      'スカート',
      '前スカート',
      'エプロン',
      'マント',
      '裾',
      '帯',
      'スカーフ',
      'マフラー',
      '裙摆',
      '前裙摆',
      '裙子',
      '百褶裙',
      '围裙',
      '披风',
      '腰带',
      '围巾',
      '衣摆',
    ])
  ) {
    return 'skirt_front';
  }

  // 14. Arms / hands / sleeves
  if (
    hasAnyToken(tokens, [
      'arm',
      'arms',
      'hand',
      'hands',
      'sleeve',
      'sleeves',
      'wrist',
      'forearm',
      'shoulder',
      'glove',
      'gloves',
      'cuff',
      'paw',
      'tay',
      'vai',
      'ude',
      'sode',
    ]) ||
    hasAnyPhrase(spaced, compact, raw, [
      'upper arm',
      'canh tay',
      'ban tay',
      'tay ao',
      'co tay',
      'gang tay',
      '腕',
      'うで',
      '手',
      'て',
      '袖',
      'そで',
      '肩',
      '手袋',
      '手臂',
      '胳膊',
      '袖子',
      '衣袖',
      '手腕',
      '肩膀',
      '手套',
    ])
  ) {
    return 'arm';
  }

  // 15. Head base / face / chin / neck / nose / blush
  if (
    isViFace ||
    hasAnyToken(tokens, [
      'head',
      'face',
      'chin',
      'jaw',
      'neck',
      'nose',
      'cheek',
      'cheeks',
      'blush',
      'ear',
      'ears',
      'dau',
      'mui',
      'cam',
      'kao',
      'atama',
      'kubi',
    ]) ||
    hasAnyPhrase(spaced, compact, raw, [
      'head base',
      'face base',
      'head skin',
      'face skin',
      'skin head',
      'khuon mat',
      'mat mui',
      'da mat',
      'hong ma',
      '顔',
      'かお',
      '頭',
      'あたま',
      '首',
      'くび',
      '鼻',
      '頬',
      'ほほ',
      'チーク',
      '輪郭',
      '头部',
      '头',
      '脸',
      '脸部',
      '面部',
      '脸颊',
      '下巴',
      '脖子',
      '颈部',
      '鼻子',
      '腮红',
    ])
  ) {
    return 'head_base';
  }

  // 16. Body / torso / outfit / legs / shoes
  if (
    hasAnyToken(tokens, [
      'body',
      'torso',
      'chest',
      'bust',
      'clothes',
      'clothing',
      'outfit',
      'shirt',
      'blouse',
      'top',
      'jacket',
      'vest',
      'uniform',
      'dress',
      'corset',
      'collar',
      'tie',
      'necktie',
      'leg',
      'legs',
      'thigh',
      'thighs',
      'foot',
      'feet',
      'shoe',
      'shoes',
      'boot',
      'boots',
      'sock',
      'socks',
      'stockings',
      'waist',
      'hip',
      'hips',
      'than',
      'ao',
      'nguc',
      'chan',
      'tat',
      'karada',
      'fuku',
    ]) ||
    hasAnyPhrase(spaced, compact, raw, [
      'co the',
      'trang phuc',
      'quan ao',
      'co ao',
      'ca vat',
      '体',
      'からだ',
      '胴',
      '胴体',
      '服',
      '衣装',
      '胸',
      'シャツ',
      'ジャケット',
      '制服',
      '襟',
      'ネクタイ',
      '脚',
      '足',
      '靴',
      '靴下',
      'タイツ',
      '身体',
      '躯干',
      '衣服',
      '服装',
      '上衣',
      '衬衫',
      '外套',
      '校服',
      '胸部',
      '领子',
      '领带',
      '腿',
      '鞋子',
      '袜子',
      '丝袜',
    ]) ||
    (/\bgi[aà]y\b|\bgi[ầấ]y\b/i.test(rawLower) && !/\bgiấy\b/i.test(rawLower))
  ) {
    return 'body';
  }

  // 17. Generic hair (resolved in pass 2 using stack/bounds)
  if (
    hasAnyToken(tokens, ['hair', 'hairs', 'toc', 'kami']) ||
    raw.includes('髪') ||
    raw.includes('发')
  ) {
    return 'generic_hair';
  }

  return null;
}

function classifyByNameAndFolder(
  layer: RawImportedLayer
): { role: IntermediateRole | null; fromNameOrFolder: boolean } {
  // Check parent folder hint first so generic child tokens like "Smile" or "Open" inside "Mouth/" work.
  let folderHint: IntermediateRole | null = null;
  for (let i = layer.folderPath.length - 1; i >= 0; i--) {
    const candidate = classifySingleSegment(layer.folderPath[i], null);
    if (candidate) {
      folderHint = candidate;
      break;
    }
  }

  const fromName = classifySingleSegment(layer.name, folderHint);
  if (fromName) {
    return { role: fromName, fromNameOrFolder: true };
  }

  if (folderHint) {
    return { role: folderHint, fromNameOrFolder: true };
  }

  return { role: null, fromNameOrFolder: false };
}

function resolvePairedRole(
  base: PairedBaseRole,
  side: 'l' | 'r' | null,
  bounds: RectNorm,
  refCenterX: number
): PartRole {
  const effectiveSide = side ?? (bounds.x + bounds.w * 0.5 < refCenterX ? 'l' : 'r');
  switch (base) {
    case 'eye':
      return effectiveSide === 'l' ? 'eye_l' : 'eye_r';
    case 'eye_pupil':
      return effectiveSide === 'l' ? 'eye_l_pupil' : 'eye_r_pupil';
    case 'arm':
      return effectiveSide === 'l' ? 'arm_l' : 'arm_r';
    case 'sidelock':
      return effectiveSide === 'l' ? 'sidelock_l' : 'sidelock_r';
    case 'twin_tail':
      return effectiveSide === 'l' ? 'twin_tail_l' : 'twin_tail_r';
  }
}

function isIntermediatePaired(role: IntermediateRole | null): role is PairedBaseRole {
  return (
    role === 'eye' ||
    role === 'eye_pupil' ||
    role === 'arm' ||
    role === 'sidelock' ||
    role === 'twin_tail'
  );
}

interface GeometryContext {
  charBox: RectNorm;
  headBox: RectNorm;
  refCenterX: number;
  headStackIdx: number | null;
  bodyStackIdx: number | null;
  aspect: number;
}

function classifyByGeometry(layer: RawImportedLayer, ctx: GeometryContext): PartRole {
  const b = normalizeBounds(layer.bounds);
  const cx = b.x + b.w * 0.5;
  const cy = b.y + b.h * 0.5;
  const area = b.w * b.h;
  const charArea = Math.max(0.01, ctx.charBox.w * ctx.charBox.h);

  const headTop = ctx.headBox.y;
  const headBottom = ctx.headBox.y + ctx.headBox.h;
  const headLeft = ctx.headBox.x;
  const headRight = ctx.headBox.x + ctx.headBox.w;

  const isBehindBody =
    ctx.bodyStackIdx !== null && layer.stackIndex < ctx.bodyStackIdx;
  const isBehindHead =
    ctx.headStackIdx !== null && layer.stackIndex < ctx.headStackIdx;

  // Behind body or behind head
  if (isBehindBody || (isBehindHead && cy < headBottom + ctx.charBox.h * 0.22)) {
    if (cy > headBottom + ctx.charBox.h * 0.16 && area > 0.015) {
      return 'skirt_back';
    }
    if (area > 0.015 || cy <= headBottom + ctx.charBox.h * 0.2) {
      return 'back_hair';
    }
  }

  // Inside head region
  const inHeadX = cx >= headLeft - 0.05 && cx <= headRight + 0.05;
  const inHeadY = cy >= headTop - 0.05 && cy <= headBottom + 0.04;
  if (inHeadX && inHeadY) {
    const isSmallFeature =
      area < 0.025 && b.w < ctx.headBox.w * 0.58 && b.h < ctx.headBox.h * 0.45;
    const relY = (cy - headTop) / Math.max(0.04, ctx.headBox.h);

    if (isSmallFeature) {
      if (relY < 0.36 && b.w * ctx.aspect > b.h * 1.25) {
        return 'eyebrows';
      }
      if (relY >= 0.28 && relY <= 0.66 && Math.abs(cx - ctx.refCenterX) > ctx.headBox.w * 0.08) {
        return cx < ctx.refCenterX ? 'eye_l' : 'eye_r';
      }
      if (relY > 0.60 && Math.abs(cx - ctx.refCenterX) < ctx.headBox.w * 0.26) {
        return 'mouth';
      }
      if (relY < 0.34) {
        return 'front_hair';
      }
    }

    if (relY < 0.40 && b.h < ctx.headBox.h * 0.72) {
      return 'front_hair';
    }
    if (area >= ctx.headBox.w * ctx.headBox.h * 0.28) {
      return 'head_base';
    }
  }

  // Above head / crown
  if (cy < headTop + ctx.headBox.h * 0.22) {
    return area < 0.028 ? 'accessory' : 'front_hair';
  }

  // Large torso
  if (area > charArea * 0.14 && cy >= headBottom - 0.04) {
    return 'body';
  }

  // Side arms
  if (
    cy >= headBottom - 0.02 &&
    cy <= headBottom + ctx.charBox.h * 0.48 &&
    Math.abs(cx - ctx.refCenterX) > ctx.headBox.w * 0.52 &&
    area < 0.14
  ) {
    return cx < ctx.refCenterX ? 'arm_l' : 'arm_r';
  }

  // Lower skirt
  if (cy > headBottom + ctx.charBox.h * 0.30 && area > 0.025) {
    return 'skirt_front';
  }

  return 'custom';
}

const EXPLICIT_SWITCH_TAG_RE =
  /\[(?:switch|var|variant)(?::([^\]]+))?\]/i;
const SWITCH_WORD_TOKENS = new Set([
  'switch',
  'var',
  'variant',
  'variants',
  'option',
  'options',
  'alt',
  'expression',
  'expressions',
]);
const SWITCH_PHRASES = ['bien the', 'tuy chon', 'bieu cam'];
const SWITCH_CJK = ['差分', '切替', 'バリエーション', '表情'];

function extractSwitchTagInfo(segment: string): { matched: boolean; cleanLabel: string } {
  const bracketMatch = segment.match(EXPLICIT_SWITCH_TAG_RE);
  if (bracketMatch) {
    const inlineGroup = bracketMatch[1]?.trim();
    const stripped = segment.replace(EXPLICIT_SWITCH_TAG_RE, '').trim();
    return {
      matched: true,
      cleanLabel: inlineGroup || stripped || 'switch',
    };
  }

  const norm = normalizeText(segment);
  const tokens = tokenize(norm);
  const spaced = tokens.join(' ');

  let matched = tokens.some((t) => SWITCH_WORD_TOKENS.has(t));
  if (!matched) {
    matched = SWITCH_PHRASES.some((p) => spaced.includes(p));
  }
  if (!matched) {
    matched = SWITCH_CJK.some((c) => segment.includes(c) || norm.includes(c));
  }

  if (!matched) {
    return { matched: false, cleanLabel: segment.trim() };
  }

  const cleaned = segment
    .replace(/\[(?:switch|var|variant)(?::[^\]]+)?\]/gi, '')
    .replace(/\b(?:switches|switch|variants?|options?|alt|expressions?)\b/gi, '')
    .replace(/差分|切替|バリエーション|表情/g, '')
    .replace(/^[\s_\-:]+|[\s_\-:]+$/g, '')
    .trim();

  return {
    matched: true,
    cleanLabel: cleaned || segment.trim(),
  };
}

function extractStemPrefix(name: string): string | null {
  const cleaned = name.replace(EXPLICIT_SWITCH_TAG_RE, '').trim();
  const norm = normalizeText(cleaned);
  const tokens = tokenize(norm);
  if (tokens.length < 2) return null;

  const stemTokens = tokens.slice(0, -1);
  const stem = stemTokens.join('_');
  if (stem.length < 2 || GENERIC_STEM_IGNORE.has(stem) || GENERIC_STEM_IGNORE.has(stemTokens[0])) {
    return null;
  }
  return stem;
}

interface WorkingItem {
  raw: RawImportedLayer;
  role: PartRole;
  isBackground: boolean;
  hiddenAsBackground: boolean;
  fromNameOrFolder: boolean;
  variantGroup?: string;
  visible: boolean;
}

function assignVariantGroups(items: WorkingItem[]): string[] {
  // Case 1: Explicit folder or layer naming tags
  const explicitBuckets = new Map<string, WorkingItem[]>();

  for (const item of items) {
    if (item.hiddenAsBackground || item.isBackground) continue;

    // Inspect ancestor folders for switch/variant tag (topmost tagged folder down to immediate folder)
    let matchedFolderGroup: string | null = null;
    for (let i = 0; i < item.raw.folderPath.length; i++) {
      const info = extractSwitchTagInfo(item.raw.folderPath[i]);
      if (info.matched) {
        if (i < item.raw.folderPath.length - 1) {
          // Preserve subfolder specificity (e.g. Expressions/Mouth vs Expressions/Eyes)
          const subClean = item.raw.folderPath
            .slice(i)
            .map((seg) => extractSwitchTagInfo(seg).cleanLabel)
            .filter(Boolean)
            .join(' / ');
          matchedFolderGroup = subClean || info.cleanLabel;
        } else {
          matchedFolderGroup = info.cleanLabel;
        }
        break;
      }
    }

    if (matchedFolderGroup) {
      const key = `folder:${matchedFolderGroup}::${item.raw.folderPath.join('/')}`;
      const list = explicitBuckets.get(key) ?? [];
      list.push(item);
      explicitBuckets.set(key, list);
      continue;
    }

    // Check layer name itself for explicit switch/variant tag
    const layerTag = extractSwitchTagInfo(item.raw.name);
    if (layerTag.matched) {
      const folderKey = item.raw.folderPath.join('/');
      const stem = extractStemPrefix(item.raw.name);
      const groupName = stem || layerTag.cleanLabel || `${item.role}_switch`;
      const key = `layer:${folderKey}::${groupName}`;
      const list = explicitBuckets.get(key) ?? [];
      list.push(item);
      explicitBuckets.set(key, list);
    }
  }

  for (const [key, groupItems] of explicitBuckets.entries()) {
    if (groupItems.length < 2) continue;
    // Guard: don't group structural multi-strand hair if all visible and only loosely matched
    const allHairVisible =
      groupItems.every((it) => STRUCTURAL_HAIR_ROLES.has(it.role) && it.raw.visible);
    if (allHairVisible && key.startsWith('layer:')) continue;

    const rawLabel = key.startsWith('folder:')
      ? key.slice('folder:'.length).split('::')[0]
      : key.slice('layer:'.length).split('::')[1];
    const groupName = rawLabel || 'variant';
    for (const it of groupItems) {
      it.variantGroup = groupName;
    }
  }

  // Case 2: Implicit mutually exclusive siblings within same folder and swappable role
  const folderRoleBuckets = new Map<string, WorkingItem[]>();
  for (const item of items) {
    if (item.variantGroup || item.hiddenAsBackground || item.isBackground) continue;
    if (!SWAPPABLE_VARIANT_ROLES.has(item.role)) continue;
    if (STRUCTURAL_HAIR_ROLES.has(item.role)) continue;

    const folderKey = item.raw.folderPath.join('\0');
    const bucketKey = `${folderKey}::${item.role}`;
    const list = folderRoleBuckets.get(bucketKey) ?? [];
    list.push(item);
    folderRoleBuckets.set(bucketKey, list);
  }

  for (const [bucketKey, siblings] of folderRoleBuckets.entries()) {
    if (siblings.length < 2) continue;

    const [folderKey, roleStr] = bucketKey.split('::');
    const parentFolder = folderKey ? folderKey.split('\0').pop() ?? '' : '';
    const hasMixedVisibility =
      siblings.some((s) => s.visible) && siblings.some((s) => !s.visible);

    // (a) Common stem prefix before _/-/space
    const stemMap = new Map<string, WorkingItem[]>();
    for (const s of siblings) {
      const stem = extractStemPrefix(s.raw.name);
      if (!stem) continue;
      const arr = stemMap.get(stem) ?? [];
      arr.push(s);
      stemMap.set(stem, arr);
    }

    for (const [stem, stemGroup] of stemMap.entries()) {
      if (stemGroup.length >= 2) {
        const groupName = parentFolder ? `${parentFolder}:${stem}` : stem;
        for (const it of stemGroup) {
          it.variantGroup = groupName;
        }
      }
    }

    // (b) Remaining ungrouped siblings in same folder with mixed visible/hidden states
    if (hasMixedVisibility) {
      const remaining = siblings.filter((s) => !s.variantGroup);
      const remMixed =
        remaining.length >= 2 &&
        remaining.some((s) => s.visible) &&
        remaining.some((s) => !s.visible);
      if (remMixed) {
        const groupName = parentFolder || `${roleStr}_variant`;
        for (const it of remaining) {
          it.variantGroup = groupName;
        }
      }
    }
  }

  // Enforce exclusive initial visibility per variantGroup
  const groupMembers = new Map<string, WorkingItem[]>();
  const orderedGroupNames: string[] = [];
  for (const item of items) {
    if (!item.variantGroup) continue;
    let arr = groupMembers.get(item.variantGroup);
    if (!arr) {
      arr = [];
      groupMembers.set(item.variantGroup, arr);
      orderedGroupNames.push(item.variantGroup);
    }
    arr.push(item);
  }

  for (const groupName of orderedGroupNames) {
    const members = groupMembers.get(groupName)!;
    let winnerIdx = members.findIndex((m) => m.visible);
    if (winnerIdx < 0) winnerIdx = 0;
    for (let i = 0; i < members.length; i++) {
      members[i].visible = i === winnerIdx;
    }
  }

  return orderedGroupNames;
}

function unionBounds(rects: RectNorm[]): RectNorm | null {
  if (rects.length === 0) return null;
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  return {
    x: clamp01(minX),
    y: clamp01(minY),
    w: Math.max(0.01, clamp01(maxX) - clamp01(minX)),
    h: Math.max(0.01, clamp01(maxY) - clamp01(minY)),
  };
}

function boundsCenter(b: RectNorm): Point2D {
  return { x: b.x + b.w * 0.5, y: b.y + b.h * 0.5 };
}

function pickPreferredItem(items: WorkingItem[], role: PartRole): WorkingItem | undefined {
  const matches = items.filter((it) => it.role === role && !it.hiddenAsBackground);
  return matches.find((it) => it.visible) ?? matches[0];
}

function buildLandmarks(items: WorkingItem[], charBox: RectNorm, headBox: RectNorm): AvatarLandmarks {
  const headBaseItems = items.filter((it) => it.role === 'head_base' && !it.hiddenAsBackground);
  const headUnion = unionBounds(headBaseItems.map((it) => normalizeBounds(it.raw.bounds)));

  const activeHeadBox = headUnion ?? headBox;
  const headCenter: Point2D = headUnion
    ? { x: headUnion.x + headUnion.w * 0.5, y: headUnion.y + headUnion.h * 0.48 }
    : {
        x: charBox.x + charBox.w * DEFAULT_LANDMARKS.headCenter.x,
        y: charBox.y + charBox.h * 0.24,
      };

  const faceRadius = {
    rx: Math.max(0.05, Math.min(0.35, activeHeadBox.w * 0.46)),
    ry: Math.max(0.06, Math.min(0.35, activeHeadBox.h * 0.46)),
  };

  const headPivot: Point2D = headUnion
    ? { x: headCenter.x, y: clamp01(headUnion.y + headUnion.h * 0.94) }
    : { x: headCenter.x, y: clamp01(activeHeadBox.y + activeHeadBox.h * 0.94) };

  const eyeLItem =
    pickPreferredItem(items, 'eye_l') ?? pickPreferredItem(items, 'eye_l_pupil');
  const eyeRItem =
    pickPreferredItem(items, 'eye_r') ?? pickPreferredItem(items, 'eye_r_pupil');

  const fallbackEyeW = Math.max(0.03, faceRadius.rx * 0.44);
  const fallbackEyeH = Math.max(0.02, faceRadius.ry * 0.26);
  const fallbackEyeY = headCenter.y - faceRadius.ry * 0.04;

  let leftEye: RectNorm;
  let rightEye: RectNorm;

  if (eyeLItem && eyeRItem) {
    const bl = normalizeBounds(eyeLItem.raw.bounds);
    const br = normalizeBounds(eyeRItem.raw.bounds);
    leftEye = { x: bl.x + bl.w * 0.5, y: bl.y + bl.h * 0.5, w: bl.w, h: bl.h };
    rightEye = { x: br.x + br.w * 0.5, y: br.y + br.h * 0.5, w: br.w, h: br.h };
  } else if (eyeLItem) {
    const bl = normalizeBounds(eyeLItem.raw.bounds);
    const lx = bl.x + bl.w * 0.5;
    leftEye = { x: lx, y: bl.y + bl.h * 0.5, w: bl.w, h: bl.h };
    rightEye = {
      x: clamp01(headCenter.x + (headCenter.x - lx)),
      y: leftEye.y,
      w: bl.w,
      h: bl.h,
    };
  } else if (eyeRItem) {
    const br = normalizeBounds(eyeRItem.raw.bounds);
    const rx = br.x + br.w * 0.5;
    rightEye = { x: rx, y: br.y + br.h * 0.5, w: br.w, h: br.h };
    leftEye = {
      x: clamp01(headCenter.x - (rx - headCenter.x)),
      y: rightEye.y,
      w: br.w,
      h: br.h,
    };
  } else {
    leftEye = {
      x: clamp01(headCenter.x - faceRadius.rx * 0.46),
      y: clamp01(fallbackEyeY),
      w: fallbackEyeW,
      h: fallbackEyeH,
    };
    rightEye = {
      x: clamp01(headCenter.x + faceRadius.rx * 0.46),
      y: clamp01(fallbackEyeY),
      w: fallbackEyeW,
      h: fallbackEyeH,
    };
  }

  const mouthItem =
    pickPreferredItem(items, 'mouth') ?? pickPreferredItem(items, 'mouth_open');
  const mouth: RectNorm = mouthItem
    ? (() => {
        const mb = normalizeBounds(mouthItem.raw.bounds);
        return { x: mb.x + mb.w * 0.5, y: mb.y + mb.h * 0.5, w: mb.w, h: mb.h };
      })()
    : {
        x: headCenter.x,
        y: clamp01(headCenter.y + faceRadius.ry * 0.55),
        w: Math.max(0.025, faceRadius.rx * 0.36),
        h: Math.max(0.015, faceRadius.ry * 0.16),
      };

  const browItems = items.filter((it) => it.role === 'eyebrows' && !it.hiddenAsBackground);
  let leftBrow = {
    x: leftEye.x,
    y: clamp01(leftEye.y - Math.max(leftEye.h * 0.85, faceRadius.ry * 0.22)),
    w: Math.max(0.03, leftEye.w * 0.95),
  };
  let rightBrow = {
    x: rightEye.x,
    y: clamp01(rightEye.y - Math.max(rightEye.h * 0.85, faceRadius.ry * 0.22)),
    w: Math.max(0.03, rightEye.w * 0.95),
  };

  if (browItems.length >= 2) {
    const sorted = [...browItems].sort(
      (a, b) =>
        a.raw.bounds.x + a.raw.bounds.w * 0.5 - (b.raw.bounds.x + b.raw.bounds.w * 0.5)
    );
    const lb = normalizeBounds(sorted[0].raw.bounds);
    const rb = normalizeBounds(sorted[sorted.length - 1].raw.bounds);
    leftBrow = { x: lb.x + lb.w * 0.5, y: lb.y + lb.h * 0.5, w: lb.w };
    rightBrow = { x: rb.x + rb.w * 0.5, y: rb.y + rb.h * 0.5, w: rb.w };
  } else if (browItems.length === 1) {
    const bb = normalizeBounds(browItems[0].raw.bounds);
    const browCy = bb.y + bb.h * 0.5;
    if (bb.w > faceRadius.rx * 0.65) {
      leftBrow = { x: leftEye.x, y: browCy, w: Math.max(0.03, leftEye.w * 0.95) };
      rightBrow = { x: rightEye.x, y: browCy, w: Math.max(0.03, rightEye.w * 0.95) };
    } else {
      const browCx = bb.x + bb.w * 0.5;
      if (browCx < headCenter.x) {
        leftBrow = { x: browCx, y: browCy, w: bb.w };
      } else {
        rightBrow = { x: browCx, y: browCy, w: bb.w };
      }
    }
  }

  const cheekY = clamp01(leftEye.y + (mouth.y - leftEye.y) * 0.52);
  const leftCheek: Point2D = {
    x: clamp01(headCenter.x - faceRadius.rx * 0.54),
    y: cheekY,
  };
  const rightCheek: Point2D = {
    x: clamp01(headCenter.x + faceRadius.rx * 0.54),
    y: clamp01(rightEye.y + (mouth.y - rightEye.y) * 0.52),
  };

  const bodyItem = pickPreferredItem(items, 'body');
  const bodyBox = bodyItem ? normalizeBounds(bodyItem.raw.bounds) : null;
  const bustCenter: RectNorm = bodyBox
    ? {
        x: bodyBox.x + bodyBox.w * 0.5,
        y: clamp01(bodyBox.y + bodyBox.h * 0.34),
        w: Math.min(0.46, bodyBox.w * 0.65),
        h: Math.min(0.32, bodyBox.h * 0.35),
      }
    : {
        x: headCenter.x,
        y: clamp01(headPivot.y + charBox.h * 0.18),
        w: Math.max(0.14, faceRadius.rx * 1.9),
        h: Math.max(0.1, charBox.h * 0.18),
      };

  const lowerBodyItem =
    pickPreferredItem(items, 'skirt_front') ??
    pickPreferredItem(items, 'skirt_back');
  const lowerBodyBox = lowerBodyItem ? normalizeBounds(lowerBodyItem.raw.bounds) : null;

  const waistPivot: Point2D = lowerBodyBox
    ? {
        x: lowerBodyBox.x + lowerBodyBox.w * 0.5,
        y: clamp01(lowerBodyBox.y + Math.min(0.045, lowerBodyBox.h * 0.14)),
      }
    : bodyBox
      ? {
          x: bodyBox.x + bodyBox.w * 0.5,
          y: clamp01(bustCenter.y + (bodyBox.y + bodyBox.h - bustCenter.y) * 0.44),
        }
      : {
          x: headCenter.x,
          y: clamp01(headPivot.y + charBox.h * 0.36),
        };

  const sideHairL =
    pickPreferredItem(items, 'twin_tail_l') ?? pickPreferredItem(items, 'sidelock_l');
  const sideHairR =
    pickPreferredItem(items, 'twin_tail_r') ?? pickPreferredItem(items, 'sidelock_r');
  const frontHairItem = pickPreferredItem(items, 'front_hair');

  const hairRootL: Point2D = sideHairL
    ? (() => {
        const b = normalizeBounds(sideHairL.raw.bounds);
        return { x: b.x + b.w * 0.58, y: b.y + b.h * 0.08 };
      })()
    : {
        x: clamp01(headCenter.x - faceRadius.rx * 1.05),
        y: clamp01(headCenter.y - faceRadius.ry * 0.65),
      };

  const hairRootR: Point2D = sideHairR
    ? (() => {
        const b = normalizeBounds(sideHairR.raw.bounds);
        return { x: b.x + b.w * 0.42, y: b.y + b.h * 0.08 };
      })()
    : {
        x: clamp01(headCenter.x + faceRadius.rx * 1.05),
        y: clamp01(headCenter.y - faceRadius.ry * 0.65),
      };

  const bangsRoot: Point2D = frontHairItem
    ? (() => {
        const b = normalizeBounds(frontHairItem.raw.bounds);
        return { x: b.x + b.w * 0.5, y: b.y + b.h * 0.08 };
      })()
    : {
        x: headCenter.x,
        y: clamp01(Math.max(0.03, headCenter.y - faceRadius.ry * 0.85)),
      };

  return {
    headPivot,
    headCenter,
    faceRadius,
    leftEye,
    rightEye,
    mouth,
    leftBrow,
    rightBrow,
    leftCheek,
    rightCheek,
    bustCenter,
    hairRootL,
    hairRootR,
    bangsRoot,
    waistPivot,
  };
}

function getPhysicsGroup(role: PartRole): RigPart['physicsGroup'] {
  switch (role) {
    case 'back_hair':
    case 'twin_tail_l':
    case 'twin_tail_r':
    case 'skirt_back':
    case 'skirt_front':
      return 'hair_long';
    case 'front_hair':
    case 'sidelock_l':
    case 'sidelock_r':
      return 'hair_front';
    case 'arm_l':
      return 'arm_l';
    case 'arm_r':
      return 'arm_r';
    case 'accessory':
      return 'accessory';
    case 'body':
      return 'bust';
    default:
      return 'none';
  }
}

function getAnchorSide(role: PartRole): RigPart['anchorSide'] {
  switch (role) {
    case 'back_hair':
    case 'front_hair':
    case 'twin_tail_l':
    case 'twin_tail_r':
    case 'sidelock_l':
    case 'sidelock_r':
    case 'skirt_front':
    case 'skirt_back':
    case 'accessory':
      return 'top';
    case 'arm_l':
    case 'arm_r':
      return 'inner';
    default:
      return 'center';
  }
}

function computePivot(role: PartRole, bounds: RectNorm, lm: AvatarLandmarks): Point2D {
  switch (role) {
    case 'back_hair':
    case 'front_hair':
    case 'skirt_front':
    case 'skirt_back':
      return { x: bounds.x + bounds.w * 0.5, y: bounds.y + bounds.h * 0.08 };
    case 'twin_tail_l':
    case 'sidelock_l':
      return { x: bounds.x + bounds.w * 0.65, y: bounds.y + bounds.h * 0.08 };
    case 'twin_tail_r':
    case 'sidelock_r':
      return { x: bounds.x + bounds.w * 0.35, y: bounds.y + bounds.h * 0.08 };
    case 'arm_l':
      return { x: bounds.x + bounds.w * 0.85, y: bounds.y + bounds.h * 0.12 };
    case 'arm_r':
      return { x: bounds.x + bounds.w * 0.15, y: bounds.y + bounds.h * 0.12 };
    case 'head_base':
    case 'body':
      return lm.headPivot;
    default:
      return boundsCenter(bounds);
  }
}

function computeMeshDensity(role: PartRole, bounds: RectNorm): { cols: number; rows: number } {
  const area = bounds.w * bounds.h;
  if (
    role === 'body' ||
    role === 'back_hair' ||
    role === 'skirt_front' ||
    role === 'skirt_back' ||
    area > 0.2
  ) {
    return { cols: 18, rows: 20 };
  }
  if (
    role === 'head_base' ||
    role === 'front_hair' ||
    role === 'twin_tail_l' ||
    role === 'twin_tail_r' ||
    role === 'sidelock_l' ||
    role === 'sidelock_r' ||
    role === 'arm_l' ||
    role === 'arm_r' ||
    area > 0.06
  ) {
    return { cols: 16, rows: 18 };
  }
  return { cols: 14, rows: 14 };
}

function makeDeterministicId(name: string, role: PartRole, stackIndex: number, used: Set<string>): string {
  const ascii = normalizeText(name)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const baseSlug = ascii.length >= 2 ? ascii.slice(0, 28) : role;
  let candidate = `${baseSlug}_${stackIndex}`;
  let suffix = 1;
  while (used.has(candidate)) {
    candidate = `${baseSlug}_${stackIndex}_${suffix}`;
    suffix++;
  }
  used.add(candidate);
  return candidate;
}

/**
 * Classifies imported PSD or PNG-folder layers across EN/VI/JA/ZH names + geometry fallback,
 * auto-detects variant/switch groups, computes pixel-bound landmarks, and builds `RigPart[]`.
 */
export function classifyAndAssembleLayers(
  rawLayers: RawImportedLayer[],
  sourceKind: 'psd' | 'png-folder',
  canvasWidth: number,
  canvasHeight: number
): ClassifiedLayerResult {
  const aspect = canvasHeight > 0 && canvasWidth > 0 ? canvasWidth / canvasHeight : 1;

  // Pass 1: name/folder classification & background check
  let hiddenBackgroundCount = 0;
  const pass1 = rawLayers.map((raw) => {
    const b = normalizeBounds(raw.bounds);
    const isBg = isBackgroundLayerName(raw.name, raw.folderPath);
    const coversLarge = b.w * b.h > 0.7 || raw.pixelCoverage > 0.7;
    const hiddenAsBackground = isBg && coversLarge;
    if (hiddenAsBackground) {
      hiddenBackgroundCount++;
    }

    const { role: intermediateRole, fromNameOrFolder } = isBg
      ? { role: 'custom' as IntermediateRole, fromNameOrFolder: true }
      : classifyByNameAndFolder(raw);

    return {
      raw: { ...raw, bounds: b },
      isBg,
      hiddenAsBackground,
      intermediateRole,
      fromNameOrFolder,
    };
  });

  // Compute character union bbox & head_base bbox from non-background layers
  const fgRects = pass1.filter((p) => !p.isBg).map((p) => p.raw.bounds);
  const charBox: RectNorm =
    unionBounds(fgRects) ?? { x: 0.25, y: 0.08, w: 0.5, h: 0.84 };

  const headCandidates = pass1.filter(
    (p) => !p.isBg && p.intermediateRole === 'head_base'
  );
  const bodyCandidates = pass1.filter(
    (p) => !p.isBg && p.intermediateRole === 'body'
  );

  const detectedHeadBox = unionBounds(headCandidates.map((p) => p.raw.bounds));
  const headBox: RectNorm = detectedHeadBox ?? {
    x: charBox.x + charBox.w * 0.28,
    y: charBox.y + charBox.h * 0.02,
    w: charBox.w * 0.44,
    h: charBox.h * 0.35,
  };
  const refCenterX = headBox.x + headBox.w * 0.5;

  const headStackIdx =
    headCandidates.length > 0
      ? Math.max(...headCandidates.map((p) => p.raw.stackIndex))
      : null;
  const bodyStackIdx =
    bodyCandidates.length > 0
      ? Math.min(...bodyCandidates.map((p) => p.raw.stackIndex))
      : null;

  const geoCtx: GeometryContext = {
    charBox,
    headBox,
    refCenterX,
    headStackIdx,
    bodyStackIdx,
    aspect,
  };

  // Pass 2: resolve paired roles, generic_hair, and geometry fallback
  let namedCount = 0;
  let geometryFallbackCount = 0;

  const items: WorkingItem[] = pass1.map((entry) => {
    let finalRole: PartRole;
    if (entry.intermediateRole === 'generic_hair') {
      const cy = entry.raw.bounds.y + entry.raw.bounds.h * 0.5;
      const behindBody =
        bodyStackIdx !== null && entry.raw.stackIndex < bodyStackIdx;
      const behindHead =
        headStackIdx !== null && entry.raw.stackIndex < headStackIdx;
      if (behindBody || behindHead) {
        finalRole = 'back_hair';
      } else if (cy < headBox.y + headBox.h * 0.55) {
        finalRole = 'front_hair';
      } else {
        finalRole = 'back_hair';
      }
      namedCount++;
    } else if (isIntermediatePaired(entry.intermediateRole)) {
      const side = detectSide(entry.raw.name, entry.raw.folderPath);
      finalRole = resolvePairedRole(
        entry.intermediateRole,
        side,
        entry.raw.bounds,
        refCenterX
      );
      namedCount++;
    } else if (entry.intermediateRole !== null) {
      finalRole = entry.intermediateRole;
      if (!entry.isBg) namedCount++;
    } else {
      finalRole = classifyByGeometry(entry.raw, geoCtx);
      geometryFallbackCount++;
    }

    return {
      raw: entry.raw,
      role: finalRole,
      isBackground: entry.isBg,
      hiddenAsBackground: entry.hiddenAsBackground,
      fromNameOrFolder: entry.fromNameOrFolder,
      visible: entry.hiddenAsBackground ? false : entry.raw.visible,
    };
  });

  // Sort by stackIndex ascending so variant winner selection & zIndex follow PSD stack order
  items.sort((a, b) => a.raw.stackIndex - b.raw.stackIndex);

  // Pass 3: Variant / switch group auto-detection & exclusive initial visibility
  const variantGroups = assignVariantGroups(items);

  // Pass 4: Build AvatarLandmarks from actual classified part bounds
  const landmarks = buildLandmarks(items, charBox, headBox);

  // Pass 5: Assemble RigPart[]
  const usedIds = new Set<string>();
  const parts: RigPart[] = items.map((item) => {
    const meta = PART_ROLE_META[item.role];
    const bounds = item.raw.bounds;
    const { cols, rows } = computeMeshDensity(item.role, bounds);

    const part: RigPart = {
      id: makeDeterministicId(item.raw.name, item.role, item.raw.stackIndex, usedIds),
      name: item.raw.name.trim() || meta.label,
      role: item.role,
      imageUrl: item.raw.imageUrl,
      zIndex: (item.raw.stackIndex + 1) * 10,
      visible: item.visible,
      opacity: Number.isFinite(item.raw.opacity) ? clamp01(item.raw.opacity) : 1,
      depth: meta.defaultDepth,
      pivot: computePivot(item.role, bounds, landmarks),
      bounds,
      meshCols: cols,
      meshRows: rows,
      physicsWeight: meta.defaultPhysics,
      followHead: meta.defaultFollowHead,
      physicsGroup: getPhysicsGroup(item.role),
      anchorSide: getAnchorSide(item.role),
      source: sourceKind,
      sourceLayerKey: item.raw.sourceLayerKey,
      ...(item.raw.alignmentWarning ? { alignmentWarning: item.raw.alignmentWarning } : {}),
      ...(item.variantGroup ? { variantGroup: item.variantGroup } : {}),
    };

    return part;
  });

  return {
    parts,
    landmarks,
    variantGroups,
    stats: {
      namedCount,
      geometryFallbackCount,
      variantGroupCount: variantGroups.length,
      hiddenBackgroundCount,
    },
  };
}
