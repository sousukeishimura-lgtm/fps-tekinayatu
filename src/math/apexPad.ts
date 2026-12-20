import type {
  AimAssistMode,
  PadAlcSettings,
  PadDeadzonePreset,
  PadResponseCurvePreset,
  PadSettings,
} from '../types/settings';
import { clamp } from './apexFov';

/**
 * Standard Apex Legends Look Sensitivity (1..8) -> base hipfire yaw/pitch & extra turn (deg/s).
 * Values closely mirror well-known community ALC conversions (e.g. 4-3 Linear / 4-3 Classic).
 */
export const PAD_LOOK_PRESET_TABLE: Record<
  number,
  { yaw: number; pitch: number; extraYaw: number; extraPitch: number; rampTime: number; rampDelay: number }
> = {
  1: { yaw: 110, pitch: 82, extraYaw: 0, extraPitch: 0, rampTime: 0, rampDelay: 0 },
  2: { yaw: 140, pitch: 105, extraYaw: 0, extraPitch: 0, rampTime: 0, rampDelay: 0 },
  3: { yaw: 185, pitch: 135, extraYaw: 160, extraPitch: 0, rampTime: 33, rampDelay: 0 },
  4: { yaw: 240, pitch: 175, extraYaw: 220, extraPitch: 0, rampTime: 33, rampDelay: 0 },
  5: { yaw: 310, pitch: 225, extraYaw: 220, extraPitch: 0, rampTime: 25, rampDelay: 0 },
  6: { yaw: 380, pitch: 270, extraYaw: 200, extraPitch: 0, rampTime: 20, rampDelay: 0 },
  7: { yaw: 445, pitch: 315, extraYaw: 170, extraPitch: 0, rampTime: 15, rampDelay: 0 },
  8: { yaw: 500, pitch: 360, extraYaw: 120, extraPitch: 0, rampTime: 10, rampDelay: 0 },
};

/**
 * Standard Apex Legends ADS Sensitivity (1..8) -> base ADS yaw/pitch & extra turn (deg/s).
 */
export const PAD_ADS_PRESET_TABLE: Record<
  number,
  { yaw: number; pitch: number; extraYaw: number; extraPitch: number; rampTime: number; rampDelay: number }
> = {
  1: { yaw: 65, pitch: 48, extraYaw: 0, extraPitch: 0, rampTime: 100, rampDelay: 25 },
  2: { yaw: 88, pitch: 66, extraYaw: 20, extraPitch: 20, rampTime: 100, rampDelay: 25 },
  3: { yaw: 118, pitch: 86, extraYaw: 30, extraPitch: 30, rampTime: 100, rampDelay: 25 },
  4: { yaw: 155, pitch: 112, extraYaw: 35, extraPitch: 35, rampTime: 85, rampDelay: 20 },
  5: { yaw: 198, pitch: 142, extraYaw: 40, extraPitch: 40, rampTime: 70, rampDelay: 15 },
  6: { yaw: 248, pitch: 178, extraYaw: 45, extraPitch: 45, rampTime: 55, rampDelay: 10 },
  7: { yaw: 305, pitch: 215, extraYaw: 50, extraPitch: 50, rampTime: 40, rampDelay: 5 },
  8: { yaw: 365, pitch: 255, extraYaw: 55, extraPitch: 55, rampTime: 25, rampDelay: 0 },
};

export const RESPONSE_CURVE_PRESET_VALUES: Record<
  PadResponseCurvePreset,
  { alcCurve: number; label: string; description: string }
> = {
  linear: { alcCurve: 0, label: 'リニア', description: '入力と出力が直線比例（生操作）' },
  high_velocity: { alcCurve: 5, label: '高速度', description: '立ち上がりが速い軽快な曲線' },
  classic: { alcCurve: 10, label: 'クラシック', description: 'Apex標準の扱いやすい二次曲線' },
  steady: { alcCurve: 15, label: 'ステディ', description: '中央付近がより繊細な安定曲線' },
  fine_aim: { alcCurve: 20, label: 'ファインエイム', description: '微調整重視の急峻な曲線' },
};

export const DEADZONE_PRESET_VALUES: Record<
  PadDeadzonePreset,
  { deadzone: number; label: string }
> = {
  none: { deadzone: 0.0, label: 'なし (0%)' },
  small: { deadzone: 0.05, label: '小 (5%)' },
  large: { deadzone: 0.12, label: '大 (12%)' },
};

export const AIM_ASSIST_STRENGTH: Record<AimAssistMode, number> = {
  off: 0.0,
  pc_04: 0.4,
  console_06: 0.6,
};

export const AIM_ASSIST_LABELS: Record<AimAssistMode, string> = {
  off: 'OFF',
  pc_04: 'PC 0.4',
  console_06: 'CS 0.6',
};

