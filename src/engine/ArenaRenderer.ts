import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { VisualSettings } from '../types/settings';
import type { DuelMapId } from '../types/duel';
import { getDuelMap } from '../data/duelArena';

const ARENA_WIDTH = 36;
const ARENA_DEPTH = 76;
const ARENA_HEIGHT = 13.5;

export function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ArenaRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly isSoftwareGl: boolean;
  public readonly botsGroup: THREE.Group;
  public readonly duelCoverGroup: THREE.Group;
  public readonly duelCoverMeshes: THREE.Mesh[] = [];

  public viewportWidth = 1280;
  public viewportHeight = 720;

  private container: HTMLElement;
  private resizeObserver: ResizeObserver;

  private wallMaterial: THREE.MeshStandardMaterial;
  private floorMaterial: THREE.MeshStandardMaterial;
  private ceilingMaterial: THREE.MeshStandardMaterial;
  private trimMaterial: THREE.MeshStandardMaterial;
  private sideMarkerTextures: THREE.CanvasTexture[] = [];
  private coverTextures: THREE.CanvasTexture[] = [];

  private floorTexture: THREE.CanvasTexture | null = null;
  private wallTexture: THREE.CanvasTexture | null = null;
  private ceilingTexture: THREE.CanvasTexture | null = null;
  private shadowDiscTexture: THREE.CanvasTexture | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private arenaGroup: THREE.Group;
  private visualSettings: VisualSettings;
  private currentResolutionScale = 1.0;

  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;
  private readonly onWindowResizeBound: () => void;
  private readonly onFullscreenChangeBound: () => void;

  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];

  private currentDuelMapId: DuelMapId = 'classic_arena';
  private duelUnitBoxGeo: THREE.BoxGeometry | null = null;
  private duelUnitPlaneGeo: THREE.PlaneGeometry | null = null;
  private duelTopMat: THREE.MeshStandardMaterial | null = null;
  private duelHeadGlitchMat: THREE.MeshStandardMaterial | null = null;
  private duelPillarMat: THREE.MeshStandardMaterial | null = null;
  private duelFlankMat: THREE.MeshStandardMaterial | null = null;
  private duelCapTrimMat: THREE.MeshStandardMaterial | null = null;
  private duelBorderMat: THREE.MeshBasicMaterial | null = null;
  private duelPlinthInstances: THREE.InstancedMesh | null = null;
  private duelBoundInstances: THREE.InstancedMesh | null = null;

  constructor(container: HTMLElement, initialVisual: VisualSettings) {
    this.container = container;
    this.visualSettings = initialVisual;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });
    this.renderer.shadowMap.enabled = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.outline = 'none';
    canvas.setAttribute('data-testid', 'arena-canvas');
    canvas.tabIndex = 0;
    this.container.appendChild(canvas);

    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
    };
    this.onContextRestoredBound = () => {
      this.applyResolutionScale(this.currentResolutionScale);
    };
    this.onWindowResizeBound = () => {
      this.applyResolutionScale(this.currentResolutionScale);
    };
    this.onFullscreenChangeBound = () => {
      this.applyResolutionScale(this.currentResolutionScale);
    };
    canvas.addEventListener('webglcontextlost', this.onContextLostBound);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound);
    window.addEventListener('resize', this.onWindowResizeBound);
    document.addEventListener('fullscreenchange', this.onFullscreenChangeBound);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(initialVisual.arenaWallColor);
    this.scene.fog = new THREE.FogExp2(initialVisual.arenaWallColor, 0.0082);

    // Lightweight procedural studio IBL (zero external assets, subtle metallic sheen)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Fallback safely if PMREM is unavailable
    }

    // Balanced 3-point architectural lighting rig (zero shadow passes for locked high FPS)
    const hemiLight = new THREE.HemisphereLight(0xdce7f7, 0x1b1e26, 0.92);
    hemiLight.position.set(0, ARENA_HEIGHT, 0);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e4, 0.95);
    keyLight.position.set(10, 18, 12);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xc2d8ff, 0.45);
    rimLight.position.set(-12, 9, -20);
    this.scene.add(rimLight);

    this.camera = new THREE.PerspectiveCamera(90, 16 / 9, 0.05, 180);
    // Strict Apex Legends camera Euler order
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, 1.65, 0);

    this.arenaGroup = new THREE.Group();
    this.botsGroup = new THREE.Group();
    this.duelCoverGroup = new THREE.Group();
    this.duelCoverGroup.visible = false;
    this.scene.add(this.arenaGroup);
    this.scene.add(this.duelCoverGroup);
    this.scene.add(this.botsGroup);

    // Satin matte architectural surfaces — subtle specular depth without distracting glare
    this.wallMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.06,
      envMapIntensity: 0.25,
    });
    this.floorMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.14,
      envMapIntensity: 0.32,
    });
    this.ceilingMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.04,
      envMapIntensity: 0.15,
    });
    this.trimMaterial = new THREE.MeshStandardMaterial({
      color: 0x3b4454,
      roughness: 0.38,
      metalness: 0.65,
      envMapIntensity: 0.6,
    });

    this.buildArena(initialVisual.arenaWallColor, initialVisual.arenaGridColor);
    this.buildDuelCoverArena();
    this.applyResolutionScale(initialVisual.resolutionScale);

    // Pre-warm shaders on hardware GPU so entering 1v1 Duel or firing has zero first-frame hitch
    if (!this.isSoftwareGl) {
      const prevVis = this.duelCoverGroup.visible;
      this.duelCoverGroup.visible = true;
      this.renderer.compile(this.scene, this.camera);
      this.duelCoverGroup.visible = prevVis;
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();
  }

  public setDuelCoverVisible(visible: boolean): void {
    this.duelCoverGroup.visible = visible;
  }

  public setDuelMap(mapId: DuelMapId): void {
    if (this.currentDuelMapId === mapId && this.duelCoverMeshes.length > 0) return;
    this.currentDuelMapId = mapId;
    this.rebuildDuelCoverLayout(mapId);
  }

  public get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public getShadowTexture(): THREE.CanvasTexture | null {
    return this.shadowDiscTexture;
  }

  public handleResize(): void {
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || window.innerWidth || 1));
    const height = Math.max(1, Math.floor(rect.height || window.innerHeight || 1));

    this.viewportWidth = width;
    this.viewportHeight = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  public applyResolutionScale(scale: number): void {
    const safeScale = Number.isFinite(scale) ? Math.max(0.5, Math.min(1.0, scale)) : 1.0;
    this.currentResolutionScale = safeScale;
    const baseDpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(Math.max(0.5, baseDpr * safeScale));
    this.handleResize();
  }

  public updateVisualSettings(next: VisualSettings): void {
    const wallChanged =
      next.arenaWallColor !== this.visualSettings.arenaWallColor ||
      next.arenaGridColor !== this.visualSettings.arenaGridColor;
    const resChanged = next.resolutionScale !== this.currentResolutionScale;

    this.visualSettings = next;

    if (resChanged) {
      this.applyResolutionScale(next.resolutionScale);
    }

    if (wallChanged) {
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.set(next.arenaWallColor);
      } else {
        this.scene.background = new THREE.Color(next.arenaWallColor);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.set(next.arenaWallColor);
      }
      this.refreshArenaTextures(next.arenaWallColor, next.arenaGridColor);
    }
  }

  private createGridTexture(
    bgHex: string,
    lineHex: string,
    repeatX: number,
    repeatY: number,
    darkerFactor = 1.0,
    majorEvery = 4,
  ): THREE.CanvasTexture {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;

    const bg = new THREE.Color(bgHex);
    bg.multiplyScalar(darkerFactor);
    const baseHex = `#${bg.getHexString()}`;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    // Subtle tonal micro-panel variation for architectural depth
    const insetGrad = ctx.createLinearGradient(0, 0, size, size);
    insetGrad.addColorStop(0, 'rgba(255, 255, 255, 0.022)');
    insetGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
    insetGrad.addColorStop(1, 'rgba(0, 0, 0, 0.065)');
    ctx.fillStyle = insetGrad;
    ctx.fillRect(0, 0, size, size);

    const line = new THREE.Color(lineHex);
    const lr = Math.round(line.r * 255);
    const lg = Math.round(line.g * 255);
    const lb = Math.round(line.b * 255);
    const minorStep = size / majorEvery;

    // Fine hairline minor grid
    ctx.strokeStyle = `rgba(${lr}, ${lg}, ${lb}, 0.38)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 1; i < majorEvery; i++) {
      const p = i * minorStep;
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
    }
    ctx.stroke();

    // Precision architectural major border
    ctx.strokeStyle = `rgba(${lr}, ${lg}, ${lb}, 0.85)`;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(1, 1, size - 2, size - 2);

    // Subtle precision ticks at intersections (refined studio range aesthetic)
    ctx.strokeStyle = 'rgba(226, 213, 190, 0.22)';
    ctx.lineWidth = 2;
    const tick = 8;
    ctx.beginPath();
    ctx.moveTo(0, tick);
    ctx.lineTo(0, 0);
    ctx.lineTo(tick, 0);
    ctx.moveTo(size - tick, 0);
    ctx.lineTo(size, 0);
    ctx.lineTo(size, tick);
    ctx.moveTo(0, size - tick);
    ctx.lineTo(0, size);
    ctx.lineTo(tick, size);
    ctx.moveTo(size - tick, size);
    ctx.lineTo(size, size);
    ctx.lineTo(size, size - tick);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    if (!this.isSoftwareGl) {
      tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    }
    tex.needsUpdate = true;
    return tex;
  }

  private createDistanceStripTexture(meters: number, lineHex: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);

    ctx.fillStyle = lineHex;
    ctx.fillRect(24, 74, 208, 2);

    ctx.font = '600 40px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(226, 213, 190, 0.52)';
    ctx.fillText(`${meters}m`, 128, 42);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private createShadowDiscTexture(): THREE.CanvasTexture {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private refreshArenaTextures(wallHex: string, gridHex: string): void {
    this.floorTexture?.dispose();
    this.wallTexture?.dispose();
    this.ceilingTexture?.dispose();

    this.floorTexture = this.createGridTexture(wallHex, gridHex, ARENA_WIDTH / 4, ARENA_DEPTH / 4, 0.88, 4);
    this.wallTexture = this.createGridTexture(wallHex, gridHex, ARENA_WIDTH / 4, ARENA_HEIGHT / 4, 1.05, 4);
    this.ceilingTexture = this.createGridTexture(wallHex, gridHex, ARENA_WIDTH / 8, ARENA_DEPTH / 8, 0.72, 2);

    this.floorMaterial.map = this.floorTexture;
    this.floorMaterial.needsUpdate = true;

    this.wallMaterial.map = this.wallTexture;
    this.wallMaterial.needsUpdate = true;

    this.ceilingMaterial.map = this.ceilingTexture;
    this.ceilingMaterial.needsUpdate = true;

    const trim = this.trimMaterial.color;
    trim.set(gridHex).multiplyScalar(1.32);
  }

  private buildArena(wallHex: string, gridHex: string): void {
    this.refreshArenaTextures(wallHex, gridHex);
    this.shadowDiscTexture = this.createShadowDiscTexture();

    const halfW = ARENA_WIDTH / 2;
    const farZ = -66;
    const nearZ = 10;
    const centerZ = (farZ + nearZ) / 2;

    const floorGeo = new THREE.PlaneGeometry(ARENA_WIDTH, ARENA_DEPTH);
    const floor = new THREE.Mesh(floorGeo, this.floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, centerZ);
    this.arenaGroup.add(floor);

    const ceilGeo = new THREE.PlaneGeometry(ARENA_WIDTH, ARENA_DEPTH);
    const ceil = new THREE.Mesh(ceilGeo, this.ceilingMaterial);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, ARENA_HEIGHT, centerZ);
    this.arenaGroup.add(ceil);

    const backWallGeo = new THREE.PlaneGeometry(ARENA_WIDTH, ARENA_HEIGHT);
    const backWall = new THREE.Mesh(backWallGeo, this.wallMaterial);
    backWall.position.set(0, ARENA_HEIGHT / 2, farZ);
    this.arenaGroup.add(backWall);

    // Subtle champagne-titanium horizon reference band at eye height
    const horizonGeo = new THREE.PlaneGeometry(ARENA_WIDTH, 0.055);
    const horizonBand = new THREE.Mesh(horizonGeo, this.trimMaterial);
    horizonBand.position.set(0, 1.65, farZ + 0.02);
    this.arenaGroup.add(horizonBand);

    // Subtle recessed architectural baseboard trim along back wall
    const baseTrimGeo = new THREE.PlaneGeometry(ARENA_WIDTH, 0.22);
    const baseTrim = new THREE.Mesh(baseTrimGeo, this.trimMaterial);
    baseTrim.position.set(0, 0.11, farZ + 0.02);
    this.arenaGroup.add(baseTrim);

    const frontWall = new THREE.Mesh(backWallGeo, this.wallMaterial);
    frontWall.rotation.y = Math.PI;
    frontWall.position.set(0, ARENA_HEIGHT / 2, nearZ);
    this.arenaGroup.add(frontWall);

    const sideWallGeo = new THREE.PlaneGeometry(ARENA_DEPTH, ARENA_HEIGHT);
    const leftWall = new THREE.Mesh(sideWallGeo, this.wallMaterial);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-halfW, ARENA_HEIGHT / 2, centerZ);
    this.arenaGroup.add(leftWall);

    const rightWall = new THREE.Mesh(sideWallGeo, this.wallMaterial);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(halfW, ARENA_HEIGHT / 2, centerZ);
    this.arenaGroup.add(rightWall);

    // Instanced floor distance strips (6 draw calls -> 1 draw call)
    const lineGeo = new THREE.PlaneGeometry(ARENA_WIDTH, 0.045);
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.sharedGeos.push(lineGeo);
    this.sharedMats.push(lineMat);

    const distances = [4, 8, 12, 18, 24, 30, 40, 50, 60];
    const stripInstances = new THREE.InstancedMesh(lineGeo, lineMat, distances.length);
    const dummy = new THREE.Object3D();

    // Shared geometry for all side wall distance markers (1 geometry)
    const labelGeo = new THREE.PlaneGeometry(2.6, 0.96);
    this.sharedGeos.push(labelGeo);

    for (let i = 0; i < distances.length; i++) {
      const dist = distances[i];
      dummy.position.set(0, 0.012, -dist);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stripInstances.setMatrixAt(i, dummy.matrix);

      const tex = this.createDistanceStripTexture(dist, 'rgba(226, 213, 190, 0.25)');
      this.sideMarkerTextures.push(tex);
      const labelMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
      this.sharedMats.push(labelMat);

      const leftLabel = new THREE.Mesh(labelGeo, labelMat);
      leftLabel.position.set(-halfW + 0.04, 0.9, -dist);
      leftLabel.rotation.y = Math.PI / 2;
      this.arenaGroup.add(leftLabel);

      const rightLabel = new THREE.Mesh(labelGeo, labelMat);
      rightLabel.position.set(halfW - 0.04, 0.9, -dist);
      rightLabel.rotation.y = -Math.PI / 2;
      this.arenaGroup.add(rightLabel);
    }
    stripInstances.instanceMatrix.needsUpdate = true;
    stripInstances.computeBoundingSphere();
    this.arenaGroup.add(stripInstances);

    const centerLineGeo = new THREE.PlaneGeometry(0.045, ARENA_HEIGHT);
    const centerLine = new THREE.Mesh(centerLineGeo, lineMat);
    centerLine.position.set(0, ARENA_HEIGHT / 2, farZ + 0.02);
    this.arenaGroup.add(centerLine);

    this.sharedGeos.push(
      floorGeo,
      ceilGeo,
      backWallGeo,
      sideWallGeo,
      horizonGeo,
      baseTrimGeo,
      centerLineGeo,
    );

    // Static arena geometry never moves — compute world matrices once and disable auto-update
    this.arenaGroup.updateMatrixWorld(true);
    this.arenaGroup.traverse((obj) => {
      obj.matrixAutoUpdate = false;
    });
  }

  private createCoverPanelTexture(
    baseTopHex: string,
    baseBotHex: string,
    accentHex: string,
    stripeLabel: string,
  ): THREE.CanvasTexture {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;

    // Subtle vertical anodized graphite gradient
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, baseTopHex);
    grad.addColorStop(1, baseBotHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Fine brushed architectural panel frame & bevel highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 36, size - 40, size - 80);

    // Subtle horizontal architectural seam with hairline specular lip
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(20, size * 0.52);
    ctx.lineTo(size - 20, size * 0.52);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(20, size * 0.52 + 3);
    ctx.lineTo(size - 20, size * 0.52 + 3);
    ctx.stroke();

    // Precision top tactical accent stripe
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, size, 16);

    // Champagne hairline under top band
    ctx.fillStyle = 'rgba(226, 213, 190, 0.28)';
    ctx.fillRect(0, 16, size, 3);

    // Dark weighted anchor plinth at floor contact
    ctx.fillStyle = 'rgba(8, 10, 15, 0.84)';
    ctx.fillRect(0, size - 44, size, 44);

    // Crisp understated stenciled elevation label
    ctx.font = '600 28px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(226, 213, 190, 0.44)';
    ctx.textAlign = 'right';
    ctx.fillText(stripeLabel, size - 34, 74);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (!this.isSoftwareGl) {
      tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    }
    tex.needsUpdate = true;
    this.coverTextures.push(tex);
    return tex;
  }

  private buildDuelCoverArena(): void {
    const headGlitchTex = this.createCoverPanelTexture('#2b3444', '#1d2430', '#38bdf8', '1.1M');
    const pillarTex = this.createCoverPanelTexture('#242b38', '#171c26', '#ff3b5c', '2.8M');
    const flankTex = this.createCoverPanelTexture('#282f3e', '#1a202b', '#e5b869', '1.6M');

    // Satin brushed-metal PBR cover materials catching studio IBL
    this.duelTopMat = new THREE.MeshStandardMaterial({
      color: 0x353f50,
      roughness: 0.42,
      metalness: 0.48,
      envMapIntensity: 0.55,
    });
    this.duelHeadGlitchMat = new THREE.MeshStandardMaterial({
      map: headGlitchTex,
      roughness: 0.56,
      metalness: 0.24,
      envMapIntensity: 0.4,
    });
    this.duelPillarMat = new THREE.MeshStandardMaterial({
      map: pillarTex,
      roughness: 0.54,
      metalness: 0.26,
      envMapIntensity: 0.42,
    });
    this.duelFlankMat = new THREE.MeshStandardMaterial({
      map: flankTex,
      roughness: 0.56,
      metalness: 0.24,
      envMapIntensity: 0.4,
    });
    this.duelCapTrimMat = new THREE.MeshStandardMaterial({
      color: 0x161b24,
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 0.65,
    });
    this.duelBorderMat = new THREE.MeshBasicMaterial({
      color: 0xe2d5be,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.sharedMats.push(
      this.duelTopMat,
      this.duelHeadGlitchMat,
      this.duelPillarMat,
      this.duelFlankMat,
      this.duelCapTrimMat,
      this.duelBorderMat,
    );

    // Shared unit primitives reused across every map layout (0 geometry leaks on map switch)
    this.duelUnitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.duelUnitPlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedGeos.push(this.duelUnitBoxGeo, this.duelUnitPlaneGeo);

    this.rebuildDuelCoverLayout(this.currentDuelMapId);
  }

  private rebuildDuelCoverLayout(mapId: DuelMapId): void {
    if (
      !this.duelUnitBoxGeo ||
      !this.duelUnitPlaneGeo ||
      !this.duelTopMat ||
      !this.duelHeadGlitchMat ||
      !this.duelPillarMat ||
      !this.duelFlankMat ||
      !this.duelCapTrimMat ||
      !this.duelBorderMat
    ) {
      return;
    }

    // Clear previous cover meshes & instanced buffers cleanly (materials & unit geos stay shared)
    this.duelCoverGroup.matrixAutoUpdate = true;
    while (this.duelCoverGroup.children.length > 0) {
      this.duelCoverGroup.remove(this.duelCoverGroup.children[0]);
    }
    this.duelPlinthInstances?.dispose();
    this.duelBoundInstances?.dispose();
    this.duelPlinthInstances = null;
    this.duelBoundInstances = null;
    this.duelCoverMeshes.length = 0;

    const map = getDuelMap(mapId);
    const boxes = map.covers;
    const bounds = map.bounds;

    // Instanced subtle ground plinth bases for all covers (N -> 1 draw call)
    const plinthInstances = new THREE.InstancedMesh(
      this.duelUnitBoxGeo,
      this.duelCapTrimMat,
      boxes.length,
    );
    const dummy = new THREE.Object3D();

    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      const sideMat =
        box.kind === 'head_glitch'
          ? this.duelHeadGlitchMat
          : box.kind === 'full_pillar'
            ? this.duelPillarMat
            : this.duelFlankMat;

      // [+x, -x, +y (top), -y, +z, -z]
      const mesh = new THREE.Mesh(this.duelUnitBoxGeo, [
        sideMat,
        sideMat,
        this.duelTopMat,
        this.duelTopMat,
        sideMat,
        sideMat,
      ]);
      mesh.position.set(box.x, box.height * 0.5, box.z);
      mesh.scale.set(box.width, box.height, box.depth);
      mesh.userData = { isCover: true, coverId: box.id };
      this.duelCoverGroup.add(mesh);
      this.duelCoverMeshes.push(mesh);

      // Grounded metallic chamfer plinth (sits flush on floor y=0..0.06)
      dummy.position.set(box.x, 0.03, box.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(box.width + 0.09, 0.06, box.depth + 0.09);
      dummy.updateMatrix();
      plinthInstances.setMatrixAt(i, dummy.matrix);
    }
    plinthInstances.instanceMatrix.needsUpdate = true;
    plinthInstances.computeBoundingSphere();
    this.duelPlinthInstances = plinthInstances;
    this.duelCoverGroup.add(plinthInstances);

    // Instanced floor tactical perimeter frame matched to active map bounds
    const boundInstances = new THREE.InstancedMesh(
      this.duelUnitPlaneGeo,
      this.duelBorderMat,
      4,
    );
    const spanX = bounds.maxX - bounds.minX;
    const spanZ = bounds.maxZ - bounds.minZ;
    const centerX = (bounds.minX + bounds.maxX) * 0.5;
    const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

    const boundTransforms: [number, number, number, number][] = [
      [bounds.minX, centerZ, 0.07, spanZ],
      [bounds.maxX, centerZ, 0.07, spanZ],
      [centerX, bounds.minZ, spanX, 0.07],
      [centerX, bounds.maxZ, spanX, 0.07],
    ];
    for (let i = 0; i < boundTransforms.length; i++) {
      const [bx, bz, sx, sy] = boundTransforms[i];
      dummy.position.set(bx, 0.016, bz);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(sx, sy, 1);
      dummy.updateMatrix();
      boundInstances.setMatrixAt(i, dummy.matrix);
    }
    boundInstances.instanceMatrix.needsUpdate = true;
    boundInstances.computeBoundingSphere();
    this.duelBoundInstances = boundInstances;
    this.duelCoverGroup.add(boundInstances);

    // Static cover boxes never move — precompute world matrices once
    this.duelCoverGroup.updateMatrixWorld(true);
    this.duelCoverGroup.traverse((obj) => {
      obj.matrixAutoUpdate = false;
    });
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.onWindowResizeBound);
    document.removeEventListener('fullscreenchange', this.onFullscreenChangeBound);

    this.floorTexture?.dispose();
    this.wallTexture?.dispose();
    this.ceilingTexture?.dispose();
    this.shadowDiscTexture?.dispose();
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
    this.scene.environment = null;

    for (const tex of this.sideMarkerTextures) tex.dispose();
    this.sideMarkerTextures = [];
    for (const tex of this.coverTextures) tex.dispose();
    this.coverTextures = [];
    this.duelCoverMeshes.length = 0;

    this.wallMaterial.dispose();
    this.floorMaterial.dispose();
    this.ceilingMaterial.dispose();
    this.trimMaterial.dispose();

    this.duelPlinthInstances?.dispose();
    this.duelBoundInstances?.dispose();
    this.duelPlinthInstances = null;
    this.duelBoundInstances = null;

    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    this.sharedGeos = [];
    this.sharedMats = [];

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
