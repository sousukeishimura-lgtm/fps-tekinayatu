import { clamp, degToRad } from '../math/apexFov';
import type { BuildOwner, BuildPieceType, CardinalDir } from '../types/build';

export const BUILD_CELL_SIZE = 3.6;
export const BUILD_FLOOR_HEIGHT = 3.2;
export const BUILD_MAX_STORIES = 6;
export const BUILD_PIECE_MAX_HP = 150;
export const BUILD_ARENA_INDESTRUCTIBLE_HP = 999999;

export const BUILD_ARENA_BOUNDS = {
  minGx: -4,
  maxGx: 3, // X spans [-14.4, +14.4] (8 cells)
  minGz: -8,
  maxGz: 1, // Z spans [-28.8, +7.2] (10 cells)
  maxGy: BUILD_MAX_STORIES - 1,
} as const;

export const BOXFIGHT_BOUNDS = {
  minGx: -2,
  maxGx: 1, // 4 cells wide: [-7.2, +7.2]
  minGz: -5,
  maxGz: -2, // 4 cells deep: [-18.0, -3.6]
  stories: 2, // ceiling at y = 6.4m
} as const;

/**
 * Wall axis:
 *  - 'z': wall lies on plane Z = gz * CELL, spanning X in [gx*CELL, (gx+1)*CELL]
 *  - 'x': wall lies on plane X = gx * CELL, spanning Z in [gz*CELL, (gz+1)*CELL]
 */
export type WallAxis = 'x' | 'z';

export interface BuildPiece {
  key: string;
  type: BuildPieceType;
  gx: number;
  gy: number;
  gz: number;
  /** Only for type === 'wall' */
  axis?: WallAxis;
  /** For ramp: ascending direction (0=-Z, 1=+X, 2=+Z, 3=-X). For wall/floor/cone: 0 */
  dir: CardinalDir;
  owner: BuildOwner;
  hp: number;
  maxHp: number;
  /**
   * Bitmask of edited tiles:
   * - wall: 9 bits (row 0=top..2=bottom, col 0=left..2=right), bit=1 means REMOVED/OPEN
   * - floor: 4 bits (qz 0..1, qx 0..1), bit=1 means REMOVED/OPEN
   * - cone: 4 bits (corners NW=0, NE=1, SW=2, SE=3), bit=1 means RAISED to full story height
   * - ramp: 0=full, 1=half-left, 2=half-right (and dir holds current orientation!)
   */
  editMask: number;
  version: number;
  damageFlashSec: number;
}

export interface BuildPlacementTarget {
  key: string;
  type: BuildPieceType;
  gx: number;
  gy: number;
  gz: number;
  axis?: WallAxis;
  dir: CardinalDir;
  canPlace: boolean;
  reason: 'ok' | 'occupied' | 'out_of_bounds';
}

export interface BuildRayHit {
  piece: BuildPiece;
  distance: number;
  pointX: number;
  pointY: number;
  pointZ: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  tileIndex: number; // 0..8 for wall, 0..3 for floor/cone/ramp
}

export interface BuildPlayerKinematics {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  crouchBlend: number;
  eyeY: number;
  moveSpeedNorm: number;
}

export function makeWallKey(axis: WallAxis, gx: number, gy: number, gz: number): string {
  return `w:${axis}:${gx}:${gy}:${gz}`;
}

export function makeCellKey(type: 'floor' | 'ramp' | 'cone', gx: number, gy: number, gz: number): string {
  return `${type[0]}:${gx}:${gy}:${gz}`;
}

export function worldToGridX(x: number): number {
  return Math.floor(x / BUILD_CELL_SIZE);
}

export function worldToGridY(y: number): number {
  return Math.floor((y + 0.05) / BUILD_FLOOR_HEIGHT);
}

export function worldToGridZ(z: number): number {
  return Math.floor(z / BUILD_CELL_SIZE);
}

/**
 * Converts camera yawDeg (Three.js Y-up: 0 faces -Z, -90 faces +X, 180 faces +Z, +90 faces -X)
 * into nearest cardinal direction (0=-Z, 1=+X, 2=+Z, 3=-X).
 */
export function yawDegToCardinal(yawDeg: number): CardinalDir {
  const rad = degToRad(yawDeg);
  const fx = -Math.sin(rad);
  const fz = -Math.cos(rad);
  if (Math.abs(fz) >= Math.abs(fx)) {
    return fz <= 0 ? 0 : 2;
  }
  return fx >= 0 ? 1 : 3;
}

/** Classic wall edit preset masks (3x3: row 0=top..2=bottom, col 0=left..2=right) */
export const WALL_EDIT_MASKS = {
  SOLID: 0,
  WINDOW: 1 << 4, // center tile
  DOOR_CENTER: (1 << 4) | (1 << 7),
  DOOR_RIGHT: (1 << 5) | (1 << 8),
  DOOR_LEFT: (1 << 3) | (1 << 6),
  PEANUT_BUTTER_RIGHT: (1 << 1) | (1 << 2) | (1 << 5), // top-right 3-tile right-hand peek!
  PEANUT_BUTTER_LEFT: (1 << 0) | (1 << 1) | (1 << 3),
  ARCH: (1 << 4) | (1 << 6) | (1 << 7) | (1 << 8),
  HALF_WALL: (1 << 0) | (1 << 1) | (1 << 2),
} as const;

export function isEditMaskValid(type: BuildPieceType, mask: number): boolean {
  if (type === 'wall') {
    // At least 2 solid tiles out of 9 must remain
    let open = 0;
    for (let i = 0; i < 9; i++) {
      if ((mask & (1 << i)) !== 0) open += 1;
    }
    return open <= 7;
  }
  if (type === 'floor') {
    // At least 1 solid tile out of 4 must remain
    let open = 0;
    for (let i = 0; i < 4; i++) {
      if ((mask & (1 << i)) !== 0) open += 1;
    }
    return open <= 3;
  }
  // Cone & Ramp accept any 4-bit mask
  return true;
}

