import * as THREE from 'three';
import { degToRad } from '../math/apexFov';
import type { BuildOwner, BuildPieceType, CardinalDir } from '../types/build';
import {
  BUILD_CELL_SIZE,
  BUILD_FLOOR_HEIGHT,
  sampleConeLocalHeight,
  type BuildGridSystem,
  type BuildPiece,
  type BuildPlacementTarget,
} from './BuildGridSystem';
import type { ActiveEditSession } from './BuildDirector';

interface RenderedPieceEntry {
  mesh: THREE.Mesh;
  version: number;
  owner: BuildOwner;
  lastDamagedRatio: number;
}

function appendBoxTriangles(
  positions: number[],
  normals: number[],
  uvs: number[],
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
): void {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const x0 = cx - hx;
  const x1 = cx + hx;
  const y0 = cy - hy;
  const y1 = cy + hy;
  const z0 = cz - hz;
  const z1 = cz + hz;

  const pushQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    ccx: number, ccy: number, ccz: number,
    dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
    uScale: number, vScale: number,
  ) => {
    // Two triangles: a-b-c, a-c-d
    positions.push(ax, ay, az, bx, by, bz, ccx, ccy, ccz);
    positions.push(ax, ay, az, ccx, ccy, ccz, dx, dy, dz);
    for (let i = 0; i < 6; i++) normals.push(nx, ny, nz);
    uvs.push(0, 0, uScale, 0, uScale, vScale, 0, 0, uScale, vScale, 0, vScale);
  };

  // +Z front
  pushQuad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, sx / BUILD_CELL_SIZE, sy / BUILD_FLOOR_HEIGHT);
  // -Z back
  pushQuad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, sx / BUILD_CELL_SIZE, sy / BUILD_FLOOR_HEIGHT);
  // +X right
  pushQuad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0, sz / BUILD_CELL_SIZE, sy / BUILD_FLOOR_HEIGHT);
  // -X left
  pushQuad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, sz / BUILD_CELL_SIZE, sy / BUILD_FLOOR_HEIGHT);
  // +Y top
  pushQuad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0, sx / BUILD_CELL_SIZE, sz / BUILD_CELL_SIZE);
  // -Y bottom
  pushQuad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0, sx / BUILD_CELL_SIZE, sz / BUILD_CELL_SIZE);
}

function appendQuad(
  positions: number[],
  normals: number[],
  uvs: number[],
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  dx: number, dy: number, dz: number,
): void {
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;

  positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  positions.push(ax, ay, az, cx, cy, cz, dx, dy, dz);
  for (let i = 0; i < 6; i++) normals.push(nx, ny, nz);
  uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
}

function appendTri(
  positions: number[],
  normals: number[],
  uvs: number[],
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
): void {
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  for (let i = 0; i < 3; i++) normals.push(nx, ny, nz);
  uvs.push(0, 0, 1, 0, 0.5, 1);
}

