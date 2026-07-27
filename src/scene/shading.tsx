import { useMemo } from 'react';
import * as THREE from 'three';
import { SMALLEST_MARK, useStationScale } from './legibility';
import { usePalette } from './palette';
import { SUN_GROUND, SUN_RUN } from './SiteLights';

/**
 * Authored shading — the shadow catalogue bible 06 fixes by *reading* rather
 * than by technique ("how shadows are achieved is the roadmap's problem —
 * baked, blob, or mapped"). These are the blob and wash half: canvas gradients
 * on horizontal planes, zero runtime cost, the shadow of a maquette under
 * diffuse skylights.
 *
 * Revision B adds one real shadow-casting light for the shell (see
 * `SiteLights.tsx`); the rooms keep their authored catalogue, because each
 * named shadow in it is an acceptance item and a real light would double them.
 */

/**
 * The authored catalogue is drawn in the palette's own ink, not in a fixed one.
 *
 * These three textures were module singletons with PAPER values baked into
 * them — `rgba(42, 44, 46, …)`, which is `PAPER_PRINT.graphite`. In the INK
 * print the sheet is `#0E0F10` and graphite is `#E6E4DF`, so all twenty
 * authored shadows in the building stayed dark-on-dark: nearly invisible, and
 * pointing the opposite way from the one real shadow in the scene, which
 * inverts correctly because `ShadowReceiver` reads `pal.graphite`. "The same
 * drawing, printed as a negative" (bible 06) was broken for the whole
 * catalogue, and only in the print where it is hardest to notice.
 *
 * Cached by tint, so a print switch costs one canvas per gradient and the
 * previous print's texture stays warm for the switch back.
 */
type Paint = (ctx: CanvasRenderingContext2D, rgb: string) => void;

function tintCache(paint: Paint) {
  const cache = new Map<string, THREE.CanvasTexture>();
  return (hex: string): THREE.CanvasTexture => {
    const hit = cache.get(hex);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    const col = new THREE.Color(hex);
    paint(ctx, `${Math.round(col.r * 255)}, ${Math.round(col.g * 255)}, ${Math.round(col.b * 255)}`);
    const tex = new THREE.CanvasTexture(c);
    cache.set(hex, tex);
    return tex;
  };
}

const softGlowTexture = tintCache((ctx, rgb) => {
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb}, 0.9)`);
  g.addColorStop(0.65, `rgba(${rgb}, 0.35)`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
});

interface SoftPatchProps {
  position: [number, number, number];
  width: number;
  depth: number;
  opacity?: number;
}

/** A drawn wash of light on a horizontal surface (lobby sun patch, the cut's borrowed wash). */
export function SoftPatch({ position, width, depth, opacity = 0.3 }: SoftPatchProps) {
  /* Light is the sheet's own colour: paper-white on paper, ink-dark on ink. */
  const pal = usePalette();
  const tex = useMemo(() => softGlowTexture(pal.paper), [pal.paper]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={position}>
      <planeGeometry args={[width, depth]} />
      <meshBasicMaterial map={tex} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

const softShadowTexture = tintCache((ctx, rgb) => {
  // Two-stop falloff (bible 06 · brutalist grounding): a tight near-opaque core
  // so the mass reads as *sitting*, then the soft model-maker's skirt. The dark
  // core is the shadow-gap reveal that ends the "floating" read.
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb}, 0.8)`);
  g.addColorStop(0.35, `rgba(${rgb}, 0.4)`);
  g.addColorStop(0.72, `rgba(${rgb}, 0.12)`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
});

