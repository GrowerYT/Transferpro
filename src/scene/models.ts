import * as THREE from 'three';
import { FIXTURES, PRODUCTS } from '../game/catalog';
import { getRackUsedUnits } from '../game/inventory';
import type {
  GraphicsQuality,
  PackagingArchetypeId,
  PlacedFixture,
  ProductId,
} from '../game/types';
import { ProductLabelCache, type ProceduralTextureSet } from './textures';
import {
  buildArticulatedCharacterVisual,
  CharacterAssetBank,
  updateArticulatedPose,
  type CharacterMotionAction,
  type CharacterPoseState,
  type CharacterVisual,
} from './characterBuilder';

export {
  updateArticulatedPose,
  type CharacterMotionAction,
  type CharacterPoseState,
  type CharacterVisual,
};

export interface FixtureVisual {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  productMount: THREE.Group;
  rackCartonMeshes: THREE.Mesh[];
  beaconMat?: THREE.MeshStandardMaterial;
  selectionRing: THREE.Mesh;
  lastStockSignature: string;
  dispose: () => void;
}

export class SharedModelAssets {
  public readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  public readonly unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  public readonly unitSphere = new THREE.SphereGeometry(0.5, 12, 10);
  public readonly unitCone = new THREE.ConeGeometry(0.5, 1, 10);
  public readonly shadowDisc = new THREE.CircleGeometry(0.45, 18);
  public readonly labelCache: ProductLabelCache;
  public readonly fabricNormal: THREE.DataTexture;
  public readonly characterBank: CharacterAssetBank;

  public readonly steelMat: THREE.MeshStandardMaterial;
  public readonly darkMetalMat: THREE.MeshStandardMaterial;
  public readonly warmOakMat: THREE.MeshStandardMaterial;
  public readonly creamMetalMat: THREE.MeshStandardMaterial;
  public readonly whiteCabinetMat: THREE.MeshStandardMaterial;
  public readonly freezerBodyMat: THREE.MeshStandardMaterial;
  public readonly frostTrimMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.28,
    roughness: 0.3,
  });
  public readonly coolLedMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.48,
    roughness: 0.2,
  });
  public readonly posScreenMat = new THREE.MeshStandardMaterial({
    color: 0x99f6e4,
    emissive: 0x14b8a6,
    emissiveIntensity: 0.42,
    roughness: 0.22,
  });
  public readonly laserRedMat = new THREE.MeshStandardMaterial({
    color: 0xfca5a5,
    emissive: 0xef4444,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  public readonly chilledTrimMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.38,
    metalness: 0.3,
  });
  public readonly ambientTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.48,
    metalness: 0.25,
  });
  public readonly brassTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd4a853,
    roughness: 0.28,
    metalness: 0.82,
  });
  public readonly velvetMat: THREE.MeshStandardMaterial;
  public readonly glassMat: THREE.MeshPhysicalMaterial;
  public readonly frostGlassMat: THREE.MeshPhysicalMaterial;
  public readonly cardboardMat: THREE.MeshStandardMaterial;
  public readonly terracottaMat: THREE.MeshStandardMaterial;
  public readonly foliageMat: THREE.MeshStandardMaterial;
  public readonly foliageLightMat: THREE.MeshStandardMaterial;
  public readonly barkMat: THREE.MeshStandardMaterial;
  public readonly shadowMat: THREE.MeshBasicMaterial;
  public readonly doorWoodMat: THREE.MeshStandardMaterial;
  public readonly capWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.1,
  });
  public readonly vanBodyMat = new THREE.MeshStandardMaterial({
    color: 0xf8f6f0,
    roughness: 0.42,
    metalness: 0.15,
  });
  public readonly vanStripeMat = new THREE.MeshStandardMaterial({
    color: 0x1b6b59,
    roughness: 0.5,
  });
  public readonly vanTireMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    roughness: 0.88,
  });

  constructor(textures: ProceduralTextureSet, isLowQuality: boolean) {
    const s = textures.surfaces;
    this.fabricNormal = s.fabricNormal;
    this.labelCache = new ProductLabelCache(s.cardboardNormal);
    this.characterBank = new CharacterAssetBank(s.fabricNormal);

    this.steelMat = new THREE.MeshStandardMaterial({
      color: 0xe6edf4,
      map: s.steelColor,
      normalMap: s.steelNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: s.steelRoughness,
      roughness: 0.55,
      metalness: 0.68,
    });

    this.darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x2b3440,
      normalMap: s.steelNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.42,
      metalness: 0.62,
    });

    this.warmOakMat = new THREE.MeshStandardMaterial({
      color: 0xe8d5bc,
      map: s.woodColor,
      normalMap: s.woodNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: s.woodRoughness,
      roughness: 0.85,
      metalness: 0.04,
    });

    this.creamMetalMat = new THREE.MeshStandardMaterial({
      color: 0xfbf9f4,
      map: s.creamTileColor,
      normalMap: s.creamTileNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.44,
      metalness: 0.14,
    });

    this.whiteCabinetMat = new THREE.MeshStandardMaterial({
      color: 0xf0f4f8,
      normalMap: s.creamTileNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.35,
      metalness: 0.18,
    });

    this.freezerBodyMat = new THREE.MeshStandardMaterial({
      color: 0xdcebf7,
      normalMap: s.creamTileNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.32,
      metalness: 0.22,
    });

    this.velvetMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      normalMap: s.fabricNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.92,
      metalness: 0.02,
    });

    this.cardboardMat = new THREE.MeshStandardMaterial({
      color: 0xe8d5bc,
      map: s.cardboardColor,
      normalMap: s.cardboardNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.88,
      metalness: 0.0,
    });

    this.terracottaMat = new THREE.MeshStandardMaterial({
      color: 0xe6b4a0,
      map: s.terracottaColor,
      normalMap: s.terracottaNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.78,
      metalness: 0.04,
    });

    this.foliageMat = new THREE.MeshStandardMaterial({
      color: 0x9ad8a6,
      map: s.foliageColor,
      normalMap: s.foliageNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.82,
      metalness: 0.02,
    });

    this.foliageLightMat = new THREE.MeshStandardMaterial({
      color: 0xbef0c6,
      map: s.foliageColor,
      normalMap: s.foliageNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.78,
      metalness: 0.02,
    });

    this.barkMat = new THREE.MeshStandardMaterial({
      color: 0xd8c0ad,
      map: s.barkColor,
      normalMap: s.barkNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      metalness: 0.0,
    });

    this.doorWoodMat = new THREE.MeshStandardMaterial({
      color: 0xc29b6e,
      map: s.woodColor,
      normalMap: s.woodNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: s.woodRoughness,
      roughness: 0.76,
      metalness: 0.06,
    });

    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff4ff,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: isLowQuality ? 0.28 : 0.36,
      depthWrite: false,
      clearcoat: isLowQuality ? 0 : 0.85,
    });

    this.frostGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.24,
      metalness: 0.04,
      transparent: true,
      opacity: isLowQuality ? 0.34 : 0.44,
      depthWrite: false,
      clearcoat: isLowQuality ? 0 : 0.65,
    });

    this.shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.46,
    });
  }

  public dispose(): void {
    this.unitBox.dispose();
    this.unitCyl.dispose();
    this.unitSphere.dispose();
    this.unitCone.dispose();
    this.shadowDisc.dispose();
    this.labelCache.dispose();
    this.characterBank.dispose();
    this.steelMat.dispose();
    this.darkMetalMat.dispose();
    this.warmOakMat.dispose();
    this.creamMetalMat.dispose();
    this.whiteCabinetMat.dispose();
    this.freezerBodyMat.dispose();
    this.frostTrimMat.dispose();
    this.coolLedMat.dispose();
    this.posScreenMat.dispose();
    this.laserRedMat.dispose();
    this.chilledTrimMat.dispose();
    this.ambientTrimMat.dispose();
    this.brassTrimMat.dispose();
    this.velvetMat.dispose();
    this.glassMat.dispose();
    this.frostGlassMat.dispose();
    this.cardboardMat.dispose();
    this.terracottaMat.dispose();
    this.foliageMat.dispose();
    this.foliageLightMat.dispose();
    this.barkMat.dispose();
    this.shadowMat.dispose();
    this.doorWoodMat.dispose();
    this.capWhiteMat.dispose();
    this.vanBodyMat.dispose();
    this.vanStripeMat.dispose();
    this.vanTireMat.dispose();
  }
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  sx: number,
  sy: number,
  sz: number,
  px: number,
  py: number,
  pz: number,
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(px, py, pz);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * Builds one of the 14 reusable procedural 3D product packaging archetypes
 * (never flat solid-color cubes).
 */
