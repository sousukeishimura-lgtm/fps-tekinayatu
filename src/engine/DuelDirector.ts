import {
  ARMOR_TIER_MAX_SHIELD,
  DUEL_FORMAT_ROUNDS_TO_WIN,
  type ArmorTier,
  type BotAiState,
  type CombatantVitals,
  type CoverBoxDef,
  type DuelConfig,
  type DuelDifficulty,
  type DuelMapBounds,
  type DuelMapDef,
  type DuelRoundOutcome,
  type DuelWeaponId,
  type DuelWeaponSlotState,
  type HealType,
} from '../types/duel';
import {
  DUEL_ARENA_BOUNDS,
  DUEL_COVER_BOXES,
  DUEL_WEAPONS,
  getDuelMap,
  hasLineOfSight,
  resolveCircleAabbCollision,
} from '../data/duelArena';
import { clamp, degToRad } from '../math/apexFov';

export const BATTERY_DURATION_SEC = 5.0;
export const SYRINGE_DURATION_SEC = 5.0;
export const SYRINGE_HEAL_AMOUNT = 25;
export const WEAPON_SWAP_DURATION_SEC = 0.42;
export const ROUND_INTERMISSION_SEC = 1.55;
export const PLAYER_COLLISION_RADIUS = 0.42;
export const BOT_COLLISION_RADIUS = 0.42;

export const DUEL_STANDING_EYE_Y = 1.65;
export const DUEL_CROUCH_EYE_Y = 1.12;
export const DUEL_SLIDE_EYE_Y = 0.94;

export interface DamageResult {
  shieldDamage: number;
  fleshDamage: number;
  totalApplied: number;
  cracked: boolean;
  killed: boolean;
  hitArmor: boolean;
}

export function createCombatantVitals(armorTier: ArmorTier): CombatantVitals {
  const maxShield = ARMOR_TIER_MAX_SHIELD[armorTier];
  return {
    hp: 100,
    maxHp: 100,
    shield: maxShield,
    maxShield,
    armorTier,
    batteries: 2,
    syringes: 2,
    activeHeal: null,
  };
}

/**
 * Applies incoming Apex damage: Shield absorbs first, remainder overflows into flesh HP.
 * Triggers `cracked = true` on the exact shot that reduces shield from >0 to 0.
 */
export function applyDamageToVitals(vitals: CombatantVitals, rawDamage: number): DamageResult {
  const dmg = Math.max(0, Number.isFinite(rawDamage) ? rawDamage : 0);
  if (dmg <= 0 || vitals.hp <= 0) {
    return {
      shieldDamage: 0,
      fleshDamage: 0,
      totalApplied: 0,
      cracked: false,
      killed: vitals.hp <= 0,
      hitArmor: false,
    };
  }

  const hadShield = vitals.shield > 0;
  let shieldDamage = 0;
  let fleshDamage = 0;

  if (vitals.shield > 0) {
    shieldDamage = Math.min(vitals.shield, dmg);
    vitals.shield = Math.max(0, vitals.shield - shieldDamage);
    const overflow = dmg - shieldDamage;
    if (overflow > 0) {
      fleshDamage = Math.min(vitals.hp, overflow);
      vitals.hp = Math.max(0, vitals.hp - fleshDamage);
    }
  } else {
    fleshDamage = Math.min(vitals.hp, dmg);
    vitals.hp = Math.max(0, vitals.hp - fleshDamage);
  }

  const cracked = hadShield && vitals.shield <= 0;
  const killed = vitals.hp <= 0;

  return {
    shieldDamage,
    fleshDamage,
    totalApplied: shieldDamage + fleshDamage,
    cracked,
    killed,
    hitArmor: hadShield,
  };
}

export function canStartHeal(vitals: CombatantVitals, type: HealType): boolean {
  if (vitals.hp <= 0) return false;
  if (type === 'battery') {
    return vitals.batteries > 0 && vitals.shield < vitals.maxShield;
  }
  return vitals.syringes > 0 && vitals.hp < vitals.maxHp;
}

export function startHeal(vitals: CombatantVitals, type: HealType): boolean {
  if (vitals.activeHeal && vitals.activeHeal.type === type) {
    // Re-pressing same heal cancels cleanly
    vitals.activeHeal = null;
    return false;
  }
  if (!canStartHeal(vitals, type)) return false;
  vitals.activeHeal = {
    type,
    elapsedSec: 0,
    durationSec: type === 'battery' ? BATTERY_DURATION_SEC : SYRINGE_DURATION_SEC,
  };
  return true;
}

export function cancelHeal(vitals: CombatantVitals): boolean {
  if (!vitals.activeHeal) return false;
  vitals.activeHeal = null;
  return true;
}

/**
 * Advances active heal timer. Returns completed HealType when finished, otherwise null.
 */
