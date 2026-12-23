import { clamp, degToRad } from '../math/apexFov';
import {
  DUEL_FORMAT_ROUNDS_TO_WIN,
  type DuelDifficulty,
  type DuelRoundOutcome,
} from '../types/duel';
import {
  BUILD_WEAPONS,
  BUILD_WEAPON_ORDER,
  DEFAULT_BUILD_CONFIG,
  type BuildCameraView,
  type BuildConfig,
  type BuildPieceType,
  type BuildWeaponId,
  type CardinalDir,
} from '../types/build';
import {
  BUILD_CELL_SIZE,
  BUILD_FLOOR_HEIGHT,
  BuildGridSystem,
  WALL_EDIT_MASKS,
  isEditMaskValid,
  makeCellKey,
  makeWallKey,
  worldToGridX,
  worldToGridY,
  worldToGridZ,
  yawDegToCardinal,
  type BuildPiece,
  type BuildPlacementTarget,
  type BuildPlayerKinematics,
  type BuildRayHit,
} from './BuildGridSystem';
import { DAMAGE_NUMBER_POOL_SIZE, type PooledDamageNumber } from './DuelDirector';

export type BuildToolMode = 'weapon' | 'build' | 'edit';

export type BuildBotAiState =
  | 'engage'
  | 'defend_wall'
  | 'pressure_wall'
  | 'edit_peek'
  | 'ramp_push';

export interface BuildWeaponSlotState {
  weaponId: BuildWeaponId;
  shortName: string;
  name: string;
  ammoInMag: number;
  magSize: number;
  isReloading: boolean;
  reloadRemainingSec: number;
  reloadDurationSec: number;
}

export interface ActiveEditSession {
  pieceKey: string;
  pieceType: BuildPieceType;
  originalMask: number;
  originalDir: CardinalDir;
  draftMask: number;
  draftDir: CardinalDir;
  hoveredTile: number; // -1 if none
  startedAtSec: number;
  paintingValue: boolean | null; // true = setting bit (open/raise), false = clearing
  hasInteracted: boolean;
}

export interface BuildCameraPose {
  camX: number;
  camY: number;
  camZ: number;
  aimDirX: number;
  aimDirY: number;
  aimDirZ: number;
  muzzleX: number;
  muzzleY: number;
  muzzleZ: number;
  actualBackDist: number;
}

export interface BuildBotShotEvent {
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  weaponId: BuildWeaponId;
  hitPlayer: boolean;
  hitShield: boolean;
  playerCracked: boolean;
  damage: number;
  hitPieceDestroyed: boolean;
}

export interface BuildStepEvents {
  playerReloadCompleted: boolean;
  botBuiltPiece: BuildPieceType | null;
  botEditedPiece: boolean;
  botFired: boolean;
  botShot: BuildBotShotEvent;
  roundEnded: DuelRoundOutcome | null;
  matchEnded: boolean;
  roundAutoStarted: boolean;
}

interface BuildBotDifficultySpec {
  reactSec: number;
  buildCooldownSec: number;
  editChance: number;
  shotgunAcc: number;
  arAcc: number;
  moveSpeed: number;
  wallBreakAggro: number;
  peekHoldSec: number;
}

const BUILD_BOT_SPECS: Record<DuelDifficulty, BuildBotDifficultySpec> = {
  beginner: {
    reactSec: 0.42,
    buildCooldownSec: 1.45,
    editChance: 0.25,
    shotgunAcc: 0.42,
    arAcc: 0.34,
    moveSpeed: 4.5,
    wallBreakAggro: 0.45,
    peekHoldSec: 1.05,
  },
  intermediate: {
    reactSec: 0.24,
    buildCooldownSec: 0.78,
    editChance: 0.62,
    shotgunAcc: 0.64,
    arAcc: 0.54,
    moveSpeed: 5.3,
    wallBreakAggro: 0.72,
    peekHoldSec: 0.78,
  },
  master: {
    reactSec: 0.13,
    buildCooldownSec: 0.42,
    editChance: 0.88,
    shotgunAcc: 0.82,
    arAcc: 0.72,
    moveSpeed: 5.9,
    wallBreakAggro: 0.92,
    peekHoldSec: 0.56,
  },
};

const TURBO_BUILD_INTERVAL_SEC = 0.062;
const EDIT_INTERACT_RANGE = 6.2;

/**
 * Computes TPS over-the-shoulder (with spring-arm wall collision pull-in) or FPS camera pose.
 */
