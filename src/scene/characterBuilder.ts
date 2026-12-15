import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type CharacterRole = 'player' | 'employee' | 'customer';
export type CharacterMotionAction =
  | 'idle'
  | 'walk'
  | 'carry_carton'
  | 'carry_basket'
  | 'checkout_work'
  | 'shelving_work';

export interface CharacterPoseState {
  prevX: number;
  prevZ: number;
  targetX: number;
  targetZ: number;
  curX: number;
  curZ: number;
  prevWalkPhase: number;
  targetWalkPhase: number;
  curWalkPhase: number;
  targetFacingY: number;
  curFacingY: number;
  speedBlend: number;
  actionBlend: number;
  breathPhase: number;
  workCycle: number;
  initialized: boolean;
}

export interface CharacterBuildOptions {
  role: CharacterRole;
  shirt: string;
  pants: string;
  skin: string;
  hairColor?: string;
  seedKey?: string;
  employeeId?: string;
}

export interface CharacterRig {
  rootPivot: THREE.Group;
  pelvisGroup: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  cartonGroup: THREE.Group;
}

export interface CharacterVisual {
  group: THREE.Group;
  hitMesh?: THREE.Mesh;
  rig: CharacterRig;
  /** Kept for compatibility with any pose inspection. */
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  basketGroup: THREE.Group;
  cartonMesh: THREE.Group;
  pose: CharacterPoseState;
  dispose: () => void;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!nonIndexed.getAttribute('normal')) nonIndexed.computeVertexNormals();
  if (!nonIndexed.getAttribute('uv')) {
    const count = nonIndexed.getAttribute('position').count;
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return nonIndexed;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((p) => {
    const n = normalizeForMerge(p);
    p.dispose();
    return n;
  });
  const merged = mergeGeometries(normalized, false);
  for (const n of normalized) n.dispose();
  if (!merged) {
    return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  }
  merged.computeBoundingSphere();
  return merged;
}

function makeRoundedShape(w: number, d: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hd = d / 2;
  const cr = Math.min(r, hw * 0.9, hd * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hd);
  s.lineTo(hw - cr, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + cr);
  s.lineTo(hw, hd - cr);
  s.quadraticCurveTo(hw, hd, hw - cr, hd);
  s.lineTo(-hw + cr, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - cr);
  s.lineTo(-hw, -hd + cr);
  s.quadraticCurveTo(-hw, -hd, -hw + cr, -hd);
  return s;
}

function buildLimbLathe(
  radii: Array<[number, number]>,
  segments = 12
): THREE.BufferGeometry {
  const pts = radii.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

function buildSculptedHeadGeometry(): THREE.BufferGeometry {
  // Lathe profile around Y from chin (0) to crown (0.235), then sculpted oval in X/Z
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.046, 0.012), // chin
    new THREE.Vector2(0.076, 0.045), // jaw
    new THREE.Vector2(0.095, 0.095), // cheekbones
    new THREE.Vector2(0.100, 0.145), // temples
    new THREE.Vector2(0.095, 0.188), // forehead
    new THREE.Vector2(0.068, 0.222), // upper crown
    new THREE.Vector2(0.0, 0.236),   // apex
  ];
  const skull = new THREE.LatheGeometry(pts, 16);
  skull.scale(0.95, 1.0, 1.03);
  skull.translate(0, -0.02, 0.005);

  const earL = new THREE.SphereGeometry(0.024, 8, 8);
  earL.scale(0.45, 1.0, 0.72);
  earL.translate(-0.094, 0.096, -0.005);

  const earR = new THREE.SphereGeometry(0.024, 8, 8);
  earR.scale(0.45, 1.0, 0.72);
  earR.translate(0.094, 0.096, -0.005);

  const nose = new THREE.ConeGeometry(0.018, 0.046, 6);
  nose.rotateX(Math.PI * 0.42);
  nose.scale(0.75, 1.0, 0.85);
  nose.translate(0, 0.090, 0.104);

  return mergeParts([skull, earL, earR, nose]);
}

function buildShoeGeometry(isSole: boolean): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // Foot outline along X/Y then rotated onto XZ ground plane (toe toward +Z)
  s.moveTo(-0.040, -0.052);
  s.quadraticCurveTo(0, -0.064, 0.040, -0.052);
  s.lineTo(0.046, 0.045);
  s.quadraticCurveTo(0.045, 0.115, 0.0, 0.122);
  s.quadraticCurveTo(-0.045, 0.115, -0.046, 0.045);
  s.closePath();

  const extrude = new THREE.ExtrudeGeometry(s, {
    depth: isSole ? 0.022 : 0.050,
    bevelEnabled: true,
    bevelThickness: isSole ? 0.004 : 0.010,
    bevelSize: isSole ? 0.004 : 0.007,
    bevelSegments: 2,
    curveSegments: 8,
  });
  extrude.rotateX(-Math.PI / 2);
  // Ensure bottom of sole sits cleanly at -0.080 from ankle pivot
  if (isSole) {
    extrude.translate(0, -0.076, 0.026);
  } else {
    extrude.translate(0, -0.054, 0.026);
  }
  extrude.computeVertexNormals();
  return extrude;
}

