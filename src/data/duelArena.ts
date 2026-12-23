import type { CoverBoxDef, DuelMapBounds, DuelMapDef, DuelMapId, DuelWeaponId } from '../types/duel';
import type { WeaponProfile } from '../types/profiles';

const CLASSIC_ARENA_BOUNDS: DuelMapBounds = {
  minX: -11.5,
  maxX: 11.5,
  minZ: -22.5,
  maxZ: 4.5,
  /** Behind player_pillar_left (x = -4.8, back face z = -2.45): 100% occluded with both peek lanes visible */
  playerSpawnX: -4.8,
  playerSpawnZ: -1.2,
  /** Title-screen showcase camera overlooking the full cover arena */
  titlePreviewX: 0,
  titlePreviewY: 1.85,
  titlePreviewZ: 2.1,
  /** Behind bot_pillar_left (x = -4.8, back face z = -14.55) */
  botSpawnX: -4.8,
  botSpawnZ: -15.45,
};

/**
 * Symmetrical 1v1 Tactical Cover Arena (8m–18m engagement lanes).
 * - Center head-glitch crate (1.12m tall): standing exposes upper torso/head, crouching gives full cover.
 * - Left & right symmetrical tall pillars (2.8m tall, 2.4m wide): guaranteed behind-cover spawn, battery healing & jiggle peeking.
 * - Far flank boxes (1.6m tall): angled side pushes & slide-peek routes.
 */
const CLASSIC_COVER_BOXES: readonly CoverBoxDef[] = [
  // Center double-sided head-glitch crate
  {
    id: 'center_headglitch',
    kind: 'head_glitch',
    x: 0,
    z: -8.5,
    width: 3.4,
    height: 1.12,
    depth: 1.2,
    botHideX: 0,
    botHideZ: -10.3,
    botPeekLeftX: -2.35,
    botPeekRightX: 2.35,
  },
  // Player-side symmetrical tall pillars (also serve as behind-cover round start positions)
  {
    id: 'player_pillar_left',
    kind: 'full_pillar',
    x: -4.8,
    z: -3.2,
    width: 2.4,
    height: 2.8,
    depth: 1.5,
  },
  {
    id: 'player_pillar_right',
    kind: 'full_pillar',
    x: 4.8,
    z: -3.2,
    width: 2.4,
    height: 2.8,
    depth: 1.5,
  },
  // Bot-side symmetrical tall pillars (primary cover for bot start, jiggle peeks & battery heals)
  {
    id: 'bot_pillar_left',
    kind: 'full_pillar',
    x: -4.8,
    z: -13.8,
    width: 2.4,
    height: 2.8,
    depth: 1.5,
    botHideX: -4.8,
    botHideZ: -15.45,
    botPeekLeftX: -6.7,
    botPeekRightX: -2.9,
  },
  {
    id: 'bot_pillar_right',
    kind: 'full_pillar',
    x: 4.8,
    z: -13.8,
    width: 2.4,
    height: 2.8,
    depth: 1.5,
    botHideX: 4.8,
    botHideZ: -15.45,
    botPeekLeftX: 2.9,
    botPeekRightX: 6.7,
  },
  // Mid-lane flank boxes (create close-quarters slide push lanes)
  {
    id: 'flank_left',
    kind: 'flank_box',
    x: -8.2,
    z: -8.5,
    width: 1.8,
    height: 1.6,
    depth: 2.4,
    botHideX: -8.2,
    botHideZ: -10.8,
    botPeekLeftX: -9.6,
    botPeekRightX: -6.5,
  },
  {
    id: 'flank_right',
    kind: 'flank_box',
    x: 8.2,
    z: -8.5,
    width: 1.8,
    height: 1.6,
    depth: 2.4,
    botHideX: 8.2,
    botHideZ: -10.8,
    botPeekLeftX: 6.5,
    botPeekRightX: 9.6,
  },
];

/**
 * CQC Pit (5m–13m): Tight indoor box-fight warehouse for SMG / Wingman slide-peeks.
 */
