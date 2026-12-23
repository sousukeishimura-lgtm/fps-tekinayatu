import * as THREE from 'three';
import type {
  BotSpawnBounds,
  CharacterProfile,
  DodgeProfile,
  HitboxOverride,
  HitboxPreset,
  HitPart,
} from '../types/profiles';
import { clamp } from '../math/apexFov';

export interface TargetPartUserData {
  entityId: number;
  hitPart: HitPart;
}

export interface HitboxDimensions {
  preset: HitboxPreset;
  scale: number;
  label: string;
  bodyRadius: number;
  headRadius: number;
  standingHeight: number;
  aimCenterOffsetY: number;
}

export function resolveEffectiveHitbox(
  character: CharacterProfile,
  override: HitboxOverride,
): { preset: HitboxPreset; scale: number; label: string } {
  if (override === 'humanoid_small') {
    return { preset: 'humanoid_small', scale: 1.0, label: '小体格 (1.00)' };
  }
  if (override === 'humanoid_medium') {
    return { preset: 'humanoid_medium', scale: 1.15, label: '中体格 (1.15)' };
  }
  if (override === 'humanoid_large') {
    return { preset: 'humanoid_large', scale: 1.42, label: '大体格 (1.42)' };
  }
  const preset = character.hitboxPreset;
  const label =
    preset === 'humanoid_small'
      ? `小体格 (${character.scale.toFixed(2)})`
      : preset === 'humanoid_medium'
        ? `中体格 (${character.scale.toFixed(2)})`
        : preset === 'humanoid_large'
          ? `大体格 (${character.scale.toFixed(2)})`
          : preset === 'capsule'
            ? 'カプセル'
            : '球体';
  return { preset, scale: character.scale, label };
}

export function computeHitboxDimensions(
  preset: HitboxPreset,
  scale: number,
  label: string,
): HitboxDimensions {
  if (preset === 'sphere') {
    const r = 0.42 * scale;
    return {
      preset,
      scale,
      label,
      bodyRadius: r,
      headRadius: r * 0.3,
      standingHeight: r * 2,
      aimCenterOffsetY: r,
    };
  }
  if (preset === 'capsule') {
    const bodyRadius = 0.39 * scale;
    const standingHeight = 1.92 * scale;
    return {
      preset,
      scale,
      label,
      bodyRadius,
      headRadius: 0.22 * scale,
      standingHeight,
      aimCenterOffsetY: standingHeight * 0.54,
    };
  }
  // Humanoid small / medium / large scaled from Wraith baseline (1.72m tall)
  const isLarge = preset === 'humanoid_large';
  const widthFactor = isLarge ? 1.08 : 1.0;
  const bodyRadius = 0.24 * scale * widthFactor;
  const headRadius = 0.145 * Math.min(scale, 1.24);
  const standingHeight = 1.76 * (isLarge ? 1.08 : preset === 'humanoid_medium' ? 1.03 : 1.0);
  return {
    preset,
    scale,
    label,
    bodyRadius,
    headRadius,
    standingHeight,
    aimCenterOffsetY: standingHeight * 0.58,
  };
}

interface HumanoidRigRefs {
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  pelvis: THREE.Mesh;
  torso: THREE.Mesh;
  shoulders: THREE.Mesh;
  neck: THREE.Mesh;
  head: THREE.Mesh;
  visor: THREE.Mesh;
  baseLegH: number;
  baseTorsoH: number;
  baseHeadR: number;
}

const _flashBodyColor = new THREE.Color(0xffffff);
const _flashHeadColor = new THREE.Color(0xfff3bf);
const _flashLegsColor = new THREE.Color(0x94a3b8);

export class TargetEntity {
  public readonly id: number;
  public readonly root: THREE.Group;
  public readonly shadowDisc: THREE.Mesh;
  public readonly hitMeshes: THREE.Object3D[] = [];
  public readonly dimensions: HitboxDimensions;

