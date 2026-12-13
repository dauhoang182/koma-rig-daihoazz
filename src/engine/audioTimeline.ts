/**
 * Local Web Audio API engine for Timeline Audio Track, Waveform extraction,
 * Auto-Pop Peak Detection, Multi-Band Audio-Reactive Clips, and MediaStream audio muxing.
 */
import type { RigParams } from '../types/rig';
import { PARAM_META, type TimelineClip, type TimelineTrack, uid } from './timelineEngine';

export interface LoadedAudioTrack {
  name: string;
  durationSec: number;
  buffer: AudioBuffer;
  peaks: Float32Array; // Normalized [0..1] waveform peaks for crisp canvas rendering
}

let sharedAudioCtx: AudioContext | null = null;

export function getSharedAudioContext(): AudioContext {
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export async function decodeAudioFile(file: File, numBins = 420): Promise<LoadedAudioTrack> {
  const ctx = getSharedAudioContext();
  const arrayBuf = await file.arrayBuffer();
  const buffer = await ctx.decodeAudioData(arrayBuf.slice(0));
  const peaks = extractWaveformPeaks(buffer, numBins);
  return {
    name: file.name,
    durationSec: buffer.duration,
    buffer,
    peaks,
  };
}

export function extractWaveformPeaks(buffer: AudioBuffer, numBins = 420): Float32Array {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const total = ch0.length;
  const peaks = new Float32Array(numBins);
  let maxPeak = 0.001;

  for (let i = 0; i < numBins; i++) {
    const start = Math.floor((i * total) / numBins);
    const end = Math.min(total, Math.max(start + 1, Math.floor(((i + 1) * total) / numBins)));
    let maxVal = 0;
    const step = Math.max(1, Math.floor((end - start) / 48));
    for (let j = start; j < end; j += step) {
      const v = ch1 ? (Math.abs(ch0[j]) + Math.abs(ch1[j])) * 0.5 : Math.abs(ch0[j]);
      if (v > maxVal) maxVal = v;
    }
    peaks[i] = maxVal;
    if (maxVal > maxPeak) maxPeak = maxVal;
  }

  for (let i = 0; i < numBins; i++) {
    peaks[i] = peaks[i] / maxPeak;
  }
  return peaks;
}

/**
 * Slices a sub-range [startSec, endSec] from an AudioBuffer into a new AudioBuffer.
 */
export function sliceAudioBuffer(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number
): AudioBuffer {
  const ctx = getSharedAudioContext();
  const sr = buffer.sampleRate;
  const safeStart = Math.max(0, Math.min(buffer.duration, startSec));
  const safeEnd = Math.max(safeStart + 0.05, Math.min(buffer.duration, endSec));
  const startFrame = Math.floor(safeStart * sr);
  const endFrame = Math.min(buffer.length, Math.max(startFrame + 1, Math.ceil(safeEnd * sr)));
  const frameCount = Math.max(1, endFrame - startFrame);
  const numChannels = buffer.numberOfChannels;
  const out = ctx.createBuffer(numChannels, frameCount, sr);
  for (let ch = 0; ch < numChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    dst.set(src.subarray(startFrame, startFrame + frameCount));
  }
  return out;
}

/**
 * Encodes an AudioBuffer into a standard 16-bit PCM WAV File (for persisting trimmed audio in .komaproj.zip).
 */
export function encodeAudioBufferToWavFile(buffer: AudioBuffer, fileName: string): File {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuf);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  const baseName = fileName.replace(/\.[^/.]+$/, '');
  const wavName = `${baseName}_trim.wav`;
  return new File([arrayBuf], wavName, { type: 'audio/wav' });
}

/**
 * Detects audio transient peaks (ideal for "Pop!" beats or vocal syllables)
 * returning sorted timestamps in seconds.
 */