function buildProductArchetypeProp(
  assets: SharedModelAssets,
  skuId: ProductId,
  archetype: PackagingArchetypeId,
  px: number,
  py: number,
  pz: number,
  simpleFlat: boolean
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(px, py, pz);
  const labelMat = assets.labelCache.getMaterial(skuId, simpleFlat);

  switch (archetype) {
    case 1: // snack_pouch (tapered foil pillow bag + crimped top)
      addPart(g, assets.unitBox, labelMat, 0.14, 0.19, 0.08, 0, 0.095, 0, false);
      addPart(g, assets.unitBox, assets.capWhiteMat, 0.145, 0.025, 0.04, 0, 0.195, 0, false);
      break;
    case 2: // tall_bottle (cylinder body + neck + cap)
      addPart(g, assets.unitCyl, labelMat, 0.10, 0.20, 0.10, 0, 0.10, 0, false);
      addPart(g, assets.unitCyl, assets.capWhiteMat, 0.045, 0.055, 0.045, 0, 0.22, 0, false);
      break;
    case 3: // can_pack (twin cans side-by-side + brushed aluminum rims + carrier ring)
      addPart(g, assets.unitCyl, labelMat, 0.075, 0.14, 0.075, -0.04, 0.07, 0, false);
      addPart(g, assets.unitCyl, labelMat, 0.075, 0.14, 0.075, 0.04, 0.07, 0, false);
      addPart(g, assets.unitCyl, assets.steelMat, 0.072, 0.012, 0.072, -0.04, 0.143, 0, false);
      addPart(g, assets.unitCyl, assets.steelMat, 0.072, 0.012, 0.072, 0.04, 0.143, 0, false);
      addPart(g, assets.unitBox, assets.steelMat, 0.14, 0.014, 0.058, 0, 0.145, 0, false);
      break;
    case 4: // dry_box (upright pantry/cereal carton + top tuck lid seam)
      addPart(g, assets.unitBox, labelMat, 0.16, 0.22, 0.09, 0, 0.11, 0, false);
      addPart(g, assets.unitBox, assets.capWhiteMat, 0.156, 0.012, 0.086, 0, 0.223, 0, false);
      break;
    case 5: // bakery_loaf (rounded artisan crust on paper tray)
      addPart(g, assets.unitBox, assets.cardboardMat, 0.20, 0.02, 0.13, 0, 0.01, 0, false);
      addPart(g, assets.unitSphere, labelMat, 0.18, 0.12, 0.11, 0, 0.07, 0, false);
      break;
    case 6: // produce_crate (slatted timber tray + corner posts + 3 fresh fruit spheres)
      addPart(g, assets.unitBox, assets.warmOakMat, 0.20, 0.055, 0.16, 0, 0.028, 0, false);
      addPart(g, assets.unitBox, assets.darkMetalMat, 0.204, 0.014, 0.164, 0, 0.054, 0, false);
      addPart(g, assets.unitSphere, labelMat, 0.075, 0.075, 0.075, -0.048, 0.078, -0.02, false);
      addPart(g, assets.unitSphere, labelMat, 0.075, 0.075, 0.075, 0.048, 0.078, -0.02, false);
      addPart(g, assets.unitSphere, labelMat, 0.075, 0.075, 0.075, 0, 0.085, 0.032, false);
      break;
    case 7: // dairy_carton (gable-top carton)
      addPart(g, assets.unitBox, labelMat, 0.11, 0.19, 0.11, 0, 0.095, 0, false);
      addPart(g, assets.unitCone, assets.capWhiteMat, 0.12, 0.06, 0.12, 0, 0.22, 0, false);
      break;
    case 8: // meat_tray (flat foam tray + wrapped top)
      addPart(g, assets.unitBox, assets.capWhiteMat, 0.20, 0.03, 0.15, 0, 0.015, 0, false);
      addPart(g, assets.unitBox, labelMat, 0.17, 0.045, 0.12, 0, 0.05, 0, false);
      break;
    case 9: // deli_clamshell (clear domed container)
      addPart(g, assets.unitBox, assets.darkMetalMat, 0.18, 0.035, 0.14, 0, 0.018, 0, false);
      addPart(g, assets.unitBox, labelMat, 0.15, 0.045, 0.11, 0, 0.055, 0, false);
      addPart(g, assets.unitBox, assets.glassMat, 0.18, 0.055, 0.14, 0, 0.065, 0, false);
      break;
    case 10: // frozen_tub (insulated cylindrical tub + frost lid + inner seal)
      addPart(g, assets.unitCyl, labelMat, 0.15, 0.14, 0.15, 0, 0.07, 0, false);
      addPart(g, assets.unitCyl, assets.frostTrimMat, 0.16, 0.024, 0.16, 0, 0.148, 0, false);
      addPart(g, assets.unitCyl, assets.capWhiteMat, 0.13, 0.01, 0.13, 0, 0.162, 0, false);
      break;
    case 11: // care_bottle (pump/detergent jug)
      addPart(g, assets.unitBox, labelMat, 0.13, 0.20, 0.09, 0, 0.10, 0, false);
      addPart(g, assets.unitCyl, assets.capWhiteMat, 0.04, 0.05, 0.04, 0.02, 0.22, 0, false);
      break;
    case 12: // pet_bag (tall gusseted kibble sack)
      addPart(g, assets.unitBox, labelMat, 0.17, 0.24, 0.11, 0, 0.12, 0, false);
      addPart(g, assets.unitBox, assets.cardboardMat, 0.175, 0.025, 0.07, 0, 0.245, 0, false);
      break;
    case 14: // luxury_case (velvet presentation box + gold accent)
      addPart(g, assets.unitBox, assets.velvetMat, 0.17, 0.09, 0.14, 0, 0.045, 0, false);
      addPart(g, assets.unitBox, assets.brassTrimMat, 0.175, 0.018, 0.145, 0, 0.092, 0, false);
      addPart(g, assets.unitBox, labelMat, 0.11, 0.035, 0.09, 0, 0.11, 0, false);
      break;
    case 13:
    default: // retail_box (windowed consumer box + top lid rim)
      addPart(g, assets.unitBox, labelMat, 0.19, 0.18, 0.14, 0, 0.09, 0, false);
      addPart(g, assets.unitBox, assets.darkMetalMat, 0.13, 0.08, 0.01, 0, 0.10, 0.072, false);
      addPart(g, assets.unitBox, assets.capWhiteMat, 0.192, 0.014, 0.142, 0, 0.184, 0, false);
      break;
  }

  return g;
}