function finalizeGeometry(positions: number[], normals: number[], uvs: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates local-space geometry for a build piece.
 * - Wall: centered in X [0..CELL], Y [0..HEIGHT], Z=0 (for X-axis wall, rotateY(-PI/2) or translate)
 * - Floor/Ramp/Cone: local X in [0..CELL], Y in [0..HEIGHT], Z in [0..CELL]
 */
function buildPieceGeometry(type: BuildPieceType, editMask: number, dir: CardinalDir): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const C = BUILD_CELL_SIZE;
  const H = BUILD_FLOOR_HEIGHT;

  if (type === 'wall') {
    const tileW = C / 3;
    const tileH = H / 3;
    const thick = 0.14;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const bit = row * 3 + col;
        if ((editMask & (1 << bit)) !== 0) continue;
        const cx = (col + 0.5) * tileW;
        const cy = (2 - row + 0.5) * tileH;
        appendBoxTriangles(pos, norm, uv, cx, cy, 0, tileW - 0.015, tileH - 0.015, thick);
      }
    }
    if (pos.length === 0) {
      appendBoxTriangles(pos, norm, uv, C * 0.5, 0.05, 0, C, 0.1, thick);
    }
    return finalizeGeometry(pos, norm, uv);
  }

  if (type === 'floor') {
    const half = C * 0.5;
    const thick = 0.12;
    for (let qz = 0; qz < 2; qz++) {
      for (let qx = 0; qx < 2; qx++) {
        const bit = qz * 2 + qx;
        if ((editMask & (1 << bit)) !== 0) continue;
        appendBoxTriangles(pos, norm, uv, (qx + 0.5) * half, 0.02, (qz + 0.5) * half, half - 0.02, thick, half - 0.02);
      }
    }
    return finalizeGeometry(pos, norm, uv);
  }

  if (type === 'ramp') {
    // Build a crisp architectural ramp slab + 6 subtle stair treads oriented by dir
    const steps = 6;
    const thick = 0.14;
    const xMin = editMask === 2 ? C * 0.5 : 0;
    const xMax = editMask === 1 ? C * 0.5 : C;

    // Build in canonical dir=0 space (ascends from z=C at y=0 to z=0 at y=H), then rotate around cell center!
    const rotY = (lx: number, lz: number): [number, number] => {
      const dx = lx - C * 0.5;
      const dz = lz - C * 0.5;
      switch (dir) {
        case 0: return [dx + C * 0.5, dz + C * 0.5]; // ascends toward -Z
        case 1: return [-dz + C * 0.5, dx + C * 0.5]; // ascends toward +X
        case 2: return [-dx + C * 0.5, -dz + C * 0.5]; // ascends toward +Z
        case 3: return [dz + C * 0.5, -dx + C * 0.5]; // ascends toward -X
      }
    };

    const [p0x, p0z] = rotY(xMin, C);
    const [p1x, p1z] = rotY(xMax, C);
    const [p2x, p2z] = rotY(xMax, 0);
    const [p3x, p3z] = rotY(xMin, 0);

    // Top inclined face
    appendQuad(pos, norm, uv, p0x, 0.04, p0z, p1x, 0.04, p1z, p2x, H, p2z, p3x, H, p3z);
    // Underside face
    appendQuad(pos, norm, uv, p3x, H - thick, p3z, p2x, H - thick, p2z, p1x, -thick * 0.4, p1z, p0x, -thick * 0.4, p0z);
    // Left & right thickness rails
    appendQuad(pos, norm, uv, p0x, -thick * 0.4, p0z, p3x, H - thick, p3z, p3x, H, p3z, p0x, 0.04, p0z);
    appendQuad(pos, norm, uv, p1x, 0.04, p1z, p2x, H, p2z, p2x, H - thick, p2z, p1x, -thick * 0.4, p1z);

    // Subtle crisp step ribs along ramp surface for unmistakable stair read
    for (let s = 1; s < steps; s++) {
      const frac = s / steps;
      const lz = C * (1 - frac);
      const y = frac * H;
      const [sx0, sz0] = rotY(xMin + 0.05, lz);
      const [sx1, sz1] = rotY(xMax - 0.05, lz);
      const [sx2, sz2] = rotY(xMax - 0.05, lz - 0.08);
      const [sx3, sz3] = rotY(xMin + 0.05, lz - 0.08);
      appendQuad(pos, norm, uv, sx0, y + 0.04, sz0, sx1, y + 0.04, sz1, sx2, y + 0.04, sz2, sx3, y + 0.04, sz3);
    }

    return finalizeGeometry(pos, norm, uv);
  }

  // Cone (4-sided pyramid when mask===0, or corner-elevated edited ramp/roof matching sampleConeLocalHeight!)
  const h00 = sampleConeLocalHeight(0, 0, editMask);
  const h10 = sampleConeLocalHeight(1, 0, editMask);
  const h01 = sampleConeLocalHeight(0, 1, editMask);
  const h11 = sampleConeLocalHeight(1, 1, editMask);
  const hMid = sampleConeLocalHeight(0.5, 0.5, editMask);

  // 4 top triangles meeting at center (C/2, hMid, C/2) + underside triangles so visible from below
  const mx = C * 0.5;
  const mz = C * 0.5;
  // North (0,0)-(C,0)-mid
  appendTri(pos, norm, uv, 0, h00, 0, mx, hMid, mz, C, h10, 0);
  appendTri(pos, norm, uv, C, h10 - 0.08, 0, mx, hMid - 0.08, mz, 0, h00 - 0.08, 0);
  // East (C,0)-(C,C)-mid
  appendTri(pos, norm, uv, C, h10, 0, mx, hMid, mz, C, h11, C);
  appendTri(pos, norm, uv, C, h11 - 0.08, C, mx, hMid - 0.08, mz, C, h10 - 0.08, 0);
  // South (C,C)-(0,C)-mid
  appendTri(pos, norm, uv, C, h11, C, mx, hMid, mz, 0, h01, C);
  appendTri(pos, norm, uv, 0, h01 - 0.08, C, mx, hMid - 0.08, mz, C, h11 - 0.08, C);
  // West (0,C)-(0,0)-mid
  appendTri(pos, norm, uv, 0, h01, C, mx, hMid, mz, 0, h00, 0);
  appendTri(pos, norm, uv, 0, h00 - 0.08, 0, mx, hMid - 0.08, mz, 0, h01 - 0.08, C);

  return finalizeGeometry(pos, norm, uv);
}