interface BlobShadowProps {
  position: [number, number, number];
  /** Footprint of the shadow in meters. With `rise`, `width` is measured ALONG
   *  the sun's run and `depth` across it — see below. */
  width: number;
  depth: number;
  opacity?: number;
  /**
   * Height of the casting mass above this plane, in metres — the rake.
   *
   * Omitted (the default, and every one of the ~45 existing call sites in
   * `rooms/**` and `Shell.tsx`), the blob is the round drop it has always
   * been: `tail` is 0, `spin` is 0, the position is untouched and the plane is
   * exactly `width × depth`. Nothing about today's look moves.
   *
   * Given a rise, the blob is raked to agree with the one sky. Until now every
   * authored shadow in the building fell straight down while the real key
   * (`SiteLights`) rakes from the south-east at 54.5°, so the drawn shadows and
   * the lit ones pointed different ways. With a rise the blob is lengthened by
   * `rise × SUN_RUN` down-sun, its centre walks half that tail with it, and the
   * plane is spun about its own normal so the long axis lies on the sun's
   * ground vector — a 3 m mass throws a 2.14 m tail to the north-west instead
   * of a puddle. `width` then reads along the run and `depth` across it, and
   * the tail is added to `width` by the component, so a caller still passes the
   * mass's own footprint.
   */
  rise?: number;
}

/**
 * Authored model-shadow (bible 06 / roadmap §2): soft, pale, zero runtime
 * cost — the shadow of a maquette under diffuse skylights.
 */
export function BlobShadow({ position, width, depth, opacity = 0.3, rise = 0 }: BlobShadowProps) {
  const pal = usePalette();
  const scale = useStationScale();
  const tex = useMemo(() => softShadowTexture(pal.graphite), [pal.graphite]);
  /**
   * A drawing has a smallest mark. At the lobby station (30 px per metre) the
   * greenhouse's twenty-four frost shadows are 85 mm across — two and a half
   * pixels each, under the width of the heaviest line in the building, and
   * twenty-four draw calls apiece to smudge a plinth they cannot describe.
   * They are detail at the greenhouse's own station and noise at every other,
   * which is what an authored shadow being sub-pixel actually means.
   */
  if (Math.min(width, depth) * scale < SMALLEST_MARK) return null;
  const tail = rise * SUN_RUN;
  const raked = tail > 1e-4;
  const [gx, gz] = SUN_GROUND;
  const pos: [number, number, number] = raked
    ? [position[0] + (gx * tail) / 2, position[1], position[2] + (gz * tail) / 2]
    : position;
  /* Euler order XYZ means the matrix is Rx·Ry·Rz, so the z term is applied
     first, in the plane's own frame — it spins the blob about its normal
     *before* the plane is laid flat. Once flat, local +X → world +X and local
     +Y → world −Z, so aligning local +X with the ground vector (gx, gz) wants
     φ = atan2(−gz, gx): for [-0.8, -0.6] that is 143.13°. */
  const spin = raked ? Math.atan2(-gz, gx) : 0;
  return (
    <mesh rotation={[-Math.PI / 2, 0, spin]} position={pos}>
      <planeGeometry args={[width + tail, depth]} />
      <meshBasicMaterial map={tex} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

const groundWashTexture = tintCache((ctx, rgb) => {
  // Broad, even darkening — the poured ground reads across the footprint, not as
  // a spot. Graphite family, same doctrine as BlobShadow (bible 06).
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb}, 0.5)`);
  g.addColorStop(0.55, `rgba(${rgb}, 0.32)`);
  g.addColorStop(0.85, `rgba(${rgb}, 0.1)`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
});

interface GroundWashProps {
  position: [number, number, number];
  width: number;
  depth: number;
  opacity?: number;
}

/**
 * The poured ground under the footprint (bible 06 · brutalist grounding): a
 * broad, soft authored darkening so the building sits in a cast field of
 * concrete rather than floating on the bright sheet. Zero runtime cost — the
 * same authored-shadow doctrine as BlobShadow, cut wider and flatter.
 */
export function GroundWash({ position, width, depth, opacity = 0.5 }: GroundWashProps) {
  const pal = usePalette();
  const tex = useMemo(() => groundWashTexture(pal.graphite), [pal.graphite]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={position}>
      <planeGeometry args={[width, depth]} />
      <meshBasicMaterial map={tex} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}
