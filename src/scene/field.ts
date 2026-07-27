import { createContext, useContext } from 'react';

/**
 * The drawing field — the rectangle of the sheet the building is drawn in.
 *
 * The canvas is full-bleed and always has been, and the camera composed against
 * *it*: `fitHeight` divided the viewport's height and nothing anywhere knew the
 * title-block column existed. At 1440 × 900 the rail and the specification
 * panel claimed 640 px of width between them, so the building was centred in
 * whatever happened to be left — and at 768 px, where there is no intermediate
 * breakpoint, what was left was 128 px.
 *
 * Revision C measures the field and hands it to the camera, which renders
 * through `Camera.setViewOffset` as though the canvas were only that rectangle.
 * The building is then centred in the drawing field by construction rather than
 * by a nudge, and the folded layout below 1100 px needs no camera work at all —
 * it is the same rectangle, in a different place on the sheet.
 */
export interface FieldRect {
  /** The field, in CSS pixels, relative to the canvas's top-left. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The canvas itself, which `setViewOffset` needs as the full frame. */
  fullW: number;
  fullH: number;
}

/** Before measurement, the field is the whole canvas — the honest default. */
export const WHOLE_CANVAS: FieldRect = { x: 0, y: 0, w: 1, h: 1, fullW: 1, fullH: 1 };

const FieldContext = createContext<FieldRect>(WHOLE_CANVAS);
export const FieldProvider = FieldContext.Provider;

/** The rectangle the camera composes against. */
export function useField(): FieldRect {
  return useContext(FieldContext);
}

/** Whether a measurement is real rather than the pre-layout default. */
export function isMeasured(f: FieldRect): boolean {
  return f.w > 2 && f.h > 2;
}

/**
 * The aspect the stations were composed at — width over height of the field on
 * a full sheet (measured: 648 × 857 at 1440 × 900).
 */
export const COMPOSED_ASPECT = 0.75;

/**
 * How much drawing the field can actually hold, measured in the units
 * `fitHeight` is written in.
 *
 * Every station states its scale as metres of world *vertically*, and until now
 * the camera divided by the field's height and stopped there — the field's width
 * moved the frustum's centre and never once constrained its extent. A drawing
 * fits to the smaller of the two ratios; this one fitted to one of them.
 *
 * Measured, that is not theoretical. The subject is a 24.1 m tower on an 8 × 6
 * footprint — about 1 : 2.7 in projection, and nearer 1 : 1.6 once the level
 * ticks and the cast shadow are counted. At 1101 px the keynote column opens and
 * takes the field from 1067 × 471 to 459 × 767 in one pixel of window: the fit
 * saw only that the field got 296 px *taller*, enlarged the drawing to match, and
 * put the section's tick labels underneath the keynote column. One pixel narrower
 * and the same tower is drawn less than a quarter of the field's width.
 *
 * Clamping the height by what a field this narrow can hold fixes it in the units
 * everything downstream already speaks, so the van Wijk path, `stationScale` and
 * the resize assignment all inherit it without knowing. On any field at least as
 * wide as it was composed for, this returns the height unchanged.
 */
export function drawableHeight(f: FieldRect, fallbackH: number): number {
  if (!isMeasured(f)) return fallbackH;
  return Math.min(f.h, f.w / COMPOSED_ASPECT);
}
