import type { ActiveInputDevice } from './settings';
import type { DuelDifficulty, DuelMatchFormat } from './duel';

export type BuildSubMode = 'boxfight' | 'freebuild';

export const BUILD_SUBMODE_LABELS: Record<BuildSubMode, string> = {
  boxfight: 'ボックスファイト 1v1',
  freebuild: 'フリービルド＆編集練習',
};

export type BuildPieceType = 'wall' | 'floor' | 'ramp' | 'cone';

export type BuildCameraView = 'tps' | 'fps';

export type BuildWeaponId = 'pump_shotgun' | 'fn_ar' | 'fn_smg';

export type BuildOwner = 'player' | 'bot' | 'arena';

/** 0 = North (-Z), 1 = East (+X), 2 = South (+Z), 3 = West (-X) */
export type CardinalDir = 0 | 1 | 2 | 3;

export interface BuildKeybinds {
  wall: string;
  floor: string;
  ramp: string;
  cone: string;
  edit: string;
  toggleCamera: string;
  weapon1: string;
  weapon2: string;
  weapon3: string;
  clearBuilds: string;
}

export type BuildKeybindAction = keyof BuildKeybinds;

export const DEFAULT_BUILD_KEYBINDS: BuildKeybinds = {
  wall: 'KeyZ',
  floor: 'KeyX',
  ramp: 'KeyC',
  cone: 'KeyV',
  edit: 'KeyF',
  toggleCamera: 'KeyT',
  weapon1: 'Digit1',
  weapon2: 'Digit2',
  weapon3: 'Digit3',
  clearBuilds: 'Backspace',
};

export const BUILD_KEYBIND_LABELS: Record<BuildKeybindAction, string> = {
  wall: '壁 (Wall)',
  floor: '床 (Floor)',
  ramp: '階段 (Ramp)',
  cone: '屋根 (Cone)',
  edit: '編集 (Edit)',
  toggleCamera: '視点切替 (TPS/FPS)',
  weapon1: 'ポンプショットガン',
  weapon2: 'アサルトライフル',
  weapon3: 'タクティカルSMG',
  clearBuilds: '全建築リセット',
};

export function formatKeyCodeLabel(code: string): string {
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  switch (code) {
    case 'Backspace':
      return 'BS';
    case 'Tab':
      return 'TAB';
    case 'Space':
      return 'SPC';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'SHIFT';
    case 'ControlLeft':
    case 'ControlRight':
      return 'CTRL';
    case 'AltLeft':
    case 'AltRight':
      return 'ALT';
    case 'Backquote':
      return '`';
    case 'Delete':
      return 'DEL';
    case 'CapsLock':
      return 'CAPS';
    default:
      return code.replace(/^Arrow/, '').slice(0, 5).toUpperCase();
  }
}

export interface BuildWeaponDef {
  id: BuildWeaponId;
  slotIndex: 0 | 1 | 2;
  name: string;
  shortName: string;
  fireMode: 'semi' | 'auto';
  pellets: number;
  damagePerPellet: number;
  headshotMultiplier: number;
  structureDamage: number;
  fireIntervalSec: number;
  pulloutSec: number;
  magSize: number;
  reloadSec: number;
  spreadDeg: number;
  adsSpreadDeg: number;
  maxRange: number;
  recoilPitchDeg: number;
}

export const BUILD_WEAPON_ORDER: readonly BuildWeaponId[] = [
  'pump_shotgun',
  'fn_ar',
  'fn_smg',
];

export const BUILD_WEAPONS: Record<BuildWeaponId, BuildWeaponDef> = {
  pump_shotgun: {
    id: 'pump_shotgun',
    slotIndex: 0,
    name: 'ポンプショットガン',
    shortName: 'PUMP',
    fireMode: 'semi',
    pellets: 10,
    damagePerPellet: 11, // 110 full body, up to 198 headshot
    headshotMultiplier: 1.8,
    structureDamage: 95,
    fireIntervalSec: 0.85,
    pulloutSec: 0.22,
    magSize: 5,
    reloadSec: 2.2,
    spreadDeg: 2.35,
    adsSpreadDeg: 1.45,
    maxRange: 24,
    recoilPitchDeg: 1.6,
  },
  fn_ar: {
    id: 'fn_ar',
    slotIndex: 1,
    name: 'アサルトライフル',
    shortName: 'AR',
    fireMode: 'auto',
    pellets: 1,
    damagePerPellet: 33,
    headshotMultiplier: 1.5,
    structureDamage: 35,
    fireIntervalSec: 1 / 5.5,
    pulloutSec: 0.16,
    magSize: 30,
    reloadSec: 2.1,
    spreadDeg: 0.65,
    adsSpreadDeg: 0.12,
    maxRange: 80,
    recoilPitchDeg: 0.32,
  },
  fn_smg: {
    id: 'fn_smg',
    slotIndex: 2,
    name: 'タクティカルSMG',
    shortName: 'SMG',
    fireMode: 'auto',
    pellets: 1,
    damagePerPellet: 19,
    headshotMultiplier: 1.5,
    structureDamage: 21,
    fireIntervalSec: 1 / 11.5,
    pulloutSec: 0.14,
    magSize: 30,
    reloadSec: 1.75,
    spreadDeg: 1.35,
    adsSpreadDeg: 0.55,
    maxRange: 42,
    recoilPitchDeg: 0.22,
  },
};