export function computeBuildCameraPose(opts: {
  playerX: number;
  playerY: number;
  playerZ: number;
  eyeY: number;
  yawDeg: number;
  pitchDeg: number;
  cameraView: BuildCameraView;
  adsBlend: number;
  prevBackDist: number;
  dt: number;
  grid: BuildGridSystem;
}): BuildCameraPose {
  const {
    playerX,
    playerZ,
    eyeY,
    yawDeg,
    pitchDeg,
    cameraView,
    adsBlend,
    prevBackDist,
    dt,
    grid,
  } = opts;

  const yawRad = degToRad(yawDeg);
  const pitchRad = degToRad(pitchDeg);
  const cosP = Math.cos(pitchRad);
  const aimDirX = -Math.sin(yawRad) * cosP;
  const aimDirY = Math.sin(pitchRad);
  const aimDirZ = -Math.cos(yawRad) * cosP;

  const rightX = Math.cos(yawRad);
  const rightZ = -Math.sin(yawRad);

  if (cameraView === 'fps') {
    return {
      camX: playerX,
      camY: eyeY,
      camZ: playerZ,
      aimDirX,
      aimDirY,
      aimDirZ,
      muzzleX: playerX,
      muzzleY: eyeY - 0.06,
      muzzleZ: playerZ,
      actualBackDist: 0,
    };
  }

  // Right-shoulder pivot (allows authentic Fortnite right-hand peeks around peanut-butter edits)
  const pivotX = playerX;
  const pivotY = eyeY + 0.16;
  const pivotZ = playerZ;

  const rightOffset = 0.62 - 0.06 * adsBlend;
  const upOffset = 0.14 - 0.04 * adsBlend;
  const desiredBack = 2.75 - 0.95 * adsBlend;

  // First check lateral shoulder clearance from center head pivot so shoulder doesn't poke into a wall
  const shoulderRay = grid.raycast(
    pivotX,
    pivotY,
    pivotZ,
    rightX,
    0,
    rightZ,
    rightOffset + 0.24,
  );
  const safeRight = shoulderRay ? Math.max(0.08, shoulderRay.distance - 0.22) : rightOffset;

  const shoulderX = pivotX + rightX * safeRight;
  const shoulderY = pivotY + upOffset;
  const shoulderZ = pivotZ + rightZ * safeRight;

  // Backward spring-arm vector opposite aim direction (clamped slightly when looking steep up)
  const backDirX = -aimDirX;
  const backDirY = clamp(-aimDirY, -0.78, 0.82);
  const backDirZ = -aimDirZ;
  const bLen = Math.hypot(backDirX, backDirY, backDirZ) || 1;
  const bnx = backDirX / bLen;
  const bny = backDirY / bLen;
  const bnz = backDirZ / bLen;

  const armHit = grid.raycast(
    shoulderX,
    shoulderY,
    shoulderZ,
    bnx,
    bny,
    bnz,
    desiredBack + 0.26,
  );
  let targetBack = armHit ? Math.max(0.18, armHit.distance - 0.26) : desiredBack;

  // Also prevent camera from dipping below arena floor (y >= 0.25)
  if (bny < -0.01) {
    const floorMaxDist = (shoulderY - 0.25) / -bny;
    if (floorMaxDist < targetBack) {
      targetBack = Math.max(0.18, floorMaxDist);
    }
  }

  // Instant pull-in on obstruction, smooth ease-out when space opens up
  const actualBackDist =
    targetBack < prevBackDist
      ? targetBack
      : prevBackDist + (targetBack - prevBackDist) * (1 - Math.exp(-14 * dt));

  const camX = shoulderX + bnx * actualBackDist;
  const camY = Math.max(0.24, shoulderY + bny * actualBackDist);
  const camZ = shoulderZ + bnz * actualBackDist;

  // Right-shoulder muzzle origin for convergence shots
  const muzzleX = playerX + rightX * Math.min(0.28, safeRight) + aimDirX * 0.25;
  const muzzleY = eyeY - 0.14;
  const muzzleZ = playerZ + rightZ * Math.min(0.28, safeRight) + aimDirZ * 0.25;

  return {
    camX,
    camY,
    camZ,
    aimDirX,
    aimDirY,
    aimDirZ,
    muzzleX,
    muzzleY,
    muzzleZ,
    actualBackDist,
  };
}

export class BuildDirector {
  public config: BuildConfig;
  public readonly grid = new BuildGridSystem();

  public phase: 'active' | 'round_over' | 'match_over' = 'active';
  public roundNumber = 1;
  public playerRounds = 0;
  public botRounds = 0;
  public roundElapsedSec = 0;
  public intermissionRemainingSec = 0;
  public lastRoundOutcome: DuelRoundOutcome | null = null;
  public completedRoundsCount = 0;

  // Player kinematics & vitals (Fortnite 100 HP + 100 Shield)
  public readonly playerMove: BuildPlayerKinematics = {
    x: 1.8,
    y: 0,
    z: -5.4,
    vx: 0,
    vy: 0,
    vz: 0,
    grounded: true,
    crouchBlend: 0,
    eyeY: 1.62,
    moveSpeedNorm: 0,
  };
  public playerHp = 100;
  public playerShield = 100;
  public playerCrackFlashSec = 0;
  public hitDirectionRad = 0;
  public hitDirectionAlpha = 0;
  public currentCameraBackDist = 2.75;

  // Bot vitals & AI state
  public botHp = 100;
  public botShield = 100;
  public botX = -1.8;
  public botY = 0;
  public botZ = -16.2;
  public botVx = 0;
  public botVz = 0;
  public botIsCrouching = false;
  public botAiState: BuildBotAiState = 'engage';
  public botWeaponId: BuildWeaponId = 'pump_shotgun';
  public enemyCrackFlashSec = 0;

  private botStrafeDir = 1;
  private botStrafeTimer = 0.6;
  private botBuildCooldown = 0.4;
  private botFireCooldown = 0.5;
  private botEditTimer = 0;
  private botEditedWallKey: string | null = null;
  private botRecentDamageTimer = 0;

  // Tool, Build & Edit state
  public toolMode: BuildToolMode = 'weapon';
  public selectedPiece: BuildPieceType = 'wall';
  public activeWeaponSlot: 0 | 1 | 2 = 0;
  public pulloutRemainingSec = 0;
  public weaponFireCooldownSec = 0;
  public turboBuildCooldownSec = 0;
  public activeEdit: ActiveEditSession | null = null;
  public currentPreview: BuildPlacementTarget | null = null;
  public lookedAtPiece: BuildPiece | null = null;
  public canEditLookedPiece = false;

  public slots: [BuildWeaponSlotState, BuildWeaponSlotState, BuildWeaponSlotState];

  // Stats & telemetry
  public totalDamageDealt = 0;
  public totalDamageTaken = 0;
  public piecesPlaced = 0;
  public editsCompleted = 0;
  public totalEditMs = 0;
  public wallsBroken = 0;
  public matchShots = 0;
  public matchHits = 0;
  public matchHeadshots = 0;

  // Floating damage number pool
  public readonly damagePool: PooledDamageNumber[];
  private damagePoolCursor = 0;

  private readonly reusableStepEvents: BuildStepEvents = {
    playerReloadCompleted: false,
    botBuiltPiece: null,
    botEditedPiece: false,
    botFired: false,
    botShot: {
      fromX: 0,
      fromY: 0,
      fromZ: 0,
      toX: 0,
      toY: 0,
      toZ: 0,
      weaponId: 'pump_shotgun',
      hitPlayer: false,
      hitShield: false,
      playerCracked: false,
      damage: 0,
      hitPieceDestroyed: false,
    },
    roundEnded: null,
    matchEnded: false,
    roundAutoStarted: false,
  };