export function buildFixtureVisual(
  fixture: PlacedFixture,
  assets: SharedModelAssets,
  castShadow: boolean
): FixtureVisual {
  const def = FIXTURES[fixture.type];
  const group = new THREE.Group();
  const productMount = new THREE.Group();
  const rackCartonMeshes: THREE.Mesh[] = [];
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  let beaconMat: THREE.MeshStandardMaterial | undefined;

  // Selection highlight ring
  const ringGeo = new THREE.RingGeometry(
    Math.max(def.width, def.depth) * 0.48,
    Math.max(def.width, def.depth) * 0.56,
    24
  );
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x1b6b59,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  ownedGeometries.push(ringGeo);
  ownedMaterials.push(ringMat);

  const selectionRing = new THREE.Mesh(ringGeo, ringMat);
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.035;
  selectionRing.visible = false;
  group.add(selectionRing);

  const w = def.width;
  const d = def.depth;

  // Soft floor contact grounding shadow beneath every fixture
  const floorContact = new THREE.Mesh(assets.shadowDisc, assets.shadowMat);
  floorContact.rotation.x = -Math.PI / 2;
  floorContact.position.y = 0.004;
  floorContact.scale.set(w * 1.18, d * 1.18, 1);
  group.add(floorContact);

  // Raycast hit volume
  const hitHeight = fixture.type === 'plant' ? 1.5 : fixture.type === 'checkout' ? 1.15 : 1.75;
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  ownedMaterials.push(hitMat);
  const hitMesh = new THREE.Mesh(assets.unitBox, hitMat);
  hitMesh.scale.set(w * 0.96, hitHeight, d * 0.96);
  hitMesh.position.set(0, hitHeight / 2, 0);
  hitMesh.userData = { entityKind: 'fixture', fixtureId: fixture.id };
  group.add(hitMesh);

  if (fixture.type === 'shelf') {
    // Structural Gondola Shelf: kickplate, leveling end feet, slotted upright posts, back panel, 3 decks + price rails + canopy
    addPart(group, assets.unitBox, assets.darkMetalMat, w - 0.1, 0.14, d - 0.14, 0, 0.07, 0, castShadow);
    for (const fx of [-w * 0.44, w * 0.44]) {
      addPart(group, assets.unitBox, assets.darkMetalMat, 0.07, 0.05, d * 0.84, fx, 0.025, 0.03, false);
    }
    addPart(group, assets.unitBox, assets.creamMetalMat, w - 0.14, 1.48, 0.06, 0, 0.84, -d * 0.34, castShadow);
    for (const px of [-w * 0.45, 0, w * 0.45]) {
      addPart(group, assets.unitBox, assets.darkMetalMat, 0.06, 1.56, 0.08, px, 0.82, -d * 0.33, castShadow);
      addPart(group, assets.unitBox, assets.steelMat, 0.075, 0.03, 0.095, px, 1.61, -d * 0.33, false);
    }
    for (const sy of [0.34, 0.78, 1.22]) {
      addPart(group, assets.unitBox, assets.creamMetalMat, w - 0.12, 0.045, d * 0.74, 0, sy, 0.05, castShadow);
      addPart(group, assets.unitBox, assets.darkMetalMat, w - 0.12, 0.03, 0.02, 0, sy - 0.005, d * 0.42, false);
      // Stepped pixel price-tag tabs on each shelf rail
      for (const tx of [-w * 0.28, 0, w * 0.28]) {
        addPart(group, assets.unitBox, assets.capWhiteMat, 0.14, 0.028, 0.024, tx, sy - 0.004, d * 0.425, false);
      }
    }
    addPart(group, assets.unitBox, assets.warmOakMat, w - 0.08, 0.08, d * 0.82, 0, 1.60, 0.04, castShadow);
    addPart(group, assets.unitBox, assets.brassTrimMat, w - 0.1, 0.016, 0.024, 0, 1.60, d * 0.44, false);
    group.add(productMount);
  } else if (fixture.type === 'cooler') {
    addPart(group, assets.unitBox, assets.darkMetalMat, w - 0.08, 0.22, d - 0.1, 0, 0.11, 0, castShadow);
    addPart(group, assets.unitBox, assets.whiteCabinetMat, w - 0.1, 1.56, 0.09, 0, 1.0, -d * 0.39, castShadow);
    addPart(group, assets.unitBox, assets.darkMetalMat, w - 0.26, 1.38, 0.02, 0, 0.96, -d * 0.33, false);
    addPart(group, assets.unitBox, assets.whiteCabinetMat, 0.09, 1.56, d - 0.12, -w * 0.45, 1.0, 0, castShadow);
    addPart(group, assets.unitBox, assets.whiteCabinetMat, 0.09, 1.56, d - 0.12, w * 0.45, 1.0, 0, castShadow);
    addPart(group, assets.unitBox, assets.whiteCabinetMat, w - 0.08, 0.18, d - 0.08, 0, 1.72, 0, castShadow);
    addPart(group, assets.unitBox, assets.coolLedMat, w - 0.24, 0.04, 0.1, 0, 1.60, 0.16, false);
    addPart(group, assets.unitBox, assets.chilledTrimMat, w - 0.1, 0.07, 0.04, 0, 1.72, d * 0.45, false);
    for (const sy of [0.36, 0.78, 1.20]) {
      addPart(group, assets.unitBox, assets.steelMat, w - 0.26, 0.03, d * 0.68, 0, sy, 0.0, false);
      addPart(group, assets.unitBox, assets.capWhiteMat, w - 0.26, 0.018, 0.02, 0, sy, d * 0.34, false);
    }
    addPart(group, assets.unitBox, assets.glassMat, w - 0.24, 1.38, 0.025, 0, 0.94, d * 0.42, false);
    addPart(group, assets.unitBox, assets.steelMat, 0.04, 1.38, 0.04, 0, 0.94, d * 0.43, false);
    // Double glass door vertical handles
    addPart(group, assets.unitBox, assets.steelMat, 0.025, 0.42, 0.035, -0.06, 0.94, d * 0.455, false);
    addPart(group, assets.unitBox, assets.steelMat, 0.025, 0.42, 0.035, 0.06, 0.94, d * 0.455, false);
    group.add(productMount);
  } else if (fixture.type === 'freezer') {
    addPart(group, assets.unitBox, assets.darkMetalMat, w - 0.08, 0.24, d - 0.1, 0, 0.12, 0, castShadow);
    addPart(group, assets.unitBox, assets.freezerBodyMat, w - 0.1, 1.54, 0.10, 0, 1.0, -d * 0.39, castShadow);
    addPart(group, assets.unitBox, assets.darkMetalMat, w - 0.26, 1.36, 0.02, 0, 0.96, -d * 0.32, false);
    addPart(group, assets.unitBox, assets.freezerBodyMat, 0.10, 1.54, d - 0.12, -w * 0.45, 1.0, 0, castShadow);
    addPart(group, assets.unitBox, assets.freezerBodyMat, 0.10, 1.54, d - 0.12, w * 0.45, 1.0, 0, castShadow);
    addPart(group, assets.unitBox, assets.darkMetalMat, w - 0.06, 0.18, d - 0.08, 0, 1.72, 0, castShadow);
    addPart(group, assets.unitBox, assets.frostTrimMat, w - 0.12, 0.065, 0.04, 0, 1.72, d * 0.45, false);
    for (const sy of [0.38, 0.80, 1.22]) {
      addPart(group, assets.unitBox, assets.steelMat, w - 0.26, 0.035, d * 0.66, 0, sy, 0.0, false);
      addPart(group, assets.unitBox, assets.frostTrimMat, w - 0.26, 0.016, 0.02, 0, sy, d * 0.33, false);
    }
    addPart(group, assets.unitBox, assets.frostGlassMat, w - 0.24, 1.36, 0.03, 0, 0.95, d * 0.42, false);
    addPart(group, assets.unitBox, assets.darkMetalMat, 0.05, 1.36, 0.04, 0, 0.95, d * 0.43, false);
    addPart(group, assets.unitBox, assets.steelMat, 0.026, 0.44, 0.04, -0.065, 0.95, d * 0.455, false);
    addPart(group, assets.unitBox, assets.steelMat, 0.026, 0.44, 0.04, 0.065, 0.95, d * 0.455, false);
    group.add(productMount);
  } else if (fixture.type === 'bakery_case') {
    addPart(group, assets.unitBox, assets.darkMetalMat, w - 0.08, 0.09, d - 0.12, 0, 0.045, 0, castShadow);
    addPart(group, assets.unitBox, assets.warmOakMat, w - 0.1, 0.64, d - 0.14, 0, 0.40, 0, castShadow);
    addPart(group, assets.unitBox, assets.creamMetalMat, w - 0.16, 0.05, d - 0.18, 0, 0.74, 0, castShadow);
    addPart(group, assets.unitBox, assets.warmOakMat, w - 0.24, 0.04, d * 0.42, 0, 1.08, -0.10, castShadow);
    // Brass vertical corner frames + rear service steel ledge
    for (const bx of [-w * 0.42, w * 0.42]) {
      addPart(group, assets.unitBox, assets.brassTrimMat, 0.03, 0.60, 0.03, bx, 1.04, -d * 0.34, false);
    }
    addPart(group, assets.unitBox, assets.steelMat, w - 0.14, 0.03, 0.12, 0, 0.75, -d * 0.36, false);
    const glassFront = addPart(group, assets.unitBox, assets.glassMat, w - 0.16, 0.62, 0.025, 0, 1.04, 0.32, false);
    glassFront.rotation.x = -0.22;
    addPart(group, assets.unitBox, assets.glassMat, w - 0.16, 0.025, d * 0.66, 0, 1.34, -0.04, false);
    group.add(productMount);
  } else if (fixture.type === 'secure_cabinet') {
    addPart(group, assets.unitBox, assets.darkMetalMat, w - 0.08, 0.52, d - 0.12, 0, 0.26, 0, castShadow);
    addPart(group, assets.unitBox, assets.velvetMat, w - 0.18, 0.05, d - 0.20, 0, 0.54, 0, castShadow);
    for (const px of [-w * 0.44, w * 0.44]) {
      for (const pz of [-d * 0.4, d * 0.4]) {
        addPart(group, assets.unitBox, assets.darkMetalMat, 0.05, 1.18, 0.05, px, 1.10, pz, castShadow);
      }
    }
    addPart(group, assets.unitBox, assets.darkMetalMat, w - 0.08, 0.12, d - 0.10, 0, 1.72, 0, castShadow);
    addPart(group, assets.unitBox, assets.brassTrimMat, w - 0.10, 0.035, d - 0.08, 0, 1.65, 0, false);
    addPart(group, assets.unitBox, assets.velvetMat, w - 0.22, 0.035, d * 0.62, 0, 1.06, 0, false);
    addPart(group, assets.unitBox, assets.glassMat, w - 0.18, 1.12, 0.02, 0, 1.10, d * 0.41, false);
    addPart(group, assets.unitBox, assets.glassMat, w - 0.18, 1.12, 0.02, 0, 1.10, -d * 0.41, false);
    addPart(group, assets.unitBox, assets.brassTrimMat, 0.05, 0.08, 0.03, 0.06, 1.05, d * 0.42, false);
    group.add(productMount);
  } else if (fixture.type === 'checkout') {
    addPart(group, assets.unitBox, assets.creamMetalMat, w - 0.1, 0.86, d - 0.14, 0, 0.43, 0, castShadow);
    addPart(group, assets.unitBox, assets.darkMetalMat, w * 0.58, 0.05, d * 0.62, -0.30, 0.88, 0.02, castShadow);
    // Stepped micro-voxel conveyor belt slats
    for (let bx = -0.78; bx <= 0.18; bx += 0.16) {
      addPart(group, assets.unitBox, assets.steelMat, 0.05, 0.014, d * 0.54, bx, 0.91, 0.02, false);
    }
    addPart(group, assets.unitBox, assets.steelMat, w * 0.34, 0.05, d * 0.68, 0.55, 0.88, 0, castShadow);
    addPart(group, assets.unitCyl, assets.darkMetalMat, 0.06, 0.36, 0.06, 0.42, 1.05, -0.18, castShadow);
    const screen = addPart(group, assets.unitBox, assets.darkMetalMat, 0.36, 0.24, 0.05, 0.42, 1.24, -0.16, castShadow);
    screen.rotation.x = 0.25;
    const screenFace = addPart(group, assets.unitBox, assets.posScreenMat, 0.30, 0.18, 0.015, 0.42, 1.24, -0.132, false);
    screenFace.rotation.x = 0.25;
    // Barcode scanner + laser strip
    addPart(group, assets.unitBox, assets.darkMetalMat, 0.16, 0.02, 0.22, 0.28, 0.905, 0.05, false);
    addPart(group, assets.unitBox, assets.laserRedMat, 0.09, 0.01, 0.015, 0.28, 0.918, 0.05, false);

    // Payment card reader stand & bagging divider
    addPart(group, assets.unitBox, assets.darkMetalMat, 0.08, 0.14, 0.08, 0.56, 0.95, 0.22, false);
    const readerHead = addPart(group, assets.unitBox, assets.darkMetalMat, 0.10, 0.12, 0.05, 0.56, 1.04, 0.23, false);
    readerHead.rotation.x = -0.45;
    const readerFace = addPart(group, assets.unitBox, assets.posScreenMat, 0.075, 0.065, 0.012, 0.56, 1.05, 0.255, false);
    readerFace.rotation.x = -0.45;
    addPart(group, assets.unitBox, assets.brassTrimMat, 0.03, 0.07, d * 0.62, 0.84, 0.91, 0, false);

    addPart(group, assets.unitCyl, assets.steelMat, 0.04, 0.86, 0.04, -0.82, 1.30, -0.32, castShadow);
    beaconMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    ownedMaterials.push(beaconMat);
    addPart(group, assets.unitBox, beaconMat, 0.24, 0.14, 0.14, -0.82, 1.76, -0.32, false);
  } else if (
    fixture.type === 'storage' ||
    fixture.type === 'chilled_storage' ||
    fixture.type === 'frozen_storage'
  ) {
    const trimMat =
      fixture.type === 'frozen_storage'
        ? assets.frostTrimMat
        : fixture.type === 'chilled_storage'
        ? assets.chilledTrimMat
        : assets.ambientTrimMat;

    for (const px of [-w * 0.45, w * 0.45]) {
      for (const pz of [-d * 0.4, d * 0.4]) {
        addPart(group, assets.unitBox, assets.darkMetalMat, 0.07, 1.84, 0.07, px, 0.92, pz, castShadow);
      }
    }
    for (const sy of [0.22, 0.78, 1.34, 1.82]) {
      addPart(group, assets.unitBox, assets.steelMat, w - 0.1, 0.045, d - 0.12, 0, sy, 0, castShadow);
      addPart(group, assets.unitBox, trimMat, w - 0.08, 0.04, 0.03, 0, sy, d * 0.43, false);
    }
    const cartonYs = [0.40, 0.96, 1.52];
    const cartonXs = [-0.62, -0.20, 0.22, 0.62];
    for (const cy of cartonYs) {
      for (const cx of cartonXs) {
        const carton = addPart(group, assets.unitBox, assets.cardboardMat, 0.34, 0.28, 0.56, cx, cy, 0, castShadow);
        carton.visible = false;
        rackCartonMeshes.push(carton);
      }
    }
  } else if (fixture.type === 'plant') {
    // Rimmed terracotta pot + stepped micro-voxel foliage crown
    addPart(group, assets.unitBox, assets.terracottaMat, 0.48, 0.40, 0.48, 0, 0.20, 0, castShadow);
    addPart(group, assets.unitBox, assets.terracottaMat, 0.56, 0.09, 0.56, 0, 0.41, 0, castShadow);
    addPart(group, assets.unitBox, assets.barkMat, 0.44, 0.04, 0.44, 0, 0.44, 0, false);
    addPart(group, assets.unitBox, assets.barkMat, 0.11, 0.66, 0.11, 0, 0.75, 0, castShadow);
    // Voxelized foliage cluster blocks
    addPart(group, assets.unitBox, assets.foliageMat, 0.58, 0.42, 0.58, 0, 1.16, 0, castShadow);
    addPart(group, assets.unitBox, assets.foliageLightMat, 0.42, 0.32, 0.42, 0.14, 1.38, 0.10, castShadow);
    addPart(group, assets.unitBox, assets.foliageMat, 0.38, 0.30, 0.38, -0.15, 1.28, -0.12, castShadow);
    addPart(group, assets.unitBox, assets.foliageLightMat, 0.24, 0.20, 0.24, -0.04, 1.54, 0.02, castShadow);
  }

  return {
    group,
    hitMesh,
    productMount,
    rackCartonMeshes,
    beaconMat,
    selectionRing,
    lastStockSignature: '',
    dispose: () => {
      for (const g of ownedGeometries) g.dispose();
      for (const m of ownedMaterials) m.dispose();
    },
  };
}

