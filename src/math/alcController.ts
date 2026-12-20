import { clamp } from './apexFov';

export interface AlcParams {
  deadzone: number; // 0.00 - 0.30
  outerThreshold: number; // 0.01 - 0.10 (default 0.02)
  responseCurve: number; // 0 - 30 (0 = Linear, 10 = Classic)
  hipYawSpeed: number; // deg/s
  hipPitchSpeed: number; // deg/s
  hipExtraYawSpeed: number; // deg/s
  hipExtraPitchSpeed: number; // deg/s
  hipRampUpTimeSec: number; // seconds (0 = instant)
  hipRampUpDelaySec: number; // seconds
  adsYawSpeed: number; // deg/s
  adsPitchSpeed: number; // deg/s
  adsExtraYawSpeed: number; // deg/s
  adsExtraPitchSpeed: number; // deg/s
  adsRampUpTimeSec: number; // seconds
  adsRampUpDelaySec: number; // seconds
}

export type AlcPresetId =
  | '3-3_balanced'
  | '4-3_linear_small'
  | '4-3_linear_none'
  | '4-3_classic'
  | 'custom_alc';

export const ALC_PRESETS: Record<Exclude<AlcPresetId, 'custom_alc'>, { label: string; description: string; params: AlcParams }> = {
  '3-3_balanced': {
    label: '3-3 バランス (推奨)',
    description: 'デッドゾーン 4% · 曲線 8 · 落ち着いた腰撃ち速度',
    params: {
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
    },
  },
  '4-3_linear_small': {
    label: '4-3 リニア (小)',
    description: 'デッドゾーン 2% · 曲線 0 · 外径加速 220°/s',
    params: {
      deadzone: 0.02,
      outerThreshold: 0.02,
      responseCurve: 0,
      hipYawSpeed: 223,
      hipPitchSpeed: 160,
      hipExtraYawSpeed: 220,
      hipExtraPitchSpeed: 0,
      hipRampUpTimeSec: 0.32,
      hipRampUpDelaySec: 0.0,
      adsYawSpeed: 110,
      adsPitchSpeed: 75,
      adsExtraYawSpeed: 0,
      adsExtraPitchSpeed: 0,
      adsRampUpTimeSec: 0.0,
      adsRampUpDelaySec: 0.0,
    },
  },
  '4-3_linear_none': {
    label: '4-3 リニア (なし)',
    description: 'デッドゾーン 0% · 生ドリフト保持 · 曲線 0',
    params: {
      deadzone: 0.0,
      outerThreshold: 0.02,
      responseCurve: 0,
      hipYawSpeed: 223,
      hipPitchSpeed: 160,
      hipExtraYawSpeed: 220,
      hipExtraPitchSpeed: 0,
      hipRampUpTimeSec: 0.32,
      hipRampUpDelaySec: 0.0,
      adsYawSpeed: 110,
      adsPitchSpeed: 75,
      adsExtraYawSpeed: 0,
      adsExtraPitchSpeed: 0,
      adsRampUpTimeSec: 0.0,
      adsRampUpDelaySec: 0.0,
    },
  },
  '4-3_classic': {
    label: '4-3 クラシック',
    description: 'デッドゾーン 5% · 曲線 10 · 標準近似',
    params: {
      deadzone: 0.05,
      outerThreshold: 0.02,
      responseCurve: 10,
      hipYawSpeed: 223,
      hipPitchSpeed: 160,
      hipExtraYawSpeed: 220,
      hipExtraPitchSpeed: 0,
      hipRampUpTimeSec: 0.32,
      hipRampUpDelaySec: 0.0,
      adsYawSpeed: 110,
      adsPitchSpeed: 75,
      adsExtraYawSpeed: 0,
      adsExtraPitchSpeed: 0,
      adsRampUpTimeSec: 0.0,
      adsRampUpDelaySec: 0.0,
    },
  },
};

export interface Stage1StickResult {
  rawX: number;
  rawY: number;
  radius: number; // clamped [0..1]
  normalizedMag: number; // m in [0..1]
  unitX: number;
  unitY: number;
  isAtOuter: boolean;
}

