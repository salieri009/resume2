import { OrthographicCamera } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { FloorId, RoomId } from '../building/program';
import { anchorPosition, LAB_ANCHORS } from '../scene/anchors';
import { floorY, TOWER_MAX, TOWER_MIN } from '../scene/datum';
import { DUR, EASE_SITE } from '../scene/motion';
import { TIMELINE_STOPS } from '../scene/timelineStops';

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
 * The intimate zoom, in metres of frame. Bible 05 lists coordinates as nominal
 * and adjustable, then names what is *not*: "the **relationships** are law:
 * labs share the intimate zoom; mirrored labs mirror; EPHEMERAL alone is
 * frontal; descent stations sit low and oblique; TIMELINE and ROOF are the two
 * civic frontal views."
 *
 * Revision B recomposed each laboratory individually and broke the first two —
 * five different scales (280/230/260/300/270 px per metre) and a mirror that
 * mirrored in no axis. One number restores the law, and it is a *metre* figure
 * rather than a zoom because of `fitHeight` below.
 */
const LAB_FIT = 3.4;

/**
 * A station composed on one exhibit: its subject's world position from
 * `anchors.ts` + `datum.ts`, a lift to the height the eye should hold, and the
 * camera's offset from that point.
 *
 * This is what the old comment claimed and the old code did not do — every
 * station was a hand-computed literal, and `OrthoRig` did not import `datum.ts`
 * at all. Move a storey and thirteen cameras aimed at the wrong floor while the
 * comment insisted they could not.
 */
function atExhibit(
  room: RoomId,
  lift: number,
  offset: [number, number, number],
  fitHeight = LAB_FIT,
): Station {
  const anchor = LAB_ANCHORS[room];
  const [x, y, z] = anchor ? anchorPosition(anchor) : [0, 0, 0];
  const lookAt: [number, number, number] = [x, y + lift, z];
  return {
    position: [lookAt[0] + offset[0], lookAt[1] + offset[1], lookAt[2] + offset[2]],
    lookAt,
    fitHeight,
  };
}

/**
 * A station composed on a floor rather than on a single exhibit. `look` is in
 * floor-local coordinates — x and z across the plate, y above its surface.
 */
function atLevel(
  level: FloorId,
  look: [number, number, number],
  offset: [number, number, number],
  fitHeight: number,
): Station {
  const lookAt: [number, number, number] = [look[0], floorY(level) + look[1], look[2]];
  return {
    position: [lookAt[0] + offset[0], lookAt[1] + offset[1], lookAt[2] + offset[2]],
    lookAt,
    fitHeight,
  };
}

/** The mass's vertical centre — what a whole-tower station looks at. */
const TOWER_MID = (TOWER_MIN + TOWER_MAX) / 2;

/**
 * Stations that sit on one floor and read sideways from each other. Moving
 * between two of them is a lateral pan (1.1 s), not a threshold (1.35 s) —
 * the visitor is turning their head, not entering anywhere.
 */
const LATERAL = new Set<ViewPreset>(['archive', 'library']);

/**
 * The station canon (bible 05). Revision B recomposed every one of them: the
 * building went from a 3.4 m box to a 24.1 m section, and all thirteen stations
 * had been aimed inside the old box — every `lookAt` sat between y = 0.95 and
 * 4.1, which is now the lobby's ankles.
 */
