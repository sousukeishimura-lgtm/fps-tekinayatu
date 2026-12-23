import * as THREE from 'three';
import type {
  BallisticsType,
  CombatOverrideSettings,
  HitPart,
  WeaponProfile,
  WeaponRecoilConfig,
} from '../types/profiles';
import type { TargetPartUserData } from './TargetEntity';

export interface EffectiveWeaponConfig {
  id: string;
  name: string;
  fireMode: 'auto' | 'semi';
  rpm: number;
  fireIntervalSec: number;
  damage: number;
  magSize: number;
  reloadTimeSec: number;
  ballisticsType: BallisticsType;
  projectileSpeed: number;
  gravity: number;
  recoilEnabled: boolean;
  recoilScale: number;
  recoil: WeaponRecoilConfig;
  smoothingEnabled: boolean;
  smoothingThresholdDegPerSec: number;
  smoothingReductionRatio: number;
}

function safeFinite(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

export function resolveEffectiveWeapon(
  weapon: WeaponProfile,
  overrides: CombatOverrideSettings,
): EffectiveWeaponConfig {
  const ballisticsType: BallisticsType =
    overrides.ballistics === 'scenario' ? weapon.ballistics.type : overrides.ballistics;

  const recoilEnabled =
    overrides.recoil === 'scenario' ? weapon.recoil.enabled : overrides.recoil === 'on';

  const smoothingEnabled =
    overrides.recoilSmoothing === 'scenario'
      ? weapon.recoilSmoothing.enabled
      : overrides.recoilSmoothing === 'on';

  const safeRpm = Math.max(20, Math.min(2400, safeFinite(weapon.rpm, 600)));
  const safeDamage = Math.max(1, Math.min(500, safeFinite(weapon.damage, 14)));
  const safeMagSize = Math.max(0, Math.min(200, Math.floor(safeFinite(weapon.magSize, 28))));
  const safeReload = Math.max(0, Math.min(10, safeFinite(weapon.reloadTimeSec, 1.8)));
  const safeProjSpeed = Math.max(80, safeFinite(weapon.ballistics.projectileSpeed, 600));
  const safeGravity = Math.max(0, safeFinite(weapon.ballistics.gravity, 0));
  const safeThreshold = Math.max(
    0.5,
    safeFinite(
      overrides.smoothingThresholdDegPerSec || weapon.recoilSmoothing.yawSpeedThresholdDegPerSec,
      3.7,
    ),
  );
  const safeRatio = Math.max(
    0,
    Math.min(1, safeFinite(weapon.recoilSmoothing.reductionRatio, 0.9)),
  );
  const safeRecoilScale = Math.max(0.2, Math.min(3.0, safeFinite(overrides.recoilScale, 1.0)));

  return {
    id: weapon.id,
    name: weapon.name,
    fireMode: weapon.fireMode,
    rpm: safeRpm,
    fireIntervalSec: 60 / safeRpm,
    damage: safeDamage,
    magSize: safeMagSize,
    reloadTimeSec: safeReload,
    ballisticsType,
    projectileSpeed: safeProjSpeed,
    gravity: safeGravity,
    recoilEnabled,
    recoilScale: safeRecoilScale,
    recoil: weapon.recoil,
    smoothingEnabled,
    smoothingThresholdDegPerSec: safeThreshold,
    smoothingReductionRatio: safeRatio,
  };
}

/**
 * Apex Legends Recoil Smoothing model:
 * When the player's horizontal yaw speed exceeds thresholdDegPerSec (~3.7°/sec in Apex),
 * vertical recoil is reduced by reductionRatio (90%–92%).
 */
export function computeRecoilSmoothingFactor(
  absYawDegPerSec: number,
  thresholdDegPerSec: number,
  reductionRatio: number,
  enabled: boolean,
): { active: boolean; verticalMultiplier: number } {
  if (!enabled || !Number.isFinite(absYawDegPerSec)) {
    return { active: false, verticalMultiplier: 1.0 };
  }
  const safeThresh = Math.max(0.1, safeFinite(thresholdDegPerSec, 3.7));
  const active = absYawDegPerSec >= safeThresh;
  if (!active) {
    return { active: false, verticalMultiplier: 1.0 };
  }
  const safeRatio = Math.max(0, Math.min(1, safeFinite(reductionRatio, 0.9)));
  return { active: true, verticalMultiplier: 1.0 - safeRatio };
}

/**
 * Computes one shot's camera kick [yawDeg, pitchDeg] from pattern array or fallback values.
 * `rngSymmetric` is an optional value in [-1, 1] for deterministic unit testing.
 */
export function computeRecoilStep(
  shotIndex: number,
  recoil: WeaponRecoilConfig,
  verticalMultiplier: number,
  rngSymmetric?: number,
  recoilScale = 1.0,
): { yawDeg: number; pitchDeg: number } {
  const rand = rngSymmetric ?? Math.random() * 2 - 1;
  const scale = Math.max(0, safeFinite(recoilScale, 1.0));
  const vMult = safeFinite(verticalMultiplier, 1.0);
  const jitterScale = safeFinite(recoil.horizontalJitterDeg, 0);
  if (recoil.pattern && recoil.pattern.length > 0) {
    const idx = Math.max(0, Math.min(shotIndex, recoil.pattern.length - 1));
    const [patYaw, patPitch] = recoil.pattern[idx];
    const jitter = rand * jitterScale * 0.35;
    return {
      yawDeg: (safeFinite(patYaw, 0) + jitter) * scale,
      pitchDeg: safeFinite(patPitch, 0) * vMult * scale,
    };
  }
  return {
    yawDeg: rand * jitterScale * scale,
    pitchDeg: safeFinite(recoil.verticalPerShotDeg, 0) * vMult * scale,
  };
}

/**
 * Integrates one projectile substep with constant downward gravity.
 */
export function advanceProjectilePosition(
  pos: { x: number; y: number; z: number },
  vel: { x: number; y: number; z: number },
  gravity: number,
  dt: number,
  nextOut: { x: number; y: number; z: number },
): void {
  if (!Number.isFinite(dt) || dt <= 0) {
    nextOut.x = pos.x;
    nextOut.y = pos.y;
    nextOut.z = pos.z;
    return;
  }
  const safeG = Math.max(0, safeFinite(gravity, 0));
  const halfDtSq = 0.5 * dt * dt;
  nextOut.x = pos.x + vel.x * dt;
  nextOut.y = pos.y + vel.y * dt - safeG * halfDtSq;
  nextOut.z = pos.z + vel.z * dt;
  vel.y -= safeG * dt;
}

export interface CombatHitInfo {
  entityId: number;
  hitPart: HitPart;
  distance: number;
  point: THREE.Vector3;
  weaponId?: string;
}

interface PooledProjectile {
  active: boolean;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  gravity: number;
  ageSec: number;
  maxAgeSec: number;
  weaponId: string;
  tracer: THREE.Mesh;
}

interface PooledEnemyTracer {
  active: boolean;
  ageSec: number;
  maxAgeSec: number;
  mesh: THREE.Mesh;
}

const PROJECTILE_POOL_SIZE = 48;
const ENEMY_TRACER_POOL_SIZE = 16;
const _ndcCenter = new THREE.Vector2(0, 0);
const _segDir = new THREE.Vector3();
const _nextPos = new THREE.Vector3();
const _camOrigin = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _tracerFrom = new THREE.Vector3();
const _tracerTo = new THREE.Vector3();
const _tracerMid = new THREE.Vector3();
const _tracerDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _rayHitsScratch: THREE.Intersection[] = [];
const _coverHitsScratch: THREE.Intersection[] = [];

export class CombatSystem {
  public readonly tracersGroup: THREE.Group;

  private readonly pool: PooledProjectile[] = [];
  private readonly enemyTracers: PooledEnemyTracer[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly tracerGeo: THREE.SphereGeometry;
  private readonly tracerMat: THREE.MeshBasicMaterial;
  private readonly enemyTracerGeo: THREE.CylinderGeometry;
  private readonly enemyTracerMat: THREE.MeshBasicMaterial;
  private showTracers = true;
  private nextProjectileCursor = 0;
  private nextEnemyTracerCursor = 0;

  // Magazine & recoil state
  private ammoInMag = 0;
  private reloadTimerSec = 0;
  private shotIndex = 0;
  private lastShotTimeSec = -10;
  private smoothingActiveLastShot = false;
  private smoothingShotsCount = 0;
  private recoilShotsCount = 0;

  constructor(showTracers: boolean) {
    this.showTracers = showTracers;
    this.tracersGroup = new THREE.Group();

    this.tracerGeo = new THREE.SphereGeometry(0.032, 6, 5);
    this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });

    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const tracer = new THREE.Mesh(this.tracerGeo, this.tracerMat);
      tracer.visible = false;
      this.tracersGroup.add(tracer);
      this.pool.push({
        active: false,
        pos: new THREE.Vector3(),
        prevPos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        gravity: 0,
        ageSec: 0,
        maxAgeSec: 1.5,
        weaponId: '',
        tracer,
      });
    }

    this.enemyTracerGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 5);
    this.enemyTracerMat = new THREE.MeshBasicMaterial({
      color: 0xff5a36,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    for (let i = 0; i < ENEMY_TRACER_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(this.enemyTracerGeo, this.enemyTracerMat);
      mesh.visible = false;
      this.tracersGroup.add(mesh);
      this.enemyTracers.push({
        active: false,
        ageSec: 0,
        maxAgeSec: 0.1,
        mesh,
      });
    }
  }

  public setShowTracers(show: boolean): void {
    this.showTracers = show;
    if (!show) {
      for (let i = 0; i < this.pool.length; i++) {
        this.pool[i].tracer.visible = false;
      }
    }
  }

  public resetSession(weapon: EffectiveWeaponConfig): void {
    this.clearProjectiles();
    this.ammoInMag = weapon.magSize;
    this.reloadTimerSec = 0;
    this.shotIndex = 0;
    this.lastShotTimeSec = -10;
    this.smoothingActiveLastShot = false;
    this.smoothingShotsCount = 0;
    this.recoilShotsCount = 0;
  }

  public clearProjectiles(): void {
    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i].active = false;
      this.pool[i].tracer.visible = false;
    }
    for (let i = 0; i < this.enemyTracers.length; i++) {
      this.enemyTracers[i].active = false;
      this.enemyTracers[i].mesh.visible = false;
    }
  }

  public spawnEnemyTracer(
    fromX: number,
    fromY: number,
    fromZ: number,
    toX: number,
    toY: number,
    toZ: number,
  ): void {
    let slot: PooledEnemyTracer | null = null;
    for (let i = 0; i < this.enemyTracers.length; i++) {
      if (!this.enemyTracers[i].active) {
        slot = this.enemyTracers[i];
        break;
      }
    }
    if (!slot) {
      slot = this.enemyTracers[this.nextEnemyTracerCursor];
      this.nextEnemyTracerCursor = (this.nextEnemyTracerCursor + 1) % this.enemyTracers.length;
    }
    _tracerFrom.set(fromX, fromY, fromZ);
    _tracerTo.set(toX, toY, toZ);
    _tracerDir.subVectors(_tracerTo, _tracerFrom);
    const len = _tracerDir.length();
    if (len < 0.2) return;

    _tracerMid.addVectors(_tracerFrom, _tracerTo).multiplyScalar(0.5);
    _tracerDir.divideScalar(len);

    slot.active = true;
    slot.ageSec = 0;
    slot.maxAgeSec = 0.095;
    slot.mesh.position.copy(_tracerMid);
    slot.mesh.scale.set(1, Math.min(len, 28), 1);
    slot.mesh.quaternion.setFromUnitVectors(_upAxis, _tracerDir);
    slot.mesh.visible = true;
  }

  public stepEnemyTracers(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    for (let i = 0; i < this.enemyTracers.length; i++) {
      const t = this.enemyTracers[i];
      if (!t.active) continue;
      t.ageSec += dt;
      if (t.ageSec >= t.maxAgeSec) {
        t.active = false;
        t.mesh.visible = false;
      }
    }
  }

  public getAmmoState(): { ammoInMag: number; isReloading: boolean; reloadRemainingSec: number } {
    return {
      ammoInMag: this.ammoInMag,
      isReloading: this.reloadTimerSec > 0,
      reloadRemainingSec: this.reloadTimerSec,
    };
  }

  public getSmoothingStats(): { activePct: number | null; lastActive: boolean } {
    return {
      activePct:
        this.recoilShotsCount > 0
          ? (this.smoothingShotsCount / this.recoilShotsCount) * 100
          : null,
      lastActive: this.smoothingActiveLastShot,
    };
  }

  public updateReload(dt: number, weapon: EffectiveWeaponConfig): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.reloadTimerSec > 0) {
      this.reloadTimerSec -= dt;
      if (this.reloadTimerSec <= 0) {
        this.reloadTimerSec = 0;
        this.ammoInMag = weapon.magSize;
        this.shotIndex = 0;
      }
    }
  }

  public resetRecoilPattern(): void {
    this.shotIndex = 0;
  }

  /**
   * Fires one shot from the camera center. Returns recoil kick angles in degrees
   * (zero when recoil is disabled) and calls onHit immediately for hitscan.
   * When `occluderMeshes` are provided (e.g. Duel tactical cover), shots hitting cover first are blocked.
   */
  public fireShot(opts: {
    camera: THREE.PerspectiveCamera;
    weapon: EffectiveWeaponConfig;
    hitMeshes: THREE.Object3D[];
    occluderMeshes?: THREE.Object3D[];
    externalAmmoManaged?: boolean;
    elapsedPlaySec: number;
    absYawDegPerSec: number;
    onHit: (hit: CombatHitInfo) => void;
  }): { fired: boolean; recoilYawDeg: number; recoilPitchDeg: number; smoothingActive: boolean } {
    const {
      camera,
      weapon,
      hitMeshes,
      occluderMeshes,
      externalAmmoManaged,
      elapsedPlaySec,
      absYawDegPerSec,
      onHit,
    } = opts;

    if (!externalAmmoManaged) {
      if (this.reloadTimerSec > 0) {
        return { fired: false, recoilYawDeg: 0, recoilPitchDeg: 0, smoothingActive: false };
      }

      if (weapon.magSize > 0) {
        if (this.ammoInMag <= 0) {
          this.reloadTimerSec = Math.max(0.2, weapon.reloadTimeSec);
          return { fired: false, recoilYawDeg: 0, recoilPitchDeg: 0, smoothingActive: false };
        }
        this.ammoInMag -= 1;
        if (this.ammoInMag <= 0) {
          this.reloadTimerSec = Math.max(0.2, weapon.reloadTimeSec);
        }
      }
    }

    // Reset recoil pattern if burst paused > 0.35s
    if (elapsedPlaySec - this.lastShotTimeSec > 0.35) {
      this.shotIndex = 0;
    }
    this.lastShotTimeSec = elapsedPlaySec;

    if (weapon.ballisticsType === 'hitscan') {
      if (hitMeshes.length > 0) {
        this.raycaster.near = 0;
        this.raycaster.far = 120;
        this.raycaster.setFromCamera(_ndcCenter, camera);

        let maxDist = 120;
        if (occluderMeshes && occluderMeshes.length > 0) {
          _coverHitsScratch.length = 0;
          this.raycaster.intersectObjects(occluderMeshes, false, _coverHitsScratch);
          if (_coverHitsScratch.length > 0) {
            maxDist = _coverHitsScratch[0].distance;
          }
          _coverHitsScratch.length = 0;
        }

        _rayHitsScratch.length = 0;
        this.raycaster.intersectObjects(hitMeshes, false, _rayHitsScratch);
        if (_rayHitsScratch.length > 0) {
          const hit = _rayHitsScratch[0];
          if (hit.distance < maxDist) {
            const data = hit.object.userData as TargetPartUserData | undefined;
            if (data && typeof data.entityId === 'number') {
              onHit({
                entityId: data.entityId,
                hitPart: data.hitPart,
                distance: hit.distance,
                point: hit.point,
                weaponId: weapon.id,
              });
            }
          }
        }
        _rayHitsScratch.length = 0;
      }
    } else {
      // Spawn pooled physical projectile tagged with the exact firing weapon ID
      camera.getWorldPosition(_camOrigin);
      camera.getWorldDirection(_camForward);
      this.spawnProjectile(
        _camOrigin,
        _camForward,
        weapon.projectileSpeed,
        weapon.gravity,
        weapon.id,
      );
    }

    // Compute recoil + Apex recoil smoothing
    const smooth = computeRecoilSmoothingFactor(
      absYawDegPerSec,
      weapon.smoothingThresholdDegPerSec,
      weapon.smoothingReductionRatio,
      weapon.smoothingEnabled,
    );
    this.smoothingActiveLastShot = smooth.active;

    let recoilYawDeg = 0;
    let recoilPitchDeg = 0;
    if (weapon.recoilEnabled) {
      this.recoilShotsCount += 1;
      if (smooth.active) this.smoothingShotsCount += 1;
      const step = computeRecoilStep(
        this.shotIndex,
        weapon.recoil,
        smooth.verticalMultiplier,
        undefined,
        weapon.recoilScale,
      );
      recoilYawDeg = step.yawDeg;
      recoilPitchDeg = step.pitchDeg;
    }
    this.shotIndex += 1;

    return {
      fired: true,
      recoilYawDeg,
      recoilPitchDeg,
      smoothingActive: smooth.active,
    };
  }

  private spawnProjectile(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    speed: number,
    gravity: number,
    weaponId: string,
  ): void {
    let slot: PooledProjectile | null = null;
    for (let i = 0; i < this.pool.length; i++) {
      if (!this.pool[i].active) {
        slot = this.pool[i];
        break;
      }
    }
    if (!slot) {
      slot = this.pool[this.nextProjectileCursor];
      this.nextProjectileCursor = (this.nextProjectileCursor + 1) % this.pool.length;
    }

    slot.active = true;
    slot.pos.copy(origin);
    slot.prevPos.copy(origin);
    slot.vel.copy(forward).multiplyScalar(Math.max(80, safeFinite(speed, 600)));
    slot.gravity = Math.max(0, safeFinite(gravity, 0));
    slot.ageSec = 0;
    slot.maxAgeSec = 1.4;
    slot.weaponId = weaponId;
    slot.tracer.position.copy(origin);
    slot.tracer.visible = this.showTracers;
  }

  /**
   * Advances all active projectiles using prevPos -> nextPos segment raycasts
   * so high-speed bullets never tunnel through thin humanoid hitboxes or cover.
   */
  public stepProjectiles(
    dt: number,
    hitMeshes: THREE.Object3D[],
    onHit: (hit: CombatHitInfo) => void,
    occluderMeshes?: THREE.Object3D[],
  ): void {
    if (!Number.isFinite(dt) || dt <= 0) return;

    this.stepEnemyTracers(dt);

    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.prevPos.copy(p.pos);
      advanceProjectilePosition(p.pos, p.vel, p.gravity, dt, _nextPos);
      p.pos.copy(_nextPos);
      p.ageSec += dt;

      _segDir.subVectors(p.pos, p.prevPos);
      const lenSq = _segDir.lengthSq();

      let hitFound = false;
      if (lenSq > 1e-10 && (hitMeshes.length > 0 || (occluderMeshes && occluderMeshes.length > 0))) {
        const segLen = Math.sqrt(lenSq);
        _segDir.divideScalar(segLen);
        this.raycaster.near = 0;
        this.raycaster.far = segLen;
        this.raycaster.set(p.prevPos, _segDir);

        let coverDist = segLen + 1;
        if (occluderMeshes && occluderMeshes.length > 0) {
          _coverHitsScratch.length = 0;
          this.raycaster.intersectObjects(occluderMeshes, false, _coverHitsScratch);
          if (_coverHitsScratch.length > 0) {
            coverDist = _coverHitsScratch[0].distance;
          }
          _coverHitsScratch.length = 0;
        }

        let targetHit: THREE.Intersection | null = null;
        if (hitMeshes.length > 0) {
          _rayHitsScratch.length = 0;
          this.raycaster.intersectObjects(hitMeshes, false, _rayHitsScratch);
          if (_rayHitsScratch.length > 0) {
            targetHit = _rayHitsScratch[0];
          }
          _rayHitsScratch.length = 0;
        }

        if (targetHit && targetHit.distance < coverDist) {
          const data = targetHit.object.userData as TargetPartUserData | undefined;
          if (data && typeof data.entityId === 'number') {
            hitFound = true;
            onHit({
              entityId: data.entityId,
              hitPart: data.hitPart,
              distance: targetHit.distance,
              point: targetHit.point,
              weaponId: p.weaponId,
            });
          }
        } else if (coverDist <= segLen) {
          // Blocked by cover wall
          hitFound = true;
        }
      }

      if (
        hitFound ||
        p.ageSec >= p.maxAgeSec ||
        p.pos.y < -0.5 ||
        p.pos.y > 14.5 ||
        p.pos.z < -42 ||
        p.pos.z > 12 ||
        Math.abs(p.pos.x) > 19.5
      ) {
        p.active = false;
        p.tracer.visible = false;
      } else {
        p.tracer.position.copy(p.pos);
        p.tracer.visible = this.showTracers;
      }
    }
  }

  public dispose(): void {
    this.clearProjectiles();
    this.tracerGeo.dispose();
    this.tracerMat.dispose();
    this.enemyTracerGeo.dispose();
    this.enemyTracerMat.dispose();
  }
}
