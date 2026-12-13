export type FfmpegFormat = 'prores4444' | 'mp4-h264';

export interface FfmpegStatus {
  available: boolean;
  version: string | null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    parts.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  return btoa(parts.join(''));
}

export async function checkFfmpegStatus(): Promise<FfmpegStatus> {
  try {
    const res = await fetch('/api/ffmpeg/status');
    if (!res.ok) {
      return { available: false, version: null };
    }
    const data = (await res.json()) as Partial<FfmpegStatus>;
    return {
      available: Boolean(data?.available),
      version: typeof data?.version === 'string' ? data.version : null,
    };
  } catch {
    return { available: false, version: null };
  }
}

export async function encodePngFramesViaFfmpeg(opts: {
  format: FfmpegFormat;
  fps: number;
  filename: string;
  pngBlobs: Blob[];
}): Promise<{ ok: true; blob: Blob; ext: 'mov' | 'mp4' } | { ok: false; reason: string }> {
  try {
    if (!opts.pngBlobs.length) {
      return { ok: false, reason: 'Không có khung hình PNG để mã hóa.' };
    }

    const framesBase64: string[] = new Array(opts.pngBlobs.length);
    for (let i = 0; i < opts.pngBlobs.length; i++) {
      const buf = await opts.pngBlobs[i].arrayBuffer();
      framesBase64[i] = arrayBufferToBase64(buf);
    }

    const res = await fetch('/api/ffmpeg/encode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        format: opts.format,
        fps: opts.fps,
        filename: opts.filename,
        framesBase64,
      }),
    });

    if (!res.ok) {
      let reason = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson?.error) reason = errJson.error;
      } catch {
        // Ignore non-JSON error body
      }
      return { ok: false, reason };
    }

    const blob = await res.blob();
    const ext: 'mov' | 'mp4' = opts.format === 'prores4444' ? 'mov' : 'mp4';
    return { ok: true, blob, ext };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Lỗi kết nối Local FFmpeg Bridge.';
    return { ok: false, reason };
  }
}
