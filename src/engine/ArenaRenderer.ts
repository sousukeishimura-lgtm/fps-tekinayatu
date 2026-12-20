import * as THREE from 'three';
import type { VisualSettings } from '../types/settings';

const ARENA_WIDTH = 36;
const ARENA_DEPTH = 44;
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

  private container: HTMLElement;
  private resizeObserver: ResizeObserver;

  private wallMaterial: THREE.MeshBasicMaterial;
  private floorMaterial: THREE.MeshBasicMaterial;
  private ceilingMaterial: THREE.MeshBasicMaterial;
  private trimMaterial: THREE.MeshBasicMaterial;
  private sideMarkerTextures: THREE.CanvasTexture[] = [];

  private floorTexture: THREE.CanvasTexture | null = null;
  private wallTexture: THREE.CanvasTexture | null = null;
  private ceilingTexture: THREE.CanvasTexture | null = null;
  private shadowDiscTexture: THREE.CanvasTexture | null = null;

  private arenaGroup: THREE.Group;
  private visualSettings: VisualSettings;
  private currentResolutionScale = 1.0;

  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;
  private readonly onWindowResizeBound: () => void;
  private readonly onFullscreenChangeBound: () => void;

  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];

  constructor(container: HTMLElement, initialVisual: VisualSettings) {
    this.container = container;
    this.visualSettings = initialVisual;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });
    this.renderer.shadowMap.enabled = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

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

    this.camera = new THREE.PerspectiveCamera(90, 16 / 9, 0.05, 120);
    // Strict Apex Legends camera Euler order
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, 1.65, 0);

    this.arenaGroup = new THREE.Group();
    this.botsGroup = new THREE.Group();
    this.scene.add(this.arenaGroup);
    this.scene.add(this.botsGroup);

    this.wallMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.floorMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.ceilingMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.trimMaterial = new THREE.MeshBasicMaterial({ color: 0x262c38 });

    this.buildArena(initialVisual.arenaWallColor, initialVisual.arenaGridColor);
    this.applyResolutionScale(initialVisual.resolutionScale);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();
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
    ctx.fillStyle = `#${bg.getHexString()}`;
    ctx.fillRect(0, 0, size, size);

    const line = new THREE.Color(lineHex);
    const minorStep = size / majorEvery;

    ctx.strokeStyle = `rgba(${Math.round(line.r * 255)}, ${Math.round(line.g * 255)}, ${Math.round(line.b * 255)}, 0.62)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 1; i < majorEvery; i++) {
      const p = i * minorStep;
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
    }
    ctx.stroke();

    ctx.strokeStyle = `rgba(${Math.round(line.r * 255)}, ${Math.round(line.g * 255)}, ${Math.round(line.b * 255)}, 1.0)`;
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, size, size);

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
    ctx.fillRect(0, 74, 256, 4);

    ctx.font = '600 44px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.56)';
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
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.22)');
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

    this.floorTexture = this.createGridTexture(wallHex, gridHex, ARENA_WIDTH / 4, ARENA_DEPTH / 4, 0.84, 4);
    this.wallTexture = this.createGridTexture(wallHex, gridHex, ARENA_WIDTH / 4, ARENA_HEIGHT / 4, 1.0, 4);
    this.ceilingTexture = this.createGridTexture(wallHex, gridHex, ARENA_WIDTH / 8, ARENA_DEPTH / 8, 0.72, 2);

    this.floorMaterial.map = this.floorTexture;
    this.floorMaterial.needsUpdate = true;

    this.wallMaterial.map = this.wallTexture;
    this.wallMaterial.needsUpdate = true;

    this.ceilingMaterial.map = this.ceilingTexture;
    this.ceilingMaterial.needsUpdate = true;

    const trim = this.trimMaterial.color;
    trim.set(gridHex).multiplyScalar(1.15);
  }

  private buildArena(wallHex: string, gridHex: string): void {
    this.refreshArenaTextures(wallHex, gridHex);
    this.shadowDiscTexture = this.createShadowDiscTexture();

    const halfW = ARENA_WIDTH / 2;
    const farZ = -34;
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

    const horizonGeo = new THREE.PlaneGeometry(ARENA_WIDTH, 0.08);
    const horizonBand = new THREE.Mesh(horizonGeo, this.trimMaterial);
    horizonBand.position.set(0, 1.65, farZ + 0.02);
    this.arenaGroup.add(horizonBand);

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

    const lineGeo = new THREE.PlaneGeometry(ARENA_WIDTH, 0.06);
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.sharedGeos.push(lineGeo);
    this.sharedMats.push(lineMat);

    const distances = [8, 12, 18, 24, 30];
    for (const dist of distances) {
      const strip = new THREE.Mesh(lineGeo, lineMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(0, 0.012, -dist);
      this.arenaGroup.add(strip);

      const tex = this.createDistanceStripTexture(dist, '#475569');
      this.sideMarkerTextures.push(tex);
      const labelMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
      this.sharedMats.push(labelMat);
      const labelGeo = new THREE.PlaneGeometry(2.6, 0.96);
      this.sharedGeos.push(labelGeo);

      const leftLabel = new THREE.Mesh(labelGeo, labelMat);
      leftLabel.position.set(-halfW + 0.04, 0.9, -dist);
      leftLabel.rotation.y = Math.PI / 2;
      this.arenaGroup.add(leftLabel);

      const rightLabel = new THREE.Mesh(labelGeo, labelMat);
      rightLabel.position.set(halfW - 0.04, 0.9, -dist);
      rightLabel.rotation.y = -Math.PI / 2;
      this.arenaGroup.add(rightLabel);
    }

    const centerLineGeo = new THREE.PlaneGeometry(0.06, ARENA_HEIGHT);
    const centerLine = new THREE.Mesh(centerLineGeo, lineMat);
    centerLine.position.set(0, ARENA_HEIGHT / 2, farZ + 0.02);
    this.arenaGroup.add(centerLine);

    this.sharedGeos.push(floorGeo, ceilGeo, backWallGeo, sideWallGeo, horizonGeo, centerLineGeo);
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
    for (const tex of this.sideMarkerTextures) tex.dispose();
    this.sideMarkerTextures = [];

    this.wallMaterial.dispose();
    this.floorMaterial.dispose();
    this.ceilingMaterial.dispose();
    this.trimMaterial.dispose();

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
