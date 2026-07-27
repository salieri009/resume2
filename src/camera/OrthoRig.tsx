import { OrthographicCamera } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { floorOfRoom, type FloorId, type RoomId } from '../building/program';
import {
  FLOOR_EYE,
  floorFit,
  floorOffset,
  floorY,

  SECTION,
  STATION_AZIMUTH,
  TOWER_MID,
} from '../scene/datum';
import { drawableHeight, isMeasured, useField } from '../scene/field';
import { DUR, EASE_SITE } from '../scene/motion';
import { stopIndexOf, stopsOf } from '../scene/stops';

export type ViewPreset =
  | 'boot'
  | 'lobby'
  | 'crowd'
  | 'iotbay'
  | 'farm'
  | 'gundam'
  | 'ephemeral'
  | 'timeline'
  | 'core'
  | 'server'
  | 'archive'
  | 'library'
  | 'roof';

interface Station {
  position: [number, number, number];
  lookAt: [number, number, number];
  /**
   * Metres of world the frame contains, vertically — the whole scale of every
   * station, with no px-per-metre anywhere.
   *
   * Bible 05 opens by fixing the projection at "a half-height of twelve
   * world-meters", i.e. a frame measured in the building's own units. drei's
   * orthographic frustum is pixel-based instead (`visible world height =
   * viewport height in px / zoom`), so a station stated as a zoom is a station
   * whose composition changes with the window: at 600 px the crowd bench held
   * 2.14 m of world and at 1080 px it held 3.86. Whole-tower stations were
   * converted first because there cropping is fatal; the detail stations kept
   * fixed zooms until this pass, which meant ten of thirteen drawings were
   * still viewport-dependent. Resolved against the live viewport at travel time.
   */
  fitHeight: number;
}

/**
 * REVISION C — the camera has two registers and no hand-composed poses.
 *
 * Thirteen stations used to be thirteen literals. Bible 05 lists coordinates as
 * nominal and adjustable, then names what is *not*: "the **relationships** are
 * law: labs share the intimate zoom; mirrored labs mirror; EPHEMERAL alone is
 * frontal; descent stations sit low and oblique." Composing each station by
 * hand meant that law was upheld by discipline rather than by construction, and
 * discipline lost once already — five different laboratory scales and a mirror
 * that mirrored in no axis.
 *
 * Now there are two registers. **SECTION** holds the whole tower, and there are
 * exactly two of them. **FLOOR** holds one storey, and every one of them
 * applies the *same* offset vector at its own level's height — so travel
 * between floors is a pure vertical translation. The visitor rides the section
 * rather than being re-placed beside it, and "ascent is narrative, descent is
 * candor" (bible 02) becomes a property of the camera rather than a sentence it
 * does not participate in.
 *
 * The exhibits on a floor are *stops* along it (see `scene/stops.ts`), which is
 * the model bible 05 already wrote for the timeline hall and for the
 * archive/library pan, generalised. The mirror moves out of the camera and into
 * the building: crowd and iotbay are symmetric because their plinths are.
 */

/** A whole-tower station — `boot` far, `lobby` near, one bearing between them. */
function sectionStation(which: 'boot' | 'lobby'): Station {
  const s = SECTION[which];
  /* The lobby aims a little above the centroid so the mass sits in the lower
     two-thirds with sky over it. In parallel projection there is no convergence
     to borrow monumentality from — it comes from where the mass sits. */
  const lookAt: [number, number, number] = [0, TOWER_MID + (which === 'lobby' ? 1.25 : 0), 0];
  return {
    position: [
      lookAt[0] + s.dist * Math.cos(STATION_AZIMUTH),
      lookAt[1] + s.lift,
      lookAt[2] + s.dist * Math.sin(STATION_AZIMUTH),
    ],
    lookAt,
    fitHeight: s.fit,
  };
}

/** A floor station: one shared bearing, at this level's height and pitch. */
function floorStation(level: FloorId, stop: number): Station {
  const stops = stopsOf(level);
  const at = stops[Math.min(Math.max(stop, 0), stops.length - 1)] ?? { x: 0, z: 0 };
  const lookAt: [number, number, number] = [at.x, floorY(level) + FLOOR_EYE, at.z];
  const off = floorOffset(level);
  return {
    position: [lookAt[0] + off[0], lookAt[1] + off[1], lookAt[2] + off[2]],
    lookAt,
    fitHeight: floorFit(level),
  };
}