/**
 * Syncs multi-slot display props (using the 14 packaging archetypes + quality preset density cap)
 * or storage rack cartons whenever stock signature changes.
 */
export function syncFixtureVisualStock(
  visual: FixtureVisual,
  fixture: PlacedFixture,
  assets: SharedModelAssets,
  quality: GraphicsQuality,
  hasWaitingCustomer: boolean
): void {
  const def = FIXTURES[fixture.type];

  if (def.isStorage) {
    const used = getRackUsedUnits(fixture);
    const sig = `rack:${used}`;
    if (visual.lastStockSignature !== sig) {
      visual.lastStockSignature = sig;
      const ratio = Math.min(1, used / Math.max(1, def.capacity));
      const visibleCount = used > 0 ? Math.max(1, Math.round(ratio * visual.rackCartonMeshes.length)) : 0;
      visual.rackCartonMeshes.forEach((m, idx) => {
        m.visible = idx < visibleCount;
      });
    }
    return;
  }

  if (fixture.type === 'checkout' && visual.beaconMat) {
    if (hasWaitingCustomer) {
      visual.beaconMat.color.setHex(0xf59e0b);
      visual.beaconMat.emissive.setHex(0xd97706);
    } else {
      visual.beaconMat.color.setHex(0x10b981);
      visual.beaconMat.emissive.setHex(0x059669);
    }
    return;
  }

  if (!def.isDisplay) return;

  const maxPerSlot = quality === 'low' ? 6 : quality === 'medium' ? 9 : 12;
  const sig = `${quality}|${fixture.slots.map((s) => `${s.skuId}:${s.qty}`).join(',')}`;
  if (visual.lastStockSignature === sig) return;
  visual.lastStockSignature = sig;

  while (visual.productMount.children.length > 0) {
    visual.productMount.remove(visual.productMount.children[0]);
  }

  const shelfYs =
    fixture.type === 'bakery_case'
      ? [0.77, 1.10]
      : fixture.type === 'secure_cabinet'
      ? [0.57, 1.08]
      : [0.38, 0.82, 1.26];

  const simpleFlat = quality === 'low';
  const activeSlots = fixture.slots.filter((s) => s.qty > 0);
  if (activeSlots.length === 0) return;

  const slotCount = Math.max(1, activeSlots.length);
  const totalWidth = def.width - 0.34;
  const slotWidth = totalWidth / slotCount;

  activeSlots.forEach((slot, sIdx) => {
    const prod = PRODUCTS[slot.skuId];
    if (!prod) return;
    const scaled = Math.ceil((slot.qty / 10) * maxPerSlot);
    const propCount = Math.min(maxPerSlot, slot.qty, Math.max(1, scaled));
    const xStart = -totalWidth / 2 + sIdx * slotWidth + slotWidth * 0.16;
    const cols = Math.max(1, Math.min(4, Math.ceil(propCount / shelfYs.length)));

    let placed = 0;
    for (let r = 0; r < shelfYs.length && placed < propCount; r++) {
      const sy = shelfYs[r];
      const pz = fixture.type === 'bakery_case' ? (r === 0 ? 0.14 : -0.10) : 0.04;
      for (let c = 0; c < cols && placed < propCount; c++) {
        const frac = cols === 1 ? 0.5 : c / (cols - 1);
        const px = xStart + frac * (slotWidth * 0.68);
        const prop = buildProductArchetypeProp(
          assets,
          slot.skuId,
          prod.packagingArchetypeId,
          px,
          sy,
          pz,
          simpleFlat
        );
        visual.productMount.add(prop);
        placed++;
      }
    }
  });
}

