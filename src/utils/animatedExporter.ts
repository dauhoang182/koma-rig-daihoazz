import type { AvatarModel, StageBackground } from '../types/rig';
import type { CameraTransform } from '../engine/live2dRenderer';
import {
  createStyledBackdropCanvas,
  resolveOfflineLayout,
  runSeamlessLoopWarmUp,
  type RecordingFramingMode,
} from './stageRecorder';

export interface AnimatedExportOptions {
  format: 'gif' | 'webp';
  transparent: boolean;
  fps?: number;
  maxDimension?: number;
  quality?: number;
  durationSec: number;
  framing?: RecordingFramingMode;
  seamlessLoop?: boolean;
  renderAtTime: (timeSec: number, dt: number) => void;
  resetBeforeRender?: () => void;
  onProgress?: (frame: number, total: number) => void;
}

export interface AnimatedExportResult {
  blob: Blob;
  ext: 'gif' | 'webp';
  mimeType: string;
  frameCount: number;
  width: number;
  height: number;
}

class ByteWriter {
  private buf: Uint8Array<ArrayBuffer>;
  private len = 0;

  constructor(initialCapacity = 65536) {
    this.buf = new Uint8Array(new ArrayBuffer(initialCapacity));
  }

  private ensure(extra: number): void {
    const needed = this.len + extra;
    if (needed <= this.buf.length) return;
    let nextCap = this.buf.length * 2;
    while (nextCap < needed) nextCap *= 2;
    const next = new Uint8Array(new ArrayBuffer(nextCap));
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }

  writeByte(b: number): void {
    this.ensure(1);
    this.buf[this.len++] = b & 0xff;
  }

  writeUint16LE(v: number): void {
    this.ensure(2);
    this.buf[this.len++] = v & 0xff;
    this.buf[this.len++] = (v >>> 8) & 0xff;
  }

  writeUint24LE(v: number): void {
    this.ensure(3);
    this.buf[this.len++] = v & 0xff;
    this.buf[this.len++] = (v >>> 8) & 0xff;
    this.buf[this.len++] = (v >>> 16) & 0xff;
  }

  writeUint32LE(v: number): void {
    this.ensure(4);
    this.buf[this.len++] = v & 0xff;
    this.buf[this.len++] = (v >>> 8) & 0xff;
    this.buf[this.len++] = (v >>> 16) & 0xff;
    this.buf[this.len++] = (v >>> 24) & 0xff;
  }

  writeAscii(str: string): void {
    this.ensure(str.length);
    for (let i = 0; i < str.length; i++) {
      this.buf[this.len++] = str.charCodeAt(i) & 0xff;
    }
  }

  writeBytes(data: Uint8Array): void {
    this.ensure(data.length);
    this.buf.set(data, this.len);
    this.len += data.length;
  }

  patchUint32LE(offset: number, v: number): void {
    this.buf[offset] = v & 0xff;
    this.buf[offset + 1] = (v >>> 8) & 0xff;
    this.buf[offset + 2] = (v >>> 16) & 0xff;
    this.buf[offset + 3] = (v >>> 24) & 0xff;
  }

  toUint8Array(): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(new ArrayBuffer(this.len));
    out.set(this.buf.subarray(0, this.len));
    return out;
  }
}