  constructor(initialConfig: BuildConfig = DEFAULT_BUILD_CONFIG) {
    this.config = {
      ...initialConfig,
      keybinds: { ...initialConfig.keybinds },
    };
    this.slots = this.createFreshSlots();
    this.damagePool = Array.from({ length: DAMAGE_NUMBER_POOL_SIZE }, () => ({
      active: false,
      worldX: 0,
      worldY: 0,
      worldZ: 0,
      amount: 0,
      color: '#ffffff',
      isHeadshot: false,
      ageSec: 0,
      maxAgeSec: 0.72,
    }));
    this.resetMatch();
  }

  private createFreshSlots(): [BuildWeaponSlotState, BuildWeaponSlotState, BuildWeaponSlotState] {
    return BUILD_WEAPON_ORDER.map((id) => {
      const w = BUILD_WEAPONS[id];
      return {
        weaponId: id,
        shortName: w.shortName,
        name: w.name,
        ammoInMag: w.magSize,
        magSize: w.magSize,
        isReloading: false,
        reloadRemainingSec: 0,
        reloadDurationSec: w.reloadSec,
      };
    }) as [BuildWeaponSlotState, BuildWeaponSlotState, BuildWeaponSlotState];
  }

  public updateConfig(next: BuildConfig): void {
    this.config = {
      ...next,
      keybinds: { ...next.keybinds },
    };
  }

  public getActiveWeaponDef() {
    return BUILD_WEAPONS[this.slots[this.activeWeaponSlot].weaponId];
  }

  public getActiveSlot(): BuildWeaponSlotState {
    return this.slots[this.activeWeaponSlot];
  }

  public getAvgEditMs(): number {
    return this.editsCompleted > 0 ? this.totalEditMs / this.editsCompleted : 0;
  }

  public resetMatch(): void {
    this.roundNumber = 1;
    this.playerRounds = 0;
    this.botRounds = 0;
    this.completedRoundsCount = 0;
    this.totalDamageDealt = 0;
    this.totalDamageTaken = 0;
    this.piecesPlaced = 0;
    this.editsCompleted = 0;
    this.totalEditMs = 0;
    this.wallsBroken = 0;
    this.matchShots = 0;
    this.matchHits = 0;
    this.matchHeadshots = 0;
    this.resetRound();
  }

  public resetRound(): void {
    this.phase = 'active';
    this.roundElapsedSec = 0;
    this.intermissionRemainingSec = 0;
    this.lastRoundOutcome = null;
    this.activeEdit = null;
    this.toolMode = 'weapon';
    this.activeWeaponSlot = 0;
    this.pulloutRemainingSec = 0;
    this.weaponFireCooldownSec = 0;
    this.turboBuildCooldownSec = 0;
    this.slots = this.createFreshSlots();
    this.playerHp = 100;
    this.playerShield = 100;
    this.playerCrackFlashSec = 0;
    this.hitDirectionAlpha = 0;
    this.enemyCrackFlashSec = 0;
    this.currentCameraBackDist = this.config.cameraView === 'tps' ? 2.75 : 0;

    for (let i = 0; i < this.damagePool.length; i++) {
      this.damagePool[i].active = false;
    }

    if (this.config.subMode === 'boxfight') {
      this.grid.seedBoxFightArena();
      // Player spawns behind their own starter wall in cell (0, 0, -2)
      this.playerMove.x = 1.8;
      this.playerMove.y = 0;
      this.playerMove.z = -5.4;
      // Bot spawns behind its own starter wall in cell (-1, 0, -5)
      this.botX = -1.8;
      this.botY = 0;
      this.botZ = -16.2;
    } else {
      this.grid.seedFreebuildArena();
      this.playerMove.x = 1.8;
      this.playerMove.y = 0;
      this.playerMove.z = -1.8;
      this.botX = 1.8;
      this.botY = 0;
      this.botZ = -12.6;
    }

    this.playerMove.vx = 0;
    this.playerMove.vy = 0;
    this.playerMove.vz = 0;
    this.playerMove.grounded = true;
    this.playerMove.crouchBlend = 0;
    this.playerMove.eyeY = 1.62;
    this.playerMove.moveSpeedNorm = 0;

    this.botHp = 100;
    this.botShield = 100;
    this.botVx = 0;
    this.botVz = 0;
    this.botIsCrouching = false;
    this.botAiState = 'engage';
    this.botWeaponId = 'fn_ar';
    this.botStrafeDir = Math.random() < 0.5 ? -1 : 1;
    this.botStrafeTimer = 0.5;
    this.botBuildCooldown = 0.35;
    this.botFireCooldown = 0.55;
    this.botEditTimer = 0;
    this.botEditedWallKey = null;
    this.botRecentDamageTimer = 0;
  }

  public clearFreebuildArena(): void {
    if (this.config.subMode !== 'freebuild') return;
    this.activeEdit = null;
    this.grid.clearAll();
    this.playerMove.x = 1.8;
    this.playerMove.y = 0;
    this.playerMove.z = -1.8;
    this.playerMove.vx = 0;
    this.playerMove.vy = 0;
    this.playerMove.vz = 0;
    this.playerMove.grounded = true;
  }

  public selectBuildPiece(piece: BuildPieceType): void {
    if (this.activeEdit) {
      this.cancelEdit();
    }
    this.toolMode = 'build';
    this.selectedPiece = piece;
    this.turboBuildCooldownSec = 0;
  }

  public selectWeaponSlot(slotIndex: 0 | 1 | 2): boolean {
    if (this.activeEdit) {
      this.cancelEdit();
    }
    const wasBuild = this.toolMode !== 'weapon';
    const slotChanged = this.activeWeaponSlot !== slotIndex;
    this.toolMode = 'weapon';
    if (slotChanged) {
      const prev = this.slots[this.activeWeaponSlot];
      prev.isReloading = false;
      prev.reloadRemainingSec = 0;
      this.activeWeaponSlot = slotIndex;
    }
    if (wasBuild || slotChanged) {
      this.pulloutRemainingSec = BUILD_WEAPONS[this.slots[slotIndex].weaponId].pulloutSec;
      return true;
    }
    return false;
  }

