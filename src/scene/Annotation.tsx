import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { FD, FW, LEVELS } from './datum';
import { usePalette } from './palette';
import { makeEngraving } from './textures';

/**
 * The drawing-office register — the floor codes, drawn against the section.
 *
 * The whole argument of Revision B is that the program is legible as *levels*:
 * eight plates, named, in order. Until now the naming lived only in the HTML
 * rail, so the 3D said "a building" and the HUD said "B2 · B1 · L0 …" and
 * nothing tied the two together. This is the tie, drawn the way a drawn
 * elevation is annotated: a datum string down one side of the sheet, one
 * extension line per level, a tick where the line meets the string, and the
 * code lettered outboard of it (bible 02 · "floor codes (L0–L4, B1, B2, R)";
 * bible 07 · "the dimension string — extension lines, ticks, centered figure").
 *
 * Three laws shape everything below.
 *
 * · **It is the sheet's furniture, not the building's.** The register stands
 *   beside the section in clear air, at the elevations the section actually
 *   holds — never stuck to a plate, never floating over the massing. Bible 07
 *   bans a fifth HUD fixture and an occluding overlay both; this is neither. It
 *   is drawn, in the scene, in graphite, at the scale of the drawing.
 *
 * · **It is not present at every station.** A floor code beside a lab bench is
 *   noise: at a detail station there is exactly one level in frame and it is
 *   already named on the rail and in the wall label. So the register is drawn
 *   only when the whole tower is in view, and `towerInView` defaults to false —
 *   the component's resting state is to draw nothing at all.
 *
 * · **Eight strings are three draw calls.** One welded line buffer for the
 *   spine and the extension lines, one for the ticks, and one plane carrying
 *   all eight codes off a single atlas canvas. Not eight of anything.
 */

/* ── Where the register stands ───────────────────────────────────────────── */

/**
 * The register is a flat plane turned to face the camera and pushed out along
 * the camera's screen-*left*, which is what makes it land beside the drawing
 * rather than on it.
 *
 * Both whole-tower stations (`boot`, `lobby` in `camera/OrthoRig`) share one
 * ground azimuth — deliberately, so the opening move is a dolly rather than an
 * orbit — which is the only reason a fixed plane can serve both. `STATION_TURN`
 * is that azimuth expressed as the plane's turn about Y, and it is the single
 * number in this file that is a *reading* of another file rather than a
 * derivation from it: the one thing to revisit if a whole-tower station is ever
 * recomposed. Everything else follows from it.
 *
 * The offset runs along the camera's x axis exactly, which is orthogonal to its
 * up axis, so every code lands at precisely the screen height of the plate line
 * it names. That is a property of the geometry rather than a number nudged
 * until it looked right: change the stations' elevation and it still holds.
 */
const REGISTER_D = 8.6;

/**
 * `lobby` stands at [4.0, 12, 20.8] and `boot` at [4.9, 22, 25.0] — the same
 * bearing, seen from two heights. A plane whose normal is that bearing faces
 * both, and turning it by atan2(x, z) is what puts it there.
 */
const STATION_TURN = Math.atan2(4.0, 20.8);

/**
 * Where the building's own silhouette ends, in the register's local x — the
 * footprint's half-width and half-depth projected onto the camera's screen-right
 * axis. Deriving it means the extension lines can be run to one length and still
 * stop the same short distance off the massing at every level, whatever bearing
 * the stations are composed on.
 */
const BUILD_EDGE =
  REGISTER_D - ((FW / 2) * Math.cos(STATION_TURN) + (FD / 2) * Math.sin(STATION_TURN));

/** The drafting gap: a leader never touches the thing it points at. */
const GAP = 0.3;
/** Half-length of the 45° tick where an extension line meets the string. */
const TICK = 0.17;
/** The string overruns the outermost plate, the way a datum line does. */
const OVERRUN = 0.7;

/**
 * The lettered code cell, in metres.
 *
 * The register is drawn at the scale of the *drawing*, not of the screen: it is
 * sheet furniture, and the sheet already scales — the survey grid, the
 * footprint, the whole section resolve their size from the station's fit. A
 * px-locked label beside a world-locked drawing would be the one element in the
 * scene that did not belong to it. The cost is that the size has to survive the
 * whole range the tower stations are composed across (600 to 1080 px of
 * viewport, per the acceptance harness), so the cell is sized for the *short*
 * end: ~9 px of cap height at 600, ~13 at 900, ~16 at 1080.
 */
const CODE_W = 1.02;
const CODE_H = 0.68;
/** Outboard of the string, clear of the tick. */
const CODE_X = -(CODE_W / 2 + GAP / 2 + TICK);

/* ── The lettering ───────────────────────────────────────────────────────── */

/**
 * One canvas for all eight codes, stacked as cells (bible 10 · ② Engraving:
 * any text that lives on a surface is drawn once to a canvas in palette
 * colors). An atlas rather than a texture apiece for the reason the survey grid
 * is one buffer rather than sixty-six: eight labels must not cost eight of
 * anything. 96 × 512 keeps the long side at the kit's ceiling.
 */
const CELL_W = 96;
const CELL_H = 64;
const GLYPH = 40;

