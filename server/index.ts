import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  type ApiProviderMode,
  type ProviderConfig,
  formatUpstreamError,
  resolveEffectiveModels,
  testProviderConnection,
  generateCharacterWithNanoBanana3,
  isolateCharacterBackground,
  detectCharacterLandmarks,
  decomposeCharacterPipeline,
  regenerateSinglePartByRole,
  recursivePlanWithVLM,
  recursiveDecomposeLayer,
  recursiveEditLayer,
} from './nanoBanana.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');

function parsePortArg(): number {
  const idx = process.argv.indexOf('--port');
  if (idx !== -1 && process.argv[idx + 1]) {
    const parsed = Number(process.argv[idx + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return Number(process.env.PORT || 3001);
}

const VALID_PROVIDERS: ApiProviderMode[] = ['relay', 'google'];

function resolveProviderConfig(req: express.Request): ProviderConfig {
  const bodyOverride = (req.body && typeof req.body === 'object' && req.body._overrideConfig) || null;

  const rawProvider =
    bodyOverride?.provider ||
    req.header('x-api-provider')?.trim() ||
    process.env.API_PROVIDER?.trim() ||
    'relay';

  const provider: ApiProviderMode = VALID_PROVIDERS.includes(rawProvider as ApiProviderMode)
    ? (rawProvider as ApiProviderMode)
    : 'relay';

  const headerKey =
    bodyOverride?.apiKey?.trim() ||
    req.header('x-api-key')?.trim() ||
    req.header('x-gemini-api-key')?.trim() ||
    '';

  const envKey =
    provider === 'google'
      ? (process.env.GEMINI_API_KEY || '').trim()
      : (process.env.RELAY_API_KEY || process.env.OPENROUTER_API_KEY || '').trim();

  const baseUrl =
    bodyOverride?.baseUrl?.trim() ||
    req.header('x-api-base-url')?.trim() ||
    process.env.API_BASE_URL?.trim() ||
    undefined;

  const imageModel =
    bodyOverride?.imageModel?.trim() ||
    req.header('x-image-model')?.trim() ||
    process.env.IMAGE_MODEL?.trim() ||
    undefined;

  const layerModel =
    bodyOverride?.layerModel?.trim() ||
    req.header('x-layer-model')?.trim() ||
    process.env.LAYER_MODEL?.trim() ||
    undefined;

  const visionModel =
    bodyOverride?.visionModel?.trim() ||
    req.header('x-vision-model')?.trim() ||
    process.env.VISION_MODEL?.trim() ||
    undefined;

  return {
    provider,
    apiKey: headerKey || envKey,
    baseUrl,
    imageModel,
    layerModel,
    visionModel,
  };
}

function validateConfig(cfg: ProviderConfig): string | null {
  if (!cfg.apiKey) {
    return '未配置 API Key。请点击右上角「API 设置」填写第三方中转 / OpenRouter 或 Google 官方 API Key。';
  }
  return null;
}

const app = express();
const PORT = parsePortArg();

app.use(cors());
const defaultJsonParser = express.json({ limit: '40mb' });
app.use((req, res, next) => {
  if (req.path === '/api/ffmpeg/encode') {
    next();
    return;
  }
  defaultJsonParser(req, res, next);
});

app.get('/api/health', (req, res) => {
  const cfg = resolveProviderConfig(req);
  const resolved = resolveEffectiveModels(cfg);
  const hasServerKey = Boolean(
    process.env.RELAY_API_KEY?.trim() ||
      process.env.OPENROUTER_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim()
  );
  const hasKey = Boolean(cfg.apiKey);

  res.json({
    ok: true,
    provider: cfg.provider,
    model: resolved.imageModel,
    layerModel: resolved.layerModel,
    visionModel: resolved.visionModel,
    hasServerKey,
    hasKey,
  });
});

app.post('/api/test-connection', async (req, res) => {
  const cfg = resolveProviderConfig(req);
  const errMsg = validateConfig(cfg);
  if (errMsg) {
    res.status(400).json({ ok: false, error: errMsg });
    return;
  }

  try {
    const result = await testProviderConnection(cfg);
    res.json(result);
  } catch (err: any) {
    console.error('[API /test-connection]', err);
    res.status(500).json({
      ok: false,
      error: formatUpstreamError(err, '连接测试失败，请检查 Base URL、API Key 与模型名称。'),
    });
  }
});

app.post('/api/generate-character', async (req, res) => {
  const cfg = resolveProviderConfig(req);
  const errMsg = validateConfig(cfg);
  if (errMsg) {
    res.status(401).json({ error: errMsg });
    return;
  }

  const { prompt, aspectRatio, imageSize } = req.body || {};
  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    res.status(400).json({ error: '请输入角色描述提示词。' });
    return;
  }

  try {
    const result = await generateCharacterWithNanoBanana3(cfg, {
      prompt: prompt.trim(),
      aspectRatio: aspectRatio || '3:4',
      imageSize: imageSize || '1K',
    });
    res.json(result);
  } catch (err: any) {
    console.error('[API /generate-character]', err);
    res.status(500).json({
      error: formatUpstreamError(err, '生成角色失败，请检查 API 配置、额度或网络连通性。'),
    });
  }
});

app.post('/api/remove-background', async (req, res) => {
  const cfg = resolveProviderConfig(req);
  const errMsg = validateConfig(cfg);
  if (errMsg) {
    res.status(401).json({ error: errMsg });
    return;
  }

  const { imageUrl, imageSize } = req.body || {};
  if (!imageUrl || typeof imageUrl !== 'string') {
    res.status(400).json({ error: '缺少图片数据。' });
    return;
  }

  try {
    const transparentImageUrl = await isolateCharacterBackground(cfg, imageUrl, imageSize || '1K');
    res.json({ imageUrl: transparentImageUrl });
  } catch (err: any) {
    console.error('[API /remove-background]', err);
    res.status(500).json({ error: err?.message || '透明抠图失败。' });
  }
});

app.post('/api/detect-landmarks', async (req, res) => {
  const cfg = resolveProviderConfig(req);
  const errMsg = validateConfig(cfg);
  if (errMsg) {
    res.status(401).json({ error: errMsg });
    return;
  }

  const { imageUrl } = req.body || {};
  if (!imageUrl) {
    res.status(400).json({ error: '缺少图片数据。' });
    return;
  }

  try {
    const result = await detectCharacterLandmarks(cfg, imageUrl);
    res.json(result);
  } catch (err: any) {
    console.error('[API /detect-landmarks]', err);
    res.status(500).json({ error: err?.message || '锚点检测失败。' });
  }
});

app.post('/api/decompose', async (req, res) => {
  const cfg = resolveProviderConfig(req);
  const errMsg = validateConfig(cfg);
  if (errMsg) {
    res.status(401).json({ error: errMsg });
    return;
  }

  const {
    imageUrl,
    mode = 'native-layered',
    imageSize = '1K',
    removeBgFirst = false,
    aspectRatio,
    precomputedLandmarks,
    precomputedHasTwinTails,
    headRoi,
    skipLayerModel = false,
  } = req.body || {};
  if (!imageUrl || typeof imageUrl !== 'string') {
    res.status(400).json({ error: '缺少源角色图片。' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  // Emit periodic SSE comments while long multi-layer decomposition runs (~90s)
  // so proxies, browsers, and edge gateways never close idle SSE streams.
  const keepaliveTimer = setInterval(() => {
    if (!res.writableEnded) {
      res.write(': keepalive\n\n');
    }
  }, 15_000);

  try {
    let workingImage = imageUrl;
    if (removeBgFirst) {
      sendEvent({
        step: 0,
        totalSteps: mode === 'native-layered' ? 6 : 12,
        stage: 'remove_bg',
        message: '正在使用 Nano Banana 3 原生 Alpha 透明抠图预处理立绘...',
      });
      workingImage = await isolateCharacterBackground(cfg, imageUrl, imageSize);
      sendEvent({
        step: 0,
        totalSteps: mode === 'native-layered' ? 6 : 12,
        stage: 'clean_source',
        message: '透明背景预处理完成',
        cleanSourceUrl: workingImage,
      });
    }

    const result = await decomposeCharacterPipeline(
      cfg,
      workingImage,
      {
        mode,
        imageSize,
        aspectRatio,
        precomputedLandmarks,
        precomputedHasTwinTails,
        headRoi,
        skipLayerModel,
      },
      (ev) => sendEvent(ev)
    );

    sendEvent({
      stage: 'complete',
      done: true,
      parts: result.parts,
      landmarks: result.landmarks,
      cleanSourceUrl: result.cleanSourceUrl,
      partRoiBoxes: result.partRoiBoxes,
    });
  } catch (err: any) {
    console.error('[API /decompose]', err);
    sendEvent({
      stage: 'error',
      error: formatUpstreamError(err, 'Nano Banana 3 拆件过程中出现错误。'),
    });
  } finally {
    clearInterval(keepaliveTimer);
    res.end();
  }
});

app.post('/api/regenerate-part', async (req, res) => {
  const cfg = resolveProviderConfig(req);
  const errMsg = validateConfig(cfg);
  if (errMsg) {
    res.status(401).json({ error: errMsg });
    return;
  }

  const {
    sourceImageUrl,
    role,
    landmarks,
    customInstruction,
    imageSize = '1K',
    aspectRatio,
  } = req.body || {};
  if (!sourceImageUrl || !role || !landmarks) {
    res.status(400).json({ error: '缺少重绘部件所需参数。' });
    return;
  }

  try {
    const part = await regenerateSinglePartByRole(
      cfg,
      sourceImageUrl,
      role,
      landmarks,
      customInstruction,
      imageSize,
      aspectRatio
    );
    res.json({ part });
  } catch (err: any) {
    console.error('[API /regenerate-part]', err);
    res.status(500).json({ error: formatUpstreamError(err, '单部件重绘失败。') });
  }
});

// Stateless Gemini-4 Recursive Decomposition Endpoints
app.post('/api/recursive/plan', async (req, res) => {
  const cfg = resolveProviderConfig(req);
  const errMsg = validateConfig(cfg);
  if (errMsg) {
    res.status(401).json({ error: errMsg });
    return;
  }
  const { mode, images, nodeMeta, depth, maxDepth } = req.body || {};
  if (!mode || !Array.isArray(images) || images.length === 0) {
    res.status(400).json({ error: '缺少递归规划所需图像参数。' });
    return;
  }
  try {
    const plan = await recursivePlanWithVLM(cfg, { mode, images, nodeMeta, depth, maxDepth });
    res.json({ plan });
  } catch (err: any) {
    console.error('[API /recursive/plan]', err);
    res.status(500).json({ error: formatUpstreamError(err, '视觉模型规划失败。') });
  }
});

app.post('/api/recursive/decompose', async (req, res) => {
  const cfg = resolveProviderConfig(req);
  const errMsg = validateConfig(cfg);
  if (errMsg) {
    res.status(401).json({ error: errMsg });
    return;
  }
  const { inputImage, prompt, layerDescriptions, aspectRatio, imageSize = '1K' } = req.body || {};
  if (!inputImage || !Array.isArray(layerDescriptions) || layerDescriptions.length === 0) {
    res.status(400).json({ error: '缺少递归拆层所需参数。' });
    return;
  }
  try {
    const out = await recursiveDecomposeLayer(cfg, {
      inputImage,
      prompt: prompt || 'Decompose into clean pixel-registered RGBA layers.',
      layerDescriptions,
      aspectRatio,
      imageSize,
    });
    res.json(out);
  } catch (err: any) {
    console.error('[API /recursive/decompose]', err);
    res.status(500).json({ error: formatUpstreamError(err, '多图层拆解失败。') });
  }
});

app.post('/api/recursive/edit', async (req, res) => {
  const cfg = resolveProviderConfig(req);
  const errMsg = validateConfig(cfg);
  if (errMsg) {
    res.status(401).json({ error: errMsg });
    return;
  }
  const { inputImage, prompt, aspectRatio, imageSize = '1K' } = req.body || {};
  if (!inputImage || !prompt) {
    res.status(400).json({ error: '缺少图层补全/清理所需参数。' });
    return;
  }
  try {
    const out = await recursiveEditLayer(cfg, { inputImage, prompt, aspectRatio, imageSize });
    res.json(out);
  } catch (err: any) {
    console.error('[API /recursive/edit]', err);
    res.status(500).json({ error: formatUpstreamError(err, '图层补全/清理失败。') });
  }
});

// Local FFmpeg Bridge (ProRes 4444 alpha & H.264 MP4)
interface FfmpegStatusCache {
  available: boolean;
  version: string | null;
}

let cachedFfmpegStatus: FfmpegStatusCache | null = null;
let ffmpegCheckPromise: Promise<FfmpegStatusCache> | null = null;

function getFfmpegStatus(): Promise<FfmpegStatusCache> {
  if (cachedFfmpegStatus) return Promise.resolve(cachedFfmpegStatus);
  if (ffmpegCheckPromise) return ffmpegCheckPromise;

  ffmpegCheckPromise = new Promise<FfmpegStatusCache>((resolve) => {
    let settled = false;
    const finish = (status: FfmpegStatusCache) => {
      if (settled) return;
      settled = true;
      cachedFfmpegStatus = status;
      ffmpegCheckPromise = null;
      resolve(status);
    };

    let proc: ReturnType<typeof spawn>;
    try {
      proc = spawn('ffmpeg', ['-version'], { windowsHide: true });
    } catch {
      finish({ available: false, version: null });
      return;
    }

    let stdout = '';
    const timer = setTimeout(() => {
      try {
        proc.kill();
      } catch {
        // ignore
      }
      finish({ available: false, version: null });
    }, 5000);

    proc.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < 512) {
        stdout += chunk.toString('utf8');
      }
    });
    proc.on('error', () => {
      clearTimeout(timer);
      finish({ available: false, version: null });
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        const firstLine = stdout.split(/\r?\n/)[0]?.trim() || 'ffmpeg';
        finish({ available: true, version: firstLine });
      } else {
        finish({ available: false, version: null });
      }
    });
  });

  return ffmpegCheckPromise;
}

function runFfmpeg(args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { cwd, windowsHide: true });
    let stderrTail = '';

    proc.stderr?.on('data', (chunk: Buffer) => {
      stderrTail += chunk.toString('utf8');
      if (stderrTail.length > 4096) {
        stderrTail = stderrTail.slice(-4096);
      }
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}: ${stderrTail.slice(-600)}`));
      }
    });
  });
}

app.get('/api/ffmpeg/status', async (_req, res) => {
  const status = await getFfmpegStatus();
  res.json(status);
});

app.post('/api/ffmpeg/encode', express.json({ limit: '250mb' }), async (req, res) => {
  const status = await getFfmpegStatus();
  if (!status.available) {
    res.status(503).json({ error: 'FFmpeg not installed locally', fallback: 'png-seq' });
    return;
  }

  const { format, fps, filename, framesBase64 } = req.body || {};
  if (format !== 'prores4444' && format !== 'mp4-h264') {
    res.status(400).json({ error: 'Định dạng FFmpeg không hợp lệ (prores4444 | mp4-h264).' });
    return;
  }
  const numericFps = Number(fps);
  if (!Number.isFinite(numericFps) || numericFps <= 0 || numericFps > 240) {
    res.status(400).json({ error: 'Giá trị FPS không hợp lệ.' });
    return;
  }
  if (!Array.isArray(framesBase64) || framesBase64.length === 0) {
    res.status(400).json({ error: 'Thiếu danh sách khung hình PNG.' });
    return;
  }

  const safeFps = Math.max(1, Math.min(240, Math.round(numericFps * 100) / 100));
  const isProres = format === 'prores4444';
  const ext = isProres ? 'mov' : 'mp4';
  const outName = isProres ? 'out.mov' : 'out.mp4';
  const rawBaseName = typeof filename === 'string' && filename.trim() ? filename.trim() : 'komarig-export';
  const cleanBaseName = rawBaseName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '_') || 'komarig-export';
  const downloadFilename = `${cleanBaseName}.${ext}`;

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'komarig-ffmpeg-'));
  try {
    for (let i = 0; i < framesBase64.length; i++) {
      const item = framesBase64[i];
      if (typeof item !== 'string' || !item) {
        res.status(400).json({ error: `Khung hình #${i} không hợp lệ.` });
        return;
      }
      const commaIdx = item.startsWith('data:') ? item.indexOf(',') : -1;
      const base64Data = commaIdx >= 0 ? item.slice(commaIdx + 1) : item;
      const framePath = path.join(tmpDir, `frame_${String(i).padStart(4, '0')}.png`);
      await fs.promises.writeFile(framePath, Buffer.from(base64Data, 'base64'));
    }

    const args = isProres
      ? [
          '-y',
          '-framerate',
          String(safeFps),
          '-i',
          'frame_%04d.png',
          '-c:v',
          'prores_ks',
          '-profile:v',
          '4444',
          '-pix_fmt',
          'yuva444p10le',
          '-qscale:v',
          '9',
          outName,
        ]
      : [
          '-y',
          '-framerate',
          String(safeFps),
          '-i',
          'frame_%04d.png',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-crf',
          '16',
          '-movflags',
          '+faststart',
          outName,
        ];

    await runFfmpeg(args, tmpDir);

    const outPath = path.join(tmpDir, outName);
    const stat = await fs.promises.stat(outPath);
    res.setHeader('Content-Type', isProres ? 'video/quicktime' : 'video/mp4');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);

    await new Promise<void>((resolve, reject) => {
      const stream = fs.createReadStream(outPath);
      const done = () => resolve();
      stream.on('error', reject);
      res.on('error', reject);
      res.on('finish', done);
      res.on('close', done);
      stream.pipe(res);
    });
  } catch (err: any) {
    console.error('[API /ffmpeg/encode]', err);
    if (!res.headersSent) {
      res.status(500).json({ error: err?.message || 'FFmpeg encode failed' });
    }
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

// Serve production static frontend from dist/ when built
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `[KomaRig] Listening on http://0.0.0.0:${PORT} (static: ${fs.existsSync(DIST_DIR) ? 'dist/' : 'api-only'})`
  );
});
