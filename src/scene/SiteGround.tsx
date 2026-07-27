import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { EXCAVATION, TOWER_MIN } from './datum';
import { usePalette, type ScenePalette } from './palette';
import { GroundWash } from './shading';
import { makeEngraving } from './textures';

/**
 * The sheet the building stands on (bible 02 · "an infinite sheet of paper").
 * Owns the paper, its permanent section cut, the excavation poché, the survey
 * grid, the poured-ground wash, and the shadow receiver — everything below the
 * footprint and nothing above it.
 *
 * Revision B: the cut is no longer a state the visitor unlocks. The tower runs
 * from y = −6.5 to +17.6 and two of its eight levels are always below grade, so
 * the sheet is cut open around the foundation permanently, with its hatched rim
 * (bible 03 · cut-reveal). A hole in a flat plane is not a section, though — the
 * opening is lined with concrete-toned poché carrying the fine diagonal hatch
 * that marks *solid, sliced* (bible 02: "hatching belongs to the cut").
 */

/** Elevations of the drawn ground, bottom to top — one place, no restatements. */
const PIT_FLOOR_Y = TOWER_MIN - 0.005;
const PAPER_Y = -0.01;
const GRID_Y = 0.005;
const HATCH_Y = 0.006;
const RECEIVER_Y = 0.008;

/** The excavation's half-extents, and the margin the rim ticks need clear. */
const HALF_W = EXCAVATION.w / 2;
const HALF_D = EXCAVATION.d / 2;
const RIM_CLEAR = 0.3;

/** Poché hatch: one square metre-and-a-bit of 45° ticks, tiled over the cut faces. */
const HATCH_TILE_M = 1.2;

/* ------------------------------------------------------------------ *
 * The cut
 * ------------------------------------------------------------------ */

/**
 * A tile of fine 45° hatch on a concrete ground (bible 10 · ② Engraving: any
 * graphic that lives ON a surface is drawn once to a canvas in palette colors).
 *
 * The hatch is a texture rather than line geometry for a reason the section
 * demands: the poché walls face *inward* and are single-sided, so the wall
 * nearest the camera culls away and you look past it into the basements — the
 * drawing convention that the near half of a section is removed. Line geometry
 * has no notion of facing and would leave the near wall's hatch floating in the
 * air over an opening that is no longer there. Painted on, it culls with its
 * wall for free.
 */