/**
 * Converts Apex ALC responseCurve slider (0..35) to power exponent.
 * 0 = linear (1.0), 10 = classic (~2.0), 20 = fine aim (~3.0).
 */
export function alcCurveToExponent(responseCurve: number): number {
  const safe = clamp(responseCurve, 0, 35);
  return 1.0 + safe * 0.1;
}

/**
 * Resolves unified PadAlcSettings from either standard preset mode or custom ALC mode.
 */
export function resolveEffectivePadProfile(pad: PadSettings): PadAlcSettings {
  if (pad.sensMode === 'alc') {
    return {
      deadzone: clamp(pad.alc.deadzone, 0, 0.35),
      outerThreshold: clamp(pad.alc.outerThreshold, 0.01, 0.3),
      responseCurve: clamp(pad.alc.responseCurve, 0, 35),
      yawSpeed: clamp(pad.alc.yawSpeed, 60, 500),
      pitchSpeed: clamp(pad.alc.pitchSpeed, 50, 500),
      extraYaw: clamp(pad.alc.extraYaw, 0, 250),
      extraPitch: clamp(pad.alc.extraPitch, 0, 250),
      rampUpTime: clamp(pad.alc.rampUpTime, 0, 100),
      rampUpDelay: clamp(pad.alc.rampUpDelay, 0, 100),
      adsYawSpeed: clamp(pad.alc.adsYawSpeed, 40, 500),
      adsPitchSpeed: clamp(pad.alc.adsPitchSpeed, 30, 500),
      adsExtraYaw: clamp(pad.alc.adsExtraYaw, 0, 250),
      adsExtraPitch: clamp(pad.alc.adsExtraPitch, 0, 250),
      adsRampUpTime: clamp(pad.alc.adsRampUpTime, 0, 100),
      adsRampUpDelay: clamp(pad.alc.adsRampUpDelay, 0, 100),
    };
  }

  const lookIdx = clamp(Math.round(pad.lookSens), 1, 8);
  const adsIdx = clamp(Math.round(pad.adsSens), 1, 8);
  const look = PAD_LOOK_PRESET_TABLE[lookIdx] ?? PAD_LOOK_PRESET_TABLE[4];
  const ads = PAD_ADS_PRESET_TABLE[adsIdx] ?? PAD_ADS_PRESET_TABLE[3];
  const dz = DEADZONE_PRESET_VALUES[pad.deadzonePreset]?.deadzone ?? 0.05;
  const curve = RESPONSE_CURVE_PRESET_VALUES[pad.responseCurvePreset]?.alcCurve ?? 10;

  return {
    deadzone: dz,
    outerThreshold: 0.02,
    responseCurve: curve,
    yawSpeed: look.yaw,
    pitchSpeed: look.pitch,
    extraYaw: look.extraYaw,
    extraPitch: look.extraPitch,
    rampUpTime: look.rampTime,
    rampUpDelay: look.rampDelay,
    adsYawSpeed: ads.yaw,
    adsPitchSpeed: ads.pitch,
    adsExtraYaw: ads.extraYaw,
    adsExtraPitch: ads.extraPitch,
    adsRampUpTime: ads.rampTime,
    adsRampUpDelay: ads.rampDelay,
  };
}

export interface StickOutput {
  x: number;
  y: number;
  rawMag: number;
  scaledMag: number;
  curvedMag: number;
  atOuterEdge: boolean;
}

/**
 * Applies circular radial deadzone, outer threshold scaling, and power response curve.
 * Preserves exact directional angle while preventing square-axis deadzone clipping.
 */
export function processStickInput(
  rawX: number,
  rawY: number,
  deadzone: number,
  outerThreshold: number,
  responseCurve: number,
  out: StickOutput,
): StickOutput {
  const dz = clamp(deadzone, 0, 0.35);
  const outer = clamp(outerThreshold, 0.01, 0.3);
  const rawMag = Math.hypot(rawX, rawY);

  if (rawMag <= dz || rawMag < 1e-6) {
    out.x = 0;
    out.y = 0;
    out.rawMag = rawMag;
    out.scaledMag = 0;
    out.curvedMag = 0;
    out.atOuterEdge = false;
    return out;
  }

  const maxUseful = Math.max(dz + 0.05, 1.0 - outer);
  const atOuterEdge = rawMag >= maxUseful;
  const scaledMag = clamp((rawMag - dz) / (maxUseful - dz), 0, 1);
  const exp = alcCurveToExponent(responseCurve);
  const curvedMag = Math.pow(scaledMag, exp);

  const nx = rawX / rawMag;
  const ny = rawY / rawMag;
  out.x = nx * curvedMag;
  out.y = ny * curvedMag;
  out.rawMag = rawMag;
  out.scaledMag = scaledMag;
  out.curvedMag = curvedMag;
  out.atOuterEdge = atOuterEdge;
  return out;
}

