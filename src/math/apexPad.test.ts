import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PAD_SETTINGS } from '../types/settings';
import {
  alcCurveToExponent,
  processStickInput,
  updateExtraTurnRamp,
  computeAimAssistStep,
  resolveEffectivePadProfile,
  formatPadSummary,
  type StickOutput,
  type AimAssistResult,
  type ExtraTurnState,
} from './apexPad';

function makeStickOut(): StickOutput {
  return { x: 0, y: 0, rawMag: 0, scaledMag: 0, curvedMag: 0, atOuterEdge: false };
}

function makeAaOut(): AimAssistResult {
  return { slowdownFactor: 1, rotationalYawDeltaDeg: 0, rotationalPitchDeltaDeg: 0, engaged: false };
}

test('radial deadzone filters drift cleanly and preserves direction', () => {
  const out = makeStickOut();

  // Inside 0.05 circular deadzone -> zeroed
  processStickInput(0.03, 0.03, 0.05, 0.02, 0, out);
  assert.equal(out.x, 0);
  assert.equal(out.y, 0);
  assert.equal(out.curvedMag, 0);

  // Diagonal input outside deadzone keeps 45° symmetry
  processStickInput(0.5, 0.5, 0.05, 0.02, 0, out);
  assert.ok(Math.abs(out.x - out.y) < 1e-9);
  assert.ok(out.curvedMag > 0.65 && out.curvedMag < 0.78);
  assert.equal(out.atOuterEdge, false);

  // Outer threshold hits 1.0 cleanly
  processStickInput(0.99, 0, 0.05, 0.02, 10, out);
  assert.equal(out.atOuterEdge, true);
  assert.equal(out.curvedMag, 1.0);
  assert.ok(Math.abs(out.x - 1.0) < 1e-9);
});

test('response curve exponent scales classic steeper than linear at mid deflection', () => {
  const linearOut = makeStickOut();
  const classicOut = makeStickOut();

  assert.equal(alcCurveToExponent(0), 1.0);
  assert.equal(alcCurveToExponent(10), 2.0);
  assert.equal(alcCurveToExponent(20), 3.0);

  processStickInput(0.5, 0, 0.05, 0.02, 0, linearOut);
  processStickInput(0.5, 0, 0.05, 0.02, 10, classicOut);

  assert.ok(classicOut.curvedMag < linearOut.curvedMag);
  assert.ok(Math.abs(classicOut.curvedMag - linearOut.scaledMag * linearOut.scaledMag) < 1e-9);
});

test('extra turn ramp waits for delay and ramps smoothly to 1.0', () => {
  const state: ExtraTurnState = { delayTimerSec: 0, rampProgress: 0 };

  // Delay 40% -> 0.20s, Ramp 50% -> 0.30s
  assert.equal(updateExtraTurnRamp(state, true, 40, 50, 0.1), 0);
  assert.equal(updateExtraTurnRamp(state, true, 40, 50, 0.11), 0);

  const mid = updateExtraTurnRamp(state, true, 40, 50, 0.15);
  assert.ok(mid > 0.4 && mid < 0.6);

  const full = updateExtraTurnRamp(state, true, 40, 50, 0.3);
  assert.equal(full, 1.0);

  // Releasing stick edge resets immediately
  assert.equal(updateExtraTurnRamp(state, false, 40, 50, 0.016), 0);
  assert.equal(state.delayTimerSec, 0);
});

test('Aim Assist scales slowdown & rotational bias by PC 0.4 vs Console 0.6', () => {
  const off = makeAaOut();
  const pc = makeAaOut();
  const cs = makeAaOut();

  const common = {
    angularErrorDeg: 1.0,
    bubbleRadiusDeg: 6.0,
    targetYawVelDegPerSec: 30,
    targetPitchVelDegPerSec: 0,
    hasStickInput: true,
    isAds: true,
    dt: 0.016,
  };

  computeAimAssistStep({ ...common, mode: 'off', out: off });
  computeAimAssistStep({ ...common, mode: 'pc_04', out: pc });
  computeAimAssistStep({ ...common, mode: 'console_06', out: cs });

  assert.equal(off.engaged, false);
  assert.equal(off.slowdownFactor, 1.0);
  assert.equal(off.rotationalYawDeltaDeg, 0);

  assert.equal(pc.engaged, true);
  assert.equal(cs.engaged, true);
  assert.ok(cs.slowdownFactor < pc.slowdownFactor);
  assert.ok(cs.rotationalYawDeltaDeg > pc.rotationalYawDeltaDeg);

  // Without stick input, rotational bias stops while slowdown remains
  const noInput = makeAaOut();
  computeAimAssistStep({ ...common, mode: 'console_06', hasStickInput: false, out: noInput });
  assert.ok(noInput.slowdownFactor < 1.0);
  assert.equal(noInput.rotationalYawDeltaDeg, 0);
});

test('preset resolution and summary formatting reflect 4-3 Linear and ALC modes', () => {
  const profile = resolveEffectivePadProfile(DEFAULT_PAD_SETTINGS);
  assert.equal(profile.responseCurve, 0);
  assert.equal(profile.deadzone, 0.05);
  assert.equal(profile.yawSpeed, 240);
  assert.ok(formatPadSummary(DEFAULT_PAD_SETTINGS).includes('4-3 リニア'));

  const alcProfile = resolveEffectivePadProfile({
    ...DEFAULT_PAD_SETTINGS,
    sensMode: 'alc',
    aimAssist: 'console_06',
    alc: { ...DEFAULT_PAD_SETTINGS.alc, yawSpeed: 350, responseCurve: 8 },
  });
  assert.equal(alcProfile.yawSpeed, 350);
  assert.equal(alcProfile.responseCurve, 8);
  assert.ok(formatPadSummary({ ...DEFAULT_PAD_SETTINGS, sensMode: 'alc', aimAssist: 'console_06' }).includes('CS 0.6'));
});
