import type { AppSettings, ScopeId } from '../types/settings';

export interface FovLutPoint {
  menuFov: number;
  clFovScale: number;
}

/**
 * Apex Legends measured Menu FOV (70..110) -> cl_fovScale lookup table.
 * Intermediate values are linearly interpolated.
 */
export const APEX_FOV_LUT: readonly FovLutPoint[] = [
  { menuFov: 70, clFovScale: 1.0 },
  { menuFov: 80, clFovScale: 1.136 },
  { menuFov: 90, clFovScale: 1.27216 },
  { menuFov: 100, clFovScale: 1.411 },
  { menuFov: 104, clFovScale: 1.4675 },
  { menuFov: 110, clFovScale: 1.55 },
];

export interface ScopeSpec {
  id: ScopeId;
  label: string;
  shortLabel: string;
  baseFov43Deg: number;
  description: string;
}

/**
 * Base 4:3 horizontal FOV at cl_fovScale = 1.0 for each Apex optic.
 */
export const APEX_SCOPES: readonly ScopeSpec[] = [
  {
    id: '1x',
    label: '1x (HCOG / ホロ / SMGアイアン)',
    shortLabel: '1x',
    baseFov43Deg: 60.0,
    description: '等倍サイト・SMGアイアン',
  },
  {
    id: 'ar_iron',
    label: 'AR Iron (R-301 等アイアン)',
    shortLabel: 'AR',
    baseFov43Deg: 55.0,
    description: 'アサルトライフル アイアンサイト',
  },
  {
    id: '2x',
    label: '2x HCOG ブルーザー',
    shortLabel: '2x',
    baseFov43Deg: 38.59,
    description: '近中距離 2倍スコープ',
  },
  {
    id: '3x',
    label: '3x HCOG レンジャー',
    shortLabel: '3x',
    baseFov43Deg: 26.28,
    description: '中距離 3倍スコープ',
  },
  {
    id: '4x',
    label: '4x (2x-4x 可変高倍率)',
    shortLabel: '4x',
    baseFov43Deg: 19.86,
    description: '中遠距離 4倍スコープ',
  },
  {
    id: '6x',
    label: '6x スナイパー',
    shortLabel: '6x',
    baseFov43Deg: 13.31,
    description: '遠距離 6倍スコープ',
  },
  {
    id: '8x',
    label: '8x スナイパー (4x-8x)',
    shortLabel: '8x',
    baseFov43Deg: 10.0,
    description: '超遠距離 8倍スコープ',
  },
  {
    id: '10x',
    label: '10x デジタルスレット',
    shortLabel: '10x',
    baseFov43Deg: 8.01,
    description: '最大倍率 10倍スコープ',
  },
];

export const SCOPE_MAP: Record<ScopeId, ScopeSpec> = Object.fromEntries(
  APEX_SCOPES.map((s) => [s.id, s]),
) as Record<ScopeId, ScopeSpec>;

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

/**
 * Converts Apex menu FOV slider value (70..110) to cl_fovScale via linear interpolation.
 */
export function menuFovToClFovScale(menuFov: number): number {
  const f = clamp(menuFov, APEX_FOV_LUT[0].menuFov, APEX_FOV_LUT[APEX_FOV_LUT.length - 1].menuFov);
  for (let i = 0; i < APEX_FOV_LUT.length - 1; i++) {
    const a = APEX_FOV_LUT[i];
    const b = APEX_FOV_LUT[i + 1];
    if (f >= a.menuFov && f <= b.menuFov) {
      const t = (f - a.menuFov) / (b.menuFov - a.menuFov);
      return a.clFovScale + (b.clFovScale - a.clFovScale) * t;
    }
  }
  return APEX_FOV_LUT[APEX_FOV_LUT.length - 1].clFovScale;
}

/**
 * Inverse lookup: cl_fovScale -> approximate Apex menu FOV slider value.
 */
