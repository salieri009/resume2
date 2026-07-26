import { OrthographicCamera } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { floorOfRoom, type FloorId, type RoomId } from '../building/program';
import {
  FLOOR_EYE,
  FLOOR_OFFSET,
  floorFit,
  floorY,
  SECTION,
  STATION_AZIMUTH,
  TOWER_MID,
} from '../scene/datum';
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

/** A floor station: one shared offset, applied at this level's own height. */
function floorStation(level: FloorId, stop: number): Station {
  const stops = stopsOf(level);
  const at = stops[Math.min(Math.max(stop, 0), stops.length - 1)] ?? { x: 0, z: 0 };
  const lookAt: [number, number, number] = [at.x, floorY(level) + FLOOR_EYE, at.z];
  return {
    position: [
      lookAt[0] + FLOOR_OFFSET[0],
      lookAt[1] + FLOOR_OFFSET[1],
      lookAt[2] + FLOOR_OFFSET[2],
    ],
    lookAt,
    fitHeight: floorFit(level),
  };
}

/** Which floor a preset reads. `boot`/`lobby` read the whole section. */
function levelOf(preset: ViewPreset): FloorId | null {
  if (preset === 'boot' || preset === 'lobby') return null;
  return floorOfRoom(preset as RoomId);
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
export function stationScale(preset: ViewPreset, fieldH: number, subStop = 0): number {
  return fieldH / stationFor(preset, subStop).fitHeight;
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
      /* Bible 05's duration menu, chosen by the move's meaning — and with the
         stop model the meaning is finally structural rather than a list of
         special cases. Staying on one floor is reading sideways (civic);
         changing floor is crossing a threshold; the roof ascent is the
         journey's longest single move. The archive-to-library pan used to cost
         a doorway purely because it happened to be a preset change. */
      duration:
        preset === 'roof'
          ? DUR.roofAscent
          : levelOf(preset) === levelOf(prevPreset.current)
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
    cam.zoom = viewportH / stationFor(preset, subStop).fitHeight;
    cam.updateProjectionMatrix();
    invalidate();
  }, [viewportH, preset, subStop, invalidate]);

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
