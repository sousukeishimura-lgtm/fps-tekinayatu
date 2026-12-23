import type {
  CharacterProfile,
  CustomProfileStore,
  DodgeProfile,
  PlaylistProfile,
  ResolvedScenario,
  ScenarioCategory,
  ScenarioProfile,
  WeaponProfile,
} from '../types/profiles';

export const CATEGORY_LABELS: Record<ScenarioCategory, string> = {
  tracking: '追従',
  reactive: '反応',
  clicking: 'クリック',
  movement: '移動射撃',
  switching: '切替',
};

// ---------------------------------------------------------------------------
// 1. Character Profiles (Small / Medium / Large / Capsule / Sphere)
// ---------------------------------------------------------------------------
export const PRESET_CHARACTERS: readonly CharacterProfile[] = [
  {
    id: 'char_capsule_225',
    name: 'カプセル (HP 225)',
    maxHp: 225,
    moveSpeed: 5.2,
    hitboxPreset: 'capsule',
    scale: 1.0,
    partMultipliers: { head: 1.0, body: 1.0, legs: 1.0 },
    crouchHeightRatio: 0.65,
  },
  {
    id: 'char_human_small_200',
    name: '小体格・レイス相当 (HP 200)',
    maxHp: 200,
    moveSpeed: 5.8,
    hitboxPreset: 'humanoid_small',
    scale: 1.0,
    partMultipliers: { head: 1.5, body: 1.0, legs: 0.8 },
    crouchHeightRatio: 0.62,
  },
  {
    id: 'char_human_med_200',
    name: '中体格・バンガ相当 (HP 200)',
    maxHp: 200,
    moveSpeed: 5.5,
    hitboxPreset: 'humanoid_medium',
    scale: 1.15,
    partMultipliers: { head: 1.5, body: 1.0, legs: 0.8 },
    crouchHeightRatio: 0.62,
  },
  {
    id: 'char_human_large_225',
    name: '大体格・ジブ相当 (HP 225)',
    maxHp: 225,
    moveSpeed: 5.1,
    hitboxPreset: 'humanoid_large',
    scale: 1.42,
    partMultipliers: { head: 1.5, body: 1.0, legs: 0.8 },
    crouchHeightRatio: 0.64,
  },
  {
    id: 'char_human_switch_150',
    name: '切替ターゲット中 (HP 150)',
    maxHp: 150,
    moveSpeed: 3.4,
    hitboxPreset: 'humanoid_medium',
    scale: 1.08,
    partMultipliers: { head: 1.5, body: 1.0, legs: 0.8 },
    crouchHeightRatio: 0.62,
  },
  {
    id: 'char_sphere_45',
    name: '立体クリック球体 (HP 45)',
    maxHp: 45,
    moveSpeed: 4.2,
    hitboxPreset: 'sphere',
    scale: 1.0,
    partMultipliers: { head: 2.0, body: 1.0, legs: 1.0 },
    crouchHeightRatio: 1.0,
  },
];