export function stepHeal(vitals: CombatantVitals, dt: number): HealType | null {
  if (!vitals.activeHeal || vitals.hp <= 0) return null;
  vitals.activeHeal.elapsedSec += dt;
  if (vitals.activeHeal.elapsedSec >= vitals.activeHeal.durationSec) {
    const doneType = vitals.activeHeal.type;
    vitals.activeHeal = null;
    if (doneType === 'battery' && vitals.batteries > 0) {
      vitals.batteries -= 1;
      vitals.shield = vitals.maxShield;
    } else if (doneType === 'syringe' && vitals.syringes > 0) {
      vitals.syringes -= 1;
      vitals.hp = Math.min(vitals.maxHp, vitals.hp + SYRINGE_HEAL_AMOUNT);
    }
    return doneType;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Apex Sprint + Slide + Slide-Jump Player Movement Physics
// ---------------------------------------------------------------------------
export interface DuelPlayerMoveState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  airborne: boolean;
  crouchBlend: number;
  isSliding: boolean;
  slideElapsedSec: number;
  slideCooldownSec: number;
  slideDirX: number;
  slideDirZ: number;
  slideSpeed: number;
  slideGraceSec: number;
  wasCrouchHeld: boolean;
  cameraRollDeg: number;
  eyeY: number;
}

export function createDuelPlayerMoveState(): DuelPlayerMoveState {
  return {
    x: DUEL_ARENA_BOUNDS.playerSpawnX,
    y: 0,
    z: DUEL_ARENA_BOUNDS.playerSpawnZ,
    vx: 0,
    vy: 0,
    vz: 0,
    airborne: false,
    crouchBlend: 0,
    isSliding: false,
    slideElapsedSec: 0,
    slideCooldownSec: 0,
    slideDirX: 0,
    slideDirZ: -1,
    slideSpeed: 0,
    slideGraceSec: 0,
    wasCrouchHeld: false,
    cameraRollDeg: 0,
    eyeY: DUEL_STANDING_EYE_Y,
  };
}

const _slideCollisionOut = { x: 0, z: 0 };

export function stepDuelPlayerMovement(opts: {
  state: DuelPlayerMoveState;
  dt: number;
  yawDeg: number;
  forward: number;
  right: number;
  crouchHeld: boolean;
  jumpJustPressed: boolean;
  sprintHeld: boolean;
  autoSprint: boolean;
  isAds: boolean;
  isHealing: boolean;
  isFiring: boolean;
  botX: number;
  botZ: number;
  covers?: readonly CoverBoxDef[];
  bounds?: DuelMapBounds;
}): { slideStarted: boolean; jumpedOutOfSlide: boolean } {
  const { state, dt, yawDeg, forward, right, crouchHeld, jumpJustPressed, isAds, isHealing, isFiring } =
    opts;
  const covers = opts.covers ?? DUEL_COVER_BOXES;
  const bounds = opts.bounds ?? DUEL_ARENA_BOUNDS;

  let slideStarted = false;
  let jumpedOutOfSlide = false;

  if (state.slideCooldownSec > 0) {
    state.slideCooldownSec = Math.max(0, state.slideCooldownSec - dt);
  }
  if (state.slideGraceSec > 0) {
    state.slideGraceSec = Math.max(0, state.slideGraceSec - dt);
  }

  const yawRad = degToRad(yawDeg);
  const fwdX = -Math.sin(yawRad);
  const fwdZ = -Math.cos(yawRad);
  const rightX = Math.cos(yawRad);
  const rightZ = -Math.sin(yawRad);

  let ix = right;
  let iz = forward;
  const len = Math.hypot(ix, iz);
  if (len > 1) {
    ix /= len;
    iz /= len;
  }

  const canSprint =
    !isAds &&
    !isHealing &&
    !isFiring &&
    !crouchHeld &&
    iz > 0.55 &&
    (opts.autoSprint || opts.sprintHeld);

  const horizSpeed = Math.hypot(state.vx, state.vz);
  const crouchJustPressed = crouchHeld && !state.wasCrouchHeld;

  // Trigger Sprint -> Slide burst
  if (
    !state.isSliding &&
    !state.airborne &&
    !isHealing &&
    crouchJustPressed &&
    state.slideCooldownSec <= 0 &&
    horizSpeed >= 5.35
  ) {
    state.isSliding = true;
    state.slideElapsedSec = 0;
    state.slideGraceSec = 0;
    state.slideSpeed = Math.max(9.4, Math.min(10.2, horizSpeed * 1.42));
    state.slideDirX = state.vx / horizSpeed;
    state.slideDirZ = state.vz / horizSpeed;
    state.vx = state.slideDirX * state.slideSpeed;
    state.vz = state.slideDirZ * state.slideSpeed;
    slideStarted = true;
  }

  // Evaluate Jump BEFORE crouch-release ends slide so simultaneous Ctrl-release + Space always slide-jumps cleanly!
  if (jumpJustPressed && !state.airborne) {
    if (state.isSliding || state.slideGraceSec > 0) {
      state.isSliding = false;
      state.slideGraceSec = 0;
      state.slideCooldownSec = 1.15;
      const keepSpeed = Math.max(7.2, state.slideSpeed * 0.92);
      state.vx = state.slideDirX * keepSpeed;
      state.vz = state.slideDirZ * keepSpeed;
      state.vy = 6.55;
      jumpedOutOfSlide = true;
    } else {
      state.vy = 6.2;
    }
    state.airborne = true;
  }

  if (state.isSliding) {
    state.slideElapsedSec += dt;
    // Slight directional air/ground steering while sliding
    const steerX = rightX * ix;
    const steerZ = rightZ * ix;
    state.slideDirX += steerX * dt * 0.65;
    state.slideDirZ += steerZ * dt * 0.65;
    const dLen = Math.hypot(state.slideDirX, state.slideDirZ);
    if (dLen > 1e-5) {
      state.slideDirX /= dLen;
      state.slideDirZ /= dLen;
    }

    // Smooth Apex slide friction decay
    state.slideSpeed = Math.max(0, state.slideSpeed - 5.1 * dt);
    state.vx = state.slideDirX * state.slideSpeed;
    state.vz = state.slideDirZ * state.slideSpeed;

    if (!crouchHeld || state.slideElapsedSec >= 1.15 || state.slideSpeed <= 3.1 || state.airborne) {
      state.isSliding = false;
      state.slideCooldownSec = 1.3;
      // 65ms coyote window when crouch was released cleanly while still moving fast
      if (!crouchHeld && !state.airborne && state.slideSpeed > 5.0) {
        state.slideGraceSec = 0.065;
      }
    }
  } else {
    let moveSpeed = 5.6;
    if (isHealing) {
      moveSpeed = 3.1;
    } else if (isAds) {
      moveSpeed = 4.15;
    } else if (crouchHeld) {
      moveSpeed = 3.25;
    } else if (canSprint) {
      moveSpeed = 6.9;
    }

    const desiredVx = (rightX * ix + fwdX * iz) * moveSpeed;
    const desiredVz = (rightZ * ix + fwdZ * iz) * moveSpeed;
    // Preserve horizontal momentum cleanly when airborne (slide-jump feel!)
    const accel = state.airborne ? 6.5 : 38.0;
    const kMove = 1 - Math.exp(-accel * dt);
    state.vx += (desiredVx - state.vx) * kMove;
    state.vz += (desiredVz - state.vz) * kMove;
  }

  if (state.airborne) {
    state.y += state.vy * dt;
    state.vy -= 16.5 * dt;
    if (state.y <= 0) {
      state.y = 0;
      state.vy = 0;
      state.airborne = false;
    }
  }

  // Integrate XZ and resolve tactical cover AABB collision (smooth wall-slide)
  const nextX = state.x + state.vx * dt;
  const nextZ = state.z + state.vz * dt;
  resolveCircleAabbCollision(
    nextX,
    nextZ,
    PLAYER_COLLISION_RADIUS,
    covers,
    _slideCollisionOut,
    bounds,
  );
  state.x = _slideCollisionOut.x;
  state.z = _slideCollisionOut.z;

  // Keep slight personal clearance from enemy bot cylinder so models don't overlap
  const dbx = state.x - opts.botX;
  const dbz = state.z - opts.botZ;
  const botDistSq = dbx * dbx + dbz * dbz;
  const minSep = PLAYER_COLLISION_RADIUS + BOT_COLLISION_RADIUS + 0.15;
  if (botDistSq < minSep * minSep && botDistSq > 1e-6) {
    const dist = Math.sqrt(botDistSq);
    const push = minSep - dist;
    state.x += (dbx / dist) * push;
    state.z += (dbz / dist) * push;
    resolveCircleAabbCollision(
      state.x,
      state.z,
      PLAYER_COLLISION_RADIUS,
      covers,
      _slideCollisionOut,
      bounds,
    );
    state.x = _slideCollisionOut.x;
    state.z = _slideCollisionOut.z;
  }

  // Smooth crouch / slide eye height & subtle Apex slide roll
  const targetEye = state.isSliding
    ? DUEL_SLIDE_EYE_Y
    : crouchHeld && !state.airborne
      ? DUEL_CROUCH_EYE_Y
      : DUEL_STANDING_EYE_Y;
  const kEye = 1 - Math.exp(-22 * dt);
  state.eyeY += (targetEye + state.y - state.eyeY) * kEye;

  const targetCrouch = crouchHeld && !state.airborne ? 1 : 0;
  state.crouchBlend += (targetCrouch - state.crouchBlend) * kEye;

  const targetRoll = state.isSliding ? (ix >= 0 ? -2.2 : 2.2) : 0;
  state.cameraRollDeg += (targetRoll - state.cameraRollDeg) * (1 - Math.exp(-14 * dt));

  state.wasCrouchHeld = crouchHeld;
  return { slideStarted, jumpedOutOfSlide };
}

// ---------------------------------------------------------------------------
// Difficulty Parameter Presets for Tactical Bot AI
// ---------------------------------------------------------------------------
export interface BotDifficultySpec {
  reactionSec: number;
  aimErrorDeg: number;
  headshotChance: number;
  burstMinSec: number;
  burstMaxSec: number;
  burstPauseSec: number;
  strafeSpeed: number;
  crouchSpamProb: number;
  peekExposureSec: number;
  peekHideSec: number;
  healThresholdShield: number;
  healCancelRushDist: number;
  pushOnPlayerCrackProb: number;
  weaponDamage: number;
  fireIntervalSec: number;
  magSize: number;
  reloadSec: number;
}

export const BOT_DIFFICULTY_SPECS: Record<DuelDifficulty, BotDifficultySpec> = {
  beginner: {
    reactionSec: 0.42,
    aimErrorDeg: 4.8,
    headshotChance: 0.08,
    burstMinSec: 0.45,
    burstMaxSec: 0.85,
    burstPauseSec: 0.52,
    strafeSpeed: 3.9,
    crouchSpamProb: 0.12,
    peekExposureSec: 1.15,
    peekHideSec: 0.75,
    healThresholdShield: 0,
    healCancelRushDist: 3.2,
    pushOnPlayerCrackProb: 0.18,
    weaponDamage: 12,
    fireIntervalSec: 0.105, // ~570 RPM effective
    magSize: 24,
    reloadSec: 2.4,
  },
  intermediate: {
    reactionSec: 0.25,
    aimErrorDeg: 2.6,
    headshotChance: 0.17,
    burstMinSec: 0.55,
    burstMaxSec: 1.05,
    burstPauseSec: 0.28,
    strafeSpeed: 5.0,
    crouchSpamProb: 0.34,
    peekExposureSec: 0.72,
    peekHideSec: 0.52,
    healThresholdShield: 0,
    healCancelRushDist: 6.2,
    pushOnPlayerCrackProb: 0.65,
    weaponDamage: 14,
    fireIntervalSec: 0.085, // ~705 RPM
    magSize: 28,
    reloadSec: 2.1,
  },
  master: {
    reactionSec: 0.14,
    aimErrorDeg: 1.45,
    headshotChance: 0.26,
    burstMinSec: 0.65,
    burstMaxSec: 1.25,
    burstPauseSec: 0.15,
    strafeSpeed: 5.8,
    crouchSpamProb: 0.52,
    peekExposureSec: 0.48,
    peekHideSec: 0.38,
    healThresholdShield: 0,
    healCancelRushDist: 7.8,
    pushOnPlayerCrackProb: 0.92,
    weaponDamage: 15,
    fireIntervalSec: 0.074, // ~810 RPM (R-301 full cadence)
    magSize: 28,
    reloadSec: 1.9,
  },
};

// ---------------------------------------------------------------------------
// Pooled Damage Number & Hit Direction Arc State (Zero-GC)
// ---------------------------------------------------------------------------
export const DAMAGE_NUMBER_POOL_SIZE = 12;

export interface PooledDamageNumber {
  active: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
  amount: number;
  color: string;
  isHeadshot: boolean;
  ageSec: number;
  maxAgeSec: number;
}

export interface BotShotVisualEvent {
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  hitPlayer: boolean;
  damageApplied: number;
  hitShield: boolean;
  playerCracked: boolean;
  playerKilled: boolean;
}

export interface DuelStepEvents {
  botFired: boolean;
  botShot: BotShotVisualEvent;
  botBatteryPulse: boolean;
  botHealCompleted: boolean;
  playerBatteryPulse: boolean;
  playerHealCompleted: boolean;
  playerReloadCompleted: boolean;
  roundEnded: DuelRoundOutcome | null;
  roundAutoStarted: boolean;
  matchEnded: boolean;
}

const _botColOut = { x: 0, z: 0 };

function createWeaponSlot(weaponId: DuelWeaponId): DuelWeaponSlotState {
  const meta = DUEL_WEAPONS[weaponId];
  return {
    weaponId,
    shortName: meta.shortName,
    name: meta.profile.name,
    ammoInMag: meta.profile.magSize,
    magSize: meta.profile.magSize,
    isReloading: false,
    reloadRemainingSec: 0,
    reloadDurationSec: meta.profile.reloadTimeSec,
  };
}

/**
 * Self-contained Apex 1v1 Tactical Bot Duel Director.
 * Zero per-frame heap allocations inside `step()`.
 */
export class DuelDirector {
  public config: DuelConfig;
  public activeMap: DuelMapDef;

  // Match & Round state
  public phase: 'active' | 'round_over' | 'match_over' = 'active';
  public roundNumber = 1;
  public playerRounds = 0;
  public botRounds = 0;
  public roundElapsedSec = 0;
  public intermissionRemainingSec = 0;
  public lastRoundOutcome: DuelRoundOutcome | null = null;
  public lastRoundReason = '';

  // Match cumulative statistics
  public totalDamageDealt = 0;
  public totalDamageTaken = 0;
  public shieldCracks = 0;
  public batteriesUsed = 0;
  public syringesUsed = 0;
  public matchShots = 0;
  public matchHits = 0;
  public matchHeadshots = 0;
  public completedRoundSecSum = 0;
  public completedRoundsCount = 0;

  // Combatant vitals
  public playerVitals: CombatantVitals;
  public botVitals: CombatantVitals;

  // Player Dual-Weapon loadout
  public slots: [DuelWeaponSlotState, DuelWeaponSlotState];
  public activeSlot: 0 | 1 = 0;
  public swapRemainingSec = 0;

  // Player movement state
  public playerMove: DuelPlayerMoveState;

  // Bot kinematic & Tactical AI FSM state
  public botX: number = DUEL_ARENA_BOUNDS.botSpawnX;
  public botY = 0;
  public botZ: number = DUEL_ARENA_BOUNDS.botSpawnZ;
  public botVx = 0;
  public botVz = 0;
  public botIsCrouching = false;
  public botAiState: BotAiState = 'engage_strafe';
  public botAmmo = 28;
  public botReloadTimerSec = 0;

  private botTargetX = 0;
  private botTargetZ = -14;
  private botStrafeDir = 1;
  private botStrafeTimer = 0.6;
  private botCrouchTimer = 0;
  private botPeekPhase: 'peek' | 'hide' = 'peek';
  private botPeekTimer = 0.7;
  private botPeekSide: -1 | 1 = 1;
  private botActiveCoverIdx = 3; // bot_pillar_left or right
  private botLosVisibleSec = 0;
  private botFireCooldownSec = 0;
  private botBurstRemainingSec = 0.6;
  private botBurstPauseSec = 0;
  private botBatteryAudioAccumSec = 0;
  private playerBatteryAudioAccumSec = 0;
  private botTimeSinceDamagedSec = 99;
  private botHealCooldownSec = 0;
  private botRetreatElapsedSec = 0;
  private botHealExposedSec = 0;

  // HUD micro-feedback timers
  public enemyCrackFlashSec = 0;
  public playerCrackFlashSec = 0;
  public hitDirectionRad = 0;
  public hitDirectionAlpha = 0;
  public readonly damagePool: PooledDamageNumber[] = [];

  // Reusable step output to avoid per-frame object allocation
  private readonly stepOut: DuelStepEvents = {
    botFired: false,
    botShot: {
      fromX: 0,
      fromY: 0,
      fromZ: 0,
      toX: 0,
      toY: 0,
      toZ: 0,
      hitPlayer: false,
      damageApplied: 0,
      hitShield: false,
      playerCracked: false,
      playerKilled: false,
    },
    botBatteryPulse: false,
    botHealCompleted: false,
    playerBatteryPulse: false,
    playerHealCompleted: false,
    playerReloadCompleted: false,
    roundEnded: null,
    roundAutoStarted: false,
    matchEnded: false,
  };

  constructor(config: DuelConfig) {
    this.config = { ...config };
    this.activeMap = getDuelMap(config.mapId);
    this.playerVitals = createCombatantVitals(config.armorTier);
    this.botVitals = createCombatantVitals(config.armorTier);
    this.slots = [
      createWeaponSlot(config.primaryWeaponId),
      createWeaponSlot(config.secondaryWeaponId),
    ];
    this.playerMove = createDuelPlayerMoveState();

    for (let i = 0; i < DAMAGE_NUMBER_POOL_SIZE; i++) {
      this.damagePool.push({
        active: false,
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        amount: 0,
        color: '#ffffff',
        isHeadshot: false,
        ageSec: 0,
        maxAgeSec: 0.72,
      });
    }
    this.resetRound(true);
  }

  public updateConfig(next: DuelConfig): void {
    this.config = { ...next };
    this.activeMap = getDuelMap(next.mapId);
  }

  public resetMatch(): void {
    this.roundNumber = 1;
    this.playerRounds = 0;
    this.botRounds = 0;
    this.totalDamageDealt = 0;
    this.totalDamageTaken = 0;
    this.shieldCracks = 0;
    this.batteriesUsed = 0;
    this.syringesUsed = 0;
    this.matchShots = 0;
    this.matchHits = 0;
    this.matchHeadshots = 0;
    this.completedRoundSecSum = 0;
    this.completedRoundsCount = 0;
    this.lastRoundOutcome = null;
    this.lastRoundReason = '';
    this.resetRound(true);
  }

  public resetRound(clearBanner = true): void {
    this.phase = 'active';
    this.roundElapsedSec = 0;
    this.intermissionRemainingSec = 0;
    if (clearBanner) {
      this.lastRoundOutcome = null;
      this.lastRoundReason = '';
    }

    this.playerVitals = createCombatantVitals(this.config.armorTier);
    this.botVitals = createCombatantVitals(this.config.armorTier);

    this.slots = [
      createWeaponSlot(this.config.primaryWeaponId),
      createWeaponSlot(this.config.secondaryWeaponId),
    ];
    this.activeSlot = 0;
    this.swapRemainingSec = 0;

    this.playerMove = createDuelPlayerMoveState();

    this.activeMap = getDuelMap(this.config.mapId);
    const covers = this.activeMap.covers;
    const bounds = this.activeMap.bounds;

    // Alternate left/right cover lane across rounds so both combatants start 100% hidden behind full-height pillars
    const side = this.roundNumber % 2 === 1 ? -1 : 1;
    const playerCoverIdx = side < 0 ? 1 : 2; // player_pillar_left or player_pillar_right
    const botCoverIdx = side < 0 ? 3 : 4; // bot_pillar_left or bot_pillar_right
    const playerCover = covers[playerCoverIdx] ?? covers[1];
    const botCover = covers[botCoverIdx] ?? covers[3];

    this.playerMove.x = playerCover.x;
    this.playerMove.z = playerCover.z + playerCover.depth * 0.5 + 1.25; // 1.25m behind pillar face: zero LOS, both peek lanes visible

    this.botX = botCover.botHideX ?? botCover.x;
    this.botY = 0;
    this.botZ = botCover.botHideZ ?? bounds.botSpawnZ;
    this.botVx = 0;
    this.botVz = 0;
    this.botIsCrouching = false;

    const spec = BOT_DIFFICULTY_SPECS[this.config.difficulty];
    this.botAmmo = spec.magSize;
    this.botReloadTimerSec = 0;
    this.botAiState = 'cover_peek';
    this.botActiveCoverIdx = botCoverIdx;
    this.botPeekPhase = 'hide';
    this.botPeekSide = side < 0 ? 1 : -1;
    this.botPeekTimer = Math.max(0.42, spec.peekHideSec * 0.85);
    this.botStrafeDir = side;
    this.botStrafeTimer = 0.55;
    this.botCrouchTimer = 0;
    this.botLosVisibleSec = 0;
    this.botFireCooldownSec = 0.35;
    this.botBurstRemainingSec = spec.burstMinSec;
    this.botBurstPauseSec = 0;
    this.botBatteryAudioAccumSec = 0;
    this.playerBatteryAudioAccumSec = 0;
    this.botTimeSinceDamagedSec = 99;
    this.botHealCooldownSec = 0;
    this.botRetreatElapsedSec = 0;
    this.botHealExposedSec = 0;

    this.enemyCrackFlashSec = 0;
    this.playerCrackFlashSec = 0;
    this.hitDirectionAlpha = 0;
    for (let i = 0; i < this.damagePool.length; i++) {
      this.damagePool[i].active = false;
    }
  }

  public getActiveSlot(): DuelWeaponSlotState {
    return this.slots[this.activeSlot];
  }

  public canPlayerFire(): boolean {
    if (this.phase !== 'active') return false;
    if (this.swapRemainingSec > 0) return false;
    const slot = this.slots[this.activeSlot];
    if (slot.isReloading) return false;
    return slot.ammoInMag > 0;
  }

  public switchWeaponSlot(targetSlot?: 0 | 1): boolean {
    if (this.phase !== 'active') return false;
    const next: 0 | 1 = targetSlot !== undefined ? targetSlot : this.activeSlot === 0 ? 1 : 0;
    if (next === this.activeSlot) return false;

    // Cancel reload on previous slot (Apex behavior: interrupted reload doesn't finish)
    const prev = this.slots[this.activeSlot];
    if (prev.isReloading) {
      prev.isReloading = false;
      prev.reloadRemainingSec = 0;
    }
    cancelHeal(this.playerVitals);

    this.activeSlot = next;
    this.swapRemainingSec = WEAPON_SWAP_DURATION_SEC;
    return true;
  }

  public triggerPlayerReload(): boolean {
    if (this.phase !== 'active') return false;
    if (this.swapRemainingSec > 0) return false;
    const slot = this.slots[this.activeSlot];
    if (slot.isReloading || slot.ammoInMag >= slot.magSize) return false;
    cancelHeal(this.playerVitals);
    slot.isReloading = true;
    slot.reloadRemainingSec = slot.reloadDurationSec;
    return true;
  }

  public triggerPlayerHeal(type: HealType): boolean {
    if (this.phase !== 'active') return false;
    const slot = this.slots[this.activeSlot];
    if (slot.isReloading) {
      slot.isReloading = false;
      slot.reloadRemainingSec = 0;
    }
    this.playerBatteryAudioAccumSec = 0;
    return startHeal(this.playerVitals, type);
  }

  public cancelPlayerHeal(): boolean {
    return cancelHeal(this.playerVitals);
  }

  public consumePlayerBullet(): { autoReloadStarted: boolean } {
    const slot = this.slots[this.activeSlot];
    this.matchShots += 1;
    if (slot.ammoInMag > 0) {
      slot.ammoInMag -= 1;
    }
    if (slot.ammoInMag <= 0 && !slot.isReloading) {
      slot.isReloading = true;
      slot.reloadRemainingSec = slot.reloadDurationSec;
      return { autoReloadStarted: true };
    }
    return { autoReloadStarted: false };
  }

  /**
   * Registers a player hit on the duel bot, updates Evo Shield/HP, spawns a pooled
   * floating damage number, and concludes the round if the bot is eliminated.
   */
  public registerPlayerHitOnBot(opts: {
    rawDamage: number;
    isHeadshot: boolean;
    hitWorldX: number;
    hitWorldY: number;
    hitWorldZ: number;
  }): DamageResult & { roundEnded: DuelRoundOutcome | null; matchEnded: boolean } {
    if (this.phase !== 'active') {
      return {
        shieldDamage: 0,
        fleshDamage: 0,
        totalApplied: 0,
        cracked: false,
        killed: false,
        hitArmor: false,
        roundEnded: null,
        matchEnded: false,
      };
    }

    const res = applyDamageToVitals(this.botVitals, opts.rawDamage);
    this.matchHits += 1;
    if (opts.isHeadshot) this.matchHeadshots += 1;
    this.totalDamageDealt += res.totalApplied;

    if (res.cracked) {
      this.shieldCracks += 1;
      this.enemyCrackFlashSec = 0.55;
    }

    this.botTimeSinceDamagedSec = 0;

    // If player flanks and damages the bot mid-battery, bot cancels heal immediately and fights back!
    if (!res.killed && this.botVitals.activeHeal) {
      cancelHeal(this.botVitals);
      this.botAiState = 'engage_strafe';
      this.botIsCrouching = false;
      this.botHealCooldownSec = 2.8;
      this.botHealExposedSec = 0;
    }

    const color = opts.isHeadshot
      ? '#ffd43b'
      : res.hitArmor
        ? this.botVitals.armorTier === 'blue'
          ? '#38bdf8'
          : this.botVitals.armorTier === 'purple'
            ? '#c084fc'
            : '#f87171'
        : '#f8fafc';

    this.spawnDamageNumber(
      opts.hitWorldX,
      opts.hitWorldY,
      opts.hitWorldZ,
      Math.round(res.totalApplied),
      color,
      opts.isHeadshot,
    );

    let roundEnded: DuelRoundOutcome | null = null;
    let matchEnded = false;

    if (res.killed) {
      const fin = this.concludeRound('player_win', 'BOT ELIMINATED');
      roundEnded = fin.outcome;
      matchEnded = fin.matchEnded;
    }

    return { ...res, roundEnded, matchEnded };
  }

  private spawnDamageNumber(
    worldX: number,
    worldY: number,
    worldZ: number,
    amount: number,
    color: string,
    isHeadshot: boolean,
  ): void {
    // Stack onto a very recent nearby non-headshot hit for clean Apex-style readability
    for (let i = 0; i < this.damagePool.length; i++) {
      const p = this.damagePool[i];
      if (p.active && p.ageSec < 0.14 && p.color === color && p.isHeadshot === isHeadshot) {
        p.amount += amount;
        p.worldX = worldX;
        p.worldY = worldY;
        p.worldZ = worldZ;
        p.ageSec = 0;
        return;
      }
    }

    let slot = this.damagePool[0];
    let oldest = -1;
    for (let i = 0; i < this.damagePool.length; i++) {
      const p = this.damagePool[i];
      if (!p.active) {
        slot = p;
        break;
      }
      if (p.ageSec > oldest) {
        oldest = p.ageSec;
        slot = p;
      }
    }
    slot.active = true;
    slot.worldX = worldX + (Math.random() - 0.5) * 0.14;
    slot.worldY = worldY + 0.08;
    slot.worldZ = worldZ;
    slot.amount = amount;
    slot.color = color;
    slot.isHeadshot = isHeadshot;
    slot.ageSec = 0;
    slot.maxAgeSec = 0.72;
  }

  private concludeRound(
    outcome: DuelRoundOutcome,
    reason: string,
  ): { outcome: DuelRoundOutcome; matchEnded: boolean } {
    this.lastRoundOutcome = outcome;
    this.lastRoundReason = reason;
    this.completedRoundSecSum += this.roundElapsedSec;
    this.completedRoundsCount += 1;

    if (outcome === 'player_win') {
      this.playerRounds += 1;
    } else {
      this.botRounds += 1;
    }

    const targetWins = DUEL_FORMAT_ROUNDS_TO_WIN[this.config.format];
    if (targetWins > 0 && (this.playerRounds >= targetWins || this.botRounds >= targetWins)) {
      this.phase = 'match_over';
      return { outcome, matchEnded: true };
    }

    this.phase = 'round_over';
    this.intermissionRemainingSec = ROUND_INTERMISSION_SEC;
    return { outcome, matchEnded: false };
  }

  /**
   * Advances Duel simulation by `dt` seconds: timers, reload, healing, damage pool, and Tactical Bot AI.
   */
  public step(dt: number, playerYawDeg: number): DuelStepEvents {
    const out = this.stepOut;
    out.botFired = false;
    out.botBatteryPulse = false;
    out.botHealCompleted = false;
    out.playerBatteryPulse = false;
    out.playerHealCompleted = false;
    out.playerReloadCompleted = false;
    out.roundEnded = null;
    out.roundAutoStarted = false;
    out.matchEnded = false;

    // Decay HUD feedback timers & floating damage numbers
    if (this.enemyCrackFlashSec > 0) this.enemyCrackFlashSec = Math.max(0, this.enemyCrackFlashSec - dt);
    if (this.playerCrackFlashSec > 0) this.playerCrackFlashSec = Math.max(0, this.playerCrackFlashSec - dt);
    if (this.hitDirectionAlpha > 0) this.hitDirectionAlpha = Math.max(0, this.hitDirectionAlpha - dt / 0.65);

    for (let i = 0; i < this.damagePool.length; i++) {
      const p = this.damagePool[i];
      if (!p.active) continue;
      p.ageSec += dt;
      p.worldY += 0.45 * dt;
      if (p.ageSec >= p.maxAgeSec) {
        p.active = false;
      }
    }

    if (this.phase === 'match_over') {
      return out;
    }

    if (this.phase === 'round_over') {
      this.intermissionRemainingSec -= dt;
      if (this.intermissionRemainingSec <= 0) {
        this.roundNumber += 1;
        this.resetRound(true);
        out.roundAutoStarted = true;
      }
      return out;
    }

    // Active round timers
    this.roundElapsedSec += dt;

    if (this.swapRemainingSec > 0) {
      this.swapRemainingSec = Math.max(0, this.swapRemainingSec - dt);
    }

    // Player active slot reload progress
    const slot = this.slots[this.activeSlot];
    if (slot.isReloading) {
      slot.reloadRemainingSec -= dt;
      if (slot.reloadRemainingSec <= 0) {
        slot.isReloading = false;
        slot.reloadRemainingSec = 0;
        slot.ammoInMag = slot.magSize;
        out.playerReloadCompleted = true;
      }
    }

    // Player active heal channel
    if (this.playerVitals.activeHeal) {
      this.playerBatteryAudioAccumSec += dt;
      if (this.playerBatteryAudioAccumSec >= 0.72) {
        this.playerBatteryAudioAccumSec = 0;
        out.playerBatteryPulse = true;
      }
      const done = stepHeal(this.playerVitals, dt);
      if (done) {
        if (done === 'battery') this.batteriesUsed += 1;
        else this.syringesUsed += 1;
        out.playerHealCompleted = true;
      }
    }

    // Tactical Bot AI update & firing
    this.stepBotAi(dt, playerYawDeg, out);

    return out;
  }

  private pickSafestCoverIndex(playerX: number, playerZ: number): number {
    const covers = this.activeMap.covers;
    let bestIdx = 3;
    let bestScore = -Infinity;

    for (let idx = 0; idx < covers.length; idx++) {
      const box = covers[idx];
      if (box.botHideZ === undefined || box.height < 1.4) continue;
      const hx = box.botHideX ?? box.x;
      const hz = box.botHideZ;

      const distToBot = Math.hypot(hx - this.botX, hz - this.botZ);
      const distToPlayer = Math.hypot(hx - playerX, hz - playerZ);
      const occludedFromPlayer = !hasLineOfSight(
        playerX,
        DUEL_STANDING_EYE_Y,
        playerZ,
        hx,
        1.1,
        hz,
        covers,
      );

      // Strongly prefer full cover pillars that break player LOS and are close to bot
      const score =
        (occludedFromPlayer ? 40 : 0) +
        (box.kind === 'full_pillar' ? 14 : 0) +
        Math.min(26, distToPlayer) -
        distToBot * 1.4;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
    return bestIdx;
  }

  private stepBotAi(dt: number, playerYawDeg: number, out: DuelStepEvents): void {
    const spec = BOT_DIFFICULTY_SPECS[this.config.difficulty];
    const map = this.activeMap;
    const covers = map.covers;
    const bounds = map.bounds;
    const px = this.playerMove.x;
    const py = this.playerMove.eyeY;
    const pz = this.playerMove.z;

    const botEyeY = this.botIsCrouching ? 1.15 : 1.56;
    const distToPlayer = Math.hypot(px - this.botX, pz - this.botZ);
    const hasLos = hasLineOfSight(
      this.botX,
      botEyeY,
      this.botZ,
      px,
      py,
      pz,
      covers,
    );

    if (hasLos) {
      this.botLosVisibleSec += dt;
    } else {
      this.botLosVisibleSec = Math.max(0, this.botLosVisibleSec - dt * 2.5);
    }

    this.botTimeSinceDamagedSec += dt;
    if (this.botHealCooldownSec > 0) {
      this.botHealCooldownSec = Math.max(0, this.botHealCooldownSec - dt);
    }

    // Bot reload handling
    if (this.botReloadTimerSec > 0) {
      this.botReloadTimerSec -= dt;
      if (this.botReloadTimerSec <= 0) {
        this.botReloadTimerSec = 0;
        this.botAmmo = spec.magSize;
      }
    }

    // --- Holistic Tactical Decision Layer (EHP, LOS, Distance, Cover Safety, Ammo, Threat) ---
    const botTotalEhp = this.botVitals.shield + this.botVitals.hp;
    const playerTotalEhp = this.playerVitals.shield + this.playerVitals.hp;
    const hpAdvantage = botTotalEhp - playerTotalEhp;
    const botShieldCracked = this.botVitals.shield <= spec.healThresholdShield;
    const botCanBattery = canStartHeal(this.botVitals, 'battery');
    const playerShieldCracked = this.playerVitals.shield <= 0;
    const playerIsOneShot = playerTotalEhp <= 48;
    const playerHealing = this.playerVitals.activeHeal !== null;
    const botHasCombatAmmo = this.botReloadTimerSec <= 0 && this.botAmmo >= 5;

    const safestCoverIdx = this.pickSafestCoverIndex(px, pz);
    const safestCover = covers[safestCoverIdx] ?? covers[3];
    const distToSafestCover = Math.hypot(
      (safestCover.botHideX ?? safestCover.x) - this.botX,
      (safestCover.botHideZ ?? safestCover.z - 1.8) - this.botZ,
    );

    // Holistic check: is retreating to heal actually smart right now?
    // Never turn your back to heal when enemy is close with LOS or 1-shot away from dying!
    const shouldSeekBatteryHeal =
      botShieldCracked &&
      botCanBattery &&
      this.botHealCooldownSec <= 0 &&
      hpAdvantage <= 20 &&
      !(playerIsOneShot && hasLos && botHasCombatAmmo && this.botVitals.hp >= 40) &&
      ((!hasLos && distToPlayer >= 6.5) ||
        (distToPlayer >= 9.0 && distToSafestCover <= 4.6));

    // Holistic check: should bot commit to finishing / pushing a weak or healing player?
    const shouldPushAdvantage =
      botHasCombatAmmo &&
      ((playerIsOneShot && botTotalEhp >= 45 && distToPlayer <= 16.0) ||
        (this.botVitals.shield >= 45 &&
          hpAdvantage >= 35 &&
          (playerShieldCracked || playerHealing)));

    if (this.botAiState === 'heal_battery') {
      // If player establishes LOS or rushes close while bot is healing, abort heal & fight back!
      if (hasLos) {
        this.botHealExposedSec += dt;
      } else {
        this.botHealExposedSec = 0;
      }

      const rushedClose = distToPlayer < spec.healCancelRushDist;
      const caughtInSight = hasLos && this.botHealExposedSec >= spec.reactionSec * 0.85;
      if ((rushedClose && (hasLos || distToPlayer < 4.5)) || caughtInSight) {
        cancelHeal(this.botVitals);
        this.botAiState = 'engage_strafe';
        this.botIsCrouching = false;
        this.botHealCooldownSec = 2.6;
        this.botHealExposedSec = 0;
      } else {
        this.botIsCrouching = true;
        this.botBatteryAudioAccumSec += dt;
        if (this.botBatteryAudioAccumSec >= 0.72) {
          this.botBatteryAudioAccumSec = 0;
          out.botBatteryPulse = true;
        }
        const done = stepHeal(this.botVitals, dt);
        if (done) {
          out.botHealCompleted = true;
          this.botIsCrouching = false;
          this.botHealExposedSec = 0;
          this.botAiState = distToPlayer < 8.0 ? 'engage_strafe' : 'cover_peek';
          this.botPeekPhase = 'peek';
          this.botPeekTimer = spec.peekExposureSec;
        } else if (!this.botVitals.activeHeal) {
          this.botIsCrouching = false;
          this.botHealExposedSec = 0;
          this.botAiState = 'cover_peek';
        }
      }
    } else {
      // Priority 1: Empty magazine -> reload behind cover (don't oscillate cover choice every frame)
      if (
        this.botReloadTimerSec > 0 &&
        this.botAiState !== 'retreat_cover' &&
        this.botAiState !== 'reload_cover'
      ) {
        this.botActiveCoverIdx = safestCoverIdx;
        this.botAiState = 'reload_cover';
      }
      // Priority 2: Commit to finish a 1-shot or heavily disadvantaged enemy instead of disengaging
      else if (
        shouldPushAdvantage &&
        this.botAiState !== 'aggressive_push' &&
        this.botAiState !== 'reload_cover' &&
        (playerIsOneShot || Math.random() < spec.pushOnPlayerCrackProb * dt * 2.8)
      ) {
        this.botAiState = 'aggressive_push';
      }
      // Priority 3: Holistic safe retreat to cover & battery heal when genuinely disadvantaged & safe cover is reachable
      else if (shouldSeekBatteryHeal && this.botAiState !== 'retreat_cover') {
        this.botActiveCoverIdx = safestCoverIdx;
        this.botAiState = 'retreat_cover';
        this.botRetreatElapsedSec = 0;
      }
      // Recover from reload_cover once reloaded
      else if (this.botAiState === 'reload_cover' && this.botReloadTimerSec <= 0) {
        this.botAiState =
          distToPlayer < 8.0 || this.config.difficulty === 'beginner'
            ? 'engage_strafe'
            : 'cover_peek';
      }
    }

    // --- State Execution & Movement ---
    let moveSpeed = spec.strafeSpeed;
    const activeCover = covers[this.botActiveCoverIdx] ?? covers[3];

    if (this.botAiState === 'retreat_cover' || this.botAiState === 'reload_cover') {
      const hx = activeCover.botHideX ?? activeCover.x;
      const hz = activeCover.botHideZ ?? activeCover.z - 1.8;
      this.botTargetX = hx;
      this.botTargetZ = hz;
      moveSpeed = spec.strafeSpeed * 1.18;
      this.botIsCrouching = false;

      if (this.botAiState === 'retreat_cover') {
        this.botRetreatElapsedSec += dt;
        const distToHide = Math.hypot(hx - this.botX, hz - this.botZ);

        // Abort retreat and fight back if enemy chases close with LOS or retreat fails to break LOS
        if (
          (hasLos && distToPlayer < 7.2) ||
          (playerIsOneShot && hasLos && botHasCombatAmmo && this.botVitals.hp >= 40) ||
          (this.botRetreatElapsedSec > 1.6 && hasLos)
        ) {
          this.botAiState = 'engage_strafe';
          this.botHealCooldownSec = 2.2;
        }
        // Strictly require broken LOS (!hasLos) and safe spacing before popping battery!
        else if (!hasLos && distToPlayer >= 6.5 && (distToHide < 0.85 || this.botTimeSinceDamagedSec >= 0.45)) {
          if (startHeal(this.botVitals, 'battery')) {
            this.botAiState = 'heal_battery';
            this.botBatteryAudioAccumSec = 0.72; // Immediate audible hum cue on start!
            this.botHealExposedSec = 0;
            this.botIsCrouching = true;
          } else {
            this.botAiState = 'cover_peek';
          }
        }
      }
    } else if (this.botAiState === 'heal_battery') {
      // Hold tucked behind cover
      this.botTargetX = activeCover.botHideX ?? this.botX;
      this.botTargetZ = activeCover.botHideZ ?? this.botZ;
      moveSpeed = 1.6;
    } else if (this.botAiState === 'cover_peek') {
      this.botPeekTimer -= dt;
      if (this.botPeekTimer <= 0) {
        if (this.botPeekPhase === 'peek') {
          this.botPeekPhase = 'hide';
          this.botPeekTimer = spec.peekHideSec * (0.8 + Math.random() * 0.4);
        } else {
          this.botPeekPhase = 'peek';
          this.botPeekSide = Math.random() < 0.5 ? -1 : 1;
          this.botPeekTimer = spec.peekExposureSec * (0.8 + Math.random() * 0.4);
          if (Math.random() < 0.25) {
            this.botActiveCoverIdx = safestCoverIdx;
          }
        }
      }
      const c = covers[this.botActiveCoverIdx] ?? covers[3];
      if (this.botPeekPhase === 'hide') {
        this.botTargetX = c.botHideX ?? c.x;
        this.botTargetZ = c.botHideZ ?? c.z - 1.8;
        this.botIsCrouching = c.kind === 'head_glitch';
      } else {
        this.botTargetX =
          this.botPeekSide < 0
            ? (c.botPeekLeftX ?? c.x - 1.8)
            : (c.botPeekRightX ?? c.x + 1.8);
        this.botTargetZ = (c.botHideZ ?? c.z - 1.6) + 0.65;
        this.botIsCrouching = false;
      }

      // If player closes distance sharply, switch to active strafe duel
      if (distToPlayer < map.closeDuelDist) {
        this.botAiState = 'engage_strafe';
      }
    } else if (this.botAiState === 'aggressive_push') {
      // Advance toward player's flank lane from any 360-degree angle to punish crack / heal / 1-shot
      const toBotX = this.botX - px;
      const toBotZ = this.botZ - pz;
      const toBotLen = Math.max(0.1, Math.hypot(toBotX, toBotZ));
      const dirX = toBotX / toBotLen;
      const dirZ = toBotZ / toBotLen;
      const flankSign = this.botX >= px ? 1 : -1;
      const goalX = px + dirX * 4.8 + -dirZ * flankSign * 2.2;
      const goalZ = pz + dirZ * 4.8 + dirX * flankSign * 2.2;
      this.botTargetX = clamp(goalX, bounds.minX + 1.5, bounds.maxX - 1.5);
      this.botTargetZ = clamp(goalZ, bounds.minZ + 1.5, bounds.maxZ - 2.0);
      moveSpeed = spec.strafeSpeed * 1.15;
      this.botIsCrouching = false;

      if (distToPlayer < 5.8 || (!playerIsOneShot && !playerShieldCracked && !playerHealing) || botTotalEhp < 45) {
        this.botAiState = 'engage_strafe';
      }
    } else {
      // ENGAGE_STRAFE: lively Apex AD strafing + crouch spam perpendicular to player
      this.botStrafeTimer -= dt;
      if (this.botStrafeTimer <= 0) {
        this.botStrafeDir = Math.random() < 0.78 ? -this.botStrafeDir : this.botStrafeDir;
        this.botStrafeTimer = 0.28 + Math.random() * 0.55;
        if (Math.random() < spec.crouchSpamProb) {
          this.botIsCrouching = true;
          this.botCrouchTimer = 0.22 + Math.random() * 0.28;
        }
      }
      if (this.botIsCrouching) {
        this.botCrouchTimer -= dt;
        if (this.botCrouchTimer <= 0) this.botIsCrouching = false;
      }

      const toPx = px - this.botX;
      const toPz = pz - this.botZ;
      const len = Math.max(0.1, Math.hypot(toPx, toPz));
      const perpX = -toPz / len;
      const perpZ = toPx / len;
      const desiredRange =
        distToPlayer > map.preferredRangeMax ? 1 : distToPlayer < map.preferredRangeMin ? -1 : 0;

      this.botTargetX = this.botX + perpX * this.botStrafeDir * 2.2 + (toPx / len) * desiredRange * 1.4;
      this.botTargetZ = this.botZ + perpZ * this.botStrafeDir * 2.2 + (toPz / len) * desiredRange * 1.4;
      if (this.botIsCrouching) moveSpeed *= 0.68;
    }

    // Smooth kinematic acceleration toward botTarget + AABB wall sliding
    const dx = this.botTargetX - this.botX;
    const dz = this.botTargetZ - this.botZ;
    const distToGoal = Math.hypot(dx, dz);
    let desiredVx = 0;
    let desiredVz = 0;
    if (distToGoal > 0.12) {
      const spd = Math.min(moveSpeed, distToGoal * 6.5);
      desiredVx = (dx / distToGoal) * spd;
      desiredVz = (dz / distToGoal) * spd;
    }
    const kBot = 1 - Math.exp(-20 * dt);
    this.botVx += (desiredVx - this.botVx) * kBot;
    this.botVz += (desiredVz - this.botVz) * kBot;

    resolveCircleAabbCollision(
      this.botX + this.botVx * dt,
      this.botZ + this.botVz * dt,
      BOT_COLLISION_RADIUS,
      covers,
      _botColOut,
      bounds,
    );
    this.botX = _botColOut.x;
    this.botZ = _botColOut.z;

    // --- Bot Combat Firing ---
    if (this.botFireCooldownSec > 0) {
      this.botFireCooldownSec -= dt;
    }
    if (this.botBurstPauseSec > 0) {
      this.botBurstPauseSec -= dt;
    }

    const canBotShoot =
      this.botAiState !== 'heal_battery' &&
      this.botAiState !== 'reload_cover' &&
      this.botReloadTimerSec <= 0 &&
      hasLos &&
      this.botLosVisibleSec >= spec.reactionSec;

    if (canBotShoot && this.botBurstPauseSec <= 0 && this.botFireCooldownSec <= 0) {
      if (this.botAmmo <= 0) {
        this.botReloadTimerSec = spec.reloadSec;
        return;
      }

      this.botAmmo -= 1;
      this.botFireCooldownSec = spec.fireIntervalSec;
      this.botBurstRemainingSec -= spec.fireIntervalSec;
      if (this.botBurstRemainingSec <= 0) {
        this.botBurstPauseSec = spec.burstPauseSec * (0.75 + Math.random() * 0.5);
        this.botBurstRemainingSec =
          spec.burstMinSec + Math.random() * (spec.burstMaxSec - spec.burstMinSec);
      }
      if (this.botAmmo <= 0) {
        this.botReloadTimerSec = spec.reloadSec;
      }

      // Compute realistic angular hit check scaled by distance, player movement speed, slide/crouch, and difficulty
      const playerSpeed = Math.hypot(this.playerMove.vx, this.playerMove.vz);
      const slideEvasionBonus = this.playerMove.isSliding ? 1.55 : this.playerMove.airborne ? 1.25 : 1.0;
      const strafeErrorDeg = (playerSpeed / 6.0) * 1.15 * slideEvasionBonus;
      const totalSpreadDeg = spec.aimErrorDeg + strafeErrorDeg;

      // Angular radius of player's torso at current distance
      const targetHalfAngleDeg = Math.min(14, (0.32 / Math.max(1.5, distToPlayer)) * (180 / Math.PI));
      const shotOffsetDeg = Math.abs((Math.random() + Math.random() - 1) * totalSpreadDeg);
      const hitPlayer = shotOffsetDeg <= targetHalfAngleDeg + (this.config.difficulty === 'master' ? 0.55 : 0.25);

      const muzzleY = this.botIsCrouching ? 1.05 : 1.42;
      const spreadMeters = Math.tan(degToRad(shotOffsetDeg)) * distToPlayer;
      const missAngle = Math.random() * Math.PI * 2;
      const impactX = hitPlayer ? px : px + Math.cos(missAngle) * Math.max(0.45, spreadMeters);
      const impactY = hitPlayer ? py - 0.18 : py - 0.1 + Math.sin(missAngle) * Math.max(0.3, spreadMeters * 0.6);
      const impactZ = hitPlayer ? pz : pz + (Math.random() - 0.5) * 0.4;

      out.botFired = true;
      out.botShot.fromX = this.botX;
      out.botShot.fromY = muzzleY;
      out.botShot.fromZ = this.botZ;
      out.botShot.toX = impactX;
      out.botShot.toY = impactY;
      out.botShot.toZ = impactZ;
      out.botShot.hitPlayer = hitPlayer;
      out.botShot.damageApplied = 0;
      out.botShot.hitShield = false;
      out.botShot.playerCracked = false;
      out.botShot.playerKilled = false;

      if (hitPlayer) {
        const isHs = Math.random() < spec.headshotChance;
        const rawDmg = spec.weaponDamage * (isHs ? 1.5 : 1.0);
        const dmgRes = applyDamageToVitals(this.playerVitals, rawDmg);
        this.totalDamageTaken += dmgRes.totalApplied;

        out.botShot.damageApplied = dmgRes.totalApplied;
        out.botShot.hitShield = dmgRes.hitArmor;
        out.botShot.playerCracked = dmgRes.cracked;
        out.botShot.playerKilled = dmgRes.killed;

        if (dmgRes.cracked) {
          this.playerCrackFlashSec = 0.65;
        }

        // Compute relative horizontal hit direction angle (0 = straight ahead, +PI/2 = right, PI = behind)
        const yawRad = degToRad(playerYawDeg);
        const fwdX = -Math.sin(yawRad);
        const fwdZ = -Math.cos(yawRad);
        const rightX = Math.cos(yawRad);
        const rightZ = -Math.sin(yawRad);
        const toBotX = this.botX - px;
        const toBotZ = this.botZ - pz;
        const forwardDot = toBotX * fwdX + toBotZ * fwdZ;
        const rightDot = toBotX * rightX + toBotZ * rightZ;
        this.hitDirectionRad = Math.atan2(rightDot, forwardDot);
        this.hitDirectionAlpha = 1.0;

        if (dmgRes.killed) {
          const fin = this.concludeRound('bot_win', 'ELIMINATED BY BOT');
          out.roundEnded = fin.outcome;
          out.matchEnded = fin.matchEnded;
        }
      }
    }
  }
}