export interface AlcStepOutput {
  rawX: number;
  rawY: number;
  radius: number;
  normalizedMag: number; // m
  curvedMag: number; // m'
  unitX: number;
  unitY: number;
  outputX: number; // unitX * m'
  outputY: number; // unitY * m'
  isAtOuter: boolean;
  rampFactor: number; // 0..1
  yawDegPerSec: number;
  pitchDegPerSec: number;
  deltaYawDeg: number;
  deltaPitchDeg: number;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Stage 1: Circular inner deadzone & outer threshold normalization.
 * When deadzone is 0.00, NO hardcoded deadzone is ever applied so true stick drift passes through.
 * Guards against NaN inputs and deadzone + outerThreshold >= 0.95 collapse.
 */
export function normalizeStickStage1(
  rawX: number,
  rawY: number,
  deadzone: number,
  outerThreshold: number,
  out: Stage1StickResult,
): Stage1StickResult {
  const safeRawX = finiteOr(rawX, 0);
  const safeRawY = finiteOr(rawY, 0);
  const dz = clamp(finiteOr(deadzone, 0), 0, 0.9);
  const outer = clamp(finiteOr(outerThreshold, 0.02), 0.01, 0.9);
  // Guarantee at least 0.05 usable travel band even if deadzone + outerThreshold >= 0.95
  const safeOuter = dz + outer >= 0.95 ? Math.max(0.01, 0.95 - dz) : outer;
  const maxUseful = Math.max(dz + 0.05, 1.0 - safeOuter);
  const safeDz = maxUseful - dz < 0.05 ? Math.max(0, maxUseful - 0.05) : dz;

  const r = Math.min(1, Math.hypot(safeRawX, safeRawY));

  out.rawX = safeRawX;
  out.rawY = safeRawY;
  out.radius = r;

  if (r <= safeDz || r === 0) {
    out.normalizedMag = 0;
    out.unitX = 0;
    out.unitY = 0;
    out.isAtOuter = false;
    return out;
  }

  out.normalizedMag = clamp((r - safeDz) / (maxUseful - safeDz), 0, 1);
  out.unitX = safeRawX / r;
  out.unitY = safeRawY / r;
  out.isAtOuter = r >= maxUseful;
  return out;
}

/**
 * Stage 2 exponent mapping:
 * responseCurve = 0  -> exponent 1.0 (Linear)
 * responseCurve = 10 -> exponent 2.6 (Classic)
 */
export function computeAlcCurveExponent(responseCurve: number): number {
  const safe = clamp(finiteOr(responseCurve, 0), 0, 30);
  return 1.0 + (safe / 10) * 1.6;
}

/**
 * Applies the response curve exponent to a normalized stick magnitude [0..1].
 */
export function applyResponseCurveStage2(normalizedMag: number, responseCurve: number): number {
  const m = clamp(finiteOr(normalizedMag, 0), 0, 1);
  if (m === 0) return 0;
  return Math.pow(m, computeAlcCurveExponent(responseCurve));
}

/**
 * Stateful 3-stage Apex ALC controller (tracks outer-edge hold time for extra turn ramp-up).
 */
export class AlcController {
  private outerHoldTimeSec = 0;
  private readonly stage1Scratch: Stage1StickResult = {
    rawX: 0,
    rawY: 0,
    radius: 0,
    normalizedMag: 0,
    unitX: 0,
    unitY: 0,
    isAtOuter: false,
  };

  public reset(): void {
    this.outerHoldTimeSec = 0;
  }

  public getOuterHoldTimeSec(): number {
    return this.outerHoldTimeSec;
  }

