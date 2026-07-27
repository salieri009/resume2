import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floorOfRoom, type FloorId, type RoomId } from '../building/program';
import {
  ATRIUM,
  ceilY,
  COLUMN_SIZE,
  COLUMN_XZ,
  FD,
  FW,
  GRADE,
  LEVEL,
  LEVELS,
  TOWER_MAX,
  TOWER_MIN,
} from './datum';
import { EdgeInkContext, InkEdges } from './ink';
import { byRegister, useReading } from './legibility';
import { usePalette } from './palette';

/**
 * The structural shell — slab, wall, column (bible 02's first three words of
 * the five-word structural language). Curtain and plinth live elsewhere:
 * the curtain in `Facade.tsx`, the plinth in `primitives.tsx`.
 *
 * REVISION B. Until now this file built one 8 × 6 × 3.4 m box and the eight
 * levels bible 02 legislated were faked by swapping room contents into that
 * single volume — at the lobby station the whole site was one featureless grey
 * cuboid. This builds the section for real: eight plates at the elevations
 * `datum.ts` fixes, twelve columns running the full 24.1 m unbroken, and a
 * perimeter made of upstand bands and piers rather than four solid planes.
 *
 * No elevation is stated here. Every number below is either read from
 * `datum.ts` or derived from `FW`/`FD` and a named millimetre thickness.
 */

/* ── Named thicknesses (bible 02 · Rams' chair: "an identity chapter that says
      'thin' instead of '120 mm' is opinion, not specification") ───────────── */

/** Perimeter walls, 120 mm — honest about being model walls (bible 02 · Wall). */
const WALL_T = 0.12;
/** The curtain's clear opening: 55 % of the facade, centred (bible 02 · Curtain). */
const CURTAIN_HALF = (FW * 0.55) / 2;
/** Intermediate pier, 400 mm — twice the column, so it reads as wall not column. */
const PIER_W = 0.4;
/** Corner pier, 800 mm — its inner face lands on the 0.4 m column offset. */
const CORNER_PIER_W = 0.8;
/** Upstand band above each plate. Capped so a tall storey does not get a wall. */
const SPANDREL_MAX = 0.9;
const SPANDREL_RATIO = 0.28;
/** The resin plates hold 50 mm inside the wall line so a shadow gap reads all
 *  the way around — the model-maker's reveal (bible 02 · Slab). Concrete plates
 *  land flush: "its edge lands flush on the wall line, a drawn section come true." */
const RESIN_REVEAL = 0.05;

/** A level thinned toward line under isolate (bible 05). Not zero: it is a
 *  change of line weight and opacity, and the mass must still be *there*. */
export const LEVEL_LINE = 0.12;

/* ── Geometry helpers ───────────────────────────────────────────────────── */

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** An axis-aligned box given by its two opposite corners, baked in world space
 *  so a whole level's worth of them can be merged into one buffer. */
