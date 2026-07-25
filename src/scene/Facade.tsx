import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RoomId } from '../building/program';
import {
  ATRIUM,
  BAY_X,
  BAY_Z,
  ceilY,
  clearH,
  COLUMN_SIZE,
  FD,
  floorY,
  FW,
  GRADE,
  LANTERN_H,
  LEVEL,
  LEVELS,
  TOWER_MAX,
} from './datum';
import { InkEdges } from './ink';
import { useReading } from './legibility';
import { usePalette } from './palette';
import { presenceAlpha, spanningAlpha } from './Shell';
import { BlobShadow, SoftPatch } from './shading';
import { ThesisInscription } from './ThesisInscription';

/**
 * The building's speaking faces (bible 02 · Curtain, and the thesis wall) —
 * everything the shell *shows*, as opposed to what holds it up.
 *
 * REVISION B. Until now this file dressed a single 3.4 m box: a curtain at 70 %
 * of one storey, a thesis wall sized as a fraction of the same scalar. Against
 * a 24 m section those fractions produced a twelve-metre resin slab and a pane
 * of glass floating at nothing, and the south face — the one face the lobby cut
 * is composed on — stood completely open.
 *
 * What it builds now:
 *   · one curtain, 55 % of the facade wide, running L0's floor to L4's ceiling,
 *     so eight slab edges, the columns and the atrium void are read through a
 *     single plane of glass;
 *   · the glazing bars that make that plane architecture — bay-line mullions
 *     and a transom on every plate;
 *   · rib piers on the blank east and west faces, on the column lines;
 *   · the thesis wall, pinned in absolute metres inside the lobby;
 *   · a crown: a glass lantern over the atrium and a ring beam on the column
 *     heads, so the twelve columns arrive somewhere instead of stopping.
 *
 * No elevation is stated here. Every height is `datum.ts`; every width is
 * `FW`/`FD` or a named millimetre thickness.
 */

/* ── Named thicknesses (bible 02 · Rams' chair: a figure, not an adjective) ── */

/**
 * The perimeter wall, 120 mm. Mirrors `Shell.tsx`'s `WALL_T` — the thesis wall
 * has to know where the concrete's inner face is in order to stand proud of it.
 * (Requested of agent SHELL: export `WALL_T` so this stops being restated.)
 */
const WALL_T = 0.12;

/** The curtain's clear opening: 55 % of the facade, centred (bible 02 · Curtain). */
const CURTAIN_HALF = (FW * 0.55) / 2;
/** Floor of the lobby to the underside of the roof plate — the occupied height. */
/**
 * The curtain runs the lobby floor to the *third* floor's ceiling, not the
 * fourth's.
 *
 * Bible 02 fixes it at "55 percent of the facade's width, 70 percent of its
 * height". Revision B kept the width and took the height to 91 %, which was a
 * doc violation made for a good reason — a curtain stopping at 70 % of a 3.4 m
 * box is a window, and the section had to read through glass. Stopping one
 * floor lower is 74.5 %, close to the figure the chapter names, and it buys the
 * thing the tower was missing: a top. L4 becomes a solid band, and a base /
 * shaft / vault / crown reading appears out of the program rather than out of
 * decoration — "evidence accumulates floor by floor until only identity is
 * left" (02), and the last floor of evidence is an archive, which is a vault.
 */
const CURTAIN_Y0 = floorY('L0');
const CURTAIN_Y1 = ceilY('L3');
/** Glazing set 45 mm back from the facade line, captured by the bars in front. */
const GLASS_Z = FD / 2 - 0.045;
/** "A plane with a tint, never an effect" (bible 06 · Glass). */
const GLASS_OPACITY = 0.3;

/**
 * Glazing bar, 70 mm square — the thinnest member in the building by law: it
 * draws at `INK_WEIGHT.mullion`, under the column (220 mm) and the wall (120).
 * Its outer face lands flush on the facade line, so the bars read as applied to
 * the face and the glass as held behind them.
 */
const BAR = 0.07;
const BAR_Z0 = FD / 2 - BAR;
const BAR_Z1 = FD / 2;

/**
 * Rib pier — 120 mm proud, the width of the column it expresses. The east and
 * west faces are 24 m of blank concrete with nothing to say; on the column
 * lines these are not decoration but the structure drawn on the outside of its
 * own wall, and under the key from [8, 14, 6] they rule the face with shadow.
 */