/**
 * Evaluates the walkable height of a cone at normalized local coordinates u, v in [0, 1]
 * (u = localX / CELL, v = localZ / CELL).
 * Corner bit indices: 0 = NW (0,0), 1 = NE (1,0), 2 = SW (0,1), 3 = SE (1,1).
 */
export function sampleConeLocalHeight(u: number, v: number, editMask: number): number {
  const cu = clamp(u, 0, 1);
  const cv = clamp(v, 0, 1);
  const mask = editMask & 0xf;
  if (mask === 0) {
    // Standard 4-sided pyramid peak 1.45m at center
    const dEdge = Math.min(cu, 1 - cu, cv, 1 - cv);
    return dEdge * 2 * 1.45;
  }
  // Corner elevation bilinear interpolation: raised corners reach BUILD_FLOOR_HEIGHT (3.2m)
  const h00 = (mask & 1) !== 0 ? BUILD_FLOOR_HEIGHT : 0;
  const h10 = (mask & 2) !== 0 ? BUILD_FLOOR_HEIGHT : 0;
  const h01 = (mask & 4) !== 0 ? BUILD_FLOOR_HEIGHT : 0;
  const h11 = (mask & 8) !== 0 ? BUILD_FLOOR_HEIGHT : 0;
  const top = h00 * (1 - cu) + h10 * cu;
  const bot = h01 * (1 - cu) + h11 * cu;
  return top * (1 - cv) + bot * cv;
}

/**
 * Evaluates walkable height of a ramp at local u, v in [0, 1] (returns null if outside half-ramp).
 */
export function sampleRampLocalHeight(
  u: number,
  v: number,
  dir: CardinalDir,
  editMask: number,
): number | null {
  const cu = clamp(u, 0, 1);
  const cv = clamp(v, 0, 1);
  // Half-ramp check: editMask 1 = left half only, 2 = right half only
  let lateral = 0.5;
  let ascent = 0;
  switch (dir) {
    case 0: // ascends toward -Z (v = 1 -> 0)
      ascent = 1 - cv;
      lateral = cu;
      break;
    case 1: // ascends toward +X (u = 0 -> 1)
      ascent = cu;
      lateral = cv;
      break;
    case 2: // ascends toward +Z (v = 0 -> 1)
      ascent = cv;
      lateral = 1 - cu;
      break;
    case 3: // ascends toward -X (u = 1 -> 0)
      ascent = 1 - cu;
      lateral = 1 - cv;
      break;
  }
  if (editMask === 1 && lateral > 0.54) return null;
  if (editMask === 2 && lateral < 0.46) return null;
  return ascent * BUILD_FLOOR_HEIGHT;
}

export class BuildGridSystem {
  public readonly pieces = new Map<string, BuildPiece>();
  public gridRevision = 1;
  private activeMinGx: number = BUILD_ARENA_BOUNDS.minGx;
  private activeMaxGx: number = BUILD_ARENA_BOUNDS.maxGx;
  private activeMinGz: number = BUILD_ARENA_BOUNDS.minGz;
  private activeMaxGz: number = BUILD_ARENA_BOUNDS.maxGz;
  private activeMaxGy: number = BUILD_ARENA_BOUNDS.maxGy;

  public setArenaLimits(
    minGx: number,
    maxGx: number,
    minGz: number,
    maxGz: number,
    maxGy: number,
  ): void {
    this.activeMinGx = minGx;
    this.activeMaxGx = maxGx;
    this.activeMinGz = minGz;
    this.activeMaxGz = maxGz;
    this.activeMaxGy = maxGy;
  }

  public getWorldBounds(): {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    maxY: number;
  } {
    return {
      minX: this.activeMinGx * BUILD_CELL_SIZE,
      maxX: (this.activeMaxGx + 1) * BUILD_CELL_SIZE,
      minZ: this.activeMinGz * BUILD_CELL_SIZE,
      maxZ: (this.activeMaxGz + 1) * BUILD_CELL_SIZE,
      maxY: (this.activeMaxGy + 1) * BUILD_FLOOR_HEIGHT,
    };
  }

  public clearAll(): void {
    this.pieces.clear();
    this.gridRevision += 1;
  }

  public clearNonArena(): void {
    for (const [k, p] of this.pieces) {
      if (p.owner !== 'arena') {
        this.pieces.delete(k);
      }
    }
    this.gridRevision += 1;
  }

  public isCellInBounds(gx: number, gy: number, gz: number): boolean {
    return (
      gx >= this.activeMinGx &&
      gx <= this.activeMaxGx &&
      gz >= this.activeMinGz &&
      gz <= this.activeMaxGz &&
      gy >= 0 &&
      gy <= this.activeMaxGy
    );
  }

  public isWallInBounds(axis: WallAxis, gx: number, gy: number, gz: number): boolean {
    if (gy < 0 || gy > this.activeMaxGy) return false;
    if (axis === 'z') {
      return (
        gx >= this.activeMinGx &&
        gx <= this.activeMaxGx &&
        gz >= this.activeMinGz &&
        gz <= this.activeMaxGz + 1
      );
    }
    return (
      gx >= this.activeMinGx &&
      gx <= this.activeMaxGx + 1 &&
      gz >= this.activeMinGz &&
      gz <= this.activeMaxGz
    );
  }

