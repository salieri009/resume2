import type { ProjectKey } from '../data/types';

/** Floor / room program codes for SITE 009. */
export type FloorId = 'B2' | 'B1' | 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'R';

export type RoomId = ProjectKey | 'lobby' | 'timeline' | 'core' | 'server' | 'archive' | 'library' | 'roof';

export interface FloorDef {
  id: FloorId;
  label: string;
  /** Rooms available on this floor in the first ship. */
  rooms: { id: RoomId; tag: string; projectKey?: ProjectKey }[];
}

/**
 * Building program — maps spatial zones to resume2 content keys.
 * All rooms in SHIPPED_ROOMS are built; the rail exposes the full set.
 *
 * Ordered by elevation, roof first. Revision B builds the section for real, so
 * the rail now reads as the building reads: descend the list, descend the
 * building. `src/scene/datum.ts` holds the matching floor elevations and must
 * carry the same eight ids.
 */
export const FLOORS: FloorDef[] = [
  {
    id: 'R',
    label: 'Roof',
    rooms: [{ id: 'roof', tag: 'OBS' }],
  },
  {
    id: 'L4',
    label: 'Archive',
    rooms: [
      { id: 'archive', tag: 'ARC' },
      { id: 'library', tag: 'LIB' },
    ],
  },
  {
    id: 'L3',
    label: 'Laboratories · Upper',
    rooms: [
      { id: 'farm', tag: 'A-103 · FARM', projectKey: 'farm' },
      { id: 'gundam', tag: 'A-104 · GUNDAM', projectKey: 'gundam' },
      { id: 'ephemeral', tag: 'A-105 · EPHEMERAL', projectKey: 'ephemeral' },
    ],
  },
  {
    id: 'L2',
    label: 'Laboratories',
    rooms: [
      { id: 'crowd', tag: 'A-101 · CROWD', projectKey: 'crowd' },
      { id: 'iotbay', tag: 'A-102 · IOTBAY', projectKey: 'iotbay' },
    ],
  },
  {
    id: 'L1',
    label: 'Timeline',
    rooms: [{ id: 'timeline', tag: 'CUT · HALL' }],
  },
  {
    id: 'L0',
    label: 'Lobby',
    rooms: [{ id: 'lobby', tag: 'ENTRANCE' }],
  },
  {
    id: 'B1',
    label: 'Infrastructure',
    rooms: [{ id: 'core', tag: 'MECH · CORE' }],
  },
  {
    id: 'B2',
    label: 'Server',
    rooms: [{ id: 'server', tag: 'SYS · GITHUB' }],
  },
];

/** Every room in the program is built (Wave 4 closes the set). */
export const SHIPPED_ROOMS: RoomId[] = [
  'lobby',
  'crowd',
  'iotbay',
  'farm',
  'gundam',
  'ephemeral',
  'timeline',
  'core',
  'server',
  'archive',
  'library',
  'roof',
];

/** Project bound to a room, if the room exhibits one. */
export function projectKeyOf(room: RoomId): ProjectKey | undefined {
  for (const f of FLOORS) {
    const r = f.rooms.find((r) => r.id === room);
    if (r?.projectKey) return r.projectKey;
  }
  return undefined;
}

/** Rail tag of a room (leader-note register). */
export function tagOf(room: RoomId): string {
  for (const f of FLOORS) {
    const r = f.rooms.find((r) => r.id === room);
    if (r) return r.tag;
  }
  return room.toUpperCase();
}

export function floorOfRoom(room: RoomId): FloorId {
  for (const f of FLOORS) {
    if (f.rooms.some((r) => r.id === room)) return f.id;
  }
  return 'L0';
}

/**
 * The room a floor opens on when the floor itself is what was chosen.
 *
 * Two instruments now select a floor rather than a room — the gauge and the
 * slabs (bible 08's "the model is the second instrument") — and both have to
 * land in the same place, or the same floor means two things depending on
 * which one you touched. `null` for a floor with nothing built on it.
 */
export function firstRoomOf(floor: FloorId): RoomId | null {
  const f = FLOORS.find((x) => x.id === floor);
  return f?.rooms.find((r) => SHIPPED_ROOMS.includes(r.id))?.id ?? null;
}

/** The floor's own label, for the leader note the slabs raise on hover. */
export function labelOf(floor: FloorId): string {
  return FLOORS.find((f) => f.id === floor)?.label ?? floor;
}

export interface SiteAddress {
  floor: FloorId;
  room: RoomId;
  /** Which stop of the room's floor — a hall stage, deep-linkable. */
  stop: number;
}

/**
 * Read an address out of a hash, or `null` if the hash is not one of ours.
 *
 * The null case is load-bearing and used to be a silent redirect. The skip
 * link is a real anchor (`href="#site-main"`), so activating it fired
 * `hashchange`; this function answered `{L0, lobby}` for it, and the listener
 * duly ejected the visitor from whatever room they were reading — an
 * accessibility affordance wired as destructive navigation, which also left the
 * address bar reading `#site-main` while the view showed the lobby. A hash we
 * do not recognise is not an address, and the right answer to it is nothing.
 */
export function parseHash(hash: string): SiteAddress | null {
  const raw = hash.replace(/^#\/?/, '').trim();
  if (!raw) return { floor: 'L0', room: 'lobby', stop: 0 };
  const [a, b, c] = raw.split('/');
  const floor = FLOORS.find((f) => f.id === a)?.id;
  if (!floor) return null;
  const stop = c !== undefined && /^\d+$/.test(c) ? Number(c) : 0;
  if (b) {
    // The room wins over the floor segment, which is what heals old bookmarks:
    // Revision B moved farm/gundam/ephemeral from L2 to L3, and `#/L2/farm`
    // still resolves — to L3 — because the floor is derived, never trusted.
    const room = FLOORS.flatMap((f) => f.rooms).find((r) => r.id === b);
    if (room) return { floor: floorOfRoom(room.id), room: room.id, stop };
    return null;
  }
  const first = FLOORS.find((f) => f.id === floor)?.rooms[0];
  return { floor, room: first?.id ?? 'lobby', stop };
}

/**
 * The address of the last state, which has a view but no floor of its own.
 *
 * It is deliberately the one address in the site that does not survive a
 * reload. `parseHash` does not recognise `end` as a floor, so a cold load
 * through it answers `null`, the visitor arrives at the lobby, and `finishBoot`
 * replaces the hash — no URL/view mismatch, just no deep link. That is the
 * right answer rather than an oversight: `#/end` is not a place, it is what is
 * left after the building has been undrawn, and a set that opens already
 * rolled up has nothing to say. Every other station is linkable precisely
 * because it is somewhere you can stand.
 */
export const END_HASH = '#/end';

export function toHash(floor: FloorId, room: RoomId, stop = 0): string {
  const base = room === 'lobby' ? `#/${floor}` : `#/${floor}/${room}`;
  return stop > 0 ? `${base}/${stop}` : base;
}
