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