  public placePiece(opts: {
    type: BuildPieceType;
    gx: number;
    gy: number;
    gz: number;
    axis?: WallAxis;
    dir?: CardinalDir;
    owner: BuildOwner;
    editMask?: number;
    indestructible?: boolean;
  }): BuildPiece | null {
    const { type, gx, gy, gz, owner } = opts;
    const axis: WallAxis | undefined = type === 'wall' ? (opts.axis ?? 'z') : undefined;
    const dir: CardinalDir = type === 'ramp' ? (opts.dir ?? 0) : 0;

    if (type === 'wall') {
      if (!this.isWallInBounds(axis!, gx, gy, gz)) return null;
    } else {
      if (!this.isCellInBounds(gx, gy, gz)) return null;
      // Floor can be placed up to story maxGy+1 as roof, but clamp to activeMaxGy+1 for ceiling
    }

    const key =
      type === 'wall' ? makeWallKey(axis!, gx, gy, gz) : makeCellKey(type, gx, gy, gz);

    if (this.pieces.has(key)) return null;
    // Ramp and Cone cannot occupy the exact same interior cell simultaneously
    if (type === 'ramp' && this.pieces.has(makeCellKey('cone', gx, gy, gz))) return null;
    if (type === 'cone' && this.pieces.has(makeCellKey('ramp', gx, gy, gz))) return null;

    const maxHp = opts.indestructible || owner === 'arena'
      ? BUILD_ARENA_INDESTRUCTIBLE_HP
      : BUILD_PIECE_MAX_HP;

    const piece: BuildPiece = {
      key,
      type,
      gx,
      gy,
      gz,
      axis,
      dir,
      owner,
      hp: maxHp,
      maxHp,
      editMask: opts.editMask ?? 0,
      version: 1,
      damageFlashSec: 0,
    };
    this.pieces.set(key, piece);
    this.gridRevision += 1;
    return piece;
  }

  public applyEdit(key: string, editMask: number, nextDir?: CardinalDir): boolean {
    const piece = this.pieces.get(key);
    if (!piece || piece.owner === 'arena') return false;
    if (!isEditMaskValid(piece.type, editMask)) return false;
    piece.editMask = editMask;
    if (piece.type === 'ramp' && nextDir !== undefined) {
      piece.dir = nextDir;
    }
    piece.version += 1;
    this.gridRevision += 1;
    return true;
  }

  public damagePiece(key: string, damage: number): { hit: boolean; destroyed: boolean; piece: BuildPiece | null } {
    const piece = this.pieces.get(key);
    if (!piece) return { hit: false, destroyed: false, piece: null };
    if (piece.owner === 'arena') {
      return { hit: true, destroyed: false, piece };
    }
    piece.hp = Math.max(0, piece.hp - damage);
    piece.damageFlashSec = 0.14;
    if (piece.hp <= 0) {
      this.pieces.delete(key);
      this.gridRevision += 1;
      return { hit: true, destroyed: true, piece };
    }
    return { hit: true, destroyed: false, piece };
  }

  public stepFlashes(dt: number): void {
    for (const p of this.pieces.values()) {
      if (p.damageFlashSec > 0) {
        p.damageFlashSec = Math.max(0, p.damageFlashSec - dt);
      }
    }
  }

