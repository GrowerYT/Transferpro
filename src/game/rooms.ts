import {
  CHUNK_SIZE,
  FIXTURES,
  STARTER_CHUNKS,
  WORLD_CHUNKS,
  WORLD_TILES,
} from './catalog';
import type {
  EdgeType,
  FixtureType,
  GridPoint,
  PlacedFixture,
  PlacementValidation,
  RoomInfo,
  RoomZone,
  RotationQuarter,
  StoreState,
  StoreTopology,
  TopologyFloorData,
} from './types';

export function edgeKey(x: number, z: number): string {
  return `${x},${z}`;
}

export function tileKey(x: number, z: number): string {
  return `${x},${z}`;
}

export function getFloorFixtures(fixtures: PlacedFixture[], floor = 0): PlacedFixture[] {
  return fixtures.filter((f) => (f.floor ?? 0) === floor);
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function parseChunkKey(key: string): { cx: number; cz: number } {
  const [cxStr, czStr] = key.split(',');
  return { cx: Number(cxStr), cz: Number(czStr) };
}

export function getTileChunk(x: number, z: number): { cx: number; cz: number } {
  return {
    cx: Math.floor(x / CHUNK_SIZE),
    cz: Math.floor(z / CHUNK_SIZE),
  };
}

export function computeChunkBounds(ownedChunks: string[]): {
  minTileX: number;
  maxTileX: number;
  minTileZ: number;
  maxTileZ: number;
  gridWidth: number;
  gridDepth: number;
} {
  if (ownedChunks.length === 0) {
    return { minTileX: 20, maxTileX: 29, minTileZ: 20, maxTileZ: 29, gridWidth: 10, gridDepth: 10 };
  }
  let minCx = WORLD_CHUNKS;
  let maxCx = -1;
  let minCz = WORLD_CHUNKS;
  let maxCz = -1;
  for (const key of ownedChunks) {
    const { cx, cz } = parseChunkKey(key);
    if (cx < minCx) minCx = cx;
    if (cx > maxCx) maxCx = cx;
    if (cz < minCz) minCz = cz;
    if (cz > maxCz) maxCz = cz;
  }
  const minTileX = minCx * CHUNK_SIZE;
  const maxTileX = (maxCx + 1) * CHUNK_SIZE - 1;
  const minTileZ = minCz * CHUNK_SIZE;
  const maxTileZ = (maxCz + 1) * CHUNK_SIZE - 1;
  return {
    minTileX,
    maxTileX,
    minTileZ,
    maxTileZ,
    gridWidth: maxTileX - minTileX + 1,
    gridDepth: maxTileZ - minTileZ + 1,
  };
}

export function getOwnedChunkSet(topology: StoreTopology): Set<string> {
  return new Set(topology.ownedChunks ?? STARTER_CHUNKS);
}

export function isOwnedChunk(topology: StoreTopology, cx: number, cz: number): boolean {
  if (cx < 0 || cz < 0 || cx >= WORLD_CHUNKS || cz >= WORLD_CHUNKS) return false;
  return (topology.ownedChunks ?? STARTER_CHUNKS).includes(chunkKey(cx, cz));
}

export function isOwnedTile(topology: StoreTopology, x: number, z: number): boolean {
  if (x < 0 || z < 0 || x >= WORLD_TILES || z >= WORLD_TILES) return false;
  const { cx, cz } = getTileChunk(x, z);
  return isOwnedChunk(topology, cx, cz);
}

export function getFloorTopology(topology: StoreTopology, floor = 0): TopologyFloorData {
  if (topology.floors && topology.floors[floor]) {
    return topology.floors[floor];
  }
  if (topology.floors && topology.floors[0]) {
    return topology.floors[0];
  }
  return {
    horizontalEdges: topology.horizontalEdges,
    verticalEdges: topology.verticalEdges,
    tileZones: topology.tileZones,
  };
}

export function syncFloorZeroMirror(topology: StoreTopology): StoreTopology {
  const f0 = topology.floors?.[0];
  if (!f0) return topology;
  return {
    ...topology,
    horizontalEdges: f0.horizontalEdges,
    verticalEdges: f0.verticalEdges,
    tileZones: f0.tileZones,
  };
}

export function getFixtureDimensions(
  type: FixtureType,
  rotation: RotationQuarter
): { w: number; d: number } {
  const def = FIXTURES[type];
  if (rotation === 1 || rotation === 3) {
    return { w: def.depth, d: def.width };
  }
  return { w: def.width, d: def.depth };
}

export function getFixtureCells(
  type: FixtureType,
  gridX: number,
  gridZ: number,
  rotation: RotationQuarter
): GridPoint[] {
  const { w, d } = getFixtureDimensions(type, rotation);
  const cells: GridPoint[] = [];
  for (let dx = 0; dx < w; dx++) {
    for (let dz = 0; dz < d; dz++) {
      cells.push({ x: gridX + dx, z: gridZ + dz });
    }
  }
  return cells;
}

export function getFixtureCenter(fixture: PlacedFixture): { x: number; z: number } {
  const { w, d } = getFixtureDimensions(fixture.type, fixture.rotation);
  return {
    x: fixture.gridX + w / 2,
    z: fixture.gridZ + d / 2,
  };
}

/**
 * Returns the facing normal vector of a fixture's front access side.
 * rotation 0 -> faces South (+Z), 1 -> West (-X), 2 -> North (-Z), 3 -> East (+X).
 */
export function getFixtureFrontNormal(rotation: RotationQuarter): GridPoint {
  switch (rotation) {
    case 0:
      return { x: 0, z: 1 };
    case 1:
      return { x: -1, z: 0 };
    case 2:
      return { x: 0, z: -1 };
    case 3:
      return { x: 1, z: 0 };
  }
}

export function getFixtureFrontTiles(
  type: FixtureType,
  gridX: number,
  gridZ: number,
  rotation: RotationQuarter
): GridPoint[] {
  const { w, d } = getFixtureDimensions(type, rotation);
  const tiles: GridPoint[] = [];
  if (rotation === 0) {
    for (let dx = 0; dx < w; dx++) tiles.push({ x: gridX + dx, z: gridZ + d });
  } else if (rotation === 2) {
    for (let dx = 0; dx < w; dx++) tiles.push({ x: gridX + dx, z: gridZ - 1 });
  } else if (rotation === 3) {
    for (let dz = 0; dz < d; dz++) tiles.push({ x: gridX + w, z: gridZ + dz });
  } else {
    for (let dz = 0; dz < d; dz++) tiles.push({ x: gridX - 1, z: gridZ + dz });
  }
  return tiles;
}

export function getFixtureBackTiles(
  type: FixtureType,
  gridX: number,
  gridZ: number,
  rotation: RotationQuarter
): GridPoint[] {
  const opp = ((rotation + 2) % 4) as RotationQuarter;
  return getFixtureFrontTiles(type, gridX, gridZ, opp);
}

export interface EntranceDoorInfo {
  leftX: number;
  rightX: number;
  z: number;
  edgeZ: number;
}

export function getEntranceDoorInfo(topology: StoreTopology): EntranceDoorInfo {
  const ownedSet = getOwnedChunkSet(topology);
  const hasTile = (x: number, z: number): boolean => {
    if (x < 0 || z < 0 || x >= WORLD_TILES || z >= WORLD_TILES) return false;
    return ownedSet.has(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
  };

  // Prefer the canonical storefront columns x=24..25 at the southernmost exposed south edge
  for (let z = topology.maxTileZ; z >= topology.minTileZ; z--) {
    if (hasTile(24, z) && hasTile(25, z) && !hasTile(24, z + 1) && !hasTile(25, z + 1)) {
      return { leftX: 24, rightX: 25, z, edgeZ: z + 1 };
    }
  }

  // Fallback: center 2 contiguous columns of any exposed south boundary near bottom
  for (let z = topology.maxTileZ; z >= topology.minTileZ; z--) {
    const candidates: number[] = [];
    for (let x = topology.minTileX; x < topology.maxTileX; x++) {
      if (hasTile(x, z) && hasTile(x + 1, z) && !hasTile(x, z + 1) && !hasTile(x + 1, z + 1)) {
        candidates.push(x);
      }
    }
    if (candidates.length > 0) {
      const midLeft = candidates[Math.floor(candidates.length / 2)];
      return { leftX: midLeft, rightX: midLeft + 1, z, edgeZ: z + 1 };
    }
  }

  return {
    leftX: Math.floor((topology.minTileX + topology.maxTileX) / 2),
    rightX: Math.floor((topology.minTileX + topology.maxTileX) / 2) + 1,
    z: topology.maxTileZ,
    edgeZ: topology.maxTileZ + 1,
  };
}

export function getEntranceDoorColumns(gridWidth: number, minTileX = 0): [number, number] {
  const mid = minTileX + Math.floor(gridWidth / 2);
  return [mid - 1, mid];
}

export function getEntranceCoords(
  topologyOrWidth: StoreTopology | number,
  gridDepth?: number
): { x: number; z: number; floor: number } {
  if (typeof topologyOrWidth === 'number') {
    const depth = gridDepth ?? 10;
    return {
      x: Math.floor(topologyOrWidth / 2),
      z: depth - 1,
      floor: 0,
    };
  }
  const info = getEntranceDoorInfo(topologyOrWidth);
  return {
    x: info.rightX,
    z: info.z,
    floor: 0,
  };
}

export function isEntranceClearanceCell(
  topology: StoreTopology,
  x: number,
  z: number,
  floor = 0
): boolean {
  if (floor !== 0) return false;
  const info = getEntranceDoorInfo(topology);
  return (x === info.leftX || x === info.rightX) && (z === info.z || z === info.z - 1);
}

export function syncTopologyPerimeters(topology: StoreTopology): StoreTopology {
  const ownedChunks = Array.from(new Set(topology.ownedChunks ?? STARTER_CHUNKS)).sort();
  const bounds = computeChunkBounds(ownedChunks);
  const ownedSet = new Set(ownedChunks);
  const hasTile = (x: number, z: number): boolean => {
    if (x < 0 || z < 0 || x >= WORLD_TILES || z >= WORLD_TILES) return false;
    return ownedSet.has(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
  };

  const tempTopo: StoreTopology = {
    ...topology,
    ownedChunks,
    ...bounds,
  };
  const entrance = getEntranceDoorInfo(tempTopo);
  const unlockedFloors = (topology.unlockedFloors ?? 1) as 1 | 2 | 3;
  const nextFloors: Record<number, TopologyFloorData> = {};

  for (let f = 0; f < unlockedFloors; f++) {
    const existing = topology.floors?.[f] ?? (f === 0 ? {
      horizontalEdges: topology.horizontalEdges,
      verticalEdges: topology.verticalEdges,
      tileZones: topology.tileZones,
    } : { horizontalEdges: {}, verticalEdges: {}, tileZones: {} });

    const horizontalEdges: Record<string, EdgeType> = { ...existing.horizontalEdges };
    const verticalEdges: Record<string, EdgeType> = { ...existing.verticalEdges };
    const tileZones: Record<string, RoomZone> = { ...existing.tileZones };

    for (const cKey of ownedChunks) {
      const { cx, cz } = parseChunkKey(cKey);
      const x0 = cx * CHUNK_SIZE;
      const z0 = cz * CHUNK_SIZE;
      for (let dx = 0; dx < CHUNK_SIZE; dx++) {
        for (let dz = 0; dz < CHUNK_SIZE; dz++) {
          const x = x0 + dx;
          const z = z0 + dz;
          const tk = tileKey(x, z);
          if (!(tk in tileZones)) {
            tileZones[tk] = 'retail';
          }

          // Top edge (x, z)
          const hTop = edgeKey(x, z);
          if (!hasTile(x, z - 1)) {
            horizontalEdges[hTop] = 'exterior_wall';
          } else {
            const cur = horizontalEdges[hTop];
            if (!cur || cur === 'exterior_wall' || cur === 'entrance_door') {
              horizontalEdges[hTop] = 'open';
            }
          }

          // Bottom edge (x, z + 1)
          const hBot = edgeKey(x, z + 1);
          if (!hasTile(x, z + 1)) {
            horizontalEdges[hBot] =
              f === 0 && z === entrance.z && (x === entrance.leftX || x === entrance.rightX)
                ? 'entrance_door'
                : 'exterior_wall';
          } else {
            const cur = horizontalEdges[hBot];
            if (!cur || cur === 'exterior_wall' || cur === 'entrance_door') {
              horizontalEdges[hBot] = 'open';
            }
          }

          // Left edge (x, z)
          const vLeft = edgeKey(x, z);
          if (!hasTile(x - 1, z)) {
            verticalEdges[vLeft] = 'exterior_wall';
          } else {
            const cur = verticalEdges[vLeft];
            if (!cur || cur === 'exterior_wall' || cur === 'entrance_door') {
              verticalEdges[vLeft] = 'open';
            }
          }

          // Right edge (x + 1, z)
          const vRight = edgeKey(x + 1, z);
          if (!hasTile(x + 1, z)) {
            verticalEdges[vRight] = 'exterior_wall';
          } else {
            const cur = verticalEdges[vRight];
            if (!cur || cur === 'exterior_wall' || cur === 'entrance_door') {
              verticalEdges[vRight] = 'open';
            }
          }
        }
      }
    }

    nextFloors[f] = {
      horizontalEdges,
      verticalEdges,
      tileZones,
    };
  }

  return syncFloorZeroMirror({
    ...tempTopo,
    unlockedFloors,
    floors: nextFloors,
  });
}

export function createStarterTopology(): StoreTopology {
  const ownedChunks = [...STARTER_CHUNKS];
  const bounds = computeChunkBounds(ownedChunks); // min 20..29
  const horizontalEdges: Record<string, EdgeType> = {};
  const verticalEdges: Record<string, EdgeType> = {};
  const tileZones: Record<string, RoomZone> = {};

  // Starter 4x2 Rear-Left Storage Room (relative x=0..3, z=0..1 -> world x=20..23, z=20..21)
  // South Door at H(21, 22)
  verticalEdges[edgeKey(24, 20)] = 'wall';
  verticalEdges[edgeKey(24, 21)] = 'wall';
  horizontalEdges[edgeKey(20, 22)] = 'wall';
  horizontalEdges[edgeKey(21, 22)] = 'door';
  horizontalEdges[edgeKey(22, 22)] = 'wall';
  horizontalEdges[edgeKey(23, 22)] = 'wall';

  for (let x = bounds.minTileX; x <= bounds.maxTileX; x++) {
    for (let z = bounds.minTileZ; z <= bounds.maxTileZ; z++) {
      tileZones[tileKey(x, z)] = x <= 23 && z <= 21 ? 'storage' : 'retail';
    }
  }

  const baseTopology: StoreTopology = {
    ...bounds,
    ownedChunks,
    unlockedFloors: 1,
    floors: {
      0: { horizontalEdges, verticalEdges, tileZones },
    },
    horizontalEdges,
    verticalEdges,
    tileZones,
    topologyVersion: 1,
  };

  return syncTopologyPerimeters(baseTopology);
}

export function getAdjacentBuyableChunks(
  topology: StoreTopology
): Array<{ cx: number; cz: number; key: string }> {
  const owned = getOwnedChunkSet(topology);
  const candidates = new Set<string>();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const key of owned) {
    const { cx, cz } = parseChunkKey(key);
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= WORLD_CHUNKS || nz >= WORLD_CHUNKS) continue;
      const nk = chunkKey(nx, nz);
      if (!owned.has(nk)) candidates.add(nk);
    }
  }
  return Array.from(candidates)
    .sort()
    .map((key) => {
      const { cx, cz } = parseChunkKey(key);
      return { cx, cz, key };
    });
}

