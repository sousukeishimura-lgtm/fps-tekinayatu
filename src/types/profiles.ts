export type HitboxPreset =
  | 'sphere'
  | 'capsule'
  | 'humanoid_small'
  | 'humanoid_medium'
  | 'humanoid_large';

export type HitPart = 'head' | 'body' | 'legs';

export type ScenarioCategory =
  | 'tracking'
  | 'reactive'
  | 'clicking'
  | 'movement'
  | 'switching';

export type BallisticsType = 'hitscan' | 'projectile';

export interface CharacterProfile {
  id: string;
  name: string;
  maxHp: number;
  moveSpeed: number; // m/s reference speed
  hitboxPreset: HitboxPreset;
  /** Scale multiplier: small = 1.00 (Wraith), medium = 1.15 (Bangalore), large = 1.42 (Gibraltar) */
  scale: number;
  partMultipliers: {
    head: number;
    body: number;
    legs: number;
  };
  /** Crouch height ratio relative to standing height (e.g. 0.62) */
  crouchHeightRatio: number;
}

export interface WeaponBallistics {
  type: BallisticsType;
  /** Speed in m/s (e.g. R-301 ~ 736, Flatline ~ 660, R-99 ~ 533, Wingman ~ 457) */
  projectileSpeed: number;
  /** Downward gravity acceleration in m/s^2 (e.g. 18.0 for AR, 22.0 for SMG/pistol) */
  gravity: number;
}

export interface WeaponRecoilConfig {
  enabled: boolean;
  /** Degrees pitched up per shot when pattern is omitted or exhausted */
  verticalPerShotDeg: number;
  /** Max random horizontal degrees per shot */
  horizontalJitterDeg: number;
  /** Optional deterministic [yawDeg, pitchDeg] recoil pattern array */
  pattern?: Array<[number, number]>;
}

export interface WeaponRecoilSmoothingConfig {
  enabled: boolean;
  /** Horizontal yaw speed threshold in deg/sec (Apex default ~3.7°/sec) */
  yawSpeedThresholdDegPerSec: number;
  /** Fraction of vertical recoil canceled while active (0.85..1.0) */
  reductionRatio: number;
}

export interface WeaponProfile {
  id: string;
  name: string;
  fireMode: 'auto' | 'semi';
  rpm: number;
  damage: number;
  /** 0 = infinite magazine */
  magSize: number;
  reloadTimeSec: number;
  ballistics: WeaponBallistics;
  recoil: WeaponRecoilConfig;
  recoilSmoothing: WeaponRecoilSmoothingConfig;
}

export interface DodgeProfile {
  id: string;
  name: string;
  minStrafeTime: number;
  maxStrafeTime: number;
  acceleration: number;
  speedMin: number;
  speedMax: number;
  /** 0.0 = pure lateral, 1.0 = heavy forward/back depth wave */
  depthMovementRatio: number;
  /** Probability [0..1] of jumping when grounded interval triggers */
  jumpProbability: number;
  jumpVelocity: number;
  gravity: number;
  /** Probability [0..1] of crouching on a strafe transition */
  crouchStrafeProbability: number;
  crouchDurationRange: [number, number];
  /** -1.0 = anti-mirror player strafe, 0.0 = independent, +1.0 = mirror player strafe */
  mirrorBias: number;
  wallBounce: boolean;
}

export interface BotSpawnBounds {
  minDistance: number;
  maxDistance: number;
  lateralBound: number;
  minHeight: number;
  maxHeight: number;
}

export interface BotProfile {
  characterId: string;
  dodgeId: string;
  count: number;
  spawnBounds: BotSpawnBounds;
  respawnDelayMs: number;
}

export interface ScoringRule {
  killBonus: number;
  headshotScoreMultiplier: number;
  legScoreMultiplier: number;
}