  /**
   * Computes Fortnite-style intuitive grid placement target from player position & aim direction.
   */
  public computeBuildPreview(opts: {
    type: BuildPieceType;
    playerX: number;
    playerY: number;
    playerZ: number;
    yawDeg: number;
    pitchDeg: number;
  }): BuildPlacementTarget {
    const { type, playerX, playerY, playerZ, yawDeg, pitchDeg } = opts;
    const yawRad = degToRad(yawDeg);
    const pitchRad = degToRad(pitchDeg);
    const cosP = Math.cos(pitchRad);
    const dirX = -Math.sin(yawRad) * cosP;
    const dirY = Math.sin(pitchRad);
    const dirZ = -Math.cos(yawRad) * cosP;

    const pGx = worldToGridX(playerX);
    const pGy = clamp(worldToGridY(playerY + 0.15), 0, this.activeMaxGy);
    const pGz = worldToGridZ(playerZ);
    const facing = yawDegToCardinal(yawDeg);

    // Target sample point ~3.1m in front of player (shortened when looking steeply down)
    const reach = pitchDeg < -38 ? 1.85 : 3.25;
    const aimX = playerX + dirX * reach;
    const aimY = playerY + 1.55 + dirY * reach;
    const aimZ = playerZ + dirZ * reach;

    if (type === 'wall') {
      // Choose the cell edge in front of the player cell along dominant look direction
      let axis: WallAxis = facing === 0 || facing === 2 ? 'z' : 'x';
      let gx = pGx;
      let gz = pGz;
      let gy = clamp(Math.floor(aimY / BUILD_FLOOR_HEIGHT), 0, this.activeMaxGy);
      if (pitchDeg < -22) gy = pGy;
      else if (pitchDeg > 28) gy = clamp(pGy + 1, 0, this.activeMaxGy);
      else gy = pGy;

      // Snap wall to the front boundary of current cell, or one cell further if near edge
      const localX = playerX - pGx * BUILD_CELL_SIZE;
      const localZ = playerZ - pGz * BUILD_CELL_SIZE;
      if (facing === 0) {
        // Looking North (-Z)
        axis = 'z';
        gz = localZ < 0.75 ? pGz - 1 : pGz;
        gx = worldToGridX(aimX);
      } else if (facing === 2) {
        // Looking South (+Z)
        axis = 'z';
        gz = localZ > BUILD_CELL_SIZE - 0.75 ? pGz + 2 : pGz + 1;
        gx = worldToGridX(aimX);
      } else if (facing === 1) {
        // Looking East (+X)
        axis = 'x';
        gx = localX > BUILD_CELL_SIZE - 0.75 ? pGx + 2 : pGx + 1;
        gz = worldToGridZ(aimZ);
      } else {
        // Looking West (-X)
        axis = 'x';
        gx = localX < 0.75 ? pGx - 1 : pGx;
        gz = worldToGridZ(aimZ);
      }

      const key = makeWallKey(axis, gx, gy, gz);
      const inBounds = this.isWallInBounds(axis, gx, gy, gz);
      const occupied = this.pieces.has(key);
      return {
        key,
        type,
        gx,
        gy,
        gz,
        axis,
        dir: 0,
        canPlace: inBounds && !occupied,
        reason: !inBounds ? 'out_of_bounds' : occupied ? 'occupied' : 'ok',
      };
    }

    if (type === 'floor') {
      // Looking sharply down snaps directly under player's feet; looking up snaps one story above
      let gx = pitchDeg < -40 ? pGx : worldToGridX(aimX);
      let gz = pitchDeg < -40 ? pGz : worldToGridZ(aimZ);
      let gy = pGy;
      if (pitchDeg > 30) {
        gy = clamp(pGy + 1, 0, this.activeMaxGy);
        gx = pitchDeg > 58 ? pGx : worldToGridX(playerX + dirX * 2.4);
        gz = pitchDeg > 58 ? pGz : worldToGridZ(playerZ + dirZ * 2.4);
      } else if (playerY > pGy * BUILD_FLOOR_HEIGHT + 1.45 && pitchDeg < -18) {
        // Mid-ramp 90s floor placement: snap at pGy + 1 directly under feet!
        gy = clamp(pGy + 1, 0, this.activeMaxGy);
        gx = pGx;
        gz = pGz;
      }
      const key = makeCellKey('floor', gx, gy, gz);
      const inBounds = this.isCellInBounds(gx, gy, gz);
      const occupied = this.pieces.has(key);
      return {
        key,
        type,
        gx,
        gy,
        gz,
        dir: 0,
        canPlace: inBounds && !occupied,
        reason: !inBounds ? 'out_of_bounds' : occupied ? 'occupied' : 'ok',
      };
    }

    if (type === 'ramp') {
      // Ramp snaps in current cell when looking down/building 90s, or cell ahead when running
      const distAhead = pitchDeg < -26 ? 1.15 : 2.65;
      const gx = worldToGridX(playerX + dirX * distAhead);
      const gz = worldToGridZ(playerZ + dirZ * distAhead);
      let gy = pGy;
      if (playerY > pGy * BUILD_FLOOR_HEIGHT + 2.05) {
        gy = clamp(pGy + 1, 0, this.activeMaxGy);
      } else if (pitchDeg > 34) {
        gy = clamp(pGy + 1, 0, this.activeMaxGy);
      }
      const key = makeCellKey('ramp', gx, gy, gz);
      const coneConflict = this.pieces.has(makeCellKey('cone', gx, gy, gz));
      const inBounds = this.isCellInBounds(gx, gy, gz);
      const occupied = this.pieces.has(key) || coneConflict;
      return {
        key,
        type,
        gx,
        gy,
        gz,
        dir: facing,
        canPlace: inBounds && !occupied,
        reason: !inBounds ? 'out_of_bounds' : occupied ? 'occupied' : 'ok',
      };
    }

    // Cone: snaps onto cell ahead, or overhead when looking up (double-edit / cone-protect!)
    let gx = worldToGridX(playerX + dirX * 2.4);
    let gz = worldToGridZ(playerZ + dirZ * 2.4);
    let gy = pGy;
    if (pitchDeg > 28) {
      gy = clamp(pGy + 1, 0, this.activeMaxGy);
      gx = pitchDeg > 55 ? pGx : worldToGridX(playerX + dirX * 2.2);
      gz = pitchDeg > 55 ? pGz : worldToGridZ(playerZ + dirZ * 2.2);
    } else if (pitchDeg < -38) {
      gx = pGx;
      gz = pGz;
    }
    const key = makeCellKey('cone', gx, gy, gz);
    const rampConflict = this.pieces.has(makeCellKey('ramp', gx, gy, gz));
    const inBounds = this.isCellInBounds(gx, gy, gz);
    const occupied = this.pieces.has(key) || rampConflict;
    return {
      key,
      type,
      gx,
      gy,
      gz,
      dir: 0,
      canPlace: inBounds && !occupied,
      reason: !inBounds ? 'out_of_bounds' : occupied ? 'occupied' : 'ok',
    };
  }

  /**
   * Computes highest walkable surface height <= currentFeetY + stepUpMax at (x, z).
   */
  public sampleWalkableHeight(x: number, z: number, currentFeetY: number, stepUpMax = 0.88): number {
    let bestY = 0; // arena floor
    const gx = worldToGridX(x);
    const gz = worldToGridZ(z);
    const localU = clamp((x - gx * BUILD_CELL_SIZE) / BUILD_CELL_SIZE, 0, 1);
    const localV = clamp((z - gz * BUILD_CELL_SIZE) / BUILD_CELL_SIZE, 0, 1);
    const maxReachable = currentFeetY + stepUpMax;

    const minGy = Math.max(0, worldToGridY(currentFeetY) - 1);
    const maxGy = Math.min(this.activeMaxGy + 1, worldToGridY(currentFeetY) + 1);

    for (let gy = minGy; gy <= maxGy; gy++) {
      const baseY = gy * BUILD_FLOOR_HEIGHT;

      // Floor check (2x2 edit quadrants)
      const floor = this.pieces.get(makeCellKey('floor', gx, gy, gz));
      if (floor) {
        const qx = localU < 0.5 ? 0 : 1;
        const qz = localV < 0.5 ? 0 : 1;
        const bit = qz * 2 + qx;
        if ((floor.editMask & (1 << bit)) === 0) {
          const surfaceY = baseY + 0.08;
          if (surfaceY <= maxReachable && surfaceY > bestY) {
            bestY = surfaceY;
          }
        }
      }

      // Ramp check
      const ramp = this.pieces.get(makeCellKey('ramp', gx, gy, gz));
      if (ramp) {
        const rh = sampleRampLocalHeight(localU, localV, ramp.dir, ramp.editMask);
        if (rh !== null) {
          const surfaceY = baseY + rh;
          if (surfaceY <= maxReachable && surfaceY > bestY) {
            bestY = surfaceY;
          }
        }
      }

      // Cone check
      const cone = this.pieces.get(makeCellKey('cone', gx, gy, gz));
      if (cone) {
        const ch = sampleConeLocalHeight(localU, localV, cone.editMask);
        const surfaceY = baseY + ch;
        if (surfaceY <= maxReachable && surfaceY > bestY) {
          bestY = surfaceY;
        }
      }
    }

    return bestY;
  }