const RIB_PROUD = 0.12;
const RIB_W = COLUMN_SIZE;

/** Ring beam on the column heads: 240 mm wide (just over the column), 160 deep. */
const RING_W = 0.24;
const RING_H = 0.16;

/**
 * The thesis wall (bible 02 · Wall, concept L0). Absolute metres inside the
 * lobby, not a fraction of anything: it is a wall in a room whose clear height
 * is `clearH('L0')`, and it stands about half of it, leaving air over its head.
 * The cap keeps it honest if the storey ever moves.
 */
const THESIS_W = FW * 0.7;
const THESIS_H = Math.min(1.9, clearH('L0') - 0.6);
/** Standing 80 mm proud of the concrete behind it (concept L0). */
const THESIS_T = 0.08;
const THESIS_Z = -FD / 2 + WALL_T + THESIS_T / 2;
/** The engraving's canvas is 760 × 260; hold that ratio so no letter is stretched. */
const INSCRIPTION_H = THESIS_H * 0.78;
const INSCRIPTION_W = INSCRIPTION_H * (760 / 260);

/** Below this a mesh is a drawing, and a drawing does not cast (see `Shell`). */
const SHADOW_FLOOR = 0.5;

/* ── Geometry helpers (the merge discipline `Shell.tsx` set) ──────────────── */

