import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DUEL_CONFIG, DUEL_MAP_IDS } from '../types/duel';
import {
  DUEL_COVER_BOXES,
  DUEL_MAPS,
  hasLineOfSight,
  resolveCircleAabbCollision,
} from '../data/duelArena';
import {
  TRAINER_DISTANCE_PRESETS,
  resolveTrainerSpawnBounds,
  sanitizeSettings,
} from '../types/settings';
import {
  BATTERY_DURATION_SEC,
  BOT_DIFFICULTY_SPECS,
  DuelDirector,
  SYRINGE_DURATION_SEC,
  SYRINGE_HEAL_AMOUNT,
  applyDamageToVitals,
  cancelHeal,
  createCombatantVitals,
  createDuelPlayerMoveState,
  startHeal,
  stepDuelPlayerMovement,
  stepHeal,
} from './DuelDirector';

describe('1v1 Bot Duel — Evo Shield, Crack, Flesh Overflow & Consumable Healing', () => {
  it('absorbs shield damage first, cracks on exact break, overflows into flesh HP, and kills at 0 HP', () => {
    const blue = createCombatantVitals('blue');
    assert.equal(blue.maxShield, 75);
    assert.equal(blue.shield, 75);
    assert.equal(blue.hp, 100);

    const hit1 = applyDamageToVitals(blue, 50);
    assert.equal(hit1.shieldDamage, 50);
    assert.equal(hit1.fleshDamage, 0);
    assert.equal(hit1.cracked, false);
    assert.equal(hit1.killed, false);
    assert.equal(blue.shield, 25);
    assert.equal(blue.hp, 100);

    // 45 damage breaks remaining 25 shield and overflows 20 into flesh HP
    const hit2 = applyDamageToVitals(blue, 45);
    assert.equal(hit2.shieldDamage, 25);
    assert.equal(hit2.fleshDamage, 20);
    assert.equal(hit2.cracked, true);
    assert.equal(hit2.hitArmor, true);
    assert.equal(hit2.killed, false);
    assert.equal(blue.shield, 0);
    assert.equal(blue.hp, 80);

    // Subsequent flesh-only hit does not re-trigger shield crack
    const hit3 = applyDamageToVitals(blue, 90);
    assert.equal(hit3.shieldDamage, 0);
    assert.equal(hit3.fleshDamage, 80);
    assert.equal(hit3.cracked, false);
    assert.equal(hit3.hitArmor, false);
    assert.equal(hit3.killed, true);
    assert.equal(blue.hp, 0);
  });

  it('supports Purple (100) and Red (125) Evo Shield capacities', () => {
    const purple = createCombatantVitals('purple');
    const red = createCombatantVitals('red');
    assert.equal(purple.maxShield, 100);
    assert.equal(red.maxShield, 125);
  });

  it('completes Shield Battery in 5.0s, restores full shield, and supports cancel without consuming item', () => {
    const v = createCombatantVitals('red');
    applyDamageToVitals(v, 110);
    assert.equal(v.shield, 15);
    assert.equal(v.batteries, 2);

    assert.equal(startHeal(v, 'battery'), true);
    assert.ok(v.activeHeal);
    stepHeal(v, 2.5);
    assert.equal(cancelHeal(v), true);
    assert.equal(v.activeHeal, null);
    assert.equal(v.batteries, 2, 'Cancelled heal must not consume a battery');
    assert.equal(v.shield, 15);

    assert.equal(startHeal(v, 'battery'), true);
    const doneMid = stepHeal(v, BATTERY_DURATION_SEC - 0.5);
    assert.equal(doneMid, null);
    const doneEnd = stepHeal(v, 0.55);
    assert.equal(doneEnd, 'battery');
    assert.equal(v.shield, 125);
    assert.equal(v.batteries, 1);
  });

  it('completes Syringe in 5.0s and restores +25 HP capped at 100', () => {
    const v = createCombatantVitals('purple');
    applyDamageToVitals(v, 115); // cracks 100 shield, deals 15 flesh -> 85 HP
    assert.equal(v.hp, 85);

    assert.equal(startHeal(v, 'syringe'), true);
    const done = stepHeal(v, SYRINGE_DURATION_SEC + 0.05);
    assert.equal(done, 'syringe');
    assert.equal(v.hp, Math.min(100, 85 + SYRINGE_HEAL_AMOUNT));
    assert.equal(v.syringes, 1);
  });
});

