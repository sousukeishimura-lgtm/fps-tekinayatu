import * as THREE from 'three';
import type { ResolvedScenario } from '../types/profiles';
import type {
  GameStateMode,
  PlaylistProgressSnapshot,
  SessionResult,
} from '../types/scenario';
import {
  resolveTrainerSpawnBounds,
  type ActiveInputDevice,
  type AppSettings,
  type ScopeId,
  type TrainerDistancePreset,
} from '../types/settings';
import {
  SCOPE_MAP,
  resolveClFovScale,
  computeHipFov,
  computeAdsSpec,
  getPerOpticMultiplier,
  degToRad,
  radToDeg,
  clamp,
} from '../math/apexFov';
import {
  computeEdpi,
  computeCmPer360,
  mouseDeltaToAnglesDeg,
  MAX_PITCH_DEG,
  MIN_PITCH_DEG,
} from '../math/apexSens';
import {
  ALC_PRESETS,
  AlcController,
  normalizeLeftStick,
  type AlcStepOutput,
} from '../math/alcController';
import {
  computeRelativeTargetAngularDelta,
  computeTwoLayerAimAssist,
  type TwoLayerAimAssistOutput,
} from '../math/aimAssist';
import { ArenaRenderer } from './ArenaRenderer';
import { AudioEngine, type CustomSoundKind } from './AudioEngine';
import {
  CombatSystem,
  resolveEffectiveWeapon,
  type CombatHitInfo,
  type EffectiveWeaponConfig,
} from './CombatSystem';
import {
  InputManager,
  type MoveInputSnapshot,
  type PadFrameSnapshot,
} from './InputManager';
import { TargetEntity } from './TargetEntity';
import { TelemetryTracker } from './TelemetryTracker';
import { buildHistoryCsv, downloadCsvFile, saveSessionRecord } from '../data/storage';
import type { SessionHistoryRecord } from '../types/telemetry';
import {
  ARMOR_TIER_COLORS,
  DEFAULT_DUEL_CONFIG,
  DUEL_DIFFICULTY_LABELS,
  DUEL_FORMAT_ROUNDS_TO_WIN,
  type AppPlayMode,
  type DuelConfig,
  type DuelMatchSummary,
  type DuelWeaponId,
  type HealType,
} from '../types/duel';
import {
  DUEL_WEAPONS,
  getDuelMap,
  hasLineOfSight,
} from '../data/duelArena';
import {
  DAMAGE_NUMBER_POOL_SIZE,
  DuelDirector,
  stepDuelPlayerMovement,
} from './DuelDirector';
import {
  BUILD_WEAPONS,
  DEFAULT_BUILD_CONFIG,
  formatKeyCodeLabel,
  type BuildCameraView,
  type BuildConfig,
  type BuildMatchSummary,
  type BuildPieceType,
} from '../types/build';
import {
  BuildDirector,
  computeBuildCameraPose,
  type BuildCameraPose,
} from './BuildDirector';
import { stepBuildPlayerMovement } from './BuildGridSystem';
import { BuildRenderer } from './BuildRenderer';
import { PRESET_CHARACTERS, PRESET_DODGES } from '../data/presets';

export interface DuelHudRefs {
  playerScore: HTMLElement | null;
  botScore: HTMLElement | null;
  roundLabel: HTMLElement | null;
  roundTimer: HTMLElement | null;
  botStatus: HTMLElement | null;
  botShieldFill: HTMLElement | null;
  shieldCells: (HTMLElement | null)[];
  shieldValue: HTMLElement | null;
  hpBar: HTMLElement | null;
  hpValue: HTMLElement | null;
  batteryCount: HTMLElement | null;
  syringeCount: HTMLElement | null;
  playerCrackOverlay: HTMLElement | null;
  slot0Root: HTMLElement | null;
  slot0Name: HTMLElement | null;
  slot0Scope: HTMLElement | null;
  slot0Ammo: HTMLElement | null;
  slot1Root: HTMLElement | null;
  slot1Name: HTMLElement | null;
  slot1Scope: HTMLElement | null;
  slot1Ammo: HTMLElement | null;
  activeAmmoBig: HTMLElement | null;
  activeAmmoMax: HTMLElement | null;
  reloadBarWrap: HTMLElement | null;
  reloadBarFill: HTMLElement | null;
  reloadLabel: HTMLElement | null;
  hitArcRoot: HTMLElement | null;
  healRingWrap: HTMLElement | null;
  healRingFill: SVGCircleElement | null;
  healLabel: HTMLElement | null;
  healTime: HTMLElement | null;
  enemyCrackBadge: HTMLElement | null;
  slideBarWrap: HTMLElement | null;
  slideBarFill: HTMLElement | null;
  roundBannerWrap: HTMLElement | null;
  roundBannerTitle: HTMLElement | null;
  roundBannerSub: HTMLElement | null;
  damageNodes: (HTMLElement | null)[];
}

export interface BuildHudRefs {
  playerScore: HTMLElement | null;
  botScore: HTMLElement | null;
  roundLabel: HTMLElement | null;
  roundTimer: HTMLElement | null;
  botStatus: HTMLElement | null;
  botShieldFill: HTMLElement | null;
  freebuildPieces: HTMLElement | null;
  freebuildEdits: HTMLElement | null;
  freebuildAvgEdit: HTMLElement | null;
  cameraBadge: HTMLElement | null;
  shieldBar: HTMLElement | null;
  shieldValue: HTMLElement | null;
  hpBar: HTMLElement | null;
  hpValue: HTMLElement | null;
  playerCrackOverlay: HTMLElement | null;
  hitArcRoot: HTMLElement | null;
  enemyCrackBadge: HTMLElement | null;
  roundBannerWrap: HTMLElement | null;
  roundBannerTitle: HTMLElement | null;
  roundBannerSub: HTMLElement | null;
  editPromptWrap: HTMLElement | null;
  editPromptText: HTMLElement | null;
  pieceHpWrap: HTMLElement | null;
  pieceHpFill: HTMLElement | null;
  pieceHpText: HTMLElement | null;
  reloadBarWrap: HTMLElement | null;
  reloadBarFill: HTMLElement | null;
  reloadLabel: HTMLElement | null;
  activeAmmoBig: HTMLElement | null;
  activeAmmoMax: HTMLElement | null;
  buildSlots: (HTMLElement | null)[];
  weaponSlots: (HTMLElement | null)[];
  weaponAmmoTexts: (HTMLElement | null)[];
  damageNodes: (HTMLElement | null)[];
}

export interface HudRefs {
  timer: HTMLElement | null;
  score: HTMLElement | null;
  accuracy: HTMLElement | null;
  kills: HTMLElement | null;
  fps: HTMLElement | null;
  frameTime: HTMLElement | null;
  adsBadge: HTMLElement | null;
  scopeLabel: HTMLElement | null;
  inputBadge: HTMLElement | null;
  controlHint: HTMLElement | null;
  rsIndicator: HTMLElement | null;
  aaIndicator: HTMLElement | null;
  ammo: HTMLElement | null;
  countdown: HTMLElement | null;
  crosshairRoot: HTMLElement | null;
  crosshairParts: (HTMLElement | null)[];
  customCrosshairImg: HTMLElement | null;
  customCrosshairTint: HTMLElement | null;
  hitmarkerRoot: HTMLElement | null;
  hitmarkerParts: (HTMLElement | null)[];
  devMetricsRoot: HTMLElement | null;
  devFps: HTMLElement | null;
  devFrameMs: HTMLElement | null;
  devOnePctLow: HTMLElement | null;
  devDrawCalls: HTMLElement | null;
  devTriangles: HTMLElement | null;
  devGeometries: HTMLElement | null;
  devTextures: HTMLElement | null;
  devInput: HTMLElement | null;
  devAa: HTMLElement | null;
  devRs: HTMLElement | null;
  duel?: DuelHudRefs | null;
  build?: BuildHudRefs | null;
}

export interface EngineCallbacks {
  onStateChange: (mode: GameStateMode) => void;
  onResult: (result: SessionResult) => void;
  onDuelResult?: (summary: DuelMatchSummary) => void;
  onBuildResult?: (summary: BuildMatchSummary) => void;
  onBuildCameraViewChange?: (view: BuildCameraView) => void;
  onPointerLockChange: (locked: boolean) => void;
  onActiveDeviceChange: (device: ActiveInputDevice) => void;
  onPadConnectionChange: (connected: boolean, id: string) => void;
  onPadConfirm: () => void;
}

const STANDING_EYE_HEIGHT = 1.65;
const CROUCH_EYE_HEIGHT = 1.12;
const PLAYER_JUMP_VELOCITY = 6.2;
const PLAYER_GRAVITY = 16.5;
const PLAYER_BOUNDS_X = 11.5;
const PLAYER_MIN_Z = -6.5;
const PLAYER_MAX_Z = 5.0;
const MIN_PLAYER_BOT_CLEARANCE_Z = 1.6;

