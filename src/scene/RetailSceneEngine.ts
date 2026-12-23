import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FIXTURES, FLOOR_HEIGHT, WORLD_TILES } from '../game/catalog';
import {
  getDisplayTotalUnits,
  getFixtureCenter,
  getTileZone,
} from '../game/simulation';
import {
  getEntranceDoorInfo,
  getHorizontalEdge,
  getVerticalEdge,
  isOwnedTile,
  parseChunkKey,
} from '../game/rooms';
import type {
  GameModeState,
  GraphicsQuality,
  SimEvent,
  StoreState,
  WorkspaceMode,
} from '../game/types';
import {
  buildBoulevardTree,
  buildCharacterVisual,
  buildDeliveryVan,
  buildFixtureVisual,
  buildPlayerVisual,
  SharedModelAssets,
  syncFixtureVisualStock,
  updateArticulatedPose,
  type CharacterMotionAction,
  type CharacterVisual,
  type FixtureVisual,
} from './models';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';

export type SelectedFloorTarget =
  | { kind: 'fixture'; id: string }
  | { kind: 'employee'; id: string }
  | null;

export interface ProjectedAnchor {
  id: string;
  kind: 'task' | 'selected' | 'checkout' | 'empty';
  x: number;
  y: number;
  visible: boolean;
  label: string;
  progress?: number; // 0..1 for timed tasks
  targetFixtureId?: string;
}

export interface SceneCallbacks {
  onSelectObject: (target: SelectedFloorTarget) => void;
  onProjectAnchors: (anchors: ProjectedAnchor[]) => void;
}

interface BurstParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

const MAX_PARTICLES = 44;
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _camGoalPos = new THREE.Vector3();
const _camGoalLook = new THREE.Vector3();
const _camLookCurrent = new THREE.Vector3();
const _sunDirScratch = new THREE.Vector3(0.45, 0.72, 0.52).normalize();
const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();
const _tmpColorC = new THREE.Color();
const _overcastTint = new THREE.Color(0x99a7b2);
const _rainTint = new THREE.Color(0x748494);
const _burstColor = new THREE.Color();

interface SkyKeyframe {
  minute: number;
  zenith: THREE.Color;
  midSky: THREE.Color;
  horizon: THREE.Color;
  sunColor: THREE.Color;
  sunInt: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiInt: number;
  exposure: number;
  envInt: number;
  practical: number;
}

const SKY_KEYFRAMES: SkyKeyframe[] = [
  {
    minute: 0,
    zenith: new THREE.Color(0x0f1a2e),
    midSky: new THREE.Color(0x17263d),
    horizon: new THREE.Color(0x22334d),
    sunColor: new THREE.Color(0x8eaad6),
    sunInt: 0.26,
    hemiSky: new THREE.Color(0x405a80),
    hemiGround: new THREE.Color(0x2a2824),
    hemiInt: 0.56,
    exposure: 1.12,
    envInt: 0.38,
    practical: 1.0,
  },
  {
    minute: 330,
    zenith: new THREE.Color(0x4c6b94),
    midSky: new THREE.Color(0x9e9fb8),
    horizon: new THREE.Color(0xf3c4a0),
    sunColor: new THREE.Color(0xffd2ae),
    sunInt: 0.78,
    hemiSky: new THREE.Color(0xc7c9dc),
    hemiGround: new THREE.Color(0x9e8b7a),
    hemiInt: 0.68,
    exposure: 1.05,
    envInt: 0.62,
    practical: 0.45,
  },
  {
    minute: 450,
    zenith: new THREE.Color(0x5688bf),
    midSky: new THREE.Color(0x9fc3e4),
    horizon: new THREE.Color(0xe8dec9),
    sunColor: new THREE.Color(0xffead0),
    sunInt: 1.18,
    hemiSky: new THREE.Color(0xcee2f6),
    hemiGround: new THREE.Color(0xb6a690),
    hemiInt: 0.76,
    exposure: 1.0,
    envInt: 0.88,
    practical: 0.05,
  },
  {
    minute: 720,
    zenith: new THREE.Color(0x5b93c8),
    midSky: new THREE.Color(0x9ec6e8),
    horizon: new THREE.Color(0xdcebf5),
    sunColor: new THREE.Color(0xfff4e0),
    sunInt: 1.36,
    hemiSky: new THREE.Color(0xd9ebfc),
    hemiGround: new THREE.Color(0xbeb19b),
    hemiInt: 0.82,
    exposure: 0.98,
    envInt: 1.0,
    practical: 0.0,
  },
  {
    minute: 1050,
    zenith: new THREE.Color(0x466891),
    midSky: new THREE.Color(0x9c9ab0),
    horizon: new THREE.Color(0xebc79b),
    sunColor: new THREE.Color(0xffdcac),
    sunInt: 1.08,
    hemiSky: new THREE.Color(0xc9cedb),
    hemiGround: new THREE.Color(0xb0967c),
    hemiInt: 0.74,
    exposure: 1.02,
    envInt: 0.78,
    practical: 0.35,
  },
  {
    minute: 1140,
    zenith: new THREE.Color(0x2e3e66),
    midSky: new THREE.Color(0x6a658a),
    horizon: new THREE.Color(0xf2b582),
    sunColor: new THREE.Color(0xffc385),
    sunInt: 0.62,
    hemiSky: new THREE.Color(0x7f86a8),
    hemiGround: new THREE.Color(0x7c6654),
    hemiInt: 0.64,
    exposure: 1.06,
    envInt: 0.55,
    practical: 0.78,
  },
  {
    minute: 1260,
    zenith: new THREE.Color(0x16243b),
    midSky: new THREE.Color(0x20324d),
    horizon: new THREE.Color(0x2c3f5b),
    sunColor: new THREE.Color(0x9ab4db),
    sunInt: 0.3,
    hemiSky: new THREE.Color(0x4a658c),
    hemiGround: new THREE.Color(0x332f2b),
    hemiInt: 0.58,
    exposure: 1.1,
    envInt: 0.42,
    practical: 0.98,
  },
];

const SKY_VERT_SHADER = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG_SHADER = `
uniform vec3 uZenith;
uniform vec3 uMidSky;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform float uSunVis;
uniform float uHorizonGlow;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 cLow = mix(uHorizon, uMidSky, smoothstep(0.0, 0.28, h));
  vec3 cSky = mix(cLow, uZenith, smoothstep(0.22, 0.85, h));
  float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
  float mie = pow(sunAmt, 8.0) * 0.22 * uSunVis;
  float disc = smoothstep(0.996, 0.9992, sunAmt) * 0.65 * uSunVis;
  vec3 sunTint = mix(uHorizon, vec3(1.0, 0.96, 0.88), 0.55);
  cSky += sunTint * (mie + disc);
  cSky += uHorizon * (exp(-h * 9.0) * 0.08 * uHorizonGlow);
  gl_FragColor = vec4(cSky, 1.0);
}
`;

const MAX_RAIN_HIGH = 120;
const MAX_RAIN_LOW = 48;

interface RainDrop {
  x: number;
  y: number;
  z: number;
  speed: number;
}