describe('1v1 Bot Duel — Cover AABB Collision & 3D Line of Sight', () => {
  it('slides circle smoothly outside cover box without penetrating interior', () => {
    const centerCrate = DUEL_COVER_BOXES[0]; // x=0, z=-7.5, width=2.8, depth=1.15
    const out = { x: 0, z: 0 };
    resolveCircleAabbCollision(0, centerCrate.z + 0.2, 0.42, DUEL_COVER_BOXES, out);
    const minValidZ = centerCrate.z + centerCrate.depth * 0.5 + 0.42;
    assert.ok(out.z >= minValidZ - 1e-4, `Expected z >= ${minValidZ}, got ${out.z}`);
  });

  it('allows standing LOS over center 1.12m head-glitch crate but blocks crouched LOS', () => {
    // Center crate sits at z = -7.5 with height = 1.12m
    const standingLos = hasLineOfSight(0, 1.65, -2.5, 0, 1.65, -12.5, DUEL_COVER_BOXES);
    assert.equal(standingLos, true, 'Standing eye height (1.65m) should see over 1.12m head-glitch');

    const crouchedLos = hasLineOfSight(0, 0.95, -2.5, 0, 0.95, -12.5, DUEL_COVER_BOXES);
    assert.equal(crouchedLos, false, 'Crouched eye height (0.95m) should be blocked by 1.12m crate');
  });

  it('blocks standing LOS through 2.8m full pillars', () => {
    // player_pillar_left sits at x=-5.2, z=-3.6, height=2.8
    const blocked = hasLineOfSight(-5.2, 1.65, 0.5, -5.2, 1.65, -9.0, DUEL_COVER_BOXES);
    assert.equal(blocked, false, 'Full 2.8m pillar must block standing LOS');
  });
});

describe('1v1 Bot Duel — Apex Sprint, Slide & Slide-Jump Movement Physics', () => {
  it('triggers high-speed slide burst on sprint+crouch, decays smoothly, and preserves momentum on slide-jump', () => {
    const state = createDuelPlayerMoveState();

    // Build forward sprint speed first
    for (let i = 0; i < 15; i++) {
      stepDuelPlayerMovement({
        state,
        dt: 0.016,
        yawDeg: 0,
        forward: 1,
        right: 0,
        crouchHeld: false,
        jumpJustPressed: false,
        sprintHeld: true,
        autoSprint: true,
        isAds: false,
        isHealing: false,
        isFiring: false,
        botX: 0,
        botZ: -16,
      });
    }
    const preSlideSpeed = Math.hypot(state.vx, state.vz);
    assert.ok(preSlideSpeed > 5.0, `Expected sprint speed > 5.0, got ${preSlideSpeed}`);

    // Press crouch while sprinting -> Slide impulse
    const slideRes = stepDuelPlayerMovement({
      state,
      dt: 0.016,
      yawDeg: 0,
      forward: 1,
      right: 0,
      crouchHeld: true,
      jumpJustPressed: false,
      sprintHeld: true,
      autoSprint: true,
      isAds: false,
      isHealing: false,
      isFiring: false,
      botX: 0,
      botZ: -16,
    });
    assert.equal(slideRes.slideStarted, true);
    assert.equal(state.isSliding, true);
    assert.ok(state.slideSpeed >= 8.5, `Expected slide burst >= 8.5 m/s, got ${state.slideSpeed}`);

    // Jump mid-slide -> Slide-Jump preserves high airborne horizontal velocity
    const jumpRes = stepDuelPlayerMovement({
      state,
      dt: 0.016,
      yawDeg: 0,
      forward: 1,
      right: 0,
      crouchHeld: true,
      jumpJustPressed: true,
      sprintHeld: true,
      autoSprint: true,
      isAds: false,
      isHealing: false,
      isFiring: false,
      botX: 0,
      botZ: -16,
    });
    assert.equal(jumpRes.jumpedOutOfSlide, true);
    assert.equal(state.airborne, true);
    assert.equal(state.isSliding, false);
    const airborneSpeed = Math.hypot(state.vx, state.vz);
    assert.ok(airborneSpeed > 7.5, `Slide-jump must retain momentum (>7.5 m/s), got ${airborneSpeed}`);
    assert.ok(state.slideCooldownSec > 0, 'Slide cooldown should be set after slide-jump');
  });
});

