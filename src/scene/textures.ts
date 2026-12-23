import * as THREE from 'three';
import { CATEGORIES, PRODUCTS } from '../game/catalog';
import type { ProductId } from '../game/types';

export interface MicroPixelSurfaceMaps {
  woodColor: THREE.DataTexture;
  woodNormal: THREE.DataTexture;
  woodRoughness: THREE.DataTexture;
  steelColor: THREE.DataTexture;
  steelNormal: THREE.DataTexture;
  steelRoughness: THREE.DataTexture;
  fabricColor: THREE.DataTexture;
  fabricNormal: THREE.DataTexture;
  cardboardColor: THREE.DataTexture;
  cardboardNormal: THREE.DataTexture;
  terracottaColor: THREE.DataTexture;
  terracottaNormal: THREE.DataTexture;
  foliageColor: THREE.DataTexture;
  foliageNormal: THREE.DataTexture;
  barkColor: THREE.DataTexture;
  barkNormal: THREE.DataTexture;
  creamTileColor: THREE.DataTexture;
  creamTileNormal: THREE.DataTexture;
}

export interface ProceduralTextureSet {
  floorColor: THREE.DataTexture;
  floorNormal: THREE.DataTexture;
  floorRoughness: THREE.DataTexture;
  floorBump: THREE.DataTexture;
  storageFloorColor: THREE.DataTexture;
  storageFloorNormal: THREE.DataTexture;
  storageFloorRoughness: THREE.DataTexture;
  sidewalkColor: THREE.DataTexture;
  sidewalkNormal: THREE.DataTexture;
  sidewalkRoughness: THREE.DataTexture;
  roadColor: THREE.DataTexture;
  roadNormal: THREE.DataTexture;
  roadRoughness: THREE.DataTexture;
  grassColor: THREE.DataTexture;
  grassNormal: THREE.DataTexture;
  wallColor: THREE.DataTexture;
  wallNormal: THREE.DataTexture;
  interiorWallColor: THREE.DataTexture;
  interiorWallNormal: THREE.DataTexture;
  awningColor: THREE.DataTexture;
  awningNormal: THREE.DataTexture;
  signColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  surfaces: MicroPixelSurfaceMaps;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function hash2D(ix: number, iy: number, seed = 17): number {
  let n =
    Math.imul(ix + 374761393, 668265263) ^
    Math.imul(iy + 1274126177, 2246822519) ^
    Math.imul(seed, 3266489917);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function quintic(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Seamless toroidal value noise wrapping cleanly across periodX × periodY */
function periodicNoise(
  u: number,
  v: number,
  periodX: number,
  periodY: number,
  seed: number
): number {
  const fx = u * periodX;
  const fy = v * periodY;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = quintic(fx - x0);
  const ty = quintic(fy - y0);

  const wx0 = ((x0 % periodX) + periodX) % periodX;
  const wy0 = ((y0 % periodY) + periodY) % periodY;
  const wx1 = (wx0 + 1) % periodX;
  const wy1 = (wy0 + 1) % periodY;

  const n00 = hash2D(wx0, wy0, seed);
  const n10 = hash2D(wx1, wy0, seed);
  const n01 = hash2D(wx0, wy1, seed);
  const n11 = hash2D(wx1, wy1, seed);

  const nx0 = n00 + (n10 - n00) * tx;
  const nx1 = n01 + (n11 - n01) * tx;
  return nx0 + (nx1 - nx0) * ty;
}

/** Seamless tileable multi-octave fractional Brownian motion (0..1) */
function periodicFbm(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = basePeriodX;
  let py = basePeriodY;
  for (let i = 0; i < octaves; i++) {
    sum += periodicNoise(u, v, px, py, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / Math.max(norm, 1e-5);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const v = parseInt(clean, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function configureDataTexture(
  data: Uint8Array,
  width: number,
  height: number,
  isColor: boolean,
  wrapS: THREE.Wrapping,
  wrapT: THREE.Wrapping,
  maxAnisotropy: number
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates seamless organic Albedo + Tangent-Space Sobel Normal + Roughness DataTextures
 * from a continuous heightfield sampler using smooth linear/trilinear filtering.
 */
function buildSmoothPbrTriplet(options: {
  size: number;
  wrapS: THREE.Wrapping;
  wrapT: THREE.Wrapping;
  normalStrength: number;
  maxAnisotropy: number;
  sampler: (u: number, v: number, x: number, y: number) => {
    r: number;
    g: number;
    b: number;
    height: number;
    roughness: number;
  };
}): {
  color: THREE.DataTexture;
  normal: THREE.DataTexture;
  roughness: THREE.DataTexture;
  heightBytes: Uint8Array;
} {
  const { size, wrapS, wrapT, normalStrength, maxAnisotropy, sampler } = options;
  const total = size * size;
  const heights = new Float32Array(total);
  const colorData = new Uint8Array(total * 4);
  const roughData = new Uint8Array(total * 4);
  const normalData = new Uint8Array(total * 4);
  const heightBytes = new Uint8Array(total * 4);

  const inv = 1 / size;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) * inv;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) * inv;
      const idx = y * size + x;
      const p = sampler(u, v, x, y);
      heights[idx] = p.height;

      const off = idx * 4;
      // Subtle ambient occlusion darkening in recessed grooves/joints
      const ao = 0.90 + 0.11 * p.height;
      colorData[off] = clampByte(p.r * ao);
      colorData[off + 1] = clampByte(p.g * ao);
      colorData[off + 2] = clampByte(p.b * ao);
      colorData[off + 3] = 255;

      const rb = clampByte(p.roughness * 255);
      roughData[off] = rb;
      roughData[off + 1] = rb;
      roughData[off + 2] = rb;
      roughData[off + 3] = 255;

      const hb = clampByte(p.height * 255);
      heightBytes[off] = hb;
      heightBytes[off + 1] = hb;
      heightBytes[off + 2] = hb;
      heightBytes[off + 3] = 255;
    }
  }

  const sampleH = (sx: number, sy: number): number => {
    const cx =
      wrapS === THREE.RepeatWrapping
        ? ((sx % size) + size) % size
        : Math.max(0, Math.min(size - 1, sx));
    const cy =
      wrapT === THREE.RepeatWrapping
        ? ((sy % size) + size) % size
        : Math.max(0, Math.min(size - 1, sy));
    return heights[cy * size + cx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;
      const nx = -dx;
      const ny = dy;
      const nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);

      const off = (y * size + x) * 4;
      normalData[off] = clampByte(((nx / len) * 0.5 + 0.5) * 255);
      normalData[off + 1] = clampByte(((ny / len) * 0.5 + 0.5) * 255);
      normalData[off + 2] = clampByte(((nz / len) * 0.5 + 0.5) * 255);
      normalData[off + 3] = 255;
    }
  }

  return {
    color: configureDataTexture(colorData, size, size, true, wrapS, wrapT, maxAnisotropy),
    normal: configureDataTexture(normalData, size, size, false, wrapS, wrapT, maxAnisotropy),
    roughness: configureDataTexture(roughData, size, size, false, wrapS, wrapT, maxAnisotropy),
    heightBytes,
  };
}

export function createProceduralTextures(
  maxAnisotropy: number,
  storeName = 'Corner Market'
): ProceduralTextureSet {
  const allTextures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    allTextures.push(t);
    return t;
  };

  // 1. Retail Floor (256x256): Honed warm travertine stone alternating with warm oak parquet
  const floorTriplet = buildSmoothPbrTriplet({
    size: 256,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 0.85,
    maxAnisotropy,
    sampler: (u, v) => {
      const cells = 4; // 2x2 repeating pairs in a 2-unit UV repeat
      const fu = u * cells;
      const fv = v * cells;
      const cx = Math.floor(fu);
      const cy = Math.floor(fv);
      const lx = fu - cx;
      const ly = fv - cy;
      const isWood = (cx + cy) % 2 === 1;

      const edgeDist = Math.min(lx, 1 - lx, ly, 1 - ly);
      const joint = 1 - smoothstep(0.012, 0.036, edgeDist);
      const tileTone = (hash2D(cx, cy, 101) - 0.5) * 10;

      if (isWood) {
        // Warm honey-oak herringbone strip cluster (4 strips per tile)
        const horizontal = cy % 2 === 0;
        const pAcross = horizontal ? ly : lx;
        const pAlong = horizontal ? lx : ly;
        const stripIdx = Math.floor(pAcross * 4);
        const stripLocal = pAcross * 4 - stripIdx;
        const stripEdge = Math.min(stripLocal, 1 - stripLocal);
        const stripSeam = 1 - smoothstep(0.02, 0.06, stripEdge);

        const warp = periodicFbm(u, v, 4, 4, 3, 211) * 0.65;
        const grain = 0.5 + 0.5 * Math.sin((pAlong * 18 + stripIdx * 3.1 + warp * 5.2) * Math.PI);
        const fine = periodicFbm(u * 2, v * 2, 8, 8, 3, 223);
        const sTone = (hash2D(cx * 5 + stripIdx, cy * 7, 229) - 0.5) * 14;

        let r = 204 + sTone + tileTone * 0.5 + (grain - 0.5) * 14 + (fine - 0.5) * 10;
        let g = 169 + sTone * 0.85 + tileTone * 0.4 + (grain - 0.5) * 12 + (fine - 0.5) * 8;
        let b = 123 + sTone * 0.65 + tileTone * 0.3 + (grain - 0.5) * 9 + (fine - 0.5) * 6;
        let height = 0.72 + fine * 0.14 + (grain - 0.5) * 0.05;
        let roughness = 0.48 + (1 - fine) * 0.14;

        const groove = Math.max(joint, stripSeam * 0.65);
        r = r * (1 - groove * 0.28) + 150 * (groove * 0.28);
        g = g * (1 - groove * 0.28) + 132 * (groove * 0.28);
        b = b * (1 - groove * 0.28) + 108 * (groove * 0.28);
        height -= groove * 0.38;
        roughness = roughness * (1 - groove) + 0.84 * groove;
        return { r, g, b, height, roughness };
      } else {
        // Honed warm cream travertine marble with delicate veins & mineral flecking
        const veinField = periodicFbm(u + periodicFbm(u, v, 3, 3, 2, 131) * 0.12, v, 4, 4, 4, 137);
        const vein = Math.pow(Math.abs(Math.sin((veinField * 5.0 + u * 2.0 + v * 1.0) * Math.PI)), 10);
        const cloud = periodicFbm(u, v, 6, 6, 3, 149);
        const fleck = periodicFbm(u, v, 24, 24, 2, 151);

        let r = 238 + tileTone * 0.7 + (cloud - 0.5) * 14 - vein * 14 + (fleck - 0.5) * 6;
        let g = 231 + tileTone * 0.65 + (cloud - 0.5) * 12 - vein * 13 + (fleck - 0.5) * 6;
        let b = 216 + tileTone * 0.55 + (cloud - 0.5) * 11 - vein * 12 + (fleck - 0.5) * 5;
        let height = 0.76 + (cloud - 0.5) * 0.09 - vein * 0.04;
        let roughness = 0.38 + cloud * 0.16 + vein * 0.08;

        r = r * (1 - joint * 0.32) + 178 * (joint * 0.32);
        g = g * (1 - joint * 0.32) + 170 * (joint * 0.32);
        b = b * (1 - joint * 0.32) + 156 * (joint * 0.32);
        height -= joint * 0.42;
        roughness = roughness * (1 - joint) + 0.86 * joint;
        return { r, g, b, height, roughness };
      }
    },
  });
  track(floorTriplet.color);
  track(floorTriplet.normal);
  track(floorTriplet.roughness);
  const floorBump = track(
    configureDataTexture(
      floorTriplet.heightBytes,
      256,
      256,
      false,
      THREE.RepeatWrapping,
      THREE.RepeatWrapping,
      maxAnisotropy
    )
  );

  // 2. Storage Floor (256x256): Troweled architectural sealed concrete with subtle brass/amber edge accent
  const storageTriplet = buildSmoothPbrTriplet({
    size: 256,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 0.75,
    maxAnisotropy,
    sampler: (u, v) => {
      const mottle = periodicFbm(u, v, 5, 5, 4, 307);
      const aggregate = periodicFbm(u, v, 24, 24, 2, 313);
      const fu = (u * 2) % 1;
      const fv = (v * 2) % 1;
      const seam = 1 - smoothstep(0.008, 0.022, Math.min(fu, 1 - fu, fv, 1 - fv));

      const base = 188 + (mottle - 0.5) * 24 + (aggregate - 0.5) * 14;
      let r = base + 3;
      let g = base;
      let b = base - 5;
      let height = 0.66 + (mottle - 0.5) * 0.14 + (aggregate - 0.5) * 0.06;
      let roughness = 0.64 + (1 - mottle) * 0.18;

      r -= seam * 28;
      g -= seam * 27;
      b -= seam * 24;
      height -= seam * 0.34;
      roughness = Math.min(0.92, roughness + seam * 0.14);
      return { r, g, b, height, roughness };
    },
  });
  track(storageTriplet.color);
  track(storageTriplet.normal);
  track(storageTriplet.roughness);

  // 3. Exterior Wall (256x256): Warm Mediterranean lime stucco + timber chair rail + cream wainscoting
  const wallTriplet = buildSmoothPbrTriplet({
    size: 256,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    normalStrength: 1.2,
    maxAnisotropy,
    sampler: (u, v) => {
      const plaster = periodicFbm(u, v, 6, 6, 4, 401);
      const fine = periodicFbm(u, v, 20, 20, 2, 409);

      // Lower fluted wainscoting (v > 0.68 in top-down canvas coordinates)
      if (v > 0.68 && v < 0.725) {
        // Molded timber chair rail
        const profile = Math.sin(((v - 0.68) / 0.045) * Math.PI);
        const wGrain = periodicFbm(u, v, 4, 16, 2, 419);
        return {
          r: 138 + profile * 28 + (wGrain - 0.5) * 14,
          g: 108 + profile * 24 + (wGrain - 0.5) * 12,
          b: 76 + profile * 18 + (wGrain - 0.5) * 10,
          height: 0.74 + profile * 0.24,
          roughness: 0.58 + (1 - profile) * 0.12,
        };
      }
      if (v >= 0.725) {
        const flute = (u * 12) % 1;
        const groove = 1 - smoothstep(0.06, 0.16, Math.min(flute, 1 - flute));
        const baseTint = v > 0.92 ? -18 : 0; // dark architectural base kick
        const r = 231 + (plaster - 0.5) * 10 - groove * 16 + baseTint;
        const g = 224 + (plaster - 0.5) * 9 - groove * 15 + baseTint;
        const b = 210 + (plaster - 0.5) * 8 - groove * 14 + baseTint;
        return {
          r: v > 0.92 ? 96 + (fine - 0.5) * 8 : r,
          g: v > 0.92 ? 92 + (fine - 0.5) * 8 : g,
          b: v > 0.92 ? 84 + (fine - 0.5) * 7 : b,
          height: 0.68 - groove * 0.26,
          roughness: v > 0.92 ? 0.56 : 0.72 + groove * 0.12,
        };
      }

      // Upper troweled warm lime stucco with soft top cornice shadow
      const cornice = v < 0.08 ? (0.08 - v) / 0.08 : 0;
      const r = 243 + (plaster - 0.5) * 18 + (fine - 0.5) * 8 - cornice * 24;
      const g = 237 + (plaster - 0.5) * 16 + (fine - 0.5) * 8 - cornice * 22;
      const b = 224 + (plaster - 0.5) * 14 + (fine - 0.5) * 7 - cornice * 20;
      return {
        r,
        g,
        b,
        height: 0.58 + (plaster - 0.5) * 0.24 + (fine - 0.5) * 0.12,
        roughness: 0.80 + (1 - plaster) * 0.10,
      };
    },
  });
  track(wallTriplet.color);
  track(wallTriplet.normal);
  track(wallTriplet.roughness);

  // 4. Interior Wall (128x128): Chalky warm ivory plaster + deep forest-slate baseboard & bevel cap
  const interiorWallTriplet = buildSmoothPbrTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    normalStrength: 0.6,
    maxAnisotropy,
    sampler: (u, v) => {
      const flow = periodicFbm(u, v, 4, 4, 3, 503);
      if (v > 0.87) {
        const cap = v < 0.895 ? 1 : 0;
        return {
          r: 44 + cap * 18 + (flow - 0.5) * 6,
          g: 58 + cap * 18 + (flow - 0.5) * 6,
          b: 54 + cap * 16 + (flow - 0.5) * 6,
          height: 0.82 + cap * 0.14,
          roughness: 0.48,
        };
      }
      if (v < 0.05) {
        return {
          r: 230 + (flow - 0.5) * 6,
          g: 224 + (flow - 0.5) * 6,
          b: 213 + (flow - 0.5) * 6,
          height: 0.88,
          roughness: 0.72,
        };
      }
      return {
        r: 247 + (flow - 0.5) * 10,
        g: 243 + (flow - 0.5) * 9,
        b: 234 + (flow - 0.5) * 8,
        height: 0.62 + (flow - 0.5) * 0.12,
        roughness: 0.82,
      };
    },
  });
  track(interiorWallTriplet.color);
  track(interiorWallTriplet.normal);
  track(interiorWallTriplet.roughness);