export function addChunkToTopology(
  topology: StoreTopology,
  cx: number,
  cz: number
): StoreTopology {
  const key = chunkKey(cx, cz);
  if ((topology.ownedChunks ?? []).includes(key)) return topology;
  const nextTopo: StoreTopology = {
    ...topology,
    ownedChunks: [...topology.ownedChunks, key].sort(),
    topologyVersion: topology.topologyVersion + 1,
  };
  return syncTopologyPerimeters(nextTopo);
}

export function addFloorToTopology(
  topology: StoreTopology,
  targetFloorCount: 2 | 3
): StoreTopology {
  const nextFloors = { ...topology.floors };
  for (let f = 0; f < targetFloorCount; f++) {
    if (!nextFloors[f]) {
      nextFloors[f] = {
        horizontalEdges: {},
        verticalEdges: {},
        tileZones: {},
      };
    }
  }
  return syncTopologyPerimeters({
    ...topology,
    unlockedFloors: targetFloorCount,
    floors: nextFloors,
    topologyVersion: topology.topologyVersion + 1,
  });
}

export function getHorizontalEdge(
  topology: StoreTopology,
  x: number,
  z: number,
  floor = 0
): EdgeType {
  const fd = getFloorTopology(topology, floor);
  return fd.horizontalEdges[edgeKey(x, z)] ?? 'open';
}