  /**
   * Resolves XZ wall collisions against every solid tile in nearby walls.
   * Respects edited Doors, Arches, and Half-Walls so players can walk cleanly through openings!
   */
  public resolveWallCollisions(
    x: number,
    y: number,
    z: number,
    radius = 0.42,
    height = 1.62,
  ): { x: number; z: number } {
    let rx = x;
    let rz = z;
    const minGy = Math.max(0, worldToGridY(y));
    const maxGy = Math.min(this.activeMaxGy, worldToGridY(y + height));
    const wallHalfThick = 0.12;
    const pad = radius + wallHalfThick;

    const cgx = worldToGridX(rx);
    const cgz = worldToGridZ(rz);

    for (let gy = minGy; gy <= maxGy; gy++) {
      const wallBaseY = gy * BUILD_FLOOR_HEIGHT;

      // Check Z-axis walls (normal along Z)
      for (let gx = cgx - 1; gx <= cgx + 1; gx++) {
        for (let gz = cgz; gz <= cgz + 1; gz++) {
          const w = this.pieces.get(makeWallKey('z', gx, gy, gz));
          if (!w) continue;
          const wallZ = gz * BUILD_CELL_SIZE;
          const distZ = rz - wallZ;
          if (Math.abs(distZ) >= pad) continue;

          const minX = gx * BUILD_CELL_SIZE;
          const maxX = minX + BUILD_CELL_SIZE;
          if (rx + radius <= minX || rx - radius >= maxX) continue;

          if (this.doesWallBlockEntity(w, rx - minX, y - wallBaseY, height)) {
            rz = distZ >= 0 ? wallZ + pad : wallZ - pad;
          }
        }
      }

      // Check X-axis walls (normal along X)
      for (let gx = cgx; gx <= cgx + 1; gx++) {
        for (let gz = cgz - 1; gz <= cgz + 1; gz++) {
          const w = this.pieces.get(makeWallKey('x', gx, gy, gz));
          if (!w) continue;
          const wallX = gx * BUILD_CELL_SIZE;
          const distX = rx - wallX;
          if (Math.abs(distX) >= pad) continue;

          const minZ = gz * BUILD_CELL_SIZE;
          const maxZ = minZ + BUILD_CELL_SIZE;
          if (rz + radius <= minZ || rz - radius >= maxZ) continue;

          if (this.doesWallBlockEntity(w, rz - minZ, y - wallBaseY, height)) {
            rx = distX >= 0 ? wallX + pad : wallX - pad;
          }
        }
      }
    }

    const wb = this.getWorldBounds();
    rx = clamp(rx, wb.minX + radius + 0.08, wb.maxX - radius - 0.08);
    rz = clamp(rz, wb.minZ + radius + 0.08, wb.maxZ - radius - 0.08);
    return { x: rx, z: rz };
  }

  /**
   * Checks whether a wall's solid 3x3 tiles intersect an entity at local horizontal offset
   * `localAlong` (0..3.6m) and vertical span `[localFeetY, localFeetY + height]`.
   */
  private doesWallBlockEntity(
    wall: BuildPiece,
    localAlong: number,
    localFeetY: number,
    height: number,
  ): boolean {
    if (wall.editMask === 0) return true;
    const col = clamp(Math.floor((localAlong / BUILD_CELL_SIZE) * 3), 0, 2);
    const tileH = BUILD_FLOOR_HEIGHT / 3;
    const bodyBot = localFeetY + 0.22;
    const bodyTop = localFeetY + height - 0.1;

    // Row 0 = top (2/3..1), Row 1 = mid (1/3..2/3), Row 2 = bottom (0..1/3)
    for (let row = 0; row < 3; row++) {
      const bit = row * 3 + col;
      if ((wall.editMask & (1 << bit)) !== 0) continue; // open tile!
      const rBot = (2 - row) * tileH;
      const rTop = rBot + tileH;
      if (bodyTop > rBot && bodyBot < rTop) {
        return true;
      }
    }
    return false;
  }