function boxBetween(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
): THREE.BufferGeometry | null {
  const w = x1 - x0;
  const h = y1 - y0;
  const d = z1 - z0;
  if (w <= 1e-4 || h <= 1e-4 || d <= 1e-4) return null;
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/**
 * Merge and drop the parts — one mesh, one draw call, per level.
 *
 * `mergeGeometries` requires every input to agree about being indexed, and
 * three's primitives do not: `BoxGeometry` is indexed, `ExtrudeGeometry` (which
 * builds every plate carrying the atrium void) is not. Mixing them returns null
 * with a console warning and the level silently disappears — which is exactly
 * what welding an apron onto the lobby plate did. Normalising here means no
 * call site has to know which primitive it is holding.
 */
function weld(parts: (THREE.BufferGeometry | null)[]): THREE.BufferGeometry | null {
  const solid = parts.filter((p): p is THREE.BufferGeometry => p !== null);
  if (!solid.length) return null;
  if (solid.length === 1) return solid[0];
  const mixed = solid.some((g) => g.index) && solid.some((g) => !g.index);
  const ready = mixed
    ? solid.map((g) => {
        if (!g.index) return g;
        const flat = g.toNonIndexed();
        g.dispose();
        return flat;
      })
    : solid;
  const merged = mergeGeometries(ready);
  ready.forEach((p) => p.dispose());
  return merged;
}

/**
 * A plate rectangle with a rectangular void, as a flat `THREE.Shape` — the
 * generalisation of the old `SlabCutRim`. The winding rule is the whole point
 * and the reason this is written down once: the outer contour runs one way and
 * the hole must run the *other*, or `ShapeGeometry` silently triangulates a
 * solid lid over the opening and the void quietly disappears.
 *
 * Every plate in the tower is extruded from this, and so is the sheet's own
 * cut, so the winding rule is written down once rather than rediscovered.
 */
export function plateShapeWithVoid(plate: Rect, hole: Rect | null): THREE.Shape {
  const s = new THREE.Shape();
  /* Outer contour, counter-clockwise in the shape's own XY. */
  s.moveTo(plate.x0, plate.z0);
  s.lineTo(plate.x1, plate.z0);
  s.lineTo(plate.x1, plate.z1);
  s.lineTo(plate.x0, plate.z1);
  s.closePath();
  if (hole) {
    /* Hole must be the opposite winding (clockwise) or the lid comes back. */
    const p = new THREE.Path();
    p.moveTo(hole.x0, hole.z0);
    p.lineTo(hole.x0, hole.z1);
    p.lineTo(hole.x1, hole.z1);
    p.lineTo(hole.x1, hole.z0);
    p.closePath();
    s.holes.push(p);
  }
  return s;
}

/**
 * A floor plate with the atrium cut through it, built as **four boxes around
 * the void** rather than as shape planes.
 *
 * The choice, stated because it is a bible detail and not a taste call: the
 * plate edge is "a drawn section come true" (bible 02 · Slab), and the section
 * is read at the lobby station, in orthographic projection, almost exactly on
 * edge. A `ShapeGeometry` is a flat plane with no thickness, so the option of
 * two shape planes plus a reveal band would need three meshes to say what one
 * box says, and its edge ink would draw the plate outline *twice* at whatever
 * separation the band happened to have — while an on-edge ortho view of a
 * zero-thickness plane collapses to nothing at all. Four boxes give the plate a
 * real 100 mm silhouette, two parallel ink lines top and bottom (which *is* the
 * drawn plate edge), a real reveal face inside the atrium, and a shadow that is
 * not a sliver. The price is four internal joints per plate; those are
 * construction joints in a poured slab, which is an honest mark to leave.
 *
 * The four are welded into one buffer, so a plate still costs one draw call.
 */
function slabGeometry(plate: Rect, y0: number, y1: number, hole: Rect | null): THREE.BufferGeometry | null {
  if (!hole) return boxBetween(plate.x0, plate.x1, y0, y1, plate.z0, plate.z1);
  const h = y1 - y0;
  if (h <= 1e-4) return null;
  /**
   * One extruded solid, not four welded boxes.
   *
   * Four boxes around the void gave the plate a real thickness — which was the
   * right instinct, and why shape *planes* were rejected — but they cost the
   * drawing dearly. `mergeGeometries` leaves vertices unshared, so
   * `EdgesGeometry` treats every strip's butt joint as a boundary and draws it:
   * a plate emitted roughly 48 edges instead of 12, four of them running
   * straight across the middle of the floor, at the heaviest structural weight
   * in the hierarchy. That was a large share of the "thicket" the section was
   * being read through.
   *
   * `ExtrudeGeometry` on the shape-with-hole gives the same 100 mm silhouette
   * and the same reveal face inside the atrium, as one continuous solid whose
   * only edges are the ones the plate actually has: outer rectangle top and
   * bottom, inner rectangle top and bottom, and the corners between.
   */
  const g = new THREE.ExtrudeGeometry(plateShapeWithVoid(plate, hole), {
    depth: h,
    bevelEnabled: false,
    curveSegments: 1,
  });
  /* The shape is authored in XZ; extrude builds along +Z, so lay it down and
     lift it to the plate's underside. */
  g.rotateX(Math.PI / 2);
  g.translate(0, y1, 0);
  return g;
}

/* ── The perimeter ──────────────────────────────────────────────────────── */

/**
 * Four unbroken 24 m planes would be structurally honest and visually fatal:
 * from every station the outer face would occlude the whole section, and the
 * building would be the grey cuboid Revision B exists to end. So the perimeter
 * is drawn the way a concrete frame is actually built — an upstand band cast on
 * each plate, piers standing on the band at the column lines, and open air
 * between. You read *through* the building at every level, which is the only
 * way eight slab edges can be counted at all.
 */
interface FaceSpec {
  id: 'n' | 's' | 'e' | 'w';
  /** Which axis the face runs along. */
  along: 'x' | 'z';
  /** The face's centre plane on the other axis. */
  at: number;
  /** Solid runs of the upstand band, in `along` coordinates. */
  runs: [number, number][];
  /** Piers, standing on the band and rising to the plate above. */
  piers: [number, number][];
}

function faceSpecs(southOpen = true): FaceSpec[] {
  const hx = FW / 2;
  const hz = FD / 2;
  /* Walls sit *inside* the footprint line, so the outer face is the line the
     concrete plates land flush on. East/west stop clear of north/south. */
  const ez = hz - WALL_T;
  const mid: [number, number] = [-PIER_W / 2, PIER_W / 2];
  const c = CORNER_PIER_W;
  return [
    {
      id: 'n',
      along: 'x',
      at: -hz + WALL_T / 2,
      runs: [[-hx, hx]],
      /* North is the thesis face (bible 02) and carries the extra centre pier. */
      piers: [[-hx, -hx + c], mid, [hx - c, hx]],
    },
    {
      id: 's',
      along: 'x',
      at: hz - WALL_T / 2,
      /* The curtain's bay is open on every glazed level, not just the lobby:
         the atrium stands behind it, and the whole point of the slot is that
         the plate edges and unbroken structure read through one plane of
         glass. `Facade` owns whatever fills it. The archive closes it — see
         `wallGeometry`. */
      runs: southOpen
        ? [
            [-hx, -CURTAIN_HALF],
            [CURTAIN_HALF, hx],
          ]
        : [[-hx, hx]],
      piers: [
        [-hx, -hx + c],
        [hx - c, hx],
      ],
    },
    {
      id: 'w',
      along: 'z',
      at: -hx + WALL_T / 2,
      runs: [[-ez, ez]],
      piers: [
        [-ez, -ez + c],
        [ez - c, ez],
      ],
    },
    {
      id: 'e',
      along: 'z',
      at: hx - WALL_T / 2,
      runs: [[-ez, ez]],
      piers: [
        [-ez, -ez + c],
        [ez - c, ez],
      ],
    },
  ];
}

/**
 * The perimeter for one level, welded into a single buffer.
 *
 * Not every level wears the same perimeter, and that is where the tower's
 * hierarchy comes from. Bible 02 licenses it twice over: "any element that
 * breaks module does so as an *event*, not an accident", and "**Ascent** is
 * narrative — evidence accumulates floor by floor until only identity is left.
 * **Descent** is candor — below the paper live the systems **with no facade**."
 *
 *   base   L0   a double-height lobby, the most open thing in the section
 *   shaft  L1–L3  the regular glazed floors
 *   vault  L4   the archive: no glass, a closed band, the last of the evidence
 *   crown  R    no wall at all; the columns simply stand past the deck
 *   below  B1–B2  no facade whatsoever — the frame naked in its own excavation
 */
function wallGeometry(id: FloorId, base: number): THREE.BufferGeometry | null {
  const head = ceilY(id);
  /* The roof has nothing above it and Rams' chair deleted the parapet. */
  if (head <= base + 1e-3) return null;
  /* Descent is candor. Below grade there is no cladding to be candid *about* —
     the slab edges and the twelve columns are the whole architecture, read
     through the open cut. */
  if (LEVEL[id].floorY < GRADE) return null;

  /** The archive is a vault: solid on all four faces, no curtain bay. */
  const vault = id === 'L4';
  const ratio = vault
    ? 1
    : /* The lobby spends its height on openness — the base of a tower is the
         one floor a visitor is invited into, and it is twice the storey. */
      id === 'L0'
      ? SPANDREL_RATIO * 0.6
      : SPANDREL_RATIO;
  const band = vault ? head - base : Math.min(SPANDREL_MAX, (head - base) * ratio);
  const parts: (THREE.BufferGeometry | null)[] = [];
  for (const f of faceSpecs(!vault)) {
    const put = (a: number, b: number, y0: number, y1: number) => {
      parts.push(
        f.along === 'x'
          ? boxBetween(a, b, y0, y1, f.at - WALL_T / 2, f.at + WALL_T / 2)
          : boxBetween(f.at - WALL_T / 2, f.at + WALL_T / 2, y0, y1, a, b),
      );
    };
    for (const [a, b] of f.runs) put(a, b, base, base + band);
    /* Piers stand *on* the band rather than through it: coplanar overlapping
       boxes would z-fight and would draw a joint line where there is no joint. */
    for (const [a, b] of f.piers) put(a, b, base + band, head);
  }
  return weld(parts);
}

/* ── The whole tower, built once ────────────────────────────────────────── */

interface TowerGeometry {
  slabs: Partial<Record<FloorId, THREE.BufferGeometry>>;
  walls: Partial<Record<FloorId, THREE.BufferGeometry>>;
  column: THREE.BufferGeometry;
}

/** The atrium as a rect (bible/datum: a light slot behind the south curtain). */
const ATRIUM_RECT: Rect = {
  x0: ATRIUM.x - ATRIUM.w / 2,
  x1: ATRIUM.x + ATRIUM.w / 2,
  z0: ATRIUM.z - ATRIUM.d / 2,
  z1: ATRIUM.z + ATRIUM.d / 2,
};

/** With the poché open the lobby plate opens with it, or it re-lids the cut
 *  from above (bible 03/04 · cut-reveal). Same component, wider void. */
const LOBBY_CUT: Rect = { x0: -3.6, x1: 3.6, z0: -2.8, z1: 2.8 };

function buildTower(basementOpen: boolean): TowerGeometry {
  const slabs: Partial<Record<FloorId, THREE.BufferGeometry>> = {};
  const walls: Partial<Record<FloorId, THREE.BufferGeometry>> = {};
  for (const lvl of LEVELS) {
    const inset = lvl.slab === 'resin' ? RESIN_REVEAL : 0;
    const plate: Rect = {
      x0: -FW / 2 + inset,
      x1: FW / 2 - inset,
      z0: -FD / 2 + inset,
      z1: FD / 2 - inset,
    };
    /* Below grade the plates are solid — the atrium is a *daylight* slot and
       stops at the ground. From L0 up every plate carries the opening. */
    const belowGrade = lvl.floorY < 0;
    const hole = belowGrade ? null : lvl.id === 'L0' && basementOpen ? LOBBY_CUT : ATRIUM_RECT;
    let g = slabGeometry(plate, lvl.floorY - lvl.slabT, lvl.floorY, hole);
    /* The threshold. `L0 · ENTRANCE` has been a program tag with no geometry
       since the site was drawn: a curtain wall with nothing to arrive at. The
       lobby plate runs 500 mm past the south facade under the curtain's centre
       bay — an apron, not a door. It gives the base a foot, puts a real shadow
       line on the paper where the building meets it, and says where you come
       in without introducing a body to come in with (bible 02: nothing is sized
       for a human hand, because no human hand enters the frame). */
    if (lvl.id === 'L0' && g) {
      g = weld([
        g,
        boxBetween(
          -CURTAIN_HALF,
          CURTAIN_HALF,
          lvl.floorY - lvl.slabT,
          lvl.floorY,
          FD / 2,
          FD / 2 + 0.5,
        ),
      ]);
    }
    if (g) slabs[lvl.id] = g;
    const w = wallGeometry(lvl.id, lvl.floorY);
    if (w) walls[lvl.id] = w;
  }
  /* One geometry for all twelve columns — they are identical by law. */
  const column = new THREE.BoxGeometry(COLUMN_SIZE, TOWER_MAX - TOWER_MIN, COLUMN_SIZE);
  return { slabs, walls, column };
}

function disposeTower(t: TowerGeometry) {
  Object.values(t.slabs).forEach((g) => g?.dispose());
  Object.values(t.walls).forEach((g) => g?.dispose());
  t.column.dispose();
}

/* ── Presence ───────────────────────────────────────────────────────────── */

/**
 * Isolate (bible 05): "the selected floor holding full presence while the rest
 * of the building thins toward line. Isolation is a change of line weight and
 * opacity, not of position — nothing flies apart."
 *
 * At rest every level is present. Enter a room and its own level holds while
 * the rest drop to `LEVEL_LINE`; the edge ink is untouched, so what survives is
 * the drawing. The roof is the exception the codebase already carried: its
 * exhibit stands ON the solid building, so nothing thins beneath it.
 */
export function levelPresence(level: FloorId, enteredRoom: RoomId | null): number {
  if (enteredRoom === null || enteredRoom === 'roof') return 1;
  return floorOfRoom(enteredRoom) === level ? 1 : LEVEL_LINE;
}

/**
 * The two presence rules, stated once so `Shell` and `Facade` cannot drift.
 *
 * They were written twice and implemented once: both files carried the same
 * doctrine comment about members that span the whole section, but only `Shell`
 * put them through the reading register. The result at a laboratory station was
 * the columns stepping back to 0.22 and the glass to 0.07 while the mullions,
 * ribs and ring beam in *front* of that glass stayed fully opaque — the exact
 * obstruction the rule exists to remove, and a frame more solid than the pane
 * it holds.
 */

/** A member owned by no level: columns, curtain, mullions, ribs, the crown. */
export function spanningAlpha(reading: number, teardownFill: number): number {
  return byRegister(reading, 1, 0.22) * teardownFill;
}

/** A member belonging to one level: plates, upstands, piers, the thesis wall. */
export function presenceAlpha(
  level: FloorId,
  enteredRoom: RoomId | null,
  reading: number,
  teardownFill: number,
): number {
  const p = levelPresence(level, enteredRoom);
  /* A held level is solid; a thinned one goes further out at reading scale,
     where seven ghosts stack between the visitor and one exhibit. */
  return (p === LEVEL_LINE ? byRegister(reading, LEVEL_LINE, 0.03) : p) * teardownFill;
}

/**
 * A transparent mesh in three.js still casts a full-strength shadow, so a
 * ghosted level would throw a solid black shadow across the sheet. Below this
 * the mesh is a drawing, and a drawing does not cast.
 */
export const SHADOW_FLOOR = 0.5;

/* ── The shell ──────────────────────────────────────────────────────────── */

export interface ShellProps {
  /** 0 = footprint line only, 1 = full extrude. */
  extrude: number;
  /** The lobby plate opens with the poché so the cut is not re-lidded. */
  basementOpen?: boolean;
  /** The room whose station the visitor occupies — drives per-level presence. */
  enteredRoom: RoomId | null;
  /** Exit undraw: a global multiplier on presence (solid → wireframe). */
  teardownFill?: number;
  /**
   * The floor under the pointer, and the floor the pointer chose (REVISION C).
   *
   * Before this the model answered five clicks out of twelve rooms — the lab
   * plinths — and once you were *inside* a lab even those went away, so from a
   * laboratory station the building was not navigable at all. Six rooms
   * (timeline, core, server, archive, library, roof) had never had a hit target
   * of any kind, and bible 08's "the model is the second instrument" was true
   * of five objects on three floors.
   *
   * The camera is a floor register now, so the model answers at floor level
   * too: the slab *is* the target. Not a volume around the storey — that would
   * sit in front of the exhibits standing on it and swallow their clicks — but
   * the plate itself, which the exhibits stand on and therefore occlude
   * wherever they are. Choosing a stop within a floor stays the exhibit's job.
   *
   * What this does and does not buy, measured rather than assumed: from a
   * whole-tower station every one of the eight plates answers — seven distinct
   * levels came back from a single vertical scan line, and a click landed on
   * exactly the level the hover had named. From a floor station only the plates
   * in frame can answer, which from inside a laboratory is the ceiling and
   * little else. That is the floor register being honest — the frame holds one
   * storey, so there is nothing else to point at — and it is why the gauge
   * exists. Two instruments, and neither one is the whole building.
   */
  hoveredFloor?: FloorId | null;
  onFloorHover?: (id: FloorId, hovering: boolean) => void;
  onFloorClick?: (id: FloorId) => void;
}

export function Shell({
  extrude,
  basementOpen = false,
  enteredRoom,
  teardownFill = 1,
  hoveredFloor = null,
  onFloorHover,
  onFloorClick,
}: ShellProps) {
  const pal = usePalette();
  const reading = useReading();
  const tower = useMemo(() => buildTower(basementOpen), [basementOpen]);
  useEffect(() => () => disposeTower(tower), [tower]);

  if (extrude <= 0.02) return null;

  /* Isolate thins the other levels to a ghost; at reading scale that ghost is
     the last thing between the visitor and the exhibit they came for, and seven
     of them stack. So the reading register takes the mass the rest of the way
     out and leaves the ink — which is what "line surviving mass" (bible 05)
     literally asks for, arrived at because legibility demanded it rather than
     because the doctrine said so. */
  const alphaOf = (id: FloorId) => presenceAlpha(id, enteredRoom, reading, teardownFill);
  /* The columns are the only members that touch both the ground and the roof,
     "and that continuity is visible" (bible 02) — they do not belong to a level
     and no level thins them.
     They do answer the reading register, though, and it is not a contradiction:
     continuity is a claim the *whole-tower* stations make. At an exhibit's own
     station the subject is one object, and a 220 mm column crossing the
     foreground at full mass is the same obstruction the glass was. Its mass
     steps back to a quarter and its edge ink holds, so the column still passes
     the exhibit as a drawn member — the hidden-line register again. */
  const columnAlpha = spanningAlpha(reading, teardownFill);
  const writes = (a: number) => a >= SHADOW_FLOOR;
  /* A half-drawn tower is not a control, and neither is one being undrawn —
     the boot is a statement and the teardown is a farewell. */
  const pickable = extrude > 0.85 && teardownFill >= 1 && !!onFloorClick;

  return (
    <group name="tower">
      {LEVELS.map((lvl) => {
        const a = alphaOf(lvl.id) * buildProgress(lvl.id, extrude);
        const cast = a >= SHADOW_FLOOR;
        const slab = tower.slabs[lvl.id];
        const wall = tower.walls[lvl.id];
        const resin = lvl.slab === 'resin';
        const hovered = hoveredFloor === lvl.id;
        return (
          <group key={lvl.id}>
            {slab && (
              <mesh
                name={`slab-${lvl.id}`}
                geometry={slab}
                castShadow={cast}
                receiveShadow={cast}
                onPointerOver={
                  pickable
                    ? (e) => {
                        e.stopPropagation();
                        onFloorHover?.(lvl.id, true);
                      }
                    : undefined
                }
                onPointerOut={pickable ? () => onFloorHover?.(lvl.id, false) : undefined}
                onClick={
                  pickable
                    ? (e) => {
                        e.stopPropagation();
                        onFloorClick?.(lvl.id);
                      }
                    : undefined
                }
              >
                <meshStandardMaterial
                  color={resin ? pal.resin : pal.concrete}
                  roughness={resin ? 0.7 : 0.85}
                  transparent={a < 1}
                  opacity={a}
                  depthWrite={writes(a)}
                />
                {/* Hover is the signal edge — bible 08's one hover language,
                    now spoken by the plate as well as by the plinth. Wrapped
                    only when hovered: the teardown's blueprint ink comes down
                    this same context, and a provider that always ran would
                    overwrite it with `null` on every unhovered plate. */}
                {hovered ? (
                  <EdgeInkContext.Provider value={pal.signal}>
                    <InkEdges role="slab" />
                  </EdgeInkContext.Provider>
                ) : (
                  <InkEdges role="slab" />
                )}
              </mesh>
            )}
            {wall && (
              <mesh name={`wall-${lvl.id}`} geometry={wall} castShadow={cast}>
                <meshStandardMaterial
                  color={pal.concrete}
                  roughness={0.88}
                  transparent={a < 1}
                  opacity={a}
                  depthWrite={writes(a)}
                />
                <InkEdges role="wall" />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Twelve columns, each one box from foundation underside to crown head.
          Continuity is the whole claim, so nothing is allowed to split them —
          including the boot, which grows them from the foundation rather than
          scaling them about the origin. */}
      <group position={[0, TOWER_MIN, 0]} scale={[1, extrude, 1]}>
        <group position={[0, -TOWER_MIN, 0]}>
          {COLUMN_XZ.map(([cx, cz], i) => (
            <mesh
              key={`${cx}:${cz}`}
              name={`col-${String(i).padStart(2, '0')}`}
              geometry={tower.column}
              position={[cx, (TOWER_MIN + TOWER_MAX) / 2, cz]}
              castShadow={columnAlpha >= SHADOW_FLOOR}
            >
              <meshStandardMaterial
                color={pal.alum}
                roughness={0.45}
                metalness={0.1}
                transparent={columnAlpha < 1}
                opacity={columnAlpha}
                depthWrite={writes(columnAlpha)}
              />
              <InkEdges role="wall" />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

/**
 * The boot, re-semanticised (bible 05 · Extrude, bible 03 · the opening).
 *
 * `extrude` used to scale the whole section's height, which on a 3.4 m box read
 * as mass rising from a drawn footprint and on a 24 m tower reads as an
 * elevator: the building squashed flat and then telescoping open, every plate
 * moving at once and none of them meaning anything.
 *
 * A frame is not built that way. The columns climb from the foundation, and
 * each plate lands when the frame has passed its level — which is both what
 * actually happens on a site and what the section is *for*: the visitor watches
 * the eight levels arrive in order, bottom to top, and has read the program map
 * before the building has finished standing up.
 *
 * The footprint and the columns share the same 0 → 1, so nothing is staged; the
 * plates simply follow the frame that carries them.
 */
function buildProgress(id: FloorId, extrude: number): number {
  if (extrude >= 1) return 1;
  const lvl = LEVELS.find((l) => l.id === id);
  if (!lvl) return 1;
  /** The plate fades in over the stretch of frame that reaches it. */
  const SPAN = 0.1;
  /**
   * Where this plate sits along the tower's full height, 0 → 1, compressed into
   * `1 − SPAN` so the topmost plate still has its whole fade inside the boot.
   * Uncompressed, the roof sits at 0.942 and would finish at 1.042 — that is,
   * never: it would snap to full at the last frame, and the one plate the eye
   * is following at the end would be the one that popped.
   */
  const at = ((lvl.floorY - TOWER_MIN) / (TOWER_MAX - TOWER_MIN)) * (1 - SPAN);
  return Math.min(1, Math.max(0, (extrude - at) / SPAN));
}

/**
 * A free-standing wall segment. Retained for call sites outside the tower's
 * perimeter (the shell builds its own faces from `faceSpecs`).
 */
export function Wall({
  x,
  z,
  w,
  h,
  d,
  opacity = 1,
  fade = false,
}: {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  opacity?: number;
  fade?: boolean;
}) {
  const pal = usePalette();
  return (
    <mesh position={[x, h / 2, z]} castShadow={opacity >= SHADOW_FLOOR}>
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial
        color={pal.concrete}
        roughness={0.88}
        transparent={opacity < 1}
        opacity={opacity}
        depthWrite={!fade}
      />
      <InkEdges role="wall" />
    </mesh>
  );
}

/**
 * A plate with a rectangular void, standing alone — the same four-box solid the
 * tower's slabs are made of, for anything that needs one outside the section.
 */
export function SlabWithVoid({
  name,
  plate,
  hole,
  y0,
  y1,
  color,
  roughness = 0.85,
  presence = 1,
}: {
  name?: string;
  plate: Rect;
  hole: Rect | null;
  /** Underside and top of the plate. */
  y0: number;
  y1: number;
  color: string;
  roughness?: number;
  presence?: number;
}) {
  /* Keyed on the rects' numbers, not their identity, so an inlined literal
     prop does not rebuild (and leak) a buffer on every render. */
  const { x0, x1, z0, z1 } = plate;
  const hx0 = hole?.x0;
  const hx1 = hole?.x1;
  const hz0 = hole?.z0;
  const hz1 = hole?.z1;
  const geometry = useMemo(() => {
    const cut =
      hx0 !== undefined && hx1 !== undefined && hz0 !== undefined && hz1 !== undefined
        ? { x0: hx0, x1: hx1, z0: hz0, z1: hz1 }
        : null;
    return slabGeometry({ x0, x1, z0, z1 }, y0, y1, cut);
  }, [x0, x1, z0, z1, y0, y1, hx0, hx1, hz0, hz1]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh
      name={name}
      geometry={geometry}
      castShadow={presence >= SHADOW_FLOOR}
      receiveShadow={presence >= SHADOW_FLOOR}
    >
      <meshStandardMaterial
        color={color}
        roughness={roughness}
        transparent={presence < 1}
        opacity={presence}
        depthWrite={presence >= SHADOW_FLOOR}
      />
      <InkEdges role="slab" />
    </mesh>
  );
}

/**
 * Isolate (bible 05): a sibling mass thinned toward line — its mesh fills fade
 * to a whisper while the drawn edge ink holds, "a change of line weight and
 * opacity, not of position." Fades only its own material instances (fresh per
 * mount) and drops raycasting so a thinned neighbour never answers.
 */
export function ThinnedMass({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const g = ref.current;
    if (!g) return;
    g.traverse((o) => {
      o.raycast = () => {};
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      /* The drawn layer must survive the mass — that is the entire point of
         isolate (bible 05: "a change of line weight and opacity, not of
         position"). Testing `isMesh` alone does NOT spare it: drei's <Edges>
         renders a `LineSegments2`, which extends Mesh, so `isMesh` is true for
         edge ink and the line faded away with the wall it was drawing. Test the
         line types by name instead — they are what `Line2`/`LineSegments2`
         report and what survives minification. */
      if (/^Line(Segments)?2$/.test(o.type) || (o as unknown as { isLine?: boolean }).isLine) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const mm = m as THREE.Material & { opacity: number };
        mm.transparent = true;
        mm.opacity = 0.08;
        mm.depthWrite = false;
      });
    });
  });
  return <group ref={ref}>{children}</group>;
}