interface ParsedWebpFrame {
  alph: Uint8Array | null;
  imageFourCC: 'VP8 ' | 'VP8L';
  imageData: Uint8Array;
  hasAlphaFlag: boolean;
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

function parseSingleWebpFrame(bytes: Uint8Array): ParsedWebpFrame {
  if (bytes.length < 12 || readFourCC(bytes, 0) !== 'RIFF' || readFourCC(bytes, 8) !== 'WEBP') {
    throw new Error('Dữ liệu khung hình WebP không hợp lệ.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let alph: Uint8Array | null = null;
  let imageFourCC: 'VP8 ' | 'VP8L' | null = null;
  let imageData: Uint8Array | null = null;
  let hasAlphaFlag = false;

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const fourCC = readFourCC(bytes, offset);
    const size = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    const dataEnd = Math.min(bytes.length, dataStart + size);

    if (fourCC === 'VP8X' && size >= 1 && dataStart < bytes.length) {
      if ((bytes[dataStart] & 0x10) !== 0) hasAlphaFlag = true;
    } else if (fourCC === 'ALPH') {
      alph = bytes.subarray(dataStart, dataEnd);
      hasAlphaFlag = true;
    } else if (fourCC === 'VP8 ' || fourCC === 'VP8L') {
      imageFourCC = fourCC;
      imageData = bytes.subarray(dataStart, dataEnd);
      if (fourCC === 'VP8L' && size >= 5 && (bytes[dataStart + 4] & 0x10) !== 0) {
        hasAlphaFlag = true;
      }
    }

    offset = dataStart + size + (size & 1);
  }

  if (!imageFourCC || !imageData) {
    throw new Error('Không tìm thấy luồng ảnh VP8/VP8L trong khung WebP.');
  }

  return { alph, imageFourCC, imageData, hasAlphaFlag };
}

function muxAnimatedWebp(
  frames: ParsedWebpFrame[],
  width: number,
  height: number,
  durationMs: number,
  transparent: boolean
): Uint8Array<ArrayBuffer> {
  const w = new ByteWriter(Math.max(65536, frames.length * 16384));
  const hasAlpha = transparent || frames.some((f) => f.hasAlphaFlag || f.alph !== null);
  const vp8xFlags = 0x02 | (hasAlpha ? 0x10 : 0x00);

  // RIFF header
  w.writeAscii('RIFF');
  w.writeUint32LE(0); // patched at end
  w.writeAscii('WEBP');

  // VP8X chunk (10 bytes payload)
  w.writeAscii('VP8X');
  w.writeUint32LE(10);
  w.writeByte(vp8xFlags);
  w.writeUint24LE(0);
  w.writeUint24LE(width - 1);
  w.writeUint24LE(height - 1);

  // ANIM chunk (6 bytes payload)
  w.writeAscii('ANIM');
  w.writeUint32LE(6);
  w.writeUint32LE(0x00000000); // BGRA canvas clear color
  w.writeUint16LE(0); // 0 = infinite loop

  for (const frame of frames) {
    const alphChunkBytes = frame.alph ? 8 + frame.alph.length + (frame.alph.length & 1) : 0;
    const imgChunkBytes = 8 + frame.imageData.length + (frame.imageData.length & 1);
    const anmfPayloadSize = 16 + alphChunkBytes + imgChunkBytes;

    w.writeAscii('ANMF');
    w.writeUint32LE(anmfPayloadSize);
    w.writeUint24LE(0); // X = 0
    w.writeUint24LE(0); // Y = 0
    w.writeUint24LE(width - 1);
    w.writeUint24LE(height - 1);
    w.writeUint24LE(durationMs);
    w.writeByte(0x03); // dispose to background (bit 0) + no alpha blending (bit 1)

    if (frame.alph) {
      w.writeAscii('ALPH');
      w.writeUint32LE(frame.alph.length);
      w.writeBytes(frame.alph);
      if (frame.alph.length & 1) w.writeByte(0);
    }

    w.writeAscii(frame.imageFourCC);
    w.writeUint32LE(frame.imageData.length);
    w.writeBytes(frame.imageData);
    if (frame.imageData.length & 1) w.writeByte(0);

    if (anmfPayloadSize & 1) w.writeByte(0);
  }

  const out = w.toUint8Array();
  const riffSize = out.length - 8;
  out[4] = riffSize & 0xff;
  out[5] = (riffSize >>> 8) & 0xff;
  out[6] = (riffSize >>> 16) & 0xff;
  out[7] = (riffSize >>> 24) & 0xff;
  return out;
}

const BAYER_2X2 = [-0.375, 0.125, 0.375, -0.125];
const NEUTRAL_GRAYS: ReadonlyArray<{ idx: number; v: number }> = [
  { idx: 252, v: 38 },
  { idx: 253, v: 128 },
  { idx: 254, v: 224 },
];

function buildGifColorTable(transparent: boolean): Uint8Array {
  const table = new Uint8Array(256 * 3);
  let p = 0;
  for (let ri = 0; ri < 6; ri++) {
    const r = Math.round((ri * 255) / 5);
    for (let gi = 0; gi < 7; gi++) {
      const g = Math.round((gi * 255) / 6);
      for (let bi = 0; bi < 6; bi++) {
        const b = Math.round((bi * 255) / 5);
        table[p++] = r;
        table[p++] = g;
        table[p++] = b;
      }
    }
  }
  for (const gray of NEUTRAL_GRAYS) {
    table[p++] = gray.v;
    table[p++] = gray.v;
    table[p++] = gray.v;
  }
  const last = transparent ? 0 : 242;
  table[p++] = last;
  table[p++] = last;
  table[p++] = last;
  return table;
}

function quantizeRgbaToGifIndices(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  transparent: boolean,
  out: Uint8Array
): void {
  const rStep = 51;
  const gStep = 42.5;
  const bStep = 51;

  for (let y = 0; y < height; y++) {
    const rowPix = y * width;
    const by = (y & 1) << 1;
    for (let x = 0; x < width; x++) {
      const p = rowPix + x;
      const off = p << 2;
      const a = rgba[off + 3];
      if (transparent && a < 96) {
        out[p] = 255;
        continue;
      }

      const r = rgba[off];
      const g = rgba[off + 1];
      const b = rgba[off + 2];

      const dither = BAYER_2X2[by | (x & 1)];
      const rD = Math.max(0, Math.min(255, r + dither * rStep));
      const gD = Math.max(0, Math.min(255, g + dither * gStep));
      const bD = Math.max(0, Math.min(255, b + dither * bStep));

      const ri = Math.round((rD * 5) / 255);
      const gi = Math.round((gD * 6) / 255);
      const bi = Math.round((bD * 5) / 255);
      let bestIdx = (ri * 7 + gi) * 6 + bi;

      // Snap near-neutral grays to dedicated neutral ramp when closer than cube color
      const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
      const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
      if (maxC - minC <= 12) {
        const cr = (ri * 255) / 5;
        const cg = (gi * 255) / 6;
        const cb = (bi * 255) / 5;
        let bestDist = (r - cr) * (r - cr) + (g - cg) * (g - cg) + (b - cb) * (b - cb);
        for (const gray of NEUTRAL_GRAYS) {
          const dr = r - gray.v;
          const dg = g - gray.v;
          const db = b - gray.v;
          const dist = dr * dr + dg * dg + db * db;
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = gray.idx;
          }
        }
      }

      out[p] = bestIdx;
    }
  }
}

const LZW_HASH_SIZE = 16381;

function writeGifLzwFrameData(
  writer: ByteWriter,
  pixels: Uint8Array,
  hashKey: Int32Array,
  hashVal: Int16Array,
  subBlock: Uint8Array
): void {
  const minCodeSize = 8;
  const clearCode = 1 << minCodeSize; // 256
  const eoiCode = clearCode + 1; // 257

  writer.writeByte(minCodeSize);
  if (pixels.length === 0) {
    writer.writeByte(0);
    return;
  }

  hashKey.fill(-1);
  let nextCode = eoiCode + 1; // 258
  let codeSize = minCodeSize + 1; // 9
  let bitBuf = 0;
  let bitCount = 0;
  let subLen = 0;

  const flushSubBlock = () => {
    if (subLen === 0) return;
    writer.writeByte(subLen);
    writer.writeBytes(subBlock.subarray(0, subLen));
    subLen = 0;
  };

  const emitCode = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      subBlock[subLen++] = bitBuf & 0xff;
      bitBuf >>>= 8;
      bitCount -= 8;
      if (subLen === 255) flushSubBlock();
    }
  };

  emitCode(clearCode);
  let prefix = pixels[0];

  for (let i = 1; i < pixels.length; i++) {
    const c = pixels[i];
    const key = (prefix << 8) | c;
    let slot = ((prefix << 5) ^ c) % LZW_HASH_SIZE;

    let found = -1;
    while (true) {
      const existing = hashKey[slot];
      if (existing === -1) break;
      if (existing === key) {
        found = hashVal[slot];
        break;
      }
      slot++;
      if (slot >= LZW_HASH_SIZE) slot = 0;
    }

    if (found !== -1) {
      prefix = found;
      continue;
    }

    emitCode(prefix);

    if (nextCode < 4096) {
      hashKey[slot] = key;
      hashVal[slot] = nextCode;
      nextCode++;
      if (nextCode === 1 << codeSize && codeSize < 12) {
        codeSize++;
      }
    } else {
      emitCode(clearCode);
      hashKey.fill(-1);
      nextCode = eoiCode + 1;
      codeSize = minCodeSize + 1;
    }

    prefix = c;
  }

  emitCode(prefix);
  emitCode(eoiCode);

  if (bitCount > 0) {
    subBlock[subLen++] = bitBuf & 0xff;
    if (subLen === 255) flushSubBlock();
  }
  flushSubBlock();
  writer.writeByte(0); // block terminator
}

