import type { BotSpawnBounds, CombatOverrideSettings } from './profiles';
import type { AlcParams, AlcPresetId } from '../math/alcController';

export type FovInputMode = 'menu' | 'scale';

export type ScopeId = '1x' | 'ar_iron' | '2x' | '3x' | '4x' | '6x' | '8x' | '10x';

export type TrainerDistancePreset = 'scenario' | 'cqc' | 'close' | 'mid' | 'long' | 'extreme';

export interface TrainerDistancePresetDef {
  id: TrainerDistancePreset;
  shortLabel: string;
  rangeLabel: string;
  minDistance: number;
  maxDistance: number;
  lateralBound: number;
}

export const TRAINER_DISTANCE_PRESETS: readonly TrainerDistancePresetDef[] = [
  { id: 'scenario', shortLabel: '標準', rangeLabel: '種目標準', minDistance: 0, maxDistance: 0, lateralBound: 0 },
  { id: 'cqc', shortLabel: '至近', rangeLabel: '3.5–7m', minDistance: 3.5, maxDistance: 7.0, lateralBound: 3.8 },
  { id: 'close', shortLabel: '近', rangeLabel: '8–14m', minDistance: 8.0, maxDistance: 14.0, lateralBound: 5.8 },
  { id: 'mid', shortLabel: '中', rangeLabel: '18–26m', minDistance: 18.0, maxDistance: 26.0, lateralBound: 8.5 },
  { id: 'long', shortLabel: '遠', rangeLabel: '32–46m', minDistance: 32.0, maxDistance: 46.0, lateralBound: 12.0 },
  { id: 'extreme', shortLabel: '超遠', rangeLabel: '48–60m', minDistance: 48.0, maxDistance: 60.0, lateralBound: 14.5 },
];

export function resolveTrainerSpawnBounds(
  base: BotSpawnBounds,
  preset: TrainerDistancePreset,
): BotSpawnBounds {
  if (preset === 'scenario') return base;
  const def = TRAINER_DISTANCE_PRESETS.find((p) => p.id === preset);
  if (!def) return base;
  return {
    minDistance: def.minDistance,
    maxDistance: def.maxDistance,
    lateralBound: def.lateralBound,
    minHeight: base.minHeight,
    maxHeight: base.maxHeight,
  };
}

export type AdsBehavior = 'hold' | 'toggle';

export type AdsZoomTransition = 'instant' | 'smooth';

export type CrosshairShape = 'cross' | 'dot' | 'circle' | 'cross_dot';

export type DurationOption = 30 | 60;

export type CountdownOption = 0 | 3;

export type InputDeviceMode = 'auto' | 'mouse' | 'pad';

export type ActiveInputDevice = 'mouse' | 'pad';

export type PadSensMode = 'preset' | 'alc';

export type PadResponseCurvePreset =
  | 'classic'
  | 'steady'
  | 'fine_aim'
  | 'high_velocity'
  | 'linear';

export type PadDeadzonePreset = 'none' | 'small' | 'large';

export type AimAssistMode = 'off' | 'pc_04' | 'console_06';

export type PadButtonLayout = 'default' | 'bumper_jumper' | 'button_puncher';

export interface PadAlcSettings {
  deadzone: number; // 0.0 - 0.35
  outerThreshold: number; // 0.01 - 0.30
  responseCurve: number; // 0 - 35 (0 = linear, 10 = classic)
  yawSpeed: number; // deg/s (110 - 500)
  pitchSpeed: number; // deg/s (75 - 500)
  extraYaw: number; // deg/s (0 - 250)
  extraPitch: number; // deg/s (0 - 250)
  rampUpTime: number; // % (0 - 100, mapped to seconds)
  rampUpDelay: number; // % (0 - 100, mapped to seconds)
  adsYawSpeed: number; // deg/s (60 - 500)
  adsPitchSpeed: number; // deg/s (50 - 500)
  adsExtraYaw: number; // deg/s (0 - 250)
  adsExtraPitch: number; // deg/s (0 - 250)
  adsRampUpTime: number; // % (0 - 100)
  adsRampUpDelay: number; // % (0 - 100)
}