export function detectAudioPeaks(
  buffer: AudioBuffer,
  threshold = 0.48,
  minGapSec = 0.24,
  maxDurationSec?: number
): number[] {
  const sr = buffer.sampleRate;
  const data = buffer.getChannelData(0);
  const winSamples = Math.max(128, Math.floor(sr * 0.02)); // 20ms RMS window
  const limitSamples = maxDurationSec ? Math.min(data.length, Math.floor(maxDurationSec * sr)) : data.length;
  const numWins = Math.floor(limitSamples / winSamples);
  if (numWins <= 2) return [];

  const env = new Float32Array(numWins);
  let maxRms = 0.0001;
  for (let i = 0; i < numWins; i++) {
    let sum = 0;
    const off = i * winSamples;
    for (let j = 0; j < winSamples; j += 2) {
      const s = data[off + j];
      sum += s * s;
    }
    const rms = Math.sqrt(sum / (winSamples / 2));
    env[i] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  const hits: number[] = [];
  let lastHitSec = -999;
  for (let i = 1; i < numWins - 1; i++) {
    const norm = env[i] / maxRms;
    if (norm >= threshold && env[i] >= env[i - 1] && env[i] >= env[i + 1]) {
      const sec = (i * winSamples) / sr;
      if (sec - lastHitSec >= minGapSec) {
        hits.push(Number(sec.toFixed(2)));
        lastHitSec = sec;
      }
    }
  }
  return hits;
}

export interface AudioPlaybackOptions {
  startSec?: number;
  volume?: number; // 0 .. 2 (1 = 100%)
  fadeInSec?: number;
  fadeOutSec?: number;
  muted?: boolean;
}

export class TimelineAudioPlayer {
  private source: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private startedAtCtxTime = 0;
  private startedTimelineSec = 0;
  private playing = false;

  public start(
    buffer: AudioBuffer,
    timelineSec: number,
    captureStream = false,
    opts?: AudioPlaybackOptions
  ): MediaStreamTrack | null {
    this.stop();
    const clipStart = Math.max(0, opts?.startSec ?? 0);
    const clipEnd = clipStart + buffer.duration;
    if (timelineSec >= clipEnd - 0.02) {
      return null;
    }
    const ctx = getSharedAudioContext();
    const delaySec = Math.max(0, clipStart - timelineSec);
    const bufferOffset = Math.max(0, timelineSec - clipStart);
    const remainingDur = Math.max(0.02, buffer.duration - bufferOffset);

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const gain = ctx.createGain();
    const targetVol = opts?.muted ? 0 : Math.max(0, Math.min(2, opts?.volume ?? 1));
    const fadeIn = Math.max(0, Math.min(buffer.duration * 0.5, opts?.fadeInSec ?? 0));
    const fadeOut = Math.max(0, Math.min(buffer.duration * 0.5, opts?.fadeOutSec ?? 0));
    const startWhen = ctx.currentTime + delaySec;

    if (targetVol === 0) {
      gain.gain.setValueAtTime(0, ctx.currentTime);
    } else {
      if (fadeIn > 0.01 && bufferOffset < fadeIn) {
        const initRatio = bufferOffset / fadeIn;
        gain.gain.setValueAtTime(targetVol * initRatio, startWhen);
        gain.gain.linearRampToValueAtTime(targetVol, startWhen + (fadeIn - bufferOffset));
      } else {
        gain.gain.setValueAtTime(targetVol, startWhen);
      }
      if (fadeOut > 0.01) {
        const fadeOutStartBuf = Math.max(0, buffer.duration - fadeOut);
        const fadeOutWhen = startWhen + Math.max(0, fadeOutStartBuf - bufferOffset);
        const endWhen = startWhen + remainingDur;
        if (fadeOutWhen < endWhen) {
          gain.gain.setValueAtTime(
            bufferOffset > fadeOutStartBuf
              ? targetVol * Math.max(0, (buffer.duration - bufferOffset) / fadeOut)
              : targetVol,
            fadeOutWhen
          );
          gain.gain.linearRampToValueAtTime(0, endWhen);
        }
      }
    }

    src.connect(gain);
    gain.connect(ctx.destination);

    let audioTrack: MediaStreamTrack | null = null;
    if (captureStream) {
      this.dest = ctx.createMediaStreamDestination();
      gain.connect(this.dest);
      audioTrack = this.dest.stream.getAudioTracks()[0] || null;
    }

    this.source = src;
    this.gainNode = gain;
    this.startedTimelineSec = Math.max(0, timelineSec);
    this.startedAtCtxTime = ctx.currentTime;
    this.playing = true;

    src.onended = () => {
      if (this.source === src) {
        this.playing = false;
      }
    };

    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        if (this.source === src) {
          this.startedAtCtxTime = ctx.currentTime;
        }
      });
    }

    src.start(startWhen, bufferOffset);
    return audioTrack;
  }

  /**
   * Returns current playback timestamp anchored to AudioContext hardware clock,
   * or null if no audio is actively running (caller falls back to rAF dt).
   */
  public getPlaybackTimeSec(): number | null {
    if (!this.playing || !this.source || !sharedAudioCtx || sharedAudioCtx.state !== 'running') {
      return null;
    }
    return this.startedTimelineSec + Math.max(0, sharedAudioCtx.currentTime - this.startedAtCtxTime);
  }

  /**
   * Smoothly updates gain/mute in real time while audio is playing (no stop/restart glitch).
   */
  public updateLiveOptions(opts: { volume?: number; muted?: boolean }): void {
    if (!this.playing || !this.gainNode || !sharedAudioCtx) return;
    const targetVol = opts.muted ? 0 : Math.max(0, Math.min(2, opts.volume ?? 1));
    try {
      const now = sharedAudioCtx.currentTime;
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setTargetAtTime(targetVol, now, 0.015);
    } catch {
      // ignore closed AudioContext
    }
  }

  public stop(): void {
    this.playing = false;
    if (this.source) {
      try {
        this.source.onended = null;
        this.source.stop();
        this.source.disconnect();
      } catch {
        // already stopped
      }
      this.source = null;
    }
    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // ignore
      }
      this.gainNode = null;
    }
    if (this.dest) {
      try {
        this.dest.disconnect();
      } catch {
        // ignore
      }
      this.dest = null;
    }
  }
}