/**
 * Exports a lightweight Animated GIF or Animated WebP directly in the browser
 * with optional transparent background, downscaled framing, and seamless physics loop warm-up.
 */
export async function exportAnimatedClip(
  webglCanvas: HTMLCanvasElement,
  model: AvatarModel,
  camera: CameraTransform,
  background: StageBackground,
  options: AnimatedExportOptions
): Promise<AnimatedExportResult> {
  const fps = Math.max(8, Math.min(30, Math.round(options.fps ?? 15)));
  const maxDim = Math.max(240, Math.min(1080, Math.round(options.maxDimension ?? 540)));
  const maxEven = Math.max(2, Math.floor(maxDim / 2) * 2);
  const quality = Math.max(0.5, Math.min(0.95, options.quality ?? 0.82));
  const dt = 1 / fps;
  const totalFrames = Math.max(1, Math.round(options.durationSec * fps));

  const layout = resolveOfflineLayout(
    webglCanvas,
    model,
    camera,
    options.framing,
    options.durationSec,
    options.renderAtTime,
    options.resetBeforeRender
  );

  const scale = Math.min(1, maxEven / Math.max(layout.outW, layout.outH));
  const outW = Math.max(2, Math.min(maxEven, Math.round((layout.outW * scale) / 2) * 2));
  const outH = Math.max(2, Math.min(maxEven, Math.round((layout.outH * scale) / 2) * 2));

  if (options.seamlessLoop) {
    runSeamlessLoopWarmUp(options.durationSec, fps, options.renderAtTime, options.resetBeforeRender);
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext(
    '2d',
    options.format === 'gif' ? { willReadFrequently: true } : undefined
  );
  if (!ctx) throw new Error('Unable to initialize animated export canvas');

  const backdrop = options.transparent
    ? null
    : createStyledBackdropCanvas(outW, outH, background);

  const drawFrameAt = (frameIndex: number) => {
    const t = Math.min(options.durationSec, frameIndex * dt);
    options.renderAtTime(t, dt);
    ctx.clearRect(0, 0, outW, outH);
    if (backdrop) ctx.drawImage(backdrop, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      webglCanvas,
      layout.crop.sx,
      layout.crop.sy,
      layout.crop.sw,
      layout.crop.sh,
      0,
      0,
      outW,
      outH
    );
  };

  if (options.format === 'webp') {
    const frames: ParsedWebpFrame[] = [];
    const durationMs = Math.max(10, Math.round(1000 / fps));

    for (let i = 0; i < totalFrames; i++) {
      drawFrameAt(i);
      const frameBlob = await new Promise<Blob>((resolve, reject) => {
        outCanvas.toBlob(
          (b) =>
            b
              ? resolve(b)
              : reject(
                  new Error(
                    'Trình duyệt hiện tại không hỗ trợ mã hóa Animated WebP. Vui lòng chọn GIF hoặc dùng Chrome / Edge.'
                  )
                ),
          'image/webp',
          quality
        );
      });
      if (frameBlob.type !== 'image/webp') {
        throw new Error(
          'Trình duyệt hiện tại không hỗ trợ mã hóa image/webp. Vui lòng chọn GIF hoặc sử dụng Chrome / Edge.'
        );
      }
      const bytes = new Uint8Array(await frameBlob.arrayBuffer());
      frames.push(parseSingleWebpFrame(bytes));
      options.onProgress?.(i + 1, totalFrames);

      if (i % 4 === 3) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    const webpBytes = muxAnimatedWebp(frames, outW, outH, durationMs, options.transparent);
    return {
      blob: new Blob([webpBytes], { type: 'image/webp' }),
      ext: 'webp',
      mimeType: 'image/webp',
      frameCount: totalFrames,
      width: outW,
      height: outH,
    };
  }

  // Pure-TS GIF89a encoder
  const gif = new ByteWriter(Math.max(65536, totalFrames * 24576));
  gif.writeAscii('GIF89a');

  // Logical Screen Descriptor
  gif.writeUint16LE(outW);
  gif.writeUint16LE(outH);
  gif.writeByte(0xf7); // GCT flag=1, color res=7 (8-bit), sort=0, GCT size=7 (256 colors)
  gif.writeByte(options.transparent ? 255 : 0);
  gif.writeByte(0); // pixel aspect ratio

  // Global Color Table (256 * 3 bytes)
  gif.writeBytes(buildGifColorTable(options.transparent));

  // NETSCAPE2.0 Application Extension (infinite loop)
  gif.writeByte(0x21);
  gif.writeByte(0xff);
  gif.writeByte(0x0b);
  gif.writeAscii('NETSCAPE2.0');
  gif.writeByte(0x03);
  gif.writeByte(0x01);
  gif.writeUint16LE(0); // loop forever
  gif.writeByte(0x00);

  const indexedPixels = new Uint8Array(outW * outH);
  const hashKey = new Int32Array(LZW_HASH_SIZE);
  const hashVal = new Int16Array(LZW_HASH_SIZE);
  const subBlock = new Uint8Array(255);
  const gcePacked = options.transparent ? 0x09 : 0x04;
  const transparentIdx = options.transparent ? 255 : 0;

  for (let i = 0; i < totalFrames; i++) {
    drawFrameAt(i);
    const imgData = ctx.getImageData(0, 0, outW, outH).data;
    quantizeRgbaToGifIndices(imgData, outW, outH, options.transparent, indexedPixels);

    const delayCs = Math.max(
      2,
      Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps)
    );

    // Graphic Control Extension
    gif.writeByte(0x21);
    gif.writeByte(0xf9);
    gif.writeByte(0x04);
    gif.writeByte(gcePacked);
    gif.writeUint16LE(delayCs);
    gif.writeByte(transparentIdx);
    gif.writeByte(0x00);

    // Image Descriptor
    gif.writeByte(0x2c);
    gif.writeUint16LE(0);
    gif.writeUint16LE(0);
    gif.writeUint16LE(outW);
    gif.writeUint16LE(outH);
    gif.writeByte(0x00);

    // LZW Image Data
    writeGifLzwFrameData(gif, indexedPixels, hashKey, hashVal, subBlock);

    options.onProgress?.(i + 1, totalFrames);
    if (i % 4 === 3) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  gif.writeByte(0x3b); // GIF Trailer
  const gifBytes = gif.toUint8Array();

  return {
    blob: new Blob([gifBytes], { type: 'image/gif' }),
    ext: 'gif',
    mimeType: 'image/gif',
    frameCount: totalFrames,
    width: outW,
    height: outH,
  };
}