describe('1v1 Bot Duel — Dual-Weapon Switching & Tactical Bot AI FSM', () => {
  it('preserves independent magazine counts across weapon swaps and cancels active reload on swap', () => {
    const dir = new DuelDirector({
      ...DEFAULT_DUEL_CONFIG,
      primaryWeaponId: 'duel_r301',
      secondaryWeaponId: 'duel_wingman',
    });

    assert.equal(dir.activeSlot, 0);
    const initMag0 = dir.slots[0].ammoInMag;
    const initMag1 = dir.slots[1].ammoInMag;

    // Fire 5 shots on primary and start reloading
    for (let i = 0; i < 5; i++) dir.consumePlayerBullet();
    assert.equal(dir.slots[0].ammoInMag, initMag0 - 5);
    assert.equal(dir.triggerPlayerReload(), true);
    assert.equal(dir.slots[0].isReloading, true);

    // Swap to secondary -> cancels primary reload and preserves its partial magazine
    assert.equal(dir.switchWeaponSlot(1), true);
    assert.equal(dir.activeSlot, 1);
    assert.equal(dir.slots[0].isReloading, false);
    assert.equal(dir.slots[0].ammoInMag, initMag0 - 5);
    assert.equal(dir.slots[1].ammoInMag, initMag1);
    assert.equal(dir.canPlayerFire(), false, 'Cannot fire during swap animation');

    // Step past swap animation
    dir.step(0.5, 0);
    assert.equal(dir.canPlayerFire(), true);
    dir.consumePlayerBullet();
    assert.equal(dir.slots[1].ammoInMag, initMag1 - 1);

    // Swap back to primary -> secondary ammo preserved
    assert.equal(dir.switchWeaponSlot(0), true);
    assert.equal(dir.slots[1].ammoInMag, initMag1 - 1);
    assert.equal(dir.slots[0].ammoInMag, initMag0 - 5);
  });

  it('transitions bot to retreat_cover / heal_battery after shield crack and scales difficulty specs monotonically', () => {
    assert.ok(
      BOT_DIFFICULTY_SPECS.master.aimErrorDeg < BOT_DIFFICULTY_SPECS.intermediate.aimErrorDeg &&
        BOT_DIFFICULTY_SPECS.intermediate.aimErrorDeg < BOT_DIFFICULTY_SPECS.beginner.aimErrorDeg,
      'Higher difficulty must have tighter aim error',
    );
    assert.ok(
      BOT_DIFFICULTY_SPECS.master.reactionSec < BOT_DIFFICULTY_SPECS.intermediate.reactionSec &&
        BOT_DIFFICULTY_SPECS.intermediate.reactionSec < BOT_DIFFICULTY_SPECS.beginner.reactionSec,
      'Higher difficulty must react faster',
    );

    const dir = new DuelDirector({
      ...DEFAULT_DUEL_CONFIG,
      difficulty: 'master',
      armorTier: 'purple',
    });

    // Crack bot's purple shield (100 damage)
    const hit = dir.registerPlayerHitOnBot({
      rawDamage: 100,
      isHeadshot: false,
      hitWorldX: dir.botX,
      hitWorldY: 1.4,
      hitWorldZ: dir.botZ,
    });
    assert.equal(hit.cracked, true);
    assert.equal(dir.shieldCracks, 1);

    // Step simulation -> bot should enter retreat_cover or heal_battery
    let sawRetreatOrHeal = false;
    for (let i = 0; i < 120; i++) {
      dir.step(0.05, 0);
      if (dir.botAiState === 'retreat_cover' || dir.botAiState === 'heal_battery') {
        sawRetreatOrHeal = true;
        break;
      }
    }
    assert.equal(sawRetreatOrHeal, true, `Expected bot to retreat/heal after crack, got ${dir.botAiState}`);

    // If bot is healing and player rushes within close range, bot cancels heal to fight
    dir.botAiState = 'heal_battery';
    startHeal(dir.botVitals, 'battery');
    dir.playerMove.x = dir.botX;
    dir.playerMove.z = dir.botZ + 3.0; // within healCancelRushDist
    dir.step(0.05, 0);
    assert.equal(
      dir.botVitals.activeHeal,
      null,
      'Bot must cancel battery heal when player rushes close',
    );
  });

  it('concludes match cleanly when BO5 roundsToWin (3) is reached', () => {
    const dir = new DuelDirector({
      ...DEFAULT_DUEL_CONFIG,
      format: 'bo5',
      armorTier: 'blue',
    });

    for (let r = 0; r < 3; r++) {
      const res = dir.registerPlayerHitOnBot({
        rawDamage: 250,
        isHeadshot: true,
        hitWorldX: 0,
        hitWorldY: 1.5,
        hitWorldZ: -12,
      });
      assert.equal(res.roundEnded, 'player_win');
      if (r < 2) {
        assert.equal(res.matchEnded, false);
        // Advance past intermission so next round auto-starts
        dir.step(2.0, 0);
        assert.equal(dir.phase, 'active');
      } else {
        assert.equal(res.matchEnded, true);
        assert.equal(dir.phase, 'match_over');
        assert.equal(dir.playerRounds, 3);
      }
    }
  });

  it('executes slide-jump even when crouch is released simultaneously or 1 frame before Space', () => {
    const state = createDuelPlayerMoveState();
    for (let i = 0; i < 15; i++) {
      stepDuelPlayerMovement({
        state,
        dt: 0.016,
        yawDeg: 0,
        forward: 1,
        right: 0,
        crouchHeld: false,
        jumpJustPressed: false,
        sprintHeld: true,
        autoSprint: true,
        isAds: false,
        isHealing: false,
        isFiring: false,
        botX: 0,
        botZ: -16,
      });
    }
    // Start slide
    stepDuelPlayerMovement({
      state,
      dt: 0.016,
      yawDeg: 0,
      forward: 1,
      right: 0,
      crouchHeld: true,
      jumpJustPressed: false,
      sprintHeld: true,
      autoSprint: true,
      isAds: false,
      isHealing: false,
      isFiring: false,
      botX: 0,
      botZ: -16,
    });
    assert.equal(state.isSliding, true);

    // Release crouch 1 frame before pressing Space (within 65ms coyote grace)
    stepDuelPlayerMovement({
      state,
      dt: 0.016,
      yawDeg: 0,
      forward: 1,
      right: 0,
      crouchHeld: false,
      jumpJustPressed: false,
      sprintHeld: true,
      autoSprint: true,
      isAds: false,
      isHealing: false,
      isFiring: false,
      botX: 0,
      botZ: -16,
    });
    assert.equal(state.isSliding, false);

    const graceJump = stepDuelPlayerMovement({
      state,
      dt: 0.016,
      yawDeg: 0,
      forward: 1,
      right: 0,
      crouchHeld: false,
      jumpJustPressed: true,
      sprintHeld: true,
      autoSprint: true,
      isAds: false,
      isHealing: false,
      isFiring: false,
      botX: 0,
      botZ: -16,
    });
    assert.equal(graceJump.jumpedOutOfSlide, true, 'Coyote grace should trigger slide-jump');
    assert.equal(state.airborne, true);
    assert.ok(Math.hypot(state.vx, state.vz) > 7.5, 'Coyote slide-jump must preserve momentum');
  });

  it('cancels bot mid-battery heal and stands up immediately when damaged by player', () => {
    const dir = new DuelDirector({
      ...DEFAULT_DUEL_CONFIG,
      difficulty: 'master',
      armorTier: 'purple',
    });

    // Put bot into crouched battery heal state
    applyDamageToVitals(dir.botVitals, 80);
    dir.botAiState = 'heal_battery';
    dir.botIsCrouching = true;
    startHeal(dir.botVitals, 'battery');
    assert.ok(dir.botVitals.activeHeal);

    // Player hits bot while it is healing
    dir.registerPlayerHitOnBot({
      rawDamage: 14,
      isHeadshot: false,
      hitWorldX: dir.botX,
      hitWorldY: 1.2,
      hitWorldZ: dir.botZ,
    });

    assert.equal(dir.botVitals.activeHeal, null, 'Bot must abort heal when taking damage');
    assert.equal(dir.botIsCrouching, false, 'Bot must stand up to fight back');
    assert.equal(dir.botAiState, 'engage_strafe');
  });

  it('spawns both player and bot completely behind full cover (0% initial LOS) across alternating rounds', () => {
    const dir = new DuelDirector({
      ...DEFAULT_DUEL_CONFIG,
      difficulty: 'intermediate',
      armorTier: 'purple',
    });

    // Round 1 (odd -> left pillar)
    const r1Los = hasLineOfSight(
      dir.playerMove.x,
      dir.playerMove.eyeY,
      dir.playerMove.z,
      dir.botX,
      1.62,
      dir.botZ,
      DUEL_COVER_BOXES,
    );
    assert.equal(r1Los, false, 'Round 1 must start completely behind cover with no initial LOS');
    assert.equal(dir.botAiState, 'cover_peek');

    // End Round 1 and advance to Round 2 (even -> right pillar)
    dir.registerPlayerHitOnBot({
      rawDamage: 250,
      isHeadshot: true,
      hitWorldX: dir.botX,
      hitWorldY: 1.5,
      hitWorldZ: dir.botZ,
    });
    dir.step(2.0, 0);
    assert.equal(dir.roundNumber, 2);

    const r2Los = hasLineOfSight(
      dir.playerMove.x,
      dir.playerMove.eyeY,
      dir.playerMove.z,
      dir.botX,
      1.62,
      dir.botZ,
      DUEL_COVER_BOXES,
    );
    assert.equal(r2Los, false, 'Round 2 must also start behind cover with no initial LOS');
    assert.ok(dir.playerMove.x > 0, 'Round 2 should alternate to the right cover pillar');
  });

  it('never pops a battery in front of an exposed enemy in close/mid LOS and finishes 1-shot enemies', () => {
    const dir = new DuelDirector({
      ...DEFAULT_DUEL_CONFIG,
      difficulty: 'master',
      armorTier: 'purple',
    });

    // Place both combatants in the open mid-lane at 5.5m distance with clear LOS
    dir.playerMove.x = 0;
    dir.playerMove.z = -3.0;
    dir.botX = 0;
    dir.botZ = -8.5; // Wait: center crate is at z=-7.5, place both on same side
    dir.playerMove.z = -1.5;
    dir.botX = 2.0;
    dir.botZ = -6.0;
    dir.botAiState = 'engage_strafe';

    const clearLos = hasLineOfSight(
      dir.playerMove.x,
      1.65,
      dir.playerMove.z,
      dir.botX,
      1.62,
      dir.botZ,
      DUEL_COVER_BOXES,
    );
    assert.equal(clearLos, true, 'Test setup must have clear LOS');

    // Crack bot's purple shield right in front of the player
    dir.registerPlayerHitOnBot({
      rawDamage: 100,
      isHeadshot: false,
      hitWorldX: dir.botX,
      hitWorldY: 1.4,
      hitWorldZ: dir.botZ,
    });

    for (let i = 0; i < 30; i++) {
      dir.step(0.05, 0);
      const exposed = hasLineOfSight(
        dir.playerMove.x,
        1.65,
        dir.playerMove.z,
        dir.botX,
        1.62,
        dir.botZ,
        DUEL_COVER_BOXES,
      );
      const dist = Math.hypot(dir.playerMove.x - dir.botX, dir.playerMove.z - dir.botZ);
      if (exposed || dist < 6.5) {
        assert.notEqual(
          dir.botAiState,
          'heal_battery',
          'Bot must NEVER pop a battery while exposed to enemy LOS or within close range',
        );
        assert.equal(dir.botVitals.activeHeal, null);
      }
    }

    // Even at longer range (10m with clear LOS), if player is 1-shot (30 HP), bot stays fighting instead of retreating to heal
    const dirFinish = new DuelDirector({
      ...DEFAULT_DUEL_CONFIG,
      difficulty: 'master',
      armorTier: 'purple',
    });
    dirFinish.playerMove.x = 2.2;
    dirFinish.playerMove.z = -1.5;
    dirFinish.botX = 2.2;
    dirFinish.botZ = -11.5;
    dirFinish.botAiState = 'engage_strafe';
    applyDamageToVitals(dirFinish.playerVitals, 170); // player at 0 shield / 30 HP (1-shot!)
    dirFinish.registerPlayerHitOnBot({
      rawDamage: 100,
      isHeadshot: false,
      hitWorldX: dirFinish.botX,
      hitWorldY: 1.4,
      hitWorldZ: dirFinish.botZ,
    });

    for (let i = 0; i < 20; i++) {
      dirFinish.step(0.05, 0);
      assert.notEqual(
        dirFinish.botAiState,
        'heal_battery',
        'Bot must not heal when opponent is 1-shot in LOS',
      );
      assert.notEqual(
        dirFinish.botAiState,
        'retreat_cover',
        'Bot should finish a 1-shot opponent instead of retreating to heal',
      );
    }
  });

  it('cancels active battery heal when player swings into LOS even before shooting', () => {
    const dir = new DuelDirector({
      ...DEFAULT_DUEL_CONFIG,
      difficulty: 'master',
      armorTier: 'purple',
    });

    // Put bot behind cover healing a battery at mid-range (~9m)
    applyDamageToVitals(dir.botVitals, 100);
    dir.botX = 2.2;
    dir.botZ = -11.5;
    dir.playerMove.x = 2.2;
    dir.playerMove.z = -2.5; // 9m away, unobstructed lane -> full LOS!
    dir.botAiState = 'heal_battery';
    dir.botIsCrouching = true;
    startHeal(dir.botVitals, 'battery');

    // Step past master reaction delay (~0.18s)
    for (let i = 0; i < 8; i++) {
      dir.step(0.05, 0);
    }

    assert.equal(
      dir.botVitals.activeHeal,
      null,
      'Bot must cancel battery heal when player establishes clear LOS on a swing',
    );
    assert.equal(dir.botIsCrouching, false, 'Bot must stand up after cancelling heal');
    assert.notEqual(dir.botAiState, 'heal_battery');
  });

  it('provides independent default scopes per duel weapon', () => {
    assert.equal(DEFAULT_DUEL_CONFIG.weaponScopes.duel_r301, '2x');
    assert.equal(DEFAULT_DUEL_CONFIG.weaponScopes.duel_flatline, '2x');
    assert.equal(DEFAULT_DUEL_CONFIG.weaponScopes.duel_r99, '1x');
    assert.equal(DEFAULT_DUEL_CONFIG.weaponScopes.duel_wingman, '1x');
  });

  it('guarantees behind-cover 0% initial LOS on both rounds across all 4 duel maps with increasing ranges', () => {
    const spawnDists: number[] = [];

    for (const mapId of DUEL_MAP_IDS) {
      const map = DUEL_MAPS[mapId];
      const dir = new DuelDirector({
        ...DEFAULT_DUEL_CONFIG,
        mapId,
        difficulty: 'intermediate',
      });

      // Round 1 (left pillar)
      const r1Los = hasLineOfSight(
        dir.playerMove.x,
        dir.playerMove.eyeY,
        dir.playerMove.z,
        dir.botX,
        1.62,
        dir.botZ,
        map.covers,
      );
      assert.equal(r1Los, false, `${mapId} Round 1 must start behind cover with 0 LOS`);
      assert.ok(dir.playerMove.x >= map.bounds.minX && dir.playerMove.x <= map.bounds.maxX);
      assert.ok(dir.playerMove.z >= map.bounds.minZ && dir.playerMove.z <= map.bounds.maxZ);
      assert.ok(dir.botZ >= map.bounds.minZ && dir.botZ <= map.bounds.maxZ);

      spawnDists.push(Math.hypot(dir.playerMove.x - dir.botX, dir.playerMove.z - dir.botZ));

      // Round 2 (right pillar)
      dir.registerPlayerHitOnBot({
        rawDamage: 250,
        isHeadshot: true,
        hitWorldX: dir.botX,
        hitWorldY: 1.5,
        hitWorldZ: dir.botZ,
      });
      dir.step(2.0, 0);
      assert.equal(dir.roundNumber, 2);

      const r2Los = hasLineOfSight(
        dir.playerMove.x,
        dir.playerMove.eyeY,
        dir.playerMove.z,
        dir.botX,
        1.62,
        dir.botZ,
        map.covers,
      );
      assert.equal(r2Los, false, `${mapId} Round 2 must also start behind cover with 0 LOS`);
      assert.ok(dir.playerMove.x > 0, `${mapId} Round 2 must alternate to right pillar`);
    }

    // Verify strict ascending range progression: cqc_pit < classic_arena < long_corridor < crossfire_ridge
    assert.ok(spawnDists[0] < spawnDists[1], 'cqc_pit should be closer than classic_arena');
    assert.ok(spawnDists[1] < spawnDists[2], 'classic_arena should be closer than long_corridor');
    assert.ok(spawnDists[2] < spawnDists[3], 'long_corridor should be closer than crossfire_ridge');
  });

  it('resolves Aim Trainer distance presets up to 60m and sanitizes persisted values', () => {
    const base = { minDistance: 14, maxDistance: 22, lateralBound: 8, minHeight: 0.25, maxHeight: 2.5 };
    assert.deepEqual(resolveTrainerSpawnBounds(base, 'scenario'), base);

    const cqc = resolveTrainerSpawnBounds(base, 'cqc');
    assert.ok(cqc.maxDistance <= 8);
    assert.equal(cqc.maxHeight, 2.5);

    const extreme = resolveTrainerSpawnBounds(base, 'extreme');
    assert.ok(extreme.minDistance >= 45 && extreme.maxDistance <= 60);
    assert.equal(extreme.minHeight, 0.25);

    assert.equal(TRAINER_DISTANCE_PRESETS.length, 6);
    assert.equal(sanitizeSettings({ trainerDistancePreset: 'long' }).trainerDistancePreset, 'long');
    assert.equal(sanitizeSettings({ trainerDistancePreset: 'invalid' }).trainerDistancePreset, 'scenario');
  });
});


