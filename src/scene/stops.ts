import { FLOORS, type FloorId, type RoomId } from '../building/program';
import { anchorPosition, LAB_ANCHORS } from './anchors';

/**
 * REVISION C — the stops.
 *
 * A floor is a station; the things on it are *stops* along it. That is not a
 * new idea, it is the model bible 05 already wrote for two floors and never
 * generalised: the timeline hall is "frontal elevation; **lateral pan with
 * stops**" and the archive and library are "**one westward pan** between the
 * two rooms". Everywhere else the same relationship was built as separate
 * hand-composed camera stations, which is how the laboratories drifted into
 * five different scales and a mirrored pair that mirrored in no axis.
 *
 * With stops, the camera stops having an opinion about any of it. A floor has
 * one pose; a stop slides it sideways. Two consequences worth naming:
 *
 * · **The mirror moves from the camera into the building.** Crowd and iotbay
 *   are symmetric because their plinths are, not because two poses were
 *   composed as reflections. Bible 05's "mirrored labs mirror" is satisfied by
 *   the anchors and needs no camera work — amendment noted in that chapter.
 *
 * · **Adding an exhibit costs no camera work at all.** A room appears in
 *   `program.ts`, its anchor appears in `anchors.ts`, and it is a stop.
 */

/** The L1 hall's four plinth centres on X, in metres. */
export const TIMELINE_STOPS = [-2.7, -0.9, 0.9, 2.7] as const;

export interface Stop {
  /** The room this stop reads, for the address and the wall label. */
  room: RoomId;
  /** Where the camera slides to, in plan. */
  x: number;
  z: number;
}

/**
 * A floor's stops, left to right along the section's long axis.
 *
 * Ordered by x so the gauge's ticks and the lateral pan agree with what the
 * eye does: reading a floor is reading it across.
 */
export function stopsOf(level: FloorId): Stop[] {
  const floor = FLOORS.find((f) => f.id === level);
  if (!floor) return [{ room: 'lobby', x: 0, z: 0 }];

  /* The hall's stops are its four stages, not its one room: the timeline is a
     single exhibit read in four positions, which is the one place where a stop
     is a state of the room rather than a different room. */
  if (level === 'L1') {
    return TIMELINE_STOPS.map((x) => ({ room: 'timeline' as RoomId, x, z: 0 }));
  }

  const placed = floor.rooms
    .map((r) => {
      const anchor = LAB_ANCHORS[r.id];
      if (!anchor) return null;
      const [x, , z] = anchorPosition(anchor);
      return { room: r.id, x, z };
    })
    .filter((s): s is Stop => s !== null);

  if (placed.length) return placed.sort((a, b) => a.x - b.x);

  /* Floors whose exhibit is the room itself — the lobby, the two basements,
     the roof — hold one stop on the section's centre line. */
  return floor.rooms.map((r) => ({ room: r.id, x: 0, z: 0 }));
}

/** Which stop of its floor a room occupies. −1 if the room is not on it. */
export function stopIndexOf(level: FloorId, room: RoomId): number {
  return stopsOf(level).findIndex((s) => s.room === room);
}

/** How many stops a floor holds — what the gauge draws as ticks. */
export function stopCount(level: FloorId): number {
  return stopsOf(level).length;
}