/* ── Travel, after van Wijk & Nuij ───────────────────────────────────────── *
 *
 * A move that both travels and changes scale is a solved problem, and the
 * solution is not a curve anyone should be inventing. Jarke van Wijk and Wim
 * Nuij, *Smooth and Efficient Zooming and Panning* (IEEE InfoVis 2003), model
 * the pair as one path through "space-scale": a point's position and the width
 * of the window looking at it. Their result is that the optimal path — the one
 * of least perceived effort, at constant perceived velocity — is a hyperbolic
 * arc, and that for any move long relative to the frame it **widens the view on
 * the way and closes it on arrival**. The zoom-out is not a flourish; it is
 * what makes the two ends feel like one continuous motion instead of a jump.
 *
 * The first version of this was a half-sine multiplier picked because it was
 * zero at both ends. It happened to widen at the right moment and was wrong
 * about everything else: the amount of widening, the shape of it, and its
 * relationship to the pan, all invented.
 *
 * ρ is the one free parameter — the trade-off between zooming and panning, and
 * therefore how far out the path swings. The paper's user experiment reports
 * ρ = 1.42 ± 0.47 and V = 0.90 ± 0.43; √2 = 1.414 sits inside that and is what
 * D3's `interpolateZoom` ships as its default curvature. Taking the published
 * figure rather than tuning one by eye is the point of using the model at all.
 *
 * Two deliberate departures, both because this building has doctrine the paper
 * does not:
 *
 * · **The ease.** The model assumes the path parameter advances uniformly in
 *   time, which is what makes perceived velocity constant. Bible 05 mandates a
 *   single ease with a long soft arrival on every move in the site. The ease
 *   wins — a camera that stops dead is more wrong here than one whose velocity
 *   is not perfectly uniform — so `s` is eased, and the constant-velocity claim
 *   is knowingly given up.
 *
 * · **The duration.** The model derives duration from the path's own length
 *   (S / V). Bible 05 fixes a menu and says durations are chosen "by the
 *   meaning of the move, never by its distance". The compromise is to let the
 *   path propose and the menu dispose: S / V, clamped into the menu's range.
 */
const RHO = Math.SQRT2;
const RHO2 = RHO * RHO;
/** Screen-widths per second, from the paper's experiment (V = 0.90 ± 0.43). */
const VELOCITY = 0.9;

interface ZoomPan {
  /** Path length in the model's units — the paper's S. */
  S: number;
  /** At path position s: how far along the pan (0→1), and the frame's width. */
  at: (s: number) => { f: number; w: number };
}

/**
 * `w0`/`w1` are the frame heights at each end (metres of world), `d` the
 * distance the look point travels. Both in world units, which is what lets the
 * model compare them at all.
 */
function zoomPan(w0: number, w1: number, d: number): ZoomPan {
  /* Pure zoom: no pan to trade against, so the path is a straight climb in
     log-scale and the arc degenerates. */
  if (d < 1e-4) {
    const dw = Math.log(w1 / w0);
    return {
      S: Math.abs(dw) / RHO,
      at: (s) => ({ f: 1, w: w0 * Math.exp(RHO * s * Math.sign(dw)) }),
    };
  }
  const b0 = (w1 * w1 - w0 * w0 + RHO2 * RHO2 * d * d) / (2 * w0 * RHO2 * d);
  const b1 = (w1 * w1 - w0 * w0 - RHO2 * RHO2 * d * d) / (2 * w1 * RHO2 * d);
  const r0 = Math.log(-b0 + Math.sqrt(b0 * b0 + 1));
  const r1 = Math.log(-b1 + Math.sqrt(b1 * b1 + 1));
  const S = (r1 - r0) / RHO;
  if (!Number.isFinite(S) || S <= 1e-6) {
    return { S: 1, at: (s) => ({ f: s, w: w0 + (w1 - w0) * s }) };
  }
  const coshR0 = Math.cosh(r0);
  const sinhR0 = Math.sinh(r0);
  return {
    S,
    at: (s) => {
      const t = RHO * s + r0;
      return {
        f: ((w0 / RHO2) * (coshR0 * Math.tanh(t) - sinhR0)) / d,
        w: (w0 * coshR0) / Math.cosh(t),
      };
    },
  };
}

/**
 * The station for a preset, derived. `subStop` selects among a floor's stops
 * for the hall, whose four stages are states of one room; every other floor
 * takes the stop its room occupies.
 */
function stationFor(preset: ViewPreset, subStop: number): Station {
  if (preset === 'boot') return sectionStation('boot');
  if (preset === 'lobby') return sectionStation('lobby');
  const level = floorOfRoom(preset as RoomId);
  const idx = level === 'L1' ? subStop : Math.max(0, stopIndexOf(level, preset as RoomId));
  return floorStation(level, idx);
}


