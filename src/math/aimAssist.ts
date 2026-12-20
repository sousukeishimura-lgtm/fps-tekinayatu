import { clamp } from './apexFov';

export const AA_STRENGTH_PRESETS = [
  { value: 0.0, label: '0.0', hint: 'OFF' },
  { value: 0.15, label: '0.15', hint: 'R5弱' },
  { value: 0.3, label: '0.3', hint: '現行PC' },
  { value: 0.4, label: '0.4', hint: '旧PC' },
  { value: 0.6, label: '0.6', hint: 'CS' },
] as const;

export interface TwoLayerAimAssistInput {
  isPadActive: boolean;
  aaStrength: number; // 0.00 - 1.00
  angularErrorDeg: number; // angle from camera center ray to target center
  bubbleAngleDeg: number; // effective target angular bubble radius (deg)
  targetDistanceMeters: number;
  maxDistanceMeters: number; // distance attenuation cutoff
  targetDeltaYawDeg: number; // screen-right relative yaw change from prev -> curr frame
  targetDeltaPitchDeg: number; // screen-up relative pitch change from prev -> curr frame
  leftStickMag: number; // raw left stick magnitude (including drift)
  rightStickMag: number; // raw right stick magnitude (including drift)
  alwaysOnTest?: boolean;
}

export interface TwoLayerAimAssistOutput {
  engaged: boolean; // true when reticle is inside bubble with aaStrength > 0
  rotationalActive: boolean; // true when layer 2 actually applied angular tracking
  bubbleProximity: number; // 0 (edge/outside) .. 1 (dead center)
  slowdownFactor: number; // 1.0 (no slowdown) .. 0.55 (max slowdown)
  assistYawDeg: number; // screen-right yaw delta to add to camera this frame
  assistPitchDeg: number; // screen-up pitch delta to add to camera this frame
}

/**
 * Computes Apex-style 2-layer Aim Assist:
 * - Layer 1 (Reticle Slowdown): smooth sensitivity friction inside target bubble
 * - Layer 2 (Rotational AA, 0ms latency): tracks relative target angle change when
 *   either stick has > 0.01 raw deflection (including zero-deadzone micro drift)
 *   or when `alwaysOnTest` is enabled.
 * Always completely inactive (0.0) on mouse input.
 */
export function computeTwoLayerAimAssist(
  input: TwoLayerAimAssistInput,
  out: TwoLayerAimAssistOutput,
): TwoLayerAimAssistOutput {
  const strength = clamp(input.aaStrength, 0, 1);

  if (
    !input.isPadActive ||
    strength <= 0 ||
    input.bubbleAngleDeg <= 0.01 ||
    input.targetDistanceMeters > input.maxDistanceMeters
  ) {
    out.engaged = false;
    out.rotationalActive = false;
    out.bubbleProximity = 0;
    out.slowdownFactor = 1.0;
    out.assistYawDeg = 0;
    out.assistPitchDeg = 0;
    return out;
  }

  const ratio = input.angularErrorDeg / input.bubbleAngleDeg;
  if (ratio >= 1.0) {
    out.engaged = false;
    out.rotationalActive = false;
    out.bubbleProximity = 0;
    out.slowdownFactor = 1.0;
    out.assistYawDeg = 0;
    out.assistPitchDeg = 0;
    return out;
  }

  // Smooth quadratic falloff from bubble center (1.0) to edge (0.0)
  const rawProximity = clamp(1.0 - ratio * ratio, 0, 1);

  // Smooth distance attenuation over the last 30% of maxDistanceMeters
  const fadeStart = input.maxDistanceMeters * 0.7;
  const distWeight =
    input.targetDistanceMeters <= fadeStart
      ? 1.0
      : clamp(1.0 - (input.targetDistanceMeters - fadeStart) / (input.maxDistanceMeters - fadeStart), 0, 1);

  const bubbleProximity = rawProximity * distWeight;

  // Layer 1: Reticle Slowdown
  const slowdownFactor = 1.0 - 0.45 * strength * bubbleProximity;

  // Layer 2: 0ms-latency Rotational Aim Assist
  // Triggers on raw stick magnitude > 0.01 (preserves micro drift when DZ=0%)
  const stickActive =
    Boolean(input.alwaysOnTest) ||
    input.leftStickMag > 0.01 ||
    input.rightStickMag > 0.01;

  let assistYawDeg = 0;
  let assistPitchDeg = 0;
  let rotationalActive = false;

  if (stickActive) {
    // Smooth edge taper so pulling onto the bubble never snaps abruptly
    const horizontalWeight = bubbleProximity;
    const verticalWeight = bubbleProximity;
    assistYawDeg = input.targetDeltaYawDeg * strength * horizontalWeight;
    assistPitchDeg = input.targetDeltaPitchDeg * (strength * 0.6) * verticalWeight;
    rotationalActive = true;
  }

  out.engaged = bubbleProximity > 0.001;
  out.rotationalActive = rotationalActive && out.engaged;
  out.bubbleProximity = bubbleProximity;
  out.slowdownFactor = slowdownFactor;
  out.assistYawDeg = assistYawDeg;
  out.assistPitchDeg = assistPitchDeg;
  return out;
}

/**
 * Helper to compute angular delta (deg) from camera position to target prev vs curr position.
 * Accounts for player strafing parallax automatically when prevCamPos differs from currCamPos.
 */
export function computeRelativeTargetAngularDelta(opts: {
  prevCamX: number;
  prevCamY: number;
  prevCamZ: number;
  currCamX: number;
  currCamY: number;
  currCamZ: number;
  prevTargetX: number;
  prevTargetY: number;
  prevTargetZ: number;
  currTargetX: number;
  currTargetY: number;
  currTargetZ: number;
}): { deltaYawDeg: number; deltaPitchDeg: number } {
  const prevDx = opts.prevTargetX - opts.prevCamX;
  const prevDy = opts.prevTargetY - opts.prevCamY;
  const prevDz = opts.prevTargetZ - opts.prevCamZ;

  const currDx = opts.currTargetX - opts.currCamX;
  const currDy = opts.currTargetY - opts.currCamY;
  const currDz = opts.currTargetZ - opts.currCamZ;

  // Screen-right yaw angle: atan2(dx, -dz) increases when target moves RIGHT across screen
  const prevYaw = Math.atan2(prevDx, -prevDz);
  const currYaw = Math.atan2(currDx, -currDz);
  let dYawRad = currYaw - prevYaw;
  if (dYawRad > Math.PI) dYawRad -= Math.PI * 2;
  if (dYawRad < -Math.PI) dYawRad += Math.PI * 2;

  const prevHoriz = Math.hypot(prevDx, prevDz);
  const currHoriz = Math.hypot(currDx, currDz);
  const prevPitch = Math.atan2(prevDy, Math.max(1e-4, prevHoriz));
  const currPitch = Math.atan2(currDy, Math.max(1e-4, currHoriz));
  const dPitchRad = currPitch - prevPitch;

  const RAD_TO_DEG = 180 / Math.PI;
  return {
    deltaYawDeg: dYawRad * RAD_TO_DEG,
    deltaPitchDeg: dPitchRad * RAD_TO_DEG,
  };
}