export function getVerticalEdge(
  topology: StoreTopology,
  x: number,
  z: number,
  floor = 0
): EdgeType {
  const fd = getFloorTopology(topology, floor);
  return fd.verticalEdges[edgeKey(x, z)] ?? 'open';
}

export function getEdgeBetween(
  topology: StoreTopology,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  floor = 0
): EdgeType {
  if (ax === bx && bz === az + 1) return getHorizontalEdge(topology, ax, bz, floor);
  if (ax === bx && az === bz + 1) return getHorizontalEdge(topology, ax, az, floor);
  if (az === bz && bx === ax + 1) return getVerticalEdge(topology, bx, az, floor);
  if (az === bz && ax === bx + 1) return getVerticalEdge(topology, ax, az, floor);
  return 'exterior_wall';
}

export function isEdgeBlockingRoom(edge: EdgeType): boolean {
  return edge !== 'open';
}

export function isEdgeTraversable(edge: EdgeType): boolean {
  return edge === 'open' || edge === 'door' || edge === 'entrance_door';
}

/**
 * Deterministic 4-neighbor flood-fill room detection for a given floor.
 * Walls AND doors separate rooms; supports non-rectangular multi-chunk footprints.
 */
export function detectRooms(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  floor = 0
): RoomInfo[] {
  const fd = getFloorTopology(topology, floor);
  const visited = new Set<string>();
  const rooms: RoomInfo[] = [];

  const fixtureTileMap = new Map<string, string>();
  for (const f of fixtures) {
    if ((f.floor ?? 0) !== floor) continue;
    for (const c of getFixtureCells(f.type, f.gridX, f.gridZ, f.rotation)) {
      fixtureTileMap.set(tileKey(c.x, c.z), f.id);
    }
  }

  const dirs = [
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 0, z: 1 },
    { x: 0, z: -1 },
  ];

  for (let z = topology.minTileZ; z <= topology.maxTileZ; z++) {
    for (let x = topology.minTileX; x <= topology.maxTileX; x++) {
      if (!isOwnedTile(topology, x, z)) continue;
      const startKey = tileKey(x, z);
      if (visited.has(startKey)) continue;

      const queue: GridPoint[] = [{ x, z, floor }];
      visited.add(startKey);
      const cells: GridPoint[] = [];
      let isEntranceRoom = false;
      const roomFixtures = new Set<string>();
      let retailVotes = 0;
      let storageVotes = 0;
      let sumX = 0;
      let sumZ = 0;

      while (queue.length > 0) {
        const curr = queue.shift()!;
        cells.push(curr);
        sumX += curr.x + 0.5;
        sumZ += curr.z + 0.5;
        if (isEntranceClearanceCell(topology, curr.x, curr.z, floor)) {
          isEntranceRoom = true;
        }
        const fId = fixtureTileMap.get(tileKey(curr.x, curr.z));
        if (fId) roomFixtures.add(fId);

        const tz = fd.tileZones[tileKey(curr.x, curr.z)] ?? 'retail';
        if (tz === 'storage') storageVotes++;
        else retailVotes++;

        for (const d of dirs) {
          const nx = curr.x + d.x;
          const nz = curr.z + d.z;
          if (!isOwnedTile(topology, nx, nz)) continue;
          const nKey = tileKey(nx, nz);
          if (visited.has(nKey)) continue;
          const edge = getEdgeBetween(topology, curr.x, curr.z, nx, nz, floor);
          if (isEdgeBlockingRoom(edge)) continue;
          visited.add(nKey);
          queue.push({ x: nx, z: nz, floor });
        }
      }

      // Entrance room on 1F is strictly locked to Retail Floor
      const zone: RoomZone = isEntranceRoom
        ? 'retail'
        : storageVotes > retailVotes
        ? 'storage'
        : 'retail';

      cells.sort((a, b) => (a.z !== b.z ? a.z - b.z : a.x - b.x));
      const anchor = cells[0];
      rooms.push({
        id: `room-f${floor}-${anchor.x}-${anchor.z}`,
        floor,
        zone,
        cells,
        tileCount: cells.length,
        isEntranceRoom,
        fixtureIds: Array.from(roomFixtures),
        centerX: sumX / cells.length,
        centerZ: sumZ / cells.length,
      });
    }
  }

  return rooms;
}

