/**
 * Local Web Audio API engine for Timeline Audio Track, Waveform extraction,
 * Auto-Pop Peak Detection, and MediaStream audio muxing into recorded video.
 */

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
  const binSize = Math.max(1, Math.floor(total / numBins));
  const peaks = new Float32Array(numBins);
  let maxPeak = 0.001;

  for (let i = 0; i < numBins; i++) {
    const start = i * binSize;
    const end = Math.min(total, start + binSize);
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

export class TimelineAudioPlayer {
  private source: AudioBufferSourceNode | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private startedAtCtxTime = 0;
  private startedOffsetSec = 0;
  private playing = false;

  public start(buffer: AudioBuffer, offsetSec: number, captureStream = false): MediaStreamTrack | null {
    this.stop();
    if (offsetSec >= buffer.duration - 0.02) {
      return null;
    }
    const ctx = getSharedAudioContext();
    const safeOffset = Math.max(0, offsetSec);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);

    let audioTrack: MediaStreamTrack | null = null;
    if (captureStream) {
      this.dest = ctx.createMediaStreamDestination();
      src.connect(this.dest);
      audioTrack = this.dest.stream.getAudioTracks()[0] || null;
    }

    this.source = src;
    this.startedOffsetSec = safeOffset;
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

    src.start(0, safeOffset);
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
    return this.startedOffsetSec + Math.max(0, sharedAudioCtx.currentTime - this.startedAtCtxTime);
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
