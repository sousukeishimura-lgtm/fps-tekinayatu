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
    masterVolume: 0.65,
    hitSoundEnabled: true,
    headshotSoundEnabled: true,
    killSoundEnabled: true,
    shootSoundEnabled: true,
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
  private lastShootPlayMs = -999;
  private lastEnemyShootPlayMs = -999;
  private activeCustomVoices = 0;

  private ensureReady(): boolean {
    if (this.settings.masterVolume <= 0) return false;
    if (!this.ctx || !this.masterGain) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
      return false;
    }
    return this.ctx.state === 'running';
  }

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

  public playTestBeep(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => {
        if (!this.ctx) return;
        const t = this.ctx.currentTime;
        this.playTone(920, 1240, 0.06, 0.34, 'triangle', t);
        this.playTone(1380, 1620, 0.08, 0.28, 'sine', t + 0.055);
      });
      return;
    }
    const now = this.ctx.currentTime;
    this.playTone(920, 1240, 0.06, 0.34, 'triangle', now);
    this.playTone(1380, 1620, 0.08, 0.28, 'sine', now + 0.055);
  }

  public playKill(): void {
    if (!this.ensureReady()) return;
    if (!this.settings.killSoundEnabled) return;

    const now = this.ctx!.currentTime;
    this.playTone(640, 960, 0.065, 0.3, 'sine', now);
    this.playTone(1280, 1560, 0.08, 0.24, 'triangle', now + 0.032);
  }

  public playShoot(weaponId?: string): void {
    if (!this.ensureReady()) return;
    if (!this.settings.shootSoundEnabled) return;

    const nowPerf = performance.now();
    if (nowPerf - this.lastShootPlayMs < 28) return;
    this.lastShootPlayMs = nowPerf;

    const now = this.ctx!.currentTime;
    const id = (weaponId ?? '').toLowerCase();

    if (id.includes('wingman') || id.includes('revolver') || id.includes('pistol')) {
      // Heavy Wingman revolver boom + crisp crack
      this.playTone(195, 58, 0.095, 0.36, 'sawtooth', now);
      this.playTone(420, 140, 0.045, 0.22, 'triangle', now);
      this.playFilteredNoise(0.085, 0.34, 'bandpass', 1800, 620, now);
    } else if (id.includes('flatline')) {
      // Deep punchy VK-47 Flatline bark
      this.playTone(175, 68, 0.06, 0.28, 'sawtooth', now);
      this.playFilteredNoise(0.055, 0.28, 'bandpass', 1550, 580, now);
    } else if (id.includes('r99') || id.includes('smg') || id.includes('car') || id.includes('volt')) {
      // Tight high-RPM SMG snap
      this.playTone(280, 115, 0.028, 0.2, 'sawtooth', now);
      this.playFilteredNoise(0.03, 0.24, 'highpass', 2100, 1200, now);
    } else {
      // Crisp R-301 / standard AR rifle crack
      this.playTone(230, 88, 0.042, 0.24, 'sawtooth', now);
      this.playFilteredNoise(0.045, 0.26, 'bandpass', 2350, 880, now);
    }
  }

  public playEnemyShoot(distanceMeters: number): void {
    if (!this.ensureReady()) return;
    if (!this.settings.shootSoundEnabled) return;

    const nowPerf = performance.now();
    if (nowPerf - this.lastEnemyShootPlayMs < 42) return;
    this.lastEnemyShootPlayMs = nowPerf;

    const atten = Math.max(0.22, Math.min(0.85, 1 - (distanceMeters - 4) / 28));
    const now = this.ctx!.currentTime;
    this.playTone(160, 72, 0.04, 0.16 * atten, 'triangle', now);
    this.playFilteredNoise(0.045, 0.22 * atten, 'bandpass', 1450, 520, now);
  }

  public playCountdownTick(isGo: boolean): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    if (isGo) {
      this.playTone(880, 1175, 0.09, 0.3, 'sine', now);
    } else {
      this.playTone(520, 520, 0.06, 0.22, 'sine', now);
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

  private noiseBuffer: AudioBuffer | null = null;

  private ensureNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (this.noiseBuffer) return this.noiseBuffer;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.35);
    const buf = this.ctx.createBuffer(1, length, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private playFilteredNoise(
    durationSec: number,
    peakGain: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    startTime: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const buf = this.ensureNoiseBuffer();
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), startTime + durationSec);
    }

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      env.disconnect();
    };
    src.start(startTime);
    src.stop(startTime + durationSec + 0.02);
  }

  /** Distinct Apex shield hit vs flesh hit feedback */
  public playDuelHit(isHeadshot: boolean, hitArmor: boolean): void {
    if (!this.ensureReady()) return;

    const nowPerf = performance.now();
    const now = this.ctx!.currentTime;
    if (isHeadshot) {
      if (!this.settings.headshotSoundEnabled) return;
      if (nowPerf - this.lastHsPlayMs < MIN_RETRIGGER_MS) return;
      this.lastHsPlayMs = nowPerf;
      if (this.settings.useCustomHeadshotSound && this.customHeadshotBuffer) {
        this.playBufferVoice(this.customHeadshotBuffer, 0.78);
        return;
      }
      this.playTone(1680, 1480, 0.04, 0.34, 'triangle', now);
      this.playTone(2320, 2120, 0.055, 0.28, 'sine', now + 0.018);
      return;
    }

    if (!this.settings.hitSoundEnabled) return;
    if (nowPerf - this.lastHitPlayMs < MIN_RETRIGGER_MS) return;
    this.lastHitPlayMs = nowPerf;
    if (this.settings.useCustomHitSound && this.customHitBuffer) {
      this.playBufferVoice(this.customHitBuffer, 0.75);
      return;
    }

    if (hitArmor) {
      // Metallic shield crunch
      this.playTone(1180, 820, 0.036, 0.3, 'sawtooth', now);
      this.playFilteredNoise(0.034, 0.2, 'highpass', 2400, 1800, now);
    } else {
      // Deeper flesh hit thud
      this.playTone(540, 260, 0.042, 0.36, 'triangle', now);
    }
  }

  /** Signature Apex armor-break glass shatter + resonant sub impact */
  public playShieldCrack(isSelf = false): void {
    if (!this.ensureReady()) return;

    const now = this.ctx!.currentTime;
    const pitchScale = isSelf ? 0.78 : 1.0;
    this.playFilteredNoise(0.25, isSelf ? 0.44 : 0.38, 'bandpass', 4200 * pitchScale, 1400 * pitchScale, now);
    this.playTone(1760 * pitchScale, 520 * pitchScale, 0.12, 0.3, 'sawtooth', now);
    this.playTone(2480 * pitchScale, 1180 * pitchScale, 0.15, 0.22, 'triangle', now + 0.025);
    this.playTone(150 * pitchScale, 58, 0.17, 0.34, 'sine', now);
  }

  public playPlayerDamaged(hitShield: boolean): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    if (hitShield) {
      this.playTone(360, 180, 0.05, 0.26, 'sawtooth', now);
    } else {
      this.playTone(185, 78, 0.065, 0.34, 'triangle', now);
    }
  }

  public playBatteryPulse(gainScale = 1.0): void {
    if (!this.ensureReady()) return;
    if (gainScale <= 0.02) return;
    const now = this.ctx!.currentTime;
    const g = Math.min(1, gainScale);
    this.playTone(320, 620, 0.18, 0.17 * g, 'sine', now);
    this.playTone(640, 940, 0.16, 0.1 * g, 'triangle', now + 0.02);
  }

  public playHealComplete(): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    this.playTone(587, 880, 0.085, 0.28, 'sine', now);
    this.playTone(880, 1175, 0.15, 0.3, 'triangle', now + 0.07);
  }

  public playWeaponSwap(): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    this.playTone(420, 690, 0.045, 0.2, 'triangle', now);
    this.playFilteredNoise(0.045, 0.14, 'highpass', 1800, 2600, now + 0.02);
  }

  public playReload(phase: 'start' | 'done'): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    if (phase === 'start') {
      this.playTone(320, 210, 0.05, 0.22, 'square', now);
    } else {
      this.playTone(520, 740, 0.045, 0.24, 'triangle', now);
      this.playTone(760, 980, 0.055, 0.22, 'triangle', now + 0.045);
    }
  }

  public playSlide(): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    this.playFilteredNoise(0.22, 0.2, 'bandpass', 950, 380, now);
  }

  public playRoundBanner(won: boolean): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    if (won) {
      this.playTone(523, 659, 0.11, 0.28, 'triangle', now);
      this.playTone(659, 1046, 0.19, 0.3, 'sine', now + 0.09);
    } else {
      this.playTone(392, 293, 0.15, 0.28, 'sawtooth', now);
      this.playTone(293, 196, 0.24, 0.25, 'triangle', now + 0.12);
    }
  }

  public playBuildPlace(pieceType: 'wall' | 'floor' | 'ramp' | 'cone'): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    const baseFreq =
      pieceType === 'wall'
        ? 195
        : pieceType === 'floor'
          ? 165
          : pieceType === 'ramp'
            ? 220
            : 250;
    this.playTone(baseFreq, baseFreq * 0.55, 0.055, 0.28, 'triangle', now);
    this.playFilteredNoise(0.05, 0.22, 'bandpass', 1100, 480, now);
  }

  public playBuildSelectTile(): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    this.playTone(1120, 1480, 0.028, 0.16, 'sine', now);
  }

  public playBuildEditConfirm(isReset: boolean): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    if (isReset) {
      this.playTone(940, 520, 0.055, 0.24, 'triangle', now);
      this.playFilteredNoise(0.04, 0.15, 'highpass', 1800, 900, now);
    } else {
      this.playTone(580, 960, 0.045, 0.22, 'triangle', now);
      this.playTone(960, 1280, 0.045, 0.18, 'sine', now + 0.025);
    }
  }

  public playBuildDamage(): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    this.playTone(240, 110, 0.04, 0.2, 'square', now);
    this.playFilteredNoise(0.035, 0.18, 'bandpass', 950, 400, now);
  }

  public playBuildDestroy(): void {
    if (!this.ensureReady()) return;
    const now = this.ctx!.currentTime;
    this.playTone(150, 48, 0.16, 0.34, 'sawtooth', now);
    this.playFilteredNoise(0.18, 0.32, 'bandpass', 1250, 320, now);
  }

  public playPumpShotgun(): void {
    if (!this.ensureReady()) return;
    if (!this.settings.shootSoundEnabled) return;
    const now = this.ctx!.currentTime;
    // Deep punchy shotgun boom + crisp pellet crack + quick pump rack click
    this.playTone(135, 42, 0.14, 0.44, 'sawtooth', now);
    this.playTone(320, 88, 0.065, 0.28, 'triangle', now);
    this.playFilteredNoise(0.13, 0.42, 'bandpass', 1650, 420, now);
    // Subtle pump rack mechanical click after 0.22s
    this.playTone(520, 740, 0.032, 0.12, 'triangle', now + 0.22);
    this.playTone(680, 480, 0.032, 0.12, 'triangle', now + 0.28);
  }

  public dispose(): void {
    this.customHitBuffer = null;
    this.customHeadshotBuffer = null;
    this.pendingHitDataUrl = null;
    this.pendingHeadshotDataUrl = null;
    this.noiseBuffer = null;
    this.activeCustomVoices = 0;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.limiter = null;
    }
  }
}
