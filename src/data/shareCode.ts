import type {
  CharacterProfile,
  DodgeProfile,
  PlaylistProfile,
  ScenarioProfile,
  SharedBundle,
  WeaponProfile,
} from '../types/profiles';

export const SHARE_CODE_PREFIX = 'APEXAIM1:';

function utf8ToBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUtf8(b64url: string): string {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + '='.repeat(padLen);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/**
 * Encodes a scenario or playlist JSON bundle into a compact Base64URL Share Code.
 */
export function encodeShareCode(bundle: SharedBundle): string {
  const json = JSON.stringify(bundle);
  return `${SHARE_CODE_PREFIX}${utf8ToBase64Url(json)}`;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNum(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function isIntInRange(v: unknown, min: number, max: number): v is number {
  return isFiniteNum(v, min, max) && Number.isInteger(v);
}

function validateSpawnBounds(raw: unknown): boolean {
  if (!isObject(raw)) return false;
  if (!isFiniteNum(raw.minDistance, 1, 80)) return false;
  if (!isFiniteNum(raw.maxDistance, 1, 80)) return false;
  if (raw.minDistance > raw.maxDistance) return false;
  if (!isFiniteNum(raw.lateralBound, 0, 25)) return false;
  if (!isFiniteNum(raw.minHeight, 0, 12)) return false;
  if (!isFiniteNum(raw.maxHeight, 0, 12)) return false;
  if (raw.minHeight > raw.maxHeight) return false;
  return true;
}

function validateScenario(raw: unknown): raw is ScenarioProfile {
  if (!isObject(raw)) return false;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return false;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return false;
  if (typeof raw.weaponId !== 'string' || !raw.weaponId.trim()) return false;
  if (!isFiniteNum(raw.durationSec, 5, 600)) return false;
  if (raw.playerMoveSpeed !== undefined && !isFiniteNum(raw.playerMoveSpeed, 0, 20)) return false;
  if (!isObject(raw.bot)) return false;
  if (typeof raw.bot.characterId !== 'string' || !raw.bot.characterId.trim()) return false;
  if (typeof raw.bot.dodgeId !== 'string' || !raw.bot.dodgeId.trim()) return false;
  if (!isIntInRange(raw.bot.count, 1, 12)) return false;
  if (!validateSpawnBounds(raw.bot.spawnBounds)) return false;
  if (raw.scoringRule !== undefined) {
    if (!isObject(raw.scoringRule)) return false;
    if (!isFiniteNum(raw.scoringRule.killBonus, 0, 10000)) return false;
    if (!isFiniteNum(raw.scoringRule.headshotScoreMultiplier, 0.5, 10)) return false;
    if (!isFiniteNum(raw.scoringRule.legScoreMultiplier, 0.1, 5)) return false;
  }
  return true;
}

function validateCharacter(raw: unknown): raw is CharacterProfile {
  if (!isObject(raw)) return false;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return false;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return false;
  if (!isFiniteNum(raw.maxHp, 10, 2000)) return false;
  if (!isFiniteNum(raw.scale, 0.4, 3.0)) return false;
  if (raw.crouchHeightRatio !== undefined && !isFiniteNum(raw.crouchHeightRatio, 0.35, 1.0)) {
    return false;
  }
  if (!isObject(raw.partMultipliers)) return false;
  const pm = raw.partMultipliers;
  if (!isFiniteNum(pm.head, 0.5, 10)) return false;
  if (!isFiniteNum(pm.body, 0.1, 5)) return false;
  if (!isFiniteNum(pm.legs, 0.1, 5)) return false;
  return true;
}

function validateWeapon(raw: unknown): raw is WeaponProfile {
  if (!isObject(raw)) return false;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return false;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return false;
  if (!isFiniteNum(raw.rpm, 20, 2400)) return false;
  if (!isFiniteNum(raw.damage, 1, 500)) return false;
  if (raw.magSize !== undefined && !isIntInRange(raw.magSize, 0, 200)) return false;
  if (raw.reloadTimeSec !== undefined && !isFiniteNum(raw.reloadTimeSec, 0, 10)) return false;

  if (!isObject(raw.ballistics)) return false;
  if (raw.ballistics.type !== 'hitscan' && raw.ballistics.type !== 'projectile') return false;
  if (!isFiniteNum(raw.ballistics.projectileSpeed, 50, 5000)) return false;
  if (!isFiniteNum(raw.ballistics.gravity, 0, 100)) return false;

  if (!isObject(raw.recoil)) return false;
  if (typeof raw.recoil.enabled !== 'boolean') return false;
  if (!isFiniteNum(raw.recoil.verticalPerShotDeg, 0, 20)) return false;
  if (!isFiniteNum(raw.recoil.horizontalJitterDeg, 0, 20)) return false;

  if (!isObject(raw.recoilSmoothing)) return false;
  if (typeof raw.recoilSmoothing.enabled !== 'boolean') return false;
  if (!isFiniteNum(raw.recoilSmoothing.yawSpeedThresholdDegPerSec, 0.1, 60)) return false;
  if (!isFiniteNum(raw.recoilSmoothing.reductionRatio, 0, 1)) return false;

  return true;
}

function validateDodge(raw: unknown): raw is DodgeProfile {
  if (!isObject(raw)) return false;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return false;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return false;
  if (!isFiniteNum(raw.minStrafeTime, 0.05, 30)) return false;
  if (!isFiniteNum(raw.maxStrafeTime, 0.05, 30)) return false;
  if (raw.minStrafeTime > raw.maxStrafeTime) return false;
  if (!isFiniteNum(raw.speedMin, 0, 30)) return false;
  if (!isFiniteNum(raw.speedMax, 0, 30)) return false;
  if (raw.speedMin > raw.speedMax) return false;
  if (!isFiniteNum(raw.acceleration, 0.1, 200)) return false;
  if (raw.jumpProbability !== undefined && !isFiniteNum(raw.jumpProbability, 0, 1)) return false;
  if (raw.jumpVelocity !== undefined && !isFiniteNum(raw.jumpVelocity, 0, 30)) return false;
  if (raw.gravity !== undefined && !isFiniteNum(raw.gravity, 0, 100)) return false;
  if (raw.mirrorBias !== undefined && !isFiniteNum(raw.mirrorBias, -1, 1)) return false;
  if (raw.crouchStrafeProbability !== undefined && !isFiniteNum(raw.crouchStrafeProbability, 0, 1)) {
    return false;
  }
  if (raw.depthMovementRatio !== undefined && !isFiniteNum(raw.depthMovementRatio, 0, 1)) {
    return false;
  }
  return true;
}

function validatePlaylist(raw: unknown): raw is PlaylistProfile {
  if (!isObject(raw)) return false;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return false;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return false;
  if (!Array.isArray(raw.items) || raw.items.length === 0 || raw.items.length > 50) return false;
  for (const item of raw.items) {
    if (!isObject(item)) return false;
    if (typeof item.scenarioId !== 'string' || !item.scenarioId.trim()) return false;
    if (!isIntInRange(item.repeatCount, 1, 20)) return false;
  }
  return true;
}

export type DecodeShareResult =
  | { ok: true; bundle: SharedBundle }
  | { ok: false; error: string };

/**
 * Decodes and strictly validates an APEXAIM1:<Base64URL> share code or raw JSON string.
 */
export function decodeShareCode(input: string): DecodeShareResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: '共有コードが空です。' };
  }

  let jsonText: string;
  if (trimmed.startsWith(SHARE_CODE_PREFIX)) {
    const payload = trimmed.slice(SHARE_CODE_PREFIX.length).trim();
    if (!payload) {
      return { ok: false, error: '共有コードのデータ部が空です。' };
    }
    try {
      jsonText = base64UrlToUtf8(payload);
    } catch {
      return {
        ok: false,
        error: 'Base64URL の復号に失敗しました。コードが途中で切れていないか確認してください。',
      };
    }
  } else if (trimmed.startsWith('{')) {
    jsonText = trimmed;
  } else {
    return {
      ok: false,
      error: `形式が不正です。先頭が "${SHARE_CODE_PREFIX}" の共有コードを貼り付けてください。`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSON の解析に失敗しました。' };
  }

  if (!isObject(parsed) || parsed.version !== 1) {
    return { ok: false, error: '非対応のフォーマットバージョンです。' };
  }

  if (parsed.kind === 'scenario') {
    if (!validateScenario(parsed.scenario)) {
      return { ok: false, error: 'シナリオ定義に欠損または不正な数値があります。' };
    }
    if (parsed.character !== undefined && !validateCharacter(parsed.character)) {
      return { ok: false, error: 'Characterプロファイルが不正です。' };
    }
    if (parsed.weapon !== undefined && !validateWeapon(parsed.weapon)) {
      return { ok: false, error: 'Weaponプロファイルが不正です。' };
    }
    if (parsed.dodge !== undefined && !validateDodge(parsed.dodge)) {
      return { ok: false, error: 'Dodgeプロファイルが不正です。' };
    }
    return { ok: true, bundle: parsed as unknown as SharedBundle };
  }

  if (parsed.kind === 'playlist') {
    if (!validatePlaylist(parsed.playlist)) {
      return { ok: false, error: 'プレイリスト定義に欠損または不正な項目があります。' };
    }
    if (parsed.customScenarios !== undefined) {
      if (
        !Array.isArray(parsed.customScenarios) ||
        !parsed.customScenarios.every(validateScenario)
      ) {
        return { ok: false, error: '同梱シナリオ定義が不正です。' };
      }
    }
    return { ok: true, bundle: parsed as unknown as SharedBundle };
  }

  return { ok: false, error: '未知の共有データ種別です（scenario / playlist のみ対応）。' };
}