// ============================================================================
// Multi-Band Audio-Reactive -> Editable Clips (Bass / Mid / High)
// ============================================================================

export interface MultiBandReactiveOptions {
  durationSec: number;
  enableBass?: boolean;
  enableMid?: boolean;
  enableHigh?: boolean;
  intensity?: number;
  bassTarget?: 'body' | 'camera' | 'both';
}

export interface MultiBandPeaks {
  bass: Array<{ timeSec: number; strength: number }>;
  mid: Array<{ timeSec: number; strength: number }>;
  high: Array<{ timeSec: number; strength: number }>;
}

type BandFilterKind = 'lowpass' | 'bandpass' | 'highpass';

function clampNum(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clampParamVal(key: keyof RigParams, val: number): number {
  const meta = PARAM_META[key];
  return Number(clampNum(val, meta.min, meta.max).toFixed(3));
}

function buildMonoMixdown(buffer: AudioBuffer, limitSamples: number): Float32Array {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const mono = new Float32Array(limitSamples);
  if (ch1) {
    for (let i = 0; i < limitSamples; i++) {
      mono[i] = (ch0[i] + ch1[i]) * 0.5;
    }
  } else {
    mono.set(ch0.subarray(0, limitSamples));
  }
  return mono;
}

function filterBiquadFallback(
  input: Float32Array,
  sampleRate: number,
  type: BandFilterKind,
  freqHz: number,
  qVal: number
): Float32Array {
  const w0 = (2 * Math.PI * clampNum(freqHz, 10, sampleRate * 0.45)) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.1, qVal));

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  const a0 = 1 + alpha;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha;

  if (type === 'lowpass') {
    b0 = (1 - cosW0) * 0.5;
    b1 = 1 - cosW0;
    b2 = (1 - cosW0) * 0.5;
  } else if (type === 'highpass') {
    b0 = (1 + cosW0) * 0.5;
    b1 = -(1 + cosW0);
    b2 = (1 + cosW0) * 0.5;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }

  const nb0 = b0 / a0;
  const nb1 = b1 / a0;
  const nb2 = b2 / a0;
  const na1 = a1 / a0;
  const na2 = a2 / a0;

  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