export interface BuildConfig {
  subMode: BuildSubMode;
  difficulty: DuelDifficulty;
  format: DuelMatchFormat;
  cameraView: BuildCameraView;
  editOnRelease: boolean;
  freebuildTargets: boolean;
  keybinds: BuildKeybinds;
}

export const DEFAULT_BUILD_CONFIG: BuildConfig = {
  subMode: 'boxfight',
  difficulty: 'intermediate',
  format: 'bo5',
  cameraView: 'tps',
  editOnRelease: true,
  freebuildTargets: true,
  keybinds: { ...DEFAULT_BUILD_KEYBINDS },
};

export const BUILD_CONFIG_STORAGE_KEY = 'apex_aim_lab_build_config_v1';

export function loadBuildConfig(): BuildConfig {
  try {
    const raw = localStorage.getItem(BUILD_CONFIG_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_BUILD_CONFIG,
        keybinds: { ...DEFAULT_BUILD_KEYBINDS },
      };
    }
    const parsed = JSON.parse(raw) as Partial<BuildConfig>;
    const validSub: BuildSubMode[] = ['boxfight', 'freebuild'];
    const validDiff: DuelDifficulty[] = ['beginner', 'intermediate', 'master'];
    const validFmt: DuelMatchFormat[] = ['bo5', 'bo9', 'endless'];
    const validCam: BuildCameraView[] = ['tps', 'fps'];
    const rawKeys =
      parsed.keybinds && typeof parsed.keybinds === 'object'
        ? parsed.keybinds
        : ({} as Partial<BuildKeybinds>);

    const keybinds: BuildKeybinds = {
      wall: typeof rawKeys.wall === 'string' && rawKeys.wall ? rawKeys.wall : DEFAULT_BUILD_KEYBINDS.wall,
      floor: typeof rawKeys.floor === 'string' && rawKeys.floor ? rawKeys.floor : DEFAULT_BUILD_KEYBINDS.floor,
      ramp: typeof rawKeys.ramp === 'string' && rawKeys.ramp ? rawKeys.ramp : DEFAULT_BUILD_KEYBINDS.ramp,
      cone: typeof rawKeys.cone === 'string' && rawKeys.cone ? rawKeys.cone : DEFAULT_BUILD_KEYBINDS.cone,
      edit: typeof rawKeys.edit === 'string' && rawKeys.edit ? rawKeys.edit : DEFAULT_BUILD_KEYBINDS.edit,
      toggleCamera:
        typeof rawKeys.toggleCamera === 'string' && rawKeys.toggleCamera
          ? rawKeys.toggleCamera
          : DEFAULT_BUILD_KEYBINDS.toggleCamera,
      weapon1:
        typeof rawKeys.weapon1 === 'string' && rawKeys.weapon1
          ? rawKeys.weapon1
          : DEFAULT_BUILD_KEYBINDS.weapon1,
      weapon2:
        typeof rawKeys.weapon2 === 'string' && rawKeys.weapon2
          ? rawKeys.weapon2
          : DEFAULT_BUILD_KEYBINDS.weapon2,
      weapon3:
        typeof rawKeys.weapon3 === 'string' && rawKeys.weapon3
          ? rawKeys.weapon3
          : DEFAULT_BUILD_KEYBINDS.weapon3,
      clearBuilds:
        typeof rawKeys.clearBuilds === 'string' && rawKeys.clearBuilds
          ? rawKeys.clearBuilds
          : DEFAULT_BUILD_KEYBINDS.clearBuilds,
    };

    return {
      subMode:
        parsed.subMode && validSub.includes(parsed.subMode)
          ? parsed.subMode
          : DEFAULT_BUILD_CONFIG.subMode,
      difficulty:
        parsed.difficulty && validDiff.includes(parsed.difficulty)
          ? parsed.difficulty
          : DEFAULT_BUILD_CONFIG.difficulty,
      format:
        parsed.format && validFmt.includes(parsed.format)
          ? parsed.format
          : DEFAULT_BUILD_CONFIG.format,
      cameraView:
        parsed.cameraView && validCam.includes(parsed.cameraView)
          ? parsed.cameraView
          : DEFAULT_BUILD_CONFIG.cameraView,
      editOnRelease:
        typeof parsed.editOnRelease === 'boolean'
          ? parsed.editOnRelease
          : DEFAULT_BUILD_CONFIG.editOnRelease,
      freebuildTargets:
        typeof parsed.freebuildTargets === 'boolean'
          ? parsed.freebuildTargets
          : DEFAULT_BUILD_CONFIG.freebuildTargets,
      keybinds,
    };
  } catch {
    return {
      ...DEFAULT_BUILD_CONFIG,
      keybinds: { ...DEFAULT_BUILD_KEYBINDS },
    };
  }
}

export function saveBuildConfig(cfg: BuildConfig): void {
  try {
    localStorage.setItem(BUILD_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export interface BuildMatchSummary {
  subMode: BuildSubMode;
  won: boolean;
  playerRounds: number;
  botRounds: number;
  totalRounds: number;
  roundsToWin: number;
  totalDamageDealt: number;
  totalDamageTaken: number;
  piecesPlaced: number;
  editsCompleted: number;
  avgEditMs: number;
  wallsBroken: number;
  shots: number;
  hits: number;
  headshots: number;
  accuracyPct: number;
  headshotRatePct: number;
  difficulty: DuelDifficulty;
  cameraView: BuildCameraView;
  inputDevice: ActiveInputDevice;
  avgFps: number;
}
