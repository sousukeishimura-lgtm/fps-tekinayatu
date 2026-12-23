import type { ActiveInputDevice, ScopeId } from './settings';

export type AppPlayMode = 'trainer' | 'duel' | 'build';

export type DuelDifficulty = 'beginner' | 'intermediate' | 'master';

export type ArmorTier = 'blue' | 'purple' | 'red';

export type DuelWeaponId = 'duel_r301' | 'duel_flatline' | 'duel_r99' | 'duel_wingman';

export type DuelMatchFormat = 'bo5' | 'bo9' | 'endless';

export type DuelMapId = 'classic_arena' | 'cqc_pit' | 'long_corridor' | 'crossfire_ridge';

export type HealType = 'battery' | 'syringe';

export type CoverBoxKind = 'head_glitch' | 'full_pillar' | 'flank_box';

export type BotAiState =
  | 'engage_strafe'
  | 'cover_peek'
  | 'retreat_cover'
  | 'heal_battery'
  | 'aggressive_push'
  | 'reload_cover';

export type DuelRoundOutcome = 'player_win' | 'bot_win';

export const DUEL_MAP_IDS: readonly DuelMapId[] = [
  'cqc_pit',
  'classic_arena',
  'long_corridor',
  'crossfire_ridge',
];

export const DUEL_SCOPE_CHOICES: readonly ScopeId[] = ['ar_iron', '1x', '2x', '3x', '4x'];

export const DEFAULT_DUEL_WEAPON_SCOPES: Record<DuelWeaponId, ScopeId> = {
  duel_r301: '2x',
  duel_flatline: '2x',
  duel_r99: '1x',
  duel_wingman: '1x',
};

export const ARMOR_TIER_MAX_SHIELD: Record<ArmorTier, number> = {
  blue: 75,
  purple: 100,
  red: 125,
};

export const ARMOR_TIER_CELLS: Record<ArmorTier, number> = {
  blue: 3,
  purple: 4,
  red: 5,
};

export const ARMOR_TIER_COLORS: Record<ArmorTier, string> = {
  blue: '#38bdf8',
  purple: '#a855f7',
  red: '#ef4444',
};

export const ARMOR_TIER_LABELS: Record<ArmorTier, string> = {
  blue: '青アーマー (75)',
  purple: '紫アーマー (100)',
  red: '赤アーマー (125)',
};

export const DUEL_DIFFICULTY_LABELS: Record<DuelDifficulty, string> = {
  beginner: '初級',
  intermediate: '中級',
  master: 'マスター',
};

export const DUEL_DIFFICULTY_DESC: Record<DuelDifficulty, string> = {
  beginner: '反応ゆっくり・基本ストレイフ中心（練習向け）',
  intermediate: '遮蔽物ピーク・割れ後バッテリー回復・標準精度',
  master: '高精度ジグルピーク・割れ即詰め・回復キャンセル対応',
};

export const DUEL_FORMAT_ROUNDS_TO_WIN: Record<DuelMatchFormat, number> = {
  bo5: 3,
  bo9: 5,
  endless: 0,
};

export const DUEL_FORMAT_LABELS: Record<DuelMatchFormat, string> = {
  bo5: '3本先取 (BO5)',
  bo9: '5本先取 (BO9)',
  endless: 'エンドレス',
};

export interface DuelConfig {
  mapId: DuelMapId;
  difficulty: DuelDifficulty;
  armorTier: ArmorTier;
  primaryWeaponId: DuelWeaponId;
  secondaryWeaponId: DuelWeaponId;
  weaponScopes: Record<DuelWeaponId, ScopeId>;
  format: DuelMatchFormat;
  autoSprint: boolean;
}

export const DEFAULT_DUEL_CONFIG: DuelConfig = {
  mapId: 'classic_arena',
  difficulty: 'intermediate',
  armorTier: 'purple',
  primaryWeaponId: 'duel_r301',
  secondaryWeaponId: 'duel_r99',
  weaponScopes: { ...DEFAULT_DUEL_WEAPON_SCOPES },
  format: 'bo9',
  autoSprint: true,
};

export const DUEL_CONFIG_STORAGE_KEY = 'apex_aim_lab_duel_config_v1';

const VALID_ALL_SCOPES: readonly ScopeId[] = ['1x', 'ar_iron', '2x', '3x', '4x', '6x', '8x', '10x'];