  // 5. Sidewalk Ashlar Paving (256x256): Warm honed limestone pavers with soft mortar bevels
  const sidewalkTriplet = buildSmoothPbrTriplet({
    size: 256,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 1.1,
    maxAnisotropy,
    sampler: (u, v) => {
      const rows = 4;
      const row = Math.floor(v * rows);
      const stagger = (row % 2) * 0.5;
      const fu = (u * 2 + stagger) % 1;
      const fv = (v * rows) % 1;
      const col = Math.floor(u * 2 + stagger);

      const seamU = 1 - smoothstep(0.012, 0.032, Math.min(fu, 1 - fu));
      const seamV = 1 - smoothstep(0.018, 0.048, Math.min(fv, 1 - fv));
      const joint = Math.max(seamU, seamV);

      const blockTone = (hash2D(col, row, 607) - 0.5) * 16;
      const grain = periodicFbm(u, v, 8, 8, 4, 613);
      const speck = periodicFbm(u, v, 24, 24, 2, 619);

      let r = 216 + blockTone + (grain - 0.5) * 16 + (speck - 0.5) * 8;
      let g = 210 + blockTone * 0.94 + (grain - 0.5) * 15 + (speck - 0.5) * 8;
      let b = 197 + blockTone * 0.86 + (grain - 0.5) * 14 + (speck - 0.5) * 7;
      let height = 0.78 + (grain - 0.5) * 0.12;
      let roughness = 0.78 + (1 - grain) * 0.12;

      r = r * (1 - joint * 0.34) + 148 * (joint * 0.34);
      g = g * (1 - joint * 0.34) + 143 * (joint * 0.34);
      b = b * (1 - joint * 0.34) + 132 * (joint * 0.34);
      height -= joint * 0.44;
      roughness = Math.min(0.95, roughness + joint * 0.1);
      return { r, g, b, height, roughness };
    },
  });
  track(sidewalkTriplet.color);
  track(sidewalkTriplet.normal);
  track(sidewalkTriplet.roughness);