export interface PadSettings {
  inputDeviceMode: InputDeviceMode;
  sensMode: PadSensMode;
  lookSens: number; // 1 - 8 (legacy preset compatibility)
  adsSens: number; // 1 - 8 (legacy preset compatibility)
  responseCurvePreset: PadResponseCurvePreset;
  deadzonePreset: PadDeadzonePreset;
  swapTriggersBumpers: boolean; // false = R2/RT shoot & L2/LT ADS, true = R1/RB & L1/LB
  invertY: boolean;
  aimAssist: AimAssistMode;
  alc: PadAlcSettings;
  // Phase 3 ALC 3-stage & 2-layer Aim Assist fields
  alcPresetId: AlcPresetId;
  alcV3: AlcParams;
  leftStickDeadzone: number; // 0.00 - 0.30
  buttonLayout: PadButtonLayout;
  usePerOpticAdsScale: boolean;
  aaStrength: number; // 0.00 - 1.00 (default 0.30 current PC standard)
  aaBubbleScale: number; // 1.0 - 2.5 (default 1.6)
  aaMaxDistance: number; // 15 - 80m (default 55)
  aaAlwaysOnTest: boolean; // test rotational AA even when sticks are dead zero
  showAaIndicator: boolean; // optional HUD debug AA active badge
}

export interface PerOpticMultipliers {
  '1x': number;
  ar_iron: number;
  '2x': number;
  '3x': number;
  '4x': number;
  '6x': number;
  '8x': number;
  '10x': number;
}

export interface CrosshairSettings {
  shape: CrosshairShape;
  color: string;
  size: number;
  thickness: number;
  gap: number;
  hitColor: string;
  headshotHitColor: string;
  hitmarkerColor: string;
  hitmarkerHeadshotColor: string;
  // Phase 4 custom crosshair image settings
  useCustomImage: boolean;
  customImageSize: number; // px (12 - 128)
  customImageOpacity: number; // 0.2 - 1.0
  customImageOffsetX: number; // px (-20 - +20)
  customImageOffsetY: number; // px (-20 - +20)
  customImageHitScale: number; // 1.0 - 1.5
}

export interface VisualSettings {
  resolutionScale: number;
  targetBodyColor: string;
  targetHeadColor: string;
  arenaWallColor: string;
  arenaGridColor: string;
  showFps: boolean;
  showFrameTime: boolean;
  showTargetHpBar: boolean;
  showDevMetrics: boolean;
}

export interface AudioSettings {
  masterVolume: number;
  hitSoundEnabled: boolean;
  headshotSoundEnabled: boolean;
  killSoundEnabled: boolean;
  shootSoundEnabled: boolean;
  // Phase 4 custom hit/headshot audio toggles
  useCustomHitSound: boolean;
  useCustomHeadshotSound: boolean;
}

export interface InputSettings {
  spikeProtectionEnabled: boolean;
  spikeThreshold: number;
}

export interface AppSettings {
  // Sensitivity
  dpi: number;
  hipSens: number;
  adsMultiplier: number;
  perOpticMultipliers: PerOpticMultipliers;
  usePerOptic: boolean;

  // FOV & ADS
  fovMode: FovInputMode;
  menuFov: number;
  clFovScale: number;
  activeScope: ScopeId;
  /** Optional per-weapon scope overrides for Aim Trainer weapons */
  weaponScopes: Record<string, ScopeId>;
  adsBehavior: AdsBehavior;
  adsZoomTransition: AdsZoomTransition;

  // Session
  durationSec: DurationOption;
  countdownSec: CountdownOption;
  trainerDistancePreset: TrainerDistancePreset;
  playlistAutoAdvance: boolean;
  autoExportCsv: boolean;

  // Sub-sections
  crosshair: CrosshairSettings;
  visual: VisualSettings;
  audio: AudioSettings;
  input: InputSettings;
  pad: PadSettings;
  combat: CombatOverrideSettings;
}

export const SETTINGS_STORAGE_KEY = 'apex_aim_lab_mvp_settings_v1';
export const SETTINGS_TUNING_FLAG_KEY = 'apex_aim_lab_tuning_v2';
export const SETTINGS_RS_REVERT_FLAG_KEY = 'apex_aim_lab_rs_revert_v3';
export const SETTINGS_AUDIO_FIX_FLAG_KEY = 'apex_aim_lab_audio_v4';
export const LAST_SCENARIO_STORAGE_KEY = 'apex_aim_lab_mvp_last_scenario_v1';