// Reusable scratch objects to prevent GC inside rAF loop
const _mouseDelta = { dx: 0, dy: 0 };
const _moveSnap: MoveInputSnapshot = {
  forward: 0,
  right: 0,
  jumpJustPressed: false,
  crouchHeld: false,
  sprintHeld: false,
};
const _padSnap: PadFrameSnapshot = {
  connected: false,
  id: '',
  rightX: 0,
  rightY: 0,
  leftX: 0,
  leftY: 0,
  leftMag: 0,
  rightRawMag: 0,
  shootValue: 0,
  adsValue: 0,
  shootHeld: false,
  shootJustPressed: false,
  adsActive: false,
  hasMotionInput: false,
};
const _alcOut: AlcStepOutput = {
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
const _aaOut: TwoLayerAimAssistOutput = {
  engaged: false,
  rotationalActive: false,
  bubbleProximity: 0,
  slowdownFactor: 1.0,
  assistYawDeg: 0,
  assistPitchDeg: 0,
};
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _projPos = new THREE.Vector3();
const _centerRaycaster = new THREE.Raycaster();
const _centerRayHits: THREE.Intersection[] = [];
const _buildShotRaycaster = new THREE.Raycaster();
const _buildShotOrigin = new THREE.Vector3();
const _buildShotDir = new THREE.Vector3();
const _buildShotHits: THREE.Intersection[] = [];
const _zeroNdc = new THREE.Vector2(0, 0);
const _nearestOffsets: {
  errDeg: number | null;
  offsetYawDeg: number | null;
  offsetPitchDeg: number | null;
} = { errDeg: null, offsetYawDeg: null, offsetPitchDeg: null };

export class GameEngine {
  private arena: ArenaRenderer;
  private audio: AudioEngine;
  private input: InputManager;
  private combat: CombatSystem;
  private telemetry = new TelemetryTracker();

  private settings: AppSettings;
  private resolved: ResolvedScenario;
  private effectiveWeapon: EffectiveWeaponConfig;
  private playlistProgress: PlaylistProgressSnapshot | null = null;
  private callbacks: EngineCallbacks;
  private hudRefs: HudRefs | null = null;

  private entities: TargetEntity[] = [];
  private hitMeshes: THREE.Object3D[] = [];
  private lastHitboxOverride = 'scenario';
  private lastTrainerDistancePreset: TrainerDistancePreset = 'scenario';

  // Bot Duel mode state
  private appPlayMode: AppPlayMode = 'trainer';
  private duelConfig: DuelConfig = { ...DEFAULT_DUEL_CONFIG };
  private duelDirector: DuelDirector = new DuelDirector(DEFAULT_DUEL_CONFIG);
  private duelSlotWeapons: [EffectiveWeaponConfig, EffectiveWeaponConfig];

  // Fortnite-style Build mode state
  private buildConfig: BuildConfig = {
    ...DEFAULT_BUILD_CONFIG,
    keybinds: { ...DEFAULT_BUILD_CONFIG.keybinds },
  };
  private buildDirector: BuildDirector = new BuildDirector(DEFAULT_BUILD_CONFIG);
  private buildRenderer: BuildRenderer;
  private lastBuildPose: BuildCameraPose = {
    camX: 1.8,
    camY: 1.8,
    camZ: -2.6,
    aimDirX: 0,
    aimDirY: 0,
    aimDirZ: -1,
    muzzleX: 1.8,
    muzzleY: 1.5,
    muzzleZ: -5.4,
    actualBackDist: 2.75,
  };
  private buildHudDirty = true;

  private mode: GameStateMode = 'title';
  private activeDevice: ActiveInputDevice = 'mouse';
  private frameId = 0;
  private useTimeoutId = false;
  private lastTimeMs = 0;
  private disposed = false;

  // Player kinematic state
  private playerX = 0;
  private playerY = 0; // feet height above ground
  private playerZ = 0;
  private prevCamX = 0;
  private prevCamY = STANDING_EYE_HEIGHT;
  private prevCamZ = 0;
  private playerVx = 0;
  private playerVy = 0;
  private playerVz = 0;
  private playerAirborne = false;
  private playerCrouchBlend = 0;

  // Camera state (exact Apex angles in degrees)
  private yawDeg = 0;
  private pitchDeg = 0;
  private prevFrameYawDeg = 0;
  private prevFramePitchDeg = 0;
  private currentAbsYawDegPerSec = 0;
  private smoothYawSpeedDegPerSec = 0;
  private currentVfovDeg = 80;
  private hipVfovDeg = 80;
  private adsVfovDeg = 70;
  private effectiveAdsSens = 1.0;
  private isAds = false;
  private adsBlend = 0;

  // Phase 3 ALC 3-stage controller state & last AA debug snapshot
  private alcController = new AlcController();
  private lastAaEngaged = false;
  private lastAaRotational = false;
  private lastAaSlowdown = 1.0;
  private currentShotHitFlag = false;

  // Session counters
  private remainingSec = 60;
  private countdownRemainingSec = 0;
  private lastCountdownInt = -1;
  private elapsedPlaySec = 0;
  private fireCooldownSec = 0;

  private score = 0;
  private kills = 0;
  private shots = 0;
  private hits = 0;
  private headshots = 0;
  private totalDamage = 0;
  private ttkSamplesSec: number[] = [];

  // Feedback timers
  private hitmarkerTimerSec = 0;
  private hitmarkerIsHeadshot = false;
  private lastCrosshairState: 'normal' | 'hit' | 'head' = 'normal';

  // Performance metrics smoothing (DOM ref only, zero-GC ring buffer for 1% Low ms)
  private readonly frameTimesMs = new Float32Array(120);
  private readonly frameTimesSortBuf = new Float32Array(120);
  private frameTimeCursor = 0;
  private frameTimeCount = 0;
  private fpsSamples = 0;
  private fpsAccumSec = 0;
  private lastFps = 0;
  private lastFrameMs = 0;
  private sessionFpsSum = 0;
  private sessionFpsCount = 0;
  private hudUpdateAccumSec = 0;
  private lastTimerDisplayed = -1;
  private duelHudDirty = true;
  private lastDuelPScore = -1;
  private lastDuelBScore = -1;
  private lastDuelRoundLabel = '';
  private lastDuelRoundSec = -1;
  private lastDuelBotStatus = '';
  private lastDuelBotShieldPct = -1;
  private lastDuelShieldInt = -1;
  private lastDuelHpInt = -1;
  private lastDuelBat = -1;
  private lastDuelSyr = -1;
  private lastDuelActiveSlot = -1;
  private lastDuelSlot0Ammo = -1;
  private lastDuelSlot1Ammo = -1;
  private lastDuelSlot0Name = '';
  private lastDuelSlot1Name = '';
  private lastDuelSlot0Scope = '';
  private lastDuelSlot1Scope = '';
  private lastDuelTotalCells = -1;
  private lastDuelReloadVis = false;
  private lastDuelHealVis = false;
  private lastDuelSlideVis = false;
  private lastDuelBannerVis = false;
  private lastDuelHitArcVis = false;
  private lastDuelCrackVis = false;
  private lastDuelEnemyCrackVis = false;
  private readonly damageNodeVis = new Uint8Array(DAMAGE_NUMBER_POOL_SIZE);
  private readonly damageNodeText: string[] = Array.from({ length: DAMAGE_NUMBER_POOL_SIZE }, () => '');
  private readonly damageNodeColor: string[] = Array.from({ length: DAMAGE_NUMBER_POOL_SIZE }, () => '');
  private readonly damageNodeHs = new Uint8Array(DAMAGE_NUMBER_POOL_SIZE);

  // Bound callback for hit resolution & window/doc lifecycle listeners (avoids per-frame closures)
  private readonly handleHitBound: (hit: CombatHitInfo) => void;
  private readonly onVisibilityChangeBound: () => void;
  private readonly onFullscreenChangeBound: () => void;

  constructor(
    container: HTMLElement,
    initialSettings: AppSettings,
    initialResolved: ResolvedScenario,
    callbacks: EngineCallbacks,
  ) {
    this.settings = initialSettings;
    this.resolved = initialResolved;
    this.callbacks = callbacks;
    this.lastHitboxOverride = initialSettings.combat.hitboxOverride;
    this.lastTrainerDistancePreset = initialSettings.trainerDistancePreset;
    this.effectiveWeapon = resolveEffectiveWeapon(
      initialResolved.weapon,
      initialSettings.combat,
    );
    this.duelSlotWeapons = [
      resolveEffectiveWeapon(DUEL_WEAPONS[this.duelConfig.primaryWeaponId].profile, initialSettings.combat),
      resolveEffectiveWeapon(DUEL_WEAPONS[this.duelConfig.secondaryWeaponId].profile, initialSettings.combat),
    ];

    this.arena = new ArenaRenderer(container, initialSettings.visual);
    this.buildRenderer = new BuildRenderer(this.arena.isSoftwareGl);
    this.arena.scene.add(this.buildRenderer.root);
    this.audio = new AudioEngine();
    this.audio.configure(initialSettings.audio);
    this.combat = new CombatSystem(initialSettings.combat.showTracers);
    this.arena.scene.add(this.combat.tracersGroup);

    this.handleHitBound = this.processHit.bind(this);
    this.onVisibilityChangeBound = () => {
      if (!document.hidden) {
        this.lastTimeMs = performance.now();
      }
    };
    this.onFullscreenChangeBound = () => {
      this.arena.applyResolutionScale(this.settings.visual.resolutionScale);
      this.recomputeCameraMath();
      this.arena.camera.fov = this.isAds ? this.adsVfovDeg : this.hipVfovDeg;
      this.currentVfovDeg = this.arena.camera.fov;
      this.arena.camera.updateProjectionMatrix();
      this.forceHudRefresh();
    };
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    document.addEventListener('fullscreenchange', this.onFullscreenChangeBound);

    this.input = new InputManager(this.arena.canvas, {
      onPointerLockChange: (locked) => {
        this.callbacks.onPointerLockChange(locked);
        if (
          !locked &&
          this.activeDevice === 'mouse' &&
          (this.mode === 'playing' || this.mode === 'countdown')
        ) {
          this.pause();
        }
      },
      onRetryPressed: () => {
        if (
          this.mode === 'playing' ||
          this.mode === 'paused' ||
          this.mode === 'result' ||
          this.mode === 'countdown'
        ) {
          this.startOrRetry(this.activeDevice === 'mouse');
        }
      },
      onPausePressed: () => {
        if (this.mode === 'playing' || this.mode === 'countdown') {
          this.pause();
        }
      },
      onConfirmPressed: () => {
        this.callbacks.onPadConfirm();
      },
      onActiveDeviceChange: (device) => {
        this.activeDevice = device;
        this.callbacks.onActiveDeviceChange(device);
        this.forceHudRefresh();
      },
      onPadConnectionChange: (connected, id) => {
        this.callbacks.onPadConnectionChange(connected, id);
      },
      onFirstUserGesture: () => {
        this.audio.unlock();
      },
      onReloadPressed: () => {
        if (this.appPlayMode === 'duel' && this.mode === 'playing') {
          if (this.duelDirector.triggerPlayerReload()) {
            this.audio.playReload('start');
            this.forceHudRefresh();
          }
        } else if (this.appPlayMode === 'build' && this.mode === 'playing') {
          if (this.buildDirector.startPlayerReload()) {
            this.audio.playReload('start');
            this.forceHudRefresh();
          }
        }
      },
      onWeaponSwapPressed: (slot) => {
        if (this.appPlayMode === 'duel' && this.mode === 'playing') {
          if (this.duelDirector.switchWeaponSlot(slot)) {
            this.combat.resetRecoilPattern();
            this.recomputeCameraMath();
            this.audio.playWeaponSwap();
            this.forceHudRefresh();
          }
        } else if (this.appPlayMode === 'build' && this.mode === 'playing') {
          const nextSlot = (((this.buildDirector.activeWeaponSlot + 1) % 3) as 0 | 1 | 2);
          if (this.buildDirector.selectWeaponSlot(nextSlot)) {
            this.audio.playWeaponSwap();
            this.forceHudRefresh();
          }
        }
      },
      onHealPressed: (type: HealType) => {
        if (this.appPlayMode === 'duel' && this.mode === 'playing') {
          if (this.duelDirector.triggerPlayerHeal(type)) {
            this.audio.playBatteryPulse(0.95);
          }
          this.forceHudRefresh();
        }
      },
      onBuildPiecePressed: (piece: BuildPieceType) => {
        if (this.appPlayMode === 'build' && this.mode === 'playing') {
          this.buildDirector.selectBuildPiece(piece);
          this.buildHudDirty = true;
          this.forceHudRefresh();
        }
      },
      onBuildEditPressed: () => {
        if (this.appPlayMode === 'build' && this.mode === 'playing') {
          const res = this.buildDirector.toggleEditMode(this.lastBuildPose);
          if (res.action === 'entered') {
            this.audio.playBuildSelectTile();
          } else if (res.action === 'confirmed') {
            this.audio.playBuildEditConfirm(Boolean(res.isReset));
          }
          this.buildHudDirty = true;
          this.forceHudRefresh();
        }
      },
      onBuildCameraTogglePressed: () => {
        if (this.appPlayMode === 'build') {
          this.toggleBuildCameraView();
        }
      },
      onBuildWeaponPressed: (slot: 0 | 1 | 2) => {
        if (this.appPlayMode === 'build' && this.mode === 'playing') {
          if (this.buildDirector.selectWeaponSlot(slot)) {
            this.audio.playWeaponSwap();
          }
          this.buildHudDirty = true;
          this.forceHudRefresh();
        }
      },
      onBuildClearPressed: () => {
        if (this.appPlayMode === 'build' && this.mode === 'playing') {
          if (this.buildConfig.subMode === 'freebuild') {
            this.buildDirector.clearFreebuildArena();
            this.audio.playBuildDestroy();
            this.buildHudDirty = true;
            this.forceHudRefresh();
          } else {
            this.startOrRetry(this.activeDevice === 'mouse');
          }
        }
      },
    });

    this.applySettings(initialSettings);
    this.loadScenario(initialResolved);
    this.syncBodyState('title');
    this.arena.render();
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  public setHudRefs(refs: HudRefs | null): void {
    this.hudRefs = refs;
    this.resetDuelHudCache();
    this.forceHudRefresh();
  }

  public setModalOpen(open: boolean): void {
    this.input.setModalOpen(open);
  }

  public endDuelMatchEarly(): void {
    if (this.appPlayMode !== 'duel') return;
    if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'countdown') {
      this.finishDuelMatch();
    }
  }

  public endBuildMatchEarly(): void {
    if (this.appPlayMode !== 'build') return;
    if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'countdown') {
      this.finishBuildMatch();
    }
  }

  public toggleBuildCameraView(): void {
    const nextView: BuildCameraView = this.buildConfig.cameraView === 'tps' ? 'fps' : 'tps';
    this.buildConfig = {
      ...this.buildConfig,
      cameraView: nextView,
      keybinds: { ...this.buildConfig.keybinds },
    };
    this.buildDirector.updateConfig(this.buildConfig);
    this.buildDirector.currentCameraBackDist = nextView === 'tps' ? 2.4 : 0;
    this.callbacks.onBuildCameraViewChange?.(nextView);
    this.buildHudDirty = true;
    this.forceHudRefresh();
  }

  public clearFreebuildArena(): void {
    if (this.appPlayMode !== 'build') return;
    this.buildDirector.clearFreebuildArena();
    this.audio.playBuildDestroy();
    this.buildHudDirty = true;
    this.forceHudRefresh();
  }

  public setPlaylistProgress(progress: PlaylistProgressSnapshot | null): void {
    this.playlistProgress = progress;
  }

  private resetDuelHudCache(): void {
    this.duelHudDirty = true;
    this.lastDuelPScore = -1;
    this.lastDuelBScore = -1;
    this.lastDuelRoundLabel = '';
    this.lastDuelRoundSec = -1;
    this.lastDuelBotStatus = '';
    this.lastDuelBotShieldPct = -1;
    this.lastDuelShieldInt = -1;
    this.lastDuelHpInt = -1;
    this.lastDuelBat = -1;
    this.lastDuelSyr = -1;
    this.lastDuelActiveSlot = -1;
    this.lastDuelSlot0Ammo = -1;
    this.lastDuelSlot1Ammo = -1;
    this.lastDuelSlot0Name = '';
    this.lastDuelSlot1Name = '';
    this.lastDuelSlot0Scope = '';
    this.lastDuelSlot1Scope = '';
    this.lastDuelTotalCells = -1;
    this.lastDuelReloadVis = false;
    this.lastDuelHealVis = false;
    this.lastDuelSlideVis = false;
    this.lastDuelBannerVis = false;
    this.lastDuelHitArcVis = false;
    this.lastDuelCrackVis = false;
    this.lastDuelEnemyCrackVis = false;
  }

  public getMode(): GameStateMode {
    return this.mode;
  }

  public getActiveDevice(): ActiveInputDevice {
    return this.activeDevice;
  }

  public async loadCustomSound(
    kind: CustomSoundKind,
    dataUrl: string,
  ): Promise<{ ok: boolean; durationSec?: number; error?: string }> {
    return this.audio.loadCustomSound(kind, dataUrl);
  }

  public clearCustomSound(kind: CustomSoundKind): void {
    this.audio.clearCustomSound(kind);
  }

  public testCustomSound(kind: CustomSoundKind): void {
    this.audio.testCustomSound(kind);
  }

  public playTestBeep(): void {
    this.audio.playTestBeep();
  }

  public applySettings(next: AppSettings): void {
    const hitboxChanged = next.combat.hitboxOverride !== this.lastHitboxOverride;
    const distanceChanged = next.trainerDistancePreset !== this.lastTrainerDistancePreset;
    this.settings = next;
    this.lastHitboxOverride = next.combat.hitboxOverride;
    this.lastTrainerDistancePreset = next.trainerDistancePreset;

    this.audio.configure(next.audio);
    this.arena.updateVisualSettings(next.visual);
    this.combat.setShowTracers(next.combat.showTracers);
    this.effectiveWeapon = resolveEffectiveWeapon(this.resolved.weapon, next.combat);
    this.refreshDuelWeapons();

    this.input.configure({
      spikeProtectionEnabled: next.input.spikeProtectionEnabled,
      spikeThreshold: next.input.spikeThreshold,
      adsBehavior: next.adsBehavior,
      inputDeviceMode: next.pad.inputDeviceMode,
      swapTriggersBumpers: next.pad.swapTriggersBumpers,
      buttonLayout: next.pad.buttonLayout,
    });
    this.activeDevice = this.input.getActiveDevice();

    this.recomputeCameraMath();
    this.arena.camera.fov = this.isAds ? this.adsVfovDeg : this.hipVfovDeg;
    this.currentVfovDeg = this.arena.camera.fov;
    this.arena.camera.updateProjectionMatrix();

    if (hitboxChanged || (distanceChanged && this.appPlayMode === 'trainer')) {
      this.rebuildEntities();
    } else {
      for (let i = 0; i < this.entities.length; i++) {
        this.entities[i].updateColors(
          next.visual.targetBodyColor,
          next.visual.targetHeadColor,
          next.visual.showTargetHpBar,
        );
      }
    }

    if (this.mode === 'title') {
      this.remainingSec = next.durationSec;
    }

    this.forceHudRefresh();
  }

  private refreshDuelWeapons(): void {
    this.duelSlotWeapons = [
      resolveEffectiveWeapon(
        DUEL_WEAPONS[this.duelConfig.primaryWeaponId].profile,
        this.settings.combat,
      ),
      resolveEffectiveWeapon(
        DUEL_WEAPONS[this.duelConfig.secondaryWeaponId].profile,
        this.settings.combat,
      ),
    ];
  }

  public getPlayMode(): AppPlayMode {
    return this.appPlayMode;
  }

  public setPlayMode(
    nextMode: AppPlayMode,
    nextDuelConfig?: DuelConfig,
    nextBuildConfig?: BuildConfig,
  ): void {
    if (nextDuelConfig) {
      this.duelConfig = {
        ...nextDuelConfig,
        weaponScopes: { ...nextDuelConfig.weaponScopes },
      };
      this.duelDirector.updateConfig(this.duelConfig);
      this.refreshDuelWeapons();
    }
    if (nextBuildConfig) {
      this.buildConfig = {
        ...nextBuildConfig,
        keybinds: { ...nextBuildConfig.keybinds },
      };
      this.buildDirector.updateConfig(this.buildConfig);
      this.input.setBuildKeybinds(this.buildConfig.keybinds);
    }
    const changed = this.appPlayMode !== nextMode;
    this.appPlayMode = nextMode;
    if (nextMode === 'duel') {
      this.arena.setDuelMap(this.duelConfig.mapId);
    }
    this.arena.setDuelCoverVisible(nextMode === 'duel');
    this.buildRenderer.setVisible(nextMode === 'build');

    if (changed || nextMode === 'duel' || nextMode === 'build') {
      this.rebuildEntities();
      this.resetCameraAndCounters(this.mode === 'title');
      this.recomputeCameraMath();
      if (nextMode === 'build') {
        this.syncBuildBotPose(0.016);
        this.syncBuildRenderer(0.016);
      } else {
        this.syncEntityTransforms();
      }
      this.arena.scene.updateMatrixWorld(true);
      this.forceHudRefresh();
    }
  }

  public updateBuildConfig(next: BuildConfig): void {
    const subChanged = next.subMode !== this.buildConfig.subMode;
    const targetsChanged = next.freebuildTargets !== this.buildConfig.freebuildTargets;
    this.buildConfig = {
      ...next,
      keybinds: { ...next.keybinds },
    };
    this.buildDirector.updateConfig(this.buildConfig);
    this.input.setBuildKeybinds(this.buildConfig.keybinds);
    this.buildHudDirty = true;

    if (this.appPlayMode === 'build' && this.mode === 'title') {
      if (subChanged || targetsChanged) {
        this.buildDirector.resetMatch();
        this.rebuildEntities();
      }
      this.positionBuildTitlePreview();
      this.syncBuildBotPose(0.016);
      this.syncBuildRenderer(0.016);
      this.arena.scene.updateMatrixWorld(true);
    }
    this.forceHudRefresh();
  }

  public updateDuelConfig(next: DuelConfig): void {
    const mapChanged = next.mapId !== this.duelConfig.mapId;
    this.duelConfig = {
      ...next,
      weaponScopes: { ...next.weaponScopes },
    };
    this.duelDirector.updateConfig(this.duelConfig);
    if (mapChanged || this.appPlayMode === 'duel') {
      this.arena.setDuelMap(this.duelConfig.mapId);
    }
    this.refreshDuelWeapons();
    this.recomputeCameraMath();
    if (this.appPlayMode === 'duel' && this.mode === 'title') {
      this.duelDirector.resetMatch();
      const map = this.duelDirector.activeMap;
      this.playerX = map.bounds.titlePreviewX;
      this.playerZ = map.bounds.titlePreviewZ;
      this.arena.camera.position.set(
        map.bounds.titlePreviewX,
        map.bounds.titlePreviewY,
        map.bounds.titlePreviewZ,
      );
      this.syncDuelBotPose(0.016);
      this.arena.scene.updateMatrixWorld(true);
      this.forceHudRefresh();
    } else {
      this.forceHudRefresh();
    }
  }

  public getEffectiveScope(): ScopeId {
    if (this.appPlayMode === 'duel') {
      const slot = this.duelDirector.getActiveSlot();
      return this.duelConfig.weaponScopes[slot.weaponId] ?? this.settings.activeScope;
    }
    if (this.appPlayMode === 'build') {
      return '1x';
    }
    return this.settings.weaponScopes[this.resolved.weapon.id] ?? this.settings.activeScope;
  }

  private recomputeCameraMath(): void {
    const clScale = resolveClFovScale(this.settings);
    const hip = computeHipFov(clScale);
    const activeScope = this.getEffectiveScope();
    const mult = getPerOpticMultiplier(this.settings, activeScope);
    const ads = computeAdsSpec(this.settings.hipSens, clScale, activeScope, mult);

    this.hipVfovDeg = hip.vfovDeg;
    this.adsVfovDeg = ads.adsVfovDeg;
    this.effectiveAdsSens = ads.effectiveAdsSens;
  }

  private clearEntities(): void {
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      this.arena.botsGroup.remove(e.root);
      this.arena.botsGroup.remove(e.shadowDisc);
      e.dispose();
    }
    this.entities = [];
    this.hitMeshes = [];
  }

  private rebuildEntities(): void {
    this.clearEntities();

    const shadowTex = this.arena.getShadowTexture();

    if (this.appPlayMode === 'duel' || this.appPlayMode === 'build') {
      const showBuildBot =
        this.appPlayMode === 'duel' ||
        this.buildConfig.subMode === 'boxfight' ||
        this.buildConfig.freebuildTargets;
      if (showBuildBot) {
        const char =
          PRESET_CHARACTERS.find((c) => c.id === 'char_human_med_200') ?? PRESET_CHARACTERS[1];
        const dodge = PRESET_DODGES[0];
        const entity = new TargetEntity({
          id: 0,
          character: char,
          dodge,
          bounds: {
            minDistance: 4,
            maxDistance: 22,
            lateralBound: 11,
            minHeight: 0,
            maxHeight: 0,
          },
          totalCount: 1,
          hitboxOverride:
            this.settings.combat.hitboxOverride === 'scenario'
              ? 'humanoid_medium'
              : this.settings.combat.hitboxOverride,
          bodyColorHex: this.settings.visual.targetBodyColor,
          headColorHex: this.settings.visual.targetHeadColor,
          showHpBar: true,
          shadowTexture: shadowTex,
        });
        this.arena.botsGroup.add(entity.root);
        this.arena.botsGroup.add(entity.shadowDisc);
        this.entities.push(entity);
        for (let j = 0; j < entity.hitMeshes.length; j++) {
          this.hitMeshes.push(entity.hitMeshes[j]);
        }
      }
      if (this.appPlayMode === 'duel') {
        this.syncDuelBotPose(0.016);
      } else {
        this.syncBuildBotPose(0.016);
      }
      this.arena.scene.updateMatrixWorld(true);
      return;
    }

    const { scenario, character, dodge } = this.resolved;
    const count = Math.max(1, Math.min(12, scenario.bot.count));
    const effectiveBounds = resolveTrainerSpawnBounds(
      scenario.bot.spawnBounds,
      this.settings.trainerDistancePreset,
    );

    for (let i = 0; i < count; i++) {
      const entity = new TargetEntity({
        id: i,
        character,
        dodge,
        bounds: effectiveBounds,
        totalCount: count,
        hitboxOverride: this.settings.combat.hitboxOverride,
        bodyColorHex: this.settings.visual.targetBodyColor,
        headColorHex: this.settings.visual.targetHeadColor,
        showHpBar: this.settings.visual.showTargetHpBar,
        shadowTexture: shadowTex,
        onDirectionChange: (newDirSign) => {
          if (this.mode === 'playing') {
            this.telemetry.recordTargetReversal(this.elapsedPlaySec, newDirSign);
          }
        },
      });
      this.arena.botsGroup.add(entity.root);
      this.arena.botsGroup.add(entity.shadowDisc);
      this.entities.push(entity);
      for (let j = 0; j < entity.hitMeshes.length; j++) {
        this.hitMeshes.push(entity.hitMeshes[j]);
      }
    }

    this.syncEntityTransforms();
    this.arena.scene.updateMatrixWorld(true);
  }

  public loadScenario(resolved: ResolvedScenario): void {
    this.resolved = resolved;
    this.effectiveWeapon = resolveEffectiveWeapon(resolved.weapon, this.settings.combat);
    this.rebuildEntities();
    this.resetCameraAndCounters();
    this.recomputeCameraMath();
    this.syncEntityTransforms();
    this.arena.scene.updateMatrixWorld(true);
    this.forceHudRefresh();
  }

  /**
   * Zero-downtime switch & immediate start (used by Playlist continuous runs).
   */
  public loadAndStartScenario(
    resolved: ResolvedScenario,
    playlistProgress: PlaylistProgressSnapshot | null,
    requestLock = true,
  ): void {
    this.playlistProgress = playlistProgress;
    this.resolved = resolved;
    this.effectiveWeapon = resolveEffectiveWeapon(resolved.weapon, this.settings.combat);
    this.rebuildEntities();
    this.recomputeCameraMath();
    this.startOrRetry(requestLock);
  }

  private positionBuildTitlePreview(): void {
    if (this.buildConfig.subMode === 'boxfight') {
      this.arena.camera.position.set(4.2, 4.4, -3.2);
      this.arena.camera.rotation.order = 'YXZ';
      this.arena.camera.rotation.set(degToRad(-16), degToRad(24), 0);
    } else {
      this.arena.camera.position.set(3.2, 4.2, 2.2);
      this.arena.camera.rotation.order = 'YXZ';
      this.arena.camera.rotation.set(degToRad(-14), degToRad(18), 0);
    }
  }

  private resetCameraAndCounters(forTitlePreview = false): void {
    const isDuel = this.appPlayMode === 'duel';
    const isBuild = this.appPlayMode === 'build';

    if (isDuel) {
      this.duelDirector.updateConfig(this.duelConfig);
      this.duelDirector.resetMatch();
      this.refreshDuelWeapons();
      this.combat.resetSession(this.duelSlotWeapons[0]);
    } else if (isBuild) {
      this.buildDirector.updateConfig(this.buildConfig);
      this.buildDirector.resetMatch();
      this.combat.clearProjectiles();
    } else {
      this.combat.resetSession(this.effectiveWeapon);
    }

    const pm = this.duelDirector.playerMove;
    const mapBounds = this.duelDirector.activeMap.bounds;
    const bm = this.buildDirector.playerMove;
    this.playerX = isBuild
      ? bm.x
      : isDuel
        ? forTitlePreview
          ? mapBounds.titlePreviewX
          : pm.x
        : 0;
    this.playerY = isBuild ? bm.y : 0;
    this.playerZ = isBuild
      ? bm.z
      : isDuel
        ? forTitlePreview
          ? mapBounds.titlePreviewZ
          : pm.z
        : 0;
    this.prevCamX = this.playerX;
    this.prevCamY = STANDING_EYE_HEIGHT;
    this.prevCamZ = this.playerZ;
    this.playerVx = 0;
    this.playerVy = 0;
    this.playerVz = 0;
    this.playerAirborne = false;
    this.playerCrouchBlend = 0;

    this.yawDeg = 0;
    this.pitchDeg = 0;
    this.prevFrameYawDeg = 0;
    this.prevFramePitchDeg = 0;
    this.currentAbsYawDegPerSec = 0;
    this.smoothYawSpeedDegPerSec = 0;
    this.isAds = false;
    this.adsBlend = 0;
    this.alcController.reset();
    this.telemetry.reset(this.settings.durationSec);
    this.lastAaEngaged = false;
    this.lastAaRotational = false;
    this.lastAaSlowdown = 1.0;
    this.recomputeCameraMath();
    this.currentVfovDeg = this.hipVfovDeg;
    this.arena.camera.fov = this.hipVfovDeg;

    if (isBuild && forTitlePreview) {
      this.positionBuildTitlePreview();
    } else if (isBuild) {
      const pose = computeBuildCameraPose({
        playerX: bm.x,
        playerY: bm.y,
        playerZ: bm.z,
        eyeY: bm.eyeY,
        yawDeg: 0,
        pitchDeg: 0,
        cameraView: this.buildConfig.cameraView,
        adsBlend: 0,
        prevBackDist: this.buildConfig.cameraView === 'tps' ? 2.75 : 0,
        dt: 0.016,
        grid: this.buildDirector.grid,
      });
      this.lastBuildPose = pose;
      this.arena.camera.position.set(pose.camX, pose.camY, pose.camZ);
      this.arena.camera.rotation.order = 'YXZ';
      this.arena.camera.rotation.set(0, 0, 0);
    } else {
      this.arena.camera.position.set(
        this.playerX,
        forTitlePreview && isDuel ? mapBounds.titlePreviewY : STANDING_EYE_HEIGHT,
        this.playerZ,
      );
      this.arena.camera.rotation.order = 'YXZ';
      this.arena.camera.rotation.set(0, 0, 0);
    }
    this.arena.camera.updateProjectionMatrix();

    this.remainingSec = this.settings.durationSec;
    this.elapsedPlaySec = 0;
    this.fireCooldownSec = 0;
    this.score = 0;
    this.kills = 0;
    this.shots = 0;
    this.hits = 0;
    this.headshots = 0;
    this.totalDamage = 0;
    this.ttkSamplesSec = [];
    this.hitmarkerTimerSec = 0;
    this.lastCrosshairState = 'normal';
    this.sessionFpsSum = 0;
    this.sessionFpsCount = 0;
    this.lastTimerDisplayed = -1;
    this.buildHudDirty = true;
    this.resetDuelHudCache();
  }

  public startOrRetry(requestLock = true): void {
    const isDuel = this.appPlayMode === 'duel';
    const isBuild = this.appPlayMode === 'build';
    const shouldLock =
      requestLock &&
      this.settings.pad.inputDeviceMode !== 'pad' &&
      this.activeDevice !== 'pad';

    this.audio.unlock();
    this.input.resetSessionInput();
    this.input.setBuildKeybinds(this.buildConfig.keybinds);
    this.resetCameraAndCounters();

    if (isDuel) {
      this.syncDuelBotPose(0.016);
    } else if (isBuild) {
      this.syncBuildBotPose(0.016);
      this.syncBuildRenderer(0.016);
    } else {
      for (let i = 0; i < this.entities.length; i++) {
        this.entities[i].spawn(true);
      }
      this.syncEntityTransforms();
    }
    this.arena.scene.updateMatrixWorld(true);

    // Freebuild starts immediately with 0 countdown for instant snappy building!
    const effectiveCountdown =
      isBuild && this.buildConfig.subMode === 'freebuild' ? 0 : this.settings.countdownSec;

    if (effectiveCountdown > 0) {
      this.countdownRemainingSec = effectiveCountdown;
      this.lastCountdownInt = effectiveCountdown + 1;
      this.setMode('countdown');
      this.input.setModeFlags(true, true, isDuel, isBuild);
    } else {
      this.countdownRemainingSec = 0;
      this.setMode('playing');
      this.input.setModeFlags(true, true, isDuel, isBuild);
    }

    if (shouldLock) {
      this.arena.canvas.focus();
      this.input.requestPointerLock();
    }

    this.forceHudRefresh();
  }

  public resume(): void {
    if (this.mode !== 'paused') return;
    const isDuel = this.appPlayMode === 'duel';
    const isBuild = this.appPlayMode === 'build';
    const shouldLock =
      this.settings.pad.inputDeviceMode !== 'pad' &&
      this.activeDevice !== 'pad';
    this.audio.unlock();
    this.input.clearHeldInputs();
    this.setMode(this.countdownRemainingSec > 0 ? 'countdown' : 'playing');
    this.input.setModeFlags(true, true, isDuel, isBuild);
    if (shouldLock) {
      this.arena.canvas.focus();
      this.input.requestPointerLock();
    }
    this.forceHudRefresh();
  }

  public pause(): void {
    if (this.mode !== 'playing' && this.mode !== 'countdown') return;
    this.setMode('paused');
    this.input.setModeFlags(false, true, this.appPlayMode === 'duel', this.appPlayMode === 'build');
    this.input.exitPointerLock();
    this.forceHudRefresh();
  }

  public returnToTitle(): void {
    const isDuel = this.appPlayMode === 'duel';
    const isBuild = this.appPlayMode === 'build';
    this.setMode('title');
    this.input.setModeFlags(false, false, isDuel, isBuild);
    this.input.exitPointerLock();
    this.resetCameraAndCounters(true);
    if (isDuel) {
      this.syncDuelBotPose(0.016);
    } else if (isBuild) {
      this.syncBuildBotPose(0.016);
      this.syncBuildRenderer(0.016);
    } else {
      for (let i = 0; i < this.entities.length; i++) {
        this.entities[i].spawn(true);
      }
      this.syncEntityTransforms();
    }
    this.forceHudRefresh();
  }

  private setMode(next: GameStateMode): void {
    this.mode = next;
    this.syncBodyState(next);
    this.callbacks.onStateChange(next);
  }

  private syncBodyState(mode: GameStateMode): void {
    if (mode === 'result') {
      document.body.dataset.state = 'gameover';
    } else if (mode === 'countdown') {
      document.body.dataset.state = 'playing';
    } else {
      document.body.dataset.state = mode;
    }
  }

  private finishSession(): void {
    this.combat.clearProjectiles();
    this.setMode('result');
    this.input.setModeFlags(false, true, false);
    this.input.exitPointerLock();

    const clScale = resolveClFovScale(this.settings);
    const hip = computeHipFov(clScale);
    const accuracyPct = this.shots > 0 ? (this.hits / this.shots) * 100 : 0;
    const headshotRatePct = this.hits > 0 ? (this.headshots / this.hits) * 100 : 0;
    const avgTtkSec =
      this.ttkSamplesSec.length > 0
        ? this.ttkSamplesSec.reduce((a, b) => a + b, 0) / this.ttkSamplesSec.length
        : null;
    const avgFps =
      this.sessionFpsCount > 0
        ? Math.round(this.sessionFpsSum / this.sessionFpsCount)
        : Math.round(this.lastFps);
    const smoothingStats = this.combat.getSmoothingStats();
    const hitboxLabel = this.entities[0]?.dimensions.label ?? '';
    const eDpi = computeEdpi(this.settings.dpi, this.settings.hipSens);
    const cmPer360 = computeCmPer360(this.settings.dpi, this.settings.hipSens);
    const alcPresetLabel =
      this.activeDevice === 'pad'
        ? this.settings.pad.alcPresetId === 'custom_alc'
          ? `custom_alc_c${Math.round(this.settings.pad.alcV3.responseCurve)}`
          : this.settings.pad.alcPresetId
        : 'none';
    const aaStrengthUsed = this.activeDevice === 'pad' ? this.settings.pad.aaStrength : 0;

    const telemetry = this.telemetry.finalize({
      durationSec: this.settings.durationSec,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      accuracyPct,
      magSize: this.effectiveWeapon.magSize,
    });

    const timestampIso = new Date().toISOString();
    const recordId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const historyRecord: SessionHistoryRecord = {
      id: recordId,
      timestampIso,
      scenarioId: this.resolved.scenario.id,
      scenarioName: this.resolved.scenario.name,
      category: this.resolved.scenario.category,
      durationSec: this.settings.durationSec,
      inputDevice: this.activeDevice,
      dpi: this.settings.dpi,
      hipSens: this.settings.hipSens,
      edpi: eDpi,
      cmPer360,
      clFovScale: clScale,
      vfovDeg: hip.vfovDeg,
      scope: this.getEffectiveScope(),
      aaStrength: aaStrengthUsed,
      alcPreset: alcPresetLabel,
      score: Math.round(this.score),
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      headshots: this.headshots,
      totalDamage: Math.round(this.totalDamage),
      accuracyPct,
      hsRatePct: headshotRatePct,
      avgFps,
      ballisticsType: this.effectiveWeapon.ballisticsType,
      recoilEnabled: this.effectiveWeapon.recoilEnabled,
      smoothingActivePct: smoothingStats.activePct,
      hitboxLabel,
      telemetry,
    };

    const saved = saveSessionRecord(historyRecord);

    if (this.settings.autoExportCsv) {
      const csv = buildHistoryCsv([saved.record]);
      const safeName = this.resolved.scenario.id.replace(/[^a-zA-Z0-9_-]/g, '_');
      const stamp = timestampIso.replace(/[:.]/g, '-').slice(0, 19);
      downloadCsvFile(csv, `apex_aim_${safeName}_${stamp}.csv`);
    }

    this.callbacks.onResult({
      recordId,
      timestampIso,
      scenarioId: this.resolved.scenario.id,
      scenarioName: this.resolved.scenario.name,
      category: this.resolved.scenario.category,
      durationSec: this.settings.durationSec,
      score: Math.round(this.score),
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      headshots: this.headshots,
      totalDamage: Math.round(this.totalDamage),
      accuracyPct,
      headshotRatePct,
      avgTtkSec: telemetry.avgTtkSec ?? avgTtkSec,
      avgFps,
      dpi: this.settings.dpi,
      hipSens: this.settings.hipSens,
      eDpi,
      cmPer360,
      vfovDeg: hip.vfovDeg,
      hfov169Deg: hip.hfov169Deg,
      clFovScale: clScale,
      activeScope: this.getEffectiveScope(),
      effectiveAdsSens: this.effectiveAdsSens,
      inputDevice: this.activeDevice,
      aaStrength: aaStrengthUsed,
      alcPreset: alcPresetLabel,
      padSummary:
        this.activeDevice === 'pad'
          ? `${
              this.settings.pad.alcPresetId === 'custom_alc'
                ? `ALC 曲線${Math.round(this.settings.pad.alcV3.responseCurve)}`
                : ALC_PRESETS[this.settings.pad.alcPresetId].label
            } · AA ${this.settings.pad.aaStrength.toFixed(2)}`
          : null,
      ballisticsType: this.effectiveWeapon.ballisticsType,
      recoilEnabled: this.effectiveWeapon.recoilEnabled,
      smoothingEnabled: this.effectiveWeapon.smoothingEnabled,
      smoothingActivePct: smoothingStats.activePct,
      hitboxLabel,
      playlistProgress: this.playlistProgress ? { ...this.playlistProgress } : null,
      isPersonalBest: saved.isPersonalBest,
      telemetry,
    });
    this.forceHudRefresh();
  }

  private finishDuelMatch(): void {
    this.combat.clearProjectiles();
    this.setMode('result');
    this.input.setModeFlags(false, true, true);
    this.input.exitPointerLock();

    const d = this.duelDirector;
    const clScale = resolveClFovScale(this.settings);
    const hip = computeHipFov(clScale);
    const eDpi = computeEdpi(this.settings.dpi, this.settings.hipSens);
    const cmPer360 = computeCmPer360(this.settings.dpi, this.settings.hipSens);
    const avgFps =
      this.sessionFpsCount > 0
        ? Math.round(this.sessionFpsSum / this.sessionFpsCount)
        : Math.round(this.lastFps);
    const accuracyPct = d.matchShots > 0 ? (d.matchHits / d.matchShots) * 100 : 0;
    const headshotRatePct = d.matchHits > 0 ? (d.matchHeadshots / d.matchHits) * 100 : 0;
    const avgRoundSec =
      d.completedRoundsCount > 0 ? d.completedRoundSecSum / d.completedRoundsCount : 0;

    const activeMap = getDuelMap(d.config.mapId);
    this.callbacks.onDuelResult?.({
      won: d.playerRounds >= d.botRounds,
      mapId: activeMap.id,
      mapName: activeMap.name,
      playerRounds: d.playerRounds,
      botRounds: d.botRounds,
      totalRounds: d.completedRoundsCount,
      roundsToWin: DUEL_FORMAT_ROUNDS_TO_WIN[d.config.format],
      totalDamageDealt: Math.round(d.totalDamageDealt),
      totalDamageTaken: Math.round(d.totalDamageTaken),
      shieldCracks: d.shieldCracks,
      batteriesUsed: d.batteriesUsed,
      syringesUsed: d.syringesUsed,
      shots: d.matchShots,
      hits: d.matchHits,
      headshots: d.matchHeadshots,
      accuracyPct,
      headshotRatePct,
      avgRoundSec,
      difficulty: d.config.difficulty,
      armorTier: d.config.armorTier,
      primaryWeaponName: DUEL_WEAPONS[d.config.primaryWeaponId].shortName,
      secondaryWeaponName: DUEL_WEAPONS[d.config.secondaryWeaponId].shortName,
      inputDevice: this.activeDevice,
      eDpi,
      cmPer360,
      vfovDeg: hip.vfovDeg,
      padSummary:
        this.activeDevice === 'pad'
          ? `${
              this.settings.pad.alcPresetId === 'custom_alc'
                ? `ALC 曲線${Math.round(this.settings.pad.alcV3.responseCurve)}`
                : ALC_PRESETS[this.settings.pad.alcPresetId].label
            } · AA ${this.settings.pad.aaStrength.toFixed(2)}`
          : null,
      avgFps,
    });
    this.forceHudRefresh();
  }

  private finishBuildMatch(): void {
    this.combat.clearProjectiles();
    this.setMode('result');
    this.input.setModeFlags(false, true, false, true);
    this.input.exitPointerLock();

    const b = this.buildDirector;
    const avgFps =
      this.sessionFpsCount > 0
        ? Math.round(this.sessionFpsSum / this.sessionFpsCount)
        : Math.round(this.lastFps);
    const accuracyPct = b.matchShots > 0 ? (b.matchHits / b.matchShots) * 100 : 0;
    const headshotRatePct = b.matchHits > 0 ? (b.matchHeadshots / b.matchHits) * 100 : 0;

    this.callbacks.onBuildResult?.({
      subMode: b.config.subMode,
      won: b.playerRounds >= b.botRounds,
      playerRounds: b.playerRounds,
      botRounds: b.botRounds,
      totalRounds: b.completedRoundsCount,
      roundsToWin: DUEL_FORMAT_ROUNDS_TO_WIN[b.config.format],
      totalDamageDealt: Math.round(b.totalDamageDealt),
      totalDamageTaken: Math.round(b.totalDamageTaken),
      piecesPlaced: b.piecesPlaced,
      editsCompleted: b.editsCompleted,
      avgEditMs: b.getAvgEditMs(),
      wallsBroken: b.wallsBroken,
      shots: b.matchShots,
      hits: b.matchHits,
      headshots: b.matchHeadshots,
      accuracyPct,
      headshotRatePct,
      difficulty: b.config.difficulty,
      cameraView: b.config.cameraView,
      inputDevice: this.activeDevice,
      avgFps,
    });
    this.forceHudRefresh();
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;

    if (this.arena.isSoftwareGl) {
      this.useTimeoutId = true;
      const gl = this.arena.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        let polls = 0;
        const poll = () => {
          if (this.disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          polls += 1;
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED && polls < 12) {
            this.frameId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(() => this.tick(), 80);
          }
        };
        this.frameId = window.setTimeout(poll, 8);
      } else {
        this.frameId = window.setTimeout(() => this.tick(), 80);
      }
    } else {
      this.useTimeoutId = false;
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private solveTwoLayerAimAssist(): TwoLayerAimAssistOutput {
    const pad = this.settings.pad;
    if (this.activeDevice !== 'pad' || pad.aaStrength <= 0 || this.entities.length === 0) {
      _aaOut.engaged = false;
      _aaOut.rotationalActive = false;
      _aaOut.bubbleProximity = 0;
      _aaOut.slowdownFactor = 1.0;
      _aaOut.assistYawDeg = 0;
      _aaOut.assistPitchDeg = 0;
      return _aaOut;
    }

    const cam = this.arena.camera;
    const camPos = cam.position;
    cam.getWorldDirection(_camForward);

    let bestErrDeg = Infinity;
    let bestBubbleDeg = 0;
    let bestDist = Infinity;
    let bestBot: TargetEntity | null = null;

    for (let i = 0; i < this.entities.length; i++) {
      const b = this.entities[i];
      const offsetY = b.dimensions.aimCenterOffsetY * (1 - 0.25 * b.crouchBlend);
      _toTarget.set(b.x - camPos.x, b.y + offsetY - camPos.y, b.z - camPos.z);
      const dist = _toTarget.length();
      if (dist < 0.5 || dist > pad.aaMaxDistance) continue;
      _toTarget.divideScalar(dist);

      const dot = clamp(_camForward.dot(_toTarget), -1, 1);
      const errDeg = radToDeg(Math.acos(dot));

      const bodyAngularHalfDeg = radToDeg(
        Math.atan((b.dimensions.bodyRadius * pad.aaBubbleScale) / dist),
      );
      const bubbleDeg = clamp(bodyAngularHalfDeg + 2.2, 3.2, 13.5);

      if (errDeg < bubbleDeg && errDeg < bestErrDeg) {
        // In 1v1 Cover Duel mode, never let Aim Assist pull through solid cover walls
        if (
          this.appPlayMode === 'duel' &&
          !hasLineOfSight(
            camPos.x,
            camPos.y,
            camPos.z,
            b.x,
            b.y + offsetY,
            b.z,
            this.duelDirector.activeMap.covers,
          )
        ) {
          continue;
        }
        bestErrDeg = errDeg;
        bestBubbleDeg = bubbleDeg;
        bestDist = dist;
        bestBot = b;
      }
    }

    if (!bestBot) {
      _aaOut.engaged = false;
      _aaOut.rotationalActive = false;
      _aaOut.bubbleProximity = 0;
      _aaOut.slowdownFactor = 1.0;
      _aaOut.assistYawDeg = 0;
      _aaOut.assistPitchDeg = 0;
      return _aaOut;
    }

    const offsetY = bestBot.dimensions.aimCenterOffsetY * (1 - 0.25 * bestBot.crouchBlend);
    const rel = computeRelativeTargetAngularDelta({
      prevCamX: this.prevCamX,
      prevCamY: this.prevCamY,
      prevCamZ: this.prevCamZ,
      currCamX: camPos.x,
      currCamY: camPos.y,
      currCamZ: camPos.z,
      prevTargetX: bestBot.prevX,
      prevTargetY: bestBot.prevY + offsetY,
      prevTargetZ: bestBot.prevZ,
      currTargetX: bestBot.x,
      currTargetY: bestBot.y + offsetY,
      currTargetZ: bestBot.z,
    });

    return computeTwoLayerAimAssist(
      {
        isPadActive: true,
        aaStrength: pad.aaStrength,
        angularErrorDeg: bestErrDeg,
        bubbleAngleDeg: bestBubbleDeg,
        targetDistanceMeters: bestDist,
        maxDistanceMeters: pad.aaMaxDistance,
        targetDeltaYawDeg: rel.deltaYawDeg,
        targetDeltaPitchDeg: rel.deltaPitchDeg,
        leftStickMag: _padSnap.leftMag,
        rightStickMag: _padSnap.rightRawMag,
        alwaysOnTest: pad.aaAlwaysOnTest,
      },
      _aaOut,
    );
  }

  /**
   * STRICT 7-STAGE FRAME ORDER:
   * 1. Input reflection (Mouse / Gamepad / WASD + Space + Ctrl/C)
   * 2. Player movement update (strafe, arena bounds, jump, crouch)
   * 3. Camera rotation & ADS FOV update (+ PAD curves + AA)
   * 4. TargetEntity dodge & crouch animation update
   * 5. scene.updateMatrixWorld(true)
   * 6. Combat (hitscan / pooled projectile advance & segment raycast)
   * 7. Render
   */
  private tick(): void {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDt = Math.max(0.0001, (nowMs - this.lastTimeMs) / 1000);
    this.lastTimeMs = nowMs;
    const dt = Math.min(rawDt, 0.05);

    const frameMs = rawDt * 1000;
    this.lastFrameMs = frameMs;
    this.frameTimesMs[this.frameTimeCursor] = frameMs;
    this.frameTimeCursor = (this.frameTimeCursor + 1) % this.frameTimesMs.length;
    if (this.frameTimeCount < this.frameTimesMs.length) {
      this.frameTimeCount += 1;
    }
    this.fpsAccumSec += rawDt;
    this.fpsSamples += 1;
    if (this.fpsAccumSec >= 0.25) {
      this.lastFps = this.fpsSamples / this.fpsAccumSec;
      if (this.mode === 'playing') {
        this.sessionFpsSum += this.lastFps;
        this.sessionFpsCount += 1;
      }
      this.fpsAccumSec = 0;
      this.fpsSamples = 0;
    }

    // ------------------------------------------------------------
    // 1. INPUT REFLECTION
    // ------------------------------------------------------------
    this.input.consumeMouseDelta(_mouseDelta);
    this.input.pollGamepad(_padSnap);
    this.input.getMoveInput(_moveSnap);

    const isDuel = this.appPlayMode === 'duel';
    const isBuild = this.appPlayMode === 'build';
    const activeWeapon = isDuel
      ? this.duelSlotWeapons[this.duelDirector.activeSlot]
      : this.effectiveWeapon;

    const isPadActive = this.activeDevice === 'pad';
    const buildLeftHeld = isPadActive ? _padSnap.shootHeld : this.input.isFiringHeld();
    const buildLeftJustPressed = isBuild
      ? isPadActive
        ? _padSnap.shootJustPressed
        : this.input.consumeJustFired()
      : false;
    const buildLeftJustReleased = isBuild ? this.input.consumeLeftJustReleased() : false;
    const buildRightJustPressed = isBuild ? this.input.consumeRightJustPressed() : false;

    const wantsAds =
      this.mode === 'playing' &&
      (!isDuel || this.duelDirector.phase === 'active') &&
      (!isBuild || (this.buildDirector.phase === 'active' && this.buildDirector.toolMode === 'weapon')) &&
      (isPadActive ? _padSnap.adsActive : this.input.isAdsActive());
    const wantsFire =
      !isBuild &&
      this.mode === 'playing' &&
      (!isDuel || this.duelDirector.phase === 'active') &&
      (activeWeapon.fireMode === 'auto'
        ? isPadActive
          ? _padSnap.shootHeld
          : this.input.isFiringHeld()
        : isPadActive
          ? _padSnap.shootJustPressed
          : this.input.consumeJustFired());

    if (!isBuild && activeWeapon.fireMode === 'auto') {
      this.input.consumeJustFired();
    }

    // Cancel player heal immediately on fire or ADS (authentic Apex rule)
    if (isDuel && (wantsFire || wantsAds) && this.duelDirector.playerVitals.activeHeal) {
      this.duelDirector.cancelPlayerHeal();
    }

    // ------------------------------------------------------------
    // 2. PLAYER MOVEMENT UPDATE (with analog left stick deadzone)
    // ------------------------------------------------------------
    this.prevCamX = this.arena.camera.position.x;
    this.prevCamY = this.arena.camera.position.y;
    this.prevCamZ = this.arena.camera.position.z;

    let camRollRad = 0;

    if (isBuild) {
      if (this.mode === 'playing' && this.buildDirector.phase === 'active') {
        let ix = _moveSnap.right;
        let iz = _moveSnap.forward;
        if (isPadActive) {
          const ls = normalizeLeftStick(ix, iz, this.settings.pad.leftStickDeadzone);
          ix = ls.x;
          iz = ls.y;
        }
        stepBuildPlayerMovement({
          state: this.buildDirector.playerMove,
          grid: this.buildDirector.grid,
          dt,
          yawDeg: this.yawDeg,
          forward: iz,
          right: ix,
          jumpJustPressed: _moveSnap.jumpJustPressed,
          crouchHeld: _moveSnap.crouchHeld,
          sprintHeld: _moveSnap.sprintHeld,
          isAds: wantsAds,
        });
        const bm = this.buildDirector.playerMove;
        this.playerX = bm.x;
        this.playerY = bm.y;
        this.playerZ = bm.z;
        this.playerVx = bm.vx;
        this.playerVz = bm.vz;
      } else if (this.mode === 'title') {
        this.positionBuildTitlePreview();
      }
    } else if (isDuel) {
      if (this.mode === 'playing' && this.duelDirector.phase === 'active') {
        let ix = _moveSnap.right;
        let iz = _moveSnap.forward;
        if (isPadActive) {
          const ls = normalizeLeftStick(ix, iz, this.settings.pad.leftStickDeadzone);
          ix = ls.x;
          iz = ls.y;
        }
        const activeMap = this.duelDirector.activeMap;
        const moveRes = stepDuelPlayerMovement({
          state: this.duelDirector.playerMove,
          dt,
          yawDeg: this.yawDeg,
          forward: iz,
          right: ix,
          crouchHeld: _moveSnap.crouchHeld,
          jumpJustPressed: _moveSnap.jumpJustPressed,
          sprintHeld: _moveSnap.sprintHeld,
          autoSprint: this.duelConfig.autoSprint,
          isAds: wantsAds,
          isHealing: this.duelDirector.playerVitals.activeHeal !== null,
          isFiring: wantsFire,
          botX: this.duelDirector.botX,
          botZ: this.duelDirector.botZ,
          covers: activeMap.covers,
          bounds: activeMap.bounds,
        });
        if (moveRes.slideStarted) {
          this.audio.playSlide();
        }
        const pm = this.duelDirector.playerMove;
        this.playerX = pm.x;
        this.playerY = pm.y;
        this.playerZ = pm.z;
        this.playerVx = pm.vx;
        this.playerVz = pm.vz;
        this.arena.camera.position.set(pm.x, pm.eyeY, pm.z);
        camRollRad = degToRad(pm.cameraRollDeg);
      } else if (this.mode === 'title') {
        const mb = this.duelDirector.activeMap.bounds;
        this.arena.camera.position.set(
          mb.titlePreviewX,
          mb.titlePreviewY,
          mb.titlePreviewZ,
        );
      } else {
        const pm = this.duelDirector.playerMove;
        this.arena.camera.position.set(pm.x, pm.eyeY, pm.z);
      }
    } else if (
      (this.mode === 'playing' || this.mode === 'countdown') &&
      this.resolved.scenario.allowPlayerMove
    ) {
      const baseSpeed = this.resolved.scenario.playerMoveSpeed || 5.5;
      const moveSpeed = baseSpeed * (_moveSnap.crouchHeld ? 0.56 : 1.0) * (wantsAds ? 0.78 : 1.0);

      let ix = _moveSnap.right;
      let iz = _moveSnap.forward;
      if (isPadActive) {
        const ls = normalizeLeftStick(ix, iz, this.settings.pad.leftStickDeadzone);
        ix = ls.x;
        iz = ls.y;
      } else {
        const len = Math.hypot(ix, iz);
        if (len > 1) {
          ix /= len;
          iz /= len;
        }
      }

      const yawRad = degToRad(this.yawDeg);
      const fwdX = -Math.sin(yawRad);
      const fwdZ = -Math.cos(yawRad);
      const rightX = Math.cos(yawRad);
      const rightZ = -Math.sin(yawRad);

      const desiredVx = (rightX * ix + fwdX * iz) * moveSpeed;
      const desiredVz = (rightZ * ix + fwdZ * iz) * moveSpeed;
      const accel = this.playerAirborne ? 12 : 42;
      const kMove = 1 - Math.exp(-accel * dt);
      this.playerVx += (desiredVx - this.playerVx) * kMove;
      this.playerVz += (desiredVz - this.playerVz) * kMove;

      const effBounds = resolveTrainerSpawnBounds(
        this.resolved.scenario.bot.spawnBounds,
        this.settings.trainerDistancePreset,
      );
      const dynamicMinZ = Math.max(
        PLAYER_MIN_Z,
        -(effBounds.minDistance - MIN_PLAYER_BOT_CLEARANCE_Z),
      );
      this.playerX = clamp(this.playerX + this.playerVx * dt, -PLAYER_BOUNDS_X, PLAYER_BOUNDS_X);
      this.playerZ = clamp(this.playerZ + this.playerVz * dt, Math.min(0, dynamicMinZ), PLAYER_MAX_Z);

      if (_moveSnap.jumpJustPressed && !this.playerAirborne) {
        this.playerVy = PLAYER_JUMP_VELOCITY;
        this.playerAirborne = true;
      }
      if (this.playerAirborne) {
        this.playerY += this.playerVy * dt;
        this.playerVy -= PLAYER_GRAVITY * dt;
        if (this.playerY <= 0) {
          this.playerY = 0;
          this.playerVy = 0;
          this.playerAirborne = false;
        }
      }

      const targetCrouch = _moveSnap.crouchHeld && !this.playerAirborne ? 1 : 0;
      const kc = 1 - Math.exp(-26 * dt);
      this.playerCrouchBlend += (targetCrouch - this.playerCrouchBlend) * kc;
      const eyeY =
        STANDING_EYE_HEIGHT +
        (CROUCH_EYE_HEIGHT - STANDING_EYE_HEIGHT) * this.playerCrouchBlend +
        this.playerY;
      this.arena.camera.position.set(this.playerX, eyeY, this.playerZ);
    } else {
      this.playerVx = 0;
      this.playerVz = 0;
      this.arena.camera.position.set(0, STANDING_EYE_HEIGHT, 0);
    }

    // ------------------------------------------------------------
    // 3. CAMERA ROTATION & ADS FOV UPDATE
    // ------------------------------------------------------------
    this.isAds = wantsAds;
    if (this.settings.adsZoomTransition === 'instant') {
      this.adsBlend = this.isAds ? 1 : 0;
    } else {
      const targetBlend = this.isAds ? 1 : 0;
      const k = 1 - Math.exp(-26 * dt);
      this.adsBlend += (targetBlend - this.adsBlend) * k;
      if (Math.abs(this.adsBlend - targetBlend) < 0.002) {
        this.adsBlend = targetBlend;
      }
    }

    const targetVfov = this.hipVfovDeg + (this.adsVfovDeg - this.hipVfovDeg) * this.adsBlend;
    if (Math.abs(targetVfov - this.currentVfovDeg) > 0.001) {
      this.currentVfovDeg = targetVfov;
      this.arena.camera.fov = targetVfov;
      this.arena.camera.updateProjectionMatrix();
    }

    this.prevFrameYawDeg = this.yawDeg;
    this.prevFramePitchDeg = this.pitchDeg;
    if (this.mode === 'playing' || this.mode === 'countdown') {
      if (isPadActive) {
        const pad = this.settings.pad;
        // Optional per-optic ADS scaling (MDV 0% ratio relative to 1x optic)
        const scopeMult =
          this.isAds && pad.usePerOpticAdsScale && this.adsVfovDeg < 70
            ? Math.tan(degToRad(this.adsVfovDeg) / 2) / Math.tan(degToRad(71.88) / 2)
            : 1.0;

        // 2-Layer Aim Assist (Layer 1: slowdown, Layer 2: 0ms rotational AA)
        const aa = this.solveTwoLayerAimAssist();
        this.lastAaEngaged = aa.engaged;
        this.lastAaRotational = aa.rotationalActive;
        this.lastAaSlowdown = aa.slowdownFactor;

        // 3-Stage ALC Controller (raw un-deadzoned axes passed directly)
        const alc = this.alcController.step({
          rawX: _padSnap.rightX,
          rawY: _padSnap.rightY,
          isAds: this.isAds,
          invertY: pad.invertY,
          scopeScaleMultiplier: scopeMult,
          dt,
          params: pad.alcV3,
          out: _alcOut,
        });

        // Apply slowdown to ALC stick turn + add 0ms rotational AA delta
        this.yawDeg -= alc.deltaYawDeg * aa.slowdownFactor;
        this.yawDeg -= aa.assistYawDeg;
        this.pitchDeg = clamp(
          this.pitchDeg + alc.deltaPitchDeg * aa.slowdownFactor + aa.assistPitchDeg,
          MIN_PITCH_DEG,
          MAX_PITCH_DEG,
        );
      } else {
        this.lastAaEngaged = false;
        this.lastAaRotational = false;
        this.lastAaSlowdown = 1.0;
        const effSens = this.isAds ? this.effectiveAdsSens : this.settings.hipSens;
        if (_mouseDelta.dx !== 0 || _mouseDelta.dy !== 0) {
          const angles = mouseDeltaToAnglesDeg(_mouseDelta.dx, _mouseDelta.dy, effSens);
          this.yawDeg -= angles.deltaYawDeg;
          this.pitchDeg = clamp(
            this.pitchDeg + angles.deltaPitchDeg,
            MIN_PITCH_DEG,
            MAX_PITCH_DEG,
          );
        }
      }

      // Compute horizontal angular velocity for Apex Recoil Smoothing
      const instantYawSpeed = Math.abs(this.yawDeg - this.prevFrameYawDeg) / Math.max(0.004, dt);
      const ks = 1 - Math.exp(-18 * dt);
      this.smoothYawSpeedDegPerSec += (instantYawSpeed - this.smoothYawSpeedDegPerSec) * ks;
      this.currentAbsYawDegPerSec = Math.max(instantYawSpeed, this.smoothYawSpeedDegPerSec);

      this.arena.camera.rotation.order = 'YXZ';
      this.arena.camera.rotation.set(degToRad(this.pitchDeg), degToRad(this.yawDeg), camRollRad);

      if (isBuild) {
        const bm = this.buildDirector.playerMove;
        const pose = computeBuildCameraPose({
          playerX: bm.x,
          playerY: bm.y,
          playerZ: bm.z,
          eyeY: bm.eyeY,
          yawDeg: this.yawDeg,
          pitchDeg: this.pitchDeg,
          cameraView: this.buildConfig.cameraView,
          adsBlend: this.adsBlend,
          prevBackDist: this.buildDirector.currentCameraBackDist,
          dt,
          grid: this.buildDirector.grid,
        });
        this.buildDirector.currentCameraBackDist = pose.actualBackDist;
        this.lastBuildPose = pose;
        this.arena.camera.position.set(pose.camX, pose.camY, pose.camZ);
      }
    }

    // ------------------------------------------------------------
    // 4. TARGET ENTITY / DUEL BOT AI UPDATE
    // ------------------------------------------------------------
    if (this.mode === 'countdown') {
      this.countdownRemainingSec -= dt;
      const displayNum = Math.max(1, Math.ceil(this.countdownRemainingSec));
      if (displayNum !== this.lastCountdownInt && this.countdownRemainingSec > 0) {
        this.lastCountdownInt = displayNum;
        this.audio.playCountdownTick(false);
      }
      if (this.countdownRemainingSec <= 0) {
        this.countdownRemainingSec = 0;
        this.audio.playCountdownTick(true);
        this.setMode('playing');
      }
    }

    if (isBuild) {
      if (this.mode === 'playing') {
        const bEv = this.buildDirector.step(dt, this.yawDeg);
        if (bEv.playerReloadCompleted) {
          this.audio.playReload('done');
        }
        if (bEv.botBuiltPiece) {
          this.audio.playBuildPlace(bEv.botBuiltPiece);
        }
        if (bEv.botEditedPiece) {
          this.audio.playBuildEditConfirm(false);
        }
        if (bEv.botFired) {
          const s = bEv.botShot;
          this.combat.spawnEnemyTracer(s.fromX, s.fromY, s.fromZ, s.toX, s.toY, s.toZ);
          if (s.weaponId === 'pump_shotgun') {
            this.audio.playPumpShotgun();
          } else {
            const botDist = Math.hypot(
              this.buildDirector.botX - this.playerX,
              this.buildDirector.botZ - this.playerZ,
            );
            this.audio.playEnemyShoot(botDist);
          }
          if (s.hitPieceDestroyed) {
            this.audio.playBuildDestroy();
          }
          if (s.hitPlayer) {
            if (s.playerCracked) {
              this.audio.playShieldCrack(true);
            } else {
              this.audio.playPlayerDamaged(s.hitShield);
            }
          }
        }
        if (bEv.roundEnded) {
          this.combat.clearProjectiles();
          this.audio.playRoundBanner(bEv.roundEnded === 'player_win');
        }
        if (bEv.roundAutoStarted) {
          const bm = this.buildDirector.playerMove;
          this.playerX = bm.x;
          this.playerY = bm.y;
          this.playerZ = bm.z;
          this.yawDeg = 0;
          this.pitchDeg = 0;
          this.isAds = false;
          this.adsBlend = 0;
          this.buildHudDirty = true;
        }
        if (bEv.matchEnded) {
          this.finishBuildMatch();
        }
      }
      this.syncBuildBotPose(dt);
    } else if (isDuel) {
      if (this.mode === 'playing') {
        const duelEv = this.duelDirector.step(dt, this.yawDeg);
        if (duelEv.playerReloadCompleted) {
          this.audio.playReload('done');
        }
        if (duelEv.playerBatteryPulse) {
          this.audio.playBatteryPulse(0.85);
        }
        if (duelEv.playerHealCompleted) {
          this.audio.playHealComplete();
        }
        if (duelEv.botBatteryPulse) {
          // Spatial distance attenuation so player hears bot popping battery behind cover
          const dist = Math.hypot(
            this.duelDirector.botX - this.playerX,
            this.duelDirector.botZ - this.playerZ,
          );
          const atten = clamp(1 - (dist - 4) / 22, 0.25, 0.9);
          this.audio.playBatteryPulse(atten);
        }
        if (duelEv.botHealCompleted) {
          this.audio.playHealComplete();
        }
        if (duelEv.botFired) {
          const s = duelEv.botShot;
          this.combat.spawnEnemyTracer(s.fromX, s.fromY, s.fromZ, s.toX, s.toY, s.toZ);
          const botDist = Math.hypot(
            this.duelDirector.botX - this.playerX,
            this.duelDirector.botZ - this.playerZ,
          );
          this.audio.playEnemyShoot(botDist);
          if (s.hitPlayer) {
            if (s.playerCracked) {
              this.audio.playShieldCrack(true);
            } else {
              this.audio.playPlayerDamaged(s.hitShield);
            }
          }
        }
        if (duelEv.roundEnded) {
          this.combat.clearProjectiles();
          this.audio.playRoundBanner(duelEv.roundEnded === 'player_win');
        }
        if (duelEv.roundAutoStarted) {
          const pm = this.duelDirector.playerMove;
          this.playerX = pm.x;
          this.playerY = pm.y;
          this.playerZ = pm.z;
          this.prevCamX = pm.x;
          this.prevCamY = pm.eyeY;
          this.prevCamZ = pm.z;
          this.playerVx = 0;
          this.playerVz = 0;
          this.yawDeg = 0;
          this.pitchDeg = 0;
          this.prevFrameYawDeg = 0;
          this.prevFramePitchDeg = 0;
          this.isAds = false;
          this.adsBlend = 0;
          this.fireCooldownSec = 0;
          this.recomputeCameraMath();
          this.currentVfovDeg = this.hipVfovDeg;
          this.arena.camera.fov = this.hipVfovDeg;
          this.arena.camera.updateProjectionMatrix();
          this.combat.clearProjectiles();
          this.combat.resetRecoilPattern();
          this.arena.camera.position.set(pm.x, pm.eyeY, pm.z);
          this.arena.camera.rotation.set(0, 0, 0);
          this.resetDuelHudCache();
        }
        if (duelEv.matchEnded) {
          this.finishDuelMatch();
        }
      }
      this.syncDuelBotPose(dt);
    } else if (this.mode === 'playing' || this.mode === 'title') {
      const simDt = this.mode === 'title' ? dt * 0.45 : dt;
      for (let i = 0; i < this.entities.length; i++) {
        this.entities[i].update(simDt, this.playerVx);
      }
      this.syncEntityTransforms();
    }

    // ------------------------------------------------------------
    // 5. UPDATE DYNAMIC WORLD MATRICES (STATIC ARENA & COVER FROZEN)
    // ------------------------------------------------------------
    this.arena.camera.updateMatrixWorld();
    this.arena.botsGroup.updateMatrixWorld(true);
    this.combat.tracersGroup.updateMatrixWorld(true);

    // ------------------------------------------------------------
    // 6. COMBAT (HITSCAN / PROJECTILE ADVANCE & SEGMENT RAYCAST)
    // ------------------------------------------------------------
    if (this.mode === 'playing') {
      this.elapsedPlaySec += dt;

      if (this.fireCooldownSec > 0) {
        this.fireCooldownSec -= dt;
      }

      if (isBuild) {
        this.combat.stepProjectiles(dt, this.hitMeshes, this.handleHitBound);
        this.buildDirector.updateAimAndPreview(this.lastBuildPose, this.yawDeg, this.pitchDeg);

        if (this.buildDirector.phase === 'active') {
          if (this.buildDirector.toolMode === 'edit') {
            const editEv = this.buildDirector.updateEditHoverAndPaint(
              this.lastBuildPose,
              buildLeftHeld,
              buildLeftJustPressed,
              buildLeftJustReleased,
              buildRightJustPressed,
            );
            if (editEv.tileSelected) {
              this.audio.playBuildSelectTile();
            }
            if (editEv.confirmed) {
              this.audio.playBuildEditConfirm(editEv.isReset);
              this.buildHudDirty = true;
            }
          } else if (this.buildDirector.toolMode === 'build') {
            // Turbo Build while Left Mouse is held!
            if (buildLeftHeld) {
              const placed = this.buildDirector.tryPlaceCurrentPreview();
              if (placed) {
                this.audio.playBuildPlace(placed.type);
                this.buildHudDirty = true;
              }
            }
          } else {
            // Fortnite Weapons (Pump Shotgun / AR / SMG)
            const wDef = this.buildDirector.getActiveWeaponDef();
            const wantsBuildWeaponFire =
              wDef.fireMode === 'auto' ? buildLeftHeld : buildLeftJustPressed;
            if (wantsBuildWeaponFire && this.buildDirector.canPlayerFireWeapon()) {
              this.fireBuildWeapon();
            }
          }
        }
      } else if (isDuel) {
        this.combat.stepProjectiles(
          dt,
          this.hitMeshes,
          this.handleHitBound,
          this.arena.duelCoverMeshes,
        );

        if (wantsFire && this.fireCooldownSec <= 0 && this.duelDirector.canPlayerFire()) {
          const bulletRes = this.duelDirector.consumePlayerBullet();
          if (bulletRes.autoReloadStarted) {
            this.audio.playReload('start');
          }

          const res = this.combat.fireShot({
            camera: this.arena.camera,
            weapon: activeWeapon,
            hitMeshes: this.hitMeshes,
            occluderMeshes: this.arena.duelCoverMeshes,
            externalAmmoManaged: true,
            elapsedPlaySec: this.elapsedPlaySec,
            absYawDegPerSec: this.currentAbsYawDegPerSec,
            onHit: this.handleHitBound,
          });

          if (res.fired) {
            this.audio.playShoot(activeWeapon.id);
            this.fireCooldownSec = activeWeapon.fireIntervalSec;

            if (res.recoilYawDeg !== 0 || res.recoilPitchDeg !== 0) {
              this.yawDeg -= res.recoilYawDeg;
              this.pitchDeg = clamp(
                this.pitchDeg + res.recoilPitchDeg,
                MIN_PITCH_DEG,
                MAX_PITCH_DEG,
              );
              this.arena.camera.rotation.set(
                degToRad(this.pitchDeg),
                degToRad(this.yawDeg),
                camRollRad,
              );
              this.arena.camera.updateMatrixWorld(false);
            }
          }
        }
      } else {
        this.remainingSec -= dt;
        this.combat.updateReload(dt, this.effectiveWeapon);

        // Advance active projectiles before checking new shot
        this.combat.stepProjectiles(dt, this.hitMeshes, this.handleHitBound);

        if (wantsFire && this.fireCooldownSec <= 0) {
          this.currentShotHitFlag = false;
          const res = this.combat.fireShot({
            camera: this.arena.camera,
            weapon: this.effectiveWeapon,
            hitMeshes: this.hitMeshes,
            elapsedPlaySec: this.elapsedPlaySec,
            absYawDegPerSec: this.currentAbsYawDegPerSec,
            onHit: this.handleHitBound,
          });

          if (res.fired) {
            this.shots += 1;
            this.telemetry.recordShot(this.elapsedPlaySec, this.currentShotHitFlag);
            this.audio.playShoot(this.effectiveWeapon.id);
            this.fireCooldownSec = this.effectiveWeapon.fireIntervalSec;

            if (res.recoilYawDeg !== 0 || res.recoilPitchDeg !== 0) {
              this.yawDeg -= res.recoilYawDeg;
              this.pitchDeg = clamp(
                this.pitchDeg + res.recoilPitchDeg,
                MIN_PITCH_DEG,
                MAX_PITCH_DEG,
              );
              this.arena.camera.rotation.set(degToRad(this.pitchDeg), degToRad(this.yawDeg), 0);
              this.arena.camera.updateMatrixWorld(false);
            }
          }
        }

        // ------------------------------------------------------------
        // 7. TELEMETRY RECORDING (after combat/recoil, before render)
        // ------------------------------------------------------------
        let isOnTarget = false;
        if (this.hitMeshes.length > 0) {
          _centerRaycaster.setFromCamera(_zeroNdc, this.arena.camera);
          _centerRayHits.length = 0;
          _centerRaycaster.intersectObjects(this.hitMeshes, false, _centerRayHits);
          isOnTarget = _centerRayHits.length > 0;
          _centerRayHits.length = 0;
        }

        const nearest = this.computeNearestTargetOffsets();
        // Screen-right positive yaw delta = -(delta yawDeg) in Three.js Y-up
        const frameYawDeltaDeg = -(this.yawDeg - this.prevFrameYawDeg);
        const framePitchDeltaDeg = this.pitchDeg - this.prevFramePitchDeg;
        this.telemetry.recordFrame({
          elapsedSec: this.elapsedPlaySec,
          dt,
          isOnTarget,
          frameYawDeltaDeg,
          framePitchDeltaDeg,
          targetAngularErrorDeg: nearest.errDeg,
          targetOffsetYawDeg: nearest.offsetYawDeg,
          targetOffsetPitchDeg: nearest.offsetPitchDeg,
        });

        if (this.remainingSec <= 0) {
          this.remainingSec = 0;
          this.finishSession();
        }
      }
    }

    if (this.hitmarkerTimerSec > 0) {
      this.hitmarkerTimerSec -= dt;
      if (this.hitmarkerTimerSec < 0) this.hitmarkerTimerSec = 0;
    }

    if (isBuild) {
      this.syncBuildRenderer(dt);
      this.buildRenderer.root.updateMatrixWorld(true);
    }

    // ------------------------------------------------------------
    // 8. RENDER
    // ------------------------------------------------------------
    this.arena.render();

    this.updateHudRefs(dt);
    this.scheduleNextFrame();
  }

  private syncBuildBotPose(dt: number): void {
    const bot = this.entities[0];
    if (!bot) return;
    const b = this.buildDirector;
    bot.applyExternalDuelPose(
      b.botX,
      b.botY,
      b.botZ,
      b.botIsCrouching,
      dt,
      b.botShield / 100,
      b.botHp / 100,
      '#38bdf8',
    );
    const camPos = this.arena.camera.position;
    bot.syncTransform(camPos.x, camPos.z, true);
  }

  private syncBuildRenderer(dt: number): void {
    const b = this.buildDirector;
    const showAvatar =
      this.appPlayMode === 'build' &&
      (this.mode === 'title' || this.buildConfig.cameraView === 'tps');
    this.buildRenderer.sync({
      grid: b.grid,
      preview: this.mode === 'playing' ? b.currentPreview : null,
      activeEdit: this.mode === 'playing' ? b.activeEdit : null,
      showAvatar,
      playerX: b.playerMove.x,
      playerY: b.playerMove.y,
      playerZ: b.playerMove.z,
      yawDeg: this.mode === 'title' ? 0 : this.yawDeg,
      crouchBlend: b.playerMove.crouchBlend,
      moveSpeedNorm: this.mode === 'playing' ? b.playerMove.moveSpeedNorm : 0,
      isBuildTool: b.toolMode !== 'weapon',
      dt,
    });
  }

  private fireBuildWeapon(): void {
    const shotRes = this.buildDirector.consumePlayerWeaponShot();
    if (!shotRes.fired) return;
    if (shotRes.autoReloadStarted) {
      this.audio.playReload('start');
    }

    const def = BUILD_WEAPONS[shotRes.weaponId];
    if (def.id === 'pump_shotgun') {
      this.audio.playPumpShotgun();
    } else {
      this.audio.playShoot(def.id === 'fn_smg' ? 'r99' : 'r301');
    }

    const pose = this.lastBuildPose;
    // 1. Crosshair convergence: find world aim point along camera center ray
    const camGridHit = this.buildDirector.grid.raycast(
      pose.camX,
      pose.camY,
      pose.camZ,
      pose.aimDirX,
      pose.aimDirY,
      pose.aimDirZ,
      def.maxRange + pose.actualBackDist,
    );
    let convergeDist = camGridHit ? camGridHit.distance : def.maxRange;

    if (this.hitMeshes.length > 0) {
      _buildShotOrigin.set(pose.camX, pose.camY, pose.camZ);
      _buildShotDir.set(pose.aimDirX, pose.aimDirY, pose.aimDirZ);
      _buildShotRaycaster.set(_buildShotOrigin, _buildShotDir);
      _buildShotRaycaster.far = convergeDist;
      _buildShotHits.length = 0;
      _buildShotRaycaster.intersectObjects(this.hitMeshes, false, _buildShotHits);
      if (_buildShotHits.length > 0) {
        convergeDist = _buildShotHits[0].distance;
      }
      _buildShotHits.length = 0;
    }

    const targetX = pose.camX + pose.aimDirX * convergeDist;
    const targetY = pose.camY + pose.aimDirY * convergeDist;
    const targetZ = pose.camZ + pose.aimDirZ * convergeDist;

    // 2. Fire from right-shoulder muzzle toward convergence point (enables authentic right-hand peeks!)
    let baseDx = targetX - pose.muzzleX;
    let baseDy = targetY - pose.muzzleY;
    let baseDz = targetZ - pose.muzzleZ;
    const baseLen = Math.hypot(baseDx, baseDy, baseDz) || 1;
    baseDx /= baseLen;
    baseDy /= baseLen;
    baseDz /= baseLen;

    // Build orthonormal basis around shot direction for pellet spread
    const upX = Math.abs(baseDy) > 0.92 ? 1 : 0;
    const upY = Math.abs(baseDy) > 0.92 ? 0 : 1;
    const upZ = 0;
    let rX = baseDy * upZ - baseDz * upY;
    let rY = baseDz * upX - baseDx * upZ;
    let rZ = baseDx * upY - baseDy * upX;
    const rLen = Math.hypot(rX, rY, rZ) || 1;
    rX /= rLen;
    rY /= rLen;
    rZ /= rLen;
    const uX = rY * baseDz - rZ * baseDy;
    const uY = rZ * baseDx - rX * baseDz;
    const uZ = rX * baseDy - rY * baseDx;

    const spreadRad = degToRad(this.isAds ? def.adsSpreadDeg : def.spreadDeg);

    let totalBotDamage = 0;
    let anyHeadshot = false;
    let botHitPointX = 0;
    let botHitPointY = 0;
    let botHitPointZ = 0;
    let anyPieceHit = false;
    let anyPieceDestroyed = false;
    let hitEntity: TargetEntity | null = null;

    for (let p = 0; p < def.pellets; p++) {
      let dX = baseDx;
      let dY = baseDy;
      let dZ = baseDz;
      if (p > 0 || spreadRad > 0.001) {
        const angle = def.pellets > 1 ? ((p / def.pellets) * Math.PI * 2) + (Math.random() - 0.5) * 0.4 : Math.random() * Math.PI * 2;
        const radius = (def.pellets > 1 ? (p === 0 ? 0.15 : 0.45 + Math.random() * 0.55) : Math.random()) * spreadRad;
        const offR = Math.cos(angle) * radius;
        const offU = Math.sin(angle) * radius;
        dX = baseDx + rX * offR + uX * offU;
        dY = baseDy + rY * offR + uY * offU;
        dZ = baseDz + rZ * offR + uZ * offU;
        const l = Math.hypot(dX, dY, dZ) || 1;
        dX /= l;
        dY /= l;
        dZ /= l;
      }

      const gridHit = this.buildDirector.grid.raycast(
        pose.muzzleX,
        pose.muzzleY,
        pose.muzzleZ,
        dX,
        dY,
        dZ,
        def.maxRange,
      );
      const maxRayDist = gridHit ? gridHit.distance : def.maxRange;

      let hitBotThisPellet = false;
      if (this.hitMeshes.length > 0) {
        _buildShotOrigin.set(pose.muzzleX, pose.muzzleY, pose.muzzleZ);
        _buildShotDir.set(dX, dY, dZ);
        _buildShotRaycaster.set(_buildShotOrigin, _buildShotDir);
        _buildShotRaycaster.far = maxRayDist;
        _buildShotHits.length = 0;
        _buildShotRaycaster.intersectObjects(this.hitMeshes, false, _buildShotHits);
        if (_buildShotHits.length > 0) {
          const hit = _buildShotHits[0];
          const part = (hit.object.userData?.hitPart as 'head' | 'body' | 'legs') ?? 'body';
          const mult = part === 'head' ? def.headshotMultiplier : part === 'legs' ? 0.85 : 1.0;
          totalBotDamage += def.damagePerPellet * mult;
          if (part === 'head') anyHeadshot = true;
          botHitPointX = hit.point.x;
          botHitPointY = hit.point.y;
          botHitPointZ = hit.point.z;
          hitEntity = this.entities[0] ?? null;
          hitBotThisPellet = true;
          if (p === 0) {
            this.combat.spawnEnemyTracer(
              pose.muzzleX,
              pose.muzzleY,
              pose.muzzleZ,
              hit.point.x,
              hit.point.y,
              hit.point.z,
            );
          }
        }
        _buildShotHits.length = 0;
      }

      if (!hitBotThisPellet && gridHit) {
        const pieceDmg = def.structureDamage / def.pellets;
        const dmgRes = this.buildDirector.grid.damagePiece(gridHit.piece.key, pieceDmg);
        if (dmgRes.hit && gridHit.piece.owner !== 'arena') {
          anyPieceHit = true;
          if (dmgRes.destroyed) {
            anyPieceDestroyed = true;
            this.buildDirector.wallsBroken += 1;
          }
        }
        if (p === 0) {
          this.combat.spawnEnemyTracer(
            pose.muzzleX,
            pose.muzzleY,
            pose.muzzleZ,
            gridHit.pointX,
            gridHit.pointY,
            gridHit.pointZ,
          );
        }
      } else if (!hitBotThisPellet && p === 0) {
        this.combat.spawnEnemyTracer(
          pose.muzzleX,
          pose.muzzleY,
          pose.muzzleZ,
          pose.muzzleX + dX * 22,
          pose.muzzleY + dY * 22,
          pose.muzzleZ + dZ * 22,
        );
      }
    }

    if (anyPieceDestroyed) {
      this.audio.playBuildDestroy();
    } else if (anyPieceHit && totalBotDamage <= 0) {
      this.audio.playBuildDamage();
    }

    if (totalBotDamage > 0) {
      const hitRes = this.buildDirector.registerPlayerHitOnBot({
        rawDamage: totalBotDamage,
        isHeadshot: anyHeadshot,
        hitWorldX: botHitPointX,
        hitWorldY: botHitPointY,
        hitWorldZ: botHitPointZ,
      });
      this.hitmarkerTimerSec = 0.085;
      this.hitmarkerIsHeadshot = anyHeadshot;
      hitEntity?.triggerHitFlash(anyHeadshot ? 'head' : 'body');
      if (hitRes.cracked) {
        this.audio.playShieldCrack(false);
      } else {
        this.audio.playDuelHit(anyHeadshot, hitRes.hitShield);
      }
      if (hitRes.killed) {
        this.audio.playKill();
        if (hitRes.roundEnded) {
          this.audio.playRoundBanner(hitRes.roundEnded === 'player_win');
        }
        if (hitRes.matchEnded) {
          this.finishBuildMatch();
        }
      }
    }

    // Subtle crisp vertical recoil kick
    if (def.recoilPitchDeg > 0) {
      this.pitchDeg = clamp(this.pitchDeg + def.recoilPitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG);
    }
    this.buildHudDirty = true;
  }

  private syncDuelBotPose(dt: number): void {
    const bot = this.entities[0];
    if (!bot) return;
    const d = this.duelDirector;
    const bv = d.botVitals;
    bot.applyExternalDuelPose(
      d.botX,
      d.botY,
      d.botZ,
      d.botIsCrouching,
      dt,
      bv.maxShield > 0 ? bv.shield / bv.maxShield : 0,
      bv.maxHp > 0 ? bv.hp / bv.maxHp : 0,
      ARMOR_TIER_COLORS[bv.armorTier],
    );
    const camPos = this.arena.camera.position;
    bot.syncTransform(camPos.x, camPos.z, true);
  }

  private syncEntityTransforms(): void {
    const camPos = this.arena.camera.position;
    for (let i = 0; i < this.entities.length; i++) {
      this.entities[i].syncTransform(camPos.x, camPos.z);
    }
  }

  private computeNearestTargetOffsets(): {
    errDeg: number | null;
    offsetYawDeg: number | null;
    offsetPitchDeg: number | null;
  } {
    if (this.entities.length === 0) {
      _nearestOffsets.errDeg = null;
      _nearestOffsets.offsetYawDeg = null;
      _nearestOffsets.offsetPitchDeg = null;
      return _nearestOffsets;
    }
    const cam = this.arena.camera;
    const camPos = cam.position;
    cam.getWorldDirection(_camForward);
    _camRight.setFromMatrixColumn(cam.matrixWorld, 0).normalize();
    _camUp.setFromMatrixColumn(cam.matrixWorld, 1).normalize();

    let bestErr = Infinity;
    let bestYaw: number | null = null;
    let bestPitch: number | null = null;

    for (let i = 0; i < this.entities.length; i++) {
      const b = this.entities[i];
      const offsetY = b.dimensions.aimCenterOffsetY * (1 - 0.25 * b.crouchBlend);
      _toTarget.set(b.x - camPos.x, b.y + offsetY - camPos.y, b.z - camPos.z);
      const dist = _toTarget.length();
      if (dist < 0.2) continue;
      _toTarget.divideScalar(dist);

      const dotF = clamp(_camForward.dot(_toTarget), -1, 1);
      const errDeg = radToDeg(Math.acos(dotF));
      if (errDeg < bestErr) {
        bestErr = errDeg;
        bestYaw = radToDeg(Math.atan2(_toTarget.dot(_camRight), dotF));
        bestPitch = radToDeg(Math.atan2(_toTarget.dot(_camUp), dotF));
      }
    }

    _nearestOffsets.errDeg = Number.isFinite(bestErr) ? bestErr : null;
    _nearestOffsets.offsetYawDeg = bestYaw;
    _nearestOffsets.offsetPitchDeg = bestPitch;
    return _nearestOffsets;
  }

  private processHit(hit: CombatHitInfo): void {
    const entity = this.entities[hit.entityId];
    if (!entity) return;

    if (this.appPlayMode === 'duel') {
      const slot = this.duelDirector.getActiveSlot();
      const firedWeaponId =
        hit.weaponId && hit.weaponId in DUEL_WEAPONS
          ? (hit.weaponId as DuelWeaponId)
          : slot.weaponId;
      const meta = DUEL_WEAPONS[firedWeaponId];
      const partMult =
        hit.hitPart === 'head'
          ? meta.headshotMultiplier
          : hit.hitPart === 'legs'
            ? meta.legMultiplier
            : 1.0;
      const damage = meta.profile.damage * partMult;
      const isHeadshot = hit.hitPart === 'head';

      const res = this.duelDirector.registerPlayerHitOnBot({
        rawDamage: damage,
        isHeadshot,
        hitWorldX: hit.point.x,
        hitWorldY: hit.point.y,
        hitWorldZ: hit.point.z,
      });

      this.hitmarkerTimerSec = 0.075;
      this.hitmarkerIsHeadshot = isHeadshot;
      entity.triggerHitFlash(hit.hitPart);

      if (res.cracked) {
        this.audio.playShieldCrack(false);
      } else {
        this.audio.playDuelHit(isHeadshot, res.hitArmor);
      }
      if (res.killed) {
        this.audio.playKill();
        this.combat.clearProjectiles();
        if (res.roundEnded) {
          this.audio.playRoundBanner(res.roundEnded === 'player_win');
        }
        if (res.matchEnded) {
          this.finishDuelMatch();
        }
      }
      return;
    }

    const char = this.resolved.character;
    const rule = this.resolved.scenario.scoringRule;
    const partMult =
      hit.hitPart === 'head'
        ? char.partMultipliers.head
        : hit.hitPart === 'legs'
          ? char.partMultipliers.legs
          : char.partMultipliers.body;

    const damage = this.effectiveWeapon.damage * partMult;
    const isHeadshot = hit.hitPart === 'head';
    const scoreMult = isHeadshot
      ? rule.headshotScoreMultiplier
      : hit.hitPart === 'legs'
        ? rule.legScoreMultiplier
        : 1.0;

    this.hits += 1;
    this.currentShotHitFlag = true;
    if (this.effectiveWeapon.ballisticsType === 'projectile') {
      this.telemetry.recordLateHit(this.elapsedPlaySec);
    }
    if (isHeadshot) this.headshots += 1;
    this.totalDamage += damage;
    this.score += damage * scoreMult;

    if (entity.firstHitTimestamp === null) {
      entity.firstHitTimestamp = this.elapsedPlaySec;
    }
    entity.hp -= damage;

    this.hitmarkerTimerSec = 0.07;
    this.hitmarkerIsHeadshot = isHeadshot;
    entity.triggerHitFlash(hit.hitPart);

    if (entity.hp <= 0) {
      this.kills += 1;
      this.score += rule.killBonus;
      let ttk: number | null = null;
      if (entity.firstHitTimestamp !== null) {
        ttk = Math.max(0.01, this.elapsedPlaySec - entity.firstHitTimestamp);
        this.ttkSamplesSec.push(ttk);
      }
      this.audio.playHit(isHeadshot);
      this.audio.playKill();
      entity.spawn(false);
      entity.syncTransform(this.arena.camera.position.x, this.arena.camera.position.z);
      const nextOffsets = this.computeNearestTargetOffsets();
      this.telemetry.recordKill(
        ttk,
        this.effectiveWeapon.magSize,
        nextOffsets.offsetYawDeg,
        nextOffsets.offsetPitchDeg,
      );
    } else {
      this.audio.playHit(isHeadshot);
    }
  }

  private forceHudRefresh(): void {
    this.hudUpdateAccumSec = 1;
    this.updateHudRefs(0);
  }

  private updateHudRefs(dt: number): void {
    const refs = this.hudRefs;
    if (!refs) return;

    const isHitActive = this.hitmarkerTimerSec > 0;
    const chState: 'normal' | 'hit' | 'head' = !isHitActive
      ? 'normal'
      : this.hitmarkerIsHeadshot
        ? 'head'
        : 'hit';

    if (chState !== this.lastCrosshairState || dt === 0) {
      this.lastCrosshairState = chState;
      const chCfg = this.settings.crosshair;
      const targetColor =
        chState === 'head'
          ? chCfg.headshotHitColor
          : chState === 'hit'
            ? chCfg.hitColor
            : chCfg.color;
      for (const el of refs.crosshairParts) {
        if (!el) continue;
        if (el.dataset.strokeOnly === 'true') {
          el.style.borderColor = targetColor;
        } else {
          el.style.backgroundColor = targetColor;
        }
      }

      if (refs.customCrosshairImg) {
        const hitScale = isHitActive ? chCfg.customImageHitScale : 1;
        refs.customCrosshairImg.style.transform = `translate(-50%, -50%) translate(${chCfg.customImageOffsetX}px, ${chCfg.customImageOffsetY}px) scale(${hitScale})`;
      }
      if (refs.customCrosshairTint) {
        if (isHitActive) {
          refs.customCrosshairTint.style.opacity = '0.35';
          refs.customCrosshairTint.style.backgroundColor =
            chState === 'head' ? chCfg.headshotHitColor : chCfg.hitColor;
        } else {
          refs.customCrosshairTint.style.opacity = '0';
        }
      }

      if (refs.hitmarkerRoot) {
        refs.hitmarkerRoot.style.opacity = isHitActive ? '1' : '0';
        const hmColor = this.hitmarkerIsHeadshot
          ? chCfg.hitmarkerHeadshotColor
          : chCfg.hitmarkerColor;
        for (const el of refs.hitmarkerParts) {
          if (el) el.style.backgroundColor = hmColor;
        }
      }
    }

    if (refs.countdown) {
      if (this.mode === 'countdown' && this.countdownRemainingSec > 0) {
        refs.countdown.style.display = 'flex';
        refs.countdown.textContent = String(Math.max(1, Math.ceil(this.countdownRemainingSec)));
      } else {
        refs.countdown.style.display = 'none';
      }
    }

    if (refs.adsBadge) {
      const effScope = this.getEffectiveScope();
      const scopeShort = (SCOPE_MAP[effScope]?.shortLabel ?? effScope).toUpperCase();
      refs.adsBadge.style.opacity = this.isAds ? '1' : '0.6';
      refs.adsBadge.textContent = this.isAds ? `ADS · ${scopeShort}` : `HIP · ${scopeShort}`;
    }
    if (refs.scopeLabel) {
      refs.scopeLabel.textContent = `VFOV ${this.currentVfovDeg.toFixed(1)}°`;
    }
    if (refs.inputBadge) {
      if (this.activeDevice === 'pad') {
        refs.inputBadge.textContent = `PAD · AA ${this.settings.pad.aaStrength.toFixed(2)}`;
      } else {
        refs.inputBadge.textContent = 'MOUSE';
      }
    }
    if (refs.controlHint) {
      if (this.appPlayMode === 'build') {
        const kb = this.buildConfig.keybinds;
        refs.controlHint.textContent = `${formatKeyCodeLabel(kb.wall)}/${formatKeyCodeLabel(kb.floor)}/${formatKeyCodeLabel(kb.ramp)}/${formatKeyCodeLabel(kb.cone)} 建築 · ${formatKeyCodeLabel(kb.edit)} 編集 · 右クリ リセット · ${formatKeyCodeLabel(kb.toggleCamera)} 視点切替`;
      } else if (this.appPlayMode === 'duel') {
        refs.controlHint.textContent =
          this.activeDevice === 'pad'
            ? '○ スライド · View リトライ · Options ポーズ'
            : 'Ctrl/C スライド · Backspace リトライ · ESC ポーズ';
      } else if (this.activeDevice === 'pad') {
        refs.controlHint.textContent = this.resolved.scenario.allowPlayerMove
          ? 'L移動 · R視点 · △/Y リトライ · Options ポーズ'
          : 'R視点 · △/Y リトライ · Options ポーズ';
      } else if (this.resolved.scenario.allowPlayerMove) {
        refs.controlHint.textContent = 'WASD 移動 · Space 跳躍 · Ctrl/C しゃがみ · R 即リトライ';
      } else {
        refs.controlHint.textContent = 'R リトライ / ESC ポーズ';
      }
    }

    if (refs.aaIndicator) {
      if (this.settings.pad.showAaIndicator && this.activeDevice === 'pad') {
        refs.aaIndicator.style.display = 'inline';
        if (this.lastAaRotational) {
          refs.aaIndicator.textContent = `AA ROT (${Math.round((1 - this.lastAaSlowdown) * 100)}%)`;
          refs.aaIndicator.style.color = '#fbbf24';
        } else if (this.lastAaEngaged) {
          refs.aaIndicator.textContent = `AA SLOW (${Math.round((1 - this.lastAaSlowdown) * 100)}%)`;
          refs.aaIndicator.style.color = '#38bdf8';
        } else {
          refs.aaIndicator.textContent = 'AA IDLE';
          refs.aaIndicator.style.color = '#64748b';
        }
      } else {
        refs.aaIndicator.style.display = 'none';
      }
    }

    if (refs.rsIndicator) {
      const activeW =
        this.appPlayMode === 'duel'
          ? this.duelSlotWeapons[this.duelDirector.activeSlot]
          : this.effectiveWeapon;
      const showRs =
        this.appPlayMode !== 'build' &&
        this.settings.combat.showSmoothingIndicator &&
        activeW.recoilEnabled &&
        activeW.smoothingEnabled;
      if (showRs) {
        const active = this.currentAbsYawDegPerSec >= activeW.smoothingThresholdDegPerSec;
        refs.rsIndicator.style.display = 'inline';
        refs.rsIndicator.textContent = active ? 'RS ON' : 'RS';
        refs.rsIndicator.style.color = active ? '#00ff88' : '#64748b';
      } else {
        refs.rsIndicator.style.display = 'none';
      }
    }

    if (refs.ammo) {
      if (this.appPlayMode === 'duel' || this.appPlayMode === 'build') {
        refs.ammo.style.display = 'none';
      } else if (this.effectiveWeapon.magSize > 0) {
        const ammoState = this.combat.getAmmoState();
        refs.ammo.style.display = 'inline';
        refs.ammo.textContent = ammoState.isReloading
          ? `RLD ${ammoState.reloadRemainingSec.toFixed(1)}s`
          : `${ammoState.ammoInMag}/${this.effectiveWeapon.magSize}`;
      } else {
        refs.ammo.style.display = 'none';
      }
    }

    // Update Apex-style Duel HUD or Fortnite Build HUD via direct DOM refs (zero React re-renders)
    if (this.appPlayMode === 'duel' && refs.duel) {
      this.updateDuelHudRefs(refs.duel);
    } else if (this.appPlayMode === 'build' && refs.build) {
      this.updateBuildHudRefs(refs.build);
    }

    const timerTenths = Math.ceil(this.remainingSec * 10);
    if (refs.timer && timerTenths !== this.lastTimerDisplayed) {
      this.lastTimerDisplayed = timerTenths;
      refs.timer.textContent = Math.max(0, this.remainingSec).toFixed(1);
    }

    this.hudUpdateAccumSec += dt;
    if (this.hudUpdateAccumSec >= 0.05) {
      this.hudUpdateAccumSec = 0;

      if (refs.score) {
        refs.score.textContent = String(Math.round(this.score));
      }
      if (refs.kills) {
        refs.kills.textContent = String(this.kills);
      }
      if (refs.accuracy) {
        const acc = this.shots > 0 ? (this.hits / this.shots) * 100 : 0;
        refs.accuracy.textContent = `${acc.toFixed(1)}%`;
      }
      if (refs.fps) {
        refs.fps.textContent = `${Math.round(this.lastFps)}`;
      }
      if (refs.frameTime) {
        refs.frameTime.textContent = `${this.lastFrameMs.toFixed(1)} ms`;
      }

      if (refs.devMetricsRoot && this.settings.visual.showDevMetrics) {
        const info = this.arena.renderer.info;
        const onePctLowMs = this.computeOnePercentLowMs();
        if (refs.devFps) refs.devFps.textContent = `${Math.round(this.lastFps)}`;
        if (refs.devFrameMs) refs.devFrameMs.textContent = `${this.lastFrameMs.toFixed(1)}ms`;
        if (refs.devOnePctLow) refs.devOnePctLow.textContent = `${onePctLowMs.toFixed(1)}ms`;
        if (refs.devDrawCalls) refs.devDrawCalls.textContent = `${info.render.calls}`;
        if (refs.devTriangles) refs.devTriangles.textContent = `${info.render.triangles}`;
        if (refs.devGeometries) refs.devGeometries.textContent = `${info.memory.geometries}`;
        if (refs.devTextures) refs.devTextures.textContent = `${info.memory.textures}`;
        if (refs.devInput) {
          refs.devInput.textContent = this.activeDevice === 'pad' ? 'PAD' : 'MOUSE';
        }
        if (refs.devAa) {
          refs.devAa.textContent =
            this.activeDevice === 'pad'
              ? this.lastAaRotational
                ? 'ROT'
                : this.lastAaEngaged
                  ? 'SLOW'
                  : 'IDLE'
              : 'OFF';
        }
        if (refs.devRs) {
          const rsOn =
            this.effectiveWeapon.recoilEnabled &&
            this.effectiveWeapon.smoothingEnabled &&
            this.currentAbsYawDegPerSec >= this.effectiveWeapon.smoothingThresholdDegPerSec;
          refs.devRs.textContent = rsOn ? 'ON' : 'OFF';
        }
      }
    }
  }

  private updateDuelHudRefs(dRefs: DuelHudRefs): void {
    const d = this.duelDirector;
    const pv = d.playerVitals;
    const bv = d.botVitals;
    const shieldColor = ARMOR_TIER_COLORS[pv.armorTier];
    const force = this.duelHudDirty;

    // Top Round Scoreboard (dirty-checked for zero redundant DOM invalidations)
    if (dRefs.playerScore && (force || this.lastDuelPScore !== d.playerRounds)) {
      this.lastDuelPScore = d.playerRounds;
      dRefs.playerScore.textContent = String(d.playerRounds);
    }
    if (dRefs.botScore && (force || this.lastDuelBScore !== d.botRounds)) {
      this.lastDuelBScore = d.botRounds;
      dRefs.botScore.textContent = String(d.botRounds);
    }
    const targetWins = DUEL_FORMAT_ROUNDS_TO_WIN[d.config.format];
    const roundLabelText = `ROUND ${d.roundNumber} · ${d.activeMap.shortName} · ${DUEL_DIFFICULTY_LABELS[d.config.difficulty]}${targetWins > 0 ? ` (${targetWins}先)` : ' (ENDLESS)'}`;
    if (dRefs.roundLabel && (force || this.lastDuelRoundLabel !== roundLabelText)) {
      this.lastDuelRoundLabel = roundLabelText;
      dRefs.roundLabel.textContent = roundLabelText;
    }
    const secs = Math.floor(d.roundElapsedSec);
    if (dRefs.roundTimer && (force || this.lastDuelRoundSec !== secs)) {
      this.lastDuelRoundSec = secs;
      const mins = Math.floor(secs / 60);
      const rem = secs % 60;
      dRefs.roundTimer.textContent = `${mins}:${rem < 10 ? '0' : ''}${rem}`;
    }

    const botStatusText = bv.activeHeal
      ? 'BOT バッテリー回復中'
      : bv.shield <= 0
        ? 'BOT アーマー割れ'
        : `BOT ${Math.ceil(bv.shield)} SHD`;
    if (dRefs.botStatus && (force || this.lastDuelBotStatus !== botStatusText)) {
      this.lastDuelBotStatus = botStatusText;
      dRefs.botStatus.textContent = botStatusText;
      dRefs.botStatus.style.color = bv.activeHeal
        ? '#38bdf8'
        : bv.shield <= 0
          ? '#ff5270'
          : ARMOR_TIER_COLORS[bv.armorTier];
    }
    const botShieldPct = bv.maxShield > 0 ? Math.round((bv.shield / bv.maxShield) * 1000) / 10 : 0;
    if (dRefs.botShieldFill && (force || this.lastDuelBotShieldPct !== botShieldPct)) {
      this.lastDuelBotShieldPct = botShieldPct;
      dRefs.botShieldFill.style.width = `${botShieldPct.toFixed(1)}%`;
      dRefs.botShieldFill.style.backgroundColor = ARMOR_TIER_COLORS[bv.armorTier];
    }

    // Bottom-Left Apex Segmented Evo Shield & HP
    const totalCells = Math.round(pv.maxShield / 25);
    const shieldInt = Math.ceil(pv.shield);
    if (force || this.lastDuelShieldInt !== shieldInt || this.lastDuelTotalCells !== totalCells) {
      this.lastDuelShieldInt = shieldInt;
      this.lastDuelTotalCells = totalCells;
      for (let i = 0; i < dRefs.shieldCells.length; i++) {
        const cellEl = dRefs.shieldCells[i];
        if (!cellEl) continue;
        const parent = cellEl.parentElement;
        if (parent) {
          parent.style.display = i < totalCells ? 'block' : 'none';
        }
        if (i < totalCells) {
          const cellFill = clamp((pv.shield - i * 25) / 25, 0, 1);
          cellEl.style.width = `${(cellFill * 100).toFixed(1)}%`;
          cellEl.style.backgroundColor = shieldColor;
        }
      }
      if (dRefs.shieldValue) {
        dRefs.shieldValue.textContent = String(shieldInt);
        dRefs.shieldValue.style.color = pv.shield > 0 ? shieldColor : '#64748b';
      }
    }

    const hpInt = Math.ceil(pv.hp);
    if (force || this.lastDuelHpInt !== hpInt) {
      this.lastDuelHpInt = hpInt;
      if (dRefs.hpBar) {
        const hpPct = clamp((pv.hp / pv.maxHp) * 100, 0, 100);
        dRefs.hpBar.style.width = `${hpPct.toFixed(1)}%`;
        dRefs.hpBar.style.backgroundColor = pv.hp <= 35 ? '#ff3b5c' : '#f8fafc';
      }
      if (dRefs.hpValue) {
        dRefs.hpValue.textContent = String(hpInt);
        dRefs.hpValue.style.color = pv.hp <= 35 ? '#ff5270' : '#f8fafc';
      }
    }
    if (dRefs.batteryCount && (force || this.lastDuelBat !== pv.batteries)) {
      this.lastDuelBat = pv.batteries;
      dRefs.batteryCount.textContent = String(pv.batteries);
    }
    if (dRefs.syringeCount && (force || this.lastDuelSyr !== pv.syringes)) {
      this.lastDuelSyr = pv.syringes;
      dRefs.syringeCount.textContent = String(pv.syringes);
    }
    if (dRefs.playerCrackOverlay) {
      const showCrack = d.playerCrackFlashSec > 0;
      if (showCrack) {
        this.lastDuelCrackVis = true;
        dRefs.playerCrackOverlay.style.opacity = String(clamp(d.playerCrackFlashSec / 0.65, 0, 0.85));
      } else if (force || this.lastDuelCrackVis) {
        this.lastDuelCrackVis = false;
        dRefs.playerCrackOverlay.style.opacity = '0';
      }
    }

    // Bottom-Right Dual Weapon Slots & Magazine
    const s0 = d.slots[0];
    const s1 = d.slots[1];
    const active = d.slots[d.activeSlot];
    if (dRefs.slot0Name && (force || this.lastDuelSlot0Name !== s0.shortName)) {
      this.lastDuelSlot0Name = s0.shortName;
      dRefs.slot0Name.textContent = s0.shortName;
    }
    if (dRefs.slot1Name && (force || this.lastDuelSlot1Name !== s1.shortName)) {
      this.lastDuelSlot1Name = s1.shortName;
      dRefs.slot1Name.textContent = s1.shortName;
    }
    const sc0 = (
      SCOPE_MAP[this.duelConfig.weaponScopes[s0.weaponId] ?? this.settings.activeScope]?.shortLabel ??
      '1x'
    ).toUpperCase();
    const sc1 = (
      SCOPE_MAP[this.duelConfig.weaponScopes[s1.weaponId] ?? this.settings.activeScope]?.shortLabel ??
      '1x'
    ).toUpperCase();
    if (dRefs.slot0Scope && (force || this.lastDuelSlot0Scope !== sc0)) {
      this.lastDuelSlot0Scope = sc0;
      dRefs.slot0Scope.textContent = sc0;
    }
    if (dRefs.slot1Scope && (force || this.lastDuelSlot1Scope !== sc1)) {
      this.lastDuelSlot1Scope = sc1;
      dRefs.slot1Scope.textContent = sc1;
    }
    const slotChanged = force || this.lastDuelActiveSlot !== d.activeSlot;
    if (slotChanged) {
      this.lastDuelActiveSlot = d.activeSlot;
      if (dRefs.slot0Root) {
        dRefs.slot0Root.style.borderColor = d.activeSlot === 0 ? '#ff3b5c' : 'rgba(255,255,255,0.12)';
        dRefs.slot0Root.style.opacity = d.activeSlot === 0 ? '1' : '0.55';
      }
      if (dRefs.slot1Root) {
        dRefs.slot1Root.style.borderColor = d.activeSlot === 1 ? '#ff3b5c' : 'rgba(255,255,255,0.12)';
        dRefs.slot1Root.style.opacity = d.activeSlot === 1 ? '1' : '0.55';
      }
      if (dRefs.activeAmmoMax) {
        dRefs.activeAmmoMax.textContent = `/ ${active.magSize}`;
      }
    }
    const ammo0Changed = force || this.lastDuelSlot0Ammo !== s0.ammoInMag;
    const ammo1Changed = force || this.lastDuelSlot1Ammo !== s1.ammoInMag;
    if (ammo0Changed) {
      this.lastDuelSlot0Ammo = s0.ammoInMag;
      if (dRefs.slot0Ammo) dRefs.slot0Ammo.textContent = `${s0.ammoInMag}/${s0.magSize}`;
    }
    if (ammo1Changed) {
      this.lastDuelSlot1Ammo = s1.ammoInMag;
      if (dRefs.slot1Ammo) dRefs.slot1Ammo.textContent = `${s1.ammoInMag}/${s1.magSize}`;
    }
    if (dRefs.activeAmmoBig && (slotChanged || (d.activeSlot === 0 ? ammo0Changed : ammo1Changed))) {
      dRefs.activeAmmoBig.textContent = String(active.ammoInMag);
      const lowRatio = active.magSize > 0 ? active.ammoInMag / active.magSize : 1;
      dRefs.activeAmmoBig.style.color =
        active.ammoInMag === 0 ? '#ff3b5c' : lowRatio <= 0.3 ? '#fbbf24' : '#ffffff';
    }

    if (dRefs.reloadBarWrap && dRefs.reloadBarFill && dRefs.reloadLabel) {
      if (d.swapRemainingSec > 0) {
        if (!this.lastDuelReloadVis || force) {
          this.lastDuelReloadVis = true;
          dRefs.reloadBarWrap.style.display = 'block';
        }
        const pct = clamp(1 - d.swapRemainingSec / 0.42, 0, 1) * 100;
        dRefs.reloadBarFill.style.width = `${pct.toFixed(1)}%`;
        dRefs.reloadBarFill.style.backgroundColor = '#38bdf8';
        dRefs.reloadLabel.textContent = `切替 ${active.shortName}`;
      } else if (active.isReloading) {
        if (!this.lastDuelReloadVis || force) {
          this.lastDuelReloadVis = true;
          dRefs.reloadBarWrap.style.display = 'block';
        }
        const pct =
          clamp(1 - active.reloadRemainingSec / Math.max(0.1, active.reloadDurationSec), 0, 1) *
          100;
        dRefs.reloadBarFill.style.width = `${pct.toFixed(1)}%`;
        dRefs.reloadBarFill.style.backgroundColor = '#fbbf24';
        dRefs.reloadLabel.textContent = `リロード ${active.reloadRemainingSec.toFixed(1)}s`;
      } else if (force || this.lastDuelReloadVis) {
        this.lastDuelReloadVis = false;
        dRefs.reloadBarWrap.style.display = 'none';
      }
    }

    // Center Radial Directional Hit Indicator Arc
    if (dRefs.hitArcRoot) {
      if (d.hitDirectionAlpha > 0.01) {
        this.lastDuelHitArcVis = true;
        dRefs.hitArcRoot.style.opacity = d.hitDirectionAlpha.toFixed(3);
        const deg = radToDeg(d.hitDirectionRad);
        dRefs.hitArcRoot.style.transform = `translate(-50%, -50%) rotate(${deg.toFixed(1)}deg)`;
      } else if (force || this.lastDuelHitArcVis) {
        this.lastDuelHitArcVis = false;
        dRefs.hitArcRoot.style.opacity = '0';
      }
    }

    // Center Heal Channel Ring
    if (dRefs.healRingWrap && dRefs.healRingFill && dRefs.healLabel && dRefs.healTime) {
      if (pv.activeHeal) {
        if (!this.lastDuelHealVis || force) {
          this.lastDuelHealVis = true;
          dRefs.healRingWrap.style.display = 'flex';
          dRefs.healRingFill.style.stroke = pv.activeHeal.type === 'battery' ? shieldColor : '#f8fafc';
          dRefs.healLabel.textContent =
            pv.activeHeal.type === 'battery' ? 'シールドバッテリー' : '注射器';
        }
        const frac = clamp(pv.activeHeal.elapsedSec / pv.activeHeal.durationSec, 0, 1);
        const circumference = 2 * Math.PI * 24;
        dRefs.healRingFill.style.strokeDashoffset = (circumference * (1 - frac)).toFixed(1);
        dRefs.healTime.textContent = `${Math.max(0, pv.activeHeal.durationSec - pv.activeHeal.elapsedSec).toFixed(1)}s`;
      } else if (force || this.lastDuelHealVis) {
        this.lastDuelHealVis = false;
        dRefs.healRingWrap.style.display = 'none';
      }
    }

    // Enemy Armor Cracked Micro Badge
    if (dRefs.enemyCrackBadge) {
      if (d.enemyCrackFlashSec > 0) {
        this.lastDuelEnemyCrackVis = true;
        dRefs.enemyCrackBadge.style.opacity = clamp(d.enemyCrackFlashSec / 0.3, 0, 1).toFixed(2);
      } else if (force || this.lastDuelEnemyCrackVis) {
        this.lastDuelEnemyCrackVis = false;
        dRefs.enemyCrackBadge.style.opacity = '0';
      }
    }

    // Slide Momentum Bar
    if (dRefs.slideBarWrap && dRefs.slideBarFill) {
      if (d.playerMove.isSliding) {
        if (!this.lastDuelSlideVis || force) {
          this.lastDuelSlideVis = true;
          dRefs.slideBarWrap.style.display = 'flex';
        }
        const frac = clamp(d.playerMove.slideSpeed / 10.0, 0, 1) * 100;
        dRefs.slideBarFill.style.width = `${frac.toFixed(1)}%`;
      } else if (force || this.lastDuelSlideVis) {
        this.lastDuelSlideVis = false;
        dRefs.slideBarWrap.style.display = 'none';
      }
    }

    // Round End Intermission Banner
    if (dRefs.roundBannerWrap && dRefs.roundBannerTitle && dRefs.roundBannerSub) {
      if (d.phase === 'round_over' && d.lastRoundOutcome) {
        if (!this.lastDuelBannerVis || force) {
          this.lastDuelBannerVis = true;
          dRefs.roundBannerWrap.style.display = 'flex';
          const won = d.lastRoundOutcome === 'player_win';
          dRefs.roundBannerTitle.textContent = won ? 'ROUND WON' : 'ROUND LOST';
          dRefs.roundBannerTitle.style.color = won ? '#00ff88' : '#ff3b5c';
        }
        dRefs.roundBannerSub.textContent = `${d.playerRounds} - ${d.botRounds} · 次のラウンド開始まで ${Math.max(0, d.intermissionRemainingSec).toFixed(1)}s`;
      } else if (force || this.lastDuelBannerVis) {
        this.lastDuelBannerVis = false;
        dRefs.roundBannerWrap.style.display = 'none';
      }
    }

    this.duelHudDirty = false;

    // Pooled Floating / Stacked Damage Numbers (cached viewport & dirty-checked DOM writes)
    const vw = this.arena.viewportWidth;
    const vh = this.arena.viewportHeight;
    for (let i = 0; i < DAMAGE_NUMBER_POOL_SIZE; i++) {
      const node = dRefs.damageNodes[i];
      if (!node) continue;
      const item = d.damagePool[i];
      if (!item || !item.active) {
        if (this.damageNodeVis[i] !== 0 || force) {
          this.damageNodeVis[i] = 0;
          node.style.display = 'none';
        }
        continue;
      }
      _projPos.set(item.worldX, item.worldY, item.worldZ).project(this.arena.camera);
      if (_projPos.z > 1) {
        if (this.damageNodeVis[i] !== 0 || force) {
          this.damageNodeVis[i] = 0;
          node.style.display = 'none';
        }
        continue;
      }
      const sx = (_projPos.x * 0.5 + 0.5) * vw;
      const sy = (-_projPos.y * 0.5 + 0.5) * vh;
      const alpha = clamp(1 - item.ageSec / item.maxAgeSec, 0, 1);
      if (this.damageNodeVis[i] !== 1 || force) {
        this.damageNodeVis[i] = 1;
        node.style.display = 'block';
      }
      node.style.transform = `translate3d(${sx.toFixed(0)}px, ${sy.toFixed(0)}px, 0) translate(-50%, -50%)`;
      node.style.opacity = alpha.toFixed(2);
      if (this.damageNodeColor[i] !== item.color || force) {
        this.damageNodeColor[i] = item.color;
        node.style.color = item.color;
      }
      const hsFlag = item.isHeadshot ? 1 : 0;
      if (this.damageNodeHs[i] !== hsFlag || force) {
        this.damageNodeHs[i] = hsFlag;
        node.style.fontSize = item.isHeadshot ? '22px' : '18px';
      }
      const txt = item.isHeadshot ? `${item.amount}!` : String(item.amount);
      if (this.damageNodeText[i] !== txt || force) {
        this.damageNodeText[i] = txt;
        node.textContent = txt;
      }
    }
  }

  private updateBuildHudRefs(bRefs: BuildHudRefs): void {
    const b = this.buildDirector;
    const isBoxFight = b.config.subMode === 'boxfight';

    if (isBoxFight) {
      if (bRefs.playerScore) bRefs.playerScore.textContent = String(b.playerRounds);
      if (bRefs.botScore) bRefs.botScore.textContent = String(b.botRounds);
      const targetWins = DUEL_FORMAT_ROUNDS_TO_WIN[b.config.format];
      if (bRefs.roundLabel) {
        bRefs.roundLabel.textContent = `BOX FIGHT R${b.roundNumber} · ${DUEL_DIFFICULTY_LABELS[b.config.difficulty]}${targetWins > 0 ? ` (${targetWins}先)` : ' (ENDLESS)'}`;
      }
      if (bRefs.roundTimer) {
        const secs = Math.floor(b.roundElapsedSec);
        const mins = Math.floor(secs / 60);
        const rem = secs % 60;
        bRefs.roundTimer.textContent = `${mins}:${rem < 10 ? '0' : ''}${rem}`;
      }
      if (bRefs.botStatus) {
        bRefs.botStatus.textContent =
          b.botShield <= 0 ? `BOT CRACKED (${Math.ceil(b.botHp)} HP)` : `BOT ${Math.ceil(b.botShield)} SHD`;
        bRefs.botStatus.style.color = b.botShield <= 0 ? '#ff5270' : '#38bdf8';
      }
      if (bRefs.botShieldFill) {
        bRefs.botShieldFill.style.width = `${clamp(b.botShield, 0, 100).toFixed(1)}%`;
      }
    } else {
      if (bRefs.freebuildPieces) bRefs.freebuildPieces.textContent = String(b.piecesPlaced);
      if (bRefs.freebuildEdits) bRefs.freebuildEdits.textContent = String(b.editsCompleted);
      if (bRefs.freebuildAvgEdit) {
        bRefs.freebuildAvgEdit.textContent =
          b.editsCompleted > 0 ? `${Math.round(b.getAvgEditMs())}ms` : '--';
      }
    }

    if (bRefs.cameraBadge) {
      bRefs.cameraBadge.textContent = `${b.config.cameraView.toUpperCase()} [${formatKeyCodeLabel(b.config.keybinds.toggleCamera)}]`;
    }

    // Bottom-Left Shield + HP
    if (bRefs.shieldBar) bRefs.shieldBar.style.width = `${clamp(b.playerShield, 0, 100).toFixed(1)}%`;
    if (bRefs.shieldValue) bRefs.shieldValue.textContent = String(Math.ceil(b.playerShield));
    if (bRefs.hpBar) {
      bRefs.hpBar.style.width = `${clamp(b.playerHp, 0, 100).toFixed(1)}%`;
      bRefs.hpBar.style.backgroundColor = b.playerHp <= 35 ? '#ff3b5c' : '#10b981';
    }
    if (bRefs.hpValue) bRefs.hpValue.textContent = String(Math.ceil(b.playerHp));

    if (bRefs.playerCrackOverlay) {
      bRefs.playerCrackOverlay.style.opacity =
        b.playerCrackFlashSec > 0 ? String(clamp(b.playerCrackFlashSec / 0.65, 0, 0.82)) : '0';
    }
    if (bRefs.hitArcRoot) {
      if (b.hitDirectionAlpha > 0.01) {
        bRefs.hitArcRoot.style.opacity = b.hitDirectionAlpha.toFixed(3);
        bRefs.hitArcRoot.style.transform = `translate(-50%, -50%) rotate(${radToDeg(b.hitDirectionRad).toFixed(1)}deg)`;
      } else {
        bRefs.hitArcRoot.style.opacity = '0';
      }
    }
    if (bRefs.enemyCrackBadge) {
      bRefs.enemyCrackBadge.style.opacity =
        b.enemyCrackFlashSec > 0 ? clamp(b.enemyCrackFlashSec / 0.3, 0, 1).toFixed(2) : '0';
    }

    // Contextual Edit Prompt & Piece HP Bar
    if (bRefs.editPromptWrap && bRefs.editPromptText) {
      if (b.toolMode === 'edit' && b.activeEdit) {
        bRefs.editPromptWrap.style.display = 'flex';
        bRefs.editPromptText.textContent = b.config.editOnRelease
          ? '左ドラッグでタイル選択 → 離して確定 · 右クリック 即リセット'
          : `左クリックでタイル選択 · [${formatKeyCodeLabel(b.config.keybinds.edit)}] 確定 · 右クリック 即リセット`;
      } else if (b.canEditLookedPiece) {
        bRefs.editPromptWrap.style.display = 'flex';
        bRefs.editPromptText.textContent = `[${formatKeyCodeLabel(b.config.keybinds.edit)}] 建築を編集`;
      } else {
        bRefs.editPromptWrap.style.display = 'none';
      }
    }

    if (bRefs.pieceHpWrap && bRefs.pieceHpFill && bRefs.pieceHpText) {
      const p = b.lookedAtPiece;
      if (p && p.owner !== 'arena') {
        bRefs.pieceHpWrap.style.display = 'flex';
        const pct = clamp((p.hp / p.maxHp) * 100, 0, 100);
        bRefs.pieceHpFill.style.width = `${pct.toFixed(1)}%`;
        bRefs.pieceHpFill.style.backgroundColor = p.owner === 'player' ? '#38bdf8' : '#ff3b5c';
        bRefs.pieceHpText.textContent = `${p.owner === 'player' ? '味方' : '敵'} ${Math.ceil(p.hp)}/${p.maxHp}`;
      } else {
        bRefs.pieceHpWrap.style.display = 'none';
      }
    }

    // Build Slots (Wall / Floor / Ramp / Cone) & 3 Weapon Slots
    const pieceOrder: BuildPieceType[] = ['wall', 'floor', 'ramp', 'cone'];
    for (let i = 0; i < 4; i++) {
      const el = bRefs.buildSlots[i];
      if (!el) continue;
      const active = b.toolMode === 'build' && b.selectedPiece === pieceOrder[i];
      el.style.borderColor = active ? '#38bdf8' : 'rgba(255,255,255,0.12)';
      el.style.backgroundColor = active ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.03)';
      el.style.opacity = active ? '1' : '0.72';
    }

    const activeSlot = b.getActiveSlot();
    for (let i = 0; i < 3; i++) {
      const el = bRefs.weaponSlots[i];
      const ammoEl = bRefs.weaponAmmoTexts[i];
      const slot = b.slots[i];
      if (el) {
        const active = b.toolMode === 'weapon' && b.activeWeaponSlot === i;
        el.style.borderColor = active ? '#ff3b5c' : 'rgba(255,255,255,0.12)';
        el.style.backgroundColor = active ? 'rgba(255,59,92,0.18)' : 'rgba(255,255,255,0.03)';
        el.style.opacity = active ? '1' : '0.62';
      }
      if (ammoEl) {
        ammoEl.textContent = `${slot.ammoInMag}/${slot.magSize}`;
      }
    }

    if (bRefs.activeAmmoBig) {
      bRefs.activeAmmoBig.textContent =
        b.toolMode === 'build' ? 'BUILD' : b.toolMode === 'edit' ? 'EDIT' : String(activeSlot.ammoInMag);
      bRefs.activeAmmoBig.style.color =
        b.toolMode === 'build'
          ? '#38bdf8'
          : b.toolMode === 'edit'
            ? '#facc15'
            : activeSlot.ammoInMag === 0
              ? '#ff3b5c'
              : '#ffffff';
    }
    if (bRefs.activeAmmoMax) {
      bRefs.activeAmmoMax.textContent =
        b.toolMode === 'weapon' ? `/ ${activeSlot.magSize}` : '∞ MATS';
    }

    if (bRefs.reloadBarWrap && bRefs.reloadBarFill && bRefs.reloadLabel) {
      if (b.toolMode === 'weapon' && activeSlot.isReloading) {
        bRefs.reloadBarWrap.style.display = 'block';
        const pct =
          clamp(1 - activeSlot.reloadRemainingSec / Math.max(0.1, activeSlot.reloadDurationSec), 0, 1) * 100;
        bRefs.reloadBarFill.style.width = `${pct.toFixed(1)}%`;
        bRefs.reloadLabel.textContent = `リロード ${activeSlot.reloadRemainingSec.toFixed(1)}s`;
      } else {
        bRefs.reloadBarWrap.style.display = 'none';
      }
    }

    if (bRefs.roundBannerWrap && bRefs.roundBannerTitle && bRefs.roundBannerSub) {
      if (b.phase === 'round_over' && b.lastRoundOutcome) {
        bRefs.roundBannerWrap.style.display = 'flex';
        const won = b.lastRoundOutcome === 'player_win';
        bRefs.roundBannerTitle.textContent = won ? 'ROUND WON' : 'ROUND LOST';
        bRefs.roundBannerTitle.style.color = won ? '#00ff88' : '#ff3b5c';
        bRefs.roundBannerSub.textContent = `${b.playerRounds} - ${b.botRounds} · 次のラウンドまで ${Math.max(0, b.intermissionRemainingSec).toFixed(1)}s`;
      } else {
        bRefs.roundBannerWrap.style.display = 'none';
      }
    }

    // Floating Damage Numbers
    const vw = this.arena.viewportWidth;
    const vh = this.arena.viewportHeight;
    for (let i = 0; i < DAMAGE_NUMBER_POOL_SIZE; i++) {
      const node = bRefs.damageNodes[i];
      if (!node) continue;
      const item = b.damagePool[i];
      if (!item || !item.active) {
        node.style.display = 'none';
        continue;
      }
      _projPos.set(item.worldX, item.worldY, item.worldZ).project(this.arena.camera);
      if (_projPos.z > 1) {
        node.style.display = 'none';
        continue;
      }
      const sx = (_projPos.x * 0.5 + 0.5) * vw;
      const sy = (-_projPos.y * 0.5 + 0.5) * vh;
      const alpha = clamp(1 - item.ageSec / item.maxAgeSec, 0, 1);
      node.style.display = 'block';
      node.style.transform = `translate3d(${sx.toFixed(0)}px, ${sy.toFixed(0)}px, 0) translate(-50%, -50%)`;
      node.style.opacity = alpha.toFixed(2);
      node.style.color = item.color;
      node.style.fontSize = item.isHeadshot ? '24px' : '19px';
      node.textContent = item.isHeadshot ? `${item.amount}!` : String(item.amount);
    }

    this.buildHudDirty = false;
  }

  private computeOnePercentLowMs(): number {
    const n = this.frameTimeCount;
    if (n <= 0) return 0;
    const buf = this.frameTimesSortBuf;
    for (let i = 0; i < n; i++) {
      buf[i] = this.frameTimesMs[i];
    }
    const view = buf.subarray(0, n);
    view.sort();
    const idx = Math.min(n - 1, Math.floor(n * 0.99));
    return view[idx];
  }

  public dispose(): void {
    this.disposed = true;
    if (this.useTimeoutId) {
      window.clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    document.removeEventListener('fullscreenchange', this.onFullscreenChangeBound);
    this.clearEntities();
    this.buildRenderer.dispose();
    this.combat.dispose();
    this.input.dispose();
    this.audio.dispose();
    this.arena.dispose();
  }
}