export class BuildRenderer {
  public readonly root = new THREE.Group();
  private readonly piecesGroup = new THREE.Group();
  private readonly editOverlayGroup = new THREE.Group();
  private readonly playerAvatar = new THREE.Group();

  private readonly pieceEntries = new Map<string, RenderedPieceEntry>();
  private readonly geometryCache = new Map<string, THREE.BufferGeometry>();
  private lastGridRevision = -1;

  // Shared PBR materials
  private readonly playerMat: THREE.MeshStandardMaterial;
  private readonly botMat: THREE.MeshStandardMaterial;
  private readonly arenaMat: THREE.MeshStandardMaterial;
  private readonly damagedPlayerMat: THREE.MeshStandardMaterial;
  private readonly damagedBotMat: THREE.MeshStandardMaterial;
  private readonly ghostOkMat: THREE.MeshBasicMaterial;
  private readonly ghostBlockedMat: THREE.MeshBasicMaterial;
  private readonly editSolidMat: THREE.MeshBasicMaterial;
  private readonly editOpenMat: THREE.MeshBasicMaterial;
  private readonly editHoverMat: THREE.MeshBasicMaterial;

  private readonly textures: THREE.CanvasTexture[] = [];
  private readonly avatarGeos: THREE.BufferGeometry[] = [];
  private readonly avatarMats: THREE.Material[] = [];

  private blueprintMesh: THREE.Mesh | null = null;
  private blueprintLastKey = '';
  private editTileMeshes: THREE.Mesh[] = [];
  private readonly unitPlaneGeo = new THREE.PlaneGeometry(1, 1);

  // TPS player avatar animated limbs
  private avatarBodyGroup: THREE.Group | null = null;
  private avatarLeftLeg: THREE.Mesh | null = null;
  private avatarRightLeg: THREE.Mesh | null = null;
  private avatarWeaponBar: THREE.Mesh | null = null;
  private walkPhase = 0;