// ---------------------------------------------------------------------------
// 2. Weapon Profiles (Hitscan base + Apex-equivalent AR / SMG / Pistol)
// ---------------------------------------------------------------------------
export const PRESET_WEAPONS: readonly WeaponProfile[] = [
  {
    id: 'wpn_track_base',
    name: '基礎追従（無反動・無限）',
    fireMode: 'auto',
    rpm: 800,
    damage: 14,
    magSize: 0,
    reloadTimeSec: 0,
    ballistics: { type: 'hitscan', projectileSpeed: 800, gravity: 0 },
    recoil: { enabled: false, verticalPerShotDeg: 0, horizontalJitterDeg: 0 },
    recoilSmoothing: { enabled: true, yawSpeedThresholdDegPerSec: 3.7, reductionRatio: 0.9 },
  },
  {
    id: 'wpn_r99',
    name: 'R-99 相当 (1080 RPM / 11 dmg)',
    fireMode: 'auto',
    rpm: 1080,
    damage: 11,
    magSize: 0,
    reloadTimeSec: 1.4,
    ballistics: { type: 'hitscan', projectileSpeed: 533, gravity: 20 },
    recoil: {
      enabled: false,
      verticalPerShotDeg: 0.36,
      horizontalJitterDeg: 0.12,
      pattern: [
        [0, 0.38], [0.05, 0.4], [-0.08, 0.42], [0.1, 0.44], [0.14, 0.42],
        [-0.12, 0.36], [-0.18, 0.34], [0.1, 0.3], [0.16, 0.28], [-0.08, 0.26],
      ],
    },
    recoilSmoothing: { enabled: true, yawSpeedThresholdDegPerSec: 3.7, reductionRatio: 0.92 },
  },
  {
    id: 'wpn_r301',
    name: 'R-301 相当 (810 RPM / 14 dmg)',
    fireMode: 'auto',
    rpm: 810,
    damage: 14,
    magSize: 0,
    reloadTimeSec: 1.8,
    ballistics: { type: 'hitscan', projectileSpeed: 736, gravity: 17.5 },
    recoil: {
      enabled: false,
      verticalPerShotDeg: 0.32,
      horizontalJitterDeg: 0.1,
      pattern: [
        [0, 0.34], [0.06, 0.35], [0.08, 0.36], [-0.1, 0.33], [-0.14, 0.3],
        [-0.08, 0.28], [0.12, 0.25], [0.16, 0.22], [-0.06, 0.2], [0.04, 0.18],
      ],
    },
    recoilSmoothing: { enabled: true, yawSpeedThresholdDegPerSec: 3.7, reductionRatio: 0.92 },
  },
  {
    id: 'wpn_flatline',
    name: 'Flatline 相当 (600 RPM / 18 dmg)',
    fireMode: 'auto',
    rpm: 600,
    damage: 18,
    magSize: 0,
    reloadTimeSec: 2.1,
    ballistics: { type: 'projectile', projectileSpeed: 660, gravity: 19 },
    recoil: {
      enabled: true,
      verticalPerShotDeg: 0.48,
      horizontalJitterDeg: 0.22,
      pattern: [
        [-0.12, 0.5], [-0.18, 0.48], [0.22, 0.46], [0.25, 0.4], [-0.26, 0.38],
        [-0.2, 0.34], [0.18, 0.32], [0.24, 0.3], [-0.16, 0.28], [-0.12, 0.26],
      ],
    },
    recoilSmoothing: { enabled: true, yawSpeedThresholdDegPerSec: 3.7, reductionRatio: 0.9 },
  },
  {
    id: 'wpn_wingman',
    name: 'Wingman 相当 (156 RPM / 45 dmg)',
    fireMode: 'semi',
    rpm: 156,
    damage: 45,
    magSize: 0,
    reloadTimeSec: 1.5,
    ballistics: { type: 'hitscan', projectileSpeed: 457, gravity: 21 },
    recoil: { enabled: false, verticalPerShotDeg: 0.9, horizontalJitterDeg: 0.1 },
    recoilSmoothing: { enabled: false, yawSpeedThresholdDegPerSec: 3.7, reductionRatio: 0.5 },
  },
];

