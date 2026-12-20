import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALC_PRESETS,
  AlcController,
  applyResponseCurveStage2,
  computeAlcCurveExponent,
  normalizeLeftStick,
  normalizeStickStage1,
  type AlcStepOutput,
  type Stage1StickResult,
} from './alcController.ts';
import {
  computeRelativeTargetAngularDelta,
  computeTwoLayerAimAssist,
  type TwoLayerAimAssistOutput,
} from './aimAssist.ts';

function makeStage1(): Stage1StickResult {
  return {
    rawX: 0,
    rawY: 0,
    radius: 0,
    normalizedMag: 0,
    unitX: 0,
    unitY: 0,
    isAtOuter: false,
  };
}

function makeStepOut(): AlcStepOutput {
  return {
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
}

function makeAaOut(): TwoLayerAimAssistOutput {
  return {
    engaged: false,
    rotationalActive: false,
    bubbleProximity: 0,
    slowdownFactor: 1,
    assistYawDeg: 0,
    assistPitchDeg: 0,
  };
}

test('Stage 1 circular DZ=0 preserves micro drift without hardcoded deadzone', () => {
  const out = makeStage1();
  normalizeStickStage1(0.005, 0, 0.0, 0.02, out);
  assert.ok(Math.abs(out.radius - 0.005) < 1e-6);
  assert.ok(out.normalizedMag > 0, 'DZ=0 must NOT zero out 0.005 drift');
  assert.ok(Math.abs(out.unitX - 1.0) < 1e-6);
  assert.equal(out.isAtOuter, false);
});

test('Stage 1 circular DZ=5% filters small drift and handles outer threshold & 45deg symmetry', () => {
  const out = makeStage1();
  normalizeStickStage1(0.03, 0.03, 0.05, 0.02, out);
  assert.equal(out.normalizedMag, 0);
  assert.equal(out.isAtOuter, false);

  normalizeStickStage1(0.985, 0, 0.05, 0.02, out);
  assert.equal(out.isAtOuter, true);
  assert.equal(out.normalizedMag, 1.0);

  const d = 0.5 / Math.SQRT2;
  normalizeStickStage1(d, d, 0.05, 0.02, out);
  assert.ok(Math.abs(out.radius - 0.5) < 1e-6);
  assert.ok(Math.abs(out.unitX - Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(out.unitY - Math.SQRT1_2) < 1e-6);
});

test('Stage 2 response curve exponent maps 0->1.0 (Linear) and 10->2.6 (Classic)', () => {
  assert.ok(Math.abs(computeAlcCurveExponent(0) - 1.0) < 1e-6);
  assert.ok(Math.abs(computeAlcCurveExponent(10) - 2.6) < 1e-6);

  const linMid = applyResponseCurveStage2(0.5, 0);
  const classicMid = applyResponseCurveStage2(0.5, 10);
  assert.ok(Math.abs(linMid - 0.5) < 1e-6);
  assert.ok(Math.abs(classicMid - Math.pow(0.5, 2.6)) < 1e-6);
  assert.ok(classicMid < linMid);
});

test('AlcController preset 4-3_linear_small matches exact spec and handles ramp delay/time/reset/invertY', () => {
  const preset = ALC_PRESETS['4-3_linear_small'].params;
  assert.equal(preset.deadzone, 0.02);
  assert.equal(preset.responseCurve, 0);
  assert.equal(preset.hipYawSpeed, 223);
  assert.equal(preset.hipPitchSpeed, 160);
  assert.equal(preset.hipExtraYawSpeed, 220);
  assert.equal(preset.hipRampUpTimeSec, 0.32);
  assert.equal(preset.adsYawSpeed, 110);
  assert.equal(preset.adsPitchSpeed, 75);

  const ctrl = new AlcController();
  const out = makeStepOut();
  const customParams = {
    ...preset,
    hipRampUpDelaySec: 0.1,
    hipRampUpTimeSec: 0.2,
  };

  // Hold outer ring 0.08s (still inside 0.10s delay)
  ctrl.step({ rawX: 1, rawY: 0, isAds: false, invertY: false, dt: 0.08, params: customParams, out });
  assert.equal(out.isAtOuter, true);
  assert.equal(out.rampFactor, 0);
  assert.ok(Math.abs(out.yawDegPerSec - 223) < 1e-6);

  // +0.12s -> 0.20s total -> 0.10s into 0.20s ramp -> 50%
  ctrl.step({ rawX: 1, rawY: 0, isAds: false, invertY: false, dt: 0.12, params: customParams, out });
  assert.ok(Math.abs(out.rampFactor - 0.5) < 1e-6);
  assert.ok(Math.abs(out.yawDegPerSec - (223 + 220 * 0.5)) < 1e-6);

  // +0.15s -> saturated at 100%
  ctrl.step({ rawX: 1, rawY: 0, isAds: false, invertY: false, dt: 0.15, params: customParams, out });
  assert.equal(out.rampFactor, 1.0);
  assert.ok(Math.abs(out.yawDegPerSec - (223 + 220)) < 1e-6);

  // Leave outer ring -> ramp resets immediately
  ctrl.step({ rawX: 0.5, rawY: 0, isAds: false, invertY: false, dt: 0.016, params: customParams, out });
  assert.equal(out.isAtOuter, false);
  assert.equal(out.rampFactor, 0);
  assert.equal(ctrl.getOuterHoldTimeSec(), 0);

  // Stick up (rawY = -1): standard looks up (+pitch), invertY looks down (-pitch)
  ctrl.step({ rawX: 0, rawY: -1, isAds: false, invertY: false, dt: 0.016, params: customParams, out });
  assert.ok(out.pitchDegPerSec > 0);
  ctrl.step({ rawX: 0, rawY: -1, isAds: false, invertY: true, dt: 0.016, params: customParams, out });
  assert.ok(out.pitchDegPerSec < 0);
});

test('computeTwoLayerAimAssist enforces mouse=0, strength=0, slowdown formula, and micro-drift rotational AA', () => {
  const out = makeAaOut();

  // Mouse must ALWAYS be completely inactive
  computeTwoLayerAimAssist(
    {
      isPadActive: false,
      aaStrength: 0.6,
      angularErrorDeg: 0,
      bubbleAngleDeg: 5,
      targetDistanceMeters: 10,
      maxDistanceMeters: 55,
      targetDeltaYawDeg: 1.0,
      targetDeltaPitchDeg: 0.5,
      leftStickMag: 1,
      rightStickMag: 1,
      alwaysOnTest: true,
    },
    out,
  );
  assert.equal(out.engaged, false);
  assert.equal(out.slowdownFactor, 1.0);
  assert.equal(out.assistYawDeg, 0);
  assert.equal(out.assistPitchDeg, 0);

  // PAD with aaStrength = 0 is inactive
  computeTwoLayerAimAssist(
    {
      isPadActive: true,
      aaStrength: 0,
      angularErrorDeg: 0,
      bubbleAngleDeg: 5,
      targetDistanceMeters: 10,
      maxDistanceMeters: 55,
      targetDeltaYawDeg: 1.0,
      targetDeltaPitchDeg: 0.5,
      leftStickMag: 0.5,
      rightStickMag: 0,
    },
    out,
  );
  assert.equal(out.engaged, false);
  assert.equal(out.slowdownFactor, 1.0);
  assert.equal(out.assistYawDeg, 0);

  // Both sticks exactly 0 -> slowdown active, rotational AA inactive unless alwaysOnTest
  computeTwoLayerAimAssist(
    {
      isPadActive: true,
      aaStrength: 0.4,
      angularErrorDeg: 0,
      bubbleAngleDeg: 5,
      targetDistanceMeters: 10,
      maxDistanceMeters: 55,
      targetDeltaYawDeg: 1.0,
      targetDeltaPitchDeg: 0.5,
      leftStickMag: 0,
      rightStickMag: 0,
    },
    out,
  );
  assert.equal(out.engaged, true);
  assert.equal(out.rotationalActive, false);
  assert.ok(Math.abs(out.slowdownFactor - (1 - 0.45 * 0.4 * 1.0)) < 1e-6);
  assert.equal(out.assistYawDeg, 0);

  // alwaysOnTest enables rotational AA even with 0 stick input
  computeTwoLayerAimAssist(
    {
      isPadActive: true,
      aaStrength: 0.4,
      angularErrorDeg: 0,
      bubbleAngleDeg: 5,
      targetDistanceMeters: 10,
      maxDistanceMeters: 55,
      targetDeltaYawDeg: 1.0,
      targetDeltaPitchDeg: 0.5,
      leftStickMag: 0,
      rightStickMag: 0,
      alwaysOnTest: true,
    },
    out,
  );
  assert.equal(out.rotationalActive, true);
  assert.ok(Math.abs(out.assistYawDeg - 0.4) < 1e-6);
  assert.ok(Math.abs(out.assistPitchDeg - 0.5 * 0.4 * 0.6) < 1e-6);

  // Micro drift > 0.01 activates rotational AA with 0ms latency
  computeTwoLayerAimAssist(
    {
      isPadActive: true,
      aaStrength: 0.6,
      angularErrorDeg: 0,
      bubbleAngleDeg: 5,
      targetDistanceMeters: 10,
      maxDistanceMeters: 55,
      targetDeltaYawDeg: 2.0,
      targetDeltaPitchDeg: 1.0,
      leftStickMag: 0,
      rightStickMag: 0.015,
    },
    out,
  );
  assert.equal(out.rotationalActive, true);
  assert.ok(Math.abs(out.assistYawDeg - 1.2) < 1e-6);
  assert.ok(Math.abs(out.assistPitchDeg - 1.0 * 0.6 * 0.6) < 1e-6);
});

test('computeRelativeTargetAngularDelta tracks both target motion and player strafe parallax', () => {
  // Stationary player, target moves RIGHT (+x)
  const targetMove = computeRelativeTargetAngularDelta({
    prevCamX: 0,
    prevCamY: 1.5,
    prevCamZ: 0,
    currCamX: 0,
    currCamY: 1.5,
    currCamZ: 0,
    prevTargetX: 0,
    prevTargetY: 1.5,
    prevTargetZ: -10,
    currTargetX: 1,
    currTargetY: 1.5,
    currTargetZ: -10,
  });
  assert.ok(targetMove.deltaYawDeg > 0);
  assert.ok(Math.abs(targetMove.deltaPitchDeg) < 1e-6);

  // Stationary target, player strafes LEFT (-x) -> target appears to move RIGHT (+deltaYawDeg)
  const strafeParallax = computeRelativeTargetAngularDelta({
    prevCamX: 0,
    prevCamY: 1.5,
    prevCamZ: 0,
    currCamX: -1,
    currCamY: 1.5,
    currCamZ: 0,
    prevTargetX: 0,
    prevTargetY: 1.5,
    prevTargetZ: -10,
    currTargetX: 0,
    currTargetY: 1.5,
    currTargetZ: -10,
  });
  assert.ok(Math.abs(strafeParallax.deltaYawDeg - targetMove.deltaYawDeg) < 1e-6);
});

test('normalizeLeftStick preserves drift at 0% and filters drift at 5%', () => {
  const zeroDz = normalizeLeftStick(0.02, 0, 0);
  assert.ok(zeroDz.mag > 0);
  assert.ok(Math.abs(zeroDz.x - 0.02) < 1e-6);

  const filtered = normalizeLeftStick(0.02, 0, 0.05);
  assert.equal(filtered.mag, 0);
  assert.equal(filtered.x, 0);
});
