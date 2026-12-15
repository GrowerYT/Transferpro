import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FIXTURES } from '../game/catalog';
import {
  getDisplayTotalUnits,
  getFixtureCenter,
  getFixtureDimensions,
  getTileZone,
} from '../game/simulation';
import { getHorizontalEdge, getVerticalEdge } from '../game/rooms';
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
  private textures: ProceduralTextureSet;
  private assets: SharedModelAssets;

  private architectureGroup = new THREE.Group();
  private exteriorWallMeshesGroup = new THREE.Group();
  private interiorWallsGroup = new THREE.Group();
  private interiorWallMeshesGroup = new THREE.Group();
  private fixtureGroup = new THREE.Group();
  private actorGroup = new THREE.Group();
  private wallsVisible = true;
  private ghostViewMode = false;
  private ghostCameraDist = 12.0;
  private ghostLookTarget = { x: 0, z: 0 };
  private deliveryVanGroup: THREE.Group | null = null;
  private archDisposables: Array<{ dispose: () => void }> = [];
  private interiorDisposables: Array<{ dispose: () => void }> = [];

  private builtGridW = 0;
  private builtGridD = 0;
  private builtTopologyVersion = -1;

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
    callbacks: SceneCallbacks
  ) {
    this.container = container;
    this.latestState = initialState;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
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
    const skyColor = new THREE.Color(0xcfe4f5);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.Fog(0xcfe4f5, 32, 76);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(46, width / Math.max(height, 1), 0.2, 160);

    this.hemiLight = new THREE.HemisphereLight(0xd4e8fc, 0xb8aa95, 0.80);
    this.scene.add(this.hemiLight);

    this.sunKey = new THREE.DirectionalLight(0xffeed0, 1.28);
    this.sunKey.position.set(14, 22, 12);
    this.sunKey.shadow.camera.near = 2;
    this.sunKey.shadow.camera.far = 55;
    const d = 16;
    this.sunKey.shadow.camera.left = -d;
    this.sunKey.shadow.camera.right = d;
    this.sunKey.shadow.camera.top = d;
    this.sunKey.shadow.camera.bottom = -d;
    this.sunKey.shadow.bias = -0.0005;
    this.sunKey.shadow.normalBias = 0.02;
    this.scene.add(this.sunKey);

    this.rimLight = new THREE.DirectionalLight(0xc2e0ff, 0.38);
    this.rimLight.position.set(-14, 10, -14);
    this.scene.add(this.rimLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso, initialState.storeName);
    this.assets = new SharedModelAssets(this.textures, this.quality === 'low');

    this.applyGraphicsQuality(this.quality);

    this.scene.add(this.architectureGroup);
    this.architectureGroup.add(this.exteriorWallMeshesGroup);
    this.scene.add(this.interiorWallsGroup);
    this.interiorWallsGroup.add(this.interiorWallMeshesGroup);
    this.scene.add(this.fixtureGroup);
    this.scene.add(this.actorGroup);

    this.playerVisual = buildPlayerVisual(this.assets, this.quality !== 'low');
    this.actorGroup.add(this.playerVisual.group);

    // Pooled InstancedMesh particles
    const pGeo = new THREE.OctahedronGeometry(0.13, 0);
    const pMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.4,
      roughness: 0.35,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, scale: 0 });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    this.rebuildArchitecture(initialState);
    this.rebuildInteriorTopology(initialState);
    this.syncState(initialState, 1);

    const p0 = this.gridToWorld(initialState.player.x, initialState.player.z);
    _camLookCurrent.set(p0.x, 1.0, p0.z);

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

  public setWallsVisible(visible: boolean): void {
    this.wallsVisible = visible;
    this.exteriorWallMeshesGroup.visible = visible;
    this.interiorWallMeshesGroup.visible = visible;
  }

  public isWallsVisible(): boolean {
    return this.wallsVisible;
  }

  public setGhostViewMode(enabled: boolean): void {
    this.ghostViewMode = enabled;
    this.actorGroup.visible = !enabled;
    if (enabled) {
      this.ghostLookTarget = { x: 0, z: 0 };
      this.ghostCameraDist = Math.max(9, (this.latestState.gridWidth + this.latestState.gridDepth) * 0.58);
    }
  }

  public isGhostViewMode(): boolean {
    return this.ghostViewMode;
  }

  private onReducedMotionChange = (e: MediaQueryListEvent): void => {
    this.prefersReducedMotion = e.matches;
  };

  public spawnBurstAtGrid(gx: number, gz: number, count = 8): void {
    if (this.prefersReducedMotion) return;
    const w = this.gridToWorld(gx, gz);
    const burstCount = this.quality === 'low' ? Math.min(4, count) : count;
    for (let i = 0; i < burstCount; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const angle = (i / Math.max(1, burstCount)) * Math.PI * 2 + (this.particleCursor % 7) * 0.2;
      const speed = 1.1 + (i % 3) * 0.45;
      p.active = true;
      p.x = w.x;
      p.y = 1.25;
      p.z = w.z;
      p.vx = Math.cos(angle) * speed;
      p.vy = 2.0 + (i % 3) * 0.55;
      p.vz = Math.sin(angle) * speed;
      p.life = 0;
      p.maxLife = 0.68;
      p.scale = 0.85;
    }
  }

  public emitEvents(events: SimEvent[]): void {
    for (const ev of events) {
      if ((ev.type === 'sale' || ev.type === 'restock') && ev.x !== undefined && ev.z !== undefined) {
        this.spawnBurstAtGrid(ev.x, ev.z, ev.type === 'sale' ? 9 : 6);
      }
    }
  }

  public gridToWorld(gx: number, gz: number): { x: number; z: number } {
    return {
      x: gx - this.latestState.gridWidth / 2,
      z: gz - this.latestState.gridDepth / 2,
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
    this.architectureGroup.add(this.exteriorWallMeshesGroup);
    this.clearGroup(this.exteriorWallMeshesGroup, this.archDisposables);
    this.exteriorWallMeshesGroup.visible = this.wallsVisible;
    const W = state.gridWidth;
    const D = state.gridDepth;
    const wallH = 3.1;
    const wallT = 0.26;
    const shadow = this.quality !== 'low';
    const trackArch = <T extends { dispose: () => void }>(res: T): T => {
      this.archDisposables.push(res);
      return res;
    };

    // Exterior ground & urban context
    const groundMat = trackArch(new THREE.MeshStandardMaterial({ color: 0xb7c2ab, roughness: 0.96 }));
    const groundGeo = trackArch(new THREE.PlaneGeometry(110, 110));
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.06;
    ground.receiveShadow = shadow;
    this.architectureGroup.add(ground);

    this.textures.sidewalkColor.repeat.set((W + 12) / 2, 2.5);
    this.textures.sidewalkNormal.repeat.set((W + 12) / 2, 2.5);
    this.textures.sidewalkRoughness.repeat.set((W + 12) / 2, 2.5);
    const sidewalkMat = trackArch(
      new THREE.MeshStandardMaterial({
        map: this.textures.sidewalkColor,
        normalMap: this.textures.sidewalkNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: this.textures.sidewalkRoughness,
        roughness: 0.92,
      })
    );
    const sidewalkGeo = trackArch(new THREE.BoxGeometry(W + 12, 0.1, 5.2));
    const sidewalk = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    sidewalk.position.set(0, -0.03, D / 2 + 2.6);
    sidewalk.receiveShadow = shadow;
    this.architectureGroup.add(sidewalk);

    this.textures.roadColor.repeat.set(16, 2);
    this.textures.roadNormal.repeat.set(16, 2);
    const roadMat = trackArch(
      new THREE.MeshStandardMaterial({
        map: this.textures.roadColor,
        normalMap: this.textures.roadNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.9,
      })
    );
    const roadGeo = trackArch(new THREE.PlaneGeometry(90, 8.2));
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, -0.04, D / 2 + 9.2);
    this.architectureGroup.add(road);

    // Exterior perimeter walls
    this.textures.wallColor.repeat.set(W / 3, 1);
    this.textures.wallNormal.repeat.set(W / 3, 1);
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

    const backWallGeo = trackArch(new THREE.BoxGeometry(W + wallT * 2, wallH, wallT));
    const backWall = new THREE.Mesh(backWallGeo, wallMat);
    backWall.position.set(0, wallH / 2, -D / 2 - wallT / 2);
    backWall.castShadow = shadow;
    backWall.receiveShadow = shadow;
    this.exteriorWallMeshesGroup.add(backWall);

    const sideWallGeo = trackArch(new THREE.BoxGeometry(wallT, wallH, D));
    const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
    leftWall.position.set(-W / 2 - wallT / 2, wallH / 2, 0);
    leftWall.castShadow = shadow;
    leftWall.receiveShadow = shadow;
    this.exteriorWallMeshesGroup.add(leftWall);

    const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
    rightWall.position.set(W / 2 + wallT / 2, wallH / 2, 0);
    rightWall.castShadow = shadow;
    rightWall.receiveShadow = shadow;
    this.exteriorWallMeshesGroup.add(rightWall);

    // Front South Storefront with wide open doorway (2 tiles wide at center)
    const doorHalfW = 1.25;
    const sideSpan = Math.max(1.2, W / 2 - doorHalfW);
    const lowWallGeo = trackArch(new THREE.BoxGeometry(sideSpan, 0.72, wallT));
    const glassGeo = trackArch(new THREE.BoxGeometry(sideSpan - 0.16, 1.82, 0.06));
    const mullionGeo = trackArch(new THREE.BoxGeometry(0.12, 2.55, wallT + 0.04));

    for (const sign of [-1, 1]) {
      const cx = sign * (doorHalfW + sideSpan / 2);
      const lowWall = new THREE.Mesh(lowWallGeo, wallMat);
      lowWall.position.set(cx, 0.36, D / 2 + wallT / 2);
      lowWall.castShadow = shadow;
      this.exteriorWallMeshesGroup.add(lowWall);

      const glass = new THREE.Mesh(glassGeo, this.assets.glassMat);
      glass.position.set(cx, 1.63, D / 2 + wallT / 2);
      this.exteriorWallMeshesGroup.add(glass);

      const mullion = new THREE.Mesh(mullionGeo, trimMat);
      mullion.position.set(sign * doorHalfW, 1.28, D / 2 + wallT / 2);
      this.exteriorWallMeshesGroup.add(mullion);
    }

    // Storefront fascia header & stepped micro-voxel awning
    const fasciaGeo = trackArch(new THREE.BoxGeometry(W + 0.7, 0.68, 0.42));
    const fascia = new THREE.Mesh(fasciaGeo, trimMat);
    fascia.position.set(0, wallH + 0.12, D / 2 + 0.16);
    fascia.castShadow = shadow;
    this.exteriorWallMeshesGroup.add(fascia);

    const signGeo = trackArch(new THREE.PlaneGeometry(Math.min(6.4, W * 0.62), 0.56));
    const signMat = trackArch(new THREE.MeshBasicMaterial({ map: this.textures.signColor }));
    const signPlane = new THREE.Mesh(signGeo, signMat);
    signPlane.position.set(0, wallH + 0.12, D / 2 + 0.385);
    this.exteriorWallMeshesGroup.add(signPlane);

    // Brass corner studs on fascia
    const signHalfW = Math.min(6.4, W * 0.62) / 2 + 0.12;
    for (const sx of [-signHalfW, signHalfW]) {
      const stud = new THREE.Mesh(this.assets.unitBox, this.assets.brassTrimMat);
      stud.scale.set(0.10, 0.48, 0.06);
      stud.position.set(sx, wallH + 0.12, D / 2 + 0.38);
      this.architectureGroup.add(stud);
    }

    this.textures.awningColor.repeat.set(W / 2.2, 1);
    this.textures.awningNormal.repeat.set(W / 2.2, 1);
    const awningMat = trackArch(
      new THREE.MeshStandardMaterial({
        map: this.textures.awningColor,
        normalMap: this.textures.awningNormal,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.78,
      })
    );
    const awningGeo = trackArch(new THREE.BoxGeometry(W + 0.4, 0.1, 1.5));
    const awning = new THREE.Mesh(awningGeo, awningMat);
    awning.position.set(0, wallH - 0.4, D / 2 + 0.82);
    awning.rotation.x = 0.24;
    awning.castShadow = shadow;
    this.architectureGroup.add(awning);

    // Micro-voxel scalloped valance blocks along front edge of awning
    const toothCount = Math.floor((W + 0.2) / 0.48);
    const toothSpan = (W + 0.2) / Math.max(1, toothCount);
    for (let i = 0; i < toothCount; i++) {
      const tx = -(W + 0.2) / 2 + toothSpan * (i + 0.5);
      const tooth = new THREE.Mesh(
        this.assets.unitBox,
        i % 2 === 0 ? trimMat : this.assets.creamMetalMat
      );
      tooth.scale.set(toothSpan * 0.84, 0.14, 0.08);
      tooth.position.set(tx, wallH - 0.63, D / 2 + 1.53);
      this.architectureGroup.add(tooth);
    }

    // Boulevard micro-voxel trees & parked delivery van
    for (const tx of [-W / 2 - 2.6, W / 2 + 2.6]) {
      const tree = buildBoulevardTree(this.assets, shadow);
      tree.position.set(tx, 0, D / 2 + 2.4);
      this.architectureGroup.add(tree);
    }
    this.deliveryVanGroup = buildDeliveryVan(this.assets, shadow);
    this.deliveryVanGroup.position.set(-W / 2 - 0.8, 0, D / 2 + 6.9);
    this.architectureGroup.add(this.deliveryVanGroup);

    this.builtGridW = W;
    this.builtGridD = D;
  }

  /**
   * Renders zone-aware floor tiles (warm oak Retail Floor vs sealed concrete Storage Room)
   * AND 3D interior partition walls + framed doors from `state.topology`.
   */
  private rebuildInteriorTopology(state: StoreState): void {
    this.clearGroup(this.interiorWallsGroup, this.interiorDisposables);
    const W = state.gridWidth;
    const D = state.gridDepth;
    const shadow = this.quality !== 'low';
    const trackInt = <T extends { dispose: () => void }>(res: T): T => {
      this.interiorDisposables.push(res);
      return res;
    };

    // 1. Base Retail Floor slab with micro-3D-pixel normal + roughness maps
    this.textures.floorColor.repeat.set(W / 2, D / 2);
    this.textures.floorNormal.repeat.set(W / 2, D / 2);
    this.textures.floorRoughness.repeat.set(W / 2, D / 2);
    this.textures.floorBump.repeat.set(W / 2, D / 2);
    const retailFloorMat = trackInt(
      new THREE.MeshStandardMaterial({
        map: this.textures.floorColor,
        normalMap: this.textures.floorNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: this.textures.floorRoughness,
        roughness: 0.86,
        metalness: 0.03,
      })
    );
    const baseFloorGeo = trackInt(new THREE.BoxGeometry(W, 0.08, D));
    const baseFloor = new THREE.Mesh(baseFloorGeo, retailFloorMat);
    baseFloor.position.set(0, -0.02, 0);
    baseFloor.receiveShadow = shadow;
    this.interiorWallsGroup.add(baseFloor);

    // 2. Sealed concrete overlay tiles strictly on Storage Room cells
    const storageFloorMat = trackInt(
      new THREE.MeshStandardMaterial({
        map: this.textures.storageFloorColor,
        normalMap: this.textures.storageFloorNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: this.textures.storageFloorRoughness,
        roughness: 0.90,
        metalness: 0.04,
      })
    );
    const tileGeo = trackInt(new THREE.PlaneGeometry(1, 1));
    for (let x = 0; x < W; x++) {
      for (let z = 0; z < D; z++) {
        if (getTileZone(state.topology, x, z) !== 'storage') continue;
        const tile = new THREE.Mesh(tileGeo, storageFloorMat);
        tile.rotation.x = -Math.PI / 2;
        tile.position.set(x + 0.5 - W / 2, 0.024, z + 0.5 - D / 2);
        tile.receiveShadow = shadow;
        this.interiorWallsGroup.add(tile);
      }
    }

    // 3. Interior partition walls & framed doors along H(x,z) and V(x,z) edges
    const wallMat = trackInt(
      new THREE.MeshStandardMaterial({
        map: this.textures.interiorWallColor,
        normalMap: this.textures.interiorWallNormal,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.82,
      })
    );
    const wallH = 2.45;
    const wallThick = 0.14;

    const addEdgeVisual = (cx: number, cz: number, isHorizontal: boolean, kind: 'wall' | 'door') => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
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
        leaf.scale.set(0.80, 2.0, 0.05);
        leaf.position.set(0.40, 1.0, 0);
        leaf.castShadow = shadow;
        leafPivot.add(leaf);
        const knob = new THREE.Mesh(this.assets.unitSphere, this.assets.brassTrimMat);
        knob.scale.set(0.06, 0.06, 0.09);
        knob.position.set(0.72, 0.96, 0);
        leafPivot.add(knob);
        g.add(leafPivot);
      }

      this.interiorWallsGroup.add(g);
    };

    for (let x = 0; x < W; x++) {
      for (let z = 1; z < D; z++) {
        const edge = getHorizontalEdge(state.topology, x, z);
        if (edge === 'wall' || edge === 'door') {
          addEdgeVisual(x + 0.5 - W / 2, z - D / 2, true, edge);
        }
      }
    }

    for (let x = 1; x < W; x++) {
      for (let z = 0; z < D; z++) {
        const edge = getVerticalEdge(state.topology, x, z);
        if (edge === 'wall' || edge === 'door') {
          addEdgeVisual(x - W / 2, z + 0.5 - D / 2, false, edge);
        }
      }
    }

    this.builtTopologyVersion = state.topology.topologyVersion;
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

    // 1. Playable Store Manager Avatar (smooth facing interpolation + articulated idle/walk/work)
    {
      const player = this.latestState.player;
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
        this.playerVisual.group.position.set(wp.x, 0.02, wp.z);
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
      const pose = vis.pose;
      pose.curX = pose.prevX + (pose.targetX - pose.prevX) * alpha;
      pose.curZ = pose.prevZ + (pose.targetZ - pose.prevZ) * alpha;
      pose.curWalkPhase = pose.prevWalkPhase + (pose.targetWalkPhase - pose.prevWalkPhase) * alpha;
      pose.curFacingY = lerpAngle(pose.curFacingY, pose.targetFacingY, rotSmooth);

      const wp = this.gridToWorld(pose.curX, pose.curZ);
      vis.group.position.set(wp.x, 0.02, wp.z);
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
      const pose = vis.pose;
      pose.curX = pose.prevX + (pose.targetX - pose.prevX) * alpha;
      pose.curZ = pose.prevZ + (pose.targetZ - pose.prevZ) * alpha;
      pose.curWalkPhase = pose.prevWalkPhase + (pose.targetWalkPhase - pose.prevWalkPhase) * alpha;
      pose.curFacingY = lerpAngle(pose.curFacingY, pose.targetFacingY, rotSmooth);

      const wp = this.gridToWorld(pose.curX, pose.curZ);
      vis.group.position.set(wp.x, 0.02, wp.z);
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
    const pose = this.playerVisual.pose;
    if (!pose.initialized) {
      pose.prevX = pose.targetX = pose.curX = player.x;
      pose.prevZ = pose.targetZ = pose.curZ = player.z;
      pose.prevWalkPhase = pose.targetWalkPhase = pose.curWalkPhase = player.walkPhase;
      pose.targetFacingY = pose.curFacingY = player.facingY;
      pose.initialized = true;
      const wp0 = this.gridToWorld(player.x, player.z);
      this.playerVisual.group.position.set(wp0.x, 0.02, wp0.z);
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

    if (state.gridWidth !== this.builtGridW || state.gridDepth !== this.builtGridD) {
      this.rebuildArchitecture(state);
      this.rebuildInteriorTopology(state);
    } else if (state.topology.topologyVersion !== this.builtTopologyVersion) {
      this.rebuildInteriorTopology(state);
    }

    // 0. Subtle time-of-day sun arc & sky warmth across 08:00..20:00 (480..1200)
    {
      const dayT = Math.max(0, Math.min(1, (state.minuteOfDay - 480) / 720));
      const sunAngle = (dayT - 0.5) * 1.1; // east morning to west evening
      this.sunKey.position.set(14 + Math.sin(sunAngle) * 10, 21 - Math.abs(dayT - 0.5) * 4, 12 + dayT * 5);
      // Crisp warm morning (0.0), clear daylight (0.5), golden late afternoon (1.0)
      const evening = Math.max(0, (dayT - 0.65) / 0.35);
      const morning = Math.max(0, (0.25 - dayT) / 0.25);
      this.sunKey.color.setRGB(
        1.0,
        0.94 - evening * 0.09 - morning * 0.02,
        0.84 - evening * 0.16 + (1 - evening - morning) * 0.08
      );
      this.sunKey.intensity = 1.24 + (1 - Math.abs(dayT - 0.5) * 1.4) * 0.14;
      this.hemiLight.intensity = 0.78 + (1 - evening * 0.15) * 0.05;
    }

    if (this.deliveryVanGroup) {
      const hasDispatched = state.orders.some((o) => o.status === 'dispatched');
      const targetX = hasDispatched ? -1.2 : -state.gridWidth / 2 - 1.2;
      this.deliveryVanGroup.position.x += (targetX - this.deliveryVanGroup.position.x) * 0.08;
    }

    const castShadow = this.quality !== 'low';
    const nextHitMeshes: THREE.Object3D[] = [];

    // 1. Sync Fixtures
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
      const center = getFixtureCenter(fix);
      const worldPos = this.gridToWorld(center.x, center.z);
      vis.group.position.set(worldPos.x, 0.02, worldPos.z);
      vis.group.rotation.y = -fix.rotation * (Math.PI / 2);

      const hasWaiting =
        fix.type === 'checkout' &&
        state.customers.some(
          (c) =>
            c.checkoutFixtureId === fix.id &&
            (c.state === 'queuing' || c.state === 'checking_out') &&
            c.basket.length > 0
        );
      syncFixtureVisualStock(vis, fix, this.assets, this.quality, hasWaiting);
      nextHitMeshes.push(vis.hitMesh);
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
      if (vis.hitMesh) nextHitMeshes.push(vis.hitMesh);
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
    const anchors: ProjectedAnchor[] = [];

    // Priority 1: Active timed player task progress bar
    if (state.player.activeTask) {
      const task = state.player.activeTask;
      const fix = state.fixtures.find((f) => f.id === task.fixtureId);
      if (fix) {
        const c = getFixtureCenter(fix);
        const wp = this.gridToWorld(c.x, c.z);
        const pt = this.projectWorldPoint(wp.x, 2.05, wp.z, 18);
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
        if (fix) {
          const c = getFixtureCenter(fix);
          const wp = this.gridToWorld(c.x, c.z);
          const pt = this.projectWorldPoint(wp.x, 2.0, wp.z, null);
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
        if (emp) {
          const vis = this.employeeVisuals.get(emp.id);
          const ax = vis && vis.pose.initialized ? vis.pose.curX : emp.x;
          const az = vis && vis.pose.initialized ? vis.pose.curZ : emp.z;
          const wp = this.gridToWorld(ax, az);
          const pt = this.projectWorldPoint(wp.x, 1.85, wp.z, null);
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

    // Priority 3: Up to 4 urgent checkout queue / empty display alerts (total capped at 6)
    for (const fix of state.fixtures) {
      if (anchors.length >= 6) break;
      if (fix.type === 'checkout') {
        const waiting = state.customers.filter(
          (c) => c.checkoutFixtureId === fix.id && c.state === 'queuing' && c.basket.length > 0
        ).length;
        if (waiting > 0 && !fix.assignedCashierId) {
          const c = getFixtureCenter(fix);
          const wp = this.gridToWorld(c.x, c.z);
          const pt = this.projectWorldPoint(wp.x, 2.15, wp.z, 20);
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
      if (FIXTURES[fix.type].isDisplay && fix.slots.length > 0 && getDisplayTotalUnits(fix) === 0) {
        if (this.selectedTarget?.kind === 'fixture' && this.selectedTarget.id === fix.id) continue;
        const c = getFixtureCenter(fix);
        const wp = this.gridToWorld(c.x, c.z);
        const pt = this.projectWorldPoint(wp.x, 1.95, wp.z, null);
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
    if (this.gameMode === 'title') {
      if (!this.prefersReducedMotion) {
        this.titleAngle += dt * 0.16;
      }
      const rad = 14.8;
      this.camera.position.set(Math.sin(this.titleAngle) * rad, 8.8, Math.cos(this.titleAngle) * rad + 2.0);
      this.camera.lookAt(0, 0.9, 0.5);
      return;
    }

    const playerWorld = this.gridToWorld(this.latestState.player.x, this.latestState.player.z);
    _camGoalLook.set(playerWorld.x, 0.96, playerWorld.z);

    const horizDist = this.cameraDist * Math.cos(this.cameraPitch);
    const camY = 0.96 + this.cameraDist * Math.sin(this.cameraPitch);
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
    if (this.gameMode !== 'playing' || this.workspaceMode !== 'floor') return;
    if (this.activeLookPointerId !== null) return;
    this.activeLookPointerId = e.pointerId;
    this.pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
    this.lastDragPos = { x: e.clientX, y: e.clientY };
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.gameMode !== 'playing' || this.workspaceMode !== 'floor') return;
    if (this.activeLookPointerId !== e.pointerId) return;
    const dx = e.clientX - this.lastDragPos.x;
    const dy = e.clientY - this.lastDragPos.y;
    this.lastDragPos = { x: e.clientX, y: e.clientY };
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
    if (this.gameMode !== 'playing' || this.workspaceMode !== 'floor') return;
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

      // Only render Three.js WebGL when Floor or Title is visible (frees GPU cycles in Build/Store!)
      let didRender = false;
      if (!this.contextLost && (this.gameMode === 'title' || this.workspaceMode === 'floor')) {
        this.updateActorVisuals(rawDt);
        this.updateCamera(rawDt);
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
    this.clearGroup(this.interiorWallsGroup, this.interiorDisposables);
    for (const vis of this.fixtureVisuals.values()) vis.dispose();
    for (const vis of this.employeeVisuals.values()) vis.dispose();
    for (const vis of this.customerVisuals.values()) vis.dispose();
    this.playerVisual.dispose();
    this.fixtureVisuals.clear();
    this.employeeVisuals.clear();
    this.customerVisuals.clear();
    this.textures.dispose();
    this.assets.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