function buildHandGeometry(): THREE.BufferGeometry {
  const palm = new THREE.BoxGeometry(0.034, 0.062, 0.048);
  palm.translate(0, -0.032, 0.003);

  const fingers = new THREE.SphereGeometry(0.024, 8, 6);
  fingers.scale(0.72, 1.15, 0.92);
  fingers.translate(0, -0.064, 0.005);

  const thumb = new THREE.CapsuleGeometry(0.009, 0.020, 4, 6);
  thumb.rotateZ(0.45);
  thumb.rotateX(0.35);
  thumb.translate(0, -0.030, 0.028);

  return mergeParts([palm, fingers, thumb]);
}

function buildTorsoGeometry(widthTop: number, widthWaist: number, depthRatio: number, height: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(widthWaist, 0.01),
    new THREE.Vector2(widthWaist * 0.97, height * 0.25),
    new THREE.Vector2((widthWaist + widthTop) * 0.50, height * 0.55),
    new THREE.Vector2(widthTop, height * 0.84),
    new THREE.Vector2(widthTop * 0.84, height * 0.96),
    new THREE.Vector2(0.062, height),
    new THREE.Vector2(0.0, height),
  ];
  const g = new THREE.LatheGeometry(pts, 16);
  g.scale(1.0, 1.0, depthRatio);
  g.computeVertexNormals();
  return g;
}

function buildVestGeometry(): THREE.BufferGeometry {
  // Tailored open-front waistcoat with clean lapel cutout around center front
  const backAndSides = buildTorsoGeometry(0.178, 0.146, 0.69, 0.44);
  backAndSides.translate(0, 0.04, 0);

  const lapelL = new THREE.BoxGeometry(0.042, 0.34, 0.032);
  lapelL.rotateZ(-0.08);
  lapelL.translate(-0.062, 0.27, 0.106);

  const lapelR = new THREE.BoxGeometry(0.042, 0.34, 0.032);
  lapelR.rotateZ(0.08);
  lapelR.translate(0.062, 0.27, 0.106);

  return mergeParts([backAndSides, lapelL, lapelR]);
}

function buildApronGeometry(): THREE.BufferGeometry {
  const bib = new THREE.BoxGeometry(0.22, 0.22, 0.025);
  bib.translate(0, 0.33, 0.108);

  const skirt = new THREE.BoxGeometry(0.29, 0.28, 0.028);
  skirt.translate(0, 0.08, 0.112);

  const pocket = new THREE.BoxGeometry(0.15, 0.09, 0.018);
  pocket.translate(0, 0.11, 0.128);

  const belt = new THREE.CylinderGeometry(0.146, 0.148, 0.036, 14);
  belt.scale(1.0, 1.0, 0.72);
  belt.translate(0, 0.19, 0);

  return mergeParts([bib, skirt, pocket, belt]);
}