function codeAtlas(codes: readonly string[], ink: string): THREE.CanvasTexture {
  return makeEngraving(CELL_W, CELL_H * codes.length, (ctx) => {
    ctx.clearRect(0, 0, CELL_W, CELL_H * codes.length);
    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${GLYPH}px "IBM Plex Mono", ui-monospace, monospace`;
    /* Tracked wide (bible 07: "+8–12% so it reads as lettering rather than
       words") — laid out per glyph because canvas letter-spacing is not
       reliable across the engines this has to print on. */
    const track = GLYPH * 0.11;
    codes.forEach((code, i) => {
      const text = code.toUpperCase();
      const chars = [...text];
      const widths = chars.map((c) => ctx.measureText(c).width);
      const total = widths.reduce((a, b) => a + b, 0) + track * (chars.length - 1);
      let x = (CELL_W - total) / 2;
      const y = i * CELL_H + CELL_H / 2;
      chars.forEach((c, k) => {
        ctx.fillText(c, x, y);
        x += widths[k] + track;
      });
    });
  });
}

/** Eight quads, one buffer, each UV-mapped to its own cell of the atlas. */
function codeGeometry(elevations: readonly number[]): THREE.BufferGeometry {
  const n = elevations.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const x0 = CODE_X - CODE_W / 2;
  const x1 = CODE_X + CODE_W / 2;
  elevations.forEach((y, i) => {
    const y0 = y - CODE_H / 2;
    const y1 = y + CODE_H / 2;
    /* Cell 0 is drawn at the TOP of the canvas, so v runs downward with i. */
    const v1 = 1 - i / n;
    const v0 = 1 - (i + 1) / n;
    pos.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0);
    uv.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/* ── The ruled work ──────────────────────────────────────────────────────── */

function ruleGeometry(elevations: readonly number[]): THREE.BufferGeometry {
  const p: number[] = [];
  const lo = elevations[0];
  const hi = elevations[elevations.length - 1];
  /* The string itself, overrunning both outermost plates. */
  p.push(0, lo - OVERRUN, 0, 0, hi + OVERRUN, 0);
  /* One extension line per level, stopping a drafting gap off the massing. */
  for (const y of elevations) p.push(GAP, y, 0, BUILD_EDGE - GAP, y, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return g;
}

function tickGeometry(elevations: readonly number[]): THREE.BufferGeometry {
  const p: number[] = [];
  for (const y of elevations) p.push(-TICK, y - TICK, 0, TICK, y + TICK, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return g;
}

/* ── The register ────────────────────────────────────────────────────────── */

export interface AnnotationProps {
  /**
   * Is the whole section in frame? Only the whole-tower stations may draw the
   * register; anywhere else it is noise. Defaults to false: the resting state
   * of this component is to draw nothing.
   */
  towerInView?: boolean;
}

/**
 * Order and depth: the register is an overlay sheet laid over the drawing, so
 * it declines the depth test rather than fighting the sheet for it. Two of the
 * eight codes are below grade, and the paper plane — which does not write depth
 * but does sit between them and the camera — would otherwise decide the matter
 * arbitrarily. A drawing's annotation is never occluded by the drawing.
 */
const OVERLAY_ORDER = 12;

export function Annotation({ towerInView = false }: AnnotationProps) {
  const pal = usePalette();
  const codes = useMemo(() => LEVELS.map((l) => l.id), []);
  const elevations = useMemo(() => LEVELS.map((l) => l.floorY), []);

  const atlas = useMemo(() => codeAtlas(codes, pal.graphite), [codes, pal.graphite]);
  const codeGeom = useMemo(() => codeGeometry(elevations), [elevations]);
  const ruleGeom = useMemo(() => ruleGeometry(elevations), [elevations]);
  const tickGeom = useMemo(() => tickGeometry(elevations), [elevations]);

  /* The kit's rule: the caller disposes, on unmount and on palette change. */
  useEffect(() => () => atlas.dispose(), [atlas]);
  useEffect(() => () => codeGeom.dispose(), [codeGeom]);
  useEffect(() => () => ruleGeom.dispose(), [ruleGeom]);
  useEffect(() => () => tickGeom.dispose(), [tickGeom]);

  if (!towerInView) return null;

  return (
    <group
      name="datum-register"
      position={[
        -REGISTER_D * Math.cos(STATION_TURN),
        0,
        REGISTER_D * Math.sin(STATION_TURN),
      ]}
      rotation={[0, STATION_TURN, 0]}
    >
      {/* Extension lines and the string — hairline (bible 07's lightest tier). */}
      <lineSegments geometry={ruleGeom} renderOrder={OVERLAY_ORDER}>
        <lineBasicMaterial
          color={pal.graphite}
          transparent
          opacity={0.5}
          depthTest={false}
          depthWrite={false}
        />
      </lineSegments>
      {/* The ticks carry the register's weight: they are what the eye lands on. */}
      <lineSegments geometry={tickGeom} renderOrder={OVERLAY_ORDER + 1}>
        <lineBasicMaterial
          color={pal.graphite}
          transparent
          opacity={0.9}
          depthTest={false}
          depthWrite={false}
        />
      </lineSegments>
      <mesh geometry={codeGeom} renderOrder={OVERLAY_ORDER + 2}>
        <meshBasicMaterial
          map={atlas}
          transparent
          depthTest={false}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}