export function loadDuelConfig(): DuelConfig {
  try {
    const raw = localStorage.getItem(DUEL_CONFIG_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_DUEL_CONFIG,
        weaponScopes: { ...DEFAULT_DUEL_WEAPON_SCOPES },
      };
    }
    const parsed = JSON.parse(raw) as Partial<DuelConfig>;
    const validDiff: DuelDifficulty[] = ['beginner', 'intermediate', 'master'];
    const validArmor: ArmorTier[] = ['blue', 'purple', 'red'];
    const validWeapons: DuelWeaponId[] = ['duel_r301', 'duel_flatline', 'duel_r99', 'duel_wingman'];
    const validFormats: DuelMatchFormat[] = ['bo5', 'bo9', 'endless'];
    const rawScopes =
      parsed.weaponScopes && typeof parsed.weaponScopes === 'object'
        ? parsed.weaponScopes
        : ({} as Partial<Record<DuelWeaponId, ScopeId>>);

    const weaponScopes: Record<DuelWeaponId, ScopeId> = {
      duel_r301:
        rawScopes.duel_r301 && VALID_ALL_SCOPES.includes(rawScopes.duel_r301)
          ? rawScopes.duel_r301
          : DEFAULT_DUEL_WEAPON_SCOPES.duel_r301,
      duel_flatline:
        rawScopes.duel_flatline && VALID_ALL_SCOPES.includes(rawScopes.duel_flatline)
          ? rawScopes.duel_flatline
          : DEFAULT_DUEL_WEAPON_SCOPES.duel_flatline,
      duel_r99:
        rawScopes.duel_r99 && VALID_ALL_SCOPES.includes(rawScopes.duel_r99)
          ? rawScopes.duel_r99
          : DEFAULT_DUEL_WEAPON_SCOPES.duel_r99,
      duel_wingman:
        rawScopes.duel_wingman && VALID_ALL_SCOPES.includes(rawScopes.duel_wingman)
          ? rawScopes.duel_wingman
          : DEFAULT_DUEL_WEAPON_SCOPES.duel_wingman,
    };

    return {
      mapId:
        parsed.mapId && DUEL_MAP_IDS.includes(parsed.mapId)
          ? parsed.mapId
          : DEFAULT_DUEL_CONFIG.mapId,
      difficulty:
        parsed.difficulty && validDiff.includes(parsed.difficulty)
          ? parsed.difficulty
          : DEFAULT_DUEL_CONFIG.difficulty,
      armorTier:
        parsed.armorTier && validArmor.includes(parsed.armorTier)
          ? parsed.armorTier
          : DEFAULT_DUEL_CONFIG.armorTier,
      primaryWeaponId:
        parsed.primaryWeaponId && validWeapons.includes(parsed.primaryWeaponId)
          ? parsed.primaryWeaponId
          : DEFAULT_DUEL_CONFIG.primaryWeaponId,
      secondaryWeaponId:
        parsed.secondaryWeaponId && validWeapons.includes(parsed.secondaryWeaponId)
          ? parsed.secondaryWeaponId
          : DEFAULT_DUEL_CONFIG.secondaryWeaponId,
      weaponScopes,
      format:
        parsed.format && validFormats.includes(parsed.format)
          ? parsed.format
          : DEFAULT_DUEL_CONFIG.format,
      autoSprint:
        typeof parsed.autoSprint === 'boolean' ? parsed.autoSprint : DEFAULT_DUEL_CONFIG.autoSprint,
    };
  } catch {
    return {
      ...DEFAULT_DUEL_CONFIG,
      weaponScopes: { ...DEFAULT_DUEL_WEAPON_SCOPES },
    };
  }
}

export function saveDuelConfig(cfg: DuelConfig): void {
  try {
    localStorage.setItem(DUEL_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export interface CoverBoxDef {
  id: string;
  kind: CoverBoxKind;
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  /** Optional bot tactical anchor points behind & peeking around this cover */
  botHideX?: number;
  botHideZ?: number;
  botPeekLeftX?: number;
  botPeekRightX?: number;
}

export interface DuelMapBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  playerSpawnX: number;
  playerSpawnZ: number;
  titlePreviewX: number;
  titlePreviewY: number;
  titlePreviewZ: number;
  botSpawnX: number;
  botSpawnZ: number;
}

export interface DuelMapDef {
  id: DuelMapId;
  name: string;
  shortName: string;
  rangeTag: string;
  description: string;
  bounds: DuelMapBounds;
  covers: readonly CoverBoxDef[];
  preferredRangeMin: number;
  preferredRangeMax: number;
  closeDuelDist: number;
}

export interface ActiveHealState {
  type: HealType;
  elapsedSec: number;
  durationSec: number;
}

export interface CombatantVitals {
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  armorTier: ArmorTier;
  batteries: number;
  syringes: number;
  activeHeal: ActiveHealState | null;
}

export interface DuelWeaponSlotState {
  weaponId: DuelWeaponId;
  shortName: string;
  name: string;
  ammoInMag: number;
  magSize: number;
  isReloading: boolean;
  reloadRemainingSec: number;
  reloadDurationSec: number;
}

export interface DuelMatchSummary {
  won: boolean;
  mapId?: DuelMapId;
  mapName?: string;
  playerRounds: number;
  botRounds: number;
  totalRounds: number;
  roundsToWin: number;
  totalDamageDealt: number;
  totalDamageTaken: number;
  shieldCracks: number;
  batteriesUsed: number;
  syringesUsed: number;
  shots: number;
  hits: number;
  headshots: number;
  accuracyPct: number;
  headshotRatePct: number;
  avgRoundSec: number;
  difficulty: DuelDifficulty;
  armorTier: ArmorTier;
  primaryWeaponName: string;
  secondaryWeaponName: string;
  inputDevice: ActiveInputDevice;
  eDpi: number;
  cmPer360: number;
  vfovDeg: number;
  padSummary: string | null;
  avgFps: number;
}