// ---------------------------------------------------------------------------
// 3. Dodge Profiles
// ---------------------------------------------------------------------------
export const PRESET_DODGES: readonly DodgeProfile[] = [
  {
    id: 'dodge_smooth_mid',
    name: '中距離滑らか加減速',
    minStrafeTime: 1.4,
    maxStrafeTime: 3.0,
    acceleration: 9.0,
    speedMin: 3.6,
    speedMax: 5.8,
    depthMovementRatio: 0.35,
    jumpProbability: 0,
    jumpVelocity: 0,
    gravity: 0,
    crouchStrafeProbability: 0,
    crouchDurationRange: [0.3, 0.5],
    mirrorBias: 0,
    wallBounce: true,
  },
  {
    id: 'dodge_close_reactive',
    name: '近距離高速・しゃがみ混ぜ',
    minStrafeTime: 0.25,
    maxStrafeTime: 0.85,
    acceleration: 38.0,
    speedMin: 4.8,
    speedMax: 6.8,
    depthMovementRatio: 0.2,
    jumpProbability: 0,
    jumpVelocity: 0,
    gravity: 0,
    crouchStrafeProbability: 0.28,
    crouchDurationRange: [0.22, 0.55],
    mirrorBias: 0,
    wallBounce: true,
  },
  {
    id: 'dodge_cqc_duel',
    name: '超近接・密着レレレ＆屈伸',
    minStrafeTime: 0.24,
    maxStrafeTime: 0.72,
    acceleration: 34.0,
    speedMin: 3.4,
    speedMax: 5.0,
    depthMovementRatio: 0.25,
    jumpProbability: 0.08,
    jumpVelocity: 5.0,
    gravity: 15.5,
    crouchStrafeProbability: 0.38,
    crouchDurationRange: [0.22, 0.5],
    mirrorBias: -0.4,
    wallBounce: true,
  },
  {
    id: 'dodge_parabolic_click',
    name: '横移動＋放物線ジャンプ',
    minStrafeTime: 0.8,
    maxStrafeTime: 2.3,
    acceleration: 18.0,
    speedMin: 2.8,
    speedMax: 4.9,
    depthMovementRatio: 0.2,
    jumpProbability: 0.95,
    jumpVelocity: 6.4,
    gravity: 13.5,
    crouchStrafeProbability: 0,
    crouchDurationRange: [0, 0],
    mirrorBias: 0,
    wallBounce: true,
  },
  {
    id: 'dodge_mirror_duel',
    name: '対人レレレ（アンチミラー寄り）',
    minStrafeTime: 0.35,
    maxStrafeTime: 1.05,
    acceleration: 32.0,
    speedMin: 4.5,
    speedMax: 6.3,
    depthMovementRatio: 0.28,
    jumpProbability: 0.12,
    jumpVelocity: 5.5,
    gravity: 15.0,
    crouchStrafeProbability: 0.35,
    crouchDurationRange: [0.25, 0.52],
    mirrorBias: -0.45,
    wallBounce: true,
  },
  {
    id: 'dodge_switch_glide',
    name: '中距離ゆっくり切替移動',
    minStrafeTime: 1.6,
    maxStrafeTime: 3.4,
    acceleration: 11.0,
    speedMin: 2.1,
    speedMax: 3.6,
    depthMovementRatio: 0.15,
    jumpProbability: 0,
    jumpVelocity: 0,
    gravity: 0,
    crouchStrafeProbability: 0.1,
    crouchDurationRange: [0.35, 0.65],
    mirrorBias: 0,
    wallBounce: true,
  },
];

