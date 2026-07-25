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

export const LAB_ANCHORS: Partial<Record<RoomId, RoomAnchor>> = {
  // L2 — the two ground-register laboratories, set on a diagonal so neither
  // sits in the other's elevation.
  crowd: { level: 'L2', offset: [-1.9, 0, -1.3], note: [1.7, 0.9, 1.2] },
  iotbay: { level: 'L2', offset: [1.7, 0, 0.4], note: [1.9, 0.9, 0.95] },
  // L3 — three exhibits on one plate: the house west, the greenhouse centre-
  // north, the pavilion east where the curtain light reaches it.
  gundam: { level: 'L3', offset: [-2.4, 0, -1.0], note: [0.9, 1.3, 0.8] },
  farm: { level: 'L3', offset: [0.2, 0, -1.8], note: [1.2, 1.5, 1.0] },
  ephemeral: { level: 'L3', offset: [2.6, 0, 0.2], note: [1.3, 1.4, 1.1] },
};

/** World position of an exhibit — the level's floor plus its local offset. */
export function anchorPosition(a: ExhibitSpot): [number, number, number] {
  return [a.offset[0], floorY(a.level) + a.offset[1], a.offset[2]];
}

export const LAB_ORDER: RoomId[] = ['crowd', 'iotbay', 'farm', 'gundam', 'ephemeral'];
