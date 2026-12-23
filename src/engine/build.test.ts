import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILD_CELL_SIZE,
  BUILD_FLOOR_HEIGHT,
  BuildGridSystem,
  WALL_EDIT_MASKS,
  makeCellKey,
  makeWallKey,
  sampleConeLocalHeight,
  sampleRampLocalHeight,
  stepBuildPlayerMovement,
  type BuildPlayerKinematics,
} from './BuildGridSystem';
import {
  BuildDirector,
  computeBuildCameraPose,
} from './BuildDirector';
import { DEFAULT_BUILD_CONFIG, formatKeyCodeLabel } from '../types/build';

test('BuildGridSystem: places pieces, prevents duplicates, and blocks ramp+cone conflict in same cell', () => {
  const grid = new BuildGridSystem();
  const w1 = grid.placePiece({ type: 'wall', axis: 'z', gx: 0, gy: 0, gz: -2, owner: 'player' });
  assert.ok(w1);
  assert.equal(w1.key, makeWallKey('z', 0, 0, -2));

  // Duplicate wall at same key is rejected
  const wDup = grid.placePiece({ type: 'wall', axis: 'z', gx: 0, gy: 0, gz: -2, owner: 'player' });
  assert.equal(wDup, null);

  // Ramp and Cone cannot occupy same interior cell simultaneously
  const ramp = grid.placePiece({ type: 'ramp', gx: 0, gy: 0, gz: -2, dir: 0, owner: 'player' });
  assert.ok(ramp);
  assert.equal(ramp.key, makeCellKey('ramp', 0, 0, -2));

  const coneConflict = grid.placePiece({ type: 'cone', gx: 0, gy: 0, gz: -2, owner: 'player' });
  assert.equal(coneConflict, null);

  // Floor in the same cell IS allowed alongside a ramp
  const floor = grid.placePiece({ type: 'floor', gx: 0, gy: 0, gz: -2, owner: 'player' });
  assert.ok(floor);
});

test('BuildGridSystem: 3x3 wall edit masks govern both raycast bullets and walk-through collision', () => {
  const grid = new BuildGridSystem();
  const wall = grid.placePiece({ type: 'wall', axis: 'z', gx: 0, gy: 0, gz: -2, owner: 'player' });
  assert.ok(wall);

  const wallZ = -2 * BUILD_CELL_SIZE; // -7.2
  const centerX = 0.5 * BUILD_CELL_SIZE; // 1.8

  // Solid wall blocks center ray
  const solidHit = grid.raycast(centerX, 1.6, wallZ + 2, 0, 0, -1, 10);
  assert.ok(solidHit);
  assert.equal(solidHit.piece.key, wall.key);

  // Edit center WINDOW -> bullet passes through center tile, but walking is still blocked
  assert.equal(grid.applyEdit(wall.key, WALL_EDIT_MASKS.WINDOW), true);
  const throughWindow = grid.raycast(centerX, 1.6, wallZ + 2, 0, 0, -1, 10);
  assert.equal(throughWindow, null);

  // Solid lower tile of windowed wall still blocks bullets
  const hitLower = grid.raycast(centerX, 0.5, wallZ + 2, 0, 0, -1, 10);
  assert.ok(hitLower);

  // Edit-mode raycast (ignoreEdits: true) still hits the wall through the window so player can reset it
  const reEditHit = grid.raycast(centerX, 1.6, wallZ + 2, 0, 0, -1, 10, { ignoreEdits: true });
  assert.ok(reEditHit);
  assert.equal(reEditHit.tileIndex, 4);

  // Walking straight through a WINDOW is blocked by resolveWallCollisions
  const blockedPos = grid.resolveWallCollisions(centerX, 0, wallZ + 0.15, 0.36, 1.7);
  assert.ok(blockedPos.z >= wallZ + 0.35);

  // Edit DOOR_CENTER -> player CAN walk cleanly through the doorway!
  assert.equal(grid.applyEdit(wall.key, WALL_EDIT_MASKS.DOOR_CENTER), true);
  const doorWalkPos = grid.resolveWallCollisions(centerX, 0, wallZ + 0.15, 0.36, 1.7);
  assert.ok(Math.abs(doorWalkPos.z - (wallZ + 0.15)) < 1e-4);

  // Edit PEANUT_BUTTER_RIGHT (top-right 3 tiles) -> upper-right ray passes, lower-left blocks
  assert.equal(grid.applyEdit(wall.key, WALL_EDIT_MASKS.PEANUT_BUTTER_RIGHT), true);
  const rightPeekRay = grid.raycast(0.82 * BUILD_CELL_SIZE, 2.5, wallZ + 2, 0, 0, -1, 10);
  assert.equal(rightPeekRay, null);
  const leftCoverRay = grid.raycast(0.2 * BUILD_CELL_SIZE, 1.4, wallZ + 2, 0, 0, -1, 10);
  assert.ok(leftCoverRay);
});