function buildHairStyle(styleIdx: number): THREE.BufferGeometry {
  const cap = new THREE.SphereGeometry(0.104, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
  cap.scale(0.98, 1.04, 1.07);
  cap.translate(0, 0.108, -0.006);

  switch (styleIdx % 6) {
    case 0: {
      // Short parted crop with neat front sweep
      const sweep = new THREE.SphereGeometry(0.072, 10, 8);
      sweep.scale(1.28, 0.48, 0.82);
      sweep.rotateZ(-0.18);
      sweep.translate(0.012, 0.192, 0.032);
      const back = new THREE.SphereGeometry(0.088, 10, 8);
      back.scale(0.95, 0.85, 0.65);
      back.translate(0, 0.112, -0.048);
      return mergeParts([cap, sweep, back]);
    }
    case 1: {
      // Textured quiff / pompadour volume
      const quiff = new THREE.SphereGeometry(0.078, 12, 10);
      quiff.scale(1.12, 0.66, 0.98);
      quiff.rotateX(-0.22);
      quiff.translate(0, 0.205, 0.038);
      const sideL = new THREE.BoxGeometry(0.03, 0.07, 0.09);
      sideL.translate(-0.088, 0.135, -0.005);
      const sideR = new THREE.BoxGeometry(0.03, 0.07, 0.09);
      sideR.translate(0.088, 0.135, -0.005);
      return mergeParts([cap, quiff, sideL, sideR]);
    }
    case 2: {
      // Sleek chin-length bob
      const bobBack = new THREE.CylinderGeometry(0.102, 0.112, 0.15, 12);
      bobBack.scale(0.98, 1.0, 0.92);
      bobBack.translate(0, 0.085, -0.025);
      const bang = new THREE.BoxGeometry(0.17, 0.042, 0.055);
      bang.translate(0, 0.178, 0.068);
      return mergeParts([cap, bobBack, bang]);
    }
    case 3: {
      // Wavy shoulder-draped hair
      const backCurtain = new THREE.CylinderGeometry(0.104, 0.122, 0.24, 12);
      backCurtain.scale(1.02, 1.0, 0.72);
      backCurtain.translate(0, 0.032, -0.052);
      const lockL = new THREE.CapsuleGeometry(0.030, 0.13, 4, 8);
      lockL.translate(-0.085, 0.045, 0.015);
      const lockR = new THREE.CapsuleGeometry(0.030, 0.13, 4, 8);
      lockR.translate(0.085, 0.045, 0.015);
      return mergeParts([cap, backCurtain, lockL, lockR]);
    }
    case 4: {
      // High tied updo / top bun
      const bun = new THREE.SphereGeometry(0.056, 12, 10);
      bun.scale(1.0, 0.92, 1.0);
      bun.translate(0, 0.215, -0.072);
      const band = new THREE.TorusGeometry(0.044, 0.009, 6, 12);
      band.rotateX(Math.PI * 0.35);
      band.translate(0, 0.195, -0.058);
      return mergeParts([cap, bun, band]);
    }
    case 5:
    default: {
      // Layered curly crown
      const puffs: THREE.BufferGeometry[] = [cap];
      const offsets: Array<[number, number, number, number]> = [
        [0, 0.21, 0.02, 0.065],
        [-0.065, 0.185, 0.015, 0.054],
        [0.065, 0.185, 0.015, 0.054],
        [-0.062, 0.165, -0.055, 0.058],
        [0.062, 0.165, -0.055, 0.058],
        [0, 0.18, -0.075, 0.064],
      ];
      for (const [ox, oy, oz, r] of offsets) {
        const puff = new THREE.SphereGeometry(r, 8, 8);
        puff.translate(ox, oy, oz);
        puffs.push(puff);
      }
      return mergeParts(puffs);
    }
  }
}

export class CharacterAssetBank {
  public readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  public readonly pelvisGeo: THREE.BufferGeometry;
  public readonly torsoGeo: THREE.BufferGeometry;
  public readonly vestGeo: THREE.BufferGeometry;
  public readonly apronGeo: THREE.BufferGeometry;
  public readonly collarGeo: THREE.BufferGeometry;
  public readonly beltGeo: THREE.BufferGeometry;
  public readonly neckGeo: THREE.BufferGeometry;
  public readonly headGeo: THREE.BufferGeometry;
  public readonly eyeGeo: THREE.BufferGeometry;
  public readonly browGeo: THREE.BufferGeometry;
  public readonly hairGeos: THREE.BufferGeometry[];
  public readonly shoulderCapGeo: THREE.BufferGeometry;
  public readonly upperArmGeo: THREE.BufferGeometry;
  public readonly elbowJointGeo: THREE.BufferGeometry;
  public readonly forearmGeo: THREE.BufferGeometry;
  public readonly handGeo: THREE.BufferGeometry;
  public readonly thighGeo: THREE.BufferGeometry;
  public readonly kneeJointGeo: THREE.BufferGeometry;
  public readonly calfGeo: THREE.BufferGeometry;
  public readonly shoeUpperGeo: THREE.BufferGeometry;
  public readonly shoeSoleGeo: THREE.BufferGeometry;
  public readonly glassesGeo: THREE.BufferGeometry;
  public readonly capGeo: THREE.BufferGeometry;
  public readonly satchelGeo: THREE.BufferGeometry;
  public readonly satchelStrapGeo: THREE.BufferGeometry;
  public readonly basketGeo: THREE.BufferGeometry;
  public readonly basketHandleGeo: THREE.BufferGeometry;

  public readonly darkEyeMat = new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.25, metalness: 0.05 });
  public readonly soleMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85, metalness: 0.02 });
  public readonly badgeMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.38, metalness: 0.12 });
  public readonly glassesMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.72 });
  public readonly buckleMat = new THREE.MeshStandardMaterial({ color: 0xd4a853, roughness: 0.3, metalness: 0.82 });
  public readonly vestMat: THREE.MeshStandardMaterial;
  public readonly apronMat: THREE.MeshStandardMaterial;
  public readonly basketMat: THREE.MeshStandardMaterial;
  public readonly shoeDarkMat: THREE.MeshStandardMaterial;
  public readonly shoeTanMat: THREE.MeshStandardMaterial;
  public readonly collarWhiteMat: THREE.MeshStandardMaterial;

  private readonly fabricNormal: THREE.DataTexture;
  private readonly matCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly allGeos: THREE.BufferGeometry[] = [];
  private readonly allMats: THREE.Material[] = [];

  constructor(fabricNormal: THREE.DataTexture) {
    this.fabricNormal = fabricNormal;

    const regG = <T extends THREE.BufferGeometry>(g: T): T => {
      this.allGeos.push(g);
      return g;
    };
    const regM = <T extends THREE.Material>(m: T): T => {
      this.allMats.push(m);
      return m;
    };

    const beltShape = makeRoundedShape(0.295, 0.205, 0.075);
    const beltEx = new THREE.ExtrudeGeometry(beltShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
    });
    beltEx.rotateX(Math.PI / 2);
    beltEx.translate(0, 0.045, 0);

    this.pelvisGeo = regG(
      (() => {
        const g = buildTorsoGeometry(0.144, 0.156, 0.68, 0.15);
        g.translate(0, -0.055, 0);
        return g;
      })()
    );
    this.torsoGeo = regG(buildTorsoGeometry(0.172, 0.136, 0.66, 0.45));
    this.vestGeo = regG(buildVestGeometry());
    this.apronGeo = regG(buildApronGeometry());
    this.collarGeo = regG(
      (() => {
        const ring = new THREE.TorusGeometry(0.064, 0.016, 6, 14);
        ring.rotateX(Math.PI / 2 + 0.14);
        ring.translate(0, 0.448, 0.005);
        return ring;
      })()
    );
    this.beltGeo = regG(beltEx);
    this.neckGeo = regG(
      (() => {
        const g = new THREE.CylinderGeometry(0.046, 0.055, 0.105, 10);
        g.translate(0, 0.035, 0);
        return g;
      })()
    );
    this.headGeo = regG(buildSculptedHeadGeometry());
    this.eyeGeo = regG(
      (() => {
        const g = new THREE.SphereGeometry(0.014, 8, 6);
        g.scale(1.0, 1.15, 0.5);
        return g;
      })()
    );
    this.browGeo = regG(new THREE.BoxGeometry(0.034, 0.008, 0.012));

    this.hairGeos = [0, 1, 2, 3, 4, 5].map((idx) => regG(buildHairStyle(idx)));

    this.shoulderCapGeo = regG(
      (() => {
        const g = new THREE.SphereGeometry(0.062, 10, 8);
        g.scale(0.95, 0.92, 0.96);
        return g;
      })()
    );
    this.upperArmGeo = regG(
      buildLimbLathe(
        [
          [0.044, -0.24],
          [0.048, -0.14],
          [0.056, -0.04],
          [0.050, 0.0],
        ],
        10
      )
    );
    this.elbowJointGeo = regG(new THREE.SphereGeometry(0.043, 8, 8));
    this.forearmGeo = regG(
      buildLimbLathe(
        [
          [0.031, -0.21],
          [0.037, -0.12],
          [0.043, -0.03],
          [0.042, 0.0],
        ],
        10
      )
    );
    this.handGeo = regG(buildHandGeometry());

    this.thighGeo = regG(
      buildLimbLathe(
        [
          [0.054, -0.38],
          [0.064, -0.22],
          [0.075, -0.06],
          [0.072, 0.0],
        ],
        12
      )
    );
    this.kneeJointGeo = regG(new THREE.SphereGeometry(0.053, 8, 8));
    this.calfGeo = regG(
      buildLimbLathe(
        [
          [0.038, -0.37],
          [0.048, -0.22],
          [0.058, -0.11],
          [0.053, 0.0],
        ],
        12
      )
    );
    this.shoeUpperGeo = regG(buildShoeGeometry(false));
    this.shoeSoleGeo = regG(buildShoeGeometry(true));

    // Glasses accessory
    this.glassesGeo = regG(
      (() => {
        const rimL = new THREE.TorusGeometry(0.022, 0.004, 6, 12);
        rimL.translate(-0.036, 0.115, 0.106);
        const rimR = new THREE.TorusGeometry(0.022, 0.004, 6, 12);
        rimR.translate(0.036, 0.115, 0.106);
        const bridge = new THREE.BoxGeometry(0.024, 0.005, 0.006);
        bridge.translate(0, 0.118, 0.107);
        return mergeParts([rimL, rimR, bridge]);
      })()
    );

    // Visor / Baseball cap for casual/cashier style
    this.capGeo = regG(
      (() => {
        const crown = new THREE.SphereGeometry(0.105, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
        crown.scale(0.98, 0.85, 1.05);
        crown.translate(0, 0.145, 0);
        const brim = new THREE.CylinderGeometry(0.095, 0.102, 0.012, 12, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
        brim.rotateY(Math.PI);
        brim.rotateX(0.14);
        brim.translate(0, 0.152, 0.072);
        return mergeParts([crown, brim]);
      })()
    );

    // Customer shoulder tote bag
    this.satchelGeo = regG(new THREE.BoxGeometry(0.075, 0.22, 0.19));
    this.satchelStrapGeo = regG(
      (() => {
        const t = new THREE.TorusGeometry(0.22, 0.014, 6, 16);
        t.scale(0.92, 1.15, 0.65);
        t.rotateY(Math.PI / 2);
        t.rotateZ(0.32);
        return t;
      })()
    );

    // Handheld wire-frame retail basket
    this.basketGeo = regG(
      (() => {
        const s = makeRoundedShape(0.24, 0.18, 0.03);
        const g = new THREE.ExtrudeGeometry(s, {
          depth: 0.15,
          bevelEnabled: true,
          bevelThickness: 0.008,
          bevelSize: 0.008,
          bevelSegments: 2,
        });
        g.rotateX(Math.PI / 2);
        g.translate(0, -0.02, 0);
        return g;
      })()
    );
    this.basketHandleGeo = regG(
      (() => {
        const h = new THREE.TorusGeometry(0.085, 0.009, 6, 12, Math.PI);
        h.translate(0, 0.0, 0);
        return h;
      })()
    );

    this.vestMat = regM(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        normalMap: this.fabricNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.72,
        metalness: 0.04,
        envMapIntensity: 0.45,
      })
    );
    this.apronMat = regM(
      new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        normalMap: this.fabricNormal,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.80,
        metalness: 0.02,
        envMapIntensity: 0.35,
      })
    );
    this.basketMat = regM(
      new THREE.MeshStandardMaterial({
        color: 0x1b6b59,
        normalMap: this.fabricNormal,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.50,
        metalness: 0.10,
        envMapIntensity: 0.45,
      })
    );
    this.shoeDarkMat = regM(
      new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.56, metalness: 0.08 })
    );
    this.shoeTanMat = regM(
      new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.62, metalness: 0.05 })
    );
    this.collarWhiteMat = regM(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        normalMap: this.fabricNormal,
        normalScale: new THREE.Vector2(0.3, 0.3),
        roughness: 0.78,
        metalness: 0.02,
      })
    );

    regM(this.darkEyeMat);
    regM(this.soleMat);
    regM(this.badgeMat);
    regM(this.glassesMat);
    regM(this.buckleMat);
    regG(this.unitBox);
  }

  public getSkinMat(hex: string): THREE.MeshStandardMaterial {
    const key = `skin:${hex.toLowerCase()}`;
    let m = this.matCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.56,
        metalness: 0.02,
        envMapIntensity: 0.38,
      });
      this.matCache.set(key, m);
    }
    return m;
  }

  public getFabricMat(hex: string, roughness = 0.82): THREE.MeshStandardMaterial {
    const key = `fab:${hex.toLowerCase()}:${roughness.toFixed(2)}`;
    let m = this.matCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: hex,
        normalMap: this.fabricNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness,
        metalness: 0.02,
        envMapIntensity: 0.36,
      });
      this.matCache.set(key, m);
    }
    return m;
  }

  public getHairMat(hex: string): THREE.MeshStandardMaterial {
    const key = `hair:${hex.toLowerCase()}`;
    let m = this.matCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.64,
        metalness: 0.08,
        envMapIntensity: 0.48,
      });
      this.matCache.set(key, m);
    }
    return m;
  }

  public dispose(): void {
    for (const g of this.allGeos) g.dispose();
    for (const m of this.allMats) m.dispose();
    for (const m of this.matCache.values()) m.dispose();
    this.matCache.clear();
  }
}