  private readonly character: CharacterProfile;
  private readonly dodge: DodgeProfile;
  private readonly bounds: BotSpawnBounds;
  private readonly totalCount: number;

  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly legsMat: THREE.MeshStandardMaterial;
  private readonly headMat: THREE.MeshStandardMaterial;
  private readonly seamMat: THREE.MeshStandardMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly hpBarGroup: THREE.Group;
  private readonly hpFillMesh: THREE.Mesh;
  private readonly baseBodyColor: THREE.Color;
  private readonly baseHeadColor: THREE.Color;
  private readonly baseLegsColor: THREE.Color;

  private readonly humanoidRig: HumanoidRigRefs | null = null;
  private readonly capsuleMesh: THREE.Mesh | null = null;
  private readonly capsuleBandUpper: THREE.Mesh | null = null;
  private readonly capsuleBandLower: THREE.Mesh | null = null;
  private readonly capsuleCapTop: THREE.Mesh | null = null;
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  // Runtime state
  public hp: number;
  public maxHp: number;
  public x = 0;
  public y = 0;
  public z = -18;
  public prevX = 0;
  public prevY = 0;
  public prevZ = -18;
  public vx = 0;
  public vy = 0;
  public isAirborne = false;
  public isCrouching = false;
  public crouchBlend = 0; // 0 = standing, 1 = crouched (~100ms smooth transition)
  public firstHitTimestamp: number | null = null;

  private dir = 1;
  private targetSpeed = 4;
  private strafeTimer = 0.5;
  private crouchTimer = 0;
  private jumpTimer = 1.0;
  private phase = 0;
  private baseZ = -18;
  private flashTimer = 0;
  private hpBarStandingY = 2.0;
  private lastDuelBarColorHex = '';
  private readonly onDirectionChange?: (newDirSign: number) => void;