  /**
   * Analytical raycast against all pieces in the grid (respects all edit holes unless ignoreEdits=true).
   * Used for bullets, edit targeting, TPS spring-arm camera collision, and bot LOS!
   */
  public raycast(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
    opts?: { ignoreEdits?: boolean; ownerFilter?: BuildOwner },
  ): BuildRayHit | null {
    const ignoreEdits = opts?.ignoreEdits ?? false;
    const ownerFilter = opts?.ownerFilter;

    let best: BuildRayHit | null = null;
    let bestT = maxDist;

    for (const p of this.pieces.values()) {
      if (ownerFilter && p.owner !== ownerFilter) continue;

      if (p.type === 'wall') {
        const baseY = p.gy * BUILD_FLOOR_HEIGHT;
        const topY = baseY + BUILD_FLOOR_HEIGHT;
        if (p.axis === 'z') {
          if (Math.abs(dz) < 1e-6) continue;
          const planeZ = p.gz * BUILD_CELL_SIZE;
          const t = (planeZ - oz) / dz;
          if (t <= 0.02 || t >= bestT) continue;
          const hx = ox + dx * t;
          const hy = oy + dy * t;
          const minX = p.gx * BUILD_CELL_SIZE;
          if (hx < minX || hx > minX + BUILD_CELL_SIZE || hy < baseY || hy > topY) continue;
          const col = clamp(Math.floor(((hx - minX) / BUILD_CELL_SIZE) * 3), 0, 2);
          const row = clamp(2 - Math.floor(((hy - baseY) / BUILD_FLOOR_HEIGHT) * 3), 0, 2);
          const tileIndex = row * 3 + col;
          if (!ignoreEdits && (p.editMask & (1 << tileIndex)) !== 0) continue;
          bestT = t;
          best = {
            piece: p,
            distance: t,
            pointX: hx,
            pointY: hy,
            pointZ: planeZ,
            normalX: 0,
            normalY: 0,
            normalZ: dz < 0 ? 1 : -1,
            tileIndex,
          };
        } else {
          if (Math.abs(dx) < 1e-6) continue;
          const planeX = p.gx * BUILD_CELL_SIZE;
          const t = (planeX - ox) / dx;
          if (t <= 0.02 || t >= bestT) continue;
          const hz = oz + dz * t;
          const hy = oy + dy * t;
          const minZ = p.gz * BUILD_CELL_SIZE;
          if (hz < minZ || hz > minZ + BUILD_CELL_SIZE || hy < baseY || hy > topY) continue;
          const col = clamp(Math.floor(((hz - minZ) / BUILD_CELL_SIZE) * 3), 0, 2);
          const row = clamp(2 - Math.floor(((hy - baseY) / BUILD_FLOOR_HEIGHT) * 3), 0, 2);
          const tileIndex = row * 3 + col;
          if (!ignoreEdits && (p.editMask & (1 << tileIndex)) !== 0) continue;
          bestT = t;
          best = {
            piece: p,
            distance: t,
            pointX: planeX,
            pointY: hy,
            pointZ: hz,
            normalX: dx < 0 ? 1 : -1,
            normalY: 0,
            normalZ: 0,
            tileIndex,
          };
        }
      } else if (p.type === 'floor') {
        if (Math.abs(dy) < 1e-6) continue;
        const planeY = p.gy * BUILD_FLOOR_HEIGHT + 0.04;
        const t = (planeY - oy) / dy;
        if (t <= 0.02 || t >= bestT) continue;
        const hx = ox + dx * t;
        const hz = oz + dz * t;
        const minX = p.gx * BUILD_CELL_SIZE;
        const minZ = p.gz * BUILD_CELL_SIZE;
        if (
          hx < minX ||
          hx > minX + BUILD_CELL_SIZE ||
          hz < minZ ||
          hz > minZ + BUILD_CELL_SIZE
        ) {
          continue;
        }
        const qx = hx - minX < BUILD_CELL_SIZE * 0.5 ? 0 : 1;
        const qz = hz - minZ < BUILD_CELL_SIZE * 0.5 ? 0 : 1;
        const tileIndex = qz * 2 + qx;
        if (!ignoreEdits && (p.editMask & (1 << tileIndex)) !== 0) continue;
        bestT = t;
        best = {
          piece: p,
          distance: t,
          pointX: hx,
          pointY: planeY,
          pointZ: hz,
          normalX: 0,
          normalY: dy < 0 ? 1 : -1,
          normalZ: 0,
          tileIndex,
        };
      } else if (p.type === 'ramp') {
        // Exact inclined plane intersection inside cell [minX..maxX] x [minZ..maxZ]
        const minX = p.gx * BUILD_CELL_SIZE;
        const minZ = p.gz * BUILD_CELL_SIZE;
        const baseY = p.gy * BUILD_FLOOR_HEIGHT;
        const slope = BUILD_FLOOR_HEIGHT / BUILD_CELL_SIZE;
        // Plane equation: (y - baseY) - slope * ascentCoord = 0
        let nx = 0;
        const ny = 1;
        let nz = 0;
        let c = 0;
        if (p.dir === 0) {
          // ascent = (minZ + CELL - z) * slope => y + slope*z = baseY + slope*(minZ+CELL)
          nz = slope;
          c = baseY + slope * (minZ + BUILD_CELL_SIZE);
        } else if (p.dir === 1) {
          // ascent = (x - minX) * slope => y - slope*x = baseY - slope*minX
          nx = -slope;
          c = baseY - slope * minX;
        } else if (p.dir === 2) {
          // ascent = (z - minZ) * slope => y - slope*z = baseY - slope*minZ
          nz = -slope;
          c = baseY - slope * minZ;
        } else {
          // ascent = (minX + CELL - x) * slope => y + slope*x = baseY + slope*(minX+CELL)
          nx = slope;
          c = baseY + slope * (minX + BUILD_CELL_SIZE);
        }
        const denom = nx * dx + ny * dy + nz * dz;
        if (Math.abs(denom) < 1e-6) continue;
        const t = (c - (nx * ox + ny * oy + nz * oz)) / denom;
        if (t <= 0.02 || t >= bestT) continue;
        const hx = ox + dx * t;
        const hy = oy + dy * t;
        const hz = oz + dz * t;
        if (
          hx < minX - 0.01 ||
          hx > minX + BUILD_CELL_SIZE + 0.01 ||
          hz < minZ - 0.01 ||
          hz > minZ + BUILD_CELL_SIZE + 0.01
        ) {
          continue;
        }
        const u = clamp((hx - minX) / BUILD_CELL_SIZE, 0, 1);
        const v = clamp((hz - minZ) / BUILD_CELL_SIZE, 0, 1);
        if (!ignoreEdits && sampleRampLocalHeight(u, v, p.dir, p.editMask) === null) {
          continue;
        }
        const qx = u < 0.5 ? 0 : 1;
        const qz = v < 0.5 ? 0 : 1;
        const nLen = Math.hypot(nx, ny, nz);
        const sign = denom < 0 ? 1 : -1;
        bestT = t;
        best = {
          piece: p,
          distance: t,
          pointX: hx,
          pointY: hy,
          pointZ: hz,
          normalX: (nx / nLen) * sign,
          normalY: (ny / nLen) * sign,
          normalZ: (nz / nLen) * sign,
          tileIndex: qz * 2 + qx,
        };
      } else if (p.type === 'cone') {
        // Test ray against cone's 2 bounding box then march fine 16 steps inside cell for exact pyramid/edited surface
        const minX = p.gx * BUILD_CELL_SIZE;
        const maxX = minX + BUILD_CELL_SIZE;
        const minZ = p.gz * BUILD_CELL_SIZE;
        const maxZ = minZ + BUILD_CELL_SIZE;
        const baseY = p.gy * BUILD_FLOOR_HEIGHT;
        const maxY = baseY + BUILD_FLOOR_HEIGHT;

        const hitInterval = intersectAabb(
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          minX,
          baseY - 0.05,
          minZ,
          maxX,
          maxY + 0.05,
          maxZ,
        );
        if (!hitInterval) continue;
        const tStart = Math.max(0.02, hitInterval.tMin);
        const tEnd = Math.min(bestT, hitInterval.tMax);
        if (tStart >= tEnd) continue;

        const steps = 14;
        const stepDt = (tEnd - tStart) / steps;
        let prevDiff: number | null = null;
        let prevT = tStart;
        for (let s = 0; s <= steps; s++) {
          const ts = tStart + s * stepDt;
          const px = ox + dx * ts;
          const py = oy + dy * ts;
          const pz = oz + dz * ts;
          const u = clamp((px - minX) / BUILD_CELL_SIZE, 0, 1);
          const v = clamp((pz - minZ) / BUILD_CELL_SIZE, 0, 1);
          const surfY = baseY + sampleConeLocalHeight(u, v, ignoreEdits ? 0 : p.editMask);
          const diff = py - surfY;
          if (prevDiff !== null && ((prevDiff >= 0 && diff <= 0) || (prevDiff <= 0 && diff >= 0))) {
            const frac = Math.abs(prevDiff) / Math.max(1e-5, Math.abs(prevDiff) + Math.abs(diff));
            const th = prevT + frac * (ts - prevT);
            if (th > 0.02 && th < bestT) {
              const hx = ox + dx * th;
              const hy = oy + dy * th;
              const hz = oz + dz * th;
              const qu = hx - minX < BUILD_CELL_SIZE * 0.5 ? 0 : 1;
              const qv = hz - minZ < BUILD_CELL_SIZE * 0.5 ? 0 : 1;
              bestT = th;
              best = {
                piece: p,
                distance: th,
                pointX: hx,
                pointY: hy,
                pointZ: hz,
                normalX: 0,
                normalY: 1,
                normalZ: 0,
                tileIndex: qv * 2 + qu,
              };
            }
            break;
          }
          prevDiff = diff;
          prevT = ts;
        }
      }
    }

    return best;
  }