const HAIR_PALETTE = [
  '#231c18', // deep espresso
  '#3b2b20', // warm chestnut
  '#593e28', // caramel brown
  '#191b22', // soft black
  '#7c5836', // golden brown
  '#a6814c', // sandy blonde
  '#636b78', // silver slate
  '#7b3828', // auburn
];

const JACKET_PALETTE = [
  '#334155', // slate
  '#1e3a5f', // navy
  '#7c2d12', // rust ochre
  '#365314', // olive
  '#475569', // charcoal
  '#78350f', // camel brown
];

function makeMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  castShadow: boolean,
  receiveShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  return m;
}

export function buildArticulatedCharacterVisual(
  bank: CharacterAssetBank,
  shadowDiscGeo: THREE.BufferGeometry,
  shadowMat: THREE.Material,
  cardboardMat: THREE.Material,
  options: CharacterBuildOptions,
  castShadow: boolean
): CharacterVisual {
  const group = new THREE.Group();
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];

  const seedStr = options.seedKey ?? `${options.role}|${options.shirt}|${options.pants}|${options.skin}`;
  const seed = hashString(seedStr);

  // Ground contact shadow
  const shadow = new THREE.Mesh(shadowDiscGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.004;
  shadow.scale.setScalar(options.role === 'player' ? 1.08 : 0.96);
  group.add(shadow);

  // Subtle realistic scale variations (player stays exact ~1.67m hero height)
  const heightScale =
    options.role === 'player'
      ? 1.01
      : 0.95 + ((seed % 9) / 8) * 0.09; // 0.95 .. 1.04
  const shoulderScale =
    options.role === 'player'
      ? 1.03
      : 0.95 + (((seed >>> 4) % 7) / 6) * 0.11; // 0.95 .. 1.06

  const rootPivot = new THREE.Group();
  rootPivot.scale.set(shoulderScale, heightScale, (shoulderScale + 1) * 0.5);
  group.add(rootPivot);

  const skinMat = bank.getSkinMat(options.skin);
  const shirtMat = bank.getFabricMat(options.shirt, 0.78);
  const pantsMat = bank.getFabricMat(options.pants, 0.86);
  const hairHex = options.hairColor ?? HAIR_PALETTE[(seed >>> 7) % HAIR_PALETTE.length];
  const hairMat = bank.getHairMat(
    options.role === 'player' ? '#241c17' : hairHex
  );
  const shoeMat =
    options.role === 'player' || options.role === 'employee' || (seed & 1) === 0
      ? bank.shoeDarkMat
      : bank.shoeTanMat;

  // 1. Pelvis Group (hip pivot at y = 0.83 so leg = 0.38 thigh + 0.37 calf + 0.08 shoe = 0.83)
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, 0.83, 0);
  rootPivot.add(pelvisGroup);

  pelvisGroup.add(makeMesh(bank.pelvisGeo, pantsMat, castShadow));
  const belt = makeMesh(bank.beltGeo, bank.shoeDarkMat, false);
  pelvisGroup.add(belt);
  const buckle = makeMesh(bank.unitBox, bank.buckleMat, false);
  buckle.scale.set(0.042, 0.032, 0.016);
  buckle.position.set(0, 0.045, 0.106);
  pelvisGroup.add(buckle);

  // 2. Articulated Legs (Hip -> Thigh -> Knee -> Calf -> Ankle -> Shoe)
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.095, 0, 0);
    pelvisGroup.add(hip);

    hip.add(makeMesh(bank.thighGeo, pantsMat, castShadow));

    const knee = new THREE.Group();
    knee.position.set(0, -0.38, 0);
    hip.add(knee);

    knee.add(makeMesh(bank.kneeJointGeo, pantsMat, false));
    knee.add(makeMesh(bank.calfGeo, pantsMat, castShadow));

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.37, 0);
    knee.add(ankle);

    ankle.add(makeMesh(bank.shoeUpperGeo, shoeMat, castShadow));
    ankle.add(makeMesh(bank.shoeSoleGeo, bank.soleMat, false));
    return { hip, knee, ankle };
  };

  const leftLegRig = buildLeg(-1);
  const rightLegRig = buildLeg(1);

  // 3. Torso Pivot (Spine / Ribcage / Layered Garments)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.075, 0);
  pelvisGroup.add(torsoPivot);

  torsoPivot.add(makeMesh(bank.torsoGeo, shirtMat, castShadow));
  torsoPivot.add(makeMesh(bank.collarGeo, options.role === 'customer' ? shirtMat : bank.collarWhiteMat, false));

  if (options.role === 'player') {
    torsoPivot.add(makeMesh(bank.vestGeo, bank.vestMat, castShadow));
    const badge = makeMesh(bank.unitBox, bank.badgeMat, false);
    badge.scale.set(0.088, 0.048, 0.016);
    badge.position.set(0.082, 0.34, 0.118);
    torsoPivot.add(badge);
    const pen = makeMesh(bank.unitBox, bank.buckleMat, false);
    pen.scale.set(0.014, 0.045, 0.014);
    pen.position.set(-0.088, 0.25, 0.116);
    torsoPivot.add(pen);
  } else if (options.role === 'employee') {
    torsoPivot.add(makeMesh(bank.apronGeo, bank.apronMat, castShadow));
    const tag = makeMesh(bank.unitBox, bank.basketMat, false);
    tag.scale.set(0.072, 0.036, 0.014);
    tag.position.set(0.056, 0.37, 0.126);
    torsoPivot.add(tag);
  } else {
    // Customer garment layering variety (~45% overshirt/cardigan vest, ~20% crossbody bag)
    const styleFlag = (seed >>> 11) % 10;
    if (styleFlag < 5) {
      const jacketHex = JACKET_PALETTE[(seed >>> 14) % JACKET_PALETTE.length];
      torsoPivot.add(makeMesh(bank.vestGeo, bank.getFabricMat(jacketHex, 0.85), castShadow));
    }
    if (styleFlag === 2 || styleFlag === 7) {
      const bagMat = bank.getFabricMat('#5c4033', 0.72);
      const strap = makeMesh(bank.satchelStrapGeo, bagMat, false);
      strap.position.set(0, 0.22, 0);
      torsoPivot.add(strap);
      const satchel = makeMesh(bank.satchelGeo, bagMat, false);
      satchel.position.set(-0.17, 0.03, -0.02);
      torsoPivot.add(satchel);
    }
  }

  // 4. Neck, Sculpted Head, Facial Features & Hair
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.455, 0.006);
  torsoPivot.add(headPivot);

  headPivot.add(makeMesh(bank.neckGeo, skinMat, castShadow));
  const headMesh = makeMesh(bank.headGeo, skinMat, castShadow);
  headMesh.position.set(0, 0.075, 0);
  headPivot.add(headMesh);

  // Subtle readable stylized facial features (positioned on headMesh local frame)
  for (const side of [-1, 1]) {
    const eye = makeMesh(bank.eyeGeo, bank.darkEyeMat, false, false);
    eye.position.set(side * 0.036, 0.185, 0.099);
    headPivot.add(eye);

    const brow = makeMesh(bank.browGeo, hairMat, false, false);
    brow.position.set(side * 0.036, 0.207, 0.099);
    brow.rotation.z = side * -0.06;
    headPivot.add(brow);
  }

  const hairIndex =
    options.role === 'player'
      ? 1
      : options.role === 'employee'
      ? (seed >>> 5) % 5
      : (seed >>> 5) % 6;
  const hairMesh = makeMesh(bank.hairGeos[hairIndex], hairMat, castShadow);
  hairMesh.position.set(0, 0.075, 0);
  headPivot.add(hairMesh);

  // Restrained headwear / glasses variety
  if (options.role === 'employee' && (seed & 3) === 1) {
    const visor = makeMesh(bank.capGeo, bank.getFabricMat(options.shirt, 0.76), false);
    visor.position.set(0, 0.078, 0);
    headPivot.add(visor);
  } else if (options.role === 'customer') {
    if ((seed >>> 18) % 5 === 0) {
      const glasses = makeMesh(bank.glassesGeo, bank.glassesMat, false, false);
      glasses.position.set(0, 0.072, 0);
      headPivot.add(glasses);
    } else if ((seed >>> 20) % 7 === 0) {
      const cap = makeMesh(bank.capGeo, bank.getFabricMat('#334155', 0.8), false);
      cap.position.set(0, 0.078, 0);
      headPivot.add(cap);
    }
  }

  // 5. Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand)
  const longSleeve = options.role === 'customer' && (seed >>> 12) % 3 === 0;
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.198, 0.415, 0);
    torsoPivot.add(shoulder);

    shoulder.add(makeMesh(bank.shoulderCapGeo, shirtMat, castShadow));
    shoulder.add(makeMesh(bank.upperArmGeo, shirtMat, castShadow));

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.24, 0);
    shoulder.add(elbow);

    const forearmMat = longSleeve ? shirtMat : skinMat;
    elbow.add(makeMesh(bank.elbowJointGeo, longSleeve ? shirtMat : skinMat, false));
    elbow.add(makeMesh(bank.forearmGeo, forearmMat, castShadow));

    const hand = makeMesh(bank.handGeo, skinMat, false);
    hand.position.set(0, -0.205, 0);
    // Flip thumb symmetrically by scaling X
    if (side === -1) hand.scale.x = -1;
    elbow.add(hand);

    return { shoulder, elbow, hand };
  };

  const leftArmRig = buildArm(-1);
  const rightArmRig = buildArm(1);

  // 6. Handheld Shopping Basket (attached near right hand when browsing/picking)
  const basketGroup = new THREE.Group();
  basketGroup.position.set(0.02, -0.26, 0.04);
  const bShell = makeMesh(bank.basketGeo, bank.basketMat, false);
  const bHandle = makeMesh(bank.basketHandleGeo, bank.glassesMat, false);
  basketGroup.add(bShell, bHandle);
  basketGroup.visible = false;
  rightArmRig.elbow.add(basketGroup);

  // 7. Two-Handed Delivery Carton (cradled in front of torso between both forearms)
  const cartonGroup = new THREE.Group();
  cartonGroup.position.set(0, 0.24, 0.26);
  const cartonBody = makeMesh(bank.unitBox, cardboardMat, castShadow);
  cartonBody.scale.set(0.32, 0.24, 0.26);
  const cartonTape = makeMesh(bank.unitBox, bank.badgeMat, false);
  cartonTape.scale.set(0.07, 0.244, 0.264);
  cartonGroup.add(cartonBody, cartonTape);
  cartonGroup.visible = false;
  torsoPivot.add(cartonGroup);

  // 8. Employee raycast hit volume (preserved exact dimensions)
  let hitMesh: THREE.Mesh | undefined;
  if (options.role === 'employee' && options.employeeId) {
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    ownedMaterials.push(hitMat);
    hitMesh = new THREE.Mesh(bank.unitBox, hitMat);
    hitMesh.scale.set(0.62, 1.72, 0.62);
    hitMesh.position.set(0, 0.86, 0);
    hitMesh.userData = { entityKind: 'employee', employeeId: options.employeeId };
    group.add(hitMesh);
  }

  // 9. Player subtle amber ground orientation ring (sharper, understated)
  if (options.role === 'player') {
    const ringGeo = new THREE.RingGeometry(0.38, 0.44, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd97706,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    ownedGeometries.push(ringGeo);
    ownedMaterials.push(ringMat);
    const playerRing = new THREE.Mesh(ringGeo, ringMat);
    playerRing.rotation.x = -Math.PI / 2;
    playerRing.position.y = 0.008;
    group.add(playerRing);
  }

  const pose: CharacterPoseState = {
    prevX: 0,
    prevZ: 0,
    targetX: 0,
    targetZ: 0,
    curX: 0,
    curZ: 0,
    prevWalkPhase: 0,
    targetWalkPhase: 0,
    curWalkPhase: 0,
    targetFacingY: 0,
    curFacingY: 0,
    speedBlend: 0,
    actionBlend: 0,
    breathPhase: (seed % 628) / 100,
    workCycle: 0,
    initialized: false,
  };

  return {
    group,
    hitMesh,
    rig: {
      rootPivot,
      pelvisGroup,
      torsoPivot,
      headPivot,
      leftHip: leftLegRig.hip,
      leftKnee: leftLegRig.knee,
      leftAnkle: leftLegRig.ankle,
      rightHip: rightLegRig.hip,
      rightKnee: rightLegRig.knee,
      rightAnkle: rightLegRig.ankle,
      leftShoulder: leftArmRig.shoulder,
      leftElbow: leftArmRig.elbow,
      rightShoulder: rightArmRig.shoulder,
      rightElbow: rightArmRig.elbow,
      cartonGroup,
    },
    leftLeg: leftLegRig.hip,
    rightLeg: rightLegRig.hip,
    leftArm: leftArmRig.shoulder,
    rightArm: rightArmRig.shoulder,
    basketGroup,
    cartonMesh: cartonGroup,
    pose,
    dispose: () => {
      for (const g of ownedGeometries) g.dispose();
      for (const m of ownedMaterials) m.dispose();
    },
  };
}