export const DEFAULT_PAD_ALC: PadAlcSettings = {
  deadzone: 0.05,
  outerThreshold: 0.02,
  responseCurve: 10,
  yawSpeed: 240,
  pitchSpeed: 180,
  extraYaw: 220,
  extraPitch: 0,
  rampUpTime: 33,
  rampUpDelay: 0,
  adsYawSpeed: 130,
  adsPitchSpeed: 95,
  adsExtraYaw: 30,
  adsExtraPitch: 30,
  adsRampUpTime: 100,
  adsRampUpDelay: 25,
};

export const DEFAULT_ALC_V3_PARAMS: AlcParams = {
  deadzone: 0.04,
  outerThreshold: 0.02,
  responseCurve: 8,
  hipYawSpeed: 155,
  hipPitchSpeed: 112,
  hipExtraYawSpeed: 90,
  hipExtraPitchSpeed: 0,
  hipRampUpTimeSec: 0.35,
  hipRampUpDelaySec: 0.18,
  adsYawSpeed: 90,
  adsPitchSpeed: 64,
  adsExtraYawSpeed: 0,
  adsExtraPitchSpeed: 0,
  adsRampUpTimeSec: 0.0,
  adsRampUpDelaySec: 0.0,
};

export const DEFAULT_PAD_SETTINGS: PadSettings = {
  inputDeviceMode: 'auto',
  sensMode: 'preset',
  lookSens: 4,
  adsSens: 3,
  responseCurvePreset: 'linear',
  deadzonePreset: 'small',
  swapTriggersBumpers: false,
  invertY: false,
  aimAssist: 'pc_04',
  alc: { ...DEFAULT_PAD_ALC },
  alcPresetId: '3-3_balanced',
  alcV3: { ...DEFAULT_ALC_V3_PARAMS },
  leftStickDeadzone: 0.05,
  buttonLayout: 'default',
  usePerOpticAdsScale: true,
  aaStrength: 0.3,
  aaBubbleScale: 1.6,
  aaMaxDistance: 55,
  aaAlwaysOnTest: false,
  showAaIndicator: false,
};

export const DEFAULT_COMBAT_OVERRIDES: CombatOverrideSettings = {
  ballistics: 'scenario',
  recoil: 'scenario',
  recoilScale: 1.0,
  recoilSmoothing: 'scenario',
  smoothingThresholdDegPerSec: 3.7,
  hitboxOverride: 'scenario',
  showTracers: true,
  showSmoothingIndicator: true,
};

export const DEFAULT_SETTINGS: AppSettings = {
  dpi: 800,
  hipSens: 1.0,
  adsMultiplier: 1.0,
  usePerOptic: false,
  perOpticMultipliers: {
    '1x': 1.0,
    ar_iron: 1.0,
    '2x': 1.0,
    '3x': 1.0,
    '4x': 1.0,
    '6x': 1.0,
    '8x': 1.0,
    '10x': 1.0,
  },

  fovMode: 'menu',
  menuFov: 104,
  clFovScale: 1.4675,
  activeScope: '1x',
  weaponScopes: {},
  adsBehavior: 'hold',
  adsZoomTransition: 'instant',

  durationSec: 60,
  countdownSec: 0,
  trainerDistancePreset: 'scenario',
  playlistAutoAdvance: false,
  autoExportCsv: false,

  crosshair: {
    shape: 'cross',
    color: '#00ff88',
    size: 6,
    thickness: 2,
    gap: 3,
    hitColor: '#ff3b5c',
    headshotHitColor: '#ffd43b',
    hitmarkerColor: '#ffffff',
    hitmarkerHeadshotColor: '#ffd43b',
    useCustomImage: false,
    customImageSize: 32,
    customImageOpacity: 1.0,
    customImageOffsetX: 0,
    customImageOffsetY: 0,
    customImageHitScale: 1.15,
  },

  visual: {
    resolutionScale: 1.0,
    targetBodyColor: '#ff2e55',
    targetHeadColor: '#ffd43b',
    arenaWallColor: '#1a1d24',
    arenaGridColor: '#2d3442',
    showFps: true,
    showFrameTime: true,
    showTargetHpBar: true,
    showDevMetrics: false,
  },

  audio: {
    masterVolume: 0.65,
    hitSoundEnabled: true,
    headshotSoundEnabled: true,
    killSoundEnabled: true,
    shootSoundEnabled: true,
    useCustomHitSound: false,
    useCustomHeadshotSound: false,
  },

  input: {
    spikeProtectionEnabled: true,
    spikeThreshold: 400,
  },

  pad: structuredClone(DEFAULT_PAD_SETTINGS),
  combat: structuredClone(DEFAULT_COMBAT_OVERRIDES),
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sanitizeNumber(v: unknown, fallback: number, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function sanitizeBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function sanitizeHexColor(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) return v;
  return fallback;
}

function sanitizeEnum<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;
}