const CQC_PIT_BOUNDS: DuelMapBounds = {
  minX: -8.5,
  maxX: 8.5,
  minZ: -16.0,
  maxZ: 2.6,
  playerSpawnX: -3.6,
  playerSpawnZ: 0.1,
  titlePreviewX: 0,
  titlePreviewY: 1.9,
  titlePreviewZ: 1.7,
  botSpawnX: -3.6,
  botSpawnZ: -11.8,
};

const CQC_PIT_COVERS: readonly CoverBoxDef[] = [
  {
    id: 'center_headglitch',
    kind: 'head_glitch',
    x: 0,
    z: -6.0,
    width: 2.6,
    height: 1.1,
    depth: 1.1,
    botHideX: 0,
    botHideZ: -7.6,
    botPeekLeftX: -1.9,
    botPeekRightX: 1.9,
  },
  {
    id: 'player_pillar_left',
    kind: 'full_pillar',
    x: -3.6,
    z: -1.8,
    width: 2.4,
    height: 2.8,
    depth: 1.3,
  },
  {
    id: 'player_pillar_right',
    kind: 'full_pillar',
    x: 3.6,
    z: -1.8,
    width: 2.4,
    height: 2.8,
    depth: 1.3,
  },
  {
    id: 'bot_pillar_left',
    kind: 'full_pillar',
    x: -3.6,
    z: -10.2,
    width: 2.4,
    height: 2.8,
    depth: 1.3,
    botHideX: -3.6,
    botHideZ: -11.8,
    botPeekLeftX: -5.4,
    botPeekRightX: -1.8,
  },
  {
    id: 'bot_pillar_right',
    kind: 'full_pillar',
    x: 3.6,
    z: -10.2,
    width: 2.4,
    height: 2.8,
    depth: 1.3,
    botHideX: 3.6,
    botHideZ: -11.8,
    botPeekLeftX: 1.8,
    botPeekRightX: 5.4,
  },
  {
    id: 'flank_left',
    kind: 'flank_box',
    x: -6.2,
    z: -6.0,
    width: 1.6,
    height: 1.65,
    depth: 2.0,
    botHideX: -6.2,
    botHideZ: -8.0,
    botPeekLeftX: -7.4,
    botPeekRightX: -4.7,
  },
  {
    id: 'flank_right',
    kind: 'flank_box',
    x: 6.2,
    z: -6.0,
    width: 1.6,
    height: 1.65,
    depth: 2.0,
    botHideX: 6.2,
    botHideZ: -8.0,
    botPeekLeftX: 4.7,
    botPeekRightX: 7.4,
  },
];

/**
 * Mid-Long Corridor (16m–32m): Staggered head-glitches & deep flank cover for AR / 2x–3x duels.
 */
const LONG_CORRIDOR_BOUNDS: DuelMapBounds = {
  minX: -13.0,
  maxX: 13.0,
  minZ: -36.5,
  maxZ: 5.5,
  playerSpawnX: -5.4,
  playerSpawnZ: -2.4,
  titlePreviewX: 0,
  titlePreviewY: 2.15,
  titlePreviewZ: 3.4,
  botSpawnX: -5.4,
  botSpawnZ: -28.4,
};