const PRESETS: Record<ViewPreset, Station> = {
  // The maquette whole. 29 m of frame holds the tower's on-screen vertical
  // extent (H·cos θ + D·sin θ) with air at both ends and the crown intact.
  //
  // Boot and lobby share an azimuth of 79°, so the opening move is a pure
  // dolly-in — elevation and scale change, the building does not turn. A
  // differing azimuth would have made the site's signature first move an orbit
  // tumble, which the constitution bans outright.
  //
  // 79° is not arbitrary either. The sun is fixed by law at [8, 14, 6], whose
  // ground azimuth is 36.9°; the old stations sat at 45°, which is 8° off the
  // sun and put the tower's entire 12.6 m shadow behind its own silhouette — a
  // shadow-casting light that no whole-tower station could see. At 79° the
  // throw clears the mass and lands on open paper, and the near-frontal read
  // gives the curtain wall its mullion grid instead of a foreshortened veil.
  //
  // Boot is pulled back from 29 m of frame to 38. At 29 it framed the tower at
  // almost exactly the lobby's 30, so the site's signature first move — the one
  // gesture the whole opening is built on — was a 3 % change of scale, i.e. a
  // still frame. 38 → 30 restores the 1.29× dolly bible 05 specified as 28 → 36.
  boot: { position: [4.9, 22, 25.0], lookAt: [0, TOWER_MID, 0], fitHeight: 38 },
  // The reading distance, and the cut the whole rebuild is judged on. Dropped
  // from the old ~35° elevation to 29.5° so the section reads *tall* rather
  // than looked-down-upon, and aimed above the mass centroid so the building
  // sits in the lower two-thirds with sky above it. In parallel projection
  // there is no convergence to borrow monumentality from — it has to come from
  // where the mass sits in the frame.
  lobby: { position: [4.0, 12, 20.8], lookAt: [0, TOWER_MID + 1.25, 0], fitHeight: 30 },
  // The laboratories: one shared scale, and the mirrored pairs mirrored — the
  // camera offsets are reflections in x, which is the axis the building is
  // mirrored about. Crowd stands west and iotbay east on L2; gundam west and
  // farm centre on L3; ephemeral is the one frontal presentation.
  crowd: atExhibit('crowd', 0.6, [4.5, 3.25, 7.7]),
  iotbay: atExhibit('iotbay', 0.6, [-4.5, 3.25, 7.7]),
  gundam: atExhibit('gundam', 0.75, [-4.5, 3.2, 7.5]),
  farm: atExhibit('farm', 0.75, [4.5, 3.2, 7.5]),
  ephemeral: atExhibit('ephemeral', 0.8, [0, 2.0, 8.2]),
  // The one frontal hall — subStop pans it in hard stops (bible 05).
  timeline: atLevel('L1', [0, 0.83, 0], [0, 2.25, 14], 3.75),
  // Below grade, into the permanently opened poché. Sits above the cut sheet,
  // looking down into the excavation rather than under the paper. The lift is
  // the gauge line the room fixes at reading height (bible B1).
  core: atLevel('B1', [0, 1.2, -0.5], [8, 2.5, 8.2], 8.6),
  // Deeper still — twice-diminished light, one aisle.
  server: atLevel('B2', [-0.2, 0.7, -1.2], [6.2, -0.1, 7.2], 5.45),
  // The records floor, and its one pan west to the reading desk. These two are
  // the only stations that stand *inside* the building: L4 is the vault, solid
  // on all four faces (see `Shell.wallGeometry`), so a station outside it reads
  // a blank wall. That is not a defect to design around — an archive you can
  // see into from the street is not an archive. You go in.
  archive: atLevel('L4', [0.4, 0.65, -0.6], [2.0, 0.9, 2.6], 3.4),
  library: atLevel('L4', [-1.7, 0.4, 0.7], [2.0, 0.9, 2.2], 2.9),
  // High frontal, and the one station composed on a single object: "the
  // building's massing holds the frame's lower third; above and around it,
  // unbroken white… the eye falls to the plate because it is the only thing
  // left to read" (concept R-ROOF).
  //
  // The plate's centre is the roof deck (16.2) + posts (0.35) + half its own
  // 2.0 m, so 17.55; the gaze sits a little above it to drop the massing. At
  // fitHeight 5.8 the plate stands ~200 px wide and a third of the frame tall,
  // which is the difference between a plaque and a stray card. Elevation is
  // 23.8°, low enough that the crown ring reads as a frame around the plate
  // rather than a cage seen from above.
  roof: atLevel('R', [0, 1.6, 0], [0, 4.2, 9.5], 5.8),
};

/** Resolve a station's zoom against the live viewport (see `fitHeight`). */
function stationZoom(s: Station, viewportH: number): number {
  return viewportH / s.fitHeight;
}

/**
 * A station's scale in pixels per metre — the number that decides whether the
 * frame holds architecture or holds one object, and therefore which register
 * the scene draws itself in. See `scene/legibility.ts`.
 */