export function detectAllRooms(
  topology: StoreTopology,
  fixtures: PlacedFixture[]
): RoomInfo[] {
  const rooms: RoomInfo[] = [];
  for (let f = 0; f < (topology.unlockedFloors ?? 1); f++) {
    rooms.push(...detectRooms(topology, fixtures, f));
  }
  return rooms;
}

export function getRoomAtTile(
  rooms: RoomInfo[],
  x: number,
  z: number,
  floor = 0
): RoomInfo | null {
  for (const r of rooms) {
    if (r.floor === floor && r.cells.some((c) => c.x === x && c.z === z)) return r;
  }
  return null;
}

export function getTileZone(
  topology: StoreTopology,
  x: number,
  z: number,
  floor = 0
): RoomZone {
  const fd = getFloorTopology(topology, floor);
  return fd.tileZones[tileKey(x, z)] ?? 'retail';
}

export function syncTileZonesFromRooms(
  topology: StoreTopology,
  rooms: RoomInfo[],
  floor = 0
): StoreTopology {
  const fd = getFloorTopology(topology, floor);
  const nextTileZones: Record<string, RoomZone> = { ...fd.tileZones };
  for (const room of rooms) {
    if (room.floor !== floor) continue;
    for (const c of room.cells) {
      nextTileZones[tileKey(c.x, c.z)] = room.zone;
    }
  }
  const nextTopology: StoreTopology = {
    ...topology,
    floors: {
      ...topology.floors,
      [floor]: {
        ...fd,
        tileZones: nextTileZones,
      },
    },
  };
  return syncFloorZeroMirror(nextTopology);
}

export function setRoomZone(
  state: StoreState,
  roomId: string,
  targetZone: RoomZone
): { state: StoreState; ok: boolean; error?: string } {
  const allRooms = detectAllRooms(state.topology, state.fixtures);
  const room = allRooms.find((r) => r.id === roomId);
  if (!room) return { state, ok: false, error: 'Room not found' };
  if (room.zone === targetZone) return { state, ok: true };

  if (room.isEntranceRoom && targetZone === 'storage') {
    return {
      state,
      ok: false,
      error: 'Entrance Room is locked to Retail Floor so shoppers can enter.',
    };
  }

  const incompatibleNames: string[] = [];
  for (const fId of room.fixtureIds) {
    const fix = state.fixtures.find((f) => f.id === fId);
    if (!fix) continue;
    const def = FIXTURES[fix.type];
    if (def.requiredZone !== 'any' && def.requiredZone !== targetZone) {
      incompatibleNames.push(def.shortName);
    }
  }
  if (incompatibleNames.length > 0) {
    const unique = Array.from(new Set(incompatibleNames)).join(', ');
    const zoneLabel = targetZone === 'retail' ? 'Retail Floor' : 'Storage Room';
    return {
      state,
      ok: false,
      error: `Move or sell ${unique} before switching this room to ${zoneLabel}.`,
    };
  }

  const floor = room.floor;
  const fd = getFloorTopology(state.topology, floor);
  const nextTileZones = { ...fd.tileZones };
  for (const c of room.cells) {
    nextTileZones[tileKey(c.x, c.z)] = targetZone;
  }

  const nextTopology = syncFloorZeroMirror({
    ...state.topology,
    floors: {
      ...state.topology.floors,
      [floor]: {
        ...fd,
        tileZones: nextTileZones,
      },
    },
    topologyVersion: state.topology.topologyVersion + 1,
  });

  return {
    ok: true,
    state: {
      ...state,
      topology: nextTopology,
    },
  };
}