const LONG_CORRIDOR_COVERS: readonly CoverBoxDef[] = [
  {
    id: 'center_headglitch',
    kind: 'head_glitch',
    x: 0,
    z: -15.5,
    width: 4.2,
    height: 1.14,
    depth: 1.3,
    botHideX: 0,
    botHideZ: -17.4,
    botPeekLeftX: -2.9,
    botPeekRightX: 2.9,
  },
  {
    id: 'player_pillar_left',
    kind: 'full_pillar',
    x: -5.4,
    z: -4.5,
    width: 2.6,
    height: 2.8,
    depth: 1.6,
  },
  {
    id: 'player_pillar_right',
    kind: 'full_pillar',
    x: 5.4,
    z: -4.5,
    width: 2.6,
    height: 2.8,
    depth: 1.6,
  },
  {
    id: 'bot_pillar_left',
    kind: 'full_pillar',
    x: -5.4,
    z: -26.5,
    width: 2.6,
    height: 2.8,
    depth: 1.6,
    botHideX: -5.4,
    botHideZ: -28.4,
    botPeekLeftX: -7.5,
    botPeekRightX: -3.3,
  },
  {
    id: 'bot_pillar_right',
    kind: 'full_pillar',
    x: 5.4,
    z: -26.5,
    width: 2.6,
    height: 2.8,
    depth: 1.6,
    botHideX: 5.4,
    botHideZ: -28.4,
    botPeekLeftX: 3.3,
    botPeekRightX: 7.5,
  },
  {
    id: 'mid_stagger_left',
    kind: 'flank_box',
    x: -9.4,
    z: -12.8,
    width: 2.0,
    height: 1.85,
    depth: 2.4,
    botHideX: -9.4,
    botHideZ: -15.2,
    botPeekLeftX: -11.2,
    botPeekRightX: -7.4,
  },
  {
    id: 'mid_stagger_right',
    kind: 'flank_box',
    x: 9.4,
    z: -18.2,
    width: 2.0,
    height: 1.85,
    depth: 2.4,
    botHideX: 9.4,
    botHideZ: -20.6,
    botPeekLeftX: 7.4,
    botPeekRightX: 11.2,
  },
  {
    id: 'mid_crate_left',
    kind: 'head_glitch',
    x: -4.2,
    z: -18.8,
    width: 2.8,
    height: 1.12,
    depth: 1.1,
    botHideX: -4.2,
    botHideZ: -20.5,
    botPeekLeftX: -6.3,
    botPeekRightX: -2.1,
  },
  {
    id: 'mid_crate_right',
    kind: 'head_glitch',
    x: 4.2,
    z: -12.2,
    width: 2.8,
    height: 1.12,
    depth: 1.1,
  },
];

/**
 * Crossfire Ridge (24m–44m): Deep long-range arena with central bunker & flank ridges for 2x–4x duels.
 */
const CROSSFIRE_RIDGE_BOUNDS: DuelMapBounds = {
  minX: -14.5,
  maxX: 14.5,
  minZ: -50.0,
  maxZ: 6.0,
  playerSpawnX: -6.0,
  playerSpawnZ: -2.4,
  titlePreviewX: 0,
  titlePreviewY: 2.4,
  titlePreviewZ: 4.0,
  botSpawnX: -6.0,
  botSpawnZ: -40.5,
};

const CROSSFIRE_RIDGE_COVERS: readonly CoverBoxDef[] = [
  {
    id: 'center_bunker',
    kind: 'full_pillar',
    x: 0,
    z: -21.5,
    width: 4.4,
    height: 2.5,
    depth: 2.0,
    botHideX: 0,
    botHideZ: -23.8,
    botPeekLeftX: -3.2,
    botPeekRightX: 3.2,
  },
  {
    id: 'player_pillar_left',
    kind: 'full_pillar',
    x: -6.0,
    z: -4.5,
    width: 2.8,
    height: 2.8,
    depth: 1.6,
  },
  {
    id: 'player_pillar_right',
    kind: 'full_pillar',
    x: 6.0,
    z: -4.5,
    width: 2.8,
    height: 2.8,
    depth: 1.6,
  },
  {
    id: 'bot_pillar_left',
    kind: 'full_pillar',
    x: -6.0,
    z: -38.5,
    width: 2.8,
    height: 2.8,
    depth: 1.6,
    botHideX: -6.0,
    botHideZ: -40.5,
    botPeekLeftX: -8.3,
    botPeekRightX: -3.7,
  },
  {
    id: 'bot_pillar_right',
    kind: 'full_pillar',
    x: 6.0,
    z: -38.5,
    width: 2.8,
    height: 2.8,
    depth: 1.6,
    botHideX: 6.0,
    botHideZ: -40.5,
    botPeekLeftX: 3.7,
    botPeekRightX: 8.3,
  },
  {
    id: 'ridge_wall_left',
    kind: 'head_glitch',
    x: -7.8,
    z: -21.5,
    width: 3.4,
    height: 1.14,
    depth: 1.2,
    botHideX: -7.8,
    botHideZ: -23.4,
    botPeekLeftX: -10.3,
    botPeekRightX: -5.3,
  },
  {
    id: 'ridge_wall_right',
    kind: 'head_glitch',
    x: 7.8,
    z: -21.5,
    width: 3.4,
    height: 1.14,
    depth: 1.2,
    botHideX: 7.8,
    botHideZ: -23.4,
    botPeekLeftX: 5.3,
    botPeekRightX: 10.3,
  },
  {
    id: 'forward_flank_left',
    kind: 'flank_box',
    x: -10.8,
    z: -13.5,
    width: 2.2,
    height: 1.9,
    depth: 2.4,
  },
  {
    id: 'forward_flank_right',
    kind: 'flank_box',
    x: 10.8,
    z: -29.5,
    width: 2.2,
    height: 1.9,
    depth: 2.4,
    botHideX: 10.8,
    botHideZ: -31.9,
    botPeekLeftX: 8.6,
    botPeekRightX: 12.6,
  },
  {
    id: 'bot_mid_headglitch',
    kind: 'head_glitch',
    x: 0,
    z: -31.5,
    width: 3.6,
    height: 1.14,
    depth: 1.2,
    botHideX: 0,
    botHideZ: -33.3,
    botPeekLeftX: -2.6,
    botPeekRightX: 2.6,
  },
];

