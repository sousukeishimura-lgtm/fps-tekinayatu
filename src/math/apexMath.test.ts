import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APEX_FOV_LUT,
  menuFovToClFovScale,
  clFovScaleToMenuFov,
  hfov43ToVfovDeg,
  vfovToHfov169Deg,
  computeHipFov,
  computeAdsSpec,
} from './apexFov';
import {
  M_YAW,
  computeEdpi,
  computeCmPer360,
  mouseDeltaToAnglesDeg,
  valorantToApexSens,
  ow2ToApexSens,
} from './apexSens';

test('cl_fovScale LUT matches exact anchor points', () => {
  for (const pt of APEX_FOV_LUT) {
    assert.ok(
      Math.abs(menuFovToClFovScale(pt.menuFov) - pt.clFovScale) < 1e-6,
      `Expected ${pt.menuFov} -> ${pt.clFovScale}`,
    );
    assert.ok(
      Math.abs(clFovScaleToMenuFov(pt.clFovScale) - pt.menuFov) < 1e-4,
      `Expected inverse ${pt.clFovScale} -> ${pt.menuFov}`,
    );
  }
});

test('cl_fovScale linearly interpolates midpoints and clamps bounds', () => {
  // Midpoint between 100 (1.411) and 104 (1.4675) is 102 -> 1.43925
  assert.ok(Math.abs(menuFovToClFovScale(102) - 1.43925) < 1e-6);
  assert.equal(menuFovToClFovScale(50), 1.0);
  assert.equal(menuFovToClFovScale(130), 1.55);
});

test('VFOV and 16:9 HFOV match Apex 4:3 projection math', () => {
  // cl_fovScale = 1.0 -> hfov43 = 70°
  const fov70 = computeHipFov(1.0);
  assert.ok(Math.abs(fov70.hfov43Deg - 70) < 1e-6);
  assert.ok(Math.abs(fov70.vfovDeg - 55.4126) < 0.05);
  assert.ok(Math.abs(fov70.hfov169Deg - 86.066) < 0.05);

  // cl_fovScale = 1.55 (Menu 110) -> hfov43 = 108.5°
  const fov110 = computeHipFov(1.55);
  assert.ok(Math.abs(fov110.hfov43Deg - 108.5) < 1e-6);
  const expectedVfov = hfov43ToVfovDeg(108.5);
  const expectedHfov169 = vfovToHfov169Deg(expectedVfov);
  assert.ok(Math.abs(fov110.vfovDeg - expectedVfov) < 1e-6);
  assert.ok(Math.abs(fov110.hfov169Deg - expectedHfov169) < 1e-6);
  assert.ok(fov110.vfovDeg > 90 && fov110.vfovDeg < 94);
  assert.ok(fov110.hfov169Deg > 120 && fov110.hfov169Deg < 126);
});

test('MDV 0% ADS sensitivity scales by tangent ratio of half-VFOV', () => {
  const hipSens = 1.5;
  const scale = 1.4675; // Menu 104
  const ads1x = computeAdsSpec(hipSens, scale, '1x', 1.0);
  const ads2x = computeAdsSpec(hipSens, scale, '2x', 1.0);
  const ads10x = computeAdsSpec(hipSens, scale, '10x', 1.0);

  assert.ok(ads1x.effectiveAdsSens < hipSens);
  assert.ok(ads2x.effectiveAdsSens < ads1x.effectiveAdsSens);
  assert.ok(ads10x.effectiveAdsSens < ads2x.effectiveAdsSens);

  // Multiplier scales linearly
  const ads1xMult = computeAdsSpec(hipSens, scale, '1x', 1.2);
  assert.ok(Math.abs(ads1xMult.effectiveAdsSens - ads1x.effectiveAdsSens * 1.2) < 1e-9);
});

test('eDPI, cm/360, yaw rotation, and game conversions are exact', () => {
  assert.equal(M_YAW, 0.022);
  assert.equal(computeEdpi(800, 1.5), 1200);

  // (360 / (1200 * 0.022)) * 2.54 = 34.636363...
  const cm = computeCmPer360(800, 1.5);
  assert.ok(Math.abs(cm - 34.6363636) < 0.001);

  const delta = mouseDeltaToAnglesDeg(100, -50, 1.5);
  assert.ok(Math.abs(delta.deltaYawDeg - 100 * 1.5 * 0.022) < 1e-9);
  assert.ok(Math.abs(delta.deltaPitchDeg - 50 * 1.5 * 0.022) < 1e-9);

  // VALORANT 0.4714 -> Apex ~1.5
  assert.ok(Math.abs(valorantToApexSens(0.4714) - 1.4999) < 0.01);
  // OW2 5.0 -> Apex 1.5 exactly
  assert.ok(Math.abs(ow2ToApexSens(5.0) - 1.5) < 1e-9);
});