  constructor(isSoftwareGl: boolean) {
    this.root.visible = false;
    this.root.add(this.piecesGroup);
    this.root.add(this.editOverlayGroup);
    this.root.add(this.playerAvatar);

    const playerTex = this.createBuildPanelTexture('#6f5841', '#4f3d2c', '#38bdf8', true, isSoftwareGl);
    const botTex = this.createBuildPanelTexture('#3a3e4d', '#262936', '#ff3b5c', true, isSoftwareGl);
    const arenaTex = this.createBuildPanelTexture('#252d3b', '#191f2a', '#e2d5be', false, isSoftwareGl);
    this.textures.push(playerTex, botTex, arenaTex);

    this.playerMat = new THREE.MeshStandardMaterial({
      map: playerTex,
      roughness: 0.76,
      metalness: 0.12,
      envMapIntensity: 0.35,
      side: THREE.DoubleSide,
    });
    this.botMat = new THREE.MeshStandardMaterial({
      map: botTex,
      roughness: 0.64,
      metalness: 0.24,
      envMapIntensity: 0.42,
      side: THREE.DoubleSide,
    });
    this.arenaMat = new THREE.MeshStandardMaterial({
      map: arenaTex,
      roughness: 0.58,
      metalness: 0.32,
      envMapIntensity: 0.45,
      side: THREE.DoubleSide,
    });
    this.damagedPlayerMat = new THREE.MeshStandardMaterial({
      map: playerTex,
      color: 0xffd1b8,
      emissive: 0x3a1c10,
      emissiveIntensity: 0.45,
      roughness: 0.78,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    this.damagedBotMat = new THREE.MeshStandardMaterial({
      map: botTex,
      color: 0xffb8c4,
      emissive: 0x45121d,
      emissiveIntensity: 0.5,
      roughness: 0.65,
      metalness: 0.2,
      side: THREE.DoubleSide,
    });

    this.ghostOkMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostBlockedMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.editSolidMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.editOpenMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.editHoverMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.buildPlayerAvatarMesh();
    this.initEditTilePool();
  }

  private createBuildPanelTexture(
    topHex: string,
    botHex: string,
    accentHex: string,
    woodSlats: boolean,
    isSoftwareGl: boolean,
  ): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, topHex);
    grad.addColorStop(1, botHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    if (woodSlats) {
      // Crisp horizontal architectural timber/composite planks
      const planks = 6;
      const ph = size / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
        ctx.fillRect(0, i * ph, size, ph);
        ctx.strokeStyle = 'rgba(0,0,0,0.34)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, i * ph);
        ctx.lineTo(size, i * ph);
        ctx.stroke();
      }
      // Structural diagonal truss line
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(14, size - 14);
      ctx.lineTo(size - 14, 14);
      ctx.stroke();
    } else {
      // Anodized dark arena panel framing
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 3;
      ctx.strokeRect(12, 12, size - 24, size - 24);
    }

    // Crisp panel perimeter frame & owner identification accent stripe
    ctx.strokeStyle = 'rgba(10, 14, 22, 0.72)';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, size - 10, size - 10);

    ctx.fillStyle = accentHex;
    ctx.globalAlpha = woodSlats ? 0.78 : 0.36;
    ctx.fillRect(0, 0, size, 8);
    ctx.globalAlpha = 1;

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (!isSoftwareGl) tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  private buildPlayerAvatarMesh(): void {
    const suitMat = new THREE.MeshStandardMaterial({
      color: 0x263142,
      roughness: 0.52,
      metalness: 0.36,
      envMapIntensity: 0.5,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xe2d5be,
      roughness: 0.34,
      metalness: 0.62,
      envMapIntensity: 0.6,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.7,
    });
    const weaponMat = new THREE.MeshStandardMaterial({
      color: 0x161a22,
      roughness: 0.38,
      metalness: 0.72,
    });
    this.avatarMats.push(suitMat, trimMat, visorMat, weaponMat);

    const bodyGroup = new THREE.Group();
    this.avatarBodyGroup = bodyGroup;
    this.playerAvatar.add(bodyGroup);

    // Torso
    const torsoGeo = new THREE.BoxGeometry(0.46, 0.58, 0.26);
    const torso = new THREE.Mesh(torsoGeo, suitMat);
    torso.position.set(0, 1.12, 0);
    bodyGroup.add(torso);

    // Tactical chest accent plate
    const plateGeo = new THREE.BoxGeometry(0.36, 0.24, 0.28);
    const plate = new THREE.Mesh(plateGeo, trimMat);
    plate.position.set(0, 1.18, 0);
    bodyGroup.add(plate);

    // Helmet + glowing visor facing -Z
    const headGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
    const head = new THREE.Mesh(headGeo, suitMat);
    head.position.set(0, 1.58, 0);
    bodyGroup.add(head);

    const visorGeo = new THREE.BoxGeometry(0.24, 0.09, 0.06);
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.set(0, 1.59, -0.13);
    bodyGroup.add(visor);

    // Shoulders & Arms
    const armGeo = new THREE.BoxGeometry(0.14, 0.48, 0.14);
    const leftArm = new THREE.Mesh(armGeo, suitMat);
    leftArm.position.set(-0.31, 1.14, -0.04);
    leftArm.rotation.x = 0.25;
    bodyGroup.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, suitMat);
    rightArm.position.set(0.31, 1.16, -0.14);
    rightArm.rotation.x = 0.95;
    bodyGroup.add(rightArm);