export const DUEL_MAPS: Record<DuelMapId, DuelMapDef> = {
  cqc_pit: {
    id: 'cqc_pit',
    name: '超近接ピット',
    shortName: 'CQCピット',
    rangeTag: '5–13m',
    description: 'SMG・ウィングマンの至近距離スライド撃ちと瞬発ピーク向け',
    bounds: CQC_PIT_BOUNDS,
    covers: CQC_PIT_COVERS,
    preferredRangeMin: 4.0,
    preferredRangeMax: 9.0,
    closeDuelDist: 6.2,
  },
  classic_arena: {
    id: 'classic_arena',
    name: 'クラシックアリーナ',
    shortName: 'クラシック',
    rangeTag: '8–18m',
    description: '中央頭出し＋左右ピラーの王道1v1シンメトリー構造',
    bounds: CLASSIC_ARENA_BOUNDS,
    covers: CLASSIC_COVER_BOXES,
    preferredRangeMin: 5.5,
    preferredRangeMax: 13.5,
    closeDuelDist: 7.8,
  },
  long_corridor: {
    id: 'long_corridor',
    name: '中遠回廊',
    shortName: '中遠回廊',
    rangeTag: '16–32m',
    description: '段差遮蔽と複数頭出しが並ぶAR 2x–3x 中遠距離戦向け',
    bounds: LONG_CORRIDOR_BOUNDS,
    covers: LONG_CORRIDOR_COVERS,
    preferredRangeMin: 12.0,
    preferredRangeMax: 24.0,
    closeDuelDist: 9.5,
  },
  crossfire_ridge: {
    id: 'crossfire_ridge',
    name: 'ロングレンジ要塞',
    shortName: 'ロング要塞',
    rangeTag: '24–44m',
    description: '中央バンカーと深い遠距離レーンで中遠リコイル・スコープ精度を鍛える',
    bounds: CROSSFIRE_RIDGE_BOUNDS,
    covers: CROSSFIRE_RIDGE_COVERS,
    preferredRangeMin: 18.0,
    preferredRangeMax: 35.0,
    closeDuelDist: 11.0,
  },
};

export function getDuelMap(mapId?: DuelMapId): DuelMapDef {
  return (mapId && DUEL_MAPS[mapId]) || DUEL_MAPS.classic_arena;
}

/** Backwards-compatible aliases pointing to classic_arena */
export const DUEL_ARENA_BOUNDS = CLASSIC_ARENA_BOUNDS;
export const DUEL_COVER_BOXES: readonly CoverBoxDef[] = CLASSIC_COVER_BOXES;

export interface DuelWeaponMeta {
  id: DuelWeaponId;
  shortName: string;
  role: 'primary' | 'secondary';
  profile: WeaponProfile;
  headshotMultiplier: number;
  legMultiplier: number;
}