  constructor(opts: {
    id: number;
    character: CharacterProfile;
    dodge: DodgeProfile;
    bounds: BotSpawnBounds;
    totalCount: number;
    hitboxOverride: HitboxOverride;
    bodyColorHex: string;
    headColorHex: string;
    showHpBar: boolean;
    shadowTexture: THREE.Texture | null;
    onDirectionChange?: (newDirSign: number) => void;
  }) {
    this.id = opts.id;
    this.onDirectionChange = opts.onDirectionChange;
    this.character = opts.character;
    this.dodge = opts.dodge;
    this.bounds = opts.bounds;
    this.totalCount = opts.totalCount;
    this.maxHp = opts.character.maxHp;
    this.hp = opts.character.maxHp;

    const eff = resolveEffectiveHitbox(opts.character, opts.hitboxOverride);
    this.dimensions = computeHitboxDimensions(eff.preset, eff.scale, eff.label);

    this.root = new THREE.Group();
    this.baseBodyColor = new THREE.Color(opts.bodyColorHex);
    this.baseHeadColor = new THREE.Color(opts.headColorHex);
    this.baseLegsColor = this.baseBodyColor.clone().multiplyScalar(0.72);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: this.baseBodyColor.clone(),
      emissive: this.baseBodyColor.clone(),
      emissiveIntensity: 0.34,
      roughness: 0.44,
      metalness: 0.18,
      envMapIntensity: 0.55,
    });
    this.legsMat = new THREE.MeshStandardMaterial({
      color: this.baseLegsColor.clone(),
      emissive: this.baseLegsColor.clone(),
      emissiveIntensity: 0.28,
      roughness: 0.52,
      metalness: 0.16,
      envMapIntensity: 0.45,
    });
    this.headMat = new THREE.MeshStandardMaterial({
      color: this.baseHeadColor.clone(),
      emissive: this.baseHeadColor.clone(),
      emissiveIntensity: 0.38,
      roughness: 0.36,
      metalness: 0.24,
      envMapIntensity: 0.65,
    });
    this.seamMat = new THREE.MeshStandardMaterial({
      color: 0x141923,
      roughness: 0.22,
      metalness: 0.78,
      envMapIntensity: 0.85,
    });
    this.mats.push(this.bodyMat, this.legsMat, this.headMat, this.seamMat);

    const d = this.dimensions;
    if (d.preset === 'capsule') {
      const cylLen = Math.max(0.2, d.standingHeight - d.bodyRadius * 2);
      const capGeo = new THREE.CapsuleGeometry(d.bodyRadius, cylLen, 6, 16);
      const capMesh = new THREE.Mesh(capGeo, this.bodyMat);
      capMesh.position.y = d.standingHeight * 0.5;
      capMesh.userData = { entityId: this.id, hitPart: 'body' } satisfies TargetPartUserData;
      this.root.add(capMesh);

      const beltGeo = new THREE.CylinderGeometry(
        d.bodyRadius * 1.02,
        d.bodyRadius * 1.02,
        0.08,
        16,
      );
      const lowerBand = new THREE.Mesh(beltGeo, this.seamMat);
      lowerBand.position.y = d.standingHeight * 0.45;
      this.root.add(lowerBand);

      const upperBand = new THREE.Mesh(beltGeo, this.seamMat);
      upperBand.position.y = d.standingHeight * 0.72;
      this.root.add(upperBand);

      const capTopGeo = new THREE.SphereGeometry(d.bodyRadius * 0.7, 14, 8);
      const capTop = new THREE.Mesh(capTopGeo, this.legsMat);
      capTop.scale.set(1, 0.45, 1);
      capTop.position.y = d.standingHeight - d.bodyRadius * 0.14;
      this.root.add(capTop);

      this.capsuleMesh = capMesh;
      this.capsuleBandLower = lowerBand;
      this.capsuleBandUpper = upperBand;
      this.capsuleCapTop = capTop;
      this.hitMeshes.push(capMesh);
      this.geos.push(capGeo, beltGeo, capTopGeo);
      this.hpBarStandingY = d.standingHeight + 0.28;
    } else if (d.preset === 'sphere') {
      const sphereGeo = new THREE.SphereGeometry(d.bodyRadius, 18, 14);
      const sphere = new THREE.Mesh(sphereGeo, this.bodyMat);
      sphere.position.y = d.bodyRadius;
      sphere.userData = { entityId: this.id, hitPart: 'body' } satisfies TargetPartUserData;
      this.root.add(sphere);

      const ringGeo = new THREE.TorusGeometry(d.bodyRadius * 0.99, 0.022, 6, 24);
      const ring = new THREE.Mesh(ringGeo, this.seamMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = d.bodyRadius;
      this.root.add(ring);

      const coreGeo = new THREE.SphereGeometry(d.bodyRadius * 0.28, 10, 8);
      const core = new THREE.Mesh(coreGeo, this.headMat);
      core.position.set(0, d.bodyRadius, d.bodyRadius * 0.8);
      core.userData = { entityId: this.id, hitPart: 'head' } satisfies TargetPartUserData;
      this.root.add(core);

      this.hitMeshes.push(core, sphere);
      this.geos.push(sphereGeo, ringGeo, coreGeo);
      this.hpBarStandingY = d.bodyRadius * 2 + 0.24;
    } else {
      // Humanoid with distinct Head / Torso / Legs meshes and synced crouch animation
      const baseLegH = d.standingHeight * 0.46;
      const baseTorsoH = d.standingHeight * 0.34;
      const baseHeadR = d.headRadius;

      const legGeo = new THREE.CylinderGeometry(
        d.bodyRadius * 0.42,
        d.bodyRadius * 0.36,
        baseLegH,
        10,
      );
      const leftLeg = new THREE.Mesh(legGeo, this.legsMat);
      leftLeg.position.set(-d.bodyRadius * 0.5, baseLegH * 0.5, 0);
      leftLeg.userData = { entityId: this.id, hitPart: 'legs' } satisfies TargetPartUserData;
      this.root.add(leftLeg);

      const rightLeg = new THREE.Mesh(legGeo, this.legsMat);
      rightLeg.position.set(d.bodyRadius * 0.5, baseLegH * 0.5, 0);
      rightLeg.userData = { entityId: this.id, hitPart: 'legs' } satisfies TargetPartUserData;
      this.root.add(rightLeg);

      const pelvisGeo = new THREE.BoxGeometry(d.bodyRadius * 1.75, 0.11, d.bodyRadius * 1.15);
      const pelvis = new THREE.Mesh(pelvisGeo, this.seamMat);
      pelvis.position.y = baseLegH;
      this.root.add(pelvis);

      const torsoGeo = new THREE.CylinderGeometry(
        d.bodyRadius * 1.24,
        d.bodyRadius * 0.92,
        baseTorsoH,
        12,
      );
      const torso = new THREE.Mesh(torsoGeo, this.bodyMat);
      torso.scale.set(1.08, 1, 0.72);
      torso.position.y = baseLegH + baseTorsoH * 0.5;
      torso.userData = { entityId: this.id, hitPart: 'body' } satisfies TargetPartUserData;
      this.root.add(torso);

      const shoulderGeo = new THREE.BoxGeometry(d.bodyRadius * 2.58, 0.13, d.bodyRadius * 1.05);
      const shoulders = new THREE.Mesh(shoulderGeo, this.bodyMat);
      shoulders.position.y = baseLegH + baseTorsoH - 0.06;
      shoulders.userData = { entityId: this.id, hitPart: 'body' } satisfies TargetPartUserData;
      this.root.add(shoulders);

      const neckGeo = new THREE.CylinderGeometry(
        baseHeadR * 0.44,
        baseHeadR * 0.54,
        0.1,
        10,
      );
      const neck = new THREE.Mesh(neckGeo, this.seamMat);
      neck.position.y = baseLegH + baseTorsoH + 0.03;
      this.root.add(neck);

      const headGeo = new THREE.SphereGeometry(baseHeadR, 14, 12);
      const head = new THREE.Mesh(headGeo, this.headMat);
      head.position.y = baseLegH + baseTorsoH + baseHeadR * 0.94;
      head.userData = { entityId: this.id, hitPart: 'head' } satisfies TargetPartUserData;
      this.root.add(head);

      const visorGeo = new THREE.BoxGeometry(
        baseHeadR * 1.32,
        baseHeadR * 0.28,
        baseHeadR * 0.4,
      );
      const visor = new THREE.Mesh(visorGeo, this.seamMat);
      visor.position.set(0, baseLegH + baseTorsoH + baseHeadR * 0.96, baseHeadR * 0.82);
      this.root.add(visor);

      this.humanoidRig = {
        leftLeg,
        rightLeg,
        pelvis,
        torso,
        shoulders,
        neck,
        head,
        visor,
        baseLegH,
        baseTorsoH,
        baseHeadR,
      };
      this.hitMeshes.push(head, torso, shoulders, leftLeg, rightLeg);
      this.geos.push(legGeo, pelvisGeo, torsoGeo, shoulderGeo, neckGeo, headGeo, visorGeo);
      this.hpBarStandingY = baseLegH + baseTorsoH + baseHeadR * 2.15 + 0.2;
    }

    // Ground contact shadow disc (crucial height cue for airborne targets)
    const shadowSize = Math.max(0.75, d.bodyRadius * 2.8);
    const shadowGeo = new THREE.CircleGeometry(shadowSize * 0.5, 20);
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: opts.shadowTexture ?? undefined,
      color: opts.shadowTexture ? 0xffffff : 0x000000,
      transparent: true,
      depthWrite: false,
      opacity: opts.shadowTexture ? 0.9 : 0.35,
    });
    this.shadowDisc = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.set(0, 0.015, -18);
    this.geos.push(shadowGeo);
    this.mats.push(this.shadowMat);

    // Thin world-space HP bar
    this.hpBarGroup = new THREE.Group();
    const barW = d.preset === 'sphere' ? 0.65 : 0.9;
    const barH = 0.06;
    this.hpBarGroup.position.set(0, this.hpBarStandingY, 0);
    this.hpBarGroup.visible = opts.showHpBar;

    const bgGeo = new THREE.PlaneGeometry(barW + 0.04, barH + 0.04);
    const bgMat = new THREE.MeshBasicMaterial({ color: 0x0b0d12, side: THREE.DoubleSide });
    this.hpBarGroup.add(new THREE.Mesh(bgGeo, bgMat));

    const fillGeo = new THREE.PlaneGeometry(barW, barH);
    fillGeo.translate(barW / 2, 0, 0);
    const fillMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
    this.hpFillMesh = new THREE.Mesh(fillGeo, fillMat);
    this.hpFillMesh.position.set(-barW / 2, 0, 0.005);
    this.hpBarGroup.add(this.hpFillMesh);

    this.root.add(this.hpBarGroup);
    this.geos.push(bgGeo, fillGeo);
    this.mats.push(bgMat, fillMat);

    this.spawn(true);
  }

  public updateColors(bodyHex: string, headHex: string, showHpBar: boolean): void {
    this.baseBodyColor.set(bodyHex);
    this.baseHeadColor.set(headHex);
    this.baseLegsColor.copy(this.baseBodyColor).multiplyScalar(0.72);
    if (this.flashTimer <= 0) {
      this.bodyMat.color.copy(this.baseBodyColor);
      this.bodyMat.emissive.copy(this.baseBodyColor);
      this.headMat.color.copy(this.baseHeadColor);
      this.headMat.emissive.copy(this.baseHeadColor);
      this.legsMat.color.copy(this.baseLegsColor);
      this.legsMat.emissive.copy(this.baseLegsColor);
    }
    this.hpBarGroup.visible = showHpBar;
  }

  public triggerHitFlash(part: HitPart): void {
    this.flashTimer = 0.06;
    if (part === 'head') {
      this.headMat.color.copy(_flashHeadColor);
      this.headMat.emissive.copy(_flashHeadColor);
    } else if (part === 'legs') {
      this.legsMat.color.copy(_flashLegsColor);
      this.legsMat.emissive.copy(_flashLegsColor);
    } else {
      this.bodyMat.color.copy(_flashBodyColor);
      this.bodyMat.emissive.copy(_flashBodyColor);
    }
  }

  public spawn(initial = false): void {
    const b = this.bounds;
    const d = this.dodge;

    this.hp = this.maxHp;
    this.firstHitTimestamp = null;
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.crouchTimer = 0;
    this.flashTimer = 0;
    this.bodyMat.color.copy(this.baseBodyColor);
    this.bodyMat.emissive.copy(this.baseBodyColor);
    this.headMat.color.copy(this.baseHeadColor);
    this.headMat.emissive.copy(this.baseHeadColor);
    this.legsMat.color.copy(this.baseLegsColor);
    this.legsMat.emissive.copy(this.baseLegsColor);
    this.hpFillMesh.scale.x = 1;

    const dist =
      initial && this.totalCount === 1
        ? (b.minDistance + b.maxDistance) * 0.5
        : b.minDistance + Math.random() * (b.maxDistance - b.minDistance);
    this.baseZ = -dist;
    this.z = -dist;

    if (this.totalCount > 1) {
      const span = b.lateralBound * 1.8;
      const baseX = -span / 2 + (this.id / Math.max(1, this.totalCount - 1)) * span;
      if (initial) {
        this.x = baseX;
        this.y = b.maxHeight > 0 ? b.minHeight + (this.id % 3) * 0.72 : 0;
      } else {
        let candidateX = (Math.random() * 2 - 1) * b.lateralBound;
        if (Math.abs(candidateX - this.x) < 2.3) {
          candidateX = clamp(
            candidateX + (candidateX >= 0 ? -3.4 : 3.4),
            -b.lateralBound,
            b.lateralBound,
          );
        }
        this.x = candidateX;
        this.y = b.maxHeight > 0 ? b.minHeight + Math.random() * (b.maxHeight - b.minHeight) : 0;
      }

      if (d.jumpProbability > 0 && d.jumpVelocity > 0 && b.maxHeight > 0) {
        this.vy = Math.random() * d.jumpVelocity * 0.55;
        this.isAirborne = this.y > b.minHeight + 0.05;
        this.jumpTimer = 0.6 + Math.random() * 1.6;
      } else {
        this.vy = 0;
        this.isAirborne = false;
        this.jumpTimer = 1.4 + Math.random() * 1.6;
      }
    } else {
      if (initial) {
        this.x = 0;
      } else {
        const offset = (Math.random() * 2 - 1) * 3.0;
        this.x = clamp(this.x * 0.3 + offset, -b.lateralBound * 0.75, b.lateralBound * 0.75);
      }
      this.y = b.minHeight;
      this.vy = 0;
      this.isAirborne = false;
      this.jumpTimer = 1.2 + Math.random() * 1.6;
    }

    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;

    this.dir = this.id % 2 === 0 ? 1 : -1;
    if (!initial) this.dir = Math.random() < 0.5 ? -1 : 1;
    this.targetSpeed = d.speedMin + Math.random() * (d.speedMax - d.speedMin);
    this.vx = this.dir * this.targetSpeed * (initial ? 0.5 : 0.85);
    this.strafeTimer =
      d.minStrafeTime + Math.random() * (d.maxStrafeTime - d.minStrafeTime);
    this.phase = Math.random() * Math.PI * 2;

    this.applyCrouchPose(0);
  }

  public update(dt: number, playerVx: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const d = this.dodge;
    const b = this.bounds;

    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.phase += dt * 1.15;

    // Strafe transition timer & mirror/anti-mirror bias against player velocity
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      let nextDir = Math.random() < 0.76 ? -this.dir : this.dir;

      if (Math.abs(d.mirrorBias) > 0.01 && Math.abs(playerVx) > 0.5) {
        const playerDir = playerVx > 0 ? 1 : -1;
        if (Math.random() < Math.abs(d.mirrorBias)) {
          nextDir = d.mirrorBias > 0 ? playerDir : -playerDir;
        }
      }

      const prevDir = this.dir;
      this.dir = nextDir;
      if (this.dir !== prevDir && this.onDirectionChange) {
        this.onDirectionChange(this.dir);
      }
      this.targetSpeed = d.speedMin + Math.random() * (d.speedMax - d.speedMin);
      this.strafeTimer =
        d.minStrafeTime + Math.random() * Math.max(0.05, d.maxStrafeTime - d.minStrafeTime);

      // Crouch strafe trigger
      if (
        !this.isAirborne &&
        d.crouchStrafeProbability > 0 &&
        this.dimensions.preset !== 'sphere' &&
        Math.random() < d.crouchStrafeProbability
      ) {
        const [minC, maxC] = d.crouchDurationRange;
        this.isCrouching = true;
        this.crouchTimer = minC + Math.random() * Math.max(0.05, maxC - minC);
      }
    }

    // Crouch duration countdown
    if (this.isCrouching) {
      this.crouchTimer -= dt;
      if (this.crouchTimer <= 0 || this.isAirborne) {
        this.isCrouching = false;
      }
    }

    // Horizontal acceleration & movement
    const crouchSpeedMult = this.isCrouching ? 0.68 : 1.0;
    const desiredVx = this.dir * this.targetSpeed * crouchSpeedMult;
    const maxDeltaV = d.acceleration * dt;
    this.vx += clamp(desiredVx - this.vx, -maxDeltaV, maxDeltaV);
    this.x += this.vx * dt;

    // Wall bounds handling
    if (this.x > b.lateralBound) {
      this.x = b.lateralBound;
      const prevDir = this.dir;
      this.dir = -1;
      if (prevDir !== -1 && this.onDirectionChange) {
        this.onDirectionChange(-1);
      }
      if (d.wallBounce) {
        this.vx = -Math.abs(this.vx) * 0.6;
      } else {
        this.vx = Math.min(this.vx, 0);
      }
    } else if (this.x < -b.lateralBound) {
      this.x = -b.lateralBound;
      const prevDir = this.dir;
      this.dir = 1;
      if (prevDir !== 1 && this.onDirectionChange) {
        this.onDirectionChange(1);
      }
      if (d.wallBounce) {
        this.vx = Math.abs(this.vx) * 0.6;
      } else {
        this.vx = Math.max(this.vx, 0);
      }
    }

    // Depth wave
    if (d.depthMovementRatio > 0) {
      const spanZ = Math.max(0, (b.maxDistance - b.minDistance) * 0.5);
      const ampZ = spanZ * clamp(d.depthMovementRatio, 0, 1);
      const centerZ = this.totalCount > 1 ? this.baseZ : -((b.minDistance + b.maxDistance) * 0.5);
      this.z = clamp(
        centerZ + Math.sin(this.phase * 0.85) * ampZ,
        -b.maxDistance,
        -b.minDistance,
      );
    }

    // Jump & gravity physics
    const floorY = b.minHeight;
    if (d.jumpProbability > 0 && d.jumpVelocity > 0 && d.gravity > 0) {
      if (!this.isAirborne) {
        this.jumpTimer -= dt;
        if (this.jumpTimer <= 0) {
          this.jumpTimer = 0.75 + Math.random() * 1.45;
          if (Math.random() < d.jumpProbability) {
            this.vy = d.jumpVelocity * (0.82 + Math.random() * 0.3);
            this.isAirborne = true;
            this.isCrouching = false;
          }
        }
      }
      if (this.isAirborne) {
        this.y += this.vy * dt;
        this.vy -= d.gravity * dt;
        if (this.y <= floorY) {
          this.y = floorY;
          this.vy = 0;
          this.isAirborne = false;
        }
      }
    } else {
      this.y = floorY;
    }

    // Smooth ~100ms crouch transition applied directly to visual & raycastable hitbox meshes
    const targetCrouch = this.isCrouching ? 1 : 0;
    const k = 1 - Math.exp(-26 * dt);
    this.crouchBlend += (targetCrouch - this.crouchBlend) * k;
    if (Math.abs(this.crouchBlend - targetCrouch) < 0.004) {
      this.crouchBlend = targetCrouch;
    }
    this.applyCrouchPose(this.crouchBlend);

    // Hit flash reset
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashTimer = 0;
        this.bodyMat.color.copy(this.baseBodyColor);
        this.bodyMat.emissive.copy(this.baseBodyColor);
        this.headMat.color.copy(this.baseHeadColor);
        this.headMat.emissive.copy(this.baseHeadColor);
        this.legsMat.color.copy(this.baseLegsColor);
        this.legsMat.emissive.copy(this.baseLegsColor);
      }
    }
  }

  private applyCrouchPose(blend: number): void {
    const ratio = 1 - (1 - this.character.crouchHeightRatio) * blend;

    if (this.humanoidRig) {
      const r = this.humanoidRig;
      // Legs compress cleanly, torso & head lower keeping hitbox 100% synced with visuals
      const legScaleY = Math.max(0.42, 1 - blend * 0.52);
      const currentLegH = r.baseLegH * legScaleY;

      r.leftLeg.scale.y = legScaleY;
      r.leftLeg.position.y = currentLegH * 0.5;
      r.rightLeg.scale.y = legScaleY;
      r.rightLeg.position.y = currentLegH * 0.5;
      r.pelvis.position.y = currentLegH;

      const torsoScaleY = 1 - blend * 0.14;
      const currentTorsoH = r.baseTorsoH * torsoScaleY;
      r.torso.scale.y = torsoScaleY;
      r.torso.position.y = currentLegH + currentTorsoH * 0.5;
      r.shoulders.position.y = currentLegH + currentTorsoH - 0.06;
      r.neck.position.y = currentLegH + currentTorsoH + 0.03;
      const headY = currentLegH + currentTorsoH + r.baseHeadR * 0.94;
      r.head.position.y = headY;
      r.visor.position.y = headY + 0.01;
      this.hpBarGroup.position.y = headY + r.baseHeadR * 1.2 + 0.2;
    } else if (this.capsuleMesh) {
      const h = this.dimensions.standingHeight * ratio;
      this.capsuleMesh.scale.y = ratio;
      this.capsuleMesh.position.y = h * 0.5;
      if (this.capsuleBandLower) this.capsuleBandLower.position.y = h * 0.45;
      if (this.capsuleBandUpper) this.capsuleBandUpper.position.y = h * 0.72;
      if (this.capsuleCapTop) this.capsuleCapTop.position.y = h - this.dimensions.bodyRadius * 0.14 * ratio;
      this.hpBarGroup.position.y = h + 0.28;
    }
  }

  /**
   * Drives TargetEntity directly from DuelDirector (exact XZ, crouch hitbox, and Evo Shield/HP bar).
   */
  public applyExternalDuelPose(
    x: number,
    y: number,
    z: number,
    crouching: boolean,
    dt: number,
    shieldRatio: number,
    hpRatio: number,
    shieldColorHex: string,
  ): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.x = x;
    this.y = y;
    this.z = z;
    this.isCrouching = crouching;

    const targetCrouch = crouching ? 1 : 0;
    const k = 1 - Math.exp(-24 * Math.max(0.001, dt));
    this.crouchBlend += (targetCrouch - this.crouchBlend) * k;
    if (Math.abs(this.crouchBlend - targetCrouch) < 0.004) {
      this.crouchBlend = targetCrouch;
    }
    this.applyCrouchPose(this.crouchBlend);

    // Hit flash reset
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashTimer = 0;
        this.bodyMat.color.copy(this.baseBodyColor);
        this.bodyMat.emissive.copy(this.baseBodyColor);
        this.headMat.color.copy(this.baseHeadColor);
        this.headMat.emissive.copy(this.baseHeadColor);
        this.legsMat.color.copy(this.baseLegsColor);
        this.legsMat.emissive.copy(this.baseLegsColor);
      }
    }

    // World-space bar reflects shield color while armor holds, white/crimson on flesh
    const fillMat = this.hpFillMesh.material as THREE.MeshBasicMaterial;
    const desiredHex = shieldRatio > 0 ? shieldColorHex : hpRatio <= 0.35 ? '#ff3b5c' : '#f8fafc';
    if (desiredHex !== this.lastDuelBarColorHex) {
      this.lastDuelBarColorHex = desiredHex;
      fillMat.color.set(desiredHex);
    }
    this.hpFillMesh.scale.x = clamp(shieldRatio > 0 ? shieldRatio : hpRatio, 0, 1);
  }

  public syncTransform(camX: number, camZ: number, skipHpScale = false): void {
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = Math.atan2(camX - this.x, camZ - this.z);

    this.shadowDisc.position.set(this.x, 0.015, this.z);
    const heightFade = clamp(1 - this.y * 0.14, 0.35, 1.0);
    this.shadowDisc.scale.set(heightFade, heightFade, 1);

    if (!skipHpScale) {
      this.hpFillMesh.scale.x = clamp(this.hp / this.maxHp, 0, 1);
    }
  }

  public dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
