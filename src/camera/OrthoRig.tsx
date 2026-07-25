import { OrthographicCamera } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { RoomId } from '../building/program';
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
   * Fixed px-per-metre. Correct for a detail station, where the subject is one
   * exhibit of constant size and the frame should simply hold it at a readable
   * scale on any screen.
   */
  zoom?: number;
  /**
   * Metres of world the frame must contain, vertically. Correct for a station
   * whose subject is the whole tower, because drei's orthographic frustum is
   * pixel-based — `visible world height = viewport height in px / zoom` — so a
   * fixed zoom composed at one viewport crops the building at a shorter one and
   * has no way to recover. Resolved to a zoom at travel time against the live
   * viewport. Takes precedence over `zoom`.
   */
  fitHeight?: number;
}

/**
 * The station canon (bible 05). Revision B recomposed every one of them: the
 * building went from a 3.4 m box to a 24.1 m section, and all thirteen stations
 * had been aimed inside the old box — every `lookAt` sat between y = 0.95 and
 * 4.1, which is now the lobby's ankles.
 *
 * Detail stations are stated as their subject's world position, which is
 * `floorY(level)` from `datum.ts` plus the exhibit's floor-local offset from
 * `anchors.ts` — so a storey height can move and the camera follows.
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
  boot: { position: [4.9, 22, 25.0], lookAt: [0, 5.5, 0], fitHeight: 29 },
  // The reading distance, and the cut the whole rebuild is judged on. Dropped
  // from the old ~35° elevation to 29.5° so the section reads *tall* rather
  // than looked-down-upon, and aimed above the mass centroid (5.55) so the
  // building sits in the lower two-thirds with sky above it. In parallel
  // projection there is no convergence to borrow monumentality from — it has to
  // come from where the mass sits in the frame.
  lobby: { position: [4.0, 12, 20.8], lookAt: [0, 6.8, 0], fitHeight: 30 },
  // Laboratory stations (bible 05 relationships preserved: iotbay mirrors
  // crowd across the short axis, farm/gundam raised diagonals, ephemeral the
  // one frontal presentation). L2 exhibits stand at y = 7.0, L3 at y = 10.1.
  crowd: { position: [2.65, 10.95, 7.15], lookAt: [-1.85, 7.7, -0.55], zoom: 280 },
  iotbay: { position: [-2.85, 10.45, 5.65], lookAt: [1.65, 7.5, 0.5], zoom: 230 },
  farm: { position: [4.1, 14.1, 6.5], lookAt: [-0.4, 10.9, -1.0], zoom: 260 },
  gundam: { position: [-6.9, 14.1, 6.4], lookAt: [-2.6, 10.85, -1.0], zoom: 300 },
  ephemeral: { position: [2.2, 12.9, 7.2], lookAt: [2.2, 10.9, -1.0], zoom: 270 },
  // The one frontal hall — subStop pans it in hard stops (bible 05).
  timeline: { position: [0, 7.08, 14], lookAt: [0, 4.83, 0], zoom: 240 },
  // Below grade, into the permanently opened poché. Sits above the cut sheet,
  // looking down into the excavation rather than under the paper.
  core: { position: [8, 0.3, 8], lookAt: [0, -2.2, -0.5], zoom: 105 },
  // Deeper still — twice-diminished light, one aisle.
  server: { position: [6.0, -5.8, 6.0], lookAt: [-0.2, -5.7, -1.2], zoom: 165 },
  // The records floor, and its one pan west to the reading desk.
  archive: { position: [4.5, 16.0, 7.0], lookAt: [0.4, 13.85, -0.5], zoom: 240 },
  library: { position: [2.5, 15.7, 7.0], lookAt: [-1.7, 13.6, 0.7], zoom: 290 },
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
  roof: { position: [0, 22, 9.5], lookAt: [0, 17.8, 0], fitHeight: 5.8 },
};

/** Resolve a station's zoom against the live viewport (see `fitHeight`). */
function stationZoom(s: Station, viewportH: number): number {
  if (s.fitHeight) return viewportH / s.fitHeight;
  return s.zoom ?? 55;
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
  const { size, invalidate } = useThree();

  useEffect(() => {
    const cam = camRef.current;
    if (!cam) return;
    const base = PRESETS[preset];
    // Stop-reading rooms slide the whole station laterally, hard stops only.
    const stopX = preset === 'timeline' ? TIMELINE_STOPS[Math.min(subStop, TIMELINE_STOPS.length - 1)] : 0;
    const target = {
      position: [base.position[0] + stopX, base.position[1], base.position[2]] as const,
      lookAt: [base.lookAt[0] + stopX, base.lookAt[1], base.lookAt[2]] as const,
      zoom: stationZoom(base, size.height),
    };
    // Frustum stays drei's pixel-based default (left/right/top/bottom from
    // viewport size). Detail stations are calibrated in px-per-metre against
    // it; whole-tower stations resolve their zoom from `fitHeight` here, which
    // is why `size` has to stay in this effect's dependency list.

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
      // A stop hop inside the same room reads sideways (civic); entering a
      // room crosses a threshold; the roof ascent is the journey's longest
      // single move (bible 05's duration menu).
      duration:
        preset === 'roof'
          ? DUR.roofAscent
          : preset === prevPreset.current || preset === 'boot' || preset === 'lobby'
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
    return () => {
      tween.kill();
    };
  }, [preset, reducedMotion, size.width, size.height, invalidate, subStop]);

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