  // 6. Road Asphalt (256x256): Mineral aggregate + subtle tire-track darkening + cream lane dashes
  const roadTriplet = buildSmoothPbrTriplet({
    size: 256,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    normalStrength: 1.3,
    maxAnisotropy,
    sampler: (u, v) => {
      const fine = periodicFbm(u, v, 32, 32, 3, 701);
      const broad = periodicFbm(u, v, 6, 6, 3, 709);
      const tireTrack =
        Math.exp(-Math.pow((v - 0.32) / 0.12, 2)) + Math.exp(-Math.pow((v - 0.68) / 0.12, 2));
      const isDash = Math.abs(v - 0.5) < 0.022 && u > 0.18 && u < 0.72;
      const paintWear = isDash ? Math.max(0.75, 0.92 + (fine - 0.5) * 0.25) : 0;

      const base = 76 + (broad - 0.5) * 14 + (fine - 0.5) * 18 - tireTrack * 9;
      let r = base;
      let g = base + 2;
      let b = base + 6;
      let height = 0.48 + (fine - 0.5) * 0.24;
      let roughness = 0.80 + (1 - broad) * 0.12 - tireTrack * 0.05;

      if (isDash) {
        r = r * (1 - paintWear) + 234 * paintWear;
        g = g * (1 - paintWear) + 224 * paintWear;
        b = b * (1 - paintWear) + 194 * paintWear;
        height = 0.66;
        roughness = 0.74;
      }
      return { r, g, b, height, roughness };
    },
  });
  track(roadTriplet.color);
  track(roadTriplet.normal);
  track(roadTriplet.roughness);