// ---------------------------------------------------------------------------
// 4. Scenario Profiles (All 5 categories = 6 presets including R-301/Flatline)
// ---------------------------------------------------------------------------
export const PRESET_SCENARIOS: readonly ScenarioProfile[] = [
  {
    id: 'smooth_tracking',
    name: '滑らか追従',
    englishName: 'Smooth Tracking',
    category: 'tracking',
    description: '中距離（18〜24m）を滑らかに加減速・切り返すカプセルを追従。リロードなし無限マガジン。',
    tag: '800 RPM · 14 DMG · HP 225',
    durationSec: 60,
    allowPlayerMove: false,
    playerMoveSpeed: 0,
    weaponId: 'wpn_track_base',
    bot: {
      characterId: 'char_capsule_225',
      dodgeId: 'dodge_smooth_mid',
      count: 1,
      spawnBounds: { minDistance: 18, maxDistance: 24, lateralBound: 7.5, minHeight: 0, maxHeight: 0 },
      respawnDelayMs: 0,
    },
    scoringRule: { killBonus: 50, headshotScoreMultiplier: 1.5, legScoreMultiplier: 0.8 },
  },
  {
    id: 'close_fast_strafes',
    name: '近距離反応追従',
    englishName: 'Close Fast Strafes',
    category: 'reactive',
    description: '近距離（5〜8.5m）で高加速度＋しゃがみ屈伸を行う小体格ヒューマノイド。頭/胴/脚判定あり。',
    tag: '5〜8.5m · 1080 RPM · 小体格',
    durationSec: 60,
    allowPlayerMove: false,
    playerMoveSpeed: 0,
    weaponId: 'wpn_r99',
    bot: {
      characterId: 'char_human_small_200',
      dodgeId: 'dodge_close_reactive',
      count: 1,
      spawnBounds: { minDistance: 5.0, maxDistance: 8.5, lateralBound: 4.5, minHeight: 0, maxHeight: 0 },
      respawnDelayMs: 0,
    },
    scoringRule: { killBonus: 60, headshotScoreMultiplier: 1.6, legScoreMultiplier: 0.8 },
  },
  {
    id: 'cqc_hipfire_duel',
    name: '超近接腰撃ち',
    englishName: 'CQC Hipfire',
    category: 'reactive',
    description: '2.8〜5.2m の至近距離で密着レレレ＆屈伸する小体格ターゲット。WASD移動有効で実戦のインファイトを再現。',
    tag: '2.8〜5.2m · WASD有効 · 小体格',
    durationSec: 60,
    allowPlayerMove: true,
    playerMoveSpeed: 5.6,
    weaponId: 'wpn_r99',
    bot: {
      characterId: 'char_human_small_200',
      dodgeId: 'dodge_cqc_duel',
      count: 1,
      spawnBounds: { minDistance: 2.8, maxDistance: 5.2, lateralBound: 3.4, minHeight: 0, maxHeight: 0 },
      respawnDelayMs: 0,
    },
    scoringRule: { killBonus: 70, headshotScoreMultiplier: 1.6, legScoreMultiplier: 0.8 },
  },
  {
    id: 'dynamic_clicking',
    name: '動的・立体クリック',
    englishName: 'Dynamic Clicking',
    category: 'clicking',
    description: '横移動と放物線ジャンプを行う5体の小型ターゲットを単発（Wingman相当）で撃破。',
    tag: '156 RPM · 45 DMG · 5体同時',
    durationSec: 60,
    allowPlayerMove: false,
    playerMoveSpeed: 0,
    weaponId: 'wpn_wingman',
    bot: {
      characterId: 'char_sphere_45',
      dodgeId: 'dodge_parabolic_click',
      count: 5,
      spawnBounds: { minDistance: 14, maxDistance: 22, lateralBound: 8.5, minHeight: 0.25, maxHeight: 2.5 },
      respawnDelayMs: 0,
    },
    scoringRule: { killBonus: 50, headshotScoreMultiplier: 2.0, legScoreMultiplier: 1.0 },
  },
  {
    id: 'movement_dodge_tracking',
    name: '移動射撃（レレレ）',
    englishName: 'Movement / Dodge',
    category: 'movement',
    description: 'WASD移動・Spaceジャンプ・Ctrl/Cしゃがみ有効。アンチミラー気味の敵にR-301相当でリコイルスムージング練習。',
    tag: 'WASD有効 · R-301 · HP 200',
    durationSec: 60,
    allowPlayerMove: true,
    playerMoveSpeed: 5.8,
    weaponId: 'wpn_r301',
    bot: {
      characterId: 'char_human_med_200',
      dodgeId: 'dodge_mirror_duel',
      count: 1,
      spawnBounds: { minDistance: 9.5, maxDistance: 16, lateralBound: 7.0, minHeight: 0, maxHeight: 0 },
      respawnDelayMs: 0,
    },
    scoringRule: { killBonus: 65, headshotScoreMultiplier: 1.6, legScoreMultiplier: 0.8 },
  },
  {
    id: 'target_switching',
    name: 'ターゲット切替',
    englishName: 'Target Switching',
    category: 'switching',
    description: '中距離の4体（HP 150）を撃破した瞬間に即座に次へ高速フリック＆追従する連続切替練習。',
    tag: '4体同時 · HP 150 · R-301',
    durationSec: 60,
    allowPlayerMove: false,
    playerMoveSpeed: 0,
    weaponId: 'wpn_r301',
    bot: {
      characterId: 'char_human_switch_150',
      dodgeId: 'dodge_switch_glide',
      count: 4,
      spawnBounds: { minDistance: 14, maxDistance: 21, lateralBound: 9.5, minHeight: 0, maxHeight: 0 },
      respawnDelayMs: 0,
    },
    scoringRule: { killBonus: 80, headshotScoreMultiplier: 1.5, legScoreMultiplier: 0.8 },
  },
  {
    id: 'flatline_recoil_practice',
    name: '実体弾AR実戦追従',
    englishName: 'AR Ballistics',
    category: 'tracking',
    description: 'Flatline相当（実体弾・重力落下・リコイル＆スムージングON）で中距離ストレイフを狙う実戦練習。',
    tag: '実体弾 · 600 RPM · リコイルON',
    durationSec: 60,
    allowPlayerMove: true,
    playerMoveSpeed: 5.2,
    weaponId: 'wpn_flatline',
    bot: {
      characterId: 'char_human_med_200',
      dodgeId: 'dodge_smooth_mid',
      count: 1,
      spawnBounds: { minDistance: 18, maxDistance: 26, lateralBound: 8.0, minHeight: 0, maxHeight: 0 },
      respawnDelayMs: 0,
    },
    scoringRule: { killBonus: 70, headshotScoreMultiplier: 1.75, legScoreMultiplier: 0.8 },
  },
  {
    id: 'long_range_ar_beam',
    name: '遠距離ARビーム',
    englishName: 'Long-Range Beam',
    category: 'tracking',
    description: '34〜50mの遠距離レンジで2x/3x/4xスコープ追従と精密マイクロ調整を鍛えるロングレンジ種目。',
    tag: '遠距離 34–50m · R-301 · 2x–4x推奨',
    durationSec: 60,
    allowPlayerMove: false,
    playerMoveSpeed: 0,
    weaponId: 'wpn_r301',
    bot: {
      characterId: 'char_human_med_200',
      dodgeId: 'dodge_smooth_mid',
      count: 1,
      spawnBounds: { minDistance: 34, maxDistance: 50, lateralBound: 12.0, minHeight: 0, maxHeight: 0 },
      respawnDelayMs: 0,
    },
    scoringRule: { killBonus: 90, headshotScoreMultiplier: 1.75, legScoreMultiplier: 0.8 },
  },
];