  public startPlayerReload(): boolean {
    if (this.toolMode !== 'weapon' || this.phase !== 'active') return false;
    const slot = this.getActiveSlot();
    if (slot.isReloading || slot.ammoInMag >= slot.magSize) return false;
    slot.isReloading = true;
    slot.reloadRemainingSec = slot.reloadDurationSec;
    return true;
  }

  public canPlayerFireWeapon(): boolean {
    if (this.phase !== 'active' || this.toolMode !== 'weapon') return false;
    if (this.pulloutRemainingSec > 0 || this.weaponFireCooldownSec > 0) return false;
    const slot = this.getActiveSlot();
    if (slot.isReloading || slot.ammoInMag <= 0) return false;
    return true;
  }

  public consumePlayerWeaponShot(): { fired: boolean; autoReloadStarted: boolean; weaponId: BuildWeaponId } {
    const slot = this.getActiveSlot();
    if (!this.canPlayerFireWeapon()) {
      return { fired: false, autoReloadStarted: false, weaponId: slot.weaponId };
    }
    const def = BUILD_WEAPONS[slot.weaponId];
    slot.ammoInMag = Math.max(0, slot.ammoInMag - 1);
    this.weaponFireCooldownSec = def.fireIntervalSec;
    this.matchShots += 1;
    let autoReloadStarted = false;
    if (slot.ammoInMag === 0) {
      slot.isReloading = true;
      slot.reloadRemainingSec = slot.reloadDurationSec;
      autoReloadStarted = true;
    }
    return { fired: true, autoReloadStarted, weaponId: slot.weaponId };
  }

  public updateAimAndPreview(pose: BuildCameraPose, yawDeg: number, pitchDeg: number): void {
    // Update looked-at piece (for HP readout & [F] edit prompt)
    const lookHit = this.grid.raycast(
      pose.camX,
      pose.camY,
      pose.camZ,
      pose.aimDirX,
      pose.aimDirY,
      pose.aimDirZ,
      EDIT_INTERACT_RANGE + pose.actualBackDist,
      { ignoreEdits: false },
    );
    const editHit = this.grid.raycast(
      pose.camX,
      pose.camY,
      pose.camZ,
      pose.aimDirX,
      pose.aimDirY,
      pose.aimDirZ,
      EDIT_INTERACT_RANGE + pose.actualBackDist,
      { ignoreEdits: true, ownerFilter: 'player' },
    );
    this.lookedAtPiece = lookHit?.piece ?? editHit?.piece ?? null;
    this.canEditLookedPiece = editHit !== null && editHit.piece.owner === 'player';

    if (this.toolMode === 'build') {
      this.currentPreview = this.grid.computeBuildPreview({
        type: this.selectedPiece,
        playerX: this.playerMove.x,
        playerY: this.playerMove.y,
        playerZ: this.playerMove.z,
        yawDeg,
        pitchDeg,
      });
    } else {
      this.currentPreview = null;
    }
  }

  public tryPlaceCurrentPreview(): BuildPiece | null {
    if (this.phase !== 'active' || this.toolMode !== 'build') return null;
    if (this.turboBuildCooldownSec > 0) return null;
    const prev = this.currentPreview;
    if (!prev || !prev.canPlace) return null;

    const placed = this.grid.placePiece({
      type: prev.type,
      gx: prev.gx,
      gy: prev.gy,
      gz: prev.gz,
      axis: prev.axis,
      dir: prev.dir,
      owner: 'player',
    });
    if (placed) {
      this.piecesPlaced += 1;
      this.turboBuildCooldownSec = TURBO_BUILD_INTERVAL_SEC;
      prev.canPlace = false;
      prev.reason = 'occupied';
    }
    return placed;
  }

  /**
   * Toggle Edit Mode ([F]):
   * - If not editing: locks onto player-owned piece under crosshair (ignoring existing holes so you can re-edit/reset open walls!).
   * - If already editing: confirms edit!
   */
  public toggleEditMode(
    pose: BuildCameraPose,
  ): { action: 'entered' | 'confirmed' | 'cancelled' | 'none'; isReset?: boolean } {
    if (this.phase !== 'active') return { action: 'none' };

    if (this.activeEdit) {
      const res = this.confirmEdit();
      return { action: res.confirmed ? 'confirmed' : 'cancelled', isReset: res.isReset };
    }

    const hit = this.grid.raycast(
      pose.camX,
      pose.camY,
      pose.camZ,
      pose.aimDirX,
      pose.aimDirY,
      pose.aimDirZ,
      EDIT_INTERACT_RANGE + pose.actualBackDist,
      { ignoreEdits: true, ownerFilter: 'player' },
    );
    if (!hit) return { action: 'none' };

    this.toolMode = 'edit';
    this.activeEdit = {
      pieceKey: hit.piece.key,
      pieceType: hit.piece.type,
      originalMask: hit.piece.editMask,
      originalDir: hit.piece.dir,
      draftMask: hit.piece.editMask,
      draftDir: hit.piece.dir,
      hoveredTile: hit.tileIndex,
      startedAtSec: this.roundElapsedSec,
      paintingValue: null,
      hasInteracted: false,
    };
    return { action: 'entered' };
  }

  public cancelEdit(): void {
    if (!this.activeEdit) return;
    this.activeEdit = null;
    this.toolMode = 'weapon';
  }

