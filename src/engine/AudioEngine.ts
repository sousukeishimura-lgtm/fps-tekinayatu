import type { AudioSettings } from '../types/settings';

export type CustomSoundKind = 'hit' | 'headshot';

const TARGET_NORMALIZED_PEAK = 0.85;
const MIN_RETRIGGER_MS = 35;
const MAX_CONCURRENT_CUSTOM_VOICES = 6;

/**
 * Pure peak-normalization helper (exported for unit tests).
 * Scales audio channel data so absolute peak equals targetPeak (default 0.85).
 */
export function normalizeChannelDataInPlace(
  channels: Float32Array[],
  targetPeak = TARGET_NORMALIZED_PEAK,
): number {
  let maxAbs = 0;
  for (let c = 0; c < channels.length; c++) {
    const data = channels[c];
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > maxAbs) maxAbs = a;
    }
  }
  if (maxAbs < 1e-5) return 0;
  const gain = targetPeak / maxAbs;
  for (let c = 0; c < channels.length; c++) {
    const data = channels[c];
    for (let i = 0; i < data.length; i++) {
      data[i] *= gain;
    }
  }
  return gain;
}

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private settings: AudioSettings = {
    masterVolume: 0.45,
    hitSoundEnabled: true,
    headshotSoundEnabled: true,
    killSoundEnabled: true,
    shootSoundEnabled: false,
    useCustomHitSound: false,
    useCustomHeadshotSound: false,
  };

  // Phase 4 custom audio buffers & anti-clipping voice management
  private customHitBuffer: AudioBuffer | null = null;
  private customHeadshotBuffer: AudioBuffer | null = null;
  private pendingHitDataUrl: string | null = null;
  private pendingHeadshotDataUrl: string | null = null;
  private lastHitPlayMs = -999;
  private lastHsPlayMs = -999;
  private activeCustomVoices = 0;

  public configure(settings: AudioSettings): void {
    this.settings = settings;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(
        Math.max(0, Math.min(1, settings.masterVolume)),
        this.ctx.currentTime,
      );
    }
  }

  public unlock(): void {
    if (!this.ctx) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = Math.max(0, Math.min(1, this.settings.masterVolume));

        // Brickwall-like limiter prevents clipping during high-RPM R-99 continuous hits
        this.limiter = this.ctx.createDynamicsCompressor();
        this.limiter.threshold.value = -6;
        this.limiter.knee.value = 6;
        this.limiter.ratio.value = 12;
        this.limiter.attack.value = 0.002;
        this.limiter.release.value = 0.06;

        this.masterGain.connect(this.limiter);
        this.limiter.connect(this.ctx.destination);
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Ignore autoplay restriction errors until next gesture
      });
    }

    // Decode any deferred custom sound data URLs once AudioContext is available
    if (this.pendingHitDataUrl) {
      const url = this.pendingHitDataUrl;
      this.pendingHitDataUrl = null;
      void this.loadCustomSound('hit', url);
    }
    if (this.pendingHeadshotDataUrl) {
      const url = this.pendingHeadshotDataUrl;
      this.pendingHeadshotDataUrl = null;
      void this.loadCustomSound('headshot', url);
    }
  }

  public hasCustomSound(kind: CustomSoundKind): boolean {
    return kind === 'hit'
      ? Boolean(this.customHitBuffer || this.pendingHitDataUrl)
      : Boolean(this.customHeadshotBuffer || this.pendingHeadshotDataUrl);
  }

  public clearCustomSound(kind: CustomSoundKind): void {
    if (kind === 'hit') {
      this.customHitBuffer = null;
      this.pendingHitDataUrl = null;
    } else {
      this.customHeadshotBuffer = null;
      this.pendingHeadshotDataUrl = null;
    }
  }

  /**
   * Decodes a WAV/MP3/OGG data URL and peak-normalizes it to 0.85 to prevent clipping/loud bursts.
   */
  public async loadCustomSound(
    kind: CustomSoundKind,
    dataUrl: string,
  ): Promise<{ ok: boolean; durationSec?: number; error?: string }> {
    try {
      if (!this.ctx) {
        if (kind === 'hit') this.pendingHitDataUrl = dataUrl;
        else this.pendingHeadshotDataUrl = dataUrl;
        return { ok: true };
      }
      const rawBuf = dataUrlToArrayBuffer(dataUrl);
      const decoded = await this.ctx.decodeAudioData(rawBuf);

      const channels: Float32Array[] = [];
      for (let c = 0; c < decoded.numberOfChannels; c++) {
        channels.push(decoded.getChannelData(c));
      }
      normalizeChannelDataInPlace(channels, TARGET_NORMALIZED_PEAK);

      if (kind === 'hit') {
        this.customHitBuffer = decoded;
      } else {
        this.customHeadshotBuffer = decoded;
      }
      return { ok: true, durationSec: decoded.duration };
    } catch {
      return { ok: false, error: '音声ファイルのデコードに失敗しました（WAV / MP3 / OGG を使用してください）。' };
    }
  }

  public testCustomSound(kind: CustomSoundKind): void {
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const buffer = kind === 'hit' ? this.customHitBuffer : this.customHeadshotBuffer;
    if (buffer) {
      this.playBufferVoice(buffer, 0.72);
    } else {
      this.playHit(kind === 'headshot');
    }
  }

  public playHit(isHeadshot: boolean): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    if (this.settings.masterVolume <= 0) return;

    const nowPerf = performance.now();
    const now = this.ctx.currentTime;

    if (isHeadshot) {
      if (!this.settings.headshotSoundEnabled) return;
      if (nowPerf - this.lastHsPlayMs < MIN_RETRIGGER_MS) return;
      this.lastHsPlayMs = nowPerf;

      if (this.settings.useCustomHeadshotSound && this.customHeadshotBuffer) {
        this.playBufferVoice(this.customHeadshotBuffer, 0.68);
        return;
      }
      // Crisp 1450Hz double-tone headshot chime/tick
      this.playTone(1450, 1450, 0.032, 0.24, 'triangle', now);
      this.playTone(1980, 1880, 0.045, 0.22, 'sine', now + 0.022);
    } else {
      if (!this.settings.hitSoundEnabled) return;
      if (nowPerf - this.lastHitPlayMs < MIN_RETRIGGER_MS) return;
      this.lastHitPlayMs = nowPerf;

      if (this.settings.useCustomHitSound && this.customHitBuffer) {
        this.playBufferVoice(this.customHitBuffer, 0.65);
        return;
      }
      // Clear 900Hz short body tick
      this.playTone(900, 760, 0.03, 0.26, 'triangle', now);
    }
  }

  private playBufferVoice(buffer: AudioBuffer, gainValue: number): void {
    if (!this.ctx || !this.masterGain) return;
    if (this.activeCustomVoices >= MAX_CONCURRENT_CUSTOM_VOICES) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gainValue, this.ctx.currentTime);
    src.connect(env);
    env.connect(this.masterGain);

    this.activeCustomVoices += 1;
    src.onended = () => {
      this.activeCustomVoices = Math.max(0, this.activeCustomVoices - 1);
      src.disconnect();
      env.disconnect();
    };
    src.start();
  }

  public playKill(): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    if (!this.settings.killSoundEnabled || this.settings.masterVolume <= 0) return;

    const now = this.ctx.currentTime;
    this.playTone(640, 960, 0.055, 0.2, 'sine', now);
    this.playTone(1280, 1520, 0.065, 0.16, 'triangle', now + 0.03);
  }

  public playShoot(): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    if (!this.settings.shootSoundEnabled || this.settings.masterVolume <= 0) return;

    const now = this.ctx.currentTime;
    this.playTone(210, 85, 0.025, 0.12, 'sawtooth', now);
  }

  public playCountdownTick(isGo: boolean): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    if (this.settings.masterVolume <= 0) return;
    const now = this.ctx.currentTime;
    if (isGo) {
      this.playTone(880, 1175, 0.08, 0.22, 'sine', now);
    } else {
      this.playTone(520, 520, 0.05, 0.16, 'sine', now);
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    peakGain: number,
    type: OscillatorType,
    startTime: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + durationSec);
    }

    // Fast click-free envelope
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(env);
    env.connect(this.masterGain);

    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.01);
  }

  public dispose(): void {
    this.customHitBuffer = null;
    this.customHeadshotBuffer = null;
    this.pendingHitDataUrl = null;
    this.pendingHeadshotDataUrl = null;
    this.activeCustomVoices = 0;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.limiter = null;
    }
  }
}