// ---------------------------------------------------------------------------
// 5. Initial Daily Playlists
// ---------------------------------------------------------------------------
export const PRESET_PLAYLISTS: readonly PlaylistProfile[] = [
  {
    id: 'pl_close_smg_daily',
    name: 'Apex 近距離SMG日課',
    description: '超近接腰撃ち ×1 → 近距離反応追従 ×1 → 移動射撃 ×2 → ターゲット切替 ×1（計5セット）',
    items: [
      { scenarioId: 'cqc_hipfire_duel', repeatCount: 1 },
      { scenarioId: 'close_fast_strafes', repeatCount: 1 },
      { scenarioId: 'movement_dodge_tracking', repeatCount: 2 },
      { scenarioId: 'target_switching', repeatCount: 1 },
    ],
  },
  {
    id: 'pl_mid_ar_daily',
    name: 'Apex 中距離AR＆基礎日課',
    description: '滑らか追従 ×2 → ターゲット切替 ×2 → 動的・立体クリック ×1（計5セット）',
    items: [
      { scenarioId: 'smooth_tracking', repeatCount: 2 },
      { scenarioId: 'target_switching', repeatCount: 2 },
      { scenarioId: 'dynamic_clicking', repeatCount: 1 },
    ],
  },
];

// ---------------------------------------------------------------------------
// Lookup & Resolution Helpers
// ---------------------------------------------------------------------------
export function getAllCharacters(custom?: CustomProfileStore): CharacterProfile[] {
  return [...PRESET_CHARACTERS, ...(custom?.characters ?? [])];
}

export function getAllWeapons(custom?: CustomProfileStore): WeaponProfile[] {
  return [...PRESET_WEAPONS, ...(custom?.weapons ?? [])];
}

export function getAllDodges(custom?: CustomProfileStore): DodgeProfile[] {
  return [...PRESET_DODGES, ...(custom?.dodges ?? [])];
}

export function getAllScenarios(custom?: CustomProfileStore): ScenarioProfile[] {
  return [...PRESET_SCENARIOS, ...(custom?.scenarios ?? [])];
}

export function getAllPlaylists(custom?: CustomProfileStore): PlaylistProfile[] {
  return [...PRESET_PLAYLISTS, ...(custom?.playlists ?? [])];
}

export function resolveScenario(
  scenarioId: string | null | undefined,
  custom?: CustomProfileStore,
): ResolvedScenario {
  const scenarios = getAllScenarios(custom);
  const scenario =
    scenarios.find((s) => s.id === scenarioId) ?? PRESET_SCENARIOS[0];

  const chars = getAllCharacters(custom);
  const weapons = getAllWeapons(custom);
  const dodges = getAllDodges(custom);

  const character =
    chars.find((c) => c.id === scenario.bot.characterId) ?? PRESET_CHARACTERS[0];
  const weapon =
    weapons.find((w) => w.id === scenario.weaponId) ?? PRESET_WEAPONS[0];
  const dodge =
    dodges.find((d) => d.id === scenario.bot.dodgeId) ?? PRESET_DODGES[0];

  return { scenario, character, weapon, dodge };
}

export function flattenPlaylistQueue(playlist: PlaylistProfile): string[] {
  const queue: string[] = [];
  for (const item of playlist.items) {
    const reps = Math.max(1, Math.min(20, Math.floor(item.repeatCount || 1)));
    for (let i = 0; i < reps; i++) {
      queue.push(item.scenarioId);
    }
  }
  return queue;
}
