import { useLayoutEffect, useRef } from 'react';
import type * as THREE from 'three';

/**
 * The one sky (bible 06). A warm key from high south-east, a cool weaker fill
 * from the north-west, a generous ambient because a drawing is never
 * underexposed. There are no other lights, no per-room rigs, and the sun never
 * moves — rooms differ by architecture, not by lighting.
 *
 * Intensities are balanced for the flat (untone-mapped) pipeline so that upward
 * faces sit just under clip and authored values survive to screen.
 *
 * REVISION B — the key casts. The building was a 3.4 m box on a table and every
 * shadow in the site was authored (canvas radial gradients on horizontal
 * planes); that was right for a maquette, and it cannot express a 24.1 m
 * section's raking throw — the tower visibly floated on the sheet. One
 * shadow-casting directional light is the single authorised exception to the
 * roadmap's shadow-map ban. One. No second caster, no bloom, no SSAO, no
 * environment map, no postprocessing of any kind, and the rooms keep their
 * hand-authored shadow catalogue untouched (a real light on top of those would
 * double every named acceptance item — see `shading.tsx`).
 */

/* ── The sun, stated once ───────────────────────────────────────────────── */

/** The sun's scene direction (bible 06 · "≈ [8, 14, 6]"). It never moves. */
export const SUN_DIR: readonly [number, number, number] = [8, 14, 6];

/** Horizontal spread of the sun's direction: |[8, 0, 6]| = 10. */
const SUN_SPREAD = Math.hypot(SUN_DIR[0], SUN_DIR[2]);
const SUN_LEN = Math.hypot(SUN_DIR[0], SUN_DIR[1], SUN_DIR[2]);

/**
 * Horizontal metres of ground shadow per metre of height: 10 / 14 = 0.7143.
 * Exported because the authored blobs in `shading.tsx` have to rake by the same
 * number the real key rakes by, or the drawn shadows disagree with the sun.
 */
export const SUN_RUN = SUN_SPREAD / SUN_DIR[1];

/** Unit ground vector the shadow runs along (down-sun): [-0.8, -0.6] in x/z. */
export const SUN_GROUND: readonly [number, number] = [
  -SUN_DIR[0] / SUN_SPREAD,
  -SUN_DIR[2] / SUN_SPREAD,
];

/* ── The shadow camera — the arithmetic, not a guess ────────────────────── */

/**
 * Sun [8, 14, 6]: |v| = √296 = 17.205, unit [0.4650, 0.8137, 0.3487].
 * Elevation = asin(0.8137) = 54.46°, so ground run per metre of height is
 * 10 / 14 = 0.7143 along the ground unit [-0.8, 0, -0.6]. The mass stands
 * 17.6 m above grade (`TOWER_MAX`), so its shadow tip lands 17.6 × 0.7143 =
 * 12.57 m down-sun — an offset of (-10.06, 0, -7.54) from the crown.
 *
 * Light-space basis about the target T = (0, 5.55, 0) — the mass centroid,
 * (TOWER_MIN + TOWER_MAX) / 2 = (-6.5 + 17.6) / 2 — with three's default up:
 *
 *   z = [ 0.4650,  0.8137,  0.3487]   (T → light)
 *   x = normalize(up × z) = [0.6, 0, -0.8]
 *   y = z × x            = [-0.6510, 0.5812, -0.4882]
 *
 * Project the eight corners of the mass AABB (x ±4, y -6.5…17.6, z ±3):
 *
 *   u = x·(Q−T) ∈ [ -4.80,  +4.80]
 *   v = y·(Q−T) ∈ [-11.07, +11.07]
 *   w = z·(Q−T) ∈ [-12.71, +12.71]
 *
 * The ground shadow adds *nothing* to u/v. Every point of the shadow lies on
 * the same light ray as the corner that threw it, so it carries that corner's
 * (u, v) exactly and differs only in w. The 12.57 m throw is paid for in `far`,
 * not in frustum width: the furthest shadow corner, (-14.06, 0, -10.54), sits
 * at w = -14.73.
 *
 * Hence the light 30 m out along z from T, at (13.95, 29.96, 10.46). Mass depth
 * then runs 30 ± 12.71 = 17.29…42.71 and the ground shadow reaches 44.73;
 * near 10 / far 55 clears both, with slack for whatever the facade hangs off
 * the south face.
 *
 * The frustum is ±14, not the tight ±4.80 × ±11.07. Percentage-closer
 * filtering ignores `shadow.radius` — penumbra IS texel size — so a square
 * frustum keeps the softness isotropic and the extra width buys the "soft-edged
 * … never approach black" reading bible 06 demands. 28 m / 2048 = 13.7 mm per
 * texel, which puts a 120 mm wall at 8.8 texels. That is precisely why 2048 is
 * the floor and not a luxury: at 1024 the wall is 4.4 texels and the mullions
 * alias into dashes.
 */
const KEY_TARGET: [number, number, number] = [0, 5.55, 0];
const KEY_DIST = 30;
const KEY_POS: [number, number, number] = [
  KEY_TARGET[0] + (SUN_DIR[0] / SUN_LEN) * KEY_DIST,
  KEY_TARGET[1] + (SUN_DIR[1] / SUN_LEN) * KEY_DIST,
  KEY_TARGET[2] + (SUN_DIR[2] / SUN_LEN) * KEY_DIST,
];
const SHADOW_HALF = 14;
const SHADOW_NEAR = 10;
const SHADOW_FAR = 55;

/**
 * Depth offset along the receiving surface's normal, in world units. 0.03 m is
 * about 2.2 texels at the frustum above — enough to kill acne, and deliberately
 * used *instead of* a large negative `bias`. A constant negative bias slides the
 * whole shadow down-light and detaches it from the wall foot, which would erase
 * the shadow-gap reveal the resin plates are inset 50 mm to produce
 * (bible 02 · Slab). The reveal is the material identity; it does not get
 * spent on a bias tweak.
 */
const SHADOW_NORMAL_BIAS = 0.03;

export function SiteLights() {
  const key = useRef<THREE.DirectionalLight>(null);

  useLayoutEffect(() => {
    const l = key.current;
    if (!l) return;
    // `light.target` is a bare Object3D that is not in the scene graph, so its
    // world matrix is ours to maintain. The sun never moves (bible 06 states it
    // as law), so once, at mount, is the whole story — no per-frame upkeep.
    l.target.position.set(...KEY_TARGET);
    l.target.updateMatrixWorld();
    // Three does not re-derive the shadow projection when the frustum fields
    // change; declaring them in JSX assigns the numbers and nothing else.
    l.shadow.camera.updateProjectionMatrix();
  }, []);

  return (
    <>
      <ambientLight intensity={0.62} />
      <directionalLight
        ref={key}
        position={KEY_POS}
        intensity={0.66}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-SHADOW_HALF}
        shadow-camera-right={SHADOW_HALF}
        shadow-camera-top={SHADOW_HALF}
        shadow-camera-bottom={-SHADOW_HALF}
        shadow-camera-near={SHADOW_NEAR}
        shadow-camera-far={SHADOW_FAR}
        shadow-bias={0}
        shadow-normalBias={SHADOW_NORMAL_BIAS}
      />
      {/* The fill never casts. Two shadow maps would draw the doubled edge
          bible 06 welcomes as a *reading* at twice the cost, and the second map
          is the exception nobody authorised. */}
      <directionalLight position={[-6, 8, -4]} intensity={0.22} />
    </>
  );
}