  /**
   * Updates hovered tile & applies drag-painting while Left Mouse is held during Edit Mode.
   */
  public updateEditHoverAndPaint(
    pose: BuildCameraPose,
    leftHeld: boolean,
    leftJustPressed: boolean,
    leftJustReleased: boolean,
    rightJustPressed: boolean,
  ): { tileSelected: boolean; confirmed: boolean; isReset: boolean } {
    const ed = this.activeEdit;
    if (!ed) return { tileSelected: false, confirmed: false, isReset: false };

    const piece = this.grid.pieces.get(ed.pieceKey);
    if (!piece) {
      this.cancelEdit();
      return { tileSelected: false, confirmed: false, isReset: false };
    }

    // Fast Right-Click Reset (instant 1-click Fortnite reset!)
    if (rightJustPressed) {
      ed.draftMask = 0;
      ed.draftDir = ed.originalDir;
      const res = this.confirmEdit(true);
      return { tileSelected: false, confirmed: res.confirmed, isReset: true };
    }

    // Raycast specifically against the piece being edited (ignoring existing holes)
    const hit = this.raycastSpecificPiece(piece, pose);
    ed.hoveredTile = hit ? hit.tileIndex : -1;

    let tileSelected = false;
    if (leftJustPressed && ed.hoveredTile >= 0) {
      if (piece.type === 'ramp') {
        // Clicking ramp quadrants rotates/flips ramp or toggles half-ramp cleanly:
        // Tile 0 (NW) / 1 (NE) / 2 (SW) / 3 (SE) rotates ramp to face toward clicked side or flips 180deg!
        const prevDir = ed.draftDir;
        ed.draftDir = ((prevDir + 2) % 4) as CardinalDir;
        ed.hasInteracted = true;
        tileSelected = true;
      } else {
        const bit = 1 << ed.hoveredTile;
        const currentlySet = (ed.draftMask & bit) !== 0;
        ed.paintingValue = !currentlySet;
        ed.draftMask = ed.paintingValue ? ed.draftMask | bit : ed.draftMask & ~bit;
        ed.hasInteracted = true;
        tileSelected = true;
      }
    } else if (leftHeld && ed.paintingValue !== null && ed.hoveredTile >= 0 && piece.type !== 'ramp') {
      const bit = 1 << ed.hoveredTile;
      const currentlySet = (ed.draftMask & bit) !== 0;
      if (currentlySet !== ed.paintingValue) {
        ed.draftMask = ed.paintingValue ? ed.draftMask | bit : ed.draftMask & ~bit;
        ed.hasInteracted = true;
        tileSelected = true;
      }
    }

    if (leftJustReleased) {
      ed.paintingValue = null;
      if (this.config.editOnRelease && ed.hasInteracted) {
        const res = this.confirmEdit(false);
        return { tileSelected, confirmed: res.confirmed, isReset: res.isReset };
      }
    }

    return { tileSelected, confirmed: false, isReset: false };
  }

  public confirmEdit(forceReset = false): { confirmed: boolean; isReset: boolean } {
    const ed = this.activeEdit;
    if (!ed) return { confirmed: false, isReset: false };
    const piece = this.grid.pieces.get(ed.pieceKey);
    if (!piece) {
      this.activeEdit = null;
      this.toolMode = 'weapon';
      return { confirmed: false, isReset: false };
    }

    const maskToApply = forceReset ? 0 : ed.draftMask;
    const dirToApply = forceReset ? ed.originalDir : ed.draftDir;
    const changed = maskToApply !== ed.originalMask || dirToApply !== ed.originalDir;
    const valid = isEditMaskValid(piece.type, maskToApply);

    let confirmed = false;
    if (valid) {
      this.grid.applyEdit(ed.pieceKey, maskToApply, dirToApply);
      if (changed) {
        this.editsCompleted += 1;
        const editMs = Math.max(25, (this.roundElapsedSec - ed.startedAtSec) * 1000);
        this.totalEditMs += editMs;
      }
      confirmed = true;
    }

    this.activeEdit = null;
    this.toolMode = 'weapon';
    // Quick crisp weapon pullout right after confirming edit
    this.pulloutRemainingSec = Math.min(0.14, this.getActiveWeaponDef().pulloutSec * 0.65);
    return { confirmed, isReset: forceReset || (maskToApply === 0 && ed.originalMask !== 0) };
  }

  private raycastSpecificPiece(piece: BuildPiece, pose: BuildCameraPose): BuildRayHit | null {
    // Reuse grid analytical plane intersection for just this piece
    const temp = new BuildGridSystem();
    temp.pieces.set(piece.key, piece);
    return temp.raycast(
      pose.camX,
      pose.camY,
      pose.camZ,
      pose.aimDirX,
      pose.aimDirY,
      pose.aimDirZ,
      EDIT_INTERACT_RANGE + pose.actualBackDist + 2,
      { ignoreEdits: true },
    );
  }

  public spawnDamageNumber(opts: {
    worldX: number;
    worldY: number;
    worldZ: number;
    amount: number;
    color: string;
    isHeadshot: boolean;
  }): void {
    const item = this.damagePool[this.damagePoolCursor];
    this.damagePoolCursor = (this.damagePoolCursor + 1) % this.damagePool.length;
    item.active = true;
    item.worldX = opts.worldX + (Math.random() - 0.5) * 0.22;
    item.worldY = opts.worldY + 0.14;
    item.worldZ = opts.worldZ + (Math.random() - 0.5) * 0.22;
    item.amount = Math.max(1, Math.round(opts.amount));
    item.color = opts.color;
    item.isHeadshot = opts.isHeadshot;
    item.ageSec = 0;
    item.maxAgeSec = opts.isHeadshot ? 0.82 : 0.68;
  }