    // Compact weapon / blueprint tool silhouette held in right hand
    const weaponGeo = new THREE.BoxGeometry(0.08, 0.11, 0.62);
    const weaponBar = new THREE.Mesh(weaponGeo, weaponMat);
    weaponBar.position.set(0.28, 1.24, -0.44);
    bodyGroup.add(weaponBar);
    this.avatarWeaponBar = weaponBar;

    // Legs (animated stride)
    const legGeo = new THREE.BoxGeometry(0.16, 0.78, 0.18);
    const leftLeg = new THREE.Mesh(legGeo, suitMat);
    leftLeg.position.set(-0.13, 0.42, 0);
    this.playerAvatar.add(leftLeg);
    this.avatarLeftLeg = leftLeg;

    const rightLeg = new THREE.Mesh(legGeo, suitMat);
    rightLeg.position.set(0.13, 0.42, 0);
    this.playerAvatar.add(rightLeg);
    this.avatarRightLeg = rightLeg;

    this.avatarGeos.push(torsoGeo, plateGeo, headGeo, visorGeo, armGeo, weaponGeo, legGeo);
  }

  private initEditTilePool(): void {
    // Up to 9 tiles (3x3 wall or 2x2 floor/cone/ramp)
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(this.unitPlaneGeo, this.editSolidMat);
      m.visible = false;
      m.renderOrder = 20;
      this.editOverlayGroup.add(m);
      this.editTileMeshes.push(m);
    }
  }

  private getOrCreateGeometry(type: BuildPieceType, editMask: number, dir: CardinalDir): THREE.BufferGeometry {
    const key = `${type}:${editMask}:${type === 'ramp' ? dir : 0}`;
    let geo = this.geometryCache.get(key);
    if (!geo) {
      geo = buildPieceGeometry(type, editMask, dir);
      this.geometryCache.set(key, geo);
    }
    return geo;
  }

  private positionMeshForPiece(
    mesh: THREE.Mesh,
    type: BuildPieceType,
    gx: number,
    gy: number,
    gz: number,
    axis?: 'x' | 'z',
  ): void {
    const wx = gx * BUILD_CELL_SIZE;
    const wy = gy * BUILD_FLOOR_HEIGHT;
    const wz = gz * BUILD_CELL_SIZE;
    if (type === 'wall' && axis === 'x') {
      mesh.position.set(wx, wy, wz);
      mesh.rotation.set(0, -Math.PI / 2, 0);
    } else {
      mesh.position.set(wx, wy, wz);
      mesh.rotation.set(0, 0, 0);
    }
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public sync(opts: {
    grid: BuildGridSystem;
    preview: BuildPlacementTarget | null;
    activeEdit: ActiveEditSession | null;
    showAvatar: boolean;
    playerX: number;
    playerY: number;
    playerZ: number;
    yawDeg: number;
    crouchBlend: number;
    moveSpeedNorm: number;
    isBuildTool: boolean;
    dt: number;
  }): void {
    const { grid, preview, activeEdit } = opts;

    // 1. Sync build pieces only when gridRevision changes (or flash updates)
    if (this.lastGridRevision !== grid.gridRevision) {
      this.lastGridRevision = grid.gridRevision;

      // Remove deleted pieces
      for (const [key, entry] of this.pieceEntries) {
        if (!grid.pieces.has(key)) {
          this.piecesGroup.remove(entry.mesh);
          this.pieceEntries.delete(key);
        }
      }

      // Add or update existing pieces
      for (const [key, piece] of grid.pieces) {
        let entry = this.pieceEntries.get(key);
        const mat =
          piece.owner === 'arena'
            ? this.arenaMat
            : piece.owner === 'player'
              ? this.playerMat
              : this.botMat;

        if (!entry) {
          const geo = this.getOrCreateGeometry(piece.type, piece.editMask, piece.dir);
          const mesh = new THREE.Mesh(geo, mat);
          this.positionMeshForPiece(mesh, piece.type, piece.gx, piece.gy, piece.gz, piece.axis);
          this.piecesGroup.add(mesh);
          entry = { mesh, version: piece.version, owner: piece.owner, lastDamagedRatio: 1 };
          this.pieceEntries.set(key, entry);
        } else if (entry.version !== piece.version || entry.owner !== piece.owner) {
          entry.mesh.geometry = this.getOrCreateGeometry(piece.type, piece.editMask, piece.dir);
          entry.mesh.material = mat;
          entry.version = piece.version;
          entry.owner = piece.owner;
        }
      }
    }

    // Update damage flash material swap cleanly (zero allocations)
    for (const [key, entry] of this.pieceEntries) {
      const p = grid.pieces.get(key);
      if (!p || p.owner === 'arena') continue;
      const isFlashing = p.damageFlashSec > 0;
      const targetMat =
        p.owner === 'player'
          ? isFlashing
            ? this.damagedPlayerMat
            : this.playerMat
          : isFlashing
            ? this.damagedBotMat
            : this.botMat;
      if (entry.mesh.material !== targetMat) {
        entry.mesh.material = targetMat;
      }
      // Subtle translucent ghost during active edit of this piece so edit tiles pop clearly
      entry.mesh.visible = !(activeEdit && activeEdit.pieceKey === key);
    }

    // 2. Sync holographic blueprint ghost
    if (preview) {
      const geo = this.getOrCreateGeometry(preview.type, 0, preview.dir);
      const mat = preview.canPlace ? this.ghostOkMat : this.ghostBlockedMat;
      const bpKey = `${preview.type}:${preview.dir}`;
      if (!this.blueprintMesh) {
        this.blueprintMesh = new THREE.Mesh(geo, mat);
        this.blueprintMesh.renderOrder = 10;
        this.root.add(this.blueprintMesh);
        this.blueprintLastKey = bpKey;
      } else {
        if (this.blueprintLastKey !== bpKey) {
          this.blueprintMesh.geometry = geo;
          this.blueprintLastKey = bpKey;
        }
        this.blueprintMesh.material = mat;
      }
      this.blueprintMesh.visible = true;
      this.positionMeshForPiece(
        this.blueprintMesh,
        preview.type,
        preview.gx,
        preview.gy,
        preview.gz,
        preview.axis,
      );
    } else if (this.blueprintMesh) {
      this.blueprintMesh.visible = false;
    }

    // 3. Sync 3D interactive edit tile grid overlay
    this.syncEditOverlay(activeEdit, grid);

    // 4. Sync TPS player composite tactical avatar
    this.playerAvatar.visible = opts.showAvatar;
    if (opts.showAvatar) {
      this.playerAvatar.position.set(opts.playerX, opts.playerY, opts.playerZ);
      this.playerAvatar.rotation.set(0, degToRad(opts.yawDeg), 0);

      if (this.avatarBodyGroup) {
        this.avatarBodyGroup.position.y = -0.34 * opts.crouchBlend;
      }
      if (this.avatarWeaponBar) {
        this.avatarWeaponBar.scale.set(
          opts.isBuildTool ? 1.8 : 1.0,
          opts.isBuildTool ? 1.5 : 1.0,
          opts.isBuildTool ? 0.55 : 1.0,
        );
      }

      if (opts.moveSpeedNorm > 0.08) {
        this.walkPhase += opts.dt * 10.5 * opts.moveSpeedNorm;
      } else {
        this.walkPhase *= Math.exp(-12 * opts.dt);
      }
      const swing = Math.sin(this.walkPhase) * 0.48 * Math.min(1, opts.moveSpeedNorm);
      if (this.avatarLeftLeg) this.avatarLeftLeg.rotation.x = swing;
      if (this.avatarRightLeg) this.avatarRightLeg.rotation.x = -swing;
    }
  }

  private syncEditOverlay(activeEdit: ActiveEditSession | null, grid: BuildGridSystem): void {
    if (!activeEdit) {
      for (let i = 0; i < this.editTileMeshes.length; i++) {
        this.editTileMeshes[i].visible = false;
      }
      return;
    }
    const piece = grid.pieces.get(activeEdit.pieceKey);
    if (!piece) {
      for (let i = 0; i < this.editTileMeshes.length; i++) {
        this.editTileMeshes[i].visible = false;
      }
      return;
    }

    const wx = piece.gx * BUILD_CELL_SIZE;
    const wy = piece.gy * BUILD_FLOOR_HEIGHT;
    const wz = piece.gz * BUILD_CELL_SIZE;

    if (piece.type === 'wall') {
      const tw = BUILD_CELL_SIZE / 3;
      const th = BUILD_FLOOR_HEIGHT / 3;
      for (let i = 0; i < 9; i++) {
        const m = this.editTileMeshes[i];
        const row = Math.floor(i / 3);
        const col = i % 3;
        const isOpen = (activeEdit.draftMask & (1 << i)) !== 0;
        const isHover = activeEdit.hoveredTile === i;
        m.material = isHover ? this.editHoverMat : isOpen ? this.editOpenMat : this.editSolidMat;
        m.scale.set(tw - 0.14, th - 0.14, 1);
        const along = (col + 0.5) * tw;
        const localY = (2 - row + 0.5) * th;
        if (piece.axis === 'z') {
          m.position.set(wx + along, wy + localY, wz);
          m.rotation.set(0, 0, 0);
        } else {
          m.position.set(wx, wy + localY, wz + along);
          m.rotation.set(0, Math.PI / 2, 0);
        }
        m.visible = true;
      }
      return;
    }

    // 2x2 tiles for floor, cone, and ramp
    const half = BUILD_CELL_SIZE * 0.5;
    for (let i = 0; i < 9; i++) {
      const m = this.editTileMeshes[i];
      if (i >= 4) {
        m.visible = false;
        continue;
      }
      const qz = Math.floor(i / 2);
      const qx = i % 2;
      const isSelected = (activeEdit.draftMask & (1 << i)) !== 0;
      const isHover = activeEdit.hoveredTile === i;
      m.material = isHover ? this.editHoverMat : isSelected ? this.editOpenMat : this.editSolidMat;
      m.scale.set(half - 0.18, half - 0.18, 1);

      let tileY = wy + 0.14;
      if (piece.type === 'cone') {
        tileY = wy + (isSelected ? BUILD_FLOOR_HEIGHT * 0.72 : 0.65);
      } else if (piece.type === 'ramp') {
        tileY = wy + BUILD_FLOOR_HEIGHT * 0.45;
      }
      m.position.set(wx + (qx + 0.5) * half, tileY, wz + (qz + 0.5) * half);
      m.rotation.set(-Math.PI / 2, 0, 0);
      m.visible = true;
    }
  }

  public dispose(): void {
    for (const geo of this.geometryCache.values()) {
      geo.dispose();
    }
    this.geometryCache.clear();
    this.unitPlaneGeo.dispose();
    for (const g of this.avatarGeos) g.dispose();
    for (const m of this.avatarMats) m.dispose();
    for (const t of this.textures) t.dispose();
    this.playerMat.dispose();
    this.botMat.dispose();
    this.arenaMat.dispose();
    this.damagedPlayerMat.dispose();
    this.damagedBotMat.dispose();
    this.ghostOkMat.dispose();
    this.ghostBlockedMat.dispose();
    this.editSolidMat.dispose();
    this.editOpenMat.dispose();
    this.editHoverMat.dispose();
    this.pieceEntries.clear();
  }
}