export interface EdgeSpec {
  orientation: 'h' | 'v';
  x: number;
  z: number;
  floor?: number;
}

export function getAdjacentTilesForEdge(edge: EdgeSpec): [GridPoint, GridPoint] {
  if (edge.orientation === 'h') {
    return [
      { x: edge.x, z: edge.z - 1 },
      { x: edge.x, z: edge.z },
    ];
  }
  return [
    { x: edge.x - 1, z: edge.z },
    { x: edge.x, z: edge.z },
  ];
}

export function isInteriorEdge(topology: StoreTopology, edge: EdgeSpec): boolean {
  const [tA, tB] = getAdjacentTilesForEdge(edge);
  return isOwnedTile(topology, tA.x, tA.z) && isOwnedTile(topology, tB.x, tB.z);
}

export function getEdgeType(
  topology: StoreTopology,
  edge: EdgeSpec,
  floorOverride?: number
): EdgeType {
  const floor = floorOverride ?? edge.floor ?? 0;
  return edge.orientation === 'h'
    ? getHorizontalEdge(topology, edge.x, edge.z, floor)
    : getVerticalEdge(topology, edge.x, edge.z, floor);
}

export function validateEdgeEdit(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  edge: EdgeSpec,
  nextType: 'open' | 'wall' | 'door',
  floorOverride?: number
): PlacementValidation {
  const floor = floorOverride ?? edge.floor ?? 0;
  if (!isInteriorEdge(topology, edge)) {
    return { valid: false, reason: 'Exterior perimeter walls cannot be modified' };
  }

  const [tA, tB] = getAdjacentTilesForEdge(edge);

  if (nextType === 'wall' || nextType === 'door') {
    for (const f of fixtures) {
      const fFloor = f.floor ?? 0;
      const occupiesThisFloor = fFloor === floor || (f.type === 'stairs' && fFloor + 1 === floor);
      if (!occupiesThisFloor) continue;
      const cells = getFixtureCells(f.type, f.gridX, f.gridZ, f.rotation);
      const hasA = cells.some((c) => c.x === tA.x && c.z === tA.z);
      const hasB = cells.some((c) => c.x === tB.x && c.z === tB.z);
      if (hasA && hasB) {
        return { valid: false, reason: 'Cannot cut through a placed fixture' };
      }
      if (nextType === 'door' && (hasA || hasB)) {
        return { valid: false, reason: 'Doors need clear tiles on both sides' };
      }
    }
  }

  if (nextType === 'open') {
    const fd = getFloorTopology(topology, floor);
    const simFd: TopologyFloorData = {
      horizontalEdges: { ...fd.horizontalEdges },
      verticalEdges: { ...fd.verticalEdges },
      tileZones: { ...fd.tileZones },
    };
    if (edge.orientation === 'h') {
      simFd.horizontalEdges[edgeKey(edge.x, edge.z)] = 'open';
    } else {
      simFd.verticalEdges[edgeKey(edge.x, edge.z)] = 'open';
    }
    const simTopo = syncFloorZeroMirror({
      ...topology,
      floors: {
        ...topology.floors,
        [floor]: simFd,
      },
    });
    const mergedRooms = detectRooms(simTopo, fixtures, floor);
    for (const room of mergedRooms) {
      let hasRetailFix = false;
      let hasStorageFix = false;
      for (const fId of room.fixtureIds) {
        const fix = fixtures.find((f) => f.id === fId);
        if (!fix) continue;
        const req = FIXTURES[fix.type].requiredZone;
        if (req === 'retail') hasRetailFix = true;
        if (req === 'storage') hasStorageFix = true;
      }
      if (hasRetailFix && hasStorageFix) {
        return {
          valid: false,
          reason: 'Move incompatible fixtures out of one room before removing this wall',
        };
      }
      if (room.isEntranceRoom && hasStorageFix) {
        return {
          valid: false,
          reason: 'Cannot merge Storage Racks into the Entrance Retail room',
        };
      }
    }
  }

  return { valid: true };
}