export function buildCharacterVisual(
  assets: SharedModelAssets,
  colors: {
    shirt: string;
    pants: string;
    skin: string;
    isEmployee?: boolean;
    employeeId?: string;
    seedKey?: string;
  },
  castShadow: boolean
): CharacterVisual {
  return buildArticulatedCharacterVisual(
    assets.characterBank,
    assets.shadowDisc,
    assets.shadowMat,
    assets.cardboardMat,
    {
      role: colors.isEmployee ? 'employee' : 'customer',
      shirt: colors.shirt,
      pants: colors.pants,
      skin: colors.skin,
      employeeId: colors.employeeId,
      seedKey: colors.seedKey ?? colors.employeeId ?? `${colors.shirt}|${colors.pants}|${colors.skin}`,
    },
    castShadow
  );
}

export function buildPlayerVisual(assets: SharedModelAssets, castShadow: boolean): CharacterVisual {
  return buildArticulatedCharacterVisual(
    assets.characterBank,
    assets.shadowDisc,
    assets.shadowMat,
    assets.cardboardMat,
    {
      role: 'player',
      shirt: '#183a34',
      pants: '#1f2937',
      skin: '#f1c9a5',
      seedKey: 'player-manager',
    },
    castShadow
  );
}

export function buildBoulevardTree(assets: SharedModelAssets, castShadow: boolean): THREE.Group {
  const g = new THREE.Group();
  // Grounded tree pit curb + soil bed + tapered trunk + layered micro-voxel canopy
  addPart(g, assets.unitBox, assets.darkMetalMat, 0.88, 0.08, 0.88, 0, 0.04, 0, false);
  addPart(g, assets.unitBox, assets.barkMat, 0.72, 0.05, 0.72, 0, 0.07, 0, false);
  addPart(g, assets.unitBox, assets.barkMat, 0.46, 0.24, 0.46, 0, 0.14, 0, castShadow);
  addPart(g, assets.unitBox, assets.barkMat, 0.30, 2.2, 0.30, 0, 1.15, 0, castShadow);
  addPart(g, assets.unitBox, assets.foliageMat, 1.85, 1.15, 1.85, 0, 2.45, 0, castShadow);
  addPart(g, assets.unitBox, assets.foliageLightMat, 1.30, 0.95, 1.30, 0.48, 2.95, 0.32, castShadow);
  addPart(g, assets.unitBox, assets.foliageMat, 1.25, 0.88, 1.25, -0.46, 2.75, -0.32, castShadow);
  addPart(g, assets.unitBox, assets.foliageLightMat, 0.95, 0.65, 0.95, -0.05, 3.35, 0.05, castShadow);
  return g;
}

