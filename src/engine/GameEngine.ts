import * as THREE from 'three';
import type { ResolvedScenario } from '../types/profiles';
import type {
  GameStateMode,
  PlaylistProgressSnapshot,
  SessionResult,
} from '../types/scenario';
import type { ActiveInputDevice, AppSettings } from '../types/settings';
import {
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
}

export interface EngineCallbacks {
  onStateChange: (mode: GameStateMode) => void;
  onResult: (result: SessionResult) => void;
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
const PLAYER_MIN_Z = -4.5;
const PLAYER_MAX_Z = 5.0;

// Reusable scratch objects to prevent GC inside rAF loop
const _mouseDelta = { dx: 0, dy: 0 };
const _moveSnap: MoveInputSnapshot = {
  forward: 0,
  right: 0,
  jumpJustPressed: false,
  crouchHeld: false,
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
const _centerRaycaster = new THREE.Raycaster();
const _centerRayHits: THREE.Intersection[] = [];
const _zeroNdc = new THREE.Vector2(0, 0);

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
    this.effectiveWeapon = resolveEffectiveWeapon(
      initialResolved.weapon,
      initialSettings.combat,
    );

    this.arena = new ArenaRenderer(container, initialSettings.visual);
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
    this.forceHudRefresh();
  }

  public setPlaylistProgress(progress: PlaylistProgressSnapshot | null): void {
    this.playlistProgress = progress;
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

  public applySettings(next: AppSettings): void {
    const hitboxChanged = next.combat.hitboxOverride !== this.lastHitboxOverride;
    this.settings = next;
    this.lastHitboxOverride = next.combat.hitboxOverride;

    this.audio.configure(next.audio);
    this.arena.updateVisualSettings(next.visual);
    this.combat.setShowTracers(next.combat.showTracers);
    this.effectiveWeapon = resolveEffectiveWeapon(this.resolved.weapon, next.combat);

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

    if (hitboxChanged) {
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

  private recomputeCameraMath(): void {
    const clScale = resolveClFovScale(this.settings);
    const hip = computeHipFov(clScale);
    const mult = getPerOpticMultiplier(this.settings, this.settings.activeScope);
    const ads = computeAdsSpec(this.settings.hipSens, clScale, this.settings.activeScope, mult);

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

    const { scenario, character, dodge } = this.resolved;
    const count = Math.max(1, Math.min(12, scenario.bot.count));
    const shadowTex = this.arena.getShadowTexture();

    for (let i = 0; i < count; i++) {
      const entity = new TargetEntity({
        id: i,
        character,
        dodge,
        bounds: scenario.bot.spawnBounds,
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
    this.startOrRetry(requestLock);
  }

  private resetCameraAndCounters(): void {
    this.playerX = 0;
    this.playerY = 0;
    this.playerZ = 0;
    this.prevCamX = 0;
    this.prevCamY = STANDING_EYE_HEIGHT;
    this.prevCamZ = 0;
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
    this.currentVfovDeg = this.hipVfovDeg;
    this.arena.camera.fov = this.hipVfovDeg;
    this.arena.camera.position.set(0, STANDING_EYE_HEIGHT, 0);
    this.arena.camera.rotation.order = 'YXZ';
    this.arena.camera.rotation.set(0, 0, 0);
    this.arena.camera.updateProjectionMatrix();

    this.combat.resetSession(this.effectiveWeapon);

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
  }

  public startOrRetry(requestLock = true): void {
    const shouldLock =
      requestLock &&
      this.settings.pad.inputDeviceMode !== 'pad' &&
      this.activeDevice !== 'pad';

    if (shouldLock) {
      this.audio.unlock();
    }
    this.input.resetSessionInput();
    this.resetCameraAndCounters();

    for (let i = 0; i < this.entities.length; i++) {
      this.entities[i].spawn(true);
    }
    this.syncEntityTransforms();
    this.arena.scene.updateMatrixWorld(true);

    if (this.settings.countdownSec > 0) {
      this.countdownRemainingSec = this.settings.countdownSec;
      this.lastCountdownInt = this.settings.countdownSec + 1;
      this.setMode('countdown');
      this.input.setModeFlags(true, true);
    } else {
      this.countdownRemainingSec = 0;
      this.setMode('playing');
      this.input.setModeFlags(true, true);
    }

    if (shouldLock) {
      this.arena.canvas.focus();
      this.input.requestPointerLock();
    }

    this.forceHudRefresh();
  }

  public resume(): void {
    if (this.mode !== 'paused') return;
    const shouldLock =
      this.settings.pad.inputDeviceMode !== 'pad' &&
      this.activeDevice !== 'pad';
    if (shouldLock) {
      this.audio.unlock();
    }
    this.input.clearHeldInputs();
    this.setMode(this.countdownRemainingSec > 0 ? 'countdown' : 'playing');
    this.input.setModeFlags(true, true);
    if (shouldLock) {
      this.arena.canvas.focus();
      this.input.requestPointerLock();
    }
    this.forceHudRefresh();
  }

  public pause(): void {
    if (this.mode !== 'playing' && this.mode !== 'countdown') return;
    this.setMode('paused');
    this.input.setModeFlags(false, true);
    this.input.exitPointerLock();
    this.forceHudRefresh();
  }

  public returnToTitle(): void {
    this.setMode('title');
    this.input.setModeFlags(false, false);
    this.input.exitPointerLock();
    this.resetCameraAndCounters();
    for (let i = 0; i < this.entities.length; i++) {
      this.entities[i].spawn(true);
    }
    this.syncEntityTransforms();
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
    this.input.setModeFlags(false, true);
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
      scope: this.settings.activeScope,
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
      activeScope: this.settings.activeScope,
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

    const isPadActive = this.activeDevice === 'pad';
    const wantsAds =
      this.mode === 'playing' && (isPadActive ? _padSnap.adsActive : this.input.isAdsActive());
    const wantsFire =
      this.mode === 'playing' &&
      (this.effectiveWeapon.fireMode === 'auto'
        ? isPadActive
          ? _padSnap.shootHeld
          : this.input.isFiringHeld()
        : isPadActive
          ? _padSnap.shootJustPressed
          : this.input.consumeJustFired());

    if (this.effectiveWeapon.fireMode === 'auto') {
      this.input.consumeJustFired();
    }

    // ------------------------------------------------------------
    // 2. PLAYER MOVEMENT UPDATE (with analog left stick deadzone)
    // ------------------------------------------------------------
    this.prevCamX = this.arena.camera.position.x;
    this.prevCamY = this.arena.camera.position.y;
    this.prevCamZ = this.arena.camera.position.z;

    if (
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

      this.playerX = clamp(this.playerX + this.playerVx * dt, -PLAYER_BOUNDS_X, PLAYER_BOUNDS_X);
      this.playerZ = clamp(this.playerZ + this.playerVz * dt, PLAYER_MIN_Z, PLAYER_MAX_Z);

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
      this.arena.camera.rotation.set(degToRad(this.pitchDeg), degToRad(this.yawDeg), 0);
    }

    // ------------------------------------------------------------
    // 4. TARGET ENTITY DODGE & CROUCH UPDATE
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

    if (this.mode === 'playing' || this.mode === 'title') {
      const simDt = this.mode === 'title' ? dt * 0.45 : dt;
      for (let i = 0; i < this.entities.length; i++) {
        this.entities[i].update(simDt, this.playerVx);
      }
      this.syncEntityTransforms();
    }

    // ------------------------------------------------------------
    // 5. UPDATE MATRIX WORLD (EXACT VISUAL & HITBOX SYNC)
    // ------------------------------------------------------------
    this.arena.scene.updateMatrixWorld(true);

    // ------------------------------------------------------------
    // 6. COMBAT (HITSCAN / PROJECTILE ADVANCE & SEGMENT RAYCAST)
    // ------------------------------------------------------------
    if (this.mode === 'playing') {
      this.elapsedPlaySec += dt;
      this.remainingSec -= dt;
      this.combat.updateReload(dt, this.effectiveWeapon);

      if (this.fireCooldownSec > 0) {
        this.fireCooldownSec -= dt;
      }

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
          this.audio.playShoot();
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

    if (this.hitmarkerTimerSec > 0) {
      this.hitmarkerTimerSec -= dt;
      if (this.hitmarkerTimerSec < 0) this.hitmarkerTimerSec = 0;
    }

    // ------------------------------------------------------------
    // 8. RENDER
    // ------------------------------------------------------------
    this.arena.render();

    this.updateHudRefs(dt);
    this.scheduleNextFrame();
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
      return { errDeg: null, offsetYawDeg: null, offsetPitchDeg: null };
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

    return {
      errDeg: Number.isFinite(bestErr) ? bestErr : null,
      offsetYawDeg: bestYaw,
      offsetPitchDeg: bestPitch,
    };
  }

  private processHit(hit: CombatHitInfo): void {
    const entity = this.entities[hit.entityId];
    if (!entity) return;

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
      refs.adsBadge.style.opacity = this.isAds ? '1' : '0.45';
      refs.adsBadge.textContent = this.isAds
        ? `ADS · ${this.settings.activeScope.toUpperCase()}`
        : 'HIP';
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
      if (this.activeDevice === 'pad') {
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
      const showRs =
        this.settings.combat.showSmoothingIndicator &&
        this.effectiveWeapon.recoilEnabled &&
        this.effectiveWeapon.smoothingEnabled;
      if (showRs) {
        const active = this.currentAbsYawDegPerSec >= this.effectiveWeapon.smoothingThresholdDegPerSec;
        refs.rsIndicator.style.display = 'inline';
        refs.rsIndicator.textContent = active ? 'RS ON' : 'RS';
        refs.rsIndicator.style.color = active ? '#00ff88' : '#64748b';
      } else {
        refs.rsIndicator.style.display = 'none';
      }
    }

    if (refs.ammo) {
      if (this.effectiveWeapon.magSize > 0) {
        const ammoState = this.combat.getAmmoState();
        refs.ammo.style.display = 'inline';
        refs.ammo.textContent = ammoState.isReloading
          ? `RLD ${ammoState.reloadRemainingSec.toFixed(1)}s`
          : `${ammoState.ammoInMag}/${this.effectiveWeapon.magSize}`;
      } else {
        refs.ammo.style.display = 'none';
      }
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
    this.combat.dispose();
    this.input.dispose();
    this.audio.dispose();
    this.arena.dispose();
  }
}