export function canPlaceFixture(
  state: StoreState,
  type: FixtureType,
  gridX: number,
  gridZ: number,
  rotation: RotationQuarter,
  ignoreFixtureId?: string,
  floor = state.activeFloor ?? 0
): PlacementValidation {
  const def = FIXTURES[type];
  const unlockedFloors = state.topology.unlockedFloors ?? 1;
  if (floor < 0 || floor >= unlockedFloors) {
    return { valid: false, reason: 'Floor is not unlocked yet' };
  }

  if (def.isStairs && floor >= unlockedFloors - 1) {
    return {
      valid: false,
      reason: 'Unlock the floor above in Store → Operations before placing stairs here.',
    };
  }

  const cells = getFixtureCells(type, gridX, gridZ, rotation);

  for (const cell of cells) {
    if (!isOwnedTile(state.topology, cell.x, cell.z)) {
      return { valid: false, reason: 'Outside owned store floor' };
    }
    if (isEntranceClearanceCell(state.topology, cell.x, cell.z, floor)) {
      return { valid: false, reason: 'Keep entrance vestibule clear' };
    }
  }

  // Must not straddle an interior wall or door on its placement floor (and floor+1 for stairs)
  const floorsToCheck = def.isStairs ? [floor, floor + 1] : [floor];

  for (const checkFloor of floorsToCheck) {
    if (cells.length === 2) {
      const edge = getEdgeBetween(
        state.topology,
        cells[0].x,
        cells[0].z,
        cells[1].x,
        cells[1].z,
        checkFloor
      );
      if (edge !== 'open') {
        return {
          valid: false,
          reason:
            checkFloor === floor
              ? 'Cannot place across a wall or door'
              : 'Upper floor wall blocks stairwell opening',
        };
      }
    }

    for (const cell of cells) {
      const north = getHorizontalEdge(state.topology, cell.x, cell.z, checkFloor);
      const south = getHorizontalEdge(state.topology, cell.x, cell.z + 1, checkFloor);
      const west = getVerticalEdge(state.topology, cell.x, cell.z, checkFloor);
      const east = getVerticalEdge(state.topology, cell.x + 1, cell.z, checkFloor);
      if (north === 'door' || south === 'door' || west === 'door' || east === 'door') {
        return { valid: false, reason: 'Keep interior doorway clearance open' };
      }
    }
  }

  const rooms = detectRooms(state.topology, state.fixtures, floor);
  for (const cell of cells) {
    const room = getRoomAtTile(rooms, cell.x, cell.z, floor);
    const zone = room ? room.zone : getTileZone(state.topology, cell.x, cell.z, floor);
    if (def.requiredZone !== 'any' && zone !== def.requiredZone) {
      return {
        valid: false,
        reason:
          def.requiredZone === 'storage'
            ? 'Storage Racks must be placed inside a Storage Room'
            : `${def.shortName} must be placed on the Retail Floor`,
      };
    }
  }

  // Occupancy check (stairs occupy both `floor` and `floor + 1` headroom)
  for (const existing of state.fixtures) {
    if (ignoreFixtureId && existing.id === ignoreFixtureId) continue;
    const eFloor = existing.floor ?? 0;
    const existingFloors = existing.type === 'stairs' ? [eFloor, eFloor + 1] : [eFloor];
    const sharesFloor = floorsToCheck.some((f) => existingFloors.includes(f));
    if (!sharesFloor) continue;

    const existingCells = getFixtureCells(
      existing.type,
      existing.gridX,
      existing.gridZ,
      existing.rotation
    );
    for (const c of cells) {
      if (existingCells.some((ec) => ec.x === c.x && ec.z === c.z)) {
        return {
          valid: false,
          reason:
            def.isStairs && !existingFloors.includes(floor)
              ? 'Upper floor tile above is occupied'
              : 'Tile already occupied',
        };
      }
    }
  }

  return { valid: true };
}

/**
 * Legacy-compatible bounding-box expansion helper retained for older callers/tests:
 * ensures all chunks covering [minTileX .. minTileX + newWidth - 1] are added cleanly.
 */
export function expandTopology(
  topology: StoreTopology,
  newWidth: number,
  newDepth: number
): StoreTopology {
  const chunksX = Math.ceil(newWidth / CHUNK_SIZE);
  const chunksZ = Math.ceil(newDepth / CHUNK_SIZE);
  const startCx = Math.floor(topology.minTileX / CHUNK_SIZE);
  const startCz = Math.floor(topology.minTileZ / CHUNK_SIZE);
  const nextChunks = new Set(topology.ownedChunks ?? STARTER_CHUNKS);
  for (let cx = startCx; cx < Math.min(WORLD_CHUNKS, startCx + chunksX); cx++) {
    for (let cz = startCz; cz < Math.min(WORLD_CHUNKS, startCz + chunksZ); cz++) {
      nextChunks.add(chunkKey(cx, cz));
    }
  }
  return syncTopologyPerimeters({
    ...topology,
    ownedChunks: Array.from(nextChunks).sort(),
    topologyVersion: topology.topologyVersion + 1,
  });
}

export function buildBlockedTileSet(
  fixtures: PlacedFixture[],
  ignoreFixtureId?: string,
  floor = 0
): Set<string> {
  const blocked = new Set<string>();
  for (const f of fixtures) {
    if (ignoreFixtureId && f.id === ignoreFixtureId) continue;
    const fFloor = f.floor ?? 0;
    const occupies = fFloor === floor || (f.type === 'stairs' && fFloor + 1 === floor);
    if (!occupies) continue;
    for (const c of getFixtureCells(f.type, f.gridX, f.gridZ, f.rotation)) {
      blocked.add(tileKey(c.x, c.z));
    }
  }
  return blocked;
}

/**
 * Returns walkable standing tiles adjacent to a fixture on the specified floor (defaults to fixture.floor).
 */
export function getFixtureAccessTiles(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  fixture: PlacedFixture,
  allowedZone?: RoomZone,
  floorOverride?: number
): GridPoint[] {
  const floor = floorOverride ?? fixture.floor ?? 0;
  const blocked = buildBlockedTileSet(fixtures, undefined, floor);
  const front = getFixtureFrontTiles(fixture.type, fixture.gridX, fixture.gridZ, fixture.rotation);
  const back = getFixtureBackTiles(fixture.type, fixture.gridX, fixture.gridZ, fixture.rotation);
  const cells = getFixtureCells(fixture.type, fixture.gridX, fixture.gridZ, fixture.rotation);
  const sides: GridPoint[] = [];
  for (const c of cells) {
    for (const d of [
      { x: 1, z: 0 },
      { x: -1, z: 0 },
      { x: 0, z: 1 },
      { x: 0, z: -1 },
    ]) {
      const nx = c.x + d.x;
      const nz = c.z + d.z;
      if (cells.some((fc) => fc.x === nx && fc.z === nz)) continue;
      if (!front.some((ft) => ft.x === nx && ft.z === nz) && !back.some((bt) => bt.x === nx && bt.z === nz)) {
        sides.push({ x: nx, z: nz });
      }
    }
  }

  const ordered = [...front, ...sides, ...back];
  const valid: GridPoint[] = [];
  const seen = new Set<string>();

  for (const t of ordered) {
    if (!isOwnedTile(topology, t.x, t.z)) continue;
    const key = tileKey(t.x, t.z);
    if (seen.has(key) || blocked.has(key)) continue;
    seen.add(key);
    if (allowedZone && getTileZone(topology, t.x, t.z, floor) !== allowedZone) continue;
    const touchesOpen = cells.some((fc) => {
      if (Math.abs(fc.x - t.x) + Math.abs(fc.z - t.z) !== 1) return false;
      return getEdgeBetween(topology, fc.x, fc.z, t.x, t.z, floor) === 'open';
    });
    if (!touchesOpen) continue;
    valid.push({ x: t.x, z: t.z, floor });
  }
  return valid;
}

