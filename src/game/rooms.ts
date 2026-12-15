import { FIXTURES } from './catalog';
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
} from './types';

export function edgeKey(x: number, z: number): string {
  return `${x},${z}`;
}

export function tileKey(x: number, z: number): string {
  return `${x},${z}`;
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

export function getEntranceDoorColumns(gridWidth: number): [number, number] {
  const mid = Math.floor(gridWidth / 2);
  return [mid - 1, mid];
}

export function getEntranceCoords(gridWidth: number, gridDepth: number): { x: number; z: number } {
  return {
    x: Math.floor(gridWidth / 2),
    z: gridDepth - 1,
  };
}

export function isEntranceClearanceCell(
  gridWidth: number,
  gridDepth: number,
  x: number,
  z: number
): boolean {
  const [c0, c1] = getEntranceDoorColumns(gridWidth);
  return (x === c0 || x === c1) && (z === gridDepth - 1 || z === gridDepth - 2);
}

export function createStarterTopology(gridWidth = 10, gridDepth = 10): StoreTopology {
  const horizontalEdges: Record<string, EdgeType> = {};
  const verticalEdges: Record<string, EdgeType> = {};
  const tileZones: Record<string, RoomZone> = {};

  const [doorLeft, doorRight] = getEntranceDoorColumns(gridWidth);

  for (let x = 0; x < gridWidth; x++) {
    horizontalEdges[edgeKey(x, 0)] = 'exterior_wall';
    horizontalEdges[edgeKey(x, gridDepth)] =
      x === doorLeft || x === doorRight ? 'entrance_door' : 'exterior_wall';
    for (let z = 1; z < gridDepth; z++) {
      horizontalEdges[edgeKey(x, z)] = 'open';
    }
  }

  for (let z = 0; z < gridDepth; z++) {
    verticalEdges[edgeKey(0, z)] = 'exterior_wall';
    verticalEdges[edgeKey(gridWidth, z)] = 'exterior_wall';
    for (let x = 1; x < gridWidth; x++) {
      verticalEdges[edgeKey(x, z)] = 'open';
    }
  }

  // Verified Starter 4x2 Rear-Left Storage Room (x=0..3, z=0..1) with South Door at H(1,2)
  verticalEdges[edgeKey(4, 0)] = 'wall';
  verticalEdges[edgeKey(4, 1)] = 'wall';
  horizontalEdges[edgeKey(0, 2)] = 'wall';
  horizontalEdges[edgeKey(1, 2)] = 'door';
  horizontalEdges[edgeKey(2, 2)] = 'wall';
  horizontalEdges[edgeKey(3, 2)] = 'wall';

  for (let x = 0; x < gridWidth; x++) {
    for (let z = 0; z < gridDepth; z++) {
      tileZones[tileKey(x, z)] = x <= 3 && z <= 1 ? 'storage' : 'retail';
    }
  }

  return {
    gridWidth,
    gridDepth,
    horizontalEdges,
    verticalEdges,
    tileZones,
    topologyVersion: 1,
  };
}

export function getHorizontalEdge(topology: StoreTopology, x: number, z: number): EdgeType {
  return topology.horizontalEdges[edgeKey(x, z)] ?? 'open';
}

export function getVerticalEdge(topology: StoreTopology, x: number, z: number): EdgeType {
  return topology.verticalEdges[edgeKey(x, z)] ?? 'open';
}

export function getEdgeBetween(
  topology: StoreTopology,
  ax: number,
  az: number,
  bx: number,
  bz: number
): EdgeType {
  if (ax === bx && bz === az + 1) return getHorizontalEdge(topology, ax, bz);
  if (ax === bx && az === bz + 1) return getHorizontalEdge(topology, ax, az);
  if (az === bz && bx === ax + 1) return getVerticalEdge(topology, bx, az);
  if (az === bz && ax === bx + 1) return getVerticalEdge(topology, ax, az);
  return 'exterior_wall';
}

export function isEdgeBlockingRoom(edge: EdgeType): boolean {
  return edge !== 'open';
}

export function isEdgeTraversable(edge: EdgeType): boolean {
  return edge === 'open' || edge === 'door' || edge === 'entrance_door';
}

/**
 * Deterministic 4-neighbor flood-fill room detection.
 * Walls AND doors separate rooms; supports rectangular, L-shaped, and irregular rooms.
 */
export function detectRooms(topology: StoreTopology, fixtures: PlacedFixture[]): RoomInfo[] {
  const { gridWidth, gridDepth, tileZones } = topology;
  const visited = new Set<string>();
  const rooms: RoomInfo[] = [];

  const fixtureTileMap = new Map<string, string>();
  for (const f of fixtures) {
    for (const c of getFixtureCells(f.type, f.gridX, f.gridZ, f.rotation)) {
      fixtureTileMap.set(tileKey(c.x, c.z), f.id);
    }
  }

  const dirs: GridPoint[] = [
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 0, z: 1 },
    { x: 0, z: -1 },
  ];

  for (let z = 0; z < gridDepth; z++) {
    for (let x = 0; x < gridWidth; x++) {
      const startKey = tileKey(x, z);
      if (visited.has(startKey)) continue;

      const queue: GridPoint[] = [{ x, z }];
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
        if (isEntranceClearanceCell(gridWidth, gridDepth, curr.x, curr.z)) {
          isEntranceRoom = true;
        }
        const fId = fixtureTileMap.get(tileKey(curr.x, curr.z));
        if (fId) roomFixtures.add(fId);

        const tz = tileZones[tileKey(curr.x, curr.z)] ?? 'retail';
        if (tz === 'storage') storageVotes++;
        else retailVotes++;

        for (const d of dirs) {
          const nx = curr.x + d.x;
          const nz = curr.z + d.z;
          if (nx < 0 || nz < 0 || nx >= gridWidth || nz >= gridDepth) continue;
          const nKey = tileKey(nx, nz);
          if (visited.has(nKey)) continue;
          const edge = getEdgeBetween(topology, curr.x, curr.z, nx, nz);
          if (isEdgeBlockingRoom(edge)) continue;
          visited.add(nKey);
          queue.push({ x: nx, z: nz });
        }
      }

      // Entrance room is strictly locked to Retail Floor
      const zone: RoomZone = isEntranceRoom
        ? 'retail'
        : storageVotes > retailVotes
        ? 'storage'
        : 'retail';

      // Stable room ID derived from canonical top-leftmost cell
      cells.sort((a, b) => (a.z !== b.z ? a.z - b.z : a.x - b.x));
      const anchor = cells[0];
      rooms.push({
        id: `room-${anchor.x}-${anchor.z}`,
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

export function getRoomAtTile(
  rooms: RoomInfo[],
  x: number,
  z: number
): RoomInfo | null {
  for (const r of rooms) {
    if (r.cells.some((c) => c.x === x && c.z === z)) return r;
  }
  return null;
}

export function getTileZone(topology: StoreTopology, x: number, z: number): RoomZone {
  return topology.tileZones[tileKey(x, z)] ?? 'retail';
}

export function syncTileZonesFromRooms(
  topology: StoreTopology,
  rooms: RoomInfo[]
): StoreTopology {
  const nextTileZones: Record<string, RoomZone> = { ...topology.tileZones };
  for (const room of rooms) {
    for (const c of room.cells) {
      nextTileZones[tileKey(c.x, c.z)] = room.zone;
    }
  }
  return {
    ...topology,
    tileZones: nextTileZones,
  };
}

export function setRoomZone(
  state: StoreState,
  roomId: string,
  targetZone: RoomZone
): { state: StoreState; ok: boolean; error?: string } {
  const rooms = detectRooms(state.topology, state.fixtures);
  const room = rooms.find((r) => r.id === roomId);
  if (!room) return { state, ok: false, error: 'Room not found' };
  if (room.zone === targetZone) return { state, ok: true };

  if (room.isEntranceRoom && targetZone === 'storage') {
    return {
      state,
      ok: false,
      error: 'Entrance Room is locked to Retail Floor so shoppers can enter.',
    };
  }

  // Validate every fixture inside the room against the target zone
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

  const nextTileZones = { ...state.topology.tileZones };
  for (const c of room.cells) {
    nextTileZones[tileKey(c.x, c.z)] = targetZone;
  }

  return {
    ok: true,
    state: {
      ...state,
      topology: {
        ...state.topology,
        tileZones: nextTileZones,
        topologyVersion: state.topology.topologyVersion + 1,
      },
    },
  };
}

export interface EdgeSpec {
  orientation: 'h' | 'v';
  x: number;
  z: number;
}

export function isInteriorEdge(topology: StoreTopology, edge: EdgeSpec): boolean {
  if (edge.orientation === 'h') {
    return edge.x >= 0 && edge.x < topology.gridWidth && edge.z >= 1 && edge.z < topology.gridDepth;
  }
  return edge.x >= 1 && edge.x < topology.gridWidth && edge.z >= 0 && edge.z < topology.gridDepth;
}

export function getEdgeType(topology: StoreTopology, edge: EdgeSpec): EdgeType {
  return edge.orientation === 'h'
    ? getHorizontalEdge(topology, edge.x, edge.z)
    : getVerticalEdge(topology, edge.x, edge.z);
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

export function validateEdgeEdit(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  edge: EdgeSpec,
  nextType: 'open' | 'wall' | 'door'
): PlacementValidation {
  if (!isInteriorEdge(topology, edge)) {
    return { valid: false, reason: 'Exterior perimeter walls cannot be modified' };
  }

  const [tA, tB] = getAdjacentTilesForEdge(edge);

  // Check if edge bisects any multi-tile fixture
  if (nextType === 'wall' || nextType === 'door') {
    for (const f of fixtures) {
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

  // Simulate topology change to guard against conflicting room merges
  if (nextType === 'open') {
    const simTopo: StoreTopology = {
      ...topology,
      horizontalEdges: { ...topology.horizontalEdges },
      verticalEdges: { ...topology.verticalEdges },
    };
    if (edge.orientation === 'h') {
      simTopo.horizontalEdges[edgeKey(edge.x, edge.z)] = 'open';
    } else {
      simTopo.verticalEdges[edgeKey(edge.x, edge.z)] = 'open';
    }
    const mergedRooms = detectRooms(simTopo, fixtures);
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
  ignoreFixtureId?: string
): PlacementValidation {
  const def = FIXTURES[type];
  const cells = getFixtureCells(type, gridX, gridZ, rotation);

  for (const cell of cells) {
    if (cell.x < 0 || cell.z < 0 || cell.x >= state.gridWidth || cell.z >= state.gridDepth) {
      return { valid: false, reason: 'Outside store floor' };
    }
    if (isEntranceClearanceCell(state.gridWidth, state.gridDepth, cell.x, cell.z)) {
      return { valid: false, reason: 'Keep entrance vestibule clear' };
    }
  }

  // Must not straddle an interior wall or door
  if (cells.length === 2) {
    const edge = getEdgeBetween(
      state.topology,
      cells[0].x,
      cells[0].z,
      cells[1].x,
      cells[1].z
    );
    if (edge !== 'open') {
      return { valid: false, reason: 'Cannot place across a wall or door' };
    }
  }

  // Must not block an interior doorway tile
  for (const cell of cells) {
    const north = getHorizontalEdge(state.topology, cell.x, cell.z);
    const south = getHorizontalEdge(state.topology, cell.x, cell.z + 1);
    const west = getVerticalEdge(state.topology, cell.x, cell.z);
    const east = getVerticalEdge(state.topology, cell.x + 1, cell.z);
    if (north === 'door' || south === 'door' || west === 'door' || east === 'door') {
      return { valid: false, reason: 'Keep interior doorway clearance open' };
    }
  }

  // Zone check across every occupied cell
  const rooms = detectRooms(state.topology, state.fixtures);
  for (const cell of cells) {
    const room = getRoomAtTile(rooms, cell.x, cell.z);
    const zone = room ? room.zone : getTileZone(state.topology, cell.x, cell.z);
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

  // Occupancy check
  for (const existing of state.fixtures) {
    if (ignoreFixtureId && existing.id === ignoreFixtureId) continue;
    const existingCells = getFixtureCells(
      existing.type,
      existing.gridX,
      existing.gridZ,
      existing.rotation
    );
    for (const c of cells) {
      if (existingCells.some((ec) => ec.x === c.x && ec.z === c.z)) {
        return { valid: false, reason: 'Tile already occupied' };
      }
    }
  }

  return { valid: true };
}

/**
 * Exact Expansion Migration Procedure (10x10 -> 12x12 -> 14x14):
 * Strips old East/South perimeters cleanly to 'open', installs new perimeters,
 * and relocates entrance doors to the new south center without moving interior rooms/fixtures.
 */
export function expandTopology(
  topology: StoreTopology,
  newWidth: number,
  newDepth: number
): StoreTopology {
  const oldW = topology.gridWidth;
  const oldD = topology.gridDepth;
  const horizontalEdges: Record<string, EdgeType> = { ...topology.horizontalEdges };
  const verticalEdges: Record<string, EdgeType> = { ...topology.verticalEdges };
  const tileZones: Record<string, RoomZone> = { ...topology.tileZones };

  // Strip old East & South exterior perimeters cleanly to 'open'
  for (let z = 0; z < oldD; z++) {
    verticalEdges[edgeKey(oldW, z)] = 'open';
  }
  for (let x = 0; x < oldW; x++) {
    horizontalEdges[edgeKey(x, oldD)] = 'open';
  }

  const [doorLeft, doorRight] = getEntranceDoorColumns(newWidth);

  for (let x = 0; x < newWidth; x++) {
    for (let z = 0; z < newDepth; z++) {
      if (!(tileKey(x, z) in tileZones)) {
        tileZones[tileKey(x, z)] = 'retail';
      }
    }
  }

  for (let x = 0; x < newWidth; x++) {
    horizontalEdges[edgeKey(x, 0)] = 'exterior_wall';
    horizontalEdges[edgeKey(x, newDepth)] =
      x === doorLeft || x === doorRight ? 'entrance_door' : 'exterior_wall';
    for (let z = 1; z < newDepth; z++) {
      if (!(edgeKey(x, z) in horizontalEdges)) {
        horizontalEdges[edgeKey(x, z)] = 'open';
      }
    }
  }

  for (let z = 0; z < newDepth; z++) {
    verticalEdges[edgeKey(0, z)] = 'exterior_wall';
    verticalEdges[edgeKey(newWidth, z)] = 'exterior_wall';
    for (let x = 1; x < newWidth; x++) {
      if (!(edgeKey(x, z) in verticalEdges)) {
        verticalEdges[edgeKey(x, z)] = 'open';
      }
    }
  }

  return {
    gridWidth: newWidth,
    gridDepth: newDepth,
    horizontalEdges,
    verticalEdges,
    tileZones,
    topologyVersion: topology.topologyVersion + 1,
  };
}

export function buildBlockedTileSet(
  fixtures: PlacedFixture[],
  ignoreFixtureId?: string
): Set<string> {
  const blocked = new Set<string>();
  for (const f of fixtures) {
    if (ignoreFixtureId && f.id === ignoreFixtureId) continue;
    for (const c of getFixtureCells(f.type, f.gridX, f.gridZ, f.rotation)) {
      blocked.add(tileKey(c.x, c.z));
    }
  }
  return blocked;
}

/**
 * Returns walkable standing tiles adjacent to a fixture (preferring its front access face).
 */
export function getFixtureAccessTiles(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  fixture: PlacedFixture,
  allowedZone?: RoomZone
): GridPoint[] {
  const blocked = buildBlockedTileSet(fixtures);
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
    if (t.x < 0 || t.z < 0 || t.x >= topology.gridWidth || t.z >= topology.gridDepth) continue;
    const key = tileKey(t.x, t.z);
    if (seen.has(key) || blocked.has(key)) continue;
    seen.add(key);
    if (allowedZone && getTileZone(topology, t.x, t.z) !== allowedZone) continue;
    // Must not be separated from all fixture cells by a solid wall
    const touchesOpen = cells.some((fc) => {
      if (Math.abs(fc.x - t.x) + Math.abs(fc.z - t.z) !== 1) return false;
      return getEdgeBetween(topology, fc.x, fc.z, t.x, t.z) === 'open';
    });
    if (!touchesOpen) continue;
    valid.push(t);
  }
  return valid;
}

/**
 * Grid BFS pathfinding respecting interior walls, traversable doors, fixture footprints,
 * and optional Retail-Floor-only restriction (used strictly for Customers).
 */
export function findGridPath(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  startX: number,
  startZ: number,
  goalTiles: GridPoint[],
  options: { retailOnly?: boolean } = {}
): GridPoint[] | null {
  const { gridWidth, gridDepth } = topology;
  const blocked = buildBlockedTileSet(fixtures);

  const sx = Math.max(0, Math.min(gridWidth - 1, Math.floor(startX)));
  const sz = Math.max(0, Math.min(gridDepth - 1, Math.floor(startZ)));

  const validGoals = new Set<string>();
  for (const g of goalTiles) {
    if (g.x < 0 || g.z < 0 || g.x >= gridWidth || g.z >= gridDepth) continue;
    if (blocked.has(tileKey(g.x, g.z))) continue;
    if (options.retailOnly && getTileZone(topology, g.x, g.z) !== 'retail') continue;
    validGoals.add(tileKey(g.x, g.z));
  }
  if (validGoals.size === 0) return null;

  const startKey = tileKey(sx, sz);
  if (validGoals.has(startKey)) {
    return [{ x: sx, z: sz }];
  }

  const queue: GridPoint[] = [{ x: sx, z: sz }];
  const parent = new Map<string, GridPoint | null>();
  parent.set(startKey, null);

  const dirs: GridPoint[] = [
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 0, z: 1 },
    { x: 0, z: -1 },
  ];

  let foundGoal: GridPoint | null = null;
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const d of dirs) {
      const nx = curr.x + d.x;
      const nz = curr.z + d.z;
      if (nx < 0 || nz < 0 || nx >= gridWidth || nz >= gridDepth) continue;
      const nKey = tileKey(nx, nz);
      if (parent.has(nKey)) continue;
      if (blocked.has(nKey)) continue;
      const edge = getEdgeBetween(topology, curr.x, curr.z, nx, nz);
      if (!isEdgeTraversable(edge)) continue;
      if (options.retailOnly && getTileZone(topology, nx, nz) !== 'retail') continue;

      parent.set(nKey, curr);
      if (validGoals.has(nKey)) {
        foundGoal = { x: nx, z: nz };
        break;
      }
      queue.push({ x: nx, z: nz });
    }
    if (foundGoal) break;
  }

  if (!foundGoal) return null;

  const path: GridPoint[] = [];
  let cursor: GridPoint | null = foundGoal;
  while (cursor) {
    path.push(cursor);
    cursor = parent.get(tileKey(cursor.x, cursor.z)) ?? null;
  }
  path.reverse();
  // Drop starting tile if path has >1 steps so actors move directly to next waypoint
  if (path.length > 1) path.shift();
  return path;
}

/**
 * Checks whether a continuous 2D point collides with any solid interior wall segment.
 */
export function isPointBlockedByInteriorWall(
  topology: StoreTopology,
  px: number,
  pz: number,
  radius: number
): boolean {
  const wallHalfThick = 0.08 + radius;
  const cx = Math.floor(px);
  const cz = Math.floor(pz);

  // Check horizontal edges near cz and cz+1
  for (let ex = Math.max(0, cx - 1); ex <= Math.min(topology.gridWidth - 1, cx + 1); ex++) {
    for (let ez = Math.max(1, cz); ez <= Math.min(topology.gridDepth - 1, cz + 1); ez++) {
      const edge = getHorizontalEdge(topology, ex, ez);
      if (edge !== 'wall') continue;
      const closestX = Math.max(ex, Math.min(px, ex + 1));
      const dx = px - closestX;
      const dz = pz - ez;
      if (dx * dx + dz * dz < wallHalfThick * wallHalfThick) return true;
    }
  }

  // Check vertical edges near cx and cx+1
  for (let ex = Math.max(1, cx); ex <= Math.min(topology.gridWidth - 1, cx + 1); ex++) {
    for (let ez = Math.max(0, cz - 1); ez <= Math.min(topology.gridDepth - 1, cz + 1); ez++) {
      const edge = getVerticalEdge(topology, ex, ez);
      if (edge !== 'wall') continue;
      const closestZ = Math.max(ez, Math.min(pz, ez + 1));
      const dx = px - ex;
      const dz = pz - closestZ;
      if (dx * dx + dz * dz < wallHalfThick * wallHalfThick) return true;
    }
  }

  return false;
}

/**
 * Finds the nearest unobstructed Retail Floor tile (used for entity zone sanity after Build edits).
 */
export function findNearestValidTile(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  fromX: number,
  fromZ: number,
  zone?: RoomZone
): GridPoint {
  const blocked = buildBlockedTileSet(fixtures);
  let best: GridPoint = { x: Math.floor(topology.gridWidth / 2), z: topology.gridDepth - 2 };
  let bestDist = Infinity;

  for (let x = 0; x < topology.gridWidth; x++) {
    for (let z = 0; z < topology.gridDepth; z++) {
      if (blocked.has(tileKey(x, z))) continue;
      if (zone && getTileZone(topology, x, z) !== zone) continue;
      const d = Math.hypot(x + 0.5 - fromX, z + 0.5 - fromZ);
      if (d < bestDist) {
        bestDist = d;
        best = { x, z };
      }
    }
  }
  return best;
}

export function isPointBlockedByFixture(
  fixtures: PlacedFixture[],
  px: number,
  pz: number,
  radius: number
): boolean {
  for (const f of fixtures) {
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
 * Resolves overlap if an actor (e.g. the player) ends up inside a placed fixture or wall,
 * pushing them out along the shortest clear escape vector or moving to the nearest open tile.
 */
export function resolveActorCollisionEscape(
  topology: StoreTopology,
  fixtures: PlacedFixture[],
  px: number,
  pz: number,
  radius: number
): { x: number; z: number } {
  if (
    !isPointBlockedByFixture(fixtures, px, pz, radius) &&
    !isPointBlockedByInteriorWall(topology, px, pz, radius)
  ) {
    return { x: px, z: pz };
  }

  let x = px;
  let z = pz;
  const margin = 0.03;

  for (let iter = 0; iter < 4; iter++) {
    let pushed = false;
    for (const f of fixtures) {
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
        // Point is strictly inside the fixture AABB: push out across nearest face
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

  const inGridBounds =
    x >= radius + 0.08 &&
    x <= topology.gridWidth - radius - 0.08 &&
    z >= radius + 0.08 &&
    z <= topology.gridDepth - radius - 0.08;

  if (
    inGridBounds &&
    !isPointBlockedByFixture(fixtures, x, z, radius) &&
    !isPointBlockedByInteriorWall(topology, x, z, radius)
  ) {
    return { x, z };
  }

  const safeTile = findNearestValidTile(topology, fixtures, px, pz);
  return { x: safeTile.x + 0.5, z: safeTile.z + 0.5 };
}