  public registerPlayerHitOnBot(opts: {
    rawDamage: number;
    isHeadshot: boolean;
    hitWorldX: number;
    hitWorldY: number;
    hitWorldZ: number;
  }): {
    hitShield: boolean;
    cracked: boolean;
    killed: boolean;
    roundEnded: DuelRoundOutcome | null;
    matchEnded: boolean;
  } {
    if (this.phase !== 'active') {
      return { hitShield: false, cracked: false, killed: false, roundEnded: null, matchEnded: false };
    }
    const dmg = Math.max(1, Math.round(opts.rawDamage));
    this.matchHits += 1;
    if (opts.isHeadshot) this.matchHeadshots += 1;
    this.totalDamageDealt += dmg;
    this.botRecentDamageTimer = 1.4;

    const prevShield = this.botShield;
    let remaining = dmg;
    let hitShield = false;
    let cracked = false;

    if (this.botShield > 0) {
      hitShield = true;
      const absorbed = Math.min(this.botShield, remaining);
      this.botShield = Math.max(0, this.botShield - absorbed);
      remaining -= absorbed;
      if (prevShield > 0 && this.botShield <= 0) {
        cracked = true;
        this.enemyCrackFlashSec = 1.0;
      }
    }
    if (remaining > 0) {
      this.botHp = Math.max(0, this.botHp - remaining);
    }

    this.spawnDamageNumber({
      worldX: opts.hitWorldX,
      worldY: opts.hitWorldY,
      worldZ: opts.hitWorldZ,
      amount: dmg,
      color: opts.isHeadshot ? '#facc15' : hitShield ? '#38bdf8' : '#f8fafc',
      isHeadshot: opts.isHeadshot,
    });

    if (this.botHp <= 0) {
      if (this.config.subMode === 'freebuild') {
        // Freebuild practice dummy instantly respawns at a fresh grid cell!
        this.botHp = 100;
        this.botShield = 100;
        this.botX = (Math.random() - 0.5) * 10;
        this.botZ = -9 - Math.random() * 10;
        this.botY = this.grid.sampleWalkableHeight(this.botX, this.botZ, 0, 1.0);
        return { hitShield, cracked, killed: true, roundEnded: null, matchEnded: false };
      }
      const end = this.concludeRound('player_win');
      return {
        hitShield,
        cracked,
        killed: true,
        roundEnded: 'player_win',
        matchEnded: end.matchEnded,
      };
    }

    return { hitShield, cracked, killed: false, roundEnded: null, matchEnded: false };
  }

  private concludeRound(outcome: DuelRoundOutcome): { matchEnded: boolean } {
    if (this.phase !== 'active') return { matchEnded: false };
    this.lastRoundOutcome = outcome;
    this.completedRoundsCount += 1;
    if (outcome === 'player_win') this.playerRounds += 1;
    else this.botRounds += 1;
    this.activeEdit = null;

    const targetWins = DUEL_FORMAT_ROUNDS_TO_WIN[this.config.format];
    if (
      targetWins > 0 &&
      (this.playerRounds >= targetWins || this.botRounds >= targetWins)
    ) {
      this.phase = 'match_over';
      this.intermissionRemainingSec = 0;
      return { matchEnded: true };
    }

    this.phase = 'round_over';
    this.intermissionRemainingSec = 1.65;
    return { matchEnded: false };
  }

  public step(dt: number, playerYawDeg: number): BuildStepEvents {
    const ev = this.reusableStepEvents;
    ev.playerReloadCompleted = false;
    ev.botBuiltPiece = null;
    ev.botEditedPiece = false;
    ev.botFired = false;
    ev.roundEnded = null;
    ev.matchEnded = false;
    ev.roundAutoStarted = false;

    this.grid.stepFlashes(dt);
    if (this.playerCrackFlashSec > 0) this.playerCrackFlashSec = Math.max(0, this.playerCrackFlashSec - dt);
    if (this.enemyCrackFlashSec > 0) this.enemyCrackFlashSec = Math.max(0, this.enemyCrackFlashSec - dt);
    if (this.hitDirectionAlpha > 0) this.hitDirectionAlpha = Math.max(0, this.hitDirectionAlpha - dt * 1.45);
    if (this.pulloutRemainingSec > 0) this.pulloutRemainingSec = Math.max(0, this.pulloutRemainingSec - dt);
    if (this.weaponFireCooldownSec > 0) this.weaponFireCooldownSec = Math.max(0, this.weaponFireCooldownSec - dt);
    if (this.turboBuildCooldownSec > 0) this.turboBuildCooldownSec = Math.max(0, this.turboBuildCooldownSec - dt);

    // Advance floating damage numbers
    for (let i = 0; i < this.damagePool.length; i++) {
      const item = this.damagePool[i];
      if (!item.active) continue;
      item.ageSec += dt;
      item.worldY += dt * 0.72;
      if (item.ageSec >= item.maxAgeSec) item.active = false;
    }

    if (this.phase === 'round_over') {
      this.intermissionRemainingSec -= dt;
      if (this.intermissionRemainingSec <= 0) {
        this.roundNumber += 1;
        this.resetRound();
        ev.roundAutoStarted = true;
      }
      return ev;
    }
    if (this.phase === 'match_over') return ev;

    this.roundElapsedSec += dt;

    // Player active weapon reload progression
    const slot = this.getActiveSlot();
    if (slot.isReloading) {
      slot.reloadRemainingSec -= dt;
      if (slot.reloadRemainingSec <= 0) {
        slot.isReloading = false;
        slot.reloadRemainingSec = 0;
        slot.ammoInMag = slot.magSize;
        ev.playerReloadCompleted = true;
      }
    }

    // Freebuild mode: gentle optional strafing dummy, zero hostile gunfire
    if (this.config.subMode === 'freebuild') {
      if (this.config.freebuildTargets) {
        this.botStrafeTimer -= dt;
        if (this.botStrafeTimer <= 0) {
          this.botStrafeDir *= -1;
          this.botStrafeTimer = 1.4;
        }
        const nextX = this.botX + this.botStrafeDir * 2.2 * dt;
        const res = this.grid.resolveWallCollisions(nextX, this.botY, this.botZ, 0.42, 1.62);
        if (Math.abs(res.x - nextX) > 0.02) this.botStrafeDir *= -1;
        this.botX = res.x;
        this.botZ = res.z;
        this.botY = this.grid.sampleWalkableHeight(this.botX, this.botZ, this.botY, 0.9);
      }
      return ev;
    }

    // Box Fight 1v1 Tactical Build Bot AI
    this.stepBoxFightBot(dt, playerYawDeg, ev);
    return ev;
  }