  // 7. Boulevard Meadow Turf (256x256): Soft sage/olive grass mottling replacing flat green ground
  const grassTriplet = buildSmoothPbrTriplet({
    size: 256,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 0.8,
    maxAnisotropy,
    sampler: (u, v) => {
      const patch = periodicFbm(u, v, 5, 5, 4, 809);
      const blade = periodicFbm(u, v, 24, 24, 2, 811);
      const clover = smoothstep(0.68, 0.84, periodicFbm(u, v, 7, 7, 2, 821));

      return {
        r: 138 + (patch - 0.5) * 28 + (blade - 0.5) * 16 + clover * 16,
        g: 158 + (patch - 0.5) * 24 + (blade - 0.5) * 18 + clover * 10,
        b: 118 + (patch - 0.5) * 18 + (blade - 0.5) * 12 + clover * 4,
        height: 0.44 + (blade - 0.5) * 0.36 + (patch - 0.5) * 0.14,
        roughness: 0.94,
      };
    },
  });
  track(grassTriplet.color);
  track(grassTriplet.normal);
  track(grassTriplet.roughness);

  // 8. Woven Striped Storefront Awning (256x256): Forest green & warm cream canvas
  const awningTriplet = buildSmoothPbrTriplet({
    size: 256,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    normalStrength: 0.7,
    maxAnisotropy,
    sampler: (u, v) => {
      const stripePos = (u * 8) % 2;
      const isGreen = stripePos < 1.0;
      const warp = 0.5 + 0.5 * Math.sin(u * 256 * 0.85);
      const weft = 0.5 + 0.5 * Math.sin(v * 256 * 0.85);
      const weave = (warp + weft) * 0.5;
      const edgeBand = v > 0.90 ? 1 : 0;

      const baseR = edgeBand ? 196 : isGreen ? 24 : 244;
      const baseG = edgeBand ? 150 : isGreen ? 60 : 238;
      const baseB = edgeBand ? 61 : isGreen ? 52 : 226;

      return {
        r: baseR + (weave - 0.5) * 12 - (v > 0.84 ? 14 : 0),
        g: baseG + (weave - 0.5) * 12 - (v > 0.84 ? 14 : 0),
        b: baseB + (weave - 0.5) * 10 - (v > 0.84 ? 12 : 0),
        height: 0.52 + weave * 0.22 - (edgeBand ? 0.08 : 0),
        roughness: 0.84,
      };
    },
  });
  track(awningTriplet.color);
  track(awningTriplet.normal);
  track(awningTriplet.roughness);

