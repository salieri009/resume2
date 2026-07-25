import type { RoomId } from '../building/program';
import { floorY, type ExhibitSpot } from './datum';

/**
 * Where each laboratory's block stands inside the shell.
 *
 * Revision B: anchors are stated as a level plus a floor-local offset, never as
 * a world height — so a storey height can move in `datum.ts` and the exhibits
 * follow. `offset[1]` is 0 for anything standing on its floor, which is
 * everything: room components are authored with their plinth's underside at
 * local y = 0.
 *
 * Before Revision B the five labs shared one 3.4 m volume and were stacked
 * along Z to stay out of each other's way; two of them also floated 0.45 m
 * above the slab they were supposed to sit on. On real floor plates they sit
 * side by side, clear of the atrium slot (which opens at z = 1.5) and clear of
 * the 120 mm walls. Plinth footprints they are laid out against:
 * crowd 3.2 × 2.4 · iotbay 3.6 × 1.9 · farm 2.2 × 2.0 · gundam 1.6 × 1.6 ·
 * ephemeral 2.4 × 2.2.
 *
 * `note` is the local-space anchor of the hover leader note.
 */
export interface RoomAnchor extends ExhibitSpot {
  note: [number, number, number];
}

/**
 * The clear zone on a floor plate, after the structure takes its share:
 * x ∈ [−3.49, 3.49] and z ∈ [−2.49, 2.49] (the 220 mm columns on the ±3.6 and
 * ±2.6 bay lines), less the atrium slot from z = 1.5 south. Everything below is
 * laid out inside it, checked against the plinth footprints above.
 */
export const LAB_ANCHORS: Partial<Record<RoomId, RoomAnchor>> = {
  // L2 — two laboratories on one plate, offset in x so neither stands in the
  // other's elevation. Crowd sits west; its training annex hangs 0.2 m *past*
  // the west facade, through an open bay between piers. That is not a
  // collision, it is the room's argument made structural: the annex is off the
  // plinth because "training happens elsewhere, on rented ground", and outside
  // the envelope is the most literal reading of elsewhere the building has.
  crowd: { level: 'L2', offset: [-1.85, 0, -0.55], note: [1.7, 0.9, 1.2] },
  iotbay: { level: 'L2', offset: [1.65, 0, 0.5], note: [1.9, 0.9, 0.95] },
  // L3 — three exhibits in a row across the plate, on the one z line, so the
  // upper laboratory floor reads as a gallery rather than a scatter: the house
  // west, the greenhouse centre, the pavilion east.
  gundam: { level: 'L3', offset: [-2.6, 0, -1.0], note: [0.9, 1.3, 0.8] },
  farm: { level: 'L3', offset: [-0.4, 0, -1.0], note: [1.2, 1.5, 1.0] },
  ephemeral: { level: 'L3', offset: [2.2, 0, -1.0], note: [1.3, 1.4, 1.1] },
};

/** World position of an exhibit — the level's floor plus its local offset. */
export function anchorPosition(a: ExhibitSpot): [number, number, number] {
  return [a.offset[0], floorY(a.level) + a.offset[1], a.offset[2]];
}

export const LAB_ORDER: RoomId[] = ['crowd', 'iotbay', 'farm', 'gundam', 'ephemeral'];