export function stationScale(preset: ViewPreset, viewportH: number): number {
  return stationZoom(PRESETS[preset], viewportH);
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
  const look = useRef(new THREE.Vector3(...PRESETS.boot.lookAt));
  const prevPreset = useRef<ViewPreset>('boot');
  /* Selectors, not the whole store — the rig used to re-render on every R3F
     state change. */
  const viewportH = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  /* The tween reads the height at the moment it starts; resizing must not be a
     reason to restart a station move (see the resize effect below). */
  const heightRef = useRef(viewportH);
  heightRef.current = viewportH;
  const tweening = useRef(false);

  useEffect(() => {
    const cam = camRef.current;
    if (!cam) return;
    const base = PRESETS[preset];
    // Stop-reading rooms slide the whole station laterally, hard stops only.
    const stopX = preset === 'timeline' ? TIMELINE_STOPS[Math.min(subStop, TIMELINE_STOPS.length - 1)] : 0;
    const target = {
      position: [base.position[0] + stopX, base.position[1], base.position[2]] as const,
      lookAt: [base.lookAt[0] + stopX, base.lookAt[1], base.lookAt[2]] as const,
      zoom: stationZoom(base, heightRef.current),
    };
    // Frustum stays drei's pixel-based default (left/right/top/bottom from the
    // viewport), and every station resolves its zoom from `fitHeight` against
    // that. The height is read through a ref rather than a dependency: with
    // `size` in the deps, dragging a window edge killed and restarted the
    // 1.1–1.6 s station tween on every resize event, so a slow drag produced a
    // continuous stream of aborted moves. Resize is handled on its own below.

    if (reducedMotion) {
      cam.position.set(...target.position);
      cam.zoom = target.zoom;
      look.current.set(...target.lookAt);
      cam.lookAt(look.current);
      cam.updateProjectionMatrix();
      invalidate();
      return;
    }

    const from = {
      x: cam.position.x,
      y: cam.position.y,
      z: cam.position.z,
      zoom: cam.zoom,
      lx: look.current.x,
      ly: look.current.y,
      lz: look.current.z,
    };
    const tween = gsap.to(from, {
      x: target.position[0],
      y: target.position[1],
      z: target.position[2],
      zoom: target.zoom,
      lx: target.lookAt[0],
      ly: target.lookAt[1],
      lz: target.lookAt[2],
      // Bible 05's duration menu, chosen by the move's meaning. A stop hop
      // inside the same room reads sideways; so does the one westward pan
      // between the archive and the library, which was costing a doorway
      // (1.35 s) purely because it happens to be a preset change. Entering a
      // room crosses a threshold; the roof ascent is the longest single move.
      duration:
        preset === 'roof'
          ? DUR.roofAscent
          : preset === prevPreset.current ||
              preset === 'boot' ||
              preset === 'lobby' ||
              (LATERAL.has(preset) && LATERAL.has(prevPreset.current))
            ? DUR.civic
            : DUR.threshold,
      ease: EASE_SITE,
      onUpdate: () => {
        cam.position.set(from.x, from.y, from.z);
        cam.zoom = from.zoom;
        look.current.set(from.lx, from.ly, from.lz);
        cam.lookAt(look.current);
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
   * Resize keeps the composition, not the pixel scale. `fitHeight` is metres of
   * world, so a shorter window means a larger zoom for the same drawing; that
   * is a direct assignment, never a move. Skipped mid-travel — the tween is
   * already driving zoom, and the frame it lands on will be recomposed by the
   * next resize anyway.
   */
  useEffect(() => {
    const cam = camRef.current;
    if (!cam || tweening.current) return;
    cam.zoom = stationZoom(PRESETS[preset], viewportH);
    cam.updateProjectionMatrix();
    invalidate();
  }, [viewportH, preset, invalidate]);

  useFrame(() => {
    const cam = camRef.current;
    if (!cam) return;
    cam.lookAt(look.current);
  });

  return (
    <OrthographicCamera
      ref={camRef}
      makeDefault
      position={PRESETS.boot.position}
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
  if (phase === 'room' && room in PRESETS) return room as ViewPreset;
  return 'lobby';
}