  // 9. Storefront Fascia Sign (1024x256, LinearFilter): Lacquered botanical forest + brass frame + gold serif
  const [signCanvas, sgctx] = makeCanvas(1024, 256);
  sgctx.imageSmoothingEnabled = true;
  sgctx.imageSmoothingQuality = 'high';
  const signBg = sgctx.createLinearGradient(0, 0, 0, 256);
  signBg.addColorStop(0, '#1D473D');
  signBg.addColorStop(0.55, '#183C34');
  signBg.addColorStop(1, '#112B25');
  sgctx.fillStyle = signBg;
  sgctx.fillRect(0, 0, 1024, 256);

  // Subtle architectural sheen highlight across upper lacquer
  const sheenGrad = sgctx.createRadialGradient(512, -20, 40, 512, 128, 560);
  sheenGrad.addColorStop(0, 'rgba(255, 248, 228, 0.14)');
  sheenGrad.addColorStop(1, 'rgba(255, 248, 228, 0)');
  sgctx.fillStyle = sheenGrad;
  sgctx.fillRect(0, 0, 1024, 256);

  // Double-bevel brushed brass border
  sgctx.strokeStyle = '#C4963D';
  sgctx.lineWidth = 8;
  sgctx.strokeRect(18, 18, 988, 220);
  sgctx.strokeStyle = '#E8C87A';
  sgctx.lineWidth = 2.5;
  sgctx.strokeRect(30, 30, 964, 196);

