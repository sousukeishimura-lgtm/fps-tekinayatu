import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALC_PRESETS,
  AlcController,
  normalizeLeftStick,
  normalizeStickStage1,
  type AlcStepOutput,
  type Stage1StickResult,
} from '../math/alcController';
import {
  advanceProjectilePosition,
  computeRecoilSmoothingFactor,
  resolveEffectiveWeapon,
} from './CombatSystem';
import { TelemetryTracker } from './TelemetryTracker';
import { decodeShareCode, encodeShareCode } from '../data/shareCode';
import { buildHistoryCsv, CSV_HEADERS } from '../data/storage';
import { DEFAULT_COMBAT_OVERRIDES, DEFAULT_SETTINGS, sanitizeSettings } from '../types/settings';
import { PRESET_SCENARIOS, PRESET_WEAPONS } from '../data/presets';
import type { SessionHistoryRecord } from '../types/telemetry';

describe('Final Audit Edge-Case & Guard Tests', () => {
  it('normalizeStickStage1 handles deadzone + outerThreshold >= 0.95 and NaN safely', () => {
    const out: Stage1StickResult = {
      rawX: 0,
      rawY: 0,
      radius: 0,
      normalizedMag: 0,
      unitX: 0,
      unitY: 0,
      isAtOuter: false,
    };

    normalizeStickStage1(0.95, 0, 0.7, 0.4, out);
    assert.ok(Number.isFinite(out.normalizedMag));
    assert.ok(out.normalizedMag >= 0 && out.normalizedMag <= 1);
    assert.ok(Number.isFinite(out.unitX) && Number.isFinite(out.unitY));

    normalizeStickStage1(Number.NaN, Number.POSITIVE_INFINITY, Number.NaN, Number.NaN, out);
    assert.equal(out.normalizedMag, 0);
    assert.equal(out.unitX, 0);
    assert.equal(out.unitY, 0);

    const ls = normalizeLeftStick(Number.NaN, 0.5, Number.NaN);
    assert.ok(Number.isFinite(ls.x) && Number.isFinite(ls.y) && Number.isFinite(ls.mag));
  });

  it('AlcController.step guards dt <= 0 and non-finite inputs', () => {
    const ctrl = new AlcController();
    const out: AlcStepOutput = {
      rawX: 0,
      rawY: 0,
      radius: 0,
      normalizedMag: 0,
      curvedMag: 0,
      unitX: 0,
      unitY: 0,
      outputX: 0,
      outputY: 0,
      isAtOuter: false,
      rampFactor: 0,
      yawDegPerSec: 0,
      pitchDegPerSec: 0,
      deltaYawDeg: 0,
      deltaPitchDeg: 0,
    };

    ctrl.step({
      rawX: 1,
      rawY: 0,
      isAds: false,
      invertY: false,
      dt: -0.5,
      params: { ...ALC_PRESETS['4-3_linear_small'].params, deadzone: 0.85, outerThreshold: 0.3 },
      out,
    });
    assert.equal(out.deltaYawDeg, 0);
    assert.equal(out.deltaPitchDeg, 0);
    assert.equal(ctrl.getOuterHoldTimeSec(), 0);
  });

  it('CombatSystem guards dt <= 0, NaN gravity, and extreme weapon RPM', () => {
    const pos = { x: 1, y: 2, z: -3 };
    const vel = { x: 0, y: 0, z: -500 };
    const next = { x: 0, y: 0, z: 0 };

    advanceProjectilePosition(pos, vel, 18, 0, next);
    assert.deepEqual(next, pos);

    advanceProjectilePosition(pos, vel, Number.NaN, 0.016, next);
    assert.ok(Number.isFinite(next.x) && Number.isFinite(next.y) && Number.isFinite(next.z));

    const badWeapon = {
      ...PRESET_WEAPONS[0],
      rpm: Number.NaN,
      damage: -50,
      magSize: -1,
      reloadTimeSec: Number.POSITIVE_INFINITY,
      ballistics: { ...PRESET_WEAPONS[0].ballistics, projectileSpeed: -10, gravity: -5 },
    };
    const eff = resolveEffectiveWeapon(badWeapon, DEFAULT_COMBAT_OVERRIDES);
    assert.ok(Number.isFinite(eff.fireIntervalSec) && eff.fireIntervalSec > 0);
    assert.equal(eff.damage, 1);
    assert.equal(eff.magSize, 0);
    assert.equal(eff.projectileSpeed, 80);
    assert.equal(eff.gravity, 0);

    const rs = computeRecoilSmoothingFactor(Number.NaN, 3.7, 0.9, true);
    assert.equal(rs.active, false);
    assert.equal(rs.verticalMultiplier, 1);
  });

  it('TelemetryTracker emits zero NaN/Infinity for empty or corrupted frames', () => {
    const tracker = new TelemetryTracker();
    tracker.reset(0);

    tracker.recordFrame({
      elapsedSec: Number.NaN,
      dt: -1,
      isOnTarget: true,
      frameYawDeltaDeg: Number.NaN,
      framePitchDeltaDeg: Number.POSITIVE_INFINITY,
      targetAngularErrorDeg: Number.NaN,
      targetOffsetYawDeg: Number.NaN,
      targetOffsetPitchDeg: Number.NaN,
    });
    tracker.recordTargetReversal(Number.NaN, 1);
    tracker.recordShot(Number.NaN, true);
    tracker.recordKill(Number.NaN, 0, Number.NaN, 1);

    const summary = tracker.finalize({
      durationSec: 0,
      kills: 0,
      shots: 0,
      hits: 0,
      accuracyPct: 0,
      magSize: 0,
    });

    assert.equal(summary.oneClipRatePct, null);
    assert.equal(summary.avgTtkSec, null);
    assert.equal(summary.avgReactionMs, null);
    assert.equal(summary.pathEfficiencyPct, null);
    assert.equal(summary.overshootRatePct, null);
    assert.equal(summary.undershootRatePct, null);
    assert.equal(summary.totalOnTargetPct, 0);
    assert.equal(summary.lateRunDropoffPct, 0);
    assert.equal(summary.timeBuckets.length, 6);
  });

  it('decodeShareCode strictly rejects out-of-range and malformed numeric fields', () => {
    const baseScenario = PRESET_SCENARIOS[0];

    const badCount = decodeShareCode(
      encodeShareCode({
        kind: 'scenario',
        version: 1,
        scenario: {
          ...baseScenario,
          bot: { ...baseScenario.bot, count: 9999 },
        },
      }),
    );
    assert.equal(badCount.ok, false);

    const badBounds = decodeShareCode(
      encodeShareCode({
        kind: 'scenario',
        version: 1,
        scenario: {
          ...baseScenario,
          bot: {
            ...baseScenario.bot,
            spawnBounds: { ...baseScenario.bot.spawnBounds, minDistance: 30, maxDistance: 10 },
          },
        },
      }),
    );
    assert.equal(badBounds.ok, false);

    const badChar = decodeShareCode(
      encodeShareCode({
        kind: 'scenario',
        version: 1,
        scenario: baseScenario,
        character: {
          id: 'bad',
          name: 'Bad',
          maxHp: -10,
          moveSpeed: 5,
          hitboxPreset: 'humanoid_small',
          scale: 1,
          partMultipliers: { head: 1.5, body: 1, legs: 0.75 },
          crouchHeightRatio: 0.62,
        },
      }),
    );
    assert.equal(badChar.ok, false);

    const badRepeat = decodeShareCode(
      encodeShareCode({
        kind: 'playlist',
        version: 1,
        playlist: {
          id: 'p1',
          name: 'Bad Playlist',
          description: '',
          items: [{ scenarioId: baseScenario.id, repeatCount: 1.5 }],
        },
      }),
    );
    assert.equal(badRepeat.ok, false);

    const valid = decodeShareCode(
      encodeShareCode({
        kind: 'scenario',
        version: 1,
        scenario: baseScenario,
      }),
    );
    assert.equal(valid.ok, true);
  });

  it('buildHistoryCsv produces BOM + exact 37 columns and escapes special chars', () => {
    const tracker = new TelemetryTracker();
    tracker.reset(60);
    const telemetry = tracker.finalize({
      durationSec: 60,
      kills: 2,
      shots: 10,
      hits: 5,
      accuracyPct: 50,
      magSize: 28,
    });

    const record: SessionHistoryRecord = {
      id: 'rec_1',
      timestampIso: '2026-12-19T00:00:00.000Z',
      scenarioId: 'test_id',
      scenarioName: 'Scenario, "Quoted"\r\nTest',
      category: 'tracking',
      durationSec: 60,
      inputDevice: 'mouse',
      dpi: 800,
      hipSens: 1.5,
      edpi: 1200,
      cmPer360: 34.64,
      clFovScale: 1.4675,
      vfovDeg: 87.3,
      scope: '1x',
      aaStrength: 0,
      alcPreset: 'none',
      score: 1234,
      kills: 2,
      shots: 10,
      hits: 5,
      headshots: 1,
      totalDamage: 300,
      accuracyPct: 50,
      hsRatePct: 20,
      avgFps: 144,
      ballisticsType: 'hitscan',
      recoilEnabled: false,
      smoothingActivePct: null,
      hitboxLabel: '小体格 (1.00)',
      telemetry,
    };

    const csv = buildHistoryCsv([record]);
    assert.ok(csv.startsWith('\uFEFF'));
    const withoutBom = csv.slice(1);
    const headerCols = withoutBom.split('\r\n')[0].split(',');
    assert.equal(headerCols.length, 37);
    assert.equal(headerCols.length, CSV_HEADERS.length);
    assert.ok(withoutBom.includes('"Scenario, ""Quoted""\r\nTest"'));
  });

  it('sanitizeSettings recovers safely from corrupted JSON, NaN, and out-of-range values', () => {
    assert.deepEqual(sanitizeSettings(null), DEFAULT_SETTINGS);
    assert.deepEqual(sanitizeSettings([1, 2, 3]), DEFAULT_SETTINGS);
    assert.deepEqual(sanitizeSettings('corrupt'), DEFAULT_SETTINGS);

    const sanitized = sanitizeSettings({
      dpi: Number.NaN,
      hipSens: 9999,
      durationSec: 999,
      countdownSec: -5,
      visual: {
        resolutionScale: 0.1,
        targetBodyColor: 'not-a-hex',
        showDevMetrics: true,
      },
      combat: {
        recoilScale: 9.0,
        smoothingThresholdDegPerSec: 12.0,
      },
      pad: {
        alcV3: {
          deadzone: 0.3,
          outerThreshold: 0.9,
          responseCurve: -5,
          hipYawSpeed: 80,
          hipPitchSpeed: 60,
        },
        aaStrength: 5,
      },
    });

    assert.equal(sanitized.dpi, DEFAULT_SETTINGS.dpi);
    assert.equal(sanitized.hipSens, 20);
    assert.equal(sanitized.durationSec, 60);
    assert.equal(sanitized.countdownSec, 0);
    assert.equal(sanitized.visual.resolutionScale, 0.5);
    assert.equal(sanitized.visual.targetBodyColor, DEFAULT_SETTINGS.visual.targetBodyColor);
    assert.equal(sanitized.visual.showDevMetrics, true);
    assert.equal(sanitized.combat.recoilScale, 3.0);
    assert.equal(sanitized.combat.smoothingThresholdDegPerSec, 12.0);
    assert.ok(sanitized.pad.alcV3.deadzone + sanitized.pad.alcV3.outerThreshold <= 0.95 + 1e-6);
    assert.equal(sanitized.pad.alcV3.responseCurve, 0);
    assert.equal(sanitized.pad.alcV3.hipYawSpeed, 80);
    assert.equal(sanitized.pad.alcV3.hipPitchSpeed, 60);
    assert.equal(sanitized.pad.aaStrength, 1.0);
    assert.equal(DEFAULT_SETTINGS.hipSens, 1.0);
    assert.equal(DEFAULT_SETTINGS.pad.alcPresetId, '3-3_balanced');
  });
});