export function clFovScaleToMenuFov(clFovScale: number): number {
  const s = clamp(
    clFovScale,
    APEX_FOV_LUT[0].clFovScale,
    APEX_FOV_LUT[APEX_FOV_LUT.length - 1].clFovScale,
  );
  for (let i = 0; i < APEX_FOV_LUT.length - 1; i++) {
    const a = APEX_FOV_LUT[i];
    const b = APEX_FOV_LUT[i + 1];
    if (s >= a.clFovScale && s <= b.clFovScale) {
      const t = (s - a.clFovScale) / (b.clFovScale - a.clFovScale);
      return a.menuFov + (b.menuFov - a.menuFov) * t;
    }
  }
  return APEX_FOV_LUT[APEX_FOV_LUT.length - 1].menuFov;
}

/**
 * Returns the effective cl_fovScale from current settings.
 */
export function resolveClFovScale(settings: Pick<AppSettings, 'fovMode' | 'menuFov' | 'clFovScale'>): number {
  if (settings.fovMode === 'scale') {
    return clamp(Number.isFinite(settings.clFovScale) ? settings.clFovScale : 1.0, 0.7, 2.0);
  }
  return menuFovToClFovScale(settings.menuFov);
}

/**
 * Converts a 4:3 horizontal FOV (degrees) to vertical FOV (degrees) for Three.js PerspectiveCamera.
 */
export function hfov43ToVfovDeg(hfov43Deg: number): number {
  const clamped = clamp(hfov43Deg, 1, 175);
  return radToDeg(2 * Math.atan((3 / 4) * Math.tan(degToRad(clamped) / 2)));
}

/**
 * Converts a vertical FOV (degrees) to actual 16:9 horizontal FOV (degrees).
 */
export function vfovToHfov169Deg(vfovDeg: number): number {
  const clamped = clamp(vfovDeg, 1, 175);
  return radToDeg(2 * Math.atan((16 / 9) * Math.tan(degToRad(clamped) / 2)));
}

/**
 * Computes hipfire 4:3 HFOV, VFOV (Three.js), and 16:9 HFOV from cl_fovScale.
 */
export function computeHipFov(clFovScale: number): {
  clFovScale: number;
  hfov43Deg: number;
  vfovDeg: number;
  hfov169Deg: number;
} {
  const safeScale = clamp(clFovScale, 0.7, 2.0);
  const hfov43Deg = 70 * safeScale;
  const vfovDeg = hfov43ToVfovDeg(hfov43Deg);
  const hfov169Deg = vfovToHfov169Deg(vfovDeg);
  return {
    clFovScale: safeScale,
    hfov43Deg,
    vfovDeg,
    hfov169Deg,
  };
}

/**
 * Computes exact ADS FOV and MDV 0% (Focal Length Scaling) effective sensitivity.
 */
export function computeAdsSpec(
  hipSens: number,
  clFovScale: number,
  scopeId: ScopeId,
  perOpticMultiplier: number,
): {
  scopeId: ScopeId;
  adsHfov43Deg: number;
  adsVfovDeg: number;
  adsHfov169Deg: number;
  mdv0Ratio: number;
  effectiveAdsSens: number;
} {
  const hip = computeHipFov(clFovScale);
  const scope = SCOPE_MAP[scopeId] ?? SCOPE_MAP['1x'];
  const adsHfov43Deg = scope.baseFov43Deg * hip.clFovScale;
  const adsVfovDeg = hfov43ToVfovDeg(adsHfov43Deg);
  const adsHfov169Deg = vfovToHfov169Deg(adsVfovDeg);

  // MDV 0% / Focal Length Scaling
  const mdv0Ratio =
    Math.tan(degToRad(adsVfovDeg) / 2) / Math.tan(degToRad(hip.vfovDeg) / 2);

  const effectiveAdsSens = hipSens * mdv0Ratio * perOpticMultiplier;

  return {
    scopeId,
    adsHfov43Deg,
    adsVfovDeg,
    adsHfov169Deg,
    mdv0Ratio,
    effectiveAdsSens,
  };
}

export function getPerOpticMultiplier(
  settings: Pick<AppSettings, 'usePerOptic' | 'adsMultiplier' | 'perOpticMultipliers'>,
  scopeId: ScopeId,
): number {
  if (settings.usePerOptic) {
    return settings.perOpticMultipliers[scopeId] ?? 1.0;
  }
  return settings.adsMultiplier;
}