export interface ExtraTurnState {
  delayTimerSec: number;
  rampProgress: number; // 0..1
}

/**
 * Updates Apex turning extra yaw/pitch ramp state when right stick hits outer threshold.
 */
export function updateExtraTurnRamp(
  state: ExtraTurnState,
  atOuterEdge: boolean,
  rampUpDelayPct: number,
  rampUpTimePct: number,
  dt: number,
): number {
  const delaySec = clamp(rampUpDelayPct, 0, 100) * 0.005; // 100% -> 0.50s delay
  const rampSec = clamp(rampUpTimePct, 0, 100) * 0.006; // 100% -> 0.60s ramp

  if (!atOuterEdge) {
    state.delayTimerSec = 0;
    state.rampProgress = 0;
    return 0;
  }

  if (state.delayTimerSec < delaySec) {
    state.delayTimerSec += dt;
    state.rampProgress = 0;
    return 0;
  }

  if (rampSec <= 0.001) {
    state.rampProgress = 1;
    return 1;
  }

  state.rampProgress = clamp(state.rampProgress + dt / rampSec, 0, 1);
  return state.rampProgress;
}

export interface AimAssistResult {
  slowdownFactor: number; // 1.0 = no slowdown, lower = stick friction
  rotationalYawDeltaDeg: number;
  rotationalPitchDeltaDeg: number;
  engaged: boolean;
}

/**
 * Pure math solver for Apex-like Aim Assist (slowdown friction + rotational tracking bias).
 * Takes angular separation (degrees) and target's angular velocity (deg/s) relative to camera.
 */
export function computeAimAssistStep(opts: {
  mode: AimAssistMode;
  angularErrorDeg: number;
  bubbleRadiusDeg: number;
  targetYawVelDegPerSec: number;
  targetPitchVelDegPerSec: number;
  hasStickInput: boolean;
  isAds: boolean;
  dt: number;
  out: AimAssistResult;
}): AimAssistResult {
  const strength = AIM_ASSIST_STRENGTH[opts.mode] ?? 0;
  if (strength <= 0 || opts.bubbleRadiusDeg <= 0.01) {
    opts.out.slowdownFactor = 1.0;
    opts.out.rotationalYawDeltaDeg = 0;
    opts.out.rotationalPitchDeltaDeg = 0;
    opts.out.engaged = false;
    return opts.out;
  }

  const ratio = opts.angularErrorDeg / opts.bubbleRadiusDeg;
  if (ratio >= 1.0) {
    opts.out.slowdownFactor = 1.0;
    opts.out.rotationalYawDeltaDeg = 0;
    opts.out.rotationalPitchDeltaDeg = 0;
    opts.out.engaged = false;
    return opts.out;
  }

  // Smooth inner-core falloff (stronger near center of target)
  const falloff = clamp(1 - ratio * ratio, 0, 1);

  // Slowdown / friction reduces stick sensitivity up to ~45% * strength at target core
  const slowdownStrength = opts.isAds ? 0.48 : 0.4;
  opts.out.slowdownFactor = 1.0 - strength * slowdownStrength * falloff;

  // Rotational AA engages when left or right stick has active input (Apex behavior)
  if (opts.hasStickInput) {
    const rotGain = strength * falloff;
    // Cap rotational angular velocity so it assists smoothly without unnatural snapping
    const maxRotSpeedDeg = (opts.isAds ? 75 : 95) * strength;
    const desiredYawVel = clamp(
      opts.targetYawVelDegPerSec * rotGain,
      -maxRotSpeedDeg,
      maxRotSpeedDeg,
    );
    const desiredPitchVel = clamp(
      opts.targetPitchVelDegPerSec * rotGain * 0.55,
      -maxRotSpeedDeg * 0.5,
      maxRotSpeedDeg * 0.5,
    );

    opts.out.rotationalYawDeltaDeg = desiredYawVel * opts.dt;
    opts.out.rotationalPitchDeltaDeg = desiredPitchVel * opts.dt;
  } else {
    opts.out.rotationalYawDeltaDeg = 0;
    opts.out.rotationalPitchDeltaDeg = 0;
  }

  opts.out.engaged = true;
  return opts.out;
}

export function formatPadSummary(pad: PadSettings): string {
  const aa = AIM_ASSIST_LABELS[pad.aimAssist] ?? 'OFF';
  if (pad.sensMode === 'alc') {
    return `ALC · 曲線${Math.round(pad.alc.responseCurve)} · AA ${aa}`;
  }
  const curveName = RESPONSE_CURVE_PRESET_VALUES[pad.responseCurvePreset]?.label ?? 'リニア';
  return `${pad.lookSens}-${pad.adsSens} ${curveName} · AA ${aa}`;
}
