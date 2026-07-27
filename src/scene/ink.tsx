import { Edges } from '@react-three/drei';
import { createContext, useContext } from 'react';
import * as THREE from 'three';
import { usePalette } from './palette';

/**
 * The drawn layer — everything in the building that is a line rather than a
 * mass. Bible 02's blueprint layer, and the juror's answer to "minimal 3D
 * building is becoming a genre": the line-weight hierarchy is the whole
 * interaction language, so it lives in one file with one owner.
 */

/**
 * Overrides the resting edge-ink color for a subtree. Null = the palette's
 * graphite (the default). The exit teardown provides a blueprint tint here so
 * the whole shell's edges recolor at once without prop-drilling.
 */
export const EdgeInkContext = createContext<string | null>(null);

/** Partial polyline along a path — the ink-on technique (boot footprint, flow traces). */
export function partialPolyline(points: THREE.Vector3[], t: number): THREE.Vector3[] {
  if (t >= 0.999) return points;
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const l = points[i].distanceTo(points[i + 1]);
    lens.push(l);
    total += l;
  }
  let remain = t * total;
  const out: THREE.Vector3[] = [points[0].clone()];
  for (let i = 0; i < lens.length; i++) {
    if (remain <= 0) break;
    if (remain >= lens[i]) {
      out.push(points[i + 1].clone());
      remain -= lens[i];
    } else {
      out.push(new THREE.Vector3().lerpVectors(points[i], points[i + 1], remain / lens[i]));
      remain = 0;
    }
  }
  return out.length >= 2 ? out : [points[0], points[0].clone()];
}

/* ────────────────────────────────────────────────────────────────────────────
 * What `linewidth` actually is
 *
 * drei's <Edges> is a <Line segments> is a three-stdlib LineSegments2 with a
 * LineMaterial, and LineMaterial has two width regimes selected by its
 * `worldUnits` flag. `worldUnits` is implemented as the presence of a
 * WORLD_UNITS define and drei never sets it, so we are permanently in the
 * screen-space regime, where the vertex shader does:
 *
 *     offset *= linewidth;        // pixels
 *     offset /= resolution.y;     // → NDC
 *
 * `resolution` is fed from R3F's `size`, which is CSS pixels. So a weight is a
 * width in CSS pixels, identical at every camera zoom, every station, and every
 * device pixel ratio. The hierarchy is zoom-stable by construction: it cannot
 * invert between the lobby (30 px/m) and the library (290 px/m), which is the
 * one failure mode that would have made a hierarchy worse than none.
 *
 * The consequence that *does* bite is the opposite one: because the weights are
 * absolute pixels, the whole spread has to fit inside the handful of pixels a
 * screen line can occupy. The pre-Revision-B table (1.8 / 1.2 / 1.0 / 0.7 / 1.0)
 * was written against a 3.4 m box and puts the four structural roles inside
 * 1.1 px of each other — 0.2 px between a floor plate and a column. At any
 * viewport that difference is below the threshold of sight, which is precisely
 * why the section reads as a grey thicket: the hierarchy was declared, not
 * drawn.
 *
 * So the table below is stretched to the limits bible 07 allows and the
 * differences are carried on two axes at once, the way pencil grades are: a
 * lighter line is both thinner and greyer. Weight alone cannot separate five
 * roles in three pixels; weight × tone can.
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Resting line weights by structural role, in CSS pixels (bible 02 · the strict
 * hierarchy; bible 07 · the line table).
 *
 * The ceiling is fixed by law, not taste: bible 07 reserves "heavy (~2+)" for
 * the active edge, in signal, and only signal. No resting line may reach it —
 * so `footprint` sits at the medium weight the same table names for footprints
 * and resting edges (~1.5) rather than the old 1.8, which had quietly annexed
 * the hover register. The floor is fixed by the renderer: LineMaterial draws a
 * screen-space quad with no coverage antialiasing, so a sub-pixel width relies
 * on MSAA for its lightness. That is exactly the behaviour a hairline wants and
 * exactly why `mullion` is allowed to sit at half a pixel — it is *supposed* to
 * be a line you have to decide to look at.
 */
export const INK_WEIGHT = {
  /** The footprint and the cut — the drawing's own boundary. */
  footprint: 1.5,
  /** Floor plates: the section's rhythm, and what the eye counts. */
  slab: 1.35,
  /** Walls, piers, columns — the primary structure the plates land on. */
  wall: 0.85,
  /** Glazing bars and other secondary members. */
  mullion: 0.5,
  /**
   * Exhibits — apparatus, not architecture, so under the frame that holds it.
   * (This sat at 0.9 against `wall`'s 0.85, i.e. thicker *and*, with its tone,
   * darker than the columns and piers carrying it — the exact inversion the
   * line above forbids, and against 02's "strict hierarchy".)
   */
  exhibit: 0.7,
} as const;

export type InkRole = keyof typeof INK_WEIGHT;

/**
 * The second axis: how black the line is laid down (a 4H line is not merely
 * thinner than an HB, it is greyer). Multiplies the graphite, so the same table
 * serves the PAPER print and the INK negative without a second set of numbers.
 */
export const INK_TONE: Record<InkRole, number> = {
  footprint: 1,
  slab: 1,
  wall: 0.85,
  mullion: 0.5,
  exhibit: 0.72,
};