test('BuildGridSystem: ramp elevation and stepBuildPlayerMovement climb smoothly to story 1', () => {
  const grid = new BuildGridSystem();
  // Place ramp in cell (0, 0, -2) ascending toward -Z (dir=0)
  const ramp = grid.placePiece({ type: 'ramp', gx: 0, gy: 0, gz: -2, dir: 0, owner: 'player' });
  assert.ok(ramp);

  // Verify local ramp height rises from 0 at v=1 (+Z edge) to BUILD_FLOOR_HEIGHT at v=0 (-Z edge)
  assert.ok(Math.abs((sampleRampLocalHeight(0.5, 1.0, 0, 0) ?? -1) - 0) < 1e-5);
  assert.ok(Math.abs((sampleRampLocalHeight(0.5, 0.5, 0, 0) ?? -1) - BUILD_FLOOR_HEIGHT * 0.5) < 1e-5);
  assert.ok(Math.abs((sampleRampLocalHeight(0.5, 0.0, 0, 0) ?? -1) - BUILD_FLOOR_HEIGHT) < 1e-5);

  // Cone raised on its two northern corners (NW=1, NE=2 -> mask 3) acts like a full 3.2m ramp
  assert.ok(Math.abs(sampleConeLocalHeight(0.5, 0.0, 3) - BUILD_FLOOR_HEIGHT) < 1e-5);
  assert.ok(Math.abs(sampleConeLocalHeight(0.5, 1.0, 3) - 0) < 1e-5);

  // Place upper landing floor at (0, 1, -3)
  grid.placePiece({ type: 'floor', gx: 0, gy: 1, gz: -3, owner: 'player' });

  const state: BuildPlayerKinematics = {
    x: 0.5 * BUILD_CELL_SIZE,
    y: 0,
    z: -1 * BUILD_CELL_SIZE + 0.4, // just south of ramp entry
    vx: 0,
    vy: 0,
    vz: 0,
    grounded: true,
    crouchBlend: 0,
    eyeY: 1.62,
    moveSpeedNorm: 0,
  };

  // Walk straight forward (-Z, yawDeg=0) for 1.2s at 60Hz up the ramp onto story 1 floor
  for (let i = 0; i < 72; i++) {
    stepBuildPlayerMovement({
      state,
      grid,
      dt: 1 / 60,
      yawDeg: 0,
      forward: 1,
      right: 0,
      jumpJustPressed: false,
      crouchHeld: false,
      sprintHeld: false,
      isAds: false,
    });
  }
  assert.ok(state.y > BUILD_FLOOR_HEIGHT - 0.15, `expected player to climb to ~3.2m, got ${state.y}`);
  assert.equal(state.grounded, true);
});

test('computeBuildCameraPose: TPS spring-arm pulls in near rear wall and FPS stays at eye', () => {
  const grid = new BuildGridSystem();
  // Place solid wall right behind player at Z = 0
  grid.placePiece({ type: 'wall', axis: 'z', gx: 0, gy: 0, gz: 0, owner: 'player' });

  const tpsPose = computeBuildCameraPose({
    playerX: 1.8,
    playerY: 0,
    playerZ: -0.6,
    eyeY: 1.62,
    yawDeg: 0, // facing -Z, so camera spring-arm extends toward +Z into wall at Z=0
    pitchDeg: 0,
    cameraView: 'tps',
    adsBlend: 0,
    prevBackDist: 2.75,
    dt: 1 / 60,
    grid,
  });

  // Camera must NOT clip behind Z = 0 wall
  assert.ok(tpsPose.camZ < -0.05, `expected TPS camera in front of rear wall Z=0, got ${tpsPose.camZ}`);
  assert.ok(tpsPose.actualBackDist < 1.0);

  const fpsPose = computeBuildCameraPose({
    playerX: 1.8,
    playerY: 0,
    playerZ: -0.6,
    eyeY: 1.62,
    yawDeg: 0,
    pitchDeg: 0,
    cameraView: 'fps',
    adsBlend: 0,
    prevBackDist: 0,
    dt: 1 / 60,
    grid,
  });
  assert.equal(fpsPose.camX, 1.8);
  assert.equal(fpsPose.camY, 1.62);
  assert.equal(fpsPose.camZ, -0.6);
  assert.equal(fpsPose.actualBackDist, 0);
});