const VALID_SCOPES: readonly ScopeId[] = ['1x', 'ar_iron', '2x', '3x', '4x', '6x', '8x', '10x'];
const VALID_DISTANCE_PRESETS: readonly TrainerDistancePreset[] = [
  'scenario',
  'cqc',
  'close',
  'mid',
  'long',
  'extreme',
];
const VALID_SHAPES: readonly CrosshairShape[] = ['cross', 'dot', 'circle', 'cross_dot'];
const VALID_INPUT_MODES: readonly InputDeviceMode[] = ['auto', 'mouse', 'pad'];
const VALID_ALC_PRESETS: readonly AlcPresetId[] = [
  '3-3_balanced',
  '4-3_linear_small',
  '4-3_linear_none',
  '4-3_classic',
  'custom_alc',
];
const VALID_LAYOUTS: readonly PadButtonLayout[] = ['default', 'bumper_jumper', 'button_puncher'];

/**
 * Safely merges and numerically sanitizes arbitrary persisted JSON into a valid AppSettings.
 * Exported for unit testing corrupted localStorage recovery.
 */
export function sanitizeSettings(raw: unknown): AppSettings {
  const base = structuredClone(DEFAULT_SETTINGS);
  if (!isPlainObject(raw)) return base;

  const perOpticRaw = isPlainObject(raw.perOpticMultipliers) ? raw.perOpticMultipliers : {};
  const chRaw = isPlainObject(raw.crosshair) ? raw.crosshair : {};
  const visRaw = isPlainObject(raw.visual) ? raw.visual : {};
  const audRaw = isPlainObject(raw.audio) ? raw.audio : {};
  const inpRaw = isPlainObject(raw.input) ? raw.input : {};
  const padRaw = isPlainObject(raw.pad) ? raw.pad : {};
  const alcRaw = isPlainObject(padRaw.alc) ? padRaw.alc : {};
  const alcV3Raw = isPlainObject(padRaw.alcV3) ? padRaw.alcV3 : {};
  const comRaw = isPlainObject(raw.combat) ? raw.combat : {};

  const dzV3 = sanitizeNumber(alcV3Raw.deadzone, base.pad.alcV3.deadzone, 0, 0.3);
  const outerV3Raw = sanitizeNumber(alcV3Raw.outerThreshold, base.pad.alcV3.outerThreshold, 0.01, 0.1);
  const safeOuterV3 = Math.max(0.01, Math.min(outerV3Raw, 0.95 - dzV3));

  return {
    dpi: Math.round(sanitizeNumber(raw.dpi, base.dpi, 100, 25600)),
    hipSens: sanitizeNumber(raw.hipSens, base.hipSens, 0.05, 20),
    adsMultiplier: sanitizeNumber(raw.adsMultiplier, base.adsMultiplier, 0.2, 3.0),
    usePerOptic: sanitizeBool(raw.usePerOptic, base.usePerOptic),
    perOpticMultipliers: {
      '1x': sanitizeNumber(perOpticRaw['1x'], base.perOpticMultipliers['1x'], 0.2, 3.0),
      ar_iron: sanitizeNumber(perOpticRaw.ar_iron, base.perOpticMultipliers.ar_iron, 0.2, 3.0),
      '2x': sanitizeNumber(perOpticRaw['2x'], base.perOpticMultipliers['2x'], 0.2, 3.0),
      '3x': sanitizeNumber(perOpticRaw['3x'], base.perOpticMultipliers['3x'], 0.2, 3.0),
      '4x': sanitizeNumber(perOpticRaw['4x'], base.perOpticMultipliers['4x'], 0.2, 3.0),
      '6x': sanitizeNumber(perOpticRaw['6x'], base.perOpticMultipliers['6x'], 0.2, 3.0),
      '8x': sanitizeNumber(perOpticRaw['8x'], base.perOpticMultipliers['8x'], 0.2, 3.0),
      '10x': sanitizeNumber(perOpticRaw['10x'], base.perOpticMultipliers['10x'], 0.2, 3.0),
    },

    fovMode: sanitizeEnum(raw.fovMode, ['menu', 'scale'] as const, base.fovMode),
    menuFov: sanitizeNumber(raw.menuFov, base.menuFov, 70, 110),
    clFovScale: sanitizeNumber(raw.clFovScale, base.clFovScale, 0.7, 2.0),
    activeScope: sanitizeEnum(raw.activeScope, VALID_SCOPES, base.activeScope),
    weaponScopes: (() => {
      const out: Record<string, ScopeId> = {};
      if (isPlainObject(raw.weaponScopes)) {
        for (const [k, v] of Object.entries(raw.weaponScopes)) {
          if (typeof v === 'string' && (VALID_SCOPES as readonly string[]).includes(v)) {
            out[k] = v as ScopeId;
          }
        }
      }
      return out;
    })(),
    adsBehavior: sanitizeEnum(raw.adsBehavior, ['hold', 'toggle'] as const, base.adsBehavior),
    adsZoomTransition: sanitizeEnum(
      raw.adsZoomTransition,
      ['instant', 'smooth'] as const,
      base.adsZoomTransition,
    ),

    durationSec: raw.durationSec === 30 ? 30 : 60,
    countdownSec: raw.countdownSec === 3 ? 3 : 0,
    trainerDistancePreset: sanitizeEnum(
      raw.trainerDistancePreset,
      VALID_DISTANCE_PRESETS,
      base.trainerDistancePreset,
    ),
    playlistAutoAdvance: sanitizeBool(raw.playlistAutoAdvance, base.playlistAutoAdvance),
    autoExportCsv: sanitizeBool(raw.autoExportCsv, base.autoExportCsv),

    crosshair: {
      shape: sanitizeEnum(chRaw.shape, VALID_SHAPES, base.crosshair.shape),
      color: sanitizeHexColor(chRaw.color, base.crosshair.color),
      size: sanitizeNumber(chRaw.size, base.crosshair.size, 2, 18),
      thickness: sanitizeNumber(chRaw.thickness, base.crosshair.thickness, 1, 5),
      gap: sanitizeNumber(chRaw.gap, base.crosshair.gap, 0, 12),
      hitColor: sanitizeHexColor(chRaw.hitColor, base.crosshair.hitColor),
      headshotHitColor: sanitizeHexColor(chRaw.headshotHitColor, base.crosshair.headshotHitColor),
      hitmarkerColor: sanitizeHexColor(chRaw.hitmarkerColor, base.crosshair.hitmarkerColor),
      hitmarkerHeadshotColor: sanitizeHexColor(
        chRaw.hitmarkerHeadshotColor,
        base.crosshair.hitmarkerHeadshotColor,
      ),
      useCustomImage: sanitizeBool(chRaw.useCustomImage, base.crosshair.useCustomImage),
      customImageSize: sanitizeNumber(chRaw.customImageSize, base.crosshair.customImageSize, 12, 128),
      customImageOpacity: sanitizeNumber(
        chRaw.customImageOpacity,
        base.crosshair.customImageOpacity,
        0.2,
        1.0,
      ),
      customImageOffsetX: sanitizeNumber(
        chRaw.customImageOffsetX,
        base.crosshair.customImageOffsetX,
        -20,
        20,
      ),
      customImageOffsetY: sanitizeNumber(
        chRaw.customImageOffsetY,
        base.crosshair.customImageOffsetY,
        -20,
        20,
      ),
      customImageHitScale: sanitizeNumber(
        chRaw.customImageHitScale,
        base.crosshair.customImageHitScale,
        1.0,
        1.5,
      ),
    },

    visual: {
      resolutionScale: sanitizeNumber(visRaw.resolutionScale, base.visual.resolutionScale, 0.5, 1.0),
      targetBodyColor: sanitizeHexColor(visRaw.targetBodyColor, base.visual.targetBodyColor),
      targetHeadColor: sanitizeHexColor(visRaw.targetHeadColor, base.visual.targetHeadColor),
      arenaWallColor: sanitizeHexColor(visRaw.arenaWallColor, base.visual.arenaWallColor),
      arenaGridColor: sanitizeHexColor(visRaw.arenaGridColor, base.visual.arenaGridColor),
      showFps: sanitizeBool(visRaw.showFps, base.visual.showFps),
      showFrameTime: sanitizeBool(visRaw.showFrameTime, base.visual.showFrameTime),
      showTargetHpBar: sanitizeBool(visRaw.showTargetHpBar, base.visual.showTargetHpBar),
      showDevMetrics: sanitizeBool(visRaw.showDevMetrics, base.visual.showDevMetrics),
    },

    audio: {
      masterVolume: sanitizeNumber(audRaw.masterVolume, base.audio.masterVolume, 0, 1),
      hitSoundEnabled: sanitizeBool(audRaw.hitSoundEnabled, base.audio.hitSoundEnabled),
      headshotSoundEnabled: sanitizeBool(
        audRaw.headshotSoundEnabled,
        base.audio.headshotSoundEnabled,
      ),
      killSoundEnabled: sanitizeBool(audRaw.killSoundEnabled, base.audio.killSoundEnabled),
      shootSoundEnabled: sanitizeBool(audRaw.shootSoundEnabled, base.audio.shootSoundEnabled),
      useCustomHitSound: sanitizeBool(audRaw.useCustomHitSound, base.audio.useCustomHitSound),
      useCustomHeadshotSound: sanitizeBool(
        audRaw.useCustomHeadshotSound,
        base.audio.useCustomHeadshotSound,
      ),
    },

    input: {
      spikeProtectionEnabled: sanitizeBool(
        inpRaw.spikeProtectionEnabled,
        base.input.spikeProtectionEnabled,
      ),
      spikeThreshold: Math.round(
        sanitizeNumber(inpRaw.spikeThreshold, base.input.spikeThreshold, 50, 2000),
      ),
    },

    pad: {
      inputDeviceMode: sanitizeEnum(padRaw.inputDeviceMode, VALID_INPUT_MODES, base.pad.inputDeviceMode),
      sensMode: sanitizeEnum(padRaw.sensMode, ['preset', 'alc'] as const, base.pad.sensMode),
      lookSens: sanitizeNumber(padRaw.lookSens, base.pad.lookSens, 1, 8),
      adsSens: sanitizeNumber(padRaw.adsSens, base.pad.adsSens, 1, 8),
      responseCurvePreset: sanitizeEnum(
        padRaw.responseCurvePreset,
        ['classic', 'steady', 'fine_aim', 'high_velocity', 'linear'] as const,
        base.pad.responseCurvePreset,
      ),
      deadzonePreset: sanitizeEnum(
        padRaw.deadzonePreset,
        ['none', 'small', 'large'] as const,
        base.pad.deadzonePreset,
      ),
      swapTriggersBumpers: sanitizeBool(padRaw.swapTriggersBumpers, base.pad.swapTriggersBumpers),
      invertY: sanitizeBool(padRaw.invertY, base.pad.invertY),
      aimAssist: sanitizeEnum(
        padRaw.aimAssist,
        ['off', 'pc_04', 'console_06'] as const,
        base.pad.aimAssist,
      ),
      alc: {
        deadzone: sanitizeNumber(alcRaw.deadzone, base.pad.alc.deadzone, 0, 0.35),
        outerThreshold: sanitizeNumber(alcRaw.outerThreshold, base.pad.alc.outerThreshold, 0.01, 0.3),
        responseCurve: sanitizeNumber(alcRaw.responseCurve, base.pad.alc.responseCurve, 0, 35),
        yawSpeed: sanitizeNumber(alcRaw.yawSpeed, base.pad.alc.yawSpeed, 60, 500),
        pitchSpeed: sanitizeNumber(alcRaw.pitchSpeed, base.pad.alc.pitchSpeed, 50, 500),
        extraYaw: sanitizeNumber(alcRaw.extraYaw, base.pad.alc.extraYaw, 0, 250),
        extraPitch: sanitizeNumber(alcRaw.extraPitch, base.pad.alc.extraPitch, 0, 250),
        rampUpTime: sanitizeNumber(alcRaw.rampUpTime, base.pad.alc.rampUpTime, 0, 100),
        rampUpDelay: sanitizeNumber(alcRaw.rampUpDelay, base.pad.alc.rampUpDelay, 0, 100),
        adsYawSpeed: sanitizeNumber(alcRaw.adsYawSpeed, base.pad.alc.adsYawSpeed, 40, 500),
        adsPitchSpeed: sanitizeNumber(alcRaw.adsPitchSpeed, base.pad.alc.adsPitchSpeed, 40, 500),
        adsExtraYaw: sanitizeNumber(alcRaw.adsExtraYaw, base.pad.alc.adsExtraYaw, 0, 250),
        adsExtraPitch: sanitizeNumber(alcRaw.adsExtraPitch, base.pad.alc.adsExtraPitch, 0, 250),
        adsRampUpTime: sanitizeNumber(alcRaw.adsRampUpTime, base.pad.alc.adsRampUpTime, 0, 100),
        adsRampUpDelay: sanitizeNumber(alcRaw.adsRampUpDelay, base.pad.alc.adsRampUpDelay, 0, 100),
      },
      alcPresetId: sanitizeEnum(padRaw.alcPresetId, VALID_ALC_PRESETS, base.pad.alcPresetId),
      alcV3: {
        deadzone: dzV3,
        outerThreshold: safeOuterV3,
        responseCurve: sanitizeNumber(alcV3Raw.responseCurve, base.pad.alcV3.responseCurve, 0, 30),
        hipYawSpeed: sanitizeNumber(alcV3Raw.hipYawSpeed, base.pad.alcV3.hipYawSpeed, 60, 500),
        hipPitchSpeed: sanitizeNumber(alcV3Raw.hipPitchSpeed, base.pad.alcV3.hipPitchSpeed, 50, 500),
        hipExtraYawSpeed: sanitizeNumber(
          alcV3Raw.hipExtraYawSpeed,
          base.pad.alcV3.hipExtraYawSpeed,
          0,
          250,
        ),
        hipExtraPitchSpeed: sanitizeNumber(
          alcV3Raw.hipExtraPitchSpeed,
          base.pad.alcV3.hipExtraPitchSpeed,
          0,
          250,
        ),
        hipRampUpTimeSec: sanitizeNumber(
          alcV3Raw.hipRampUpTimeSec,
          base.pad.alcV3.hipRampUpTimeSec,
          0,
          2.0,
        ),
        hipRampUpDelaySec: sanitizeNumber(
          alcV3Raw.hipRampUpDelaySec,
          base.pad.alcV3.hipRampUpDelaySec,
          0,
          1.0,
        ),
        adsYawSpeed: sanitizeNumber(alcV3Raw.adsYawSpeed, base.pad.alcV3.adsYawSpeed, 40, 500),
        adsPitchSpeed: sanitizeNumber(alcV3Raw.adsPitchSpeed, base.pad.alcV3.adsPitchSpeed, 30, 500),
        adsExtraYawSpeed: sanitizeNumber(
          alcV3Raw.adsExtraYawSpeed,
          base.pad.alcV3.adsExtraYawSpeed,
          0,
          250,
        ),
        adsExtraPitchSpeed: sanitizeNumber(
          alcV3Raw.adsExtraPitchSpeed,
          base.pad.alcV3.adsExtraPitchSpeed,
          0,
          250,
        ),
        adsRampUpTimeSec: sanitizeNumber(
          alcV3Raw.adsRampUpTimeSec,
          base.pad.alcV3.adsRampUpTimeSec,
          0,
          2.0,
        ),
        adsRampUpDelaySec: sanitizeNumber(
          alcV3Raw.adsRampUpDelaySec,
          base.pad.alcV3.adsRampUpDelaySec,
          0,
          1.0,
        ),
      },
      leftStickDeadzone: sanitizeNumber(padRaw.leftStickDeadzone, base.pad.leftStickDeadzone, 0, 0.3),
      buttonLayout: sanitizeEnum(padRaw.buttonLayout, VALID_LAYOUTS, base.pad.buttonLayout),
      usePerOpticAdsScale: sanitizeBool(padRaw.usePerOpticAdsScale, base.pad.usePerOpticAdsScale),
      aaStrength: sanitizeNumber(padRaw.aaStrength, base.pad.aaStrength, 0, 1.0),
      aaBubbleScale: sanitizeNumber(padRaw.aaBubbleScale, base.pad.aaBubbleScale, 1.0, 2.5),
      aaMaxDistance: sanitizeNumber(padRaw.aaMaxDistance, base.pad.aaMaxDistance, 15, 80),
      aaAlwaysOnTest: sanitizeBool(padRaw.aaAlwaysOnTest, base.pad.aaAlwaysOnTest),
      showAaIndicator: sanitizeBool(padRaw.showAaIndicator, base.pad.showAaIndicator),
    },

    combat: {
      ballistics: sanitizeEnum(
        comRaw.ballistics,
        ['scenario', 'hitscan', 'projectile'] as const,
        base.combat.ballistics,
      ),
      recoil: sanitizeEnum(
        comRaw.recoil,
        ['scenario', 'off', 'on'] as const,
        base.combat.recoil,
      ),
      recoilScale: sanitizeNumber(comRaw.recoilScale, base.combat.recoilScale, 0.2, 3.0),
      recoilSmoothing: sanitizeEnum(
        comRaw.recoilSmoothing,
        ['scenario', 'off', 'on'] as const,
        base.combat.recoilSmoothing,
      ),
      smoothingThresholdDegPerSec: sanitizeNumber(
        comRaw.smoothingThresholdDegPerSec,
        base.combat.smoothingThresholdDegPerSec,
        1.0,
        15.0,
      ),
      hitboxOverride: sanitizeEnum(
        comRaw.hitboxOverride,
        ['scenario', 'humanoid_small', 'humanoid_medium', 'humanoid_large'] as const,
        base.combat.hitboxOverride,
      ),
      showTracers: sanitizeBool(comRaw.showTracers, base.combat.showTracers),
      showSmoothingIndicator: sanitizeBool(
        comRaw.showSmoothingIndicator,
        base.combat.showSmoothingIndicator,
      ),
    },
  };
}