  private stepBoxFightBot(dt: number, playerYawDeg: number, ev: BuildStepEvents): void {
    const spec = BUILD_BOT_SPECS[this.config.difficulty];
    if (this.botBuildCooldown > 0) this.botBuildCooldown -= dt;
    if (this.botFireCooldown > 0) this.botFireCooldown -= dt;
    if (this.botRecentDamageTimer > 0) this.botRecentDamageTimer -= dt;

    const px = this.playerMove.x;
    const py = this.playerMove.eyeY;
    const pz = this.playerMove.z;
    const bx = this.botX;
    const by = this.botY + 1.5;
    const bz = this.botZ;

    const dx = px - bx;
    const dy = py - by;
    const dz = pz - bz;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const horizDist = Math.hypot(dx, dz) || 1;
    const dirX = dx / dist;
    const dirY = dy / dist;
    const dirZ = dz / dist;

    // Raycast from bot eye toward player to understand what piece separates them
    const rayHit = this.grid.raycast(bx, by, bz, dirX, dirY, dirZ, dist - 0.35);
    const hasLos = rayHit === null;

    // 1. If bot previously opened an edit window, close/reset it after peekHoldSec!
    if (this.botEditedWallKey) {
      this.botEditTimer -= dt;
      if (this.botEditTimer <= 0) {
        const w = this.grid.pieces.get(this.botEditedWallKey);
        if (w && w.owner === 'bot' && w.editMask !== 0) {
          this.grid.applyEdit(w.key, 0);
          ev.botEditedPiece = true;
        }
        this.botEditedWallKey = null;
      }
    }

    // 2. Defensive Reaction: if recently damaged & exposed with LOS, throw up a protective wall/ramp!
    if (this.botRecentDamageTimer > 0.65 && hasLos && this.botBuildCooldown <= 0) {
      const placed = this.botTryPlaceDefensiveWall(px, pz);
      if (placed) {
        this.botAiState = 'defend_wall';
        this.botBuildCooldown = spec.buildCooldownSec;
        ev.botBuiltPiece = placed.type;
        // On intermediate/master, also drop a ramp inside its box for high-ground cover
        if (this.config.difficulty !== 'beginner') {
          const bgx = worldToGridX(this.botX);
          const bgy = worldToGridY(this.botY);
          const bgz = worldToGridZ(this.botZ);
          const yawToPlayer = Math.atan2(-(px - this.botX), -(pz - this.botZ)) * (180 / Math.PI);
          this.grid.placePiece({
            type: 'ramp',
            gx: bgx,
            gy: bgy,
            gz: bgz,
            dir: yawDegToCardinal(yawToPlayer),
            owner: 'bot',
          });
        }
      }
    }

    // 3. Own-Wall Edit Peek: if blocked by its OWN wall close to player, edit Window or Peanut-Butter!
    if (
      rayHit &&
      rayHit.piece.owner === 'bot' &&
      rayHit.piece.type === 'wall' &&
      rayHit.distance < 4.2 &&
      !this.botEditedWallKey &&
      this.botBuildCooldown <= 0
    ) {
      if (Math.random() < spec.editChance) {
        const mask =
          this.config.difficulty === 'master'
            ? WALL_EDIT_MASKS.PEANUT_BUTTER_RIGHT
            : WALL_EDIT_MASKS.WINDOW;
        this.grid.applyEdit(rayHit.piece.key, mask);
        this.botEditedWallKey = rayHit.piece.key;
        this.botEditTimer = spec.peekHoldSec;
        this.botAiState = 'edit_peek';
        this.botBuildCooldown = spec.buildCooldownSec;
        this.botFireCooldown = Math.min(this.botFireCooldown, spec.reactSec);
        ev.botEditedPiece = true;
      }
    }

    // 4. Bot Weapon Selection & Movement Goal
    this.botWeaponId = horizDist <= 7.8 && hasLos ? 'pump_shotgun' : 'fn_ar';
    this.botStrafeTimer -= dt;
    if (this.botStrafeTimer <= 0) {
      this.botStrafeDir *= -1;
      this.botStrafeTimer = 0.45 + Math.random() * 0.75;
    }

    let moveGoalVx = 0;
    let moveGoalVz = 0;
    const toPlayerX = dx / horizDist;
    const toPlayerZ = dz / horizDist;
    const perpX = -toPlayerZ * this.botStrafeDir;
    const perpZ = toPlayerX * this.botStrafeDir;

    if (hasLos) {
      this.botAiState = 'engage';
      // Maintain ideal shotgun/boxfight pressure range (4.2m - 7.5m) with brisk strafing
      const approach = horizDist > 7.2 ? 0.72 : horizDist < 3.4 ? -0.55 : 0.15;
      moveGoalVx = (toPlayerX * approach + perpX * 0.85) * spec.moveSpeed;
      moveGoalVz = (toPlayerZ * approach + perpZ * 0.85) * spec.moveSpeed;
      this.botIsCrouching = this.config.difficulty === 'master' && Math.sin(this.roundElapsedSec * 5.2) > 0.65;
    } else if (rayHit && rayHit.piece.owner === 'player') {
      this.botAiState = 'pressure_wall';
      // Close distance to pressure & replace player's box wall
      const approach = horizDist > 4.6 ? 0.82 : 0.12;
      moveGoalVx = (toPlayerX * approach + perpX * 0.55) * spec.moveSpeed;
      moveGoalVz = (toPlayerZ * approach + perpZ * 0.55) * spec.moveSpeed;
      this.botIsCrouching = false;
    } else {
      // Flank/push toward player around obstacle or climb ramp
      this.botAiState = 'ramp_push';
      moveGoalVx = (toPlayerX * 0.65 + perpX * 0.75) * spec.moveSpeed;
      moveGoalVz = (toPlayerZ * 0.65 + perpZ * 0.75) * spec.moveSpeed;
      this.botIsCrouching = false;
    }

    const k = 1 - Math.exp(-12 * dt);
    this.botVx += (moveGoalVx - this.botVx) * k;
    this.botVz += (moveGoalVz - this.botVz) * k;

    const nextBx = this.botX + this.botVx * dt;
    const nextBz = this.botZ + this.botVz * dt;
    const resolved = this.grid.resolveWallCollisions(nextBx, this.botY, nextBz, 0.42, 1.62);
    this.botX = resolved.x;
    this.botZ = resolved.z;
    const supportY = this.grid.sampleWalkableHeight(this.botX, this.botZ, this.botY, 1.05);
    this.botY += (supportY - this.botY) * (1 - Math.exp(-18 * dt));

    // 5. Bot Firing: shoot player if LOS, or pressure/break player's blocking wall!
    if (this.botFireCooldown <= 0) {
      if (hasLos) {
        const wDef = BUILD_WEAPONS[this.botWeaponId];
        this.botFireCooldown =
          this.botWeaponId === 'pump_shotgun'
            ? wDef.fireIntervalSec * (this.config.difficulty === 'master' ? 1.05 : 1.35)
            : wDef.fireIntervalSec * (this.config.difficulty === 'master' ? 1.2 : 1.75);

        const baseAcc = this.botWeaponId === 'pump_shotgun' ? spec.shotgunAcc : spec.arAcc;
        const distPenalty = clamp(1 - (horizDist - 4) / 28, 0.45, 1.0);
        const hitChance = clamp(baseAcc * distPenalty, 0.12, 0.88);
        const hitPlayer = Math.random() < hitChance;

        let dmg = 0;
        let hitShield = false;
        let playerCracked = false;
        if (hitPlayer) {
          dmg =
            this.botWeaponId === 'pump_shotgun'
              ? Math.round(38 + Math.random() * 44) // 38-82 realistic pump trade
              : Math.round(wDef.damagePerPellet * (0.8 + Math.random() * 0.25));
          const prevShd = this.playerShield;
          let rem = dmg;
          if (this.playerShield > 0) {
            hitShield = true;
            const abs = Math.min(this.playerShield, rem);
            this.playerShield = Math.max(0, this.playerShield - abs);
            rem -= abs;
            if (prevShd > 0 && this.playerShield <= 0) {
              playerCracked = true;
              this.playerCrackFlashSec = 0.65;
            }
          }
          if (rem > 0) {
            this.playerHp = Math.max(0, this.playerHp - rem);
          }
          this.totalDamageTaken += dmg;

          // Directional damage arc relative to player camera forward
          const yawRad = degToRad(playerYawDeg);
          const pFwdX = -Math.sin(yawRad);
          const pFwdZ = -Math.cos(yawRad);
          const pRightX = Math.cos(yawRad);
          const pRightZ = -Math.sin(yawRad);
          const fromX = (this.botX - px) / horizDist;
          const fromZ = (this.botZ - pz) / horizDist;
          this.hitDirectionRad = Math.atan2(
            fromX * pRightX + fromZ * pRightZ,
            fromX * pFwdX + fromZ * pFwdZ,
          );
          this.hitDirectionAlpha = 1.0;

          if (this.playerHp <= 0) {
            const end = this.concludeRound('bot_win');
            ev.roundEnded = 'bot_win';
            ev.matchEnded = end.matchEnded;
          }
        }

        ev.botFired = true;
        ev.botShot.fromX = this.botX;
        ev.botShot.fromY = this.botY + 1.42;
        ev.botShot.fromZ = this.botZ;
        ev.botShot.toX = px + (hitPlayer ? 0 : (Math.random() - 0.5) * 1.4);
        ev.botShot.toY = py - 0.18 + (hitPlayer ? 0 : (Math.random() - 0.5) * 0.6);
        ev.botShot.toZ = pz + (hitPlayer ? 0 : (Math.random() - 0.5) * 1.4);
        ev.botShot.weaponId = this.botWeaponId;
        ev.botShot.hitPlayer = hitPlayer;
        ev.botShot.hitShield = hitShield;
        ev.botShot.playerCracked = playerCracked;
        ev.botShot.damage = dmg;
        ev.botShot.hitPieceDestroyed = false;
      } else if (
        rayHit &&
        rayHit.piece.owner === 'player' &&
        Math.random() < spec.wallBreakAggro
      ) {
        // Shoot player's wall to break & claim it!
        const wDef = BUILD_WEAPONS.fn_ar;
        this.botFireCooldown = wDef.fireIntervalSec * 1.35;
        const dmgRes = this.grid.damagePiece(rayHit.piece.key, wDef.structureDamage);
        ev.botFired = true;
        ev.botShot.fromX = this.botX;
        ev.botShot.fromY = this.botY + 1.42;
        ev.botShot.fromZ = this.botZ;
        ev.botShot.toX = rayHit.pointX;
        ev.botShot.toY = rayHit.pointY;
        ev.botShot.toZ = rayHit.pointZ;
        ev.botShot.weaponId = 'fn_ar';
        ev.botShot.hitPlayer = false;
        ev.botShot.hitShield = false;
        ev.botShot.playerCracked = false;
        ev.botShot.damage = 0;
        ev.botShot.hitPieceDestroyed = dmgRes.destroyed;

        // If bot just broke player's wall, immediately try to steal/replace it!
        if (dmgRes.destroyed && this.botBuildCooldown <= 0 && Math.random() < spec.editChance) {
          const stolen = this.grid.placePiece({
            type: rayHit.piece.type,
            gx: rayHit.piece.gx,
            gy: rayHit.piece.gy,
            gz: rayHit.piece.gz,
            axis: rayHit.piece.axis,
            dir: rayHit.piece.dir,
            owner: 'bot',
          });
          if (stolen) {
            this.botBuildCooldown = spec.buildCooldownSec;
            ev.botBuiltPiece = stolen.type;
          }
        }
      }
    }
  }

  private botTryPlaceDefensiveWall(px: number, pz: number): BuildPiece | null {
    const bgx = worldToGridX(this.botX);
    const bgy = worldToGridY(this.botY);
    const bgz = worldToGridZ(this.botZ);
    const dx = px - this.botX;
    const dz = pz - this.botZ;

    let axis: 'x' | 'z' = 'z';
    let gx = bgx;
    let gz = bgz;
    if (Math.abs(dz) >= Math.abs(dx)) {
      axis = 'z';
      gz = dz > 0 ? bgz + 1 : bgz;
    } else {
      axis = 'x';
      gx = dx > 0 ? bgx + 1 : bgx;
    }
    const key = makeWallKey(axis, gx, bgy, gz);
    if (this.grid.pieces.has(key)) return null;
    return this.grid.placePiece({
      type: 'wall',
      axis,
      gx,
      gy: bgy,
      gz,
      owner: 'bot',
    });
  }

  public getFreebuildSpawnFloorKey(): string {
    return makeCellKey('floor', 0, 0, -2);
  }
}