  public hasLineOfSight(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.05) return true;
    const hit = this.raycast(ax, ay, az, dx / dist, dy / dist, dz / dist, dist - 0.12);
    return hit === null;
  }

  /**
   * Seeds the symmetrical 4x4 x 2-story Box Fight 1v1 Arena with arena-owned outer shell
   * and buildable center cover walls so player and bot spawn completely hidden behind cover!
   */
  public seedBoxFightArena(): void {
    this.clearAll();
    const { minGx, maxGx, minGz, maxGz, stories } = BOXFIGHT_BOUNDS;
    this.setArenaLimits(minGx, maxGx, minGz, maxGz, stories - 1);

    // Outer indestructible perimeter walls (2 stories tall)
    for (let gy = 0; gy < stories; gy++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        this.placePiece({ type: 'wall', axis: 'z', gx, gy, gz: minGz, owner: 'arena', indestructible: true });
        this.placePiece({ type: 'wall', axis: 'z', gx, gy, gz: maxGz + 1, owner: 'arena', indestructible: true });
      }
      for (let gz = minGz; gz <= maxGz; gz++) {
        this.placePiece({ type: 'wall', axis: 'x', gx: minGx, gy, gz, owner: 'arena', indestructible: true });
        this.placePiece({ type: 'wall', axis: 'x', gx: maxGx + 1, gy, gz, owner: 'arena', indestructible: true });
      }
    }

    // Indestructible roof ceiling at story 2 (y = 6.4m) so it feels like a genuine Box Fight map
    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        const key = makeCellKey('floor', gx, stories, gz);
        this.pieces.set(key, {
          key,
          type: 'floor',
          gx,
          gy: stories,
          gz,
          dir: 0,
          owner: 'arena',
          hp: BUILD_ARENA_INDESTRUCTIBLE_HP,
          maxHp: BUILD_ARENA_INDESTRUCTIBLE_HP,
          editMask: 0,
          version: 1,
          damageFlashSec: 0,
        });
      }
    }

    // Starting cover boxes: player owns front-wall of their starting box, bot owns front-wall of theirs
    // Player spawns in cell (0, 0, -2) => z in [-7.2, -3.6]
    // Bot spawns in cell (-1, 0, -5) => z in [-18.0, -14.4]
    // Pre-place player's starter front wall (editable!) & bot's starter front wall so both start hidden!
    this.placePiece({ type: 'wall', axis: 'z', gx: 0, gy: 0, gz: -2, owner: 'player' });
    this.placePiece({ type: 'wall', axis: 'z', gx: -1, gy: 0, gz: -2, owner: 'player' });
    this.placePiece({ type: 'wall', axis: 'z', gx: -1, gy: 0, gz: -4, owner: 'bot' });
    this.placePiece({ type: 'wall', axis: 'z', gx: 0, gy: 0, gz: -4, owner: 'bot' });

    this.gridRevision += 1;
  }

  /**
   * Configures a wide-open 6-story Freebuild & Edit Lab grid arena.
   */
  public seedFreebuildArena(): void {
    this.clearAll();
    this.setArenaLimits(
      BUILD_ARENA_BOUNDS.minGx,
      BUILD_ARENA_BOUNDS.maxGx,
      BUILD_ARENA_BOUNDS.minGz,
      BUILD_ARENA_BOUNDS.maxGz,
      BUILD_ARENA_BOUNDS.maxGy,
    );
    // Place one starter edit practice wall + ramp ahead so players see immediate scale in Title preview
    this.placePiece({ type: 'wall', axis: 'z', gx: 0, gy: 0, gz: -2, owner: 'player' });
    this.placePiece({ type: 'ramp', gx: -1, gy: 0, gz: -2, dir: 0, owner: 'player' });
    this.placePiece({ type: 'floor', gx: -1, gy: 1, gz: -3, owner: 'player' });
    this.placePiece({ type: 'cone', gx: -1, gy: 1, gz: -3, owner: 'player' });
    this.gridRevision += 1;
  }
}

