import { createContext, useContext } from 'react';

/**
 * The reading register.
 *
 * SITE 009 has two scales and they want opposite things from transparency.
 *
 * At **drawing scale** — the whole tower in frame — transparency is a drafting
 * device. Glass is "a plane with a tint" (bible 06), the hidden-line ghost that
 * carries the thesis across the colonnade is a whisper, and both are correct:
 * the visitor is reading a section, and a tint is how a section says "there is
 * a surface here without hiding what is behind it".
 *
 * At **reading scale** — a station whose subject is one exhibit — the visitor
 * is no longer reading a drawing, they are reading a *thing*. Now the same
 * devices work against it: a tint is a veil over the only object that matters,
 * and a whisper is text you cannot finish. So the register flips. Anything that
 * carries information goes fully opaque; anything that merely stands in front
 * of it steps aside.
 *
 * The factor is derived from the station's scale in pixels-per-metre, not from
 * a live zoom sample: a station is a composed drawing, and which register it
 * belongs to is a property of that drawing, not of the tween passing through
 * it. It also means nothing has to run per-frame under `frameloop="demand"`.
 */

/** Below this many px/m the frame holds architecture: the drawing register. */
export const DRAWING_SCALE = 70;
/** Above this the frame holds one object: the reading register. */
export const READING_SCALE = 190;

/** 0 = drawing scale, 1 = reading scale, smoothly between. */
export function readingFactor(pxPerMetre: number): number {
  const t = (pxPerMetre - DRAWING_SCALE) / (READING_SCALE - DRAWING_SCALE);
  const c = Math.min(1, Math.max(0, t));
  /* Smoothstep: the register should not creep in linearly across every
     intermediate station, it should hold one reading and then hand over. */
  return c * c * (3 - 2 * c);
}

const ReadingContext = createContext(0);
export const ReadingProvider = ReadingContext.Provider;

/** How far the current station sits into the reading register (0 → 1). */
export function useReading(): number {
  return useContext(ReadingContext);
}

const ScaleContext = createContext(DRAWING_SCALE);
export const ScaleProvider = ScaleContext.Provider;

/**
 * The current station's scale in pixels per metre.
 *
 * The register above answers "which way should this be drawn"; this answers
 * "will it be seen at all". A drawing has a smallest mark, and anything below
 * it is not detail — it is noise that costs a draw call.
 */
export function useStationScale(): number {
  return useContext(ScaleContext);
}

/**
 * The smallest mark, in CSS pixels. Under this an authored shadow is narrower
 * than the heaviest line in the building draws, so it can only muddy the mark
 * it sits beneath.
 */
export const SMALLEST_MARK = 6;

/** Interpolate a value from its drawing-register setting to its reading one. */
export function byRegister(reading: number, atDrawing: number, atReading: number): number {
  return atDrawing + (atReading - atDrawing) * reading;
}