export function loadSettings(): AppSettings {
  try {
    if (typeof localStorage === 'undefined') return structuredClone(DEFAULT_SETTINGS);
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(SETTINGS_TUNING_FLAG_KEY, '1');
      localStorage.setItem(SETTINGS_RS_REVERT_FLAG_KEY, '1');
      localStorage.setItem(SETTINGS_AUDIO_FIX_FLAG_KEY, '1');
      return structuredClone(DEFAULT_SETTINGS);
    }
    const parsed: unknown = JSON.parse(raw);
    const settings = sanitizeSettings(parsed);

    let changed = false;
    // One-time migration for unmodified v1 hipfire sensitivity defaults
    if (!localStorage.getItem(SETTINGS_TUNING_FLAG_KEY)) {
      if (settings.dpi === 800 && Math.abs(settings.hipSens - 1.5) < 1e-6) {
        settings.hipSens = DEFAULT_SETTINGS.hipSens;
        changed = true;
      }
      if (
        settings.pad.alcPresetId === '4-3_linear_small' &&
        settings.pad.alcV3.hipYawSpeed === 223 &&
        settings.pad.alcV3.hipExtraYawSpeed === 220
      ) {
        settings.pad.alcPresetId = '3-3_balanced';
        settings.pad.alcV3 = { ...DEFAULT_ALC_V3_PARAMS };
        changed = true;
      }
      localStorage.setItem(SETTINGS_TUNING_FLAG_KEY, '1');
    }

    // One-time revert of RS threshold from 8.0 back to Apex-standard 3.7
    if (!localStorage.getItem(SETTINGS_RS_REVERT_FLAG_KEY)) {
      if (Math.abs(settings.combat.smoothingThresholdDegPerSec - 8.0) < 1e-6) {
        settings.combat.smoothingThresholdDegPerSec = 3.7;
        changed = true;
      }
      localStorage.setItem(SETTINGS_RS_REVERT_FLAG_KEY, '1');
    }

    // One-time audio upgrade: enable weapon gunfire sounds & clearer default volume
    if (!localStorage.getItem(SETTINGS_AUDIO_FIX_FLAG_KEY)) {
      if (!settings.audio.shootSoundEnabled) {
        settings.audio.shootSoundEnabled = true;
        changed = true;
      }
      if (Math.abs(settings.audio.masterVolume - 0.45) < 1e-6) {
        settings.audio.masterVolume = DEFAULT_SETTINGS.audio.masterVolume;
        changed = true;
      }
      localStorage.setItem(SETTINGS_AUDIO_FIX_FLAG_KEY, '1');
    }

    if (changed) {
      saveSettings(settings);
    }
    return settings;
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