/* ────────────────────────────────────────────────────────────────────────────
 * Distance as a line weight
 *
 * Orthographic projection removes every depth cue a perspective drawing gets
 * for free: the far side of the tower is drawn at exactly the size and exactly
 * the weight of the near side, and a 6 m deep building flattens into a lattice.
 * Drafting's answer predates the computer — the cut is heaviest, what is near
 * is firm, what is far is faint.
 *
 * <Edges> is one material per mesh, so a per-mesh distance uniform would grade
 * a whole plate as a unit (the near and far edge of the *same* slab are the
 * thing that has to differ) and vertex colors would have to be recomputed from
 * the camera on every station change. Both were the wrong shape. What works is
 * a per-fragment grade, injected once into LineMaterial.
 *
 * Two decisions inside it are worth stating, because the obvious versions of
 * both are wrong:
 *
 * · It measures distance **in plan**, not along the view axis. View depth is
 *   the natural thing to reach for and it fails immediately here: every station
 *   looks *down*, so view depth is partly elevation, and a 24 m tower graded by
 *   it fades its own crown for being tall rather than for being far. Projecting
 *   onto the camera's horizontal axis instead grades the section the way a
 *   drawing does — by which side of the cut a member stands on.
 *
 * · It is measured from the world origin, which is what makes it
 *   station-independent. The building is built around the origin, so one span
 *   is correct from all thirteen stations: no props, no uniform to drive, and
 *   nothing to keep in sync with the camera rig.
 *
 * It grades alpha rather than color so a receding line thins into whatever is
 * behind it, which holds in both prints — mixing toward the sheet would turn a
 * far edge into a *dark* line in the INK negative, a different mark rather than
 * a fainter one.
 *
 * The patch is a string substitution into a third-party shader, so it checks
 * for its two hooks and silently declines if three-stdlib ever moves them: the
 * failure mode is flat ink, not a black screen.
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Half-depth of the grade, in metres, and the alpha the far edge lands on.
 * The span is the tower's own plan half-depth as the whole-tower stations see
 * it — a little under 4 m on their bearing — so the near face lands at full ink
 * and the far face near `far`, with the section's interior spread across the
 * whole ramp rather than bunched at one end of it.
 */
export const INK_RECEDE = { span: 4, far: 0.45 };

const RECEDE_VERT_HOOK = '#include <fog_vertex>';
const RECEDE_FRAG_HOOK = 'vec4 diffuseColor = vec4( diffuse, alpha );';

/**
 * Module-level and never re-created: three folds `onBeforeCompile.toString()`
 * into the program cache key, so one identity means every edge in the building
 * shares one compiled program.
 *
 * It replaces LineMaterial's own hook, which exists only to define
 * USE_LINE_COLOR_ALPHA for four-component vertex colors. <Edges> never sets
 * vertex colors, so that define is dead code here.
 */
function inkRecede(shader: {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, { value: unknown }>;
}) {
  if (
    !shader.vertexShader.includes(RECEDE_VERT_HOOK) ||
    !shader.fragmentShader.includes(RECEDE_FRAG_HOOK)
  ) {
    return;
  }
  shader.uniforms.inkRecedeSpan = { value: INK_RECEDE.span };
  shader.uniforms.inkRecedeFar = { value: INK_RECEDE.far };
  /* viewMatrix's third row is the camera's world z axis — it points back at the
     camera, so its horizontal part is the "away" direction in plan. A station
     looking straight down would degenerate; none does, and the guard keeps a
     future one flat rather than NaN. */
  shader.vertexShader = `varying float vInkRecede;\n${shader.vertexShader}`.replace(
    RECEDE_VERT_HOOK,
    `${RECEDE_VERT_HOOK}
	vec3 inkWorld = ( modelMatrix * vec4( position.y < 0.5 ? instanceStart : instanceEnd, 1.0 ) ).xyz;
	vec2 inkAway = vec2( viewMatrix[ 0 ][ 2 ], viewMatrix[ 2 ][ 2 ] );
	vInkRecede = length( inkAway ) > 0.001 ? -dot( inkWorld.xz, normalize( inkAway ) ) : 0.0;`,
  );
  shader.fragmentShader =
    `varying float vInkRecede;\nuniform float inkRecedeSpan;\nuniform float inkRecedeFar;\n${shader.fragmentShader}`.replace(
      RECEDE_FRAG_HOOK,
      `${RECEDE_FRAG_HOOK}\n\tdiffuseColor.a *= mix( 1.0, inkRecedeFar, smoothstep( -inkRecedeSpan, inkRecedeSpan, vInkRecede ) );`,
    );
}

/**
 * Edge ink (bible 10 · ① Edge ink): a mass's resting edge as a drawn line —
 * the 07 line-weight hierarchy extended into the third dimension. Under
 * isolate the mass fades but its edges hold: line surviving mass. Place as
 * a child of the mesh it inks.
 *
 * `role` picks weight and tone from the hierarchy and defaults to `exhibit`:
 * every unroled call site in the building is a piece of apparatus, and an
 * apparatus edge belongs under the frame that holds it. `lineWidth` remains as
 * an explicit override for anything that needs to argue with the table.
 */
export function InkEdges({
  threshold = 15,
  role = 'exhibit',
  lineWidth,
  /** Opt out of the depth grade — for anything read flat, on its own. */
  recede = true,
}: {
  threshold?: number;
  /** Structural role — picks the weight and tone from the hierarchy. */
  role?: InkRole;
  /** Explicit width override, in CSS pixels. Tone still follows the role. */
  lineWidth?: number;
  recede?: boolean;
}) {
  const pal = usePalette();
  const override = useContext(EdgeInkContext);
  const w = lineWidth ?? INK_WEIGHT[role];
  const tone = INK_TONE[role];
  return (
    <Edges
      threshold={threshold}
      color={override ?? pal.graphite}
      linewidth={w}
      transparent
      opacity={tone}
      onBeforeCompile={recede ? inkRecede : undefined}
    />
  );
}