function floorTileKey(floor: number, x: number, z: number): string {
  return `${floor}:${x},${z}`;
}

/**
 * Multi-floor grid BFS pathfinding respecting interior walls, traversable doors,
 * fixture footprints, staircases between adjacent floors, and optional Retail-Floor-only restriction.
 */
export function findGridPath(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  startX: number,
  startZ: number,
  goalTiles: GridPoint[],
  options: { retailOnly?: boolean; startFloor?: number } = {}
): GridPoint[] | null {
  const unlockedFloors = topology.unlockedFloors ?? 1;
  const startFloor = Math.max(0, Math.min(unlockedFloors - 1, options.startFloor ?? 0));

  const blockedByFloor = new Map<number, Set<string>>();
  for (let f = 0; f < unlockedFloors; f++) {
    blockedByFloor.set(f, buildBlockedTileSet(fixtures, undefined, f));
  }

  const sx = Math.max(topology.minTileX, Math.min(topology.maxTileX, Math.floor(startX)));
  const sz = Math.max(topology.minTileZ, Math.min(topology.maxTileZ, Math.floor(startZ)));

  const validGoals = new Set<string>();
  for (const g of goalTiles) {
    const gf = g.floor ?? 0;
    if (gf < 0 || gf >= unlockedFloors) continue;
    if (!isOwnedTile(topology, g.x, g.z)) continue;
    if (blockedByFloor.get(gf)?.has(tileKey(g.x, g.z))) continue;
    if (options.retailOnly && getTileZone(topology, g.x, g.z, gf) !== 'retail') continue;
    validGoals.add(floorTileKey(gf, g.x, g.z));
  }
  if (validGoals.size === 0) return null;

  const startKey = floorTileKey(startFloor, sx, sz);
  if (validGoals.has(startKey)) {
    return [{ x: sx, z: sz, floor: startFloor }];
  }

  // Precompute bidirectional stair portals between floor f and f+1
  const stairLinks = new Map<string, GridPoint[]>();
  const addStairLink = (fromF: number, fromPt: GridPoint, toF: number, toPts: GridPoint[]) => {
    const fk = floorTileKey(fromF, fromPt.x, fromPt.z);
    const list = stairLinks.get(fk) ?? [];
    for (const tp of toPts) {
      if (options.retailOnly && getTileZone(topology, tp.x, tp.z, toF) !== 'retail') continue;
      list.push({ x: tp.x, z: tp.z, floor: toF });
    }
    if (list.length > 0) stairLinks.set(fk, list);
  };

  for (const stair of fixtures) {
    if (stair.type !== 'stairs') continue;
    const fLow = stair.floor ?? 0;
    const fHigh = fLow + 1;
    if (fHigh >= unlockedFloors) continue;
    const lowTiles = getFixtureAccessTiles(
      topology,
      fixtures,
      stair,
      options.retailOnly ? 'retail' : undefined,
      fLow
    );
    const highTiles = getFixtureAccessTiles(
      topology,
      fixtures,
      stair,
      options.retailOnly ? 'retail' : undefined,
      fHigh
    );
    if (lowTiles.length === 0 || highTiles.length === 0) continue;
    for (const lt of lowTiles) addStairLink(fLow, lt, fHigh, highTiles);
    for (const ht of highTiles) addStairLink(fHigh, ht, fLow, lowTiles);
  }

  const queue: Array<{ x: number; z: number; floor: number }> = [
    { x: sx, z: sz, floor: startFloor },
  ];
  const parent = new Map<string, { x: number; z: number; floor: number } | null>();
  parent.set(startKey, null);

  const dirs = [
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 0, z: 1 },
    { x: 0, z: -1 },
  ];

  let foundGoal: { x: number; z: number; floor: number } | null = null;
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const cFloor = curr.floor;
    const blocked = blockedByFloor.get(cFloor)!;

    for (const d of dirs) {
      const nx = curr.x + d.x;
      const nz = curr.z + d.z;
      if (!isOwnedTile(topology, nx, nz)) continue;
      const nKey = floorTileKey(cFloor, nx, nz);
      if (parent.has(nKey)) continue;
      if (blocked.has(tileKey(nx, nz))) continue;
      const edge = getEdgeBetween(topology, curr.x, curr.z, nx, nz, cFloor);
      if (!isEdgeTraversable(edge)) continue;
      if (options.retailOnly && getTileZone(topology, nx, nz, cFloor) !== 'retail') continue;

      parent.set(nKey, curr);
      if (validGoals.has(nKey)) {
        foundGoal = { x: nx, z: nz, floor: cFloor };
        break;
      }
      queue.push({ x: nx, z: nz, floor: cFloor });
    }
    if (foundGoal) break;

    // Cross-floor staircase hops
    const portalTargets = stairLinks.get(floorTileKey(cFloor, curr.x, curr.z));
    if (portalTargets) {
      for (const target of portalTargets) {
        const tf = target.floor ?? 0;
        const nKey = floorTileKey(tf, target.x, target.z);
        if (parent.has(nKey)) continue;
        parent.set(nKey, curr);
        if (validGoals.has(nKey)) {
          foundGoal = { x: target.x, z: target.z, floor: tf };
          break;
        }
        queue.push({ x: target.x, z: target.z, floor: tf });
      }
      if (foundGoal) break;
    }
  }

  if (!foundGoal) return null;

  const path: GridPoint[] = [];
  let cursor: { x: number; z: number; floor: number } | null = foundGoal;
  while (cursor) {
    path.push({ x: cursor.x, z: cursor.z, floor: cursor.floor });
    cursor = parent.get(floorTileKey(cursor.floor, cursor.x, cursor.z)) ?? null;
  }
  path.reverse();
  if (path.length > 1) path.shift();
  return path;
}