export const DUEL_WEAPONS: Record<DuelWeaponId, DuelWeaponMeta> = {
  duel_r301: {
    id: 'duel_r301',
    shortName: 'R-301',
    role: 'primary',
    headshotMultiplier: 1.75,
    legMultiplier: 0.75,
    profile: {
      id: 'duel_r301',
      name: 'R-301 カービン (28発 / 14 dmg)',
      fireMode: 'auto',
      rpm: 810,
      damage: 14,
      magSize: 28,
      reloadTimeSec: 2.1,
      ballistics: { type: 'hitscan', projectileSpeed: 736, gravity: 17.5 },
      recoil: {
        enabled: true,
        verticalPerShotDeg: 0.32,
        horizontalJitterDeg: 0.1,
        pattern: [
          [0, 0.34], [0.06, 0.35], [0.08, 0.36], [-0.1, 0.33], [-0.14, 0.3],
          [-0.08, 0.28], [0.12, 0.25], [0.16, 0.22], [-0.06, 0.2], [0.04, 0.18],
        ],
      },
      recoilSmoothing: { enabled: true, yawSpeedThresholdDegPerSec: 3.7, reductionRatio: 0.92 },
    },
  },
  duel_flatline: {
    id: 'duel_flatline',
    shortName: 'FLATLINE',
    role: 'primary',
    headshotMultiplier: 1.75,
    legMultiplier: 0.75,
    profile: {
      id: 'duel_flatline',
      name: 'VK-47 フラットライン (25発 / 18 dmg)',
      fireMode: 'auto',
      rpm: 600,
      damage: 18,
      magSize: 25,
      reloadTimeSec: 2.35,
      ballistics: { type: 'hitscan', projectileSpeed: 660, gravity: 19 },
      recoil: {
        enabled: true,
        verticalPerShotDeg: 0.44,
        horizontalJitterDeg: 0.2,
        pattern: [
          [-0.12, 0.48], [-0.18, 0.46], [0.22, 0.44], [0.24, 0.38], [-0.24, 0.36],
          [-0.18, 0.32], [0.18, 0.3], [0.22, 0.28], [-0.14, 0.26], [-0.1, 0.24],
        ],
      },
      recoilSmoothing: { enabled: true, yawSpeedThresholdDegPerSec: 3.7, reductionRatio: 0.9 },
    },
  },
  duel_r99: {
    id: 'duel_r99',
    shortName: 'R-99',
    role: 'secondary',
    headshotMultiplier: 1.5,
    legMultiplier: 0.8,
    profile: {
      id: 'duel_r99',
      name: 'R-99 SMG (24発 / 11 dmg)',
      fireMode: 'auto',
      rpm: 1080,
      damage: 11,
      magSize: 24,
      reloadTimeSec: 1.85,
      ballistics: { type: 'hitscan', projectileSpeed: 533, gravity: 20 },
      recoil: {
        enabled: true,
        verticalPerShotDeg: 0.36,
        horizontalJitterDeg: 0.12,
        pattern: [
          [0, 0.38], [0.05, 0.4], [-0.08, 0.42], [0.1, 0.44], [0.14, 0.42],
          [-0.12, 0.36], [-0.18, 0.34], [0.1, 0.3], [0.16, 0.28], [-0.08, 0.26],
        ],
      },
      recoilSmoothing: { enabled: true, yawSpeedThresholdDegPerSec: 3.7, reductionRatio: 0.92 },
    },
  },
  duel_wingman: {
    id: 'duel_wingman',
    shortName: 'WINGMAN',
    role: 'secondary',
    headshotMultiplier: 2.0,
    legMultiplier: 0.9,
    profile: {
      id: 'duel_wingman',
      name: 'ウィングマン (6発 / 45 dmg)',
      fireMode: 'semi',
      rpm: 156,
      damage: 45,
      magSize: 6,
      reloadTimeSec: 2.0,
      ballistics: { type: 'hitscan', projectileSpeed: 457, gravity: 21 },
      recoil: { enabled: true, verticalPerShotDeg: 0.85, horizontalJitterDeg: 0.08 },
      recoilSmoothing: { enabled: false, yawSpeedThresholdDegPerSec: 3.7, reductionRatio: 0.5 },
    },
  },
};