async function renderFilteredBand(
  mono: Float32Array,
  sampleRate: number,
  type: BandFilterKind,
  freqHz: number,
  qVal: number
): Promise<Float32Array> {
  const OfflineCtx =
    typeof OfflineAudioContext !== 'undefined'
      ? OfflineAudioContext
      : (globalThis as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext;

  if (OfflineCtx) {
    try {
      const ctx = new OfflineCtx(1, mono.length, sampleRate);
      const srcBuf = ctx.createBuffer(1, mono.length, sampleRate);
      srcBuf.copyToChannel(mono as Float32Array<ArrayBuffer>, 0);

      const src = ctx.createBufferSource();
      src.buffer = srcBuf;

      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freqHz;
      filter.Q.value = qVal;

      src.connect(filter);
      filter.connect(ctx.destination);
      src.start(0);

      const rendered = await ctx.startRendering();
      return rendered.getChannelData(0);
    } catch {
      // Fallback to pure-JS biquad if OfflineAudioContext fails in current environment
    }
  }

  return filterBiquadFallback(mono, sampleRate, type, freqHz, qVal);
}

function detectBandPeaks(
  samples: Float32Array,
  sampleRate: number,
  minGapSec: number,
  stdFactor: number,
  maxPeaks = 40
): Array<{ timeSec: number; strength: number }> {
  const winSamples = Math.max(128, Math.floor(sampleRate * 0.02));
  const numWins = Math.floor(samples.length / winSamples);
  if (numWins <= 2) return [];

  const env = new Float32Array(numWins);
  let sumAll = 0;
  let maxRms = 0;

  for (let i = 0; i < numWins; i++) {
    let sqSum = 0;
    const off = i * winSamples;
    for (let j = 0; j < winSamples; j += 2) {
      const s = samples[off + j];
      sqSum += s * s;
    }
    const rms = Math.sqrt(sqSum / Math.ceil(winSamples / 2));
    env[i] = rms;
    sumAll += rms;
    if (rms > maxRms) maxRms = rms;
  }

  if (maxRms <= 1e-6) return [];

  const mean = sumAll / numWins;
  let varSum = 0;
  for (let i = 0; i < numWins; i++) {
    const d = env[i] - mean;
    varSum += d * d;
  }
  const std = Math.sqrt(varSum / numWins);
  const threshold = Math.max(mean + stdFactor * std, maxRms * 0.24);
  const denom = Math.max(1e-6, maxRms - threshold);

  const peaks: Array<{ timeSec: number; strength: number }> = [];
  let lastHitSec = -999;

  for (let i = 1; i < numWins - 1; i++) {
    const v = env[i];
    if (v >= threshold && v >= env[i - 1] && v >= env[i + 1]) {
      const sec = (i * winSamples) / sampleRate;
      if (sec - lastHitSec >= minGapSec) {
        const norm = clampNum((v - threshold) / denom, 0, 1);
        const strength = Number((0.25 + 0.75 * norm).toFixed(3));
        peaks.push({
          timeSec: Number(sec.toFixed(2)),
          strength,
        });
        lastHitSec = sec;
      }
    }
  }

  if (peaks.length <= maxPeaks) return peaks;

  // Keep top strongest peaks sorted chronologically
  return peaks
    .slice()
    .sort((a, b) => b.strength - a.strength)
    .slice(0, maxPeaks)
    .sort((a, b) => a.timeSec - b.timeSec);
}

/**
 * Analyzes an AudioBuffer into Bass (<=120Hz), Mid (~850Hz bandpass), and High (>=6000Hz)
 * transient peaks using Web Audio OfflineAudioContext + BiquadFilterNode.
 */
export async function analyzeMultiBandAudio(
  buffer: AudioBuffer,
  maxDurationSec?: number
): Promise<MultiBandPeaks> {
  const sr = buffer.sampleRate;
  const limitSamples = maxDurationSec
    ? Math.min(buffer.length, Math.max(0, Math.floor(maxDurationSec * sr)))
    : buffer.length;

  if (limitSamples < 256) {
    return { bass: [], mid: [], high: [] };
  }

  const mono = buildMonoMixdown(buffer, limitSamples);
  const [bassSamples, midSamples, highSamples] = await Promise.all([
    renderFilteredBand(mono, sr, 'lowpass', 120, 0.707),
    renderFilteredBand(mono, sr, 'bandpass', 850, 0.7),
    renderFilteredBand(mono, sr, 'highpass', 6000, 0.707),
  ]);

  return {
    bass: detectBandPeaks(bassSamples, sr, 0.22, 1.15, 40),
    mid: detectBandPeaks(midSamples, sr, 0.26, 1.2, 40),
    high: detectBandPeaks(highSamples, sr, 0.3, 1.3, 40),
  };
}

/**
 * Generates up to 3 editable TimelineTracks (Bass Punch, Mid Accent, High Air)
 * driven by multi-band audio transient peaks.
 */
export async function buildMultiBandReactiveTracks(
  buffer: AudioBuffer,
  options: MultiBandReactiveOptions
): Promise<{ tracks: TimelineTrack[]; totalClips: number }> {
  const durationSec = Math.max(0.2, options.durationSec);
  const enableBass = options.enableBass !== false;
  const enableMid = options.enableMid !== false;
  const enableHigh = options.enableHigh !== false;
  const intensity = clampNum(options.intensity ?? 1.0, 0.3, 1.8);
  const bassTarget = options.bassTarget ?? 'both';

  const peaks = await analyzeMultiBandAudio(buffer, durationSec);
  const tracks: TimelineTrack[] = [];
  let totalClips = 0;

  if (enableBass && peaks.bass.length > 0) {
    const clips: TimelineClip[] = [];
    for (let i = 0; i < peaks.bass.length; i++) {
      const p = peaks.bass[i];
      if (p.timeSec >= durationSec - 0.04) continue;
      const amp = p.strength * intensity;
      const params: Partial<RigParams> = {};
      if (bassTarget === 'body' || bassTarget === 'both') {
        params.bodyAngleY = clampParamVal('bodyAngleY', 5.2 * amp);
      }
      if (bassTarget === 'camera' || bassTarget === 'both') {
        params.camZoom = clampParamVal('camZoom', 1 + 0.1 * amp);
        params.camShake = clampParamVal('camShake', 0.42 * amp);
      }
      clips.push({
        id: uid('clip'),
        label: 'Bass',
        color: '#DC2626',
        startSec: Number(clampNum(p.timeSec, 0, durationSec - 0.04).toFixed(2)),
        endSec: Number(clampNum(p.timeSec + 0.28, 0.04, durationSec).toFixed(2)),
        curve: 'bounce',
        peakPos: 0.25,
        params,
      });
    }
    if (clips.length > 0) {
      tracks.push({
        id: uid('trk'),
        name: 'Audio: Bass Punch',
        muted: false,
        color: '#DC2626',
        clips,
      });
      totalClips += clips.length;
    }
  }

  if (enableMid && peaks.mid.length > 0) {
    const clips: TimelineClip[] = [];
    for (let i = 0; i < peaks.mid.length; i++) {
      const p = peaks.mid[i];
      if (p.timeSec >= durationSec - 0.04) continue;
      const amp = p.strength * intensity;
      clips.push({
        id: uid('clip'),
        label: 'Mid',
        color: '#254EDB',
        startSec: Number(clampNum(p.timeSec, 0, durationSec - 0.04).toFixed(2)),
        endSec: Number(clampNum(p.timeSec + 0.3, 0.04, durationSec).toFixed(2)),
        curve: 'peak',
        peakPos: 0.25,
        params: {
          angleY: clampParamVal('angleY', 8.5 * amp),
          browY: clampParamVal('browY', 0.42 * amp),
        },
      });
    }
    if (clips.length > 0) {
      tracks.push({
        id: uid('trk'),
        name: 'Audio: Mid Accent',
        muted: false,
        color: '#254EDB',
        clips,
      });
      totalClips += clips.length;
    }
  }

  if (enableHigh && peaks.high.length > 0) {
    const clips: TimelineClip[] = [];
    for (let i = 0; i < peaks.high.length; i++) {
      const p = peaks.high[i];
      if (p.timeSec >= durationSec - 0.04) continue;
      const amp = p.strength * intensity;
      clips.push({
        id: uid('clip'),
        label: 'Air',
        color: '#0D9488',
        startSec: Number(clampNum(p.timeSec, 0, durationSec - 0.04).toFixed(2)),
        endSec: Number(clampNum(p.timeSec + 0.36, 0.04, durationSec).toFixed(2)),
        curve: 'peak',
        peakPos: 0.25,
        params: {
          wind: clampParamVal('wind', 0.45 + 0.85 * amp),
        },
      });
    }
    if (clips.length > 0) {
      tracks.push({
        id: uid('trk'),
        name: 'Audio: High Air',
        muted: false,
        color: '#0D9488',
        clips,
      });
      totalClips += clips.length;
    }
  }

  return { tracks, totalClips };
}