  // Corner brass rosette pins
  sgctx.fillStyle = '#E8C87A';
  for (const rx of [44, 980]) {
    for (const ry of [44, 212]) {
      sgctx.beginPath();
      sgctx.arc(rx, ry, 5, 0, Math.PI * 2);
      sgctx.fill();
    }
  }

  // Crisp gold-leaf serif typography
  sgctx.fillStyle = '#FDFBF6';
  sgctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  sgctx.shadowBlur = 8;
  sgctx.shadowOffsetY = 3;
  sgctx.font = '600 84px Fraunces, Georgia, serif';
  sgctx.textAlign = 'center';
  sgctx.textBaseline = 'middle';
  sgctx.fillText(storeName.toUpperCase(), 512, 132, 880);
  sgctx.shadowColor = 'transparent';

  const signColor = track(new THREE.CanvasTexture(signCanvas));
  signColor.colorSpace = THREE.SRGBColorSpace;
  signColor.magFilter = THREE.LinearFilter;
  signColor.minFilter = THREE.LinearMipmapLinearFilter;
  signColor.anisotropy = Math.max(1, maxAnisotropy);

  // 10. Soft radial contact shadow disc
  const [shadCanvas, shctx] = makeCanvas(128, 128);
  const grad = shctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(20, 26, 30, 0.44)');
  grad.addColorStop(0.55, 'rgba(20, 26, 30, 0.16)');
  grad.addColorStop(1, 'rgba(20, 26, 30, 0)');
  shctx.fillStyle = grad;
  shctx.fillRect(0, 0, 128, 128);
  const contactShadow = track(new THREE.CanvasTexture(shadCanvas));

  // 11. Shared Natural Surface Maps for Fixtures, Props, Characters, Trees
  const wood = buildSmoothPbrTriplet({
    size: 256,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 0.95,
    maxAnisotropy,
    sampler: (u, v) => {
      const plankRow = Math.floor(v * 6);
      const pv = (v * 6) % 1;
      const seam = 1 - smoothstep(0.015, 0.045, Math.min(pv, 1 - pv));
      const warp = periodicFbm(u, v, 3, 6, 3, 907) * 0.85;
      const rings = 0.5 + 0.5 * Math.sin((v * 26 + warp * 4.5 + plankRow * 1.7) * Math.PI);
      const fine = periodicFbm(u, v, 16, 4, 2, 911);
      const tone = (hash2D(plankRow, 3, 919) - 0.5) * 14;

      let r = 196 + tone + (rings - 0.5) * 18 + (fine - 0.5) * 10;
      let g = 152 + tone * 0.85 + (rings - 0.5) * 15 + (fine - 0.5) * 8;
      let b = 98 + tone * 0.65 + (rings - 0.5) * 11 + (fine - 0.5) * 6;
      return {
        r: r - seam * 30,
        g: g - seam * 24,
        b: b - seam * 16,
        height: 0.66 + rings * 0.14 - seam * 0.34,
        roughness: seam > 0.4 ? 0.84 : 0.48 + (1 - rings) * 0.18,
      };
    },
  });
  track(wood.color);
  track(wood.normal);
  track(wood.roughness);