/**
 * Shared frame-rate independent articulated character animation solver.
 * Drives walk stride, knee/elbow flexion, torso counter-twist, idle breathing,
 * basket carrying, two-handed carton carrying, and checkout/shelving gestures.
 */
export function updateArticulatedPose(
  vis: CharacterVisual,
  dt: number,
  isMoving: boolean,
  action: CharacterMotionAction,
  highDetail: boolean,
  reducedMotion = false
): void {
  const pose = vis.pose;
  const rig = vis.rig;

  const targetSpeed = isMoving ? 1 : 0;
  const speedRate = isMoving ? 14 : 10;
  const speedMix = dt > 0 ? 1 - Math.exp(-dt * speedRate) : 1;
  pose.speedBlend += (targetSpeed - pose.speedBlend) * speedMix;
  if (pose.speedBlend < 0.005) pose.speedBlend = 0;

  const isWorkAction = action === 'checkout_work' || action === 'shelving_work';
  const actionMix = dt > 0 ? 1 - Math.exp(-dt * 10) : 1;
  pose.actionBlend += ((isWorkAction ? 1 : 0) - pose.actionBlend) * actionMix;

  if (dt > 0 && !reducedMotion) {
    pose.breathPhase = (pose.breathPhase + dt * 2.1) % (Math.PI * 200);
    pose.workCycle = (pose.workCycle + dt * (action === 'checkout_work' ? 5.2 : 3.8)) % (Math.PI * 200);
  }

  const s = reducedMotion ? pose.speedBlend * 0.35 : pose.speedBlend;
  const phase = pose.curWalkPhase;
  const strideSin = Math.sin(phase);
  const strideCos = Math.cos(phase);

  // 1. Pelvis vertical bounce + idle breathing settle
  const idleBreath = reducedMotion ? 0 : Math.sin(pose.breathPhase);
  const walkBob = reducedMotion ? 0 : Math.abs(strideSin) * 0.030 * s;
  rig.pelvisGroup.position.y = 0.83 + walkBob + idleBreath * 0.004 * (1 - s);

  // 2. Torso pitch, counter-rotation & subtle breathing tilt
  rig.torsoPivot.rotation.x = 0.055 * s + idleBreath * 0.012 * (1 - s);
  rig.torsoPivot.rotation.y = reducedMotion ? 0 : strideCos * 0.075 * s;

  // 3. Head counter-stabilization (keeps gaze forward while torso rotates) + subtle idle glance
  if (highDetail && !reducedMotion) {
    rig.headPivot.rotation.y =
      -strideCos * 0.04 * s +
      Math.sin(pose.breathPhase * 0.45) * 0.045 * (1 - s);
    rig.headPivot.rotation.x =
      isWorkAction ? 0.10 * pose.actionBlend : -0.02 * s + idleBreath * 0.015 * (1 - s);
  } else {
    rig.headPivot.rotation.y = 0;
    rig.headPivot.rotation.x = isWorkAction ? 0.06 * pose.actionBlend : 0;
  }

  // 4. Leg stride & realistic knee flexion (knee bends backward: +rotation.x)
  const hipAmp = 0.50 * s;
  const leftHipX = strideSin * hipAmp;
  const rightHipX = -strideSin * hipAmp;
  rig.leftHip.rotation.x = leftHipX;
  rig.rightHip.rotation.x = rightHipX;

  // Knee bends smoothly on backswing & pass-through, straightens near heel strike
  const leftKneeBend = Math.max(0, -Math.sin(phase - 0.45)) * 0.62 * s;
  const rightKneeBend = Math.max(0, Math.sin(phase - 0.45)) * 0.62 * s;
  rig.leftKnee.rotation.x = leftKneeBend;
  rig.rightKnee.rotation.x = rightKneeBend;

  // Ankle compensation keeps shoes nearly flat to the floor
  rig.leftAnkle.rotation.x = -leftHipX * 0.35 - leftKneeBend * 0.35;
  rig.rightAnkle.rotation.x = -rightHipX * 0.35 - rightKneeBend * 0.35;

  // 5. Arms, Elbows & Action Poses
  const carryingCarton = action === 'carry_carton';
  const carryingBasket = action === 'carry_basket';
  vis.cartonMesh.visible = carryingCarton;
  vis.basketGroup.visible = carryingBasket;

  if (carryingCarton) {
    rig.leftShoulder.rotation.set(-0.48, 0.16, 0.05);
    rig.rightShoulder.rotation.set(-0.48, -0.16, -0.05);
    rig.leftElbow.rotation.set(-1.12, 0, 0);
    rig.rightElbow.rotation.set(-1.12, 0, 0);
    return;
  }

  // Base opposite arm swing
  const armSwing = 0.44 * s;
  let lShX = -strideSin * armSwing;
  let lElbX = -0.16 - Math.max(0, strideSin) * 0.28 * s;
  let lShZ = 0.055;

  let rShX = strideSin * armSwing;
  let rElbX = -0.16 - Math.max(0, -strideSin) * 0.28 * s;
  let rShZ = -0.055;

  if (carryingBasket) {
    rShX = -0.18 + strideSin * 0.08 * s;
    rShZ = -0.16;
    rElbX = -0.82;
  } else if (action === 'checkout_work') {
    const scanWave = reducedMotion ? 0 : Math.sin(pose.workCycle);
    rShX = -0.52 + scanWave * 0.14 * pose.actionBlend;
    rElbX = -0.78 + (reducedMotion ? 0 : Math.cos(pose.workCycle) * 0.18 * pose.actionBlend);
    lShX = -0.34;
    lElbX = -0.62;
  } else if (action === 'shelving_work') {
    const reachWave = reducedMotion ? 0 : Math.sin(pose.workCycle);
    lShX = -0.68 + reachWave * 0.18 * pose.actionBlend;
    lElbX = -0.52 - Math.max(0, reachWave) * 0.22 * pose.actionBlend;
    rShX = -0.62 - reachWave * 0.18 * pose.actionBlend;
    rElbX = -0.52 - Math.max(0, -reachWave) * 0.22 * pose.actionBlend;
  }

  rig.leftShoulder.rotation.set(lShX, 0, lShZ);
  rig.leftElbow.rotation.set(lElbX, 0, 0);
  rig.rightShoulder.rotation.set(rShX, 0, rShZ);
  rig.rightElbow.rotation.set(rElbX, 0, 0);
}
