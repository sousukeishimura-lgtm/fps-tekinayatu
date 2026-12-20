import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TelemetryTracker,
  buildDiagnosticHints,
  classifyDirection8,
} from './TelemetryTracker.ts';
import { CSV_HEADERS, buildHistoryCsv } from '../data/storage.ts';
import { normalizeChannelDataInPlace } from './AudioEngine.ts';
import type { Direction8, DirectionBiasEntry, SessionHistoryRecord } from '../types/telemetry.ts';

function emptyBias(): Record<Direction8, DirectionBiasEntry> {
  return {
    E: { shots: 0, hits: 0, accuracyPct: null },
    NE: { shots: 0, hits: 0, accuracyPct: null },
    N: { shots: 0, hits: 0, accuracyPct: null },
    NW: { shots: 0, hits: 0, accuracyPct: null },
    W: { shots: 0, hits: 0, accuracyPct: null },
    SW: { shots: 0, hits: 0, accuracyPct: null },
    S: { shots: 0, hits: 0, accuracyPct: null },
    SE: { shots: 0, hits: 0, accuracyPct: null },
  };
}

test('classifyDirection8 maps cardinal and diagonal screen aim deltas accurately', () => {
  assert.equal(classifyDirection8(1.0, 0), 0); // E
  assert.equal(classifyDirection8(1.0, 1.0), 1); // NE
  assert.equal(classifyDirection8(0, 1.0), 2); // N
  assert.equal(classifyDirection8(-1.0, 1.0), 3); // NW
  assert.equal(classifyDirection8(-1.0, 0), 4); // W
  assert.equal(classifyDirection8(-1.0, -1.0), 5); // SW
  assert.equal(classifyDirection8(0, -1.0), 6); // S
  assert.equal(classifyDirection8(1.0, -1.0), 7); // SE
  assert.equal(classifyDirection8(0.01, 0.01), -1); // negligible
});

test('TelemetryTracker measures Time on Target segments, reversal reaction time, and outliers', () => {
  const tracker = new TelemetryTracker();
  tracker.reset(60);

  // First continuous on-target segment: 200ms (10 frames * 20ms)
  for (let i = 0; i < 10; i++) {
    tracker.recordFrame({
      elapsedSec: i * 0.02,
      dt: 0.02,
      isOnTarget: true,
      frameYawDeltaDeg: 0,
      framePitchDeltaDeg: 0,
      targetAngularErrorDeg: 0.2,
      targetOffsetYawDeg: 0,
      targetOffsetPitchDeg: 0,
    });
  }
  // Off-target gap
  tracker.recordFrame({
    elapsedSec: 0.22,
    dt: 0.02,
    isOnTarget: false,
    frameYawDeltaDeg: 0,
    framePitchDeltaDeg: 0,
    targetAngularErrorDeg: 3,
    targetOffsetYawDeg: 3,
    targetOffsetPitchDeg: 0,
  });

  // Target reverses right (+1) at 0.30s; player responds with +0.30deg right at 0.50s (200ms valid)
  tracker.recordTargetReversal(0.3, 1);
  tracker.recordFrame({
    elapsedSec: 0.5,
    dt: 0.02,
    isOnTarget: true,
    frameYawDeltaDeg: 0.3,
    framePitchDeltaDeg: 0,
    targetAngularErrorDeg: 0.1,
    targetOffsetYawDeg: 0,
    targetOffsetPitchDeg: 0,
  });

  // Outlier too fast (<80ms) must be excluded
  tracker.recordTargetReversal(1.0, -1);
  tracker.recordFrame({
    elapsedSec: 1.04,
    dt: 0.02,
    isOnTarget: true,
    frameYawDeltaDeg: -0.4,
    framePitchDeltaDeg: 0,
    targetAngularErrorDeg: 0,
    targetOffsetYawDeg: 0,
    targetOffsetPitchDeg: 0,
  });

  // Second reversal at 2.0s; player ignores >800ms -> expired
  tracker.recordTargetReversal(2.0, 1);
  tracker.recordFrame({
    elapsedSec: 2.9,
    dt: 0.02,
    isOnTarget: false,
    frameYawDeltaDeg: 0.5,
    framePitchDeltaDeg: 0,
    targetAngularErrorDeg: 2,
    targetOffsetYawDeg: 2,
    targetOffsetPitchDeg: 0,
  });

  const summary = tracker.finalize({
    durationSec: 60,
    kills: 0,
    shots: 0,
    hits: 0,
    accuracyPct: 0,
    magSize: 28,
  });

  assert.equal(summary.reactionSampleCount, 1);
  assert.ok(summary.avgReactionMs !== null && Math.abs(summary.avgReactionMs - 200) < 1e-6);
  assert.equal(summary.totSegmentCount, 2);
  assert.ok(summary.avgTotMs !== null && summary.avgTotMs > 100);
});