/**
 * Checks whether a continuous 2D point on a given floor collides with any solid wall or unowned boundary.
 */
export function isPointBlockedByInteriorWall(
  topology: StoreTopology,
  px: number,
  pz: number,
  radius: number,
  floor = 0
): boolean {
  const wallHalfThick = 0.08 + radius;
  const cx = Math.floor(px);
  const cz = Math.floor(pz);

  // Also ensure point stays strictly within owned tiles (with margin against exterior walls)
  if (!isOwnedTile(topology, cx, cz)) return true;

  for (let ex = cx - 1; ex <= cx + 1; ex++) {
    for (let ez = cz - 1; ez <= cz + 1; ez++) {
      const edge = getHorizontalEdge(topology, ex, ez, floor);
      if (edge !== 'wall' && edge !== 'exterior_wall') continue;
      const closestX = Math.max(ex, Math.min(px, ex + 1));
      const dx = px - closestX;
      const dz = pz - ez;
      if (dx * dx + dz * dz < wallHalfThick * wallHalfThick) return true;
    }
  }

  for (let ex = cx - 1; ex <= cx + 1; ex++) {
    for (let ez = cz - 1; ez <= cz + 1; ez++) {
      const edge = getVerticalEdge(topology, ex, ez, floor);
      if (edge !== 'wall' && edge !== 'exterior_wall') continue;
      const closestZ = Math.max(ez, Math.min(pz, ez + 1));
      const dx = px - ex;
      const dz = pz - closestZ;
      if (dx * dx + dz * dz < wallHalfThick * wallHalfThick) return true;
    }
  }

  return false;
}

/**
 * Finds the nearest unobstructed tile on `floor` (used for entity zone sanity after Build edits).
 */
export function findNearestValidTile(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  fromX: number,
  fromZ: number,
  zone?: RoomZone,
  floor = 0
): GridPoint {
  const blocked = buildBlockedTileSet(fixtures, undefined, floor);
  const ent = getEntranceDoorInfo(topology);
  let best: GridPoint = { x: ent.rightX, z: ent.z, floor };
  let bestDist = Infinity;

  for (let x = topology.minTileX; x <= topology.maxTileX; x++) {
    for (let z = topology.minTileZ; z <= topology.maxTileZ; z++) {
      if (!isOwnedTile(topology, x, z)) continue;
      if (blocked.has(tileKey(x, z))) continue;
      if (zone && getTileZone(topology, x, z, floor) !== zone) continue;
      const d = Math.hypot(x + 0.5 - fromX, z + 0.5 - fromZ);
      if (d < bestDist) {
        bestDist = d;
        best = { x, z, floor };
      }
    }
  }
  return best;
}

export function isPointBlockedByFixture(
  fixtures: PlacedFixture[],
  px: number,
  pz: number,
  radius: number,
  floor = 0
): boolean {
  for (const f of fixtures) {
    const fFloor = f.floor ?? 0;
    const occupies = fFloor === floor || (f.type === 'stairs' && fFloor + 1 === floor);
    if (!occupies) continue;
    const { w, d } = getFixtureDimensions(f.type, f.rotation);
    const minX = f.gridX + 0.06;
    const maxX = f.gridX + w - 0.06;
    const minZ = f.gridZ + 0.06;
    const maxZ = f.gridZ + d - 0.06;
    const closestX = Math.max(minX, Math.min(px, maxX));
    const closestZ = Math.max(minZ, Math.min(pz, maxZ));
    const dx = px - closestX;
    const dz = pz - closestZ;
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}

/**
 * Resolves overlap if an actor ends up inside a placed fixture, wall, or unowned tile on `floor`.
 */
export function resolveActorCollisionEscape(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  px: number,
  pz: number,
  radius: number,
  floor = 0
): { x: number; z: number } {
  if (
    !isPointBlockedByFixture(fixtures, px, pz, radius, floor) &&
    !isPointBlockedByInteriorWall(topology, px, pz, radius, floor)
  ) {
    return { x: px, z: pz };
  }

  let x = px;
  let z = pz;
  const margin = 0.03;

  for (let iter = 0; iter < 4; iter++) {
    let pushed = false;
    for (const f of fixtures) {
      const fFloor = f.floor ?? 0;
      const occupies = fFloor === floor || (f.type === 'stairs' && fFloor + 1 === floor);
      if (!occupies) continue;
      const { w, d } = getFixtureDimensions(f.type, f.rotation);
      const minX = f.gridX + 0.06;
      const maxX = f.gridX + w - 0.06;
      const minZ = f.gridZ + 0.06;
      const maxZ = f.gridZ + d - 0.06;
      const closestX = Math.max(minX, Math.min(x, maxX));
      const closestZ = Math.max(minZ, Math.min(z, maxZ));
      const dx = x - closestX;
      const dz = z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq >= radius * radius) continue;

      pushed = true;
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist + margin;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      } else {
        const dLeft = x - minX;
        const dRight = maxX - x;
        const dTop = z - minZ;
        const dBottom = maxZ - z;
        const m = Math.min(dLeft, dRight, dTop, dBottom);
        if (m === dLeft) x = minX - radius - margin;
        else if (m === dRight) x = maxX + radius + margin;
        else if (m === dTop) z = minZ - radius - margin;
        else z = maxZ + radius + margin;
      }
    }
    if (!pushed) break;
  }

  if (
    !isPointBlockedByFixture(fixtures, x, z, radius, floor) &&
    !isPointBlockedByInteriorWall(topology, x, z, radius, floor)
  ) {
    return { x, z };
  }

  const safeTile = findNearestValidTile(topology, fixtures, px, pz, undefined, floor);
  return { x: safeTile.x + 0.5, z: safeTile.z + 0.5 };
}
