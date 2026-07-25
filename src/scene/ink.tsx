import { Edges } from '@react-three/drei';
import { createContext, useContext } from 'react';
import * as THREE from 'three';
import { usePalette } from './palette';

/**
 * The drawn layer — everything in the building that is a line rather than a
 * mass. Bible 02's blueprint layer, and the juror's answer to "minimal 3D
 * building is becoming a genre": the line-weight hierarchy is the whole
 * interaction language, so it lives in one file with one owner.
 */

/**
 * Overrides the resting edge-ink color for a subtree. Null = the palette's
 * graphite (the default). The exit teardown provides a blueprint tint here so
 * the whole shell's edges recolor at once without prop-drilling.
 */
export const EdgeInkContext = createContext<string | null>(null);

/** Partial polyline along a path — the ink-on technique (boot footprint, flow traces). */
export function partialPolyline(points: THREE.Vector3[], t: number): THREE.Vector3[] {
  if (t >= 0.999) return points;
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const l = points[i].distanceTo(points[i + 1]);
    lens.push(l);
    total += l;
  }
  let remain = t * total;
  const out: THREE.Vector3[] = [points[0].clone()];
  for (let i = 0; i < lens.length; i++) {
    if (remain <= 0) break;
    if (remain >= lens[i]) {
      out.push(points[i + 1].clone());
      remain -= lens[i];
    } else {
      out.push(new THREE.Vector3().lerpVectors(points[i], points[i + 1], remain / lens[i]));
      remain = 0;
    }
  }
  return out.length >= 2 ? out : [points[0], points[0].clone()];
}

/**
 * Resting line weights by structural role (bible 02 · the strict hierarchy).
 *
 * A single weight was legible on a 3.4 m box. Across a 24 m section it is not:
 * eight slab edges, fourteen columns and a mullion grid drawn at one weight
 * read as noise. The drafting answer is the drafting hierarchy — the heavier
 * the line, the more load-bearing the thing it describes.
 */
export const INK_WEIGHT = {
  /** The footprint and the cut — the drawing's own boundary. */
  footprint: 1.8,
  /** Floor plates: the section's rhythm, and what the eye counts. */
  slab: 1.2,
  /** Walls, columns, the primary structure. */
  wall: 1.0,
  /** Glazing bars and other secondary members. */
  mullion: 0.7,
  /** Exhibits — apparatus, not architecture. */
  exhibit: 1.0,
} as const;

export type InkRole = keyof typeof INK_WEIGHT;

/**
 * Edge ink (bible 10 · ① Edge ink): a mass's resting edge as a drawn line —
 * the 07 line-weight hierarchy extended into the third dimension. Under
 * isolate the mass fades but its edges hold: line surviving mass. Place as
 * a child of the mesh it inks.
 *
 * `role` is the intended API; `lineWidth` remains for call sites that have not
 * been assigned a role yet, and the default is the pre-Revision-B weight so
 * nothing changes appearance until a call site opts in.
 */
export function InkEdges({
  threshold = 15,
  role,
  lineWidth,
}: {
  threshold?: number;
  /** Structural role — picks the weight from the hierarchy. */
  role?: InkRole;
  /** Explicit override. Defaults to the medium resting weight. */
  lineWidth?: number;
}) {
  const pal = usePalette();
  const override = useContext(EdgeInkContext);
  const w = lineWidth ?? (role ? INK_WEIGHT[role] : 1);
  return <Edges threshold={threshold} color={override ?? pal.graphite} linewidth={w} />;
}