  /**
   * Executes all 3 ALC stages for one frame and writes result into `out` (zero-GC).
   * Note: Three.js right-handed Y-up uses negative yaw for turning right, so caller applies
   * `this.yawDeg -= out.deltaYawDeg` (or uses deltaYawDeg as screen-right turn angle).
   */
  public step(opts: {
    rawX: number;
    rawY: number;
    isAds: boolean;
    invertY: boolean;
    scopeScaleMultiplier?: number;
    dt: number;
    params: AlcParams;
    out: AlcStepOutput;
  }): AlcStepOutput {
    const { rawX, rawY, isAds, invertY, params, out } = opts;
    const dt = Number.isFinite(opts.dt) && opts.dt > 0 ? opts.dt : 0;
    const scopeMult = finiteOr(opts.scopeScaleMultiplier ?? 1.0, 1.0);

    // Stage 1: Deadzone & outer threshold normalization
    const s1 = normalizeStickStage1(
      rawX,
      rawY,
      params.deadzone,
      params.outerThreshold,
      this.stage1Scratch,
    );

    // Stage 2: Response curve
    const curvedMag = applyResponseCurveStage2(s1.normalizedMag, params.responseCurve);

    const baseYawSpeed = finiteOr(isAds ? params.adsYawSpeed : params.hipYawSpeed, 0) * scopeMult;
    const basePitchSpeed = finiteOr(isAds ? params.adsPitchSpeed : params.hipPitchSpeed, 0) * scopeMult;
    const extraYawSpeed = finiteOr(isAds ? params.adsExtraYawSpeed : params.hipExtraYawSpeed, 0) * scopeMult;
    const extraPitchSpeed = finiteOr(isAds ? params.adsExtraPitchSpeed : params.hipExtraPitchSpeed, 0) * scopeMult;
    const rampUpDelaySec = Math.max(0, finiteOr(isAds ? params.adsRampUpDelaySec : params.hipRampUpDelaySec, 0));
    const rampUpTimeSec = Math.max(0, finiteOr(isAds ? params.adsRampUpTimeSec : params.hipRampUpTimeSec, 0));

    // Stage 3: Extra turning acceleration ONLY while at outer ring
    let rampFactor = 0;
    if (s1.isAtOuter) {
      this.outerHoldTimeSec += dt;
      if (this.outerHoldTimeSec > rampUpDelaySec) {
        if (rampUpTimeSec <= 1e-4) {
          rampFactor = 1.0;
        } else {
          rampFactor = clamp((this.outerHoldTimeSec - rampUpDelaySec) / rampUpTimeSec, 0, 1);
        }
      }
    } else {
      this.outerHoldTimeSec = 0;
      rampFactor = 0;
    }

    const yawSpeedDegPerSec = (baseYawSpeed + extraYawSpeed * rampFactor) * curvedMag * s1.unitX;
    // Standard: stick up (rawY < 0) looks up (+pitchDeg)
    const rawPitchSign = invertY ? 1 : -1;
    const pitchSpeedDegPerSec =
      (basePitchSpeed + extraPitchSpeed * rampFactor) * curvedMag * s1.unitY * rawPitchSign;

    out.rawX = s1.rawX;
    out.rawY = s1.rawY;
    out.radius = s1.radius;
    out.normalizedMag = s1.normalizedMag;
    out.curvedMag = curvedMag;
    out.unitX = s1.unitX;
    out.unitY = s1.unitY;
    out.outputX = s1.unitX * curvedMag;
    out.outputY = s1.unitY * curvedMag;
    out.isAtOuter = s1.isAtOuter;
    out.rampFactor = rampFactor;
    out.yawDegPerSec = yawSpeedDegPerSec || 0;
    out.pitchDegPerSec = pitchSpeedDegPerSec || 0;
    out.deltaYawDeg = yawSpeedDegPerSec * dt || 0;
    out.deltaPitchDeg = pitchSpeedDegPerSec * dt || 0;
    return out;
  }
}

/**
 * Helper to apply simple circular deadzone to left stick movement while
 * preserving exact analog speed ratio outside the deadzone (and full drift at 0%).
 */
export function normalizeLeftStick(
  rawX: number,
  rawY: number,
  deadzone: number,
): { x: number; y: number; mag: number } {
  const safeX = finiteOr(rawX, 0);
  const safeY = finiteOr(rawY, 0);
  const dz = clamp(finiteOr(deadzone, 0), 0, 0.3);
  const r = Math.min(1, Math.hypot(safeX, safeY));
  if (r <= dz || r === 0) {
    return { x: 0, y: 0, mag: 0 };
  }
  const m = clamp((r - dz) / Math.max(0.05, 1.0 - dz), 0, 1);
  return { x: (safeX / r) * m, y: (safeY / r) * m, mag: m };
}