function hatchTexture(pal: ScenePalette, repeatU: number, repeatV: number): THREE.CanvasTexture {
  const S = 192;
  const n = 3; // three ticks per tile → the rim's 0.4 m spacing
  const tex = makeEngraving(S, S, (ctx) => {
    ctx.fillStyle = pal.concrete;
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = pal.graphite;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.5;
    // Offsets are exact divisors of the tile, so the diagonals wrap seamlessly.
    for (let k = -S; k < S * 2; k += S / n) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k + S, S);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // Equal metres-per-repeat on both axes keeps the hatch at a true 45° in world
  // space no matter how the wall's proportion runs.
  tex.repeat.set(repeatU, repeatV);
  return tex;
}

/**
 * The excavation's cut faces — a band of poché from grade down to TOWER_MIN
 * around the opening's perimeter, closed at the bottom by the pit floor.
 *
 * Each face is single-sided and turned to look at the pit, so from any station
 * you read the two far faces and the near pair is cut away. That is the section
 * convention doing the occlusion work for us: the opening is never a window
 * onto the void, and the basements are never hidden behind their own rim.
 */
function ExcavationPoche() {
  const pal = usePalette();
  const H = -TOWER_MIN;
  // One texture per wall proportion; repeat is per-texture, so the long faces
  // and the short faces cannot share an instance.
  const texLong = useMemo(
    () => hatchTexture(pal, EXCAVATION.w / HATCH_TILE_M, H / HATCH_TILE_M),
    [pal, H],
  );
  const texShort = useMemo(
    () => hatchTexture(pal, EXCAVATION.d / HATCH_TILE_M, H / HATCH_TILE_M),
    [pal, H],
  );
  useEffect(
    () => () => {
      texLong.dispose();
      texShort.dispose();
    },
    [texLong, texShort],
  );

  const midY = TOWER_MIN / 2;
  return (
    <group>
      {/* North face, looking south into the pit */}
      <mesh position={[0, midY, -HALF_D]}>
        <planeGeometry args={[EXCAVATION.w, H]} />
        <meshBasicMaterial map={texLong} side={THREE.FrontSide} />
      </mesh>
      {/* South face, looking north */}
      <mesh position={[0, midY, HALF_D]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[EXCAVATION.w, H]} />
        <meshBasicMaterial map={texLong} side={THREE.FrontSide} />
      </mesh>
      {/* West face, looking east */}
      <mesh position={[-HALF_W, midY, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[EXCAVATION.d, H]} />
        <meshBasicMaterial map={texShort} side={THREE.FrontSide} />
      </mesh>
      {/* East face, looking west */}
      <mesh position={[HALF_W, midY, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[EXCAVATION.d, H]} />
        <meshBasicMaterial map={texShort} side={THREE.FrontSide} />
      </mesh>
      {/* The bottom of the excavation — without it the pit is a second hole in
          the world, and the foundation reads as floating in the void. Held
          5 mm under TOWER_MIN so the lowest slab always wins the depth test. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, PIT_FLOOR_Y, 0]}>
        <planeGeometry args={[EXCAVATION.w, EXCAVATION.d]} />
        <meshBasicMaterial color={pal.concrete} />
      </mesh>
    </group>
  );
}

/**
 * The sheet, cut open over the foundation with a hatched rim (bible 02/03).
 * The cut is the resting state: the basements are not a room you unlock, they
 * are a section you can always see into.
 */
export function CutGround() {
  const pal = usePalette();
  const cutShape = useMemo(() => {
    const s = new THREE.Shape();
    /* Outer CCW */
    s.moveTo(-200, -200);
    s.lineTo(200, -200);
    s.lineTo(200, 200);
    s.lineTo(-200, 200);
    s.closePath();
    /* Hole CW — opposite the outer, or the paper never opens. */
    const hole = new THREE.Path();
    hole.moveTo(-HALF_W, -HALF_D);
    hole.lineTo(-HALF_W, HALF_D);
    hole.lineTo(HALF_W, HALF_D);
    hole.lineTo(HALF_W, -HALF_D);
    hole.closePath();
    s.holes.push(hole);
    return s;
  }, []);

  // 45° ticks around the rim — sectioned solid, per convention. One geometry:
  // at 0.4 m spacing an 11 × 9 opening wants ~100 ticks, and a hundred separate
  // <Line> components is a hundred draw calls for a border.
  const rim = useMemo(() => {
    const pts: number[] = [];
    const t = 0.28;
    const step = 0.4;
    const tick = (x: number, z: number, dx: number, dz: number) => {
      pts.push(x, HATCH_Y, z, x + dx, HATCH_Y, z + dz);
    };
    for (let x = -HALF_W; x <= HALF_W; x += step) {
      tick(x, -HALF_D, t, -t);
      tick(x, HALF_D, t, t);
    }
    for (let z = -HALF_D; z <= HALF_D; z += step) {
      tick(-HALF_W, z, -t, t);
      tick(HALF_W, z, t, t);
    }
    return new Float32Array(pts);
  }, []);
  const rimGeom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(rim, 3));
    return g;
  }, [rim]);
  useEffect(() => () => rimGeom.dispose(), [rimGeom]);

  return (
    <group>
      {/* The paper. meshBasicMaterial, permanently: it must match the WebGL
          clear color set in SiteRoot exactly, and a lit material would put a
          seam on the horizon where sheet meets void. Shadows land on the
          separate receiver above it instead. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, PAPER_Y, 0]}
        userData={{ ground: true }}
      >
        <shapeGeometry args={[cutShape]} />
        <meshBasicMaterial color={pal.paper} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <ExcavationPoche />
      <lineSegments geometry={rimGeom}>
        <lineBasicMaterial color={pal.graphite} transparent opacity={0.9} />
      </lineSegments>
    </group>
  );
}

/* ------------------------------------------------------------------ *
 * The survey grid
 * ------------------------------------------------------------------ */

/** One-metre squares out to ±16 m, at full presence within 6 m of the datum. */
const GRID_EXT = 16;
const GRID_FULL = 6;

/**
 * The survey grid — blueprint discipline, fading by design (bible 02: "full
 * presence beneath the building, thinning toward the edges of the visible world
 * until sheet and grid dissolve together into the void").
 *
 * Against a 24 m tower a ±10 m grid read as a small mat, so it now runs ±16 m.
 * That is 66 ruled lines; drawn one <Line> apiece it would be 66 draw calls, so
 * the whole field is one LineSegments with one buffer. The fade is carried in
 * vertex colors — each line is cut at every metre so the interpolation has
 * somewhere to happen — which also means the fade costs nothing extra: no
 * per-line material, no second pass. Lines dissolve toward the sheet's own
 * color, so the same geometry fades correctly in the PAPER and INK prints.
 *
 * Segments whose midpoint falls inside the excavation are dropped: with the cut
 * permanent, a ruled line across the opening would hang in the air over the pit.
 */
export function GridLines() {
  const pal = usePalette();
  const geom = useMemo(() => {
    const pos: number[] = [];
    const col: number[] = [];
    const sheet = new THREE.Color(pal.paper);
    const ruled = new THREE.Color(pal.grid);
    const tmp = new THREE.Color();
    const push = (x1: number, z1: number, x2: number, z2: number) => {
      pos.push(x1, GRID_Y, z1, x2, GRID_Y, z2);
      for (const [x, z] of [
        [x1, z1],
        [x2, z2],
      ]) {
        const f = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z), GRID_FULL, GRID_EXT);
        tmp.copy(sheet).lerp(ruled, f);
        col.push(tmp.r, tmp.g, tmp.b);
      }
    };
    const overCut = (x: number, z: number) =>
      Math.abs(x) < HALF_W + RIM_CLEAR && Math.abs(z) < HALF_D + RIM_CLEAR;
    for (let i = -GRID_EXT; i <= GRID_EXT; i++) {
      for (let j = -GRID_EXT; j < GRID_EXT; j++) {
        const m = j + 0.5;
        if (!overCut(i, m)) push(i, j, i, j + 1);
        if (!overCut(m, i)) push(j, i, j + 1, i);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [pal.paper, pal.grid]);
  useEffect(() => () => geom.dispose(), [geom]);

  return (
    <lineSegments geometry={geom}>
      <lineBasicMaterial vertexColors transparent opacity={0.55} depthWrite={false} />
    </lineSegments>
  );
}

/* ------------------------------------------------------------------ *
 * Composition
 * ------------------------------------------------------------------ */

/**
 * The one surface in the scene that takes the shell's cast shadow.
 *
 * It has to be a second plane rather than the paper itself: the paper is
 * meshBasicMaterial by law (it matches the clear color), and a basic material
 * cannot receive shadows. A ShadowMaterial renders only the shadow term and
 * nothing else, so the unshaded sheet is untouched by construction — where no
 * shadow falls, this plane is not there at all. depthWrite is off so it cannot
 * occlude the rim hatch and grid ruled beneath it.
 */
function ShadowReceiver() {
  const pal = usePalette();
  /**
   * The receiver carries the same opening the paper does. An unbroken plane
   * would catch the tower's shadow across the open cut — shadow lying on air,
   * over a void the visitor can see into. The sheet has a hole; so does the
   * surface that receives its shadow.
   */
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-20, -20);
    s.lineTo(20, -20);
    s.lineTo(20, 20);
    s.lineTo(-20, 20);
    s.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-HALF_W, -HALF_D);
    hole.lineTo(-HALF_W, HALF_D);
    hole.lineTo(HALF_W, HALF_D);
    hole.lineTo(HALF_W, -HALF_D);
    hole.closePath();
    s.holes.push(hole);
    return s;
  }, []);
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, RECEIVER_Y, 0]}
      receiveShadow
      userData={{ ground: true }}
    >
      <shapeGeometry args={[shape]} />
      {/* In the INK print `pal.graphite` is paper-white, so the shadow renders
          as a *light* patch on the ink ground. That is the negative print
          behaving correctly — a photographic negative's shadows are its
          highlights — and it is chosen here rather than inherited: the
          alternative, forcing a dark shadow onto a dark ground, would be
          invisible and would break the "same drawing, printed as a negative"
          doctrine (bible 06 · The Ink Theme). */}
      <shadowMaterial transparent opacity={0.26} color={pal.graphite} depthWrite={false} />
    </mesh>
  );
}