export const PRIMARY_DUEL_WEAPON_IDS: readonly DuelWeaponId[] = ['duel_r301', 'duel_flatline'];
export const SECONDARY_DUEL_WEAPON_IDS: readonly DuelWeaponId[] = ['duel_r99', 'duel_wingman'];

/**
 * Resolves XZ cylinder collision against tactical cover AABBs & arena bounds (zero allocation).
 * Enables crisp Apex wall-sliding around pillars and crates without snagging.
 */
export function resolveCircleAabbCollision(
  x: number,
  z: number,
  radius: number,
  boxes: readonly CoverBoxDef[],
  out: { x: number; z: number },
  bounds = DUEL_ARENA_BOUNDS,
): { x: number; z: number } {
  let rx = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, x));
  let rz = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, z));

  // Two relaxation passes handle corner overlaps cleanly
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const halfW = b.width * 0.5;
      const halfD = b.depth * 0.5;
      const minX = b.x - halfW;
      const maxX = b.x + halfW;
      const minZ = b.z - halfD;
      const maxZ = b.z + halfD;

      const closestX = Math.max(minX, Math.min(rx, maxX));
      const closestZ = Math.max(minZ, Math.min(rz, maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Center inside AABB: push out along shallowest axis
          const penLeft = Math.abs(rx - minX);
          const penRight = Math.abs(maxX - rx);
          const penTop = Math.abs(rz - minZ);
          const penBottom = Math.abs(maxZ - rz);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) rx = minX - radius;
          else if (minPen === penRight) rx = maxX + radius;
          else if (minPen === penTop) rz = minZ - radius;
          else rz = maxZ + radius;
        }
      }
    }
    rx = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, rx));
    rz = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, rz));
  }

  out.x = rx;
  out.z = rz;
  return out;
}

/**
 * Exact 3D slab test for ray segment A -> B against one AABB [y: 0..height].
 * Returns hit fraction t in [0, 1] if blocked, or -1 if unobstructed.
 * Zero heap allocations.
 */
export function segmentAabbIntersectT(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  box: CoverBoxDef,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;

  const minX = box.x - box.width * 0.5;
  const maxX = box.x + box.width * 0.5;
  const minY = 0;
  const maxY = box.height;
  const minZ = box.z - box.depth * 0.5;
  const maxZ = box.z + box.depth * 0.5;

  let tMin = 0;
  let tMax = 1;

  // X slab
  if (Math.abs(dx) < 1e-8) {
    if (ax < minX || ax > maxX) return -1;
  } else {
    let t1 = (minX - ax) / dx;
    let t2 = (maxX - ax) / dx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return -1;
  }

  // Y slab
  if (Math.abs(dy) < 1e-8) {
    if (ay < minY || ay > maxY) return -1;
  } else {
    let t1 = (minY - ay) / dy;
    let t2 = (maxY - ay) / dy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return -1;
  }

  // Z slab
  if (Math.abs(dz) < 1e-8) {
    if (az < minZ || az > maxZ) return -1;
  } else {
    let t1 = (minZ - az) / dz;
    let t2 = (maxZ - az) / dz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return -1;
  }

  return tMin <= tMax && tMax >= 0 && tMin <= 1 ? tMin : -1;
}

/**
 * Checks if segment A -> B has unobstructed 3D line of sight across all tactical cover boxes.
 */
export function hasLineOfSight(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  boxes: readonly CoverBoxDef[],
): boolean {
  for (let i = 0; i < boxes.length; i++) {
    if (segmentAabbIntersectT(ax, ay, az, bx, by, bz, boxes[i]) >= 0) {
      return false;
    }
  }
  return true;
}

/**
 * Finds the earliest hit fraction t in [0, 1] along segment A -> B against cover boxes, or -1 if unobstructed.
 */
export function raycastCoverSegmentT(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  boxes: readonly CoverBoxDef[],
): number {
  let bestT = 2;
  for (let i = 0; i < boxes.length; i++) {
    const t = segmentAabbIntersectT(ax, ay, az, bx, by, bz, boxes[i]);
    if (t >= 0 && t < bestT) {
      bestT = t;
    }
  }
  return bestT <= 1 ? bestT : -1;
}