function intersectAabb(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): { tMin: number; tMax: number } | null {
  let tMin = -Infinity;
  let tMax = Infinity;

  const axes: [number, number, number, number][] = [
    [ox, dx, minX, maxX],
    [oy, dy, minY, maxY],
    [oz, dz, minZ, maxZ],
  ];
  for (let i = 0; i < 3; i++) {
    const [o, d, lo, hi] = axes[i];
    if (Math.abs(d) < 1e-8) {
      if (o < lo || o > hi) return null;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return null;
    }
  }
  return tMax >= 0 ? { tMin, tMax } : null;
}

/**
 * Steps Fortnite-style Build Mode player movement with ramp/cone climbing,
 * doorway-aware wall collisions, ceiling bumps, and crisp jump arc.
 */
export function stepBuildPlayerMovement(opts: {
  state: BuildPlayerKinematics;
  grid: BuildGridSystem;
  dt: number;
  yawDeg: number;
  forward: number;
  right: number;
  jumpJustPressed: boolean;
  crouchHeld: boolean;
  sprintHeld: boolean;
  isAds: boolean;
}): void {
  const { state, grid, dt, yawDeg, jumpJustPressed, crouchHeld, sprintHeld, isAds } = opts;
  let fx = opts.right;
  let fz = opts.forward;
  const mag = Math.hypot(fx, fz);
  if (mag > 1) {
    fx /= mag;
    fz /= mag;
  }

  const baseSpeed = crouchHeld ? 3.4 : sprintHeld && fz > 0.25 && !isAds ? 7.4 : 5.8;
  const speed = baseSpeed * (isAds ? 0.72 : 1.0);

  const yawRad = degToRad(yawDeg);
  const fwdX = -Math.sin(yawRad);
  const fwdZ = -Math.cos(yawRad);
  const rightX = Math.cos(yawRad);
  const rightZ = -Math.sin(yawRad);

  const desiredVx = (rightX * fx + fwdX * fz) * speed;
  const desiredVz = (rightZ * fx + fwdZ * fz) * speed;
  const accel = state.grounded ? 34 : 11;
  const k = 1 - Math.exp(-accel * dt);
  state.vx += (desiredVx - state.vx) * k;
  state.vz += (desiredVz - state.vz) * k;

  const nextX = state.x + state.vx * dt;
  const nextZ = state.z + state.vz * dt;

  // Resolve wall collisions at current height
  const resolved = grid.resolveWallCollisions(nextX, state.y, nextZ, 0.42, crouchHeld ? 1.15 : 1.62);
  state.x = resolved.x;
  state.z = resolved.z;

  // Jump (Fortnite crisp jump reaches ~1.82m high so jumping onto half-walls & 90s feels snappy!)
  if (jumpJustPressed && state.grounded) {
    state.vy = 7.75;
    state.grounded = false;
  }

  const gravity = 19.5;
  if (!state.grounded) {
    state.vy -= gravity * dt;
  }

  const prevY = state.y;
  let nextY = state.y + state.vy * dt;

  // Check overhead solid floor ceiling bump when rising
  if (state.vy > 0) {
    const gx = worldToGridX(state.x);
    const gz = worldToGridZ(state.z);
    const headStory = worldToGridY(nextY + 1.72);
    const ceilFloor = grid.pieces.get(makeCellKey('floor', gx, headStory, gz));
    if (ceilFloor) {
      const u = clamp((state.x - gx * BUILD_CELL_SIZE) / BUILD_CELL_SIZE, 0, 1);
      const v = clamp((state.z - gz * BUILD_CELL_SIZE) / BUILD_CELL_SIZE, 0, 1);
      const bit = (v < 0.5 ? 0 : 1) * 2 + (u < 0.5 ? 0 : 1);
      if ((ceilFloor.editMask & (1 << bit)) === 0) {
        const ceilY = headStory * BUILD_FLOOR_HEIGHT - 1.74;
        if (nextY > ceilY && prevY <= ceilY + 0.2) {
          nextY = ceilY;
          state.vy = 0;
        }
      }
    }
  }

  // Sample walkable surface height (floor / ramp / cone)
  const supportY = grid.sampleWalkableHeight(state.x, state.z, prevY, state.grounded ? 1.05 : 0.48);

  if (nextY <= supportY + (state.grounded && state.vy <= 0 ? 0.35 : 0.02)) {
    // Snap down onto ramp when descending smoothly, or land on support
    if (state.vy <= 0 && nextY <= supportY + 0.02) {
      nextY = supportY;
      state.vy = 0;
      state.grounded = true;
    } else if (state.grounded && state.vy <= 0 && prevY - supportY <= 0.65) {
      nextY = supportY;
      state.vy = 0;
      state.grounded = true;
    } else {
      state.grounded = false;
    }
  } else {
    state.grounded = false;
  }

  const wb = grid.getWorldBounds();
  state.y = clamp(nextY, 0, Math.max(0, wb.maxY - 1.8));

  const targetCrouch = crouchHeld && state.grounded ? 1 : 0;
  state.crouchBlend += (targetCrouch - state.crouchBlend) * (1 - Math.exp(-24 * dt));
  state.eyeY = state.y + (1.62 - 0.44 * state.crouchBlend);
  state.moveSpeedNorm = clamp(Math.hypot(state.vx, state.vz) / 6.5, 0, 1.2);
}