interface SiteGroundProps {
  /** The visitor occupies a basement station — the ground withdraws its drawn
      overlays so the room's own architecture reads. The section cut itself is
      no longer conditional; it is the resting state. */
  open: boolean;
  /** Draw the poured-ground wash (suppressed before the mass exists). */
  wash: boolean;
  /** Draw the survey grid (the roof's fog owns the field instead). */
  grid: boolean;
}

/** The whole ground condition, composed. */
export function SiteGround({ open, wash, grid }: SiteGroundProps) {
  return (
    <>
      <CutGround />
      <ShadowReceiver />
      {grid && !open && <GridLines />}
      {/* Poured ground — the footprint sits in a cast field of concrete, not on
          the bright sheet (bible 06 · brutalist grounding). With the cut
          permanent it can no longer lie at grade: a solid wash plane there would
          plug the opening. It moves to the floor of the excavation instead,
          where it does better work — darkest directly under the mass, lifting
          toward the open rim, which is exactly how borrowed light falls into a
          basement (bible 06 · "brightest at the opening"). Withdrawn when the
          visitor stands in the basement and the room authors its own shadows. */}
      {wash && !open && (
        <GroundWash
          position={[0, PIT_FLOOR_Y + 0.01, 0]}
          width={EXCAVATION.w - 0.4}
          depth={EXCAVATION.d - 0.4}
          opacity={0.55}
        />
      )}
    </>
  );
}