function box(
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

function weld(parts: (THREE.BufferGeometry | null)[]): THREE.BufferGeometry | null {
  const solid = parts.filter((p): p is THREE.BufferGeometry => p !== null);
  if (!solid.length) return null;
  if (solid.length === 1) return solid[0];
  const merged = mergeGeometries(solid);
  solid.forEach((p) => p.dispose());
  return merged;
}

/* ── The glazing bars ────────────────────────────────────────────────────── */

/**
 * Mullions on the bay lines, a transom on every plate the curtain crosses, and
 * the lantern's frame — all of it aluminium, all of it one buffer, one call.
 * Five verticals over sixteen metres and six horizontals is where the facade's
 * grandeur comes from: the repetition, not the size.
 */
function buildBars(): THREE.BufferGeometry | null {
  const parts: (THREE.BufferGeometry | null)[] = [];

  /* Jambs land their outer edge on the opening; the rest are bay lines. */
  const jamb = CURTAIN_HALF - BAR / 2;
  const xs = [-jamb, jamb, ...BAY_X.filter((x) => Math.abs(x) < CURTAIN_HALF - BAR)];
  for (const x of xs) {
    parts.push(box(x - BAR / 2, x + BAR / 2, CURTAIN_Y0, CURTAIN_Y1, BAR_Z0, BAR_Z1));
  }

  /* Sill on the ground slab, head under the roof plate, and one transom on the
     line of each plate between them — 70 mm on an 80 mm plate, so the bar reads
     as covering the slab joint without hiding the edge it marks. */
  const rows: [number, number][] = [
    [CURTAIN_Y0, CURTAIN_Y0 + BAR],
    [CURTAIN_Y1 - BAR, CURTAIN_Y1],
  ];
  for (const lvl of LEVELS) {
    if (lvl.floorY <= CURTAIN_Y0 || lvl.floorY >= CURTAIN_Y1) continue;
    const mid = lvl.floorY - lvl.slabT / 2;
    rows.push([mid - BAR / 2, mid + BAR / 2]);
  }
  for (const [y0, y1] of rows) {
    parts.push(box(-CURTAIN_HALF, CURTAIN_HALF, y0, y1, BAR_Z0, BAR_Z1));
  }

  /* The lantern's frame: a base ring on the deck, four posts, a head ring —
     stood exactly over the atrium, because it is the top of the same light
     shaft. The frame is the whole of the lantern's read: glass (#B8C4D4) and
     concrete (#C8C4BC) sit at the same luminance by palette law, so a glass box
     on a concrete deck is invisible until something aluminium draws its edges. */
  const lx0 = ATRIUM.x - ATRIUM.w / 2;
  const lx1 = ATRIUM.x + ATRIUM.w / 2;
  const lz0 = ATRIUM.z - ATRIUM.d / 2;
  const lz1 = ATRIUM.z + ATRIUM.d / 2;
  const ly0 = LEVEL.R.floorY;
  const ly1 = ly0 + LANTERN_H;
  const h = BAR / 2;
  for (const x of [lx0, lx1]) {
    for (const z of [lz0, lz1]) {
      parts.push(box(x - h, x + h, ly0 + BAR, ly1 - BAR, z - h, z + h));
    }
  }
  for (const [ya, yb] of [
    [ly0, ly0 + BAR],
    [ly1 - BAR, ly1],
  ]) {
    parts.push(box(lx0 - h, lx1 + h, ya, yb, lz0 - h, lz0 + h));
    parts.push(box(lx0 - h, lx1 + h, ya, yb, lz1 - h, lz1 + h));
    parts.push(box(lx0 - h, lx0 + h, ya, yb, lz0 + h, lz1 - h));
    parts.push(box(lx1 - h, lx1 + h, ya, yb, lz0 + h, lz1 - h));
  }

  return weld(parts);
}

/** Six rib piers, three a side, on the column lines of the long faces. */
function buildRibs(): THREE.BufferGeometry | null {
  const parts: (THREE.BufferGeometry | null)[] = [];
  const y0 = GRADE;
  const y1 = LEVEL.R.floorY;
  for (const side of [-1, 1]) {
    const face = (side * FW) / 2;
    const x0 = side > 0 ? face : face - RIB_PROUD;
    const x1 = side > 0 ? face + RIB_PROUD : face;
    for (const z of BAY_Z) {
      parts.push(box(x0, x1, y0, y1, z - RIB_W / 2, z + RIB_W / 2));
    }
  }
  return weld(parts);
}

/**
 * The crown's ring beam. The twelve columns all stand on the rectangle
 * x = ±3.6 / z = ±2.6, so one ring through those lines receives every head —
 * the minimum a crown needs to stop reading as twelve cut sticks, and a beam
 * rather than the parapet Rams' chair deleted. Butt joints, no overlaps, so the
 * ink draws four members and not eight.
 */
function buildRing(): THREE.BufferGeometry | null {
  const y0 = TOWER_MAX;
  const y1 = y0 + RING_H;
  const hx = BAY_X[BAY_X.length - 1];
  const hz = BAY_Z[BAY_Z.length - 1];
  const h = RING_W / 2;
  return weld([
    box(-hx - h, hx + h, y0, y1, -hz - h, -hz + h),
    box(-hx - h, hx + h, y0, y1, hz - h, hz + h),
    box(-hx - h, -hx + h, y0, y1, -hz + h, hz - h),
    box(hx - h, hx + h, y0, y1, -hz + h, hz - h),
  ]);
}

interface FacadeGeometry {
  bars: THREE.BufferGeometry | null;
  ribs: THREE.BufferGeometry | null;
  ring: THREE.BufferGeometry | null;
}

function buildFacade(): FacadeGeometry {
  return { bars: buildBars(), ribs: buildRibs(), ring: buildRing() };
}

function disposeFacade(f: FacadeGeometry) {
  f.bars?.dispose();
  f.ribs?.dispose();
  f.ring?.dispose();
}

/* ── The facade ──────────────────────────────────────────────────────────── */

export interface FacadeProps {
  /** 0 = footprint line only, 1 = full extrude. */
  extrude: number;
  /**
   * LEGACY (pre-Revision-B). Wall head height of the single 3.4 m box. Every
   * height here comes from `datum.ts`; accepted and ignored so the existing
   * caller keeps compiling.
   */
  wallH?: number;
  /** LEGACY. Whole-mass opacity. Used only when `enteredRoom` is not supplied. */
  opacity?: number;
  /** LEGACY. Thinned-toward-line flag; superseded by per-level presence. */
  fade?: boolean;
  /** Sun patches belong to the PAPER print only. */
  paperPrint: boolean;
  /**
   * The room whose station the visitor occupies. Supplying this switches to
   * per-level presence the way `Shell` does: the thesis wall belongs to L0 and
   * thins with it, while the curtain, its bars, the ribs and the crown belong
   * to no single level — like the columns they only dissolve in the teardown.
   * `undefined` = the caller has not been updated yet.
   */
  enteredRoom?: RoomId | null;
  /** Exit undraw: a global multiplier on presence (solid → wireframe). */
  teardownFill?: number;
}

export function Facade({
  extrude,
  opacity = 1,
  fade = false,
  paperPrint,
  enteredRoom,
  teardownFill = 1,
}: FacadeProps) {
  const pal = usePalette();
  const reading = useReading();
  const geo = useMemo(() => buildFacade(), []);
  useEffect(() => () => disposeFacade(geo), [geo]);

  /* Cladding goes on after the frame stands. The shell's boot now climbs the
     columns and lands the plates behind them (see `buildProgress`), so a
     full-height curtain present from the first frame would hang in the air with
     nothing to hang on. It arrives over the last tenth of the build, which is
     also the order a real facade is fixed in. */
  const clad = Math.min(1, Math.max(0, (extrude - 0.9) / 0.1));
  if (clad <= 0.01) return null;

  const legacy = enteredRoom === undefined;
  /* Members that span the whole section — the curtain, the bars, the ribs, the
     crown — are owned by no level, and take the same two rules the shell's
     columns do. Both rules live in `Shell.tsx` precisely because this file used
     to state them and not apply them. */
  const alpha = (legacy ? opacity : spanningAlpha(reading, teardownFill)) * clad;
  /* The thesis wall is furniture of the lobby, and thins with the lobby. */
  const lobbyAlpha = legacy
    ? opacity
    : presenceAlpha('L0', enteredRoom ?? null, reading, teardownFill);
  const casts = (a: number) => a >= SHADOW_FLOOR && !fade;
  /* Glass never writes depth: it is a tint over eight levels of geometry, and
     one plane in front of the whole section. See the note on the mesh. */
  /* The curtain is a tint when the frame holds the building, and gets out of
     the way when the frame holds one exhibit behind it. A tint that reads as
     material at 30 px/m reads as a veil at 280, because at that scale it is no
     longer describing a facade — it is the last thing between the visitor and
     the only object they came to look at. One transmission step per sight line
     still holds (bible 06); the step just gets small when it would cost a
     reading. */
  /* One transmission step (bible 06), scaled by the member's own presence. The
     register is already inside `alpha`, so it is applied once: 0.30 at drawing
     scale, 0.30 × 0.22 ≈ 0.07 at reading scale, which is where the tint stops
     being a material and starts being a veil over the only object in frame. */
  const glassAlpha = GLASS_OPACITY * alpha;
  /* The lobby's drawn events (inscription, its shadow, the sun) only exist when
     the lobby is actually being read. */
  const lobbyRead = extrude > 0.85 && !fade && lobbyAlpha >= SHADOW_FLOOR;

  return (
    /* No boot scale: the shell no longer telescopes, it builds. The facade
       fades on with `clad` instead of riding a squash that no longer exists. */
    <group name="facade">
      {/* ── The curtain ────────────────────────────────────────────────────
          One plane of glass, L0's floor to L4's ceiling, seated on the ground
          slab and dying under the roof plate. This is the move the lobby cut is
          composed on: through it you read eight slab edges, the columns passing
          behind, and the atrium void.

          ALPHA SORTING. The old pane sat in front of one box and could afford
          `depthWrite={false}` alone; in front of eight levels that is not
          enough on its own, so three things hold it together:
          (1) it is a *plane*, not a 40 mm box — a box with depth writing off
              blends its own front and back faces in index order, which doubles
              the tint and sorts against itself;
          (2) `depthWrite={false}` stays, so the glass never punches a hole in
              the depth buffer that the section behind it would fall into;
          (3) `renderOrder` puts it after every other transparent in the shell,
              which is correct from every station in the canon — all of them
              stand at z > 3, so the curtain genuinely is the nearest
              transparent surface and back-to-front is the order it wants.
          The bars in front of it stay opaque and DO write depth, so the grid
          stays crisp and the glass is occluded by its own frame. */}
      <mesh
        name="curtain"
        position={[0, (CURTAIN_Y0 + CURTAIN_Y1) / 2, GLASS_Z]}
        renderOrder={2}
      >
        <planeGeometry args={[CURTAIN_HALF * 2, CURTAIN_Y1 - CURTAIN_Y0]} />
        <meshStandardMaterial
          color={pal.glass}
          transparent
          opacity={glassAlpha}
          roughness={0.15}
          metalness={0.1}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* ── The lantern ────────────────────────────────────────────────────
          Standing on the roof deck exactly over `ATRIUM`, because it is the top
          of the light shaft that falls all the way to the lobby floor. A closed
          box on `FrontSide` shows one pane per sight line (its far faces are
          back-facing and culled), which keeps the bible's one transmission
          step. Its edge ink is most of what it is. */}
      <mesh
        name="lantern"
        position={[ATRIUM.x, LEVEL.R.floorY + LANTERN_H / 2, ATRIUM.z]}
        renderOrder={2}
      >
        <boxGeometry args={[ATRIUM.w, LANTERN_H, ATRIUM.d]} />
        <meshStandardMaterial
          color={pal.glass}
          transparent
          opacity={glassAlpha}
          roughness={0.15}
          metalness={0.1}
          depthWrite={false}
        />
        <InkEdges role="mullion" />
      </mesh>

      {/* Glazing bars — curtain mullions, transoms, lantern frame. One buffer. */}
      {geo.bars && (
        <mesh name="mullions" geometry={geo.bars} castShadow={casts(alpha)}>
          <meshStandardMaterial
            color={pal.alum}
            roughness={0.45}
            metalness={0.1}
            transparent={alpha < 1}
            opacity={alpha}
            depthWrite={alpha >= SHADOW_FLOOR && !fade}
          />
          <InkEdges role="mullion" />
        </mesh>
      )}

      {/* Rib piers, east and west. One buffer. */}
      {geo.ribs && (
        <mesh name="ribs" geometry={geo.ribs} castShadow={casts(alpha)} receiveShadow={casts(alpha)}>
          <meshStandardMaterial
            color={pal.concrete}
            roughness={0.88}
            transparent={alpha < 1}
            opacity={alpha}
            depthWrite={alpha >= SHADOW_FLOOR && !fade}
          />
          <InkEdges role="wall" />
        </mesh>
      )}

      {/* The crown's ring beam, received by all twelve column heads. */}
      {geo.ring && (
        <mesh name="crown-ring" geometry={geo.ring} castShadow={casts(alpha)}>
          <meshStandardMaterial
            color={pal.alum}
            roughness={0.45}
            metalness={0.1}
            transparent={alpha < 1}
            opacity={alpha}
            depthWrite={alpha >= SHADOW_FLOOR && !fade}
          />
          <InkEdges role="wall" />
        </mesh>
      )}

      {/* ── The thesis wall ────────────────────────────────────────────────
          Inside the lobby, standing on its floor, its back against the north
          concrete and its face 80 mm proud of it. From the lobby station the
          sight line through the curtain reaches roughly the first two metres of
          this wall before the L1 plate cuts it off — which is exactly the
          height it is, and why it is stated in metres and not in fractions. */}
      <mesh
        name="thesis-wall"
        position={[0, floorY('L0') + THESIS_H / 2, THESIS_Z]}
        castShadow={casts(lobbyAlpha)}
      >
        <boxGeometry args={[THESIS_W, THESIS_H, THESIS_T]} />
        <meshStandardMaterial
          color={pal.resin}
          roughness={0.75}
          transparent={lobbyAlpha < 1}
          opacity={lobbyAlpha}
          depthWrite={lobbyAlpha >= SHADOW_FLOOR && !fade}
        />
        <InkEdges role="wall" />
      </mesh>

      {/* The wall's own weight cast at its foot — the shadow gap that ends the
          floating read, and the darkest area in the lobby frame (concept L0). */}
      {lobbyRead && (
        <BlobShadow
          position={[0, floorY('L0') + 0.03, THESIS_Z + THESIS_T / 2 + 0.28]}
          width={THESIS_W * 1.05}
          depth={0.7}
          opacity={0.32}
        />
      )}

      {/* The fixed inscription, engraved on the resin (bible L0) — the reading
          text lives on the wall, not floating on white in the HUD. */}
      {lobbyRead && (
        <ThesisInscription
          position={[0, floorY('L0') + THESIS_H * 0.52, THESIS_Z + THESIS_T / 2 + 0.004]}
          width={INSCRIPTION_W}
          height={INSCRIPTION_H}
        />
      )}

      {/* Light patch — the lobby's one event (concept L0: "a floor with nothing
          on it"). Light now arrives twice: through the curtain, and down the
          atrium shaft from the lantern. The patch is aimed at the shaft's foot,
          sheared off-axis by the fixed south-east sun, and its far edge stops on
          the lip of the atrium void rather than floating over it.
          A drawn patch of sun belongs to the PAPER print only. */}
      {lobbyRead && paperPrint && (
        <SoftPatch
          position={[ATRIUM.x - 0.6, floorY('L0') + 0.02, ATRIUM.z - ATRIUM.d / 2 - 1.0]}
          width={CURTAIN_HALF * 2}
          depth={2.0}
          opacity={0.3}
        />
      )}
    </group>
  );
}