test('BuildDirector: Turbo Build, Edit Mode + Edit-on-Release + 1-click Right-Click Reset', () => {
  const dir = new BuildDirector({
    ...DEFAULT_BUILD_CONFIG,
    subMode: 'freebuild',
    cameraView: 'fps',
    editOnRelease: true,
  });
  dir.resetMatch();

  // Select Wall, compute preview, place via Turbo Build
  dir.selectBuildPiece('wall');
  const pose = computeBuildCameraPose({
    playerX: dir.playerMove.x,
    playerY: dir.playerMove.y,
    playerZ: dir.playerMove.z,
    eyeY: dir.playerMove.eyeY,
    yawDeg: 0,
    pitchDeg: 0,
    cameraView: 'fps',
    adsBlend: 0,
    prevBackDist: 0,
    dt: 1 / 60,
    grid: dir.grid,
  });
  dir.updateAimAndPreview(pose, 0, 0);
  const placed = dir.tryPlaceCurrentPreview();
  assert.ok(placed);
  assert.equal(placed.type, 'wall');
  assert.equal(dir.piecesPlaced, 1);

  // Enter Edit Mode looking straight at the newly placed wall
  const entered = dir.toggleEditMode(pose);
  assert.equal(entered.action, 'entered');
  assert.ok(dir.activeEdit);
  assert.equal(dir.toolMode, 'edit');

  // Press left mouse on center tile (window) then release -> editOnRelease auto-confirms!
  const paintRes = dir.updateEditHoverAndPaint(pose, true, true, false, false);
  assert.equal(paintRes.tileSelected, true);
  assert.equal(paintRes.confirmed, false);

  const releaseRes = dir.updateEditHoverAndPaint(pose, false, false, true, false);
  assert.equal(releaseRes.confirmed, true);
  assert.equal(dir.toolMode, 'weapon');
  assert.equal(dir.editsCompleted, 1);
  assert.notEqual(placed.editMask, 0);

  // Re-enter edit mode looking through the hole and Right-Click Reset in 1 click
  const reEnter = dir.toggleEditMode(pose);
  assert.equal(reEnter.action, 'entered');
  const resetRes = dir.updateEditHoverAndPaint(pose, false, false, false, true);
  assert.equal(resetRes.confirmed, true);
  assert.equal(resetRes.isReset, true);
  assert.equal(placed.editMask, 0);
});

test('BuildDirector: Box Fight 1v1 seeds sealed arena, runs build-aware bot, and awards round win on elimination', () => {
  const dir = new BuildDirector({
    ...DEFAULT_BUILD_CONFIG,
    subMode: 'boxfight',
    difficulty: 'master',
    format: 'bo5',
  });
  dir.resetMatch();

  // Box Fight spawns player & bot separated by starter walls in a sealed arena
  assert.ok(dir.grid.pieces.size > 30);
  assert.equal(dir.roundNumber, 1);
  assert.equal(dir.playerRounds, 0);
  assert.equal(dir.botRounds, 0);

  // Step simulation briefly and confirm bot does not throw and stays inside box fight bounds
  for (let i = 0; i < 60; i++) {
    dir.step(1 / 60, 0);
  }
  const wb = dir.grid.getWorldBounds();
  assert.ok(dir.botX >= wb.minX && dir.botX <= wb.maxX);
  assert.ok(dir.botZ >= wb.minZ && dir.botZ <= wb.maxZ);

  // Eliminate bot -> player wins round 1 and enters round_over phase
  const killRes = dir.registerPlayerHitOnBot({
    rawDamage: 220,
    isHeadshot: true,
    hitWorldX: dir.botX,
    hitWorldY: dir.botY + 1.5,
    hitWorldZ: dir.botZ,
  });
  assert.equal(killRes.killed, true);
  assert.equal(dir.playerRounds, 1);
  assert.equal(dir.phase, 'round_over');
});

test('formatKeyCodeLabel formats key codes cleanly for HUD badges', () => {
  assert.equal(formatKeyCodeLabel('KeyZ'), 'Z');
  assert.equal(formatKeyCodeLabel('Digit1'), '1');
  assert.equal(formatKeyCodeLabel('Backspace'), 'BS');
  assert.equal(formatKeyCodeLabel('ControlLeft'), 'CTRL');
});