function lerpAngle(current: number, target: number, t: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Microsoft Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class RetailSceneEngine {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private isSoftwareGl: boolean;
  private quality: GraphicsQuality;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunKey: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private pendantLightA!: THREE.PointLight;
  private pendantLightB!: THREE.PointLight;
  private skyDomeMesh!: THREE.Mesh;
  private skyUniforms!: {
    uZenith: { value: THREE.Color };
    uMidSky: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunVis: { value: number };
    uHorizonGlow: { value: number };
  };
  private textures: ProceduralTextureSet;
  private assets: SharedModelAssets;

  private architectureGroup = new THREE.Group();
  private exteriorWallMeshesGroup = new THREE.Group();
  private floorSurfaceGroup = new THREE.Group();
  private interiorWallMeshesGroup = new THREE.Group();
  private exteriorWallsByFloor = new Map<number, THREE.Group>();
  private floorSurfaceByFloor = new Map<number, THREE.Group>();
  private interiorWallsByFloor = new Map<number, THREE.Group>();
  private fixtureGroup = new THREE.Group();
  private actorGroup = new THREE.Group();
  private liveWallsVisible = true;
  private ghostWallsVisible = false;
  private ghostViewMode = false;
  private ghostCameraDist = 12.0;
  private ghostLookTarget = { x: 0, z: 0 };
  private deliveryVanGroup: THREE.Group | null = null;
  private treeCanopies: THREE.Object3D[] = [];
  private bollardLampMats: THREE.MeshStandardMaterial[] = [];
  private signMaterialRef: THREE.MeshPhysicalMaterial | null = null;
  private roadMaterialRef: THREE.MeshStandardMaterial | null = null;
  private sidewalkMaterialRef: THREE.MeshStandardMaterial | null = null;
  private archDisposables: Array<{ dispose: () => void }> = [];
  private interiorDisposables: Array<{ dispose: () => void }> = [];

  private builtChunksSig = '';
  private builtUnlockedFloors = 0;
  private builtTopologyVersion = -1;
  private rainMesh!: THREE.InstancedMesh;
  private rainDrops: RainDrop[] = [];
  private hoverReticle!: THREE.Mesh;
  private lastHoverRaycastMs = 0;
  private atmosphereTime = 0;
  private smoothedWeatherRain = 0;
  private smoothedWeatherOvercast = 0;
  private smoothedPracticalGlow = 0;

  private playerVisual: CharacterVisual;
  private playerMovingFlag = false;
  private playerMoveHoldSec = 0;
  private fixtureVisuals = new Map<string, FixtureVisual>();
  private customerVisuals = new Map<string, CharacterVisual>();
  private employeeVisuals = new Map<string, CharacterVisual>();
  private raycastHitMeshes: THREE.Object3D[] = [];

  private particles: BurstParticle[] = [];
  private particleMesh: THREE.InstancedMesh;
  private particleCursor = 0;

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private activeLookPointerId: number | null = null;
  private pointerDownPos = { x: 0, y: 0, time: 0 };
  private lastDragPos = { x: 0, y: 0 };

  private cameraYaw = 0.24;
  private cameraPitch = 0.64;
  private cameraDist = 7.4;
  private titleAngle = 0.65;
  private reducedMotionQuery: MediaQueryList | null = null;
  private prefersReducedMotion = false;

  private keysPressed = new Set<string>();
  private joystickInput = { x: 0, z: 0 };
  private gameMode: GameModeState = 'title';
  private workspaceMode: WorkspaceMode = 'floor';
  private selectedTarget: SelectedFloorTarget = null;
  private latestState: StoreState;
  private simAlpha = 1;

  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private lastFrameMs = performance.now();
  private simTickHook: ((dt: number, moveWorldX: number, moveWorldZ: number) => void) | null = null;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialState: StoreState,
    initialQuality: GraphicsQuality,
    callbacks: SceneCallbacks,
    detectedSoftwareGl?: boolean
  ) {
    this.container = container;
    this.latestState = initialState;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectedSoftwareGl ?? detectSoftwareGl();
    this.quality = this.isSoftwareGl ? 'low' : initialQuality;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.cameraDist = width < 640 ? 8.6 : 7.4;

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.prefersReducedMotion = this.reducedMotionQuery.matches;
      this.reducedMotionQuery.addEventListener('change', this.onReducedMotionChange);
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setSize(width, height);

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
    });

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xdcebf5, 0.008);

    // Procedural GLSL Atmospheric Sky Dome
    this.skyUniforms = {
      uZenith: { value: new THREE.Color(0x5b93c8) },
      uMidSky: { value: new THREE.Color(0x9ec6e8) },
      uHorizon: { value: new THREE.Color(0xdcebf5) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
      uSunVis: { value: 1.0 },
      uHorizonGlow: { value: 0.4 },
    };
    const skyGeo = new THREE.SphereGeometry(125, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: SKY_VERT_SHADER,
      fragmentShader: SKY_FRAG_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDomeMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyDomeMesh.frustumCulled = false;
    this.scene.add(this.skyDomeMesh);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(46, width / Math.max(height, 1), 0.2, 180);

    this.hemiLight = new THREE.HemisphereLight(0xd9ebfc, 0xbeb19b, 0.82);
    this.scene.add(this.hemiLight);

    this.sunKey = new THREE.DirectionalLight(0xfff4e0, 1.36);
    this.sunKey.position.set(14, 22, 12);
    this.sunKey.shadow.camera.near = 2;
    this.sunKey.shadow.camera.far = 65;
    const d = 16;
    this.sunKey.shadow.camera.left = -d;
    this.sunKey.shadow.camera.right = d;
    this.sunKey.shadow.camera.top = d;
    this.sunKey.shadow.camera.bottom = -d;
    this.sunKey.shadow.bias = -0.0004;
    this.sunKey.shadow.normalBias = 0.025;
    this.sunKey.shadow.radius = 3.5;
    this.scene.add(this.sunKey);
    this.scene.add(this.sunKey.target);

    this.rimLight = new THREE.DirectionalLight(0xc2e0ff, 0.36);
    this.rimLight.position.set(-14, 10, -14);
    this.scene.add(this.rimLight);

    // 2 zero-shadow warm pendant PointLight pools for welcoming dusk interiors
    this.pendantLightA = new THREE.PointLight(0xffdca8, 0, 12, 2);
    this.pendantLightB = new THREE.PointLight(0xffdca8, 0, 12, 2);
    this.scene.add(this.pendantLightA);
    this.scene.add(this.pendantLightB);

    const maxAniso = this.isSoftwareGl ? 1 : this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso, initialState.storeName);
    this.assets = new SharedModelAssets(this.textures, this.quality === 'low');

    this.applyGraphicsQuality(this.quality);

    this.scene.add(this.architectureGroup);
    this.architectureGroup.add(this.exteriorWallMeshesGroup);
    this.scene.add(this.floorSurfaceGroup);
    this.scene.add(this.interiorWallMeshesGroup);
    this.scene.add(this.fixtureGroup);
    this.scene.add(this.actorGroup);

    // Translucent brass hover reticle at exact Y stratum (baseY + 0.038, renderOrder 2)
    const retGeo = new THREE.RingGeometry(0.46, 0.54, 32);
    const retMat = new THREE.MeshBasicMaterial({
      color: 0xc4963d,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    });
    this.hoverReticle = new THREE.Mesh(retGeo, retMat);
    this.hoverReticle.rotation.x = -Math.PI / 2;
    this.hoverReticle.renderOrder = 2;
    this.hoverReticle.visible = false;
    this.scene.add(this.hoverReticle);

    this.playerVisual = buildPlayerVisual(this.assets, this.quality !== 'low');
    this.actorGroup.add(this.playerVisual.group);

    // Pooled InstancedMesh particles with per-instance color for tiered bursts
    const pGeo = new THREE.OctahedronGeometry(0.11, 0);
    const pMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.25,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    _burstColor.setHex(0xc4963d);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, scale: 0 });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _burstColor);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Pooled InstancedMesh rain streaks (High/Med 120, Low/Software 48)
    const rainGeo = new THREE.BoxGeometry(0.018, 0.58, 0.018);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xcbe0f0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, MAX_RAIN_HIGH);
    this.rainMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    for (let i = 0; i < MAX_RAIN_HIGH; i++) {
      this.rainDrops.push({
        x: (Math.sin(i * 12.98) * 0.5) * 28,
        y: (i / MAX_RAIN_HIGH) * 14,
        z: (Math.cos(i * 78.23) * 0.5) * 24,
        speed: 13 + (i % 5) * 1.6,
      });
      _mat4.makeScale(0, 0, 0);
      this.rainMesh.setMatrixAt(i, _mat4);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.rainMesh);

    this.rebuildArchitecture(initialState);
    this.rebuildInteriorTopology(initialState);
    this.syncState(initialState, 1);
    this.updateAtmosphereAndEnvironment(0.016, true);

    const p0 = this.gridToWorld(initialState.player.x, initialState.player.z);
    _camLookCurrent.set(p0.x, (initialState.player.floor ?? 0) * FLOOR_HEIGHT + 1.0, p0.z);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindInputListeners();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  public applyGraphicsQuality(nextQuality: GraphicsQuality): void {
    const effective: GraphicsQuality = this.isSoftwareGl ? 'low' : nextQuality;
    this.quality = effective;
    const dpr = this.isSoftwareGl
      ? 1
      : effective === 'low'
      ? 1
      : effective === 'medium'
      ? Math.min(window.devicePixelRatio || 1, 1.5)
      : Math.min(window.devicePixelRatio || 1, 2.0);
    this.renderer.setPixelRatio(dpr);

    const enableShadows = effective !== 'low';
    this.renderer.shadowMap.enabled = enableShadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sunKey.castShadow = enableShadows;
    const mapSize = effective === 'high' ? 2048 : 1024;
    if (this.sunKey.shadow.mapSize.width !== mapSize) {
      this.sunKey.shadow.mapSize.width = mapSize;
      this.sunKey.shadow.mapSize.height = mapSize;
      this.sunKey.shadow.map?.dispose();
      this.sunKey.shadow.map = null;
    }
    // Force refresh of fixture product props to match new quality density cap
    for (const vis of this.fixtureVisuals.values()) {
      vis.lastStockSignature = '';
    }
  }

  public setSimTickHook(hook: (dt: number, moveWorldX: number, moveWorldZ: number) => void): void {
    this.simTickHook = hook;
  }

  public setGameMode(mode: GameModeState): void {
    this.gameMode = mode;
    if (mode !== 'playing') {
      this.keysPressed.clear();
      this.joystickInput.x = 0;
      this.joystickInput.z = 0;
    }
  }

  public setWorkspaceMode(mode: WorkspaceMode): void {
    this.workspaceMode = mode;
    if (mode !== 'floor') {
      this.keysPressed.clear();
      this.joystickInput.x = 0;
      this.joystickInput.z = 0;
    }
    if (mode !== 'build' && this.ghostViewMode) {
      this.setGhostViewMode(false);
    }
  }

  public setSelectedTarget(target: SelectedFloorTarget): void {
    this.selectedTarget = target;
    this.syncSelectionRings();
  }

  public setJoystickInput(x: number, z: number): void {
    this.joystickInput.x = x;
    this.joystickInput.z = z;
  }

  public resetCameraView(): void {
    this.cameraYaw = 0.24;
    this.cameraPitch = 0.64;
    this.cameraDist = this.container.clientWidth < 640 ? 8.6 : 7.4;
  }

  private applyEffectiveWallsVisibility(): void {
    const visible = this.ghostViewMode ? this.ghostWallsVisible : this.liveWallsVisible;
    this.exteriorWallMeshesGroup.visible = visible;
    this.interiorWallMeshesGroup.visible = visible;
  }

  public setWallsVisible(visible: boolean): void {
    this.liveWallsVisible = visible;
    this.applyEffectiveWallsVisibility();
  }

  public isWallsVisible(): boolean {
    return this.liveWallsVisible;
  }

  public setGhostWallsVisible(visible: boolean): void {
    this.ghostWallsVisible = visible;
    this.applyEffectiveWallsVisibility();
  }

  public isGhostWallsVisible(): boolean {
    return this.ghostWallsVisible;
  }

  private getStoreWorldBounds(state: StoreState): {
    centerX: number;
    centerZ: number;
    width: number;
    depth: number;
    doorWorldX: number;
    doorWorldZ: number;
  } {
    const topo = state.topology;
    const minX = topo.minTileX ?? 20;
    const maxX = topo.maxTileX ?? 29;
    const minZ = topo.minTileZ ?? 20;
    const maxZ = topo.maxTileZ ?? 29;
    const width = maxX - minX + 1;
    const depth = maxZ - minZ + 1;
    const centerX = (minX + maxX + 1) / 2 - WORLD_TILES / 2;
    const centerZ = (minZ + maxZ + 1) / 2 - WORLD_TILES / 2;
    const ent = getEntranceDoorInfo(topo);
    const doorWorldX = (ent.leftX + ent.rightX + 1) / 2 - WORLD_TILES / 2;
    const doorWorldZ = ent.edgeZ - WORLD_TILES / 2;
    return { centerX, centerZ, width, depth, doorWorldX, doorWorldZ };
  }

  public resetGhostCamera(): void {
    const bounds = this.getStoreWorldBounds(this.latestState);
    this.ghostLookTarget = { x: bounds.centerX, z: bounds.centerZ };
    this.ghostCameraDist = Math.max(
      9.5,
      (bounds.width + bounds.depth) * 0.62 + ((this.latestState.topology.unlockedFloors ?? 1) - 1) * 3.0
    );
  }

  private applyEffectiveFloorVisibility(): void {
    const activeFloor = this.latestState.activeFloor ?? 0;
    const maxVisibleFloor = this.ghostViewMode
      ? (this.latestState.topology.unlockedFloors ?? 1) - 1
      : activeFloor;

    for (const [f, grp] of this.exteriorWallsByFloor.entries()) {
      grp.visible = f <= maxVisibleFloor;
    }
    for (const [f, grp] of this.floorSurfaceByFloor.entries()) {
      grp.visible = f <= maxVisibleFloor;
    }
    for (const [f, grp] of this.interiorWallsByFloor.entries()) {
      grp.visible = f <= maxVisibleFloor;
    }
  }

  public setGhostViewMode(enabled: boolean): void {
    if (this.ghostViewMode === enabled) return;
    this.ghostViewMode = enabled;
    this.activeLookPointerId = null;
    this.actorGroup.visible = !enabled;
    if (enabled) {
      this.ghostWallsVisible = false;
      this.resetGhostCamera();
    } else {
      const p = this.gridToWorld(this.latestState.player.x, this.latestState.player.z);
      _camLookCurrent.set(p.x, (this.latestState.player.floor ?? 0) * FLOOR_HEIGHT + 0.96, p.z);
    }
    this.applyEffectiveWallsVisibility();
    this.applyEffectiveFloorVisibility();
  }

  public isGhostViewMode(): boolean {
    return this.ghostViewMode;
  }

  private onReducedMotionChange = (e: MediaQueryListEvent): void => {
    this.prefersReducedMotion = e.matches;
  };

  public spawnBurstAtGrid(gx: number, gz: number, count = 8, floor = 0, colorHex = 0xc4963d): void {
    if (this.prefersReducedMotion) return;
    const w = this.gridToWorld(gx, gz);
    const burstCount = this.quality === 'low' ? Math.min(4, count) : count;
    _burstColor.setHex(colorHex);
    for (let i = 0; i < burstCount; i++) {
      const idx = this.particleCursor;
      const p = this.particles[idx];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const angle = (i / Math.max(1, burstCount)) * Math.PI * 2 + (this.particleCursor % 7) * 0.2;
      const speed = 1.05 + (i % 3) * 0.42;
      p.active = true;
      p.x = w.x;
      p.y = floor * FLOOR_HEIGHT + 1.25;
      p.z = w.z;
      p.vx = Math.cos(angle) * speed;
      p.vy = 2.0 + (i % 3) * 0.52;
      p.vz = Math.sin(angle) * speed;
      p.life = 0;
      p.maxLife = 0.68;
      p.scale = 0.85;
      this.particleMesh.setColorAt(idx, _burstColor);
    }
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  public emitEvents(events: SimEvent[]): void {
    for (const ev of events) {
      if ((ev.type === 'sale' || ev.type === 'restock' || ev.type === 'delivery') && ev.x !== undefined && ev.z !== undefined) {
        const hex = ev.type === 'sale' ? 0xc4963d : ev.type === 'restock' ? 0x2d8a68 : 0xd97706;
        this.spawnBurstAtGrid(ev.x, ev.z, ev.type === 'sale' ? 9 : 6, ev.floor ?? 0, hex);
      }
    }
  }

  public gridToWorld(gx: number, gz: number): { x: number; z: number } {
    return {
      x: gx - WORLD_TILES / 2,
      z: gz - WORLD_TILES / 2,
    };
  }

  private clearGroup(group: THREE.Group, owned?: Array<{ dispose: () => void }>): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
    }
    if (owned && owned.length > 0) {
      for (const res of owned) res.dispose();
      owned.length = 0;
    }
  }

  private rebuildArchitecture(state: StoreState): void {
    this.clearGroup(this.architectureGroup, this.archDisposables);
    this.clearGroup(this.exteriorWallMeshesGroup);
    this.exteriorWallsByFloor.clear();
    this.architectureGroup.add(this.exteriorWallMeshesGroup);
    this.applyEffectiveWallsVisibility();

    const topo = state.topology;
    const bounds = this.getStoreWorldBounds(state);
    const W = bounds.width;
    const D = bounds.depth;
    const wallH = 3.1;
    const wallT = 0.26;
    const shadow = this.quality !== 'low';
    const trackArch = <T extends { dispose: () => void }>(res: T): T => {
      this.archDisposables.push(res);
      return res;
    };

    // Reset dynamic scene handles before rebuilding architecture
    this.treeCanopies = [];
    this.bollardLampMats = [];
    this.signMaterialRef = null;
    this.roadMaterialRef = null;
    this.sidewalkMaterialRef = null;

    // Textured boulevard meadow turf ground (Y = -0.060)
    this.textures.grassColor.repeat.set(22, 22);
    this.textures.grassNormal.repeat.set(22, 22);
    const groundMat = trackArch(
      new THREE.MeshStandardMaterial({
        map: this.textures.grassColor,
        normalMap: this.textures.grassNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.94,
      })
    );
    const groundGeo = trackArch(new THREE.PlaneGeometry(180, 180));
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(bounds.centerX, -0.06, bounds.centerZ);
    ground.receiveShadow = shadow;
    this.architectureGroup.add(ground);

    // Sidewalk ashlar paving (top at Y = +0.020) + beveled limestone curb
    this.textures.sidewalkColor.repeat.set((W + 14) / 2, 2.5);
    this.textures.sidewalkNormal.repeat.set((W + 14) / 2, 2.5);
    this.textures.sidewalkRoughness.repeat.set((W + 14) / 2, 2.5);
    const sidewalkMat = trackArch(
      new THREE.MeshStandardMaterial({
        map: this.textures.sidewalkColor,
        normalMap: this.textures.sidewalkNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: this.textures.sidewalkRoughness,
        roughness: 0.82,
      })
    );
    this.sidewalkMaterialRef = sidewalkMat;
    const sidewalkGeo = trackArch(new THREE.BoxGeometry(W + 14, 0.08, 5.2));
    const sidewalk = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    sidewalk.position.set(bounds.centerX, -0.02, bounds.doorWorldZ + 2.6);
    sidewalk.receiveShadow = shadow;
    this.architectureGroup.add(sidewalk);

    const curbMat = trackArch(new THREE.MeshStandardMaterial({ color: 0xcbc2b0, roughness: 0.78 }));
    const curbGeo = trackArch(new THREE.BoxGeometry(W + 14.2, 0.11, 0.24));
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.set(bounds.centerX, -0.015, bounds.doorWorldZ + 5.2);
    curb.receiveShadow = shadow;
    this.architectureGroup.add(curb);

    // Road asphalt (Y = -0.042) with dedicated linear roadRoughness for wet rain sheen
    this.textures.roadColor.repeat.set(18, 1);
    this.textures.roadNormal.repeat.set(18, 1);
    this.textures.roadRoughness.repeat.set(18, 1);
    const roadMat = trackArch(
      new THREE.MeshStandardMaterial({
        map: this.textures.roadColor,
        normalMap: this.textures.roadNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: this.textures.roadRoughness,
        roughness: 0.84,
      })
    );
    this.roadMaterialRef = roadMat;
    const roadGeo = trackArch(new THREE.PlaneGeometry(140, 8.2));
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(bounds.centerX, -0.042, bounds.doorWorldZ + 9.2);
    road.receiveShadow = shadow;
    this.architectureGroup.add(road);

    // Painted crosswalk leading straight to the entrance door (Y = -0.038, polygonOffset)
    const stripeMat = trackArch(
      new THREE.MeshStandardMaterial({
        color: 0xece4d0,
        roughness: 0.76,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const stripeGeo = trackArch(new THREE.PlaneGeometry(0.42, 6.4));
    for (let si = -2; si <= 2; si++) {
      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(bounds.doorWorldX + si * 0.72, -0.038, bounds.doorWorldZ + 9.2);
      stripe.receiveShadow = shadow;
      this.architectureGroup.add(stripe);
    }

    // Exterior perimeter walls across every unlocked floor (follows arbitrary chunk shape)
    this.textures.wallColor.repeat.set(1, 1);
    this.textures.wallNormal.repeat.set(1, 1);
    const wallMat = trackArch(
      new THREE.MeshStandardMaterial({
        map: this.textures.wallColor,
        normalMap: this.textures.wallNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.85,
      })
    );
    const trimMat = trackArch(
      new THREE.MeshStandardMaterial({
        color: 0x183a34,
        normalMap: this.textures.surfaces.steelNormal,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.55,
        metalness: 0.12,
      })
    );

    const hSegGeo = trackArch(new THREE.BoxGeometry(1.0 + wallT * 0.2, wallH, wallT));
    const vSegGeo = trackArch(new THREE.BoxGeometry(wallT, wallH, 1.0 + wallT * 0.2));
    const lowWindowWallGeo = trackArch(new THREE.BoxGeometry(1.02, 0.72, wallT));
    const glassWindowGeo = trackArch(new THREE.BoxGeometry(0.96, 1.82, 0.06));
    const ent = getEntranceDoorInfo(topo);
    const unlockedFloors = topo.unlockedFloors ?? 1;

    for (let f = 0; f < unlockedFloors; f++) {
      const floorGroup = new THREE.Group();
      const baseY = f * FLOOR_HEIGHT;
      this.exteriorWallsByFloor.set(f, floorGroup);
      this.exteriorWallMeshesGroup.add(floorGroup);

      for (let x = topo.minTileX; x <= topo.maxTileX; x++) {
        for (let z = topo.minTileZ; z <= topo.maxTileZ; z++) {
          if (!isOwnedTile(topo, x, z)) continue;
          const wx = x + 0.5 - WORLD_TILES / 2;
          const wz = z + 0.5 - WORLD_TILES / 2;

          // North exposed edge
          if (!isOwnedTile(topo, x, z - 1)) {
            const m = new THREE.Mesh(hSegGeo, wallMat);
            m.position.set(wx, baseY + wallH / 2, z - WORLD_TILES / 2 - wallT / 2);
            m.castShadow = shadow;
            m.receiveShadow = shadow;
            floorGroup.add(m);
          }

          // South exposed edge
          if (!isOwnedTile(topo, x, z + 1)) {
            const edgeZ = z + 1 - WORLD_TILES / 2 + wallT / 2;
            const isDoor = f === 0 && z === ent.z && (x === ent.leftX || x === ent.rightX);
            if (!isDoor) {
              if (f === 0 && z === ent.z) {
                // Boutique storefront window bay with honed stone sill, forest mullions, brass kick & sorted glazing
                const low = new THREE.Mesh(lowWindowWallGeo, wallMat);
                low.position.set(wx, baseY + 0.36, edgeZ);
                low.castShadow = shadow;
                low.receiveShadow = shadow;
                floorGroup.add(low);

                const kick = new THREE.Mesh(this.assets.unitBox, this.assets.brassTrimMat);
                kick.scale.set(1.0, 0.055, wallT + 0.03);
                kick.position.set(wx, baseY + 0.035, edgeZ);
                floorGroup.add(kick);

                const sill = new THREE.Mesh(this.assets.unitBox, curbMat);
                sill.scale.set(1.04, 0.09, wallT + 0.14);
                sill.position.set(wx, baseY + 0.73, edgeZ + 0.02);
                sill.castShadow = shadow;
                sill.receiveShadow = shadow;
                floorGroup.add(sill);

                const lintel = new THREE.Mesh(this.assets.unitBox, trimMat);
                lintel.scale.set(1.02, 0.54, wallT + 0.02);
                lintel.position.set(wx, baseY + 2.83, edgeZ);
                lintel.castShadow = shadow;
                floorGroup.add(lintel);

                const glass = new THREE.Mesh(glassWindowGeo, this.assets.glassMat);
                glass.position.set(wx, baseY + 1.66, edgeZ);
                glass.renderOrder = 3;
                floorGroup.add(glass);

                const sideMullion = new THREE.Mesh(this.assets.unitBox, trimMat);
                sideMullion.scale.set(0.055, 1.82, wallT + 0.04);
                sideMullion.position.set(wx + 0.49, baseY + 1.66, edgeZ);
                floorGroup.add(sideMullion);
              } else {
                const m = new THREE.Mesh(hSegGeo, wallMat);
                m.position.set(wx, baseY + wallH / 2, edgeZ);
                m.castShadow = shadow;
                m.receiveShadow = shadow;
                floorGroup.add(m);
              }
            }
          }

          // West exposed edge
          if (!isOwnedTile(topo, x - 1, z)) {
            const m = new THREE.Mesh(vSegGeo, wallMat);
            m.position.set(x - WORLD_TILES / 2 - wallT / 2, baseY + wallH / 2, wz);
            m.castShadow = shadow;
            m.receiveShadow = shadow;
            floorGroup.add(m);
          }

          // East exposed edge
          if (!isOwnedTile(topo, x + 1, z)) {
            const m = new THREE.Mesh(vSegGeo, wallMat);
            m.position.set(x + 1 - WORLD_TILES / 2 + wallT / 2, baseY + wallH / 2, wz);
            m.castShadow = shadow;
            m.receiveShadow = shadow;
            floorGroup.add(m);
          }
        }
      }

      // Ground-floor storefront fascia, sign, and awning anchored around entrance door
      if (f === 0) {
        let rowMinX = ent.leftX;
        while (isOwnedTile(topo, rowMinX - 1, ent.z) && !isOwnedTile(topo, rowMinX - 1, ent.z + 1)) {
          rowMinX--;
        }
        let rowMaxX = ent.rightX;
        while (isOwnedTile(topo, rowMaxX + 1, ent.z) && !isOwnedTile(topo, rowMaxX + 1, ent.z + 1)) {
          rowMaxX++;
        }
        const frontSpan = Math.max(4, rowMaxX - rowMinX + 1);
        const frontCenterX = (rowMinX + rowMaxX + 1) / 2 - WORLD_TILES / 2;
        const doorZ = bounds.doorWorldZ;

        const mullionGeo = trackArch(new THREE.BoxGeometry(0.12, 2.55, wallT + 0.04));
        for (const mx of [ent.leftX - WORLD_TILES / 2, ent.rightX + 1 - WORLD_TILES / 2]) {
          const mullion = new THREE.Mesh(mullionGeo, trimMat);
          mullion.position.set(mx, 1.28, doorZ + wallT / 2);
          floorGroup.add(mullion);
        }

        const fasciaGeo = trackArch(new THREE.BoxGeometry(frontSpan + 0.7, 0.68, 0.42));
        const fascia = new THREE.Mesh(fasciaGeo, trimMat);
        fascia.position.set(frontCenterX, wallH + 0.12, doorZ + 0.16);
        fascia.castShadow = shadow;
        floorGroup.add(fascia);

        const signW = Math.min(6.4, frontSpan * 0.62);
        const signGeo = trackArch(new THREE.PlaneGeometry(signW, 0.58));
        const signMat = trackArch(
          new THREE.MeshPhysicalMaterial({
            map: this.textures.signColor,
            emissiveMap: this.textures.signColor,
            emissive: new THREE.Color(0xfff1d6),
            emissiveIntensity: 0.04,
            roughness: 0.36,
            metalness: 0.12,
            clearcoat: this.quality === 'low' ? 0 : 0.45,
            clearcoatRoughness: 0.25,
          })
        );
        this.signMaterialRef = signMat;
        const signPlane = new THREE.Mesh(signGeo, signMat);
        signPlane.position.set(bounds.doorWorldX, wallH + 0.12, doorZ + 0.385);
        floorGroup.add(signPlane);

        const signHalfW = signW / 2 + 0.12;
        for (const sx of [-signHalfW, signHalfW]) {
          const stud = new THREE.Mesh(this.assets.unitBox, this.assets.brassTrimMat);
          stud.scale.set(0.1, 0.50, 0.06);
          stud.position.set(bounds.doorWorldX + sx, wallH + 0.12, doorZ + 0.38);
          floorGroup.add(stud);
        }

        this.textures.awningColor.repeat.set(frontSpan / 2.2, 1);
        this.textures.awningNormal.repeat.set(frontSpan / 2.2, 1);
        const awningMat = trackArch(
          new THREE.MeshStandardMaterial({
            map: this.textures.awningColor,
            normalMap: this.textures.awningNormal,
            normalScale: new THREE.Vector2(0.7, 0.7),
            roughness: 0.84,
          })
        );
        const awningGeo = trackArch(new THREE.BoxGeometry(frontSpan + 0.4, 0.1, 1.5));
        const awning = new THREE.Mesh(awningGeo, awningMat);
        awning.position.set(frontCenterX, wallH - 0.4, doorZ + 0.82);
        awning.rotation.x = 0.24;
        awning.castShadow = shadow;
        floorGroup.add(awning);

        const toothCount = Math.floor((frontSpan + 0.2) / 0.48);
        const toothSpan = (frontSpan + 0.2) / Math.max(1, toothCount);
        for (let i = 0; i < toothCount; i++) {
          const tx = frontCenterX - (frontSpan + 0.2) / 2 + toothSpan * (i + 0.5);
          const tooth = new THREE.Mesh(
            this.assets.unitBox,
            i % 2 === 0 ? trimMat : this.assets.creamMetalMat
          );
          tooth.scale.set(toothSpan * 0.84, 0.14, 0.08);
          tooth.position.set(tx, wallH - 0.63, doorZ + 1.53);
          floorGroup.add(tooth);
        }
      }
    }

    // Organic sculpted boulevard trees (inner plaza + flanking avenue trees)
    const treePositions = [
      { x: bounds.centerX - W / 2 - 2.4, z: bounds.doorWorldZ + 2.4, s: 1.0 },
      { x: bounds.centerX + W / 2 + 2.4, z: bounds.doorWorldZ + 2.4, s: 1.04 },
      { x: bounds.centerX - W / 2 - 6.6, z: bounds.doorWorldZ + 3.0, s: 0.92 },
      { x: bounds.centerX + W / 2 + 6.6, z: bounds.doorWorldZ + 3.0, s: 0.96 },
    ];
    for (const tp of treePositions) {
      const tree = buildBoulevardTree(this.assets, shadow);
      tree.position.set(tp.x, 0, tp.z);
      tree.scale.setScalar(tp.s);
      tree.rotation.y = (tp.x * 0.7) % (Math.PI * 2);
      if (tree.userData.canopyGroup) {
        this.treeCanopies.push(tree.userData.canopyGroup as THREE.Object3D);
      }
      this.architectureGroup.add(tree);
    }

    // 4 boulevard dusk streetlamp bollards along the curb
    const bollardXs = [
      bounds.doorWorldX - Math.max(3.6, W * 0.42),
      bounds.doorWorldX - 2.0,
      bounds.doorWorldX + 2.0,
      bounds.doorWorldX + Math.max(3.6, W * 0.42),
    ];
    for (const bx of bollardXs) {
      const bollard = new THREE.Group();
      bollard.position.set(bx, 0, bounds.doorWorldZ + 4.45);
      const base = new THREE.Mesh(this.assets.unitCyl, this.assets.darkMetalMat);
      base.scale.set(0.24, 0.14, 0.24);
      base.position.y = 0.07;
      bollard.add(base);
      const post = new THREE.Mesh(this.assets.unitCyl, this.assets.darkMetalMat);
      post.scale.set(0.11, 0.92, 0.11);
      post.position.y = 0.54;
      post.castShadow = shadow;
      bollard.add(post);
      const lampMat = trackArch(
        new THREE.MeshStandardMaterial({
          color: 0xfff0d4,
          emissive: 0xffc870,
          emissiveIntensity: 0.05,
          roughness: 0.28,
        })
      );
      this.bollardLampMats.push(lampMat);
      const glass = new THREE.Mesh(this.assets.unitCyl, lampMat);
      glass.scale.set(0.16, 0.22, 0.16);
      glass.position.y = 1.11;
      bollard.add(glass);
      const cap = new THREE.Mesh(this.assets.unitCyl, this.assets.brassTrimMat);
      cap.scale.set(0.22, 0.05, 0.22);
      cap.position.y = 1.24;
      bollard.add(cap);
      this.architectureGroup.add(bollard);
    }

    // Center interior warm pendant light pools
    this.pendantLightA.position.set(bounds.centerX - W * 0.22, 2.5, bounds.centerZ);
    this.pendantLightB.position.set(bounds.centerX + W * 0.22, 2.5, bounds.centerZ);

    this.deliveryVanGroup = buildDeliveryVan(this.assets, shadow);
    this.deliveryVanGroup.position.set(bounds.doorWorldX - W / 2 - 0.8, 0, bounds.doorWorldZ + 6.9);
    this.architectureGroup.add(this.deliveryVanGroup);

    this.builtChunksSig = (topo.ownedChunks ?? []).join(',');
    this.builtUnlockedFloors = unlockedFloors;
    this.applyEffectiveFloorVisibility();
  }

  /**
   * Renders chunk-aware zone floor slabs (with stairwell cutouts) AND 3D interior walls + doors per floor.
   */
  private rebuildInteriorTopology(state: StoreState): void {
    this.clearGroup(this.floorSurfaceGroup, this.interiorDisposables);
    this.clearGroup(this.interiorWallMeshesGroup);
    this.floorSurfaceByFloor.clear();
    this.interiorWallsByFloor.clear();

    const topo = state.topology;
    const shadow = this.quality !== 'low';
    const trackInt = <T extends { dispose: () => void }>(res: T): T => {
      this.interiorDisposables.push(res);
      return res;
    };

    // World-aligned texture repeat (1.0 repeat per 2 tiles => 2.5 on 5x5 chunk, 0.5 on 1x1 cutout tile)
    this.textures.floorColor.repeat.set(1, 1);
    this.textures.floorNormal.repeat.set(1, 1);
    this.textures.floorRoughness.repeat.set(1, 1);
    this.textures.floorBump.repeat.set(1, 1);
    const retailFloorMat = trackInt(
      new THREE.MeshPhysicalMaterial({
        map: this.textures.floorColor,
        normalMap: this.textures.floorNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: this.textures.floorRoughness,
        roughness: 0.72,
        metalness: 0.03,
        clearcoat: this.quality === 'low' ? 0 : 0.2,
        clearcoatRoughness: 0.38,
      })
    );
    const storageFloorMat = trackInt(
      new THREE.MeshStandardMaterial({
        map: this.textures.storageFloorColor,
        normalMap: this.textures.storageFloorNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: this.textures.storageFloorRoughness,
        roughness: 0.82,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const wallMat = trackInt(
      new THREE.MeshStandardMaterial({
        map: this.textures.interiorWallColor,
        normalMap: this.textures.interiorWallNormal,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughness: 0.82,
      })
    );

    const chunkSlabGeo = trackInt(new THREE.BoxGeometry(5, 0.08, 5));
    const scaleTopUv = (geo: THREE.BoxGeometry, uScale: number, vScale: number) => {
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
      }
      uv.needsUpdate = true;
    };
    scaleTopUv(chunkSlabGeo, 2.5, 2.5);
    const tileSlabGeo = trackInt(new THREE.BoxGeometry(1, 0.08, 1));
    scaleTopUv(tileSlabGeo, 0.5, 0.5);
    const storageOverlayGeo = trackInt(new THREE.PlaneGeometry(1, 1));
    const unlockedFloors = topo.unlockedFloors ?? 1;

    // Track stairwell cutouts from stairs placed on floor (f - 1)
    const stairCutoutsByUpperFloor = new Map<number, Set<string>>();
    for (const fix of state.fixtures) {
      if (fix.type !== 'stairs') continue;
      const upper = (fix.floor ?? 0) + 1;
      let set = stairCutoutsByUpperFloor.get(upper);
      if (!set) {
        set = new Set();
        stairCutoutsByUpperFloor.set(upper, set);
      }
      const w = fix.rotation % 2 === 0 ? 1 : 2;
      const d = fix.rotation % 2 === 0 ? 2 : 1;
      for (let dx = 0; dx < w; dx++) {
        for (let dz = 0; dz < d; dz++) {
          set.add(`${fix.gridX + dx},${fix.gridZ + dz}`);
        }
      }
    }

    const wallH = 2.45;
    const wallThick = 0.14;

    const addEdgeVisual = (
      targetGroup: THREE.Group,
      cx: number,
      baseY: number,
      cz: number,
      isHorizontal: boolean,
      kind: 'wall' | 'door'
    ) => {
      const g = new THREE.Group();
      g.position.set(cx, baseY, cz);
      if (!isHorizontal) g.rotation.y = Math.PI / 2;

      if (kind === 'wall') {
        const wall = new THREE.Mesh(this.assets.unitBox, wallMat);
        wall.scale.set(1.04, wallH, wallThick);
        wall.position.set(0, wallH / 2, 0);
        wall.castShadow = shadow;
        wall.receiveShadow = shadow;
        g.add(wall);
      } else {
        const postL = new THREE.Mesh(this.assets.unitBox, this.assets.darkMetalMat);
        postL.scale.set(0.08, wallH, wallThick + 0.02);
        postL.position.set(-0.46, wallH / 2, 0);
        g.add(postL);

        const postR = new THREE.Mesh(this.assets.unitBox, this.assets.darkMetalMat);
        postR.scale.set(0.08, wallH, wallThick + 0.02);
        postR.position.set(0.46, wallH / 2, 0);
        g.add(postR);

        const transom = new THREE.Mesh(this.assets.unitBox, wallMat);
        transom.scale.set(1.04, 0.42, wallThick);
        transom.position.set(0, wallH - 0.21, 0);
        g.add(transom);

        const leafPivot = new THREE.Group();
        leafPivot.position.set(-0.42, 0, 0);
        leafPivot.rotation.y = 0.65;
        const leaf = new THREE.Mesh(this.assets.unitBox, this.assets.doorWoodMat);
        leaf.scale.set(0.8, 2.0, 0.05);
        leaf.position.set(0.4, 1.0, 0);
        leaf.castShadow = shadow;
        leafPivot.add(leaf);
        // Brass door kickplate
        const kickPlate = new THREE.Mesh(this.assets.unitBox, this.assets.brassTrimMat);
        kickPlate.scale.set(0.76, 0.16, 0.056);
        kickPlate.position.set(0.4, 0.12, 0);
        leafPivot.add(kickPlate);
        const knob = new THREE.Mesh(this.assets.unitSphere, this.assets.brassTrimMat);
        knob.scale.set(0.06, 0.06, 0.09);
        knob.position.set(0.72, 0.96, 0);
        leafPivot.add(knob);
        g.add(leafPivot);
      }

      targetGroup.add(g);
    };

    for (let f = 0; f < unlockedFloors; f++) {
      const floorGroup = new THREE.Group();
      const wallGroup = new THREE.Group();
      this.floorSurfaceByFloor.set(f, floorGroup);
      this.interiorWallsByFloor.set(f, wallGroup);
      this.floorSurfaceGroup.add(floorGroup);
      this.interiorWallMeshesGroup.add(wallGroup);

      const baseY = f * FLOOR_HEIGHT;
      const cutouts = stairCutoutsByUpperFloor.get(f);

      for (const cKey of topo.ownedChunks ?? []) {
        const { cx, cz } = parseChunkKey(cKey);
        const x0 = cx * 5;
        const z0 = cz * 5;
        let hasCutoutInChunk = false;
        if (cutouts && cutouts.size > 0) {
          for (let dx = 0; dx < 5 && !hasCutoutInChunk; dx++) {
            for (let dz = 0; dz < 5; dz++) {
              if (cutouts.has(`${x0 + dx},${z0 + dz}`)) {
                hasCutoutInChunk = true;
                break;
              }
            }
          }
        }

        if (!hasCutoutInChunk) {
          const slab = new THREE.Mesh(chunkSlabGeo, retailFloorMat);
          slab.position.set(x0 + 2.5 - WORLD_TILES / 2, baseY - 0.02, z0 + 2.5 - WORLD_TILES / 2);
          slab.receiveShadow = shadow;
          floorGroup.add(slab);
        } else {
          for (let dx = 0; dx < 5; dx++) {
            for (let dz = 0; dz < 5; dz++) {
              const tx = x0 + dx;
              const tz = z0 + dz;
              if (cutouts?.has(`${tx},${tz}`)) continue;
              const tile = new THREE.Mesh(tileSlabGeo, retailFloorMat);
              tile.position.set(tx + 0.5 - WORLD_TILES / 2, baseY - 0.02, tz + 0.5 - WORLD_TILES / 2);
              tile.receiveShadow = shadow;
              floorGroup.add(tile);
            }
          }
        }
      }

      for (let x = topo.minTileX; x <= topo.maxTileX; x++) {
        for (let z = topo.minTileZ; z <= topo.maxTileZ; z++) {
          if (!isOwnedTile(topo, x, z)) continue;
          if (cutouts?.has(`${x},${z}`)) continue;
          if (getTileZone(topo, x, z, f) === 'storage') {
            // Exact Y stratum: baseY + 0.026 (strictly between slab +0.020 and contact shadow +0.031)
            const tile = new THREE.Mesh(storageOverlayGeo, storageFloorMat);
            tile.rotation.x = -Math.PI / 2;
            tile.position.set(x + 0.5 - WORLD_TILES / 2, baseY + 0.026, z + 0.5 - WORLD_TILES / 2);
            tile.renderOrder = 0;
            tile.receiveShadow = shadow;
            floorGroup.add(tile);
          }

          if (isOwnedTile(topo, x, z - 1)) {
            const edge = getHorizontalEdge(topo, x, z, f);
            if (edge === 'wall' || edge === 'door') {
              addEdgeVisual(wallGroup, x + 0.5 - WORLD_TILES / 2, baseY, z - WORLD_TILES / 2, true, edge);
            }
          }
          if (isOwnedTile(topo, x - 1, z)) {
            const edge = getVerticalEdge(topo, x, z, f);
            if (edge === 'wall' || edge === 'door') {
              addEdgeVisual(wallGroup, x - WORLD_TILES / 2, baseY, z + 0.5 - WORLD_TILES / 2, false, edge);
            }
          }
        }
      }
    }

    this.builtTopologyVersion = topo.topologyVersion;
    this.applyEffectiveWallsVisibility();
    this.applyEffectiveFloorVisibility();
  }

  public setSimAlpha(alpha: number): void {
    this.simAlpha = Math.max(0, Math.min(1, alpha));
  }

  private updateCharacterPoseTarget(
    vis: CharacterVisual,
    x: number,
    z: number,
    facingY: number,
    walkPhase: number
  ): void {
    const pose = vis.pose;
    if (!pose.initialized) {
      pose.prevX = pose.targetX = pose.curX = x;
      pose.prevZ = pose.targetZ = pose.curZ = z;
      pose.prevWalkPhase = pose.targetWalkPhase = pose.curWalkPhase = walkPhase;
      pose.targetFacingY = pose.curFacingY = facingY;
      pose.initialized = true;
      return;
    }

    const stepDist = Math.hypot(x - pose.targetX, z - pose.targetZ);
    if (stepDist > 2.0) {
      pose.prevX = pose.targetX = pose.curX = x;
      pose.prevZ = pose.targetZ = pose.curZ = z;
      pose.prevWalkPhase = pose.targetWalkPhase = pose.curWalkPhase = walkPhase;
      pose.targetFacingY = pose.curFacingY = facingY;
      return;
    }

    pose.prevX = stepDist <= 0.85 ? pose.targetX : pose.curX;
    pose.prevZ = stepDist <= 0.85 ? pose.targetZ : pose.curZ;
    pose.prevWalkPhase = stepDist <= 0.85 ? pose.targetWalkPhase : pose.curWalkPhase;
    pose.targetX = x;
    pose.targetZ = z;
    pose.targetWalkPhase = walkPhase;
    pose.targetFacingY = facingY;
  }

  private updateActorVisuals(dt: number): void {
    const alpha = this.simAlpha;
    const rotSmooth = dt > 0 ? 1 - Math.exp(-dt * 14) : 1;
    const highDetail = this.quality !== 'low';
    const activeFloor = this.latestState.activeFloor ?? 0;

    // 1. Playable Store Manager Avatar (smooth facing interpolation + articulated idle/walk/work)
    {
      const player = this.latestState.player;
      const pFloor = player.floor ?? 0;
      this.playerVisual.group.visible = pFloor <= activeFloor;
      const pPose = this.playerVisual.pose;
      if (this.playerMoveHoldSec > 0 && dt > 0) {
        this.playerMoveHoldSec = Math.max(0, this.playerMoveHoldSec - dt);
        if (this.playerMoveHoldSec === 0) this.playerMovingFlag = false;
      }

      if (pPose.initialized) {
        pPose.curX = player.x;
        pPose.curZ = player.z;
        pPose.curFacingY = lerpAngle(pPose.curFacingY, pPose.targetFacingY, rotSmooth);
        const wp = this.gridToWorld(pPose.curX, pPose.curZ);
        this.playerVisual.group.position.set(wp.x, pFloor * FLOOR_HEIGHT + 0.02, wp.z);
        this.playerVisual.group.rotation.y = pPose.curFacingY;

        let playerAction: CharacterMotionAction = this.playerMovingFlag ? 'walk' : 'idle';
        if (!this.playerMovingFlag && player.activeTask) {
          playerAction = player.activeTask.kind === 'checkout' ? 'checkout_work' : 'shelving_work';
        }
        updateArticulatedPose(
          this.playerVisual,
          dt,
          this.playerMovingFlag,
          playerAction,
          highDetail,
          this.prefersReducedMotion
        );
      }
    }

    // 2. Employees
    for (const emp of this.latestState.employees) {
      const vis = this.employeeVisuals.get(emp.id);
      if (!vis) continue;
      const eFloor = emp.floor ?? 0;
      vis.group.visible = eFloor <= activeFloor;
      const pose = vis.pose;
      pose.curX = pose.prevX + (pose.targetX - pose.prevX) * alpha;
      pose.curZ = pose.prevZ + (pose.targetZ - pose.prevZ) * alpha;
      pose.curWalkPhase = pose.prevWalkPhase + (pose.targetWalkPhase - pose.prevWalkPhase) * alpha;
      pose.curFacingY = lerpAngle(pose.curFacingY, pose.targetFacingY, rotSmooth);

      const wp = this.gridToWorld(pose.curX, pose.curZ);
      vis.group.position.set(wp.x, eFloor * FLOOR_HEIGHT + 0.02, wp.z);
      vis.group.rotation.y = pose.curFacingY;

      const moving = Math.hypot(pose.targetX - pose.prevX, pose.targetZ - pose.prevZ) > 0.002;
      const carrying = (emp.state === 'delivering_stock' || emp.state === 'shelving') && emp.carryingQty > 0;
      let action: CharacterMotionAction = moving ? 'walk' : 'idle';
      if (carrying) {
        action = 'carry_carton';
      } else if (!moving && emp.state === 'working') {
        action = 'checkout_work';
      } else if (!moving && emp.state === 'shelving') {
        action = 'shelving_work';
      }
      updateArticulatedPose(vis, dt, moving, action, highDetail, this.prefersReducedMotion);
    }

    // 3. Customers
    for (const cust of this.latestState.customers) {
      const vis = this.customerVisuals.get(cust.id);
      if (!vis) continue;
      const cFloor = cust.floor ?? 0;
      vis.group.visible = cFloor <= activeFloor;
      const pose = vis.pose;
      pose.curX = pose.prevX + (pose.targetX - pose.prevX) * alpha;
      pose.curZ = pose.prevZ + (pose.targetZ - pose.prevZ) * alpha;
      pose.curWalkPhase = pose.prevWalkPhase + (pose.targetWalkPhase - pose.prevWalkPhase) * alpha;
      pose.curFacingY = lerpAngle(pose.curFacingY, pose.targetFacingY, rotSmooth);

      const wp = this.gridToWorld(pose.curX, pose.curZ);
      vis.group.position.set(wp.x, cFloor * FLOOR_HEIGHT + 0.02, wp.z);
      vis.group.rotation.y = pose.curFacingY;

      const moving = Math.hypot(pose.targetX - pose.prevX, pose.targetZ - pose.prevZ) > 0.002;
      let action: CharacterMotionAction = moving ? 'walk' : 'idle';
      if (cust.basket.length > 0) {
        action = 'carry_basket';
      } else if (!moving && cust.state === 'picking') {
        action = 'shelving_work';
      }
      updateArticulatedPose(vis, dt, moving, action, highDetail, this.prefersReducedMotion);
    }
  }

  public syncPlayerVisual(player: StoreState['player']): void {
    this.latestState = { ...this.latestState, player };
    const pFloor = player.floor ?? 0;
    const pose = this.playerVisual.pose;
    if (!pose.initialized) {
      pose.prevX = pose.targetX = pose.curX = player.x;
      pose.prevZ = pose.targetZ = pose.curZ = player.z;
      pose.prevWalkPhase = pose.targetWalkPhase = pose.curWalkPhase = player.walkPhase;
      pose.targetFacingY = pose.curFacingY = player.facingY;
      pose.initialized = true;
      const wp0 = this.gridToWorld(player.x, player.z);
      this.playerVisual.group.position.set(wp0.x, pFloor * FLOOR_HEIGHT + 0.02, wp0.z);
      this.playerVisual.group.rotation.y = player.facingY;
      return;
    }

    const moved = Math.hypot(player.x - pose.targetX, player.z - pose.targetZ) > 0.0005 || player.walkPhase !== 0;
    pose.prevX = pose.targetX;
    pose.prevZ = pose.targetZ;
    pose.targetX = player.x;
    pose.targetZ = player.z;

    if (moved) {
      this.playerMovingFlag = true;
      this.playerMoveHoldSec = 0.08;
      if (player.walkPhase !== 0) {
        pose.targetWalkPhase = player.walkPhase;
        pose.curWalkPhase = player.walkPhase;
      }
      pose.targetFacingY = player.facingY;
    } else if (player.activeTask) {
      const targetFix = this.latestState.fixtures.find((f) => f.id === player.activeTask!.fixtureId);
      if (targetFix) {
        const fc = getFixtureCenter(targetFix);
        const dx = fc.x - player.x;
        const dz = fc.z - player.z;
        if (Math.hypot(dx, dz) > 0.05) {
          pose.targetFacingY = Math.atan2(dx, dz);
        }
      }
    }
  }

  public syncState(state: StoreState, simAlpha = 1): void {
    this.latestState = state;
    this.simAlpha = Math.max(0, Math.min(1, simAlpha));

    const chunksSig = (state.topology.ownedChunks ?? []).join(',');
    const unlockedFloors = state.topology.unlockedFloors ?? 1;
    if (chunksSig !== this.builtChunksSig || unlockedFloors !== this.builtUnlockedFloors) {
      this.rebuildArchitecture(state);
      this.rebuildInteriorTopology(state);
    } else if (state.topology.topologyVersion !== this.builtTopologyVersion) {
      this.rebuildInteriorTopology(state);
    }
    this.applyEffectiveFloorVisibility();

    // Keep sun shadow frustum tightly tracking active store bounds
    {
      const bounds = this.getStoreWorldBounds(state);
      const frustumHalf = Math.max(bounds.width, bounds.depth) * 0.72 + 4;
      this.sunKey.target.position.set(bounds.centerX, 0, bounds.centerZ);
      this.sunKey.target.updateMatrixWorld();
      const sc = this.sunKey.shadow.camera;
      if (Math.abs(sc.right - frustumHalf) > 0.25) {
        sc.left = -frustumHalf;
        sc.right = frustumHalf;
        sc.top = frustumHalf;
        sc.bottom = -frustumHalf;
        sc.updateProjectionMatrix();
      }
    }

    const castShadow = this.quality !== 'low';
    const nextHitMeshes: THREE.Object3D[] = [];
    const activeFloor = state.activeFloor ?? 0;
    const maxVisibleFloor = this.ghostViewMode ? unlockedFloors - 1 : activeFloor;

    // 1. Sync Fixtures (and stairwell floor cutouts if stairs count changes)
    const activeFixIds = new Set(state.fixtures.map((f) => f.id));
    for (const [id, vis] of this.fixtureVisuals.entries()) {
      if (!activeFixIds.has(id)) {
        this.fixtureGroup.remove(vis.group);
        vis.dispose();
        this.fixtureVisuals.delete(id);
      }
    }

    for (const fix of state.fixtures) {
      let vis = this.fixtureVisuals.get(fix.id);
      if (!vis) {
        vis = buildFixtureVisual(fix, this.assets, castShadow);
        this.fixtureGroup.add(vis.group);
        this.fixtureVisuals.set(fix.id, vis);
      }
      const fFloor = fix.floor ?? 0;
      vis.group.visible = fFloor <= maxVisibleFloor;
      const center = getFixtureCenter(fix);
      const worldPos = this.gridToWorld(center.x, center.z);
      vis.group.position.set(worldPos.x, fFloor * FLOOR_HEIGHT + 0.02, worldPos.z);
      vis.group.rotation.y = -fix.rotation * (Math.PI / 2);

      const hasWaiting =
        (fix.type === 'checkout' || fix.type === 'self_checkout') &&
        state.customers.some(
          (c) =>
            c.checkoutFixtureId === fix.id &&
            (c.state === 'queuing' || c.state === 'checking_out') &&
            c.basket.length > 0
        );
      syncFixtureVisualStock(vis, fix, this.assets, this.quality, hasWaiting);
      if (vis.group.visible) {
        nextHitMeshes.push(vis.hitMesh);
      }
    }

    // 2. Sync Employees (push sim target; render loop interpolates at 60 FPS)
    const activeEmpIds = new Set(state.employees.map((e) => e.id));
    for (const [id, vis] of this.employeeVisuals.entries()) {
      if (!activeEmpIds.has(id)) {
        this.actorGroup.remove(vis.group);
        vis.dispose();
        this.employeeVisuals.delete(id);
      }
    }
    for (const emp of state.employees) {
      let vis = this.employeeVisuals.get(emp.id);
      if (!vis) {
        vis = buildCharacterVisual(
          this.assets,
          { shirt: emp.shirtHex, pants: '#1e293b', skin: '#e8be9e', isEmployee: true, employeeId: emp.id },
          castShadow
        );
        this.actorGroup.add(vis.group);
        this.employeeVisuals.set(emp.id, vis);
      }
      this.updateCharacterPoseTarget(vis, emp.x, emp.z, emp.facingY, emp.walkPhase);
      if (vis.hitMesh && (emp.floor ?? 0) <= activeFloor) {
        nextHitMeshes.push(vis.hitMesh);
      }
    }

    // 3. Sync Customers (push sim target; render loop interpolates at 60 FPS)
    const activeCustIds = new Set(state.customers.map((c) => c.id));
    for (const [id, vis] of this.customerVisuals.entries()) {
      if (!activeCustIds.has(id)) {
        this.actorGroup.remove(vis.group);
        vis.dispose();
        this.customerVisuals.delete(id);
      }
    }
    for (const cust of state.customers) {
      let vis = this.customerVisuals.get(cust.id);
      if (!vis) {
        vis = buildCharacterVisual(
          this.assets,
          { shirt: cust.shirtHex, pants: cust.pantsHex, skin: cust.skinHex, seedKey: cust.id },
          castShadow
        );
        this.actorGroup.add(vis.group);
        this.customerVisuals.set(cust.id, vis);
      }
      this.updateCharacterPoseTarget(vis, cust.x, cust.z, cust.facingY, cust.walkPhase);
    }

    // 4. Sync Playable Store Manager Avatar
    this.syncPlayerVisual(state.player);

    if (simAlpha >= 0.999) {
      this.updateActorVisuals(0);
    }

    this.raycastHitMeshes = nextHitMeshes;
    this.syncSelectionRings();
  }

  private syncSelectionRings(): void {
    for (const [id, vis] of this.fixtureVisuals.entries()) {
      vis.selectionRing.visible =
        this.selectedTarget?.kind === 'fixture' && this.selectedTarget.id === id;
    }
  }

  private projectWorldPoint(
    wx: number,
    wy: number,
    wz: number,
    clampMargin: number | null
  ): { x: number; y: number; visible: boolean } {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    _proj.set(wx, wy, wz).project(this.camera);

    const inFront = _proj.z >= -1 && _proj.z <= 1;
    let sx = (_proj.x * 0.5 + 0.5) * width;
    let sy = (-_proj.y * 0.5 + 0.5) * height;

    if (!inFront) {
      if (clampMargin === null) return { x: -999, y: -999, visible: false };
      sx = width - sx;
      sy = height - clampMargin;
    }

    if (clampMargin !== null) {
      sx = Math.max(clampMargin, Math.min(width - clampMargin, sx));
      sy = Math.max(clampMargin + 52, Math.min(height - clampMargin - 64, sy));
      return { x: sx, y: sy, visible: true };
    }

    const visible = inFront && sx >= -20 && sx <= width + 20 && sy >= 44 && sy <= height - 44;
    return { x: sx, y: sy, visible };
  }

  /**
   * Projects up to 6 prioritized screen-space anchors each frame without triggering React renders.
   */
  private emitProjectedAnchors(): void {
    if (this.gameMode !== 'playing' || this.workspaceMode !== 'floor') {
      this.callbacks.onProjectAnchors([]);
      return;
    }

    const state = this.latestState;
    const activeFloor = state.activeFloor ?? 0;
    const anchors: ProjectedAnchor[] = [];

    // Priority 1: Active timed player task progress bar
    if (state.player.activeTask) {
      const task = state.player.activeTask;
      const fix = state.fixtures.find((f) => f.id === task.fixtureId);
      if (fix && (fix.floor ?? 0) === activeFloor) {
        const c = getFixtureCenter(fix);
        const wp = this.gridToWorld(c.x, c.z);
        const pt = this.projectWorldPoint(wp.x, activeFloor * FLOOR_HEIGHT + 2.05, wp.z, 18);
        anchors.push({
          id: `task-${task.id}`,
          kind: 'task',
          x: pt.x,
          y: pt.y,
          visible: pt.visible,
          label: task.kind === 'restock' ? 'Restocking…' : 'Ringing up…',
          progress: Math.min(1, task.elapsedMinutes / Math.max(0.1, task.totalMinutes)),
          targetFixtureId: fix.id,
        });
      }
    }

    // Priority 2: Selected object world pin
    if (this.selectedTarget) {
      if (this.selectedTarget.kind === 'fixture') {
        const fix = state.fixtures.find((f) => f.id === this.selectedTarget!.id);
        if (fix && (fix.floor ?? 0) <= activeFloor) {
          const c = getFixtureCenter(fix);
          const wp = this.gridToWorld(c.x, c.z);
          const pt = this.projectWorldPoint(wp.x, (fix.floor ?? 0) * FLOOR_HEIGHT + 2.0, wp.z, null);
          const def = FIXTURES[fix.type];
          const label = def.isDisplay
            ? `${def.shortName} · ${getDisplayTotalUnits(fix)}/${def.capacity}`
            : def.shortName;
          anchors.push({
            id: `sel-${fix.id}`,
            kind: 'selected',
            x: pt.x,
            y: pt.y,
            visible: pt.visible,
            label,
            targetFixtureId: fix.id,
          });
        }
      } else {
        const emp = state.employees.find((e) => e.id === this.selectedTarget!.id);
        if (emp && (emp.floor ?? 0) === activeFloor) {
          const vis = this.employeeVisuals.get(emp.id);
          const ax = vis && vis.pose.initialized ? vis.pose.curX : emp.x;
          const az = vis && vis.pose.initialized ? vis.pose.curZ : emp.z;
          const wp = this.gridToWorld(ax, az);
          const pt = this.projectWorldPoint(wp.x, (emp.floor ?? 0) * FLOOR_HEIGHT + 1.85, wp.z, null);
          anchors.push({
            id: `sel-${emp.id}`,
            kind: 'selected',
            x: pt.x,
            y: pt.y,
            visible: pt.visible,
            label: `${emp.name} (${emp.assignedTask})`,
          });
        }
      }
    }

    // Priority 3: Up to 4 urgent checkout queue / empty display alerts on active floor (total capped at 6)
    for (const fix of state.fixtures) {
      if (anchors.length >= 6) break;
      if ((fix.floor ?? 0) !== activeFloor) continue;
      if (fix.type === 'checkout') {
        const waiting = state.customers.filter(
          (c) => c.checkoutFixtureId === fix.id && c.state === 'queuing' && c.basket.length > 0
        ).length;
        if (waiting > 0 && !fix.assignedCashierId) {
          const c = getFixtureCenter(fix);
          const wp = this.gridToWorld(c.x, c.z);
          const pt = this.projectWorldPoint(wp.x, activeFloor * FLOOR_HEIGHT + 2.15, wp.z, 20);
          anchors.push({
            id: `co-${fix.id}`,
            kind: 'checkout',
            x: pt.x,
            y: pt.y,
            visible: pt.visible,
            label: `Checkout (${waiting})`,
            targetFixtureId: fix.id,
          });
        }
      }
    }

    for (const fix of state.fixtures) {
      if (anchors.length >= 6) break;
      if ((fix.floor ?? 0) !== activeFloor) continue;
      if (FIXTURES[fix.type].isDisplay && fix.slots.length > 0 && getDisplayTotalUnits(fix) === 0) {
        if (this.selectedTarget?.kind === 'fixture' && this.selectedTarget.id === fix.id) continue;
        const c = getFixtureCenter(fix);
        const wp = this.gridToWorld(c.x, c.z);
        const pt = this.projectWorldPoint(wp.x, activeFloor * FLOOR_HEIGHT + 1.95, wp.z, null);
        if (!pt.visible) continue;
        anchors.push({
          id: `empty-${fix.id}`,
          kind: 'empty',
          x: pt.x,
          y: pt.y,
          visible: true,
          label: 'Empty Shelf',
          targetFixtureId: fix.id,
        });
      }
    }

    this.callbacks.onProjectAnchors(anchors);
  }

  private getPlayerMoveWorldVector(): { x: number; z: number } {
    if (this.gameMode !== 'playing' || this.workspaceMode !== 'floor') return { x: 0, z: 0 };

    let inputRight = 0;
    let inputForward = 0;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) inputRight -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) inputRight += 1;
    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) inputForward += 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) inputForward -= 1;

    inputRight += this.joystickInput.x;
    inputForward -= this.joystickInput.z;

    const mag = Math.hypot(inputRight, inputForward);
    if (mag < 0.05) return { x: 0, z: 0 };
    const clamped = Math.min(1, mag);
    const nr = inputRight / mag;
    const nf = inputForward / mag;

    const fwdX = -Math.sin(this.cameraYaw);
    const fwdZ = -Math.cos(this.cameraYaw);
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);

    return {
      x: (fwdX * nf + rightX * nr) * clamped,
      z: (fwdZ * nf + rightZ * nr) * clamped,
    };
  }

  private updateCamera(dt: number): void {
    const bounds = this.getStoreWorldBounds(this.latestState);
    if (this.gameMode === 'title') {
      if (!this.prefersReducedMotion) {
        this.titleAngle += dt * 0.16;
      }
      const rad = Math.max(14.8, (bounds.width + bounds.depth) * 0.72);
      this.camera.position.set(
        bounds.centerX + Math.sin(this.titleAngle) * rad,
        8.8,
        bounds.centerZ + Math.cos(this.titleAngle) * rad + 2.0
      );
      this.camera.lookAt(bounds.centerX, 0.9, bounds.centerZ + 0.5);
      return;
    }

    if (this.workspaceMode === 'build' && this.ghostViewMode) {
      const ghostYaw = 0.58;
      const ghostPitch = 0.84;
      const floorOffsetY = (this.latestState.activeFloor ?? 0) * FLOOR_HEIGHT;
      const horizDist = this.ghostCameraDist * Math.cos(ghostPitch);
      const camY = floorOffsetY + 0.5 + this.ghostCameraDist * Math.sin(ghostPitch);
      _camGoalLook.set(this.ghostLookTarget.x, floorOffsetY + 0.5, this.ghostLookTarget.z);
      _camGoalPos.set(
        this.ghostLookTarget.x + Math.sin(ghostYaw) * horizDist,
        camY,
        this.ghostLookTarget.z + Math.cos(ghostYaw) * horizDist
      );
      const smooth = this.prefersReducedMotion ? 1 : 1 - Math.exp(-dt * 12);
      this.camera.position.lerp(_camGoalPos, smooth);
      _camLookCurrent.lerp(_camGoalLook, smooth);
      this.camera.lookAt(_camLookCurrent);
      return;
    }

    const playerFloor = this.latestState.player.floor ?? 0;
    const floorY = playerFloor * FLOOR_HEIGHT;
    const playerWorld = this.gridToWorld(this.latestState.player.x, this.latestState.player.z);
    _camGoalLook.set(playerWorld.x, floorY + 0.96, playerWorld.z);

    const horizDist = this.cameraDist * Math.cos(this.cameraPitch);
    const camY = floorY + 0.96 + this.cameraDist * Math.sin(this.cameraPitch);
    _camGoalPos.set(
      playerWorld.x + Math.sin(this.cameraYaw) * horizDist,
      camY,
      playerWorld.z + Math.cos(this.cameraYaw) * horizDist
    );

    const smooth = this.prefersReducedMotion ? 1 : 1 - Math.exp(-dt * 11);
    if (this.camera.position.lengthSq() < 0.1) {
      this.camera.position.copy(_camGoalPos);
      _camLookCurrent.copy(_camGoalLook);
    } else {
      this.camera.position.lerp(_camGoalPos, smooth);
      _camLookCurrent.lerp(_camGoalLook, smooth);
    }
    this.camera.lookAt(_camLookCurrent);
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        dirty = true;
        continue;
      }
      p.vy -= 5.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.scale * (1 - p.life / p.maxLife);
      _pos.set(p.x, p.y, p.z);
      _quat.identity();
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      dirty = true;
    }
    if (dirty) this.particleMesh.instanceMatrix.needsUpdate = true;
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onPointerDown = (e: PointerEvent): void => {
    const isFloorPlay = this.gameMode === 'playing' && this.workspaceMode === 'floor';
    const isGhostInspect =
      this.gameMode === 'playing' && this.workspaceMode === 'build' && this.ghostViewMode;
    if (!isFloorPlay && !isGhostInspect) return;
    if (this.activeLookPointerId !== null) return;
    this.activeLookPointerId = e.pointerId;
    this.pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
    this.lastDragPos = { x: e.clientX, y: e.clientY };
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const isFloorPlay = this.gameMode === 'playing' && this.workspaceMode === 'floor';
    const isGhostInspect =
      this.gameMode === 'playing' && this.workspaceMode === 'build' && this.ghostViewMode;
    if (!isFloorPlay && !isGhostInspect) {
      this.hoverReticle.visible = false;
      return;
    }
    if (this.activeLookPointerId !== e.pointerId) {
      // Throttled diegetic brass hover reticle raycast when idle in live Floor Mode
      if (isFloorPlay && !this.isSoftwareGl) {
        const now = performance.now();
        if (now - this.lastHoverRaycastMs > 65) {
          this.lastHoverRaycastMs = now;
          this.updatePointerNdc(e.clientX, e.clientY);
          this.raycaster.setFromCamera(this.pointerNdc, this.camera);
          const hits = this.raycaster.intersectObjects(this.raycastHitMeshes, false);
          if (hits.length > 0) {
            const data = hits[0].object.userData as { entityKind?: string; fixtureId?: string };
            if (data.entityKind === 'fixture' && data.fixtureId) {
              const fix = this.latestState.fixtures.find((f) => f.id === data.fixtureId);
              if (fix) {
                const c = getFixtureCenter(fix);
                const wp = this.gridToWorld(c.x, c.z);
                const def = FIXTURES[fix.type];
                const rad = Math.max(def.width, def.depth);
                this.hoverReticle.position.set(wp.x, (fix.floor ?? 0) * FLOOR_HEIGHT + 0.038, wp.z);
                this.hoverReticle.scale.set(rad, rad, 1);
                this.hoverReticle.visible = true;
                return;
              }
            }
          }
          this.hoverReticle.visible = false;
        }
      }
      return;
    }
    this.hoverReticle.visible = false;
    const dx = e.clientX - this.lastDragPos.x;
    const dy = e.clientY - this.lastDragPos.y;
    this.lastDragPos = { x: e.clientX, y: e.clientY };
    if (isGhostInspect) {
      const ghostYaw = 0.58;
      const panScale = this.ghostCameraDist * 0.0018;
      const rightX = Math.cos(ghostYaw);
      const rightZ = -Math.sin(ghostYaw);
      const fwdX = -Math.sin(ghostYaw);
      const fwdZ = -Math.cos(ghostYaw);
      const bounds = this.getStoreWorldBounds(this.latestState);
      const spanX = Math.max(6, bounds.width * 0.85);
      const spanZ = Math.max(6, bounds.depth * 0.85);
      this.ghostLookTarget.x = Math.max(
        bounds.centerX - spanX,
        Math.min(bounds.centerX + spanX, this.ghostLookTarget.x - rightX * dx * panScale + fwdX * dy * panScale)
      );
      this.ghostLookTarget.z = Math.max(
        bounds.centerZ - spanZ,
        Math.min(bounds.centerZ + spanZ, this.ghostLookTarget.z - rightZ * dx * panScale + fwdZ * dy * panScale)
      );
      return;
    }
    this.cameraYaw -= dx * 0.0075;
    this.cameraPitch = Math.max(0.28, Math.min(1.12, this.cameraPitch + dy * 0.0055));
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.activeLookPointerId !== e.pointerId) return;
    this.activeLookPointerId = null;
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    if (this.gameMode !== 'playing' || this.workspaceMode !== 'floor') return;
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    const elapsed = performance.now() - this.pointerDownPos.time;
    if (moved < 10 && elapsed < 300) {
      this.updatePointerNdc(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.raycastHitMeshes, false);
      if (hits.length > 0) {
        const data = hits[0].object.userData as {
          entityKind?: string;
          fixtureId?: string;
          employeeId?: string;
        };
        if (data.entityKind === 'employee' && data.employeeId) {
          this.callbacks.onSelectObject({ kind: 'employee', id: data.employeeId });
          return;
        }
        if (data.entityKind === 'fixture' && data.fixtureId) {
          this.callbacks.onSelectObject({ kind: 'fixture', id: data.fixtureId });
          return;
        }
      }
      this.callbacks.onSelectObject(null);
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.gameMode !== 'playing') return;
    if (this.workspaceMode === 'build' && this.ghostViewMode) {
      e.preventDefault();
      this.ghostCameraDist = Math.max(5.5, Math.min(26.0, this.ghostCameraDist + e.deltaY * 0.01));
      return;
    }
    if (this.workspaceMode !== 'floor') return;
    e.preventDefault();
    this.cameraDist = Math.max(4.6, Math.min(17.5, this.cameraDist + e.deltaY * 0.008));
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    this.keysPressed.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.keysPressed.clear();
    this.joystickInput.x = 0;
    this.joystickInput.z = 0;
    this.activeLookPointerId = null;
  };

  private bindInputListeners(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private afterDraw(fn: () => void, didRender: boolean): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      if (didRender) {
        const gl = this.renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (this.disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
            if (status === gl.UNSIGNALED) {
              this.frameId = window.setTimeout(poll, 5) as unknown as number;
            } else {
              if (sync) gl.deleteSync(sync);
              this.frameId = window.setTimeout(fn, 80) as unknown as number;
            }
          };
          this.frameId = window.setTimeout(poll, 5) as unknown as number;
          return;
        }
      }
      this.frameId = window.setTimeout(fn, 80) as unknown as number;
    } else {
      this.frameId = window.requestAnimationFrame(fn);
    }
  }

  /** Smooth frame-rate-independent wrapped 24h lighting, sky shader, wetness, rain, van & foliage */
  private updateAtmosphereAndEnvironment(rawDt: number, snap = false): void {
    const state = this.latestState;
    const min = ((state.minuteOfDay % 1440) + 1440) % 1440;
    const weather = state.weather ?? 'clear';

    // Sample wrapped periodic 24-hour keyframes (no flat clamp at 06:00 or 20:00)
    let k0 = SKY_KEYFRAMES[SKY_KEYFRAMES.length - 1];
    let k1 = SKY_KEYFRAMES[0];
    let segT = 0;
    for (let i = 0; i < SKY_KEYFRAMES.length; i++) {
      const a = SKY_KEYFRAMES[i];
      const b = SKY_KEYFRAMES[(i + 1) % SKY_KEYFRAMES.length];
      const start = a.minute;
      const end = b.minute <= a.minute ? b.minute + 1440 : b.minute;
      const mAdj = min < start ? min + 1440 : min;
      if (mAdj >= start && mAdj <= end) {
        k0 = a;
        k1 = b;
        segT = (mAdj - start) / Math.max(1, end - start);
        break;
      }
    }

    const dampK = snap ? 1 : 1 - Math.exp(-rawDt * 1.4);
    const targetRain = weather === 'rain' ? 1 : 0;
    const targetOvercast = weather === 'overcast' ? 1 : 0;
    this.smoothedWeatherRain += (targetRain - this.smoothedWeatherRain) * dampK;
    this.smoothedWeatherOvercast += (targetOvercast - this.smoothedWeatherOvercast) * dampK;

    const rAmt = this.smoothedWeatherRain;
    const oAmt = this.smoothedWeatherOvercast;
    const overcastBlend = Math.min(1, oAmt * 0.55 + rAmt * 0.72);
    const sunMult = 1 - oAmt * 0.32 - rAmt * 0.48;
    const hemiMult = 1 - oAmt * 0.08 - rAmt * 0.16;
    const envMult = 1 - oAmt * 0.22 - rAmt * 0.36;

    _tmpColorA.copy(k0.zenith).lerp(k1.zenith, segT).lerp(_overcastTint, oAmt * 0.45).lerp(_rainTint, rAmt * 0.65);
    _tmpColorB.copy(k0.midSky).lerp(k1.midSky, segT).lerp(_overcastTint, oAmt * 0.5).lerp(_rainTint, rAmt * 0.68);
    _tmpColorC.copy(k0.horizon).lerp(k1.horizon, segT).lerp(_overcastTint, oAmt * 0.55).lerp(_rainTint, rAmt * 0.72);

    this.skyUniforms.uZenith.value.copy(_tmpColorA);
    this.skyUniforms.uMidSky.value.copy(_tmpColorB);
    this.skyUniforms.uHorizon.value.copy(_tmpColorC);
    this.skyUniforms.uSunVis.value = Math.max(0.05, 1 - overcastBlend * 1.25);
    this.skyUniforms.uHorizonGlow.value = 0.25 + (1 - overcastBlend) * 0.45;

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(_tmpColorC);
      this.scene.fog.density = 0.008 + oAmt * 0.0055 + rAmt * 0.0105;
    }

    // Smooth solar arc
    const bounds = this.getStoreWorldBounds(state);
    const dayAngle = ((min - 360) / 840) * Math.PI;
    const elev = Math.max(0.18, Math.sin(Math.max(0, Math.min(Math.PI, dayAngle))));
    const azim = (Math.max(-0.2, Math.min(1.2, (min - 360) / 840)) - 0.5) * 1.5;
    _sunDirScratch.set(Math.sin(azim) * 0.85 + 0.35, elev * 0.95 + 0.25, 0.58).normalize();
    this.skyUniforms.uSunDir.value.copy(_sunDirScratch);
    this.sunKey.position.set(
      bounds.centerX + _sunDirScratch.x * 28,
      _sunDirScratch.y * 28,
      bounds.centerZ + _sunDirScratch.z * 28
    );

    const sunColor = _tmpColorA.copy(k0.sunColor).lerp(k1.sunColor, segT);
    this.sunKey.color.copy(sunColor);
    this.sunKey.intensity = (k0.sunInt + (k1.sunInt - k0.sunInt) * segT) * sunMult;

    this.hemiLight.color.copy(k0.hemiSky).lerp(k1.hemiSky, segT);
    this.hemiLight.groundColor.copy(k0.hemiGround).lerp(k1.hemiGround, segT);
    this.hemiLight.intensity = (k0.hemiInt + (k1.hemiInt - k0.hemiInt) * segT) * hemiMult;
    this.rimLight.intensity = 0.24 + elev * 0.16 * sunMult;

    // Adaptive ACES exposure & metallic PMREM environment intensity
    const targetExp = k0.exposure + (k1.exposure - k0.exposure) * segT + rAmt * 0.06;
    const targetEnv = (k0.envInt + (k1.envInt - k0.envInt) * segT) * envMult;
    this.renderer.toneMappingExposure = targetExp;
    this.scene.environmentIntensity = targetEnv;

    // Practical dusk glow (pendants, streetlamps, fascia sign, van lamps)
    const targetPractical = Math.min(1, k0.practical + (k1.practical - k0.practical) * segT + rAmt * 0.28);
    this.smoothedPracticalGlow += (targetPractical - this.smoothedPracticalGlow) * dampK;
    const pGlow = this.smoothedPracticalGlow;

    const activeFloor = state.activeFloor ?? 0;
    const ghostScale = this.ghostViewMode && activeFloor > 0 ? 0.25 : 1.0;
    this.pendantLightA.position.y = activeFloor * FLOOR_HEIGHT + 2.5;
    this.pendantLightB.position.y = activeFloor * FLOOR_HEIGHT + 2.5;
    this.pendantLightA.intensity = pGlow * 6.5 * ghostScale;
    this.pendantLightB.intensity = pGlow * 6.5 * ghostScale;

    for (const lm of this.bollardLampMats) {
      lm.emissiveIntensity = pGlow * 1.35;
    }
    if (this.signMaterialRef) {
      this.signMaterialRef.emissiveIntensity = pGlow * 0.55;
    }
    this.assets.vanHeadlightMat.emissiveIntensity = pGlow * 1.5;
    this.assets.vanTaillightMat.emissiveIntensity = 0.12 + pGlow * 1.25;

    // Dynamic wet pavement roughness sheen during rain
    if (this.roadMaterialRef) {
      this.roadMaterialRef.roughness = 0.84 - rAmt * 0.58;
    }
    if (this.sidewalkMaterialRef) {
      this.sidewalkMaterialRef.roughness = 0.82 - rAmt * 0.42;
    }

    // Smooth rawDt delivery van glide
    if (this.deliveryVanGroup) {
      const hasDispatched = state.orders.some((o) => o.status === 'dispatched');
      const targetX = hasDispatched
        ? bounds.doorWorldX - 1.2
        : bounds.doorWorldX - bounds.width / 2 - 1.2;
      const vanSmooth = snap || this.prefersReducedMotion ? 1 : 1 - Math.exp(-rawDt * 3.8);
      this.deliveryVanGroup.position.x += (targetX - this.deliveryVanGroup.position.x) * vanSmooth;
      this.deliveryVanGroup.position.z = bounds.doorWorldZ + 6.9;
    }

    // Gentle tree canopy breeze sway
    if (!this.prefersReducedMotion) {
      this.atmosphereTime += rawDt;
      const gust = 1 + rAmt * 0.9;
      for (let i = 0; i < this.treeCanopies.length; i++) {
        const c = this.treeCanopies[i];
        c.rotation.z = Math.sin(this.atmosphereTime * 1.05 + i * 1.7) * 0.024 * gust;
        c.rotation.x = Math.cos(this.atmosphereTime * 0.85 + i * 2.3) * 0.018 * gust;
      }
    }

    // Instanced rain precipitation streaks across plaza & doorway
    const showRain = rAmt > 0.04 && !this.prefersReducedMotion;
    this.rainMesh.visible = showRain;
    if (showRain) {
      const count = this.quality === 'low' ? MAX_RAIN_LOW : MAX_RAIN_HIGH;
      _quat.setFromEuler(new THREE.Euler(0.08, 0, -0.14));
      for (let i = 0; i < MAX_RAIN_HIGH; i++) {
        if (i >= count) {
          _mat4.makeScale(0, 0, 0);
          this.rainMesh.setMatrixAt(i, _mat4);
          continue;
        }
        const drop = this.rainDrops[i];
        drop.y -= drop.speed * rawDt;
        if (drop.y < 0.05) {
          drop.y = 12 + (i % 4) * 1.4;
        }
        _pos.set(bounds.centerX + drop.x, drop.y, bounds.doorWorldZ + 1.5 + drop.z);
        _scale.set(1, 0.7 + rAmt * 0.5, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.rainMesh.setMatrixAt(i, _mat4);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    // Keep sky dome centered on camera
    this.skyDomeMesh.position.copy(this.camera.position);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = Math.min((now - this.lastFrameMs) / 1000, 0.25);
      this.lastFrameMs = now;

      // Advance simulation hook whenever game is playing AND NOT in Build mode
      if (this.gameMode === 'playing' && this.workspaceMode !== 'build' && this.simTickHook) {
        const moveVec = this.getPlayerMoveWorldVector();
        this.simTickHook(rawDt, moveVec.x, moveVec.z);
      }

      // Render Three.js WebGL when Title, Floor, or Build Ghost View is visible
      let didRender = false;
      const shouldRender =
        !this.contextLost &&
        (this.gameMode === 'title' ||
          this.workspaceMode === 'floor' ||
          (this.workspaceMode === 'build' && this.ghostViewMode));
      if (shouldRender) {
        if (!this.ghostViewMode) {
          this.updateActorVisuals(rawDt);
        }
        this.updateCamera(rawDt);
        this.updateAtmosphereAndEnvironment(rawDt);
        this.updateParticles(rawDt);
        this.renderer.render(this.scene, this.camera);
        this.emitProjectedAnchors();
        didRender = true;
      }

      this.afterDraw(tick, didRender);
    };
    this.afterDraw(tick, false);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.isSoftwareGl) {
      window.clearTimeout(this.frameId);
    } else {
      window.cancelAnimationFrame(this.frameId);
    }
    this.resizeObserver.disconnect();
    this.reducedMotionQuery?.removeEventListener('change', this.onReducedMotionChange);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointercancel', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.clearGroup(this.architectureGroup, this.archDisposables);
    this.clearGroup(this.exteriorWallMeshesGroup);
    this.clearGroup(this.floorSurfaceGroup, this.interiorDisposables);
    this.clearGroup(this.interiorWallMeshesGroup);
    for (const vis of this.fixtureVisuals.values()) vis.dispose();
    for (const vis of this.employeeVisuals.values()) vis.dispose();
    for (const vis of this.customerVisuals.values()) vis.dispose();
    this.playerVisual.dispose();
    this.fixtureVisuals.clear();
    this.employeeVisuals.clear();
    this.customerVisuals.clear();
    this.textures.dispose();
    this.assets.dispose();
    this.skyDomeMesh.geometry.dispose();
    (this.skyDomeMesh.material as THREE.Material).dispose();
    this.hoverReticle.geometry.dispose();
    (this.hoverReticle.material as THREE.Material).dispose();
    this.rainMesh.geometry.dispose();
    (this.rainMesh.material as THREE.Material).dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