export interface ScenarioProfile {
  id: string;
  name: string;
  englishName: string;
  category: ScenarioCategory;
  description: string;
  tag: string;
  durationSec: number;
  allowPlayerMove: boolean;
  playerMoveSpeed: number;
  weaponId: string;
  bot: BotProfile;
  scoringRule: ScoringRule;
  isCustom?: boolean;
}

export interface PlaylistItem {
  scenarioId: string;
  repeatCount: number;
}

export interface PlaylistProfile {
  id: string;
  name: string;
  description: string;
  items: PlaylistItem[];
  isCustom?: boolean;
}

/**
 * Runtime combat overrides allowing instant switching between basic (hitscan/no-recoil)
 * and realistic Apex combat (projectile/recoil/recoil smoothing/body scale).
 */
export type BallisticsOverride = 'scenario' | 'hitscan' | 'projectile';
export type ToggleOverride = 'scenario' | 'off' | 'on';
export type HitboxOverride = 'scenario' | 'humanoid_small' | 'humanoid_medium' | 'humanoid_large';

export interface CombatOverrideSettings {
  ballistics: BallisticsOverride;
  recoil: ToggleOverride;
  recoilScale: number; // 0.5 - 2.5 (default 1.0)
  recoilSmoothing: ToggleOverride;
  smoothingThresholdDegPerSec: number; // default 3.7
  hitboxOverride: HitboxOverride;
  showTracers: boolean;
  showSmoothingIndicator: boolean;
}

/**
 * Self-contained JSON bundle for sharing custom scenarios or playlists.
 */
export interface SharedScenarioBundle {
  kind: 'scenario';
  version: 1;
  scenario: ScenarioProfile;
  character?: CharacterProfile;
  weapon?: WeaponProfile;
  dodge?: DodgeProfile;
}

export interface SharedPlaylistBundle {
  kind: 'playlist';
  version: 1;
  playlist: PlaylistProfile;
  customScenarios?: ScenarioProfile[];
  characters?: CharacterProfile[];
  weapons?: WeaponProfile[];
  dodges?: DodgeProfile[];
}

export type SharedBundle = SharedScenarioBundle | SharedPlaylistBundle;

export interface ResolvedScenario {
  scenario: ScenarioProfile;
  character: CharacterProfile;
  weapon: WeaponProfile;
  dodge: DodgeProfile;
}

export const CUSTOM_DATA_STORAGE_KEY = 'apex_aim_lab_mvp_custom_profiles_v2';

export interface CustomProfileStore {
  characters: CharacterProfile[];
  weapons: WeaponProfile[];
  dodges: DodgeProfile[];
  scenarios: ScenarioProfile[];
  playlists: PlaylistProfile[];
}

export const EMPTY_CUSTOM_STORE: CustomProfileStore = {
  characters: [],
  weapons: [],
  dodges: [],
  scenarios: [],
  playlists: [],
};

export function loadCustomProfileStore(): CustomProfileStore {
  try {
    if (typeof localStorage === 'undefined') return structuredClone(EMPTY_CUSTOM_STORE);
    const raw = localStorage.getItem(CUSTOM_DATA_STORAGE_KEY);
    if (!raw) return structuredClone(EMPTY_CUSTOM_STORE);
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return structuredClone(EMPTY_CUSTOM_STORE);
    }
    const obj = parsed as Partial<CustomProfileStore>;
    const isRec = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
    return {
      characters: Array.isArray(obj.characters) ? obj.characters.filter(isRec) : [],
      weapons: Array.isArray(obj.weapons) ? obj.weapons.filter(isRec) : [],
      dodges: Array.isArray(obj.dodges) ? obj.dodges.filter(isRec) : [],
      scenarios: Array.isArray(obj.scenarios) ? obj.scenarios.filter(isRec) : [],
      playlists: Array.isArray(obj.playlists) ? obj.playlists.filter(isRec) : [],
    };
  } catch {
    return structuredClone(EMPTY_CUSTOM_STORE);
  }
}

export function saveCustomProfileStore(store: CustomProfileStore): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CUSTOM_DATA_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors
  }
}