/**
 * A station's scale in pixels per metre — the number that decides whether the
 * frame holds architecture or holds one object, and therefore which register
 * the scene draws itself in. See `scene/legibility.ts`.
 */
export function stationScale(preset: ViewPreset, drawableH: number, subStop = 0): number {
  return drawableH / stationFor(preset, subStop).fitHeight;
}



interface OrthoRigProps {
  preset: ViewPreset;
  reducedMotion: boolean;
  /** Lateral-pan stop index for stop-reading rooms. */
  subStop?: number;
}

/**
 * Orthographic-only camera travel. Parallel dolly / zoom — never perspective.
 */
export function OrthoRig({ preset, reducedMotion, subStop = 0 }: OrthoRigProps) {
  const camRef = useRef<THREE.OrthographicCamera>(null);
  const look = useRef(new THREE.Vector3(...sectionStation('boot').lookAt));
  const prevPreset = useRef<ViewPreset>('boot');
  /* Selectors, not the whole store — the rig used to re-render on every R3F
     state change. */
  const viewportW = useThree((s) => s.size.width);
  const viewportH = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  const field = useField();
  /**
   * Compose against the drawing field, not the canvas.
   *
   * The canvas is full-bleed and the sheet's title-block column sits over part
   * of it, so the middle of the canvas is not the middle of the drawing. Until
   * now nothing told the camera that: `fitHeight` divided the window's height
   * and the building was centred in the window, which put it under the column
   * by however wide the column happened to be.
   *
   * The fix is an asymmetric frustum rather than `setViewOffset` — that API
   * tiles a sub-rectangle across the whole canvas, which is the opposite of
   * what a full-bleed canvas with a masked corner wants. Shifting the frustum's
   * bounds by the offset between the two centres puts the station's gaze at the
   * centre of the *field*, and scaling by the field's height makes `fitHeight`
   * mean metres of the drawing.
   *
   * The one trap is that `left`/`right`/`top`/`bottom` are not in one unit here.
   * `OrthographicCamera.updateProjectionMatrix` divides the *extent* by `zoom`
   * and leaves the *centre* alone:
   *
   *     dx = (right - left) / (2 * zoom);   cx = (right + left) / 2
   *
   * so with drei's pixel-sized frustum the half-width is pixels-over-zoom —
   * metres — while an offset added to both bounds is read as metres directly.
   * Shifting by the raw pixel offset therefore moved the drawing by that many
   * *metres*: measured at the lobby (zoom 21.6 px/m) a −198 px column offset
   * threw the tower 4268 px off the sheet. The offset is converted first, which
   * is also why this runs after `zoom` is assigned at every call site.
   */
  const applyFrustum = useCallback(
    (cam: THREE.OrthographicCamera) => {
      const w = viewportW;
      const h = viewportH;
      if (!isMeasured(field) || w < 2 || h < 2 || cam.zoom < 1e-6) return;
      /* Pixels from the canvas's centre to the field's, then metres. */
      const ox = (field.x + field.w / 2 - w / 2) / cam.zoom;
      const oy = (field.y + field.h / 2 - h / 2) / cam.zoom;
      cam.left = -w / 2 - ox;
      cam.right = w / 2 - ox;
      /* DOM y runs down and the frustum's runs up, hence the sign. */
      cam.top = h / 2 + oy;
      cam.bottom = -h / 2 + oy;
    },
    [field, viewportW, viewportH],
  );
  /* Read through a ref inside the tween for the same reason `heightRef` is:
     the field moving is not a reason to restart a station move, and the tween
     picking up the new rectangle on its next frame is the whole point. */
  const frustumRef = useRef(applyFrustum);
  frustumRef.current = applyFrustum;
  /**
   * Metres of drawing the frame holds — the field's height, or as much of it as
   * a field this narrow can actually show. See `drawableHeight`: a drawing fits
   * to the smaller of the two ratios, and this one used to fit to the height
   * alone and run off the sheet's left edge whenever the keynote column opened.
   */
  const frameH = drawableHeight(field, viewportH);
  /* The tween reads the height at the moment it starts; resizing must not be a
     reason to restart a station move (see the resize effect below). */
  const heightRef = useRef(frameH);
  heightRef.current = frameH;
  const tweening = useRef(false);

  useEffect(() => {
    const cam = camRef.current;
    if (!cam) return;
    /* The stop is already inside the station — a floor's exhibits are positions
       along it, not separate poses, so there is no lateral offset to add on top
       (see `scene/stops.ts`). */
    const base = stationFor(preset, subStop);
    const target = {
      position: base.position,
      lookAt: base.lookAt,
      zoom: heightRef.current / base.fitHeight,
    };
    // Every station resolves its zoom from `fitHeight` against the frame's
    // height. That height is read through a ref rather than a dependency: with
    // `size` in the deps, dragging a window edge killed and restarted the
    // 1.1–1.6 s station tween on every resize event, so a slow drag produced a
    // continuous stream of aborted moves. Resize is handled on its own below.

    if (reducedMotion) {
      cam.position.set(...target.position);
      cam.zoom = target.zoom;
      look.current.set(...target.lookAt);
      cam.lookAt(look.current);
      frustumRef.current(cam);
      cam.updateProjectionMatrix();
      invalidate();
      return;
    }

    /* The two ends of the path, in the model's terms: where the look point
       starts and finishes, and how wide the frame is at each end. */
    const look0 = look.current.clone();
    const look1 = new THREE.Vector3(...target.lookAt);
    const off0 = cam.position.clone().sub(look0);
    const off1 = new THREE.Vector3(...target.position).sub(look1);
    const w0 = heightRef.current / cam.zoom;
    const w1 = base.fitHeight;
    const path = zoomPan(w0, w1, look0.distanceTo(look1));

    /* The path proposes; bible 05's menu disposes. A move that stays on one
       floor is reading sideways, one that changes floor crosses a threshold,
       and the roof ascent is the journey's longest — so the model's own
       S / V lands inside that range rather than replacing it. */
    const floor = DUR.civic;
    const ceil = DUR.roofAscent;
    const proposed = path.S / VELOCITY;
    const duration = Math.max(floor, Math.min(ceil, proposed));

    const drive = { t: 0 };
    const lookAt = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const tween = gsap.to(drive, {
      t: 1,
      duration,
      ease: EASE_SITE,
      onUpdate: () => {
        const { f, w } = path.at(drive.t * path.S);
        lookAt.lerpVectors(look0, look1, f);
        /* The offset carries the floor's own pitch, so it interpolates with the
           pan rather than with time — the camera arrives at the new floor's
           angle exactly when it arrives at the new floor. */
        pos.lerpVectors(off0, off1, f).add(lookAt);
        cam.position.copy(pos);
        cam.zoom = heightRef.current / w;
        look.current.copy(lookAt);
        cam.lookAt(look.current);
        frustumRef.current(cam);
        cam.updateProjectionMatrix();
        invalidate();
      },
    });
    prevPreset.current = preset;
    tweening.current = true;
    tween.eventCallback('onComplete', () => {
      tweening.current = false;
    });
    return () => {
      tweening.current = false;
      tween.kill();
    };
  }, [preset, reducedMotion, invalidate, subStop]);

  /**
   * The field changing keeps the composition, not the pixel scale. `fitHeight`
   * is metres of drawing, so a shorter field means a larger zoom for the same
   * drawing; that is a direct assignment, never a move. It fires on a window
   * resize and equally on the sheet folding its column below 1100 px — the
   * camera does not need to know which, only where the drawing is now.
   *
   * Skipped mid-travel: the tween is already driving zoom, and it reads the
   * field through a ref so it lands on the current one.
   */
  useEffect(() => {
    const cam = camRef.current;
    if (!cam || tweening.current) return;
    /* Zoom first — `applyFrustum` converts pixels to metres through it. */
    cam.zoom = frameH / stationFor(preset, subStop).fitHeight;
    applyFrustum(cam);
    cam.updateProjectionMatrix();
    invalidate();
  }, [frameH, applyFrustum, preset, subStop, invalidate]);

  useFrame(() => {
    const cam = camRef.current;
    if (!cam) return;
    cam.lookAt(look.current);
  });

  return (
    <OrthographicCamera
      ref={camRef}
      makeDefault
      position={sectionStation('boot').position}
      zoom={28}
      near={0.1}
      /* The sheet is 400 m across, and at the roof station its far edge sits
         ~199 m along the view axis — the old far plane of 200 clipped the paper
         out from under the building by a metre. */
      far={400}
    />
  );
}

export function presetForRoom(room: RoomId, phase: string): ViewPreset {
  if (phase === 'boot') return 'boot';
  if (phase === 'room' && room !== 'lobby') return room as ViewPreset;
  return 'lobby';
}