  const steel = buildSmoothPbrTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 0.65,
    maxAnisotropy,
    sampler: (u, v) => {
      const brush = periodicFbm(u, v, 2, 48, 2, 929);
      const sheen = periodicFbm(u, v, 4, 4, 2, 937);
      const base = 216 + (brush - 0.5) * 14 + (sheen - 0.5) * 8;
      return {
        r: base,
        g: base + 3,
        b: base + 7,
        height: 0.54 + brush * 0.22,
        roughness: 0.24 + (1 - brush) * 0.12,
      };
    },
  });
  track(steel.color);
  track(steel.normal);
  track(steel.roughness);

  const fabric = buildSmoothPbrTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 0.75,
    maxAnisotropy,
    sampler: (u, v) => {
      const wx = 0.5 + 0.5 * Math.sin(u * 128 * 1.1);
      const wy = 0.5 + 0.5 * Math.sin(v * 128 * 1.1);
      const n = periodicFbm(u, v, 8, 8, 2, 941);
      const s = 238 + (wx * wy - 0.25) * 14 + (n - 0.5) * 8;
      return { r: s, g: s, b: s, height: 0.52 + wx * wy * 0.25, roughness: 0.86 };
    },
  });
  track(fabric.color);
  track(fabric.normal);
  track(fabric.roughness);

  const cardboard = buildSmoothPbrTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 0.8,
    maxAnisotropy,
    sampler: (u, v) => {
      const fiber = periodicFbm(u, v, 12, 12, 3, 947);
      const flute = 0.5 + 0.5 * Math.sin(v * 128 * 0.45);
      const isTape = Math.abs(u - 0.5) < 0.065;
      if (isTape) {
        return {
          r: 222 + (fiber - 0.5) * 10,
          g: 196 + (fiber - 0.5) * 10,
          b: 148 + (fiber - 0.5) * 8,
          height: 0.84,
          roughness: 0.44,
        };
      }
      return {
        r: 186 + (fiber - 0.5) * 16 + (flute - 0.5) * 8,
        g: 146 + (fiber - 0.5) * 14 + (flute - 0.5) * 7,
        b: 100 + (fiber - 0.5) * 12 + (flute - 0.5) * 5,
        height: 0.54 + (flute - 0.5) * 0.16,
        roughness: 0.86,
      };
    },
  });
  track(cardboard.color);
  track(cardboard.normal);
  track(cardboard.roughness);

  const terracotta = buildSmoothPbrTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 0.9,
    maxAnisotropy,
    sampler: (u, v) => {
      const clay = periodicFbm(u, v, 8, 8, 3, 953);
      const wheel = 0.5 + 0.5 * Math.sin(v * 128 * 0.5);
      return {
        r: 188 + (clay - 0.5) * 20 + (wheel - 0.5) * 8,
        g: 112 + (clay - 0.5) * 16 + (wheel - 0.5) * 6,
        b: 82 + (clay - 0.5) * 12 + (wheel - 0.5) * 4,
        height: 0.56 + (clay - 0.5) * 0.18 + (wheel - 0.5) * 0.1,
        roughness: 0.82,
      };
    },
  });
  track(terracotta.color);
  track(terracotta.normal);
  track(terracotta.roughness);

  const foliage = buildSmoothPbrTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 1.4,
    maxAnisotropy,
    sampler: (u, v) => {
      const cluster = periodicFbm(u, v, 10, 10, 4, 967);
      const micro = periodicFbm(u, v, 24, 24, 2, 971);
      return {
        r: 162 + (cluster - 0.5) * 42 + (micro - 0.5) * 22,
        g: 192 + (cluster - 0.5) * 38 + (micro - 0.5) * 24,
        b: 148 + (cluster - 0.5) * 30 + (micro - 0.5) * 16,
        height: 0.35 + cluster * 0.55 + micro * 0.1,
        roughness: 0.72,
      };
    },
  });
  track(foliage.color);
  track(foliage.normal);
  track(foliage.roughness);

  const bark = buildSmoothPbrTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 1.5,
    maxAnisotropy,
    sampler: (u, v) => {
      const furrow = periodicFbm(u, v, 12, 3, 4, 977);
      const ridge = 0.5 + 0.5 * Math.sin((u * 14 + furrow * 2.2) * Math.PI);
      return {
        r: 96 + (ridge - 0.5) * 24 + (furrow - 0.5) * 16,
        g: 74 + (ridge - 0.5) * 18 + (furrow - 0.5) * 14,
        b: 54 + (ridge - 0.5) * 14 + (furrow - 0.5) * 10,
        height: 0.30 + ridge * 0.52 + furrow * 0.18,
        roughness: 0.92,
      };
    },
  });
  track(bark.color);
  track(bark.normal);
  track(bark.roughness);

  const creamTile = buildSmoothPbrTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 0.65,
    maxAnisotropy,
    sampler: (u, v) => {
      const grain = periodicFbm(u, v, 8, 8, 3, 983);
      return {
        r: 242 + (grain - 0.5) * 10,
        g: 236 + (grain - 0.5) * 9,
        b: 224 + (grain - 0.5) * 8,
        height: 0.68 + (grain - 0.5) * 0.1,
        roughness: 0.44,
      };
    },
  });
  track(creamTile.color);
  track(creamTile.normal);
  track(creamTile.roughness);

  return {
    floorColor: floorTriplet.color,
    floorNormal: floorTriplet.normal,
    floorRoughness: floorTriplet.roughness,
    floorBump,
    storageFloorColor: storageTriplet.color,
    storageFloorNormal: storageTriplet.normal,
    storageFloorRoughness: storageTriplet.roughness,
    sidewalkColor: sidewalkTriplet.color,
    sidewalkNormal: sidewalkTriplet.normal,
    sidewalkRoughness: sidewalkTriplet.roughness,
    roadColor: roadTriplet.color,
    roadNormal: roadTriplet.normal,
    roadRoughness: roadTriplet.roughness,
    grassColor: grassTriplet.color,
    grassNormal: grassTriplet.normal,
    wallColor: wallTriplet.color,
    wallNormal: wallTriplet.normal,
    interiorWallColor: interiorWallTriplet.color,
    interiorWallNormal: interiorWallTriplet.normal,
    awningColor: awningTriplet.color,
    awningNormal: awningTriplet.normal,
    signColor,
    contactShadow,
    surfaces: {
      woodColor: wood.color,
      woodNormal: wood.normal,
      woodRoughness: wood.roughness,
      steelColor: steel.color,
      steelNormal: steel.normal,
      steelRoughness: steel.roughness,
      fabricColor: fabric.color,
      fabricNormal: fabric.normal,
      cardboardColor: cardboard.color,
      cardboardNormal: cardboard.normal,
      terracottaColor: terracotta.color,
      terracottaNormal: terracotta.normal,
      foliageColor: foliage.color,
      foliageNormal: foliage.normal,
      barkColor: bark.color,
      barkNormal: bark.normal,
      creamTileColor: creamTile.color,
      creamTileNormal: creamTile.normal,
    },
    dispose: () => {
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}

/**
 * Bounded LRU (max 64 textures) offscreen 256x128 smooth vector packaging label cache
 * for the 179-SKU catalog. Disposes evicted textures cleanly.
 */
export class ProductLabelCache {
  private readonly maxEntries = 64;
  private readonly cache = new Map<ProductId, THREE.MeshStandardMaterial>();
  private readonly sharedNormal: THREE.DataTexture | null;

  constructor(sharedNormal?: THREE.DataTexture) {
    this.sharedNormal = sharedNormal ?? null;
  }

  public getMaterial(skuId: ProductId, simpleFlat = false): THREE.MeshStandardMaterial {
    const existing = this.cache.get(skuId);
    if (existing) {
      this.cache.delete(skuId);
      this.cache.set(skuId, existing);
      return existing;
    }

    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        const oldMat = this.cache.get(oldestKey);
        oldMat?.map?.dispose();
        oldMat?.dispose();
        this.cache.delete(oldestKey);
      }
    }

    const prod = PRODUCTS[skuId];
    const cat = prod ? CATEGORIES[prod.categoryId] : undefined;
    const accent = prod?.accentHex ?? '#183C34';
    const secondary = prod?.secondaryHex ?? '#FDFBF6';

    if (simpleFlat) {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(accent),
        normalMap: this.sharedNormal,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughness: 0.56,
        metalness: 0.06,
      });
      this.cache.set(skuId, mat);
      return mat;
    }

    const [canvas, ctx] = makeCanvas(256, 128);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Smooth matte/foil packaging base gradient
    const bg = ctx.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, secondary);
    bg.addColorStop(1, '#EFE8DA');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);

    // Subtle tonal brand band top & bottom
    const [ar, ag, ab] = hexToRgb(accent);
    const band = ctx.createLinearGradient(0, 0, 256, 44);
    band.addColorStop(0, accent);
    band.addColorStop(1, `rgba(${Math.max(0, ar - 18)},${Math.max(0, ag - 18)},${Math.max(0, ab - 18)},1)`);
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, 256, 44);
    ctx.fillRect(0, 108, 256, 20);

    // Subtle hairline gold trim rule
    ctx.fillStyle = 'rgba(232, 200, 122, 0.72)';
    ctx.fillRect(0, 42, 256, 2.5);
    ctx.fillRect(0, 106, 256, 2);

    // Clean central cream paper label card
    ctx.fillStyle = '#FDFBF6';
    ctx.strokeStyle = 'rgba(24, 32, 38, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(14, 51, 228, 49, 5);
    ctx.fill();
    ctx.stroke();

    // High-contrast typography
    ctx.fillStyle = '#182026';
    ctx.font = '700 20px "Plus Jakarta Sans", -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelText = (prod?.name ?? skuId).slice(0, 16);
    ctx.fillText(labelText, 128, 69, 212);

    ctx.fillStyle = '#64727D';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText((cat?.shortName ?? 'GOODS').toUpperCase(), 24, 89, 140);

    // Crisp vector barcode
    ctx.fillStyle = '#182026';
    const bars = [2, 1, 2, 1, 1, 3, 1, 2, 1, 2, 1];
    let bx = 186;
    for (let i = 0; i < bars.length; i++) {
      if (i % 2 === 0) ctx.fillRect(bx, 82, bars[i] * 2, 12);
      bx += bars[i] * 2 + 1.5;
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      normalMap: this.sharedNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: prod?.storageClass === 'secure' ? 0.32 : 0.50,
      metalness: prod?.storageClass === 'secure' ? 0.36 : 0.06,
    });
    this.cache.set(skuId, mat);
    return mat;
  }

  public dispose(): void {
    for (const mat of this.cache.values()) {
      mat.map?.dispose();
      mat.dispose();
    }
    this.cache.clear();
  }
}
