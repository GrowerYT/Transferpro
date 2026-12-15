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

function hash2D(x: number, y: number, seed = 17): number {
  let n = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(seed, 3266489917);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const v = parseInt(clean, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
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
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates seamless tileable Albedo + Tangent-Space Sobel Normal + Roughness DataTextures
 * from a micro-voxel pixel heightfield so every tiny 3D pixel bevel catches scene light.
 */
function buildMicroPixelTriplet(options: {
  size: number;
  wrapS: THREE.Wrapping;
  wrapT: THREE.Wrapping;
  normalStrength: number;
  maxAnisotropy: number;
  pixelSampler: (x: number, y: number) => {
    r: number;
    g: number;
    b: number;
    height: number; // 0..1
    roughness: number; // 0..1
  };
}): {
  color: THREE.DataTexture;
  normal: THREE.DataTexture;
  roughness: THREE.DataTexture;
  heightBytes: Uint8Array;
} {
  const { size, wrapS, wrapT, normalStrength, maxAnisotropy, pixelSampler } = options;
  const total = size * size;
  const heights = new Float32Array(total);
  const colorData = new Uint8Array(total * 4);
  const roughData = new Uint8Array(total * 4);
  const normalData = new Uint8Array(total * 4);
  const heightBytes = new Uint8Array(total * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = pixelSampler(x, y);
      heights[idx] = p.height;

      const off = idx * 4;
      // Subtle ambient cavity darkening inside recessed micro-pixel grooves
      const ao = 0.86 + 0.16 * p.height;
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
    const cx = wrapS === THREE.RepeatWrapping ? ((sx % size) + size) % size : Math.max(0, Math.min(size - 1, sx));
    const cy = wrapT === THREE.RepeatWrapping ? ((sy % size) + size) % size : Math.max(0, Math.min(size - 1, sy));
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

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * normalStrength;
      let ny = -dy * normalStrength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const off = (y * size + x) * 4;
      normalData[off] = clampByte((nx * 0.5 + 0.5) * 255);
      normalData[off + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      normalData[off + 2] = clampByte((nz * 0.5 + 0.5) * 255);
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
  storeName = 'SUNLIT MARKET'
): ProceduralTextureSet {
  const allTextures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    allTextures.push(t);
    return t;
  };

  // 1. Retail Floor: Micro-pixel honey-oak parquet & warm stone checkerboard (128x128, 4px micro-cells)
  const floorTriplet = buildMicroPixelTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 3.4,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const qx = x < 64 ? 0 : 1;
      const qy = y < 64 ? 0 : 1;
      const isDarkQuad = (qx ^ qy) === 0;
      const lx = x % 64;
      const ly = y % 64;

      // Grout border around each 64x64 slab
      if (lx < 2 || ly < 2) {
        return { r: 124, g: 102, b: 74, height: 0.22, roughness: 0.92 };
      }

      // Within each slab: 16x4 micro-parquet wood/stone sub-bricks with 1px bevel edge
      const subW = 16;
      const subH = 8;
      const row = Math.floor(ly / subH);
      const sx = (lx + (row % 2) * 8) % subW;
      const sy = ly % subH;
      const colId = Math.floor((lx + (row % 2) * 8) / subW);
      const cellRnd = hash2D(colId + qx * 7, row + qy * 7, 101);
      const microGrain = hash2D(x >> 1, y >> 1, 203);

      const isSeam = sx === 0 || sy === 0;
      const isBevelTop = sx === 1 || sy === 1;
      const isBevelBot = sx === subW - 1 || sy === subH - 1;

      const base = isDarkQuad ? [204, 178, 140] : [220, 198, 164];
      const delta = (cellRnd - 0.5) * 20 + (microGrain - 0.5) * 12;

      let height = 0.72 + cellRnd * 0.14 + microGrain * 0.08;
      let rough = 0.62 + (1 - cellRnd) * 0.14;
      if (isSeam) {
        height = 0.34;
        rough = 0.88;
      } else if (isBevelTop) {
        height += 0.10;
        rough -= 0.06;
      } else if (isBevelBot) {
        height -= 0.09;
      }

      return {
        r: base[0] + delta,
        g: base[1] + delta * 0.85,
        b: base[2] + delta * 0.65,
        height: Math.max(0, Math.min(1, height)),
        roughness: Math.max(0.35, Math.min(0.95, rough)),
      };
    },
  });
  const floorBump = track(
    configureDataTexture(
      floorTriplet.heightBytes,
      128,
      128,
      false,
      THREE.RepeatWrapping,
      THREE.RepeatWrapping,
      maxAnisotropy
    )
  );
  track(floorTriplet.color);
  track(floorTriplet.normal);
  track(floorTriplet.roughness);

  // 1b. Storage Room Floor: Micro-pixel industrial sealed concrete + amber safety border
  const storageTriplet = buildMicroPixelTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 3.2,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const px = x >> 1;
      const py = y >> 1;
      const n = hash2D(px, py, 307);
      const speck = hash2D(x >> 2, y >> 2, 311);
      const isJoint = x < 2 || y < 2 || (x >= 63 && x <= 64) || (y >= 63 && y <= 64);
      const isSafetyBand = y >= 118 && y <= 125 && ((x >> 3) % 2 === 0);

      if (isJoint) {
        return { r: 84, g: 94, b: 108, height: 0.20, roughness: 0.94 };
      }
      if (isSafetyBand) {
        const bevel = y === 118 || y === 125 ? -0.1 : 0.1;
        return {
          r: 217 + n * 16,
          g: 132 + n * 12,
          b: 28,
          height: 0.78 + bevel,
          roughness: 0.56,
        };
      }
      const shade = 148 + (n - 0.5) * 18 + (speck - 0.5) * 14;
      return {
        r: shade - 4,
        g: shade + 3,
        b: shade + 12,
        height: 0.58 + n * 0.22 + speck * 0.12,
        roughness: 0.74 + (1 - n) * 0.16,
      };
    },
  });
  track(storageTriplet.color);
  track(storageTriplet.normal);
  track(storageTriplet.roughness);

  // 2. Sidewalk: Micro-pixel slate cobblestones (128x128)
  const sidewalkTriplet = buildMicroPixelTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 3.8,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const cellSize = 32;
      const row = Math.floor(y / cellSize);
      const sx = (x + (row % 2) * 16) % cellSize;
      const sy = y % cellSize;
      const cx = Math.floor((x + (row % 2) * 16) / cellSize);
      const tone = hash2D(cx, row, 401);
      const grain = hash2D(x >> 2, y >> 2, 409);

      const isGrout = sx < 2 || sy < 2;
      const isEdgeBevel = sx === 2 || sy === 2 || sx === cellSize - 1 || sy === cellSize - 1;
      if (isGrout) {
        return { r: 144, g: 142, b: 134, height: 0.18, roughness: 0.95 };
      }
      const base = 186 + (tone - 0.5) * 18 + (grain - 0.5) * 14;
      return {
        r: base + 4,
        g: base + 2,
        b: base - 4,
        height: isEdgeBevel ? 0.55 : 0.78 + grain * 0.16,
        roughness: 0.76 + (1 - grain) * 0.18,
      };
    },
  });
  track(sidewalkTriplet.color);
  track(sidewalkTriplet.normal);
  track(sidewalkTriplet.roughness);

  // 3. Road Asphalt: Micro-pebbled dark aggregate + stepped yellow lane dash
  const roadTriplet = buildMicroPixelTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 2.8,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const px = x >> 1;
      const py = y >> 1;
      const n = hash2D(px, py, 503);
      const isLine = y >= 60 && y <= 67 && ((x >= 12 && x <= 52) || (x >= 76 && x <= 116));
      if (isLine) {
        return {
          r: 235 + n * 12,
          g: 196 + n * 10,
          b: 78,
          height: 0.88 + n * 0.08,
          roughness: 0.62,
        };
      }
      const base = 66 + (n - 0.5) * 24;
      return {
        r: base,
        g: base + 6,
        b: base + 14,
        height: 0.42 + n * 0.36,
        roughness: 0.82 + (1 - n) * 0.14,
      };
    },
  });
  track(roadTriplet.color);
  track(roadTriplet.normal);

  // 4. Exterior Wall: Micro-stucco plaster + vertical timber wainscoting slats
  const wallTriplet = buildMicroPixelTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    normalStrength: 3.1,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const px = x >> 1;
      const py = y >> 1;
      const n = hash2D(px, py, 601);
      // Lower wainscoting (y >= 92 in UV canvas top-down)
      if (y >= 92) {
        const slatX = x % 16;
        const isGroove = slatX < 2 || y < 95;
        if (y >= 88 && y <= 94) {
          return { r: 200, g: 180, b: 150, height: 0.90, roughness: 0.68 };
        }
        return isGroove
          ? { r: 184, g: 168, b: 146, height: 0.30, roughness: 0.88 }
          : { r: 226 + n * 10, g: 212 + n * 10, b: 190 + n * 8, height: 0.72 + n * 0.12, roughness: 0.74 };
      }
      if (y >= 87 && y < 92) {
        return { r: 196, g: 174, b: 142, height: 0.92, roughness: 0.65 };
      }
      const plaster = 242 + (n - 0.5) * 14;
      return {
        r: plaster,
        g: plaster - 5,
        b: plaster - 15,
        height: 0.58 + n * 0.24,
        roughness: 0.82,
      };
    },
  });
  track(wallTriplet.color);
  track(wallTriplet.normal);

  // 4b. Interior Wall: Crisp micro-textured drywall + slate baseboard molding
  const interiorWallTriplet = buildMicroPixelTriplet({
    size: 64,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    normalStrength: 2.6,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const n = hash2D(x >> 1, y >> 1, 701);
      if (y >= 56) {
        const isTopBead = y === 56;
        return {
          r: isTopBead ? 92 : 68 + n * 10,
          g: isTopBead ? 104 : 80 + n * 10,
          b: isTopBead ? 120 : 96 + n * 10,
          height: isTopBead ? 0.92 : 0.78 + n * 0.06,
          roughness: 0.62,
        };
      }
      if (y >= 53) {
        return { r: 204, g: 213, b: 225, height: 0.84, roughness: 0.7 };
      }
      const c = 234 + (n - 0.5) * 10;
      return { r: c, g: c - 4, b: c - 12, height: 0.55 + n * 0.18, roughness: 0.82 };
    },
  });
  track(interiorWallTriplet.color);
  track(interiorWallTriplet.normal);

  // 5. Boutique Striped Awning with micro-woven canvas ribs
  const awningTriplet = buildMicroPixelTriplet({
    size: 128,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    normalStrength: 2.8,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const stripe = Math.floor(x / 16) % 2 === 0;
      const weave = ((x >> 1) + (y >> 1)) % 2 === 0;
      const n = hash2D(x >> 1, y >> 1, 809);
      const isTrim = y >= 112;
      const base = stripe ? [27, 107, 89] : [248, 242, 230];
      const mod = (weave ? 6 : -6) + (isTrim ? -14 : 0) + (n - 0.5) * 8;
      return {
        r: base[0] + mod,
        g: base[1] + mod,
        b: base[2] + mod,
        height: (weave ? 0.78 : 0.52) + (isTrim ? 0.08 : 0),
        roughness: 0.80,
      };
    },
  });
  track(awningTriplet.color);
  track(awningTriplet.normal);

  // 6. Storefront Fascia Sign (pixel-crisp brass bevel frame + corner rivets)
  const [signCanvas, sgctx] = makeCanvas(512, 128);
  sgctx.fillStyle = '#183a34';
  sgctx.fillRect(0, 0, 512, 128);
  for (let x = 0; x < 512; x += 8) {
    for (let y = 0; y < 128; y += 8) {
      if (((x + y) >> 3) % 2 === 0) {
        sgctx.fillStyle = 'rgba(255,255,255,0.025)';
        sgctx.fillRect(x, y, 8, 8);
      }
    }
  }
  sgctx.strokeStyle = '#d4a853';
  sgctx.lineWidth = 6;
  sgctx.strokeRect(10, 10, 492, 108);
  sgctx.strokeStyle = '#f3d48c';
  sgctx.lineWidth = 2;
  sgctx.strokeRect(16, 16, 480, 96);
  // Corner micro rivets
  sgctx.fillStyle = '#f3d48c';
  for (const rx of [22, 484]) {
    for (const ry of [22, 100]) {
      sgctx.fillRect(rx, ry, 6, 6);
    }
  }
  sgctx.fillStyle = '#fbf7ee';
  sgctx.font = 'bold 44px Georgia, serif';
  sgctx.textAlign = 'center';
  sgctx.textBaseline = 'middle';
  sgctx.fillText(storeName.toUpperCase(), 256, 66);
  const signColor = track(new THREE.CanvasTexture(signCanvas));
  signColor.colorSpace = THREE.SRGBColorSpace;
  signColor.magFilter = THREE.NearestFilter;
  signColor.anisotropy = maxAnisotropy;

  // 7. Radial contact shadow disc
  const [shadCanvas, shctx] = makeCanvas(128, 128);
  const grad = shctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(18, 24, 34, 0.52)');
  grad.addColorStop(0.6, 'rgba(18, 24, 34, 0.20)');
  grad.addColorStop(1, 'rgba(18, 24, 34, 0)');
  shctx.fillStyle = grad;
  shctx.fillRect(0, 0, 128, 128);
  const contactShadow = track(new THREE.CanvasTexture(shadCanvas));

  // 8. Shared Micro-Voxel Surface Maps for Fixtures, Props, Characters, Trees
  const wood = buildMicroPixelTriplet({
    size: 64,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 3.0,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const plankRow = Math.floor(y / 8);
      const py = y % 8;
      const sx = (x + plankRow * 17) % 32;
      const n = hash2D(x >> 1, plankRow, 907);
      const grain = hash2D(x >> 2, y >> 1, 911);
      const seam = py === 0 || sx === 0;
      const d = (n - 0.5) * 18 + (grain - 0.5) * 14;
      return {
        r: 196 + d,
        g: 148 + d * 0.85,
        b: 92 + d * 0.65,
        height: seam ? 0.30 : 0.68 + grain * 0.24,
        roughness: seam ? 0.90 : 0.66 + (1 - grain) * 0.14,
      };
    },
  });
  track(wood.color);
  track(wood.normal);
  track(wood.roughness);

  const steel = buildMicroPixelTriplet({
    size: 64,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 2.2,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const streak = hash2D(x >> 3, y >> 1, 919);
      const isRivet = (x % 16 === 2 || x % 16 === 3) && (y % 16 === 2 || y % 16 === 3);
      const c = 216 + (streak - 0.5) * 16;
      return {
        r: isRivet ? 236 : c,
        g: isRivet ? 240 : c + 4,
        b: isRivet ? 246 : c + 10,
        height: isRivet ? 0.94 : 0.56 + streak * 0.18,
        roughness: isRivet ? 0.24 : 0.30 + (1 - streak) * 0.14,
      };
    },
  });
  track(steel.color);
  track(steel.normal);
  track(steel.roughness);

  const fabric = buildMicroPixelTriplet({
    size: 64,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 2.8,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const vx = (x >> 1) % 2;
      const vy = (y >> 1) % 2;
      const checker = (vx ^ vy) === 0;
      const n = hash2D(x >> 1, y >> 1, 929);
      const shade = 238 + (checker ? 8 : -10) + (n - 0.5) * 10;
      return {
        r: shade,
        g: shade,
        b: shade,
        height: checker ? 0.80 : 0.44,
        roughness: 0.84,
      };
    },
  });
  track(fabric.color);
  track(fabric.normal);
  track(fabric.roughness);

  const cardboard = buildMicroPixelTriplet({
    size: 64,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 3.1,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const flute = ((y >> 1) % 2) === 0;
      const n = hash2D(x >> 1, y >> 1, 937);
      const isTape = x >= 28 && x <= 35;
      if (isTape) {
        return {
          r: 222 + n * 10,
          g: 196 + n * 10,
          b: 146 + n * 8,
          height: 0.86,
          roughness: 0.46,
        };
      }
      const d = (flute ? 6 : -6) + (n - 0.5) * 14;
      return {
        r: 198 + d,
        g: 155 + d * 0.85,
        b: 100 + d * 0.7,
        height: flute ? 0.72 : 0.48 + n * 0.1,
        roughness: 0.88,
      };
    },
  });
  track(cardboard.color);
  track(cardboard.normal);
  track(cardboard.roughness);

  const terracotta = buildMicroPixelTriplet({
    size: 64,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 3.4,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const n = hash2D(x >> 1, y >> 1, 941);
      const pore = hash2D(x >> 2, y >> 2, 947) < 0.14;
      const d = (n - 0.5) * 18 - (pore ? 20 : 0);
      return {
        r: 188 + d,
        g: 102 + d * 0.6,
        b: 70 + d * 0.5,
        height: pore ? 0.25 : 0.68 + n * 0.22,
        roughness: 0.80,
      };
    },
  });
  track(terracotta.color);
  track(terracotta.normal);
  track(terracotta.roughness);

  const foliage = buildMicroPixelTriplet({
    size: 64,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 4.2,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const cx = x >> 2;
      const cy = y >> 2;
      const lx = x & 3;
      const ly = y & 3;
      const cluster = hash2D(cx, cy, 953);
      const isEdge = lx === 0 || ly === 0;
      const tone = (cluster - 0.5) * 28 + (isEdge ? -14 : 10);
      return {
        r: 72 + tone * 0.7,
        g: 142 + tone,
        b: 86 + tone * 0.6,
        height: isEdge ? 0.34 : 0.72 + cluster * 0.24,
        roughness: 0.78,
      };
    },
  });
  track(foliage.color);
  track(foliage.normal);
  track(foliage.roughness);

  const bark = buildMicroPixelTriplet({
    size: 64,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 4.0,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const col = x >> 2;
      const row = y >> 3;
      const n = hash2D(col, row, 967);
      const isFissure = (x & 3) === 0 || (n < 0.25 && (x & 3) === 1);
      const d = (n - 0.5) * 18 - (isFissure ? 26 : 0);
      return {
        r: 108 + d,
        g: 76 + d * 0.75,
        b: 54 + d * 0.55,
        height: isFissure ? 0.22 : 0.74 + n * 0.22,
        roughness: 0.92,
      };
    },
  });
  track(bark.color);
  track(bark.normal);
  track(bark.roughness);

  const creamTile = buildMicroPixelTriplet({
    size: 64,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    normalStrength: 2.3,
    maxAnisotropy,
    pixelSampler: (x, y) => {
      const lx = x % 16;
      const ly = y % 16;
      const n = hash2D(x >> 2, y >> 2, 977);
      const seam = lx === 0 || ly === 0;
      const c = 242 + (n - 0.5) * 8 - (seam ? 16 : 0);
      return {
        r: c,
        g: c - 3,
        b: c - 9,
        height: seam ? 0.42 : 0.80 + n * 0.10,
        roughness: seam ? 0.72 : 0.42,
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
 * Bounded LRU (max 64 textures) offscreen 128x64 crisp pixel-detailed label texture cache
 * for the 179-SKU packaging archetypes. Disposes evicted textures cleanly.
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
    const accent = prod?.accentHex ?? '#1b6b59';
    const secondary = prod?.secondaryHex ?? '#fbf8f1';

    if (simpleFlat) {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(accent),
        normalMap: this.sharedNormal,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.62,
        metalness: 0.05,
      });
      this.cache.set(skuId, mat);
      return mat;
    }

    const [canvas, ctx] = makeCanvas(128, 64);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 0, 128, 64);

    // Subtle 4x4 micro-pixel checker texture behind packaging
    const [ar, ag, ab] = hexToRgb(accent);
    ctx.fillStyle = `rgba(${ar},${ag},${ab},0.08)`;
    for (let x = 0; x < 128; x += 8) {
      for (let y = 0; y < 64; y += 8) {
        if (((x + y) >> 3) % 2 === 0) ctx.fillRect(x, y, 4, 4);
      }
    }

    // Crisp brand band & pixel highlight/shadow bevel
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 128, 22);
    ctx.fillRect(0, 54, 128, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(0, 0, 128, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 20, 128, 2);
    ctx.fillRect(0, 62, 128, 2);

    // Crisp label badge + micro-barcode
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(8, 25, 112, 25);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(8, 25, 112, 2);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelText = (prod?.name ?? skuId).slice(0, 13).toUpperCase();
    ctx.fillText(labelText, 64, 34);
    ctx.fillStyle = '#64748b';
    ctx.font = '9px monospace';
    ctx.fillText(cat?.shortName.toUpperCase() ?? 'SKU', 54, 44);

    // Micro pixel barcode on lower right
    ctx.fillStyle = '#1e293b';
    for (let bx = 94; bx < 114; bx += 3) {
      ctx.fillRect(bx, 41, bx % 2 === 0 ? 2 : 1, 6);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      normalMap: this.sharedNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: prod?.storageClass === 'secure' ? 0.34 : 0.52,
      metalness: prod?.storageClass === 'secure' ? 0.35 : 0.06,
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