export function buildDeliveryVan(assets: SharedModelAssets, castShadow: boolean): THREE.Group {
  const g = new THREE.Group();
  // Ground contact shadow under chassis
  const vanShadow = new THREE.Mesh(assets.shadowDisc, assets.shadowMat);
  vanShadow.rotation.x = -Math.PI / 2;
  vanShadow.position.set(0.25, 0.015, 0);
  vanShadow.scale.set(5.4, 2.3, 1);
  g.add(vanShadow);

  addPart(g, assets.unitBox, assets.vanBodyMat, 3.6, 1.65, 1.65, -0.3, 1.15, 0, castShadow);
  addPart(g, assets.unitBox, assets.vanStripeMat, 3.62, 0.24, 1.67, -0.3, 0.85, 0, false);
  addPart(g, assets.unitBox, assets.vanBodyMat, 1.3, 1.15, 1.56, 2.0, 0.9, 0, castShadow);
  addPart(g, assets.unitBox, assets.glassMat, 0.5, 0.52, 1.42, 2.38, 1.15, 0, false);
  // Bumpers, grille, wing mirrors, headlights & tail-lights
  addPart(g, assets.unitBox, assets.darkMetalMat, 0.14, 0.20, 1.64, 2.66, 0.44, 0, false);
  addPart(g, assets.unitBox, assets.darkMetalMat, 0.16, 0.20, 1.72, -2.10, 0.44, 0, false);
  addPart(g, assets.unitBox, assets.darkMetalMat, 0.06, 0.24, 0.72, 2.66, 0.68, 0, false);
  addPart(g, assets.unitBox, assets.darkMetalMat, 0.08, 0.18, 0.12, 2.22, 1.18, -0.84, false);
  addPart(g, assets.unitBox, assets.darkMetalMat, 0.08, 0.18, 0.12, 2.22, 1.18, 0.84, false);
  addPart(g, assets.unitBox, assets.capWhiteMat, 0.08, 0.14, 0.20, 2.66, 0.68, -0.56, false);
  addPart(g, assets.unitBox, assets.capWhiteMat, 0.08, 0.14, 0.20, 2.66, 0.68, 0.56, false);
  addPart(g, assets.unitBox, assets.laserRedMat, 0.06, 0.18, 0.14, -2.11, 0.72, -0.68, false);
  addPart(g, assets.unitBox, assets.laserRedMat, 0.06, 0.18, 0.14, -2.11, 0.72, 0.68, false);
  addPart(g, assets.unitBox, assets.ambientTrimMat, 0.24, 0.10, 0.16, 2.0, 1.52, 0, false);
  for (const wx of [-1.2, 1.75]) {
    for (const wz of [-0.78, 0.78]) {
      const wheel = addPart(g, assets.unitCyl, assets.vanTireMat, 0.62, 0.22, 0.62, wx, 0.31, wz, castShadow);
      wheel.rotation.x = Math.PI / 2;
      const hub = addPart(g, assets.unitCyl, assets.steelMat, 0.30, 0.24, 0.30, wx, 0.31, wz, false);
      hub.rotation.x = Math.PI / 2;
    }
  }
  return g;
}
