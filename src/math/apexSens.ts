/**
 * Exact Apex Legends mouse rotation constants (degrees per mouse count).
 */
export const M_YAW = 0.022;
export const M_PITCH = 0.022;

export const MAX_PITCH_DEG = 89;
export const MIN_PITCH_DEG = -89;

export const VALORANT_YAW = 0.07;
export const OW2_YAW = 0.0066;

/**
 * Converts a single frame's accumulated raw mouse delta to yaw/pitch delta angles in degrees.
 */
export function mouseDeltaToAnglesDeg(
  rawDeltaX: number,
  rawDeltaY: number,
  effectiveSens: number,
): { deltaYawDeg: number; deltaPitchDeg: number } {
  return {
    deltaYawDeg: rawDeltaX * effectiveSens * M_YAW,
    deltaPitchDeg: -rawDeltaY * effectiveSens * M_PITCH,
  };
}

/**
 * Computes eDPI = DPI * in-game hipfire sensitivity.
 */
export function computeEdpi(dpi: number, hipSens: number): number {
  return dpi * hipSens;
}

/**
 * Computes physical distance in cm required for a full 360-degree turn.
 * Example: 800 DPI * 1.5 sens = 1200 eDPI -> 34.636 cm/360°
 */
export function computeCmPer360(dpi: number, effectiveSens: number): number {
  const edpi = computeEdpi(dpi, effectiveSens);
  if (!Number.isFinite(edpi) || edpi <= 0) return 0;
  return (360 / (edpi * M_YAW)) * 2.54;
}

/**
 * Converts VALORANT sensitivity to Apex Legends sensitivity.
 */
export function valorantToApexSens(valSens: number): number {
  return valSens * (VALORANT_YAW / M_YAW);
}

/**
 * Converts Overwatch 2 sensitivity to Apex Legends sensitivity.
 */
export function ow2ToApexSens(ow2Sens: number): number {
  return ow2Sens * (OW2_YAW / M_YAW);
}

/**
 * Converts Apex Legends sensitivity to VALORANT sensitivity (helper for display).
 */
export function apexToValorantSens(apexSens: number): number {
  return apexSens * (M_YAW / VALORANT_YAW);
}

/**
 * Converts Apex Legends sensitivity to Overwatch 2 sensitivity (helper for display).
 */
export function apexToOw2Sens(apexSens: number): number {
  return apexSens * (M_YAW / OW2_YAW);
}
