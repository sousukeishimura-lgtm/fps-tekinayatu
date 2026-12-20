import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESET_PLAYLISTS,
  PRESET_SCENARIOS,
  PRESET_WEAPONS,
  flattenPlaylistQueue,
  resolveScenario,
} from '../data/presets';
import { SHARE_CODE_PREFIX, decodeShareCode, encodeShareCode } from '../data/shareCode';
import {
  advanceProjectilePosition,
  computeRecoilSmoothingFactor,
  computeRecoilStep,
} from './CombatSystem';
import type { ScenarioCategory, SharedBundle } from '../types/profiles';

describe('Phase 2 Presets Integrity', () => {
  it('covers all 5 Apex aim categories with 6 valid preset scenarios', () => {
    const categories = new Set<ScenarioCategory>(PRESET_SCENARIOS.map((s) => s.category));
    assert.deepEqual(
      [...categories].sort(),
      ['clicking', 'movement', 'reactive', 'switching', 'tracking'],
    );
    assert.ok(PRESET_SCENARIOS.length >= 6);

    for (const sc of PRESET_SCENARIOS) {
      const resolved = resolveScenario(sc.id);
      assert.equal(resolved.scenario.id, sc.id);
      assert.equal(resolved.character.id, sc.bot.characterId);
      assert.equal(resolved.weapon.id, sc.weaponId);
      assert.equal(resolved.dodge.id, sc.bot.dodgeId);
    }
  });

  it('flattens both daily preset playlists to 5 valid scenarios', () => {
    assert.equal(PRESET_PLAYLISTS.length, 2);
    for (const pl of PRESET_PLAYLISTS) {
      const queue = flattenPlaylistQueue(pl);
      assert.equal(queue.length, 5);
      for (const id of queue) {
        assert.equal(resolveScenario(id).scenario.id, id);
      }
    }
  });
});

describe('Phase 2 Share Code (APEXAIM1)', () => {
  it('round-trips a Japanese custom scenario bundle cleanly', () => {
    const bundle: SharedBundle = {
      kind: 'scenario',
      version: 1,
      scenario: {
        ...PRESET_SCENARIOS[3],
        id: 'sc_custom_jp_test',
        name: '近距離レイス集中レレレ',
        isCustom: true,
      },
    };
    const code = encodeShareCode(bundle);
    assert.ok(code.startsWith(SHARE_CODE_PREFIX));

    const decoded = decodeShareCode(code);
    assert.equal(decoded.ok, true);
    if (decoded.ok) {
      assert.equal(decoded.bundle.kind, 'scenario');
      if (decoded.bundle.kind === 'scenario') {
        assert.equal(decoded.bundle.scenario.name, '近距離レイス集中レレレ');
        assert.equal(decoded.bundle.scenario.id, 'sc_custom_jp_test');
      }
    }
  });

  it('round-trips a daily playlist bundle cleanly', () => {
    const bundle: SharedBundle = {
      kind: 'playlist',
      version: 1,
      playlist: PRESET_PLAYLISTS[0],
    };
    const code = encodeShareCode(bundle);
    const decoded = decodeShareCode(code);
    assert.equal(decoded.ok, true);
    if (decoded.ok && decoded.bundle.kind === 'playlist') {
      assert.equal(decoded.bundle.playlist.id, 'pl_close_smg_daily');
      assert.equal(flattenPlaylistQueue(decoded.bundle.playlist).length, 5);
    }
  });

  it('rejects empty, malformed, wrong-version, and out-of-range codes', () => {
    assert.equal(decodeShareCode('').ok, false);
    assert.equal(decodeShareCode('BADPREFIX:abc').ok, false);
    assert.equal(decodeShareCode(`${SHARE_CODE_PREFIX}!!!`).ok, false);
    assert.equal(decodeShareCode('{"version":2,"kind":"scenario"}').ok, false);
    assert.equal(
      decodeShareCode(
        JSON.stringify({
          version: 1,
          kind: 'scenario',
          scenario: { ...PRESET_SCENARIOS[0], bot: { ...PRESET_SCENARIOS[0].bot, count: 99 } },
        }),
      ).ok,
      false,
    );
  });
});

describe('Phase 2 CombatSystem Pure Math', () => {
  it('activates recoil smoothing only when horizontal yaw speed >= threshold', () => {
    const inactive = computeRecoilSmoothingFactor(3.6, 3.7, 0.92, true);
    assert.equal(inactive.active, false);
    assert.equal(inactive.verticalMultiplier, 1.0);

    const active = computeRecoilSmoothingFactor(3.7, 3.7, 0.92, true);
    assert.equal(active.active, true);
    assert.ok(Math.abs(active.verticalMultiplier - 0.08) < 1e-6);

    const disabled = computeRecoilSmoothingFactor(45, 3.7, 0.92, false);
    assert.equal(disabled.active, false);
    assert.equal(disabled.verticalMultiplier, 1.0);
  });

  it('computes deterministic recoil pattern steps and clamps final index', () => {
    const cfg = {
      enabled: true,
      verticalPerShotDeg: 0.4,
      horizontalJitterDeg: 0.2,
      pattern: [
        [0.1, 0.5],
        [-0.2, 0.3],
      ] as Array<[number, number]>,
    };
    const s0 = computeRecoilStep(0, cfg, 1.0, 0);
    assert.ok(Math.abs(s0.yawDeg - 0.1) < 1e-6);
    assert.ok(Math.abs(s0.pitchDeg - 0.5) < 1e-6);

    const s5 = computeRecoilStep(5, cfg, 0.1, 0);
    assert.ok(Math.abs(s5.yawDeg - -0.2) < 1e-6);
    assert.ok(Math.abs(s5.pitchDeg - 0.03) < 1e-6);
  });

  it('keeps reverted preset recoil defaults and applies recoilScale to yaw and pitch', () => {
    const byId = new Map(PRESET_WEAPONS.map((w) => [w.id, w]));
    assert.equal(byId.get('wpn_track_base')?.recoil.enabled, false);
    assert.equal(byId.get('wpn_r99')?.recoil.enabled, false);
    assert.equal(byId.get('wpn_r301')?.recoil.enabled, false);
    assert.equal(byId.get('wpn_wingman')?.recoil.enabled, false);
    assert.equal(byId.get('wpn_flatline')?.recoil.enabled, true);

    const flatline = byId.get('wpn_flatline')!;
    const base = computeRecoilStep(0, flatline.recoil, 1.0, 1.0, 1.0);
    const scaled = computeRecoilStep(0, flatline.recoil, 1.0, 1.0, 1.5);
    assert.ok(Math.abs(scaled.pitchDeg - base.pitchDeg * 1.5) < 1e-6);
    assert.ok(Math.abs(scaled.yawDeg - base.yawDeg * 1.5) < 1e-6);
  });

  it('integrates projectile position with gravity drop accurately', () => {
    const pos = { x: 0, y: 1.65, z: 0 };
    const vel = { x: 0, y: 0, z: -600 };
    const next = { x: 0, y: 0, z: 0 };
    advanceProjectilePosition(pos, vel, 18.0, 0.1, next);

    assert.ok(Math.abs(next.z - -60) < 1e-6);
    assert.ok(Math.abs(next.y - (1.65 - 0.5 * 18.0 * 0.01)) < 1e-6);
    assert.ok(Math.abs(vel.y - -1.8) < 1e-6);
  });
});