test('TelemetryTracker tracks one-clip rate, path efficiency, overshoot, 8-dir bias, and 6-bucket fatigue', () => {
  const tracker = new TelemetryTracker();
  tracker.reset(60);

  // Early bucket (5s): moving RIGHT (E), 2 shots -> 2 hits (100%)
  tracker.recordFrame({
    elapsedSec: 5.0,
    dt: 0.016,
    isOnTarget: true,
    frameYawDeltaDeg: 2.0,
    framePitchDeltaDeg: 0,
    targetAngularErrorDeg: 0.1,
    targetOffsetYawDeg: 0.1,
    targetOffsetPitchDeg: 0,
  });
  tracker.recordShot(5.01, true);
  tracker.recordShot(5.05, true);

  // Kill with 2 shots (<= 28 default one-clip threshold), next target is 10deg right (+10 yaw)
  tracker.recordKill(0.4, 0, 10, 0);

  // Move right 12deg (overshoots past target center -> offset becomes -2deg), then hit
  tracker.recordFrame({
    elapsedSec: 6.0,
    dt: 0.016,
    isOnTarget: false,
    frameYawDeltaDeg: 12.0,
    framePitchDeltaDeg: 0,
    targetAngularErrorDeg: 2.0,
    targetOffsetYawDeg: -2.0,
    targetOffsetPitchDeg: 0,
  });
  tracker.recordShot(6.01, true);

  // Late bucket (50s): moving LEFT (W), 4 shots -> 1 hit (25%)
  tracker.recordFrame({
    elapsedSec: 50.0,
    dt: 0.016,
    isOnTarget: false,
    frameYawDeltaDeg: -2.5,
    framePitchDeltaDeg: 0,
    targetAngularErrorDeg: 4,
    targetOffsetYawDeg: -4,
    targetOffsetPitchDeg: 0,
  });
  tracker.recordShot(50.01, true);
  tracker.recordShot(50.03, false);
  tracker.recordShot(50.05, false);
  tracker.recordShot(50.07, false);

  const summary = tracker.finalize({
    durationSec: 60,
    kills: 1,
    shots: 7,
    hits: 4,
    accuracyPct: (4 / 7) * 100,
    magSize: 0, // infinite mag uses 28 threshold
  });

  assert.equal(summary.oneClipThresholdShots, 28);
  assert.equal(summary.oneClipKills, 1);
  assert.equal(summary.oneClipRatePct, 100);
  assert.equal(summary.overshootRatePct, 100);
  assert.ok(
    summary.pathEfficiencyPct !== null &&
      Math.abs(summary.pathEfficiencyPct - (10 / 12) * 100) < 1e-4,
  );
  assert.equal(summary.directionBias.E.accuracyPct, 100);
  assert.equal(summary.directionBias.W.accuracyPct, 25);
  assert.equal(summary.timeBuckets.length, 6);
  assert.ok(summary.lateRunDropoffPct > 50);
});

test('buildDiagnosticHints produces actionable Japanese coaching hints', () => {
  const bias = emptyBias();
  bias.E = { shots: 10, hits: 8, accuracyPct: 80 };
  bias.W = { shots: 10, hits: 5, accuracyPct: 50 };

  const hints = buildDiagnosticHints({
    shots: 40,
    avgReactionMs: 280,
    lateRunDropoffPct: 11.5,
    overshootRatePct: 20,
    undershootRatePct: 10,
    pathEfficiencyPct: 82,
    totalOnTargetPct: 60,
    oneClipRatePct: 55,
    directionBias: bias,
  });
  assert.ok(hints.length >= 1 && hints.length <= 2);
  assert.ok(hints[0].includes('280ms'));
});

test('buildHistoryCsv emits UTF-8 BOM and exact 37 required columns with proper escaping', () => {
  const tracker = new TelemetryTracker();
  tracker.reset(60);
  const telemetry = tracker.finalize({
    durationSec: 60,
    kills: 5,
    shots: 20,
    hits: 10,
    accuracyPct: 50,
    magSize: 28,
  });

  const rec: SessionHistoryRecord = {
    id: 'run_test_1',
    timestampIso: '2026-12-19T00:00:00.000Z',
    scenarioId: 'smooth_tracking',
    scenarioName: '滑らか追従, "テスト"',
    category: 'tracking',
    durationSec: 60,
    inputDevice: 'pad',
    dpi: 800,
    hipSens: 1.5,
    edpi: 1200,
    cmPer360: 34.64,
    clFovScale: 1.4675,
    vfovDeg: 86.4,
    scope: '1x',
    aaStrength: 0.3,
    alcPreset: '4-3_linear_small',
    score: 1234,
    kills: 5,
    shots: 20,
    hits: 10,
    headshots: 2,
    totalDamage: 1100,
    accuracyPct: 50,
    hsRatePct: 20,
    avgFps: 144,
    telemetry,
  };

  const csv = buildHistoryCsv([rec]);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM');
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], CSV_HEADERS.join(','));
  assert.equal(CSV_HEADERS.length, 37);
  assert.ok(lines[1].includes('"滑らか追従, ""テスト"""'));
});

test('normalizeChannelDataInPlace scales quiet and clipping audio safely to 0.85 peak', () => {
  const quiet = [new Float32Array([0.1, -0.2, 0.05])];
  normalizeChannelDataInPlace(quiet, 0.85);
  assert.ok(Math.abs(Math.abs(quiet[0][1]) - 0.85) < 1e-5);

  const loud = [new Float32Array([1.7, -0.85]), new Float32Array([0.2, -0.4])];
  normalizeChannelDataInPlace(loud, 0.85);
  assert.ok(Math.abs(loud[0][0] - 0.85) < 1e-5);

  const silent = [new Float32Array([0, 0, 0])];
  assert.equal(normalizeChannelDataInPlace(silent, 0.85), 0);
});
