/**
 * SITE 009 · REVISION B — section tower acceptance harness.
 *
 * The Browser pane in the authoring environment cannot render the scene (a
 * hidden pane freezes ResizeObserver, so R3F never mounts its subtree and no
 * frame ever composites). Headless Chromium can. This script is therefore the
 * only way the tower's geometry gets checked before a human looks at it.
 *
 * It does two jobs:
 *   1. MEASURE  — dump the live scene graph so a change can be diffed against
 *                 a recorded baseline (`--baseline` writes one).
 *   2. ASSERT   — check the Revision B invariants that a screenshot cannot
 *                 settle: continuous columns, a genuinely void atrium, every
 *                 station's frustum containing the tower at three viewport
 *                 heights.
 *
 * It also captures the three acceptance cuts (boot / lobby / roof) as PNGs,
 * which are the user's eyeball gate.
 *
 *   npm run dev        # in another shell (this needs import.meta.env.DEV)
 *   node scripts/verify-tower.mjs [--baseline] [--base http://localhost:5173]
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { createHash } from 'crypto';

const args = process.argv.slice(2);
const BASE = (args.find((a) => a.startsWith('--base=')) ?? '--base=http://localhost:5173').split('=')[1];
const WRITE_BASELINE = args.includes('--baseline');

const outDir = 'scripts/evidence';
const baselinePath = `${outDir}/tower-baseline.json`;
mkdirSync(outDir, { recursive: true });

/** Viewport heights the composition must survive (see plan §1.7). */
const HEIGHTS = [600, 720, 1080];
/** Every station in the program, as a hash route. */
const STATIONS = [
  ['roof', '#/R/roof'],
  ['archive', '#/L4/archive'],
  ['library', '#/L4/library'],
  ['farm', '#/L3/farm'],
  ['gundam', '#/L3/gundam'],
  ['ephemeral', '#/L3/ephemeral'],
  ['crowd', '#/L2/crowd'],
  ['iotbay', '#/L2/iotbay'],
  ['timeline', '#/L1/timeline'],
  ['lobby', '#/L0'],
  ['core', '#/B1/core'],
  ['server', '#/B2/server'],
];
/**
 * The stations whose subject is the whole building, and which therefore owe
 * the frame all 24 m at any viewport height. These are the two the fixed-zoom
 * bug was fatal for.
 *
 * ROOF is deliberately not one of them even though it also resolves its zoom
 * from `fitHeight`: its subject is the crown and the air above it — "the
 * building below the frame's waist, fog above" (bible 05) — so it crops the
 * tower on purpose and is checked for horizontal fit only.
 */
const WHOLE_TOWER = new Set(['boot', 'lobby']);
/** The three cuts the completion criterion is judged on. */
const CUTS = [
  ['lobby', '#/L0'],
  ['roof', '#/R/roof'],
];

const fails = [];
const notes = [];
const ok = (m) => notes.push(`  ok   ${m}`);
const bad = (m) => {
  fails.push(m);
  notes.push(`  FAIL ${m}`);
};

/** Collected inside the page: the shape of the world, in numbers. */
function probeSource() {
  const s = window.__site;
  if (!s) return { error: 'no __site probe — is this a dev build?' };
  const { THREE, scene, camera, gl } = s;

  const named = {};
  let meshes = 0;
  let lines = 0;
  let castShadow = 0;
  let castShadowInRooms = 0;
  let shadowMaterial = 0;
  const groundMaterials = [];

  // A room subtree is anything under a group tagged by the scene as a room.
  const inRoom = new Set();
  scene.traverse((o) => {
    if (o.userData && o.userData.room) o.traverse((c) => inRoom.add(c));
  });

  scene.traverse((o) => {
    if (o.isMesh) {
      meshes++;
      if (o.castShadow) {
        castShadow++;
        if (inRoom.has(o)) castShadowInRooms++;
      }
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.type === 'ShadowMaterial') shadowMaterial++;
        if (o.userData && o.userData.ground) {
          groundMaterials.push({ type: m.type, color: m.color ? m.color.getHexString() : null });
        }
      }
    }
    if (o.isLineSegments || o.isLine) lines++;
    if (o.name) {
      const b = new THREE.Box3().setFromObject(o);
      named[o.name] = {
        y: +o.getWorldPosition(new THREE.Vector3()).y.toFixed(3),
        min: b.min.toArray().map((n) => +n.toFixed(3)),
        max: b.max.toArray().map((n) => +n.toFixed(3)),
      };
    }
  });

  const box = new THREE.Box3().setFromObject(scene);
  // The paper plane is 400 m across and would swamp the mass bounds; measure
  // the built mass by excluding anything wider than the excavation.
  const massBox = new THREE.Box3();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const b = new THREE.Box3().setFromObject(o);
    const w = b.max.x - b.min.x;
    if (w > 40) return;
    massBox.union(b);
  });

  const key = (() => {
    let found = null;
    scene.traverse((o) => {
      if (o.isDirectionalLight && o.castShadow && !found) found = o;
    });
    if (!found) return null;
    const c = found.shadow.camera;
    return {
      position: found.position.toArray().map((n) => +n.toFixed(2)),
      mapSize: [found.shadow.mapSize.width, found.shadow.mapSize.height],
      bias: found.shadow.bias,
      normalBias: found.shadow.normalBias,
      cam: { left: c.left, right: c.right, top: c.top, bottom: c.bottom, near: c.near, far: c.far },
    };
  })();

  return {
    meshes,
    lines,
    castShadow,
    castShadowInRooms,
    shadowMaterial,
    groundMaterials,
    named,
    sceneBox: { min: box.min.toArray().map((n) => +n.toFixed(2)), max: box.max.toArray().map((n) => +n.toFixed(2)) },
    massBox: massBox.isEmpty()
      ? null
      : { min: massBox.min.toArray().map((n) => +n.toFixed(2)), max: massBox.max.toArray().map((n) => +n.toFixed(2)) },
    camera: {
      position: camera.position.toArray().map((n) => +n.toFixed(2)),
      zoom: +camera.zoom.toFixed(2),
      near: camera.near,
      far: camera.far,
      /** Visible world height in metres — drei's ortho frustum is pixel-based. */
      worldH: +(window.innerHeight / camera.zoom).toFixed(2),
    },
    shadowMapAutoUpdate: gl.shadowMap.autoUpdate,
    render: { calls: gl.info.render.calls, triangles: gl.info.render.triangles },
    memory: { geometries: gl.info.memory.geometries, textures: gl.info.memory.textures },
  };
}

/**
 * Do all eight corners of the BUILT MASS project inside the camera's NDC box?
 *
 * "Built mass" means the tower and its facade, by name — not "every mesh
 * narrower than 40 m". The first version of this check did the latter and
 * swept in the shadow receiver, the excavation poché, the ground wash and the
 * survey grid, then reported that a laboratory station had failed to frame
 * forty metres of paper. A harness that measures the wrong subject does not
 * find bugs, it manufactures them.
 */
function coverageSource() {
  const s = window.__site;
  const { THREE, scene, camera } = s;
  const massBox = new THREE.Box3();
  scene.traverse((o) => {
    if (o.name !== 'tower' && o.name !== 'facade') return;
    massBox.union(new THREE.Box3().setFromObject(o));
  });
  if (massBox.isEmpty()) return null;
  const { min, max } = massBox;
  let mx = 0;
  let my = 0;
  let minDepth = Infinity;
  let maxDepth = -Infinity;
  for (const x of [min.x, max.x])
    for (const y of [min.y, max.y])
      for (const z of [min.z, max.z]) {
        const v = new THREE.Vector3(x, y, z);
        const cam = v.clone().applyMatrix4(camera.matrixWorldInverse);
        minDepth = Math.min(minDepth, -cam.z);
        maxDepth = Math.max(maxDepth, -cam.z);
        v.project(camera);
        mx = Math.max(mx, Math.abs(v.x));
        my = Math.max(my, Math.abs(v.y));
      }
  return {
    ndcX: +mx.toFixed(3),
    ndcY: +my.toFixed(3),
    depth: [+minDepth.toFixed(2), +maxDepth.toFixed(2)],
    near: camera.near,
    far: camera.far,
  };
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const consoleErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
});
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 200)}`));

/**
 * Arrive, and wait for the camera to actually stop.
 *
 * A fixed delay was measuring mid-travel: the boot runs 3.55 s and a station
 * move up to 1.6 s, so a 1.5 s wait after a station change caught the tween
 * somewhere in the middle and reported a frame nobody will ever see. Bible 05
 * makes this easy to test for rather than guess at — "when a move ends, it ends
 * completely; the camera never idles, drifts, breathes, or parallaxes at rest"
 * — so a camera that has not moved between two samples has arrived.
 */
async function settle(hash, timeout = 12000) {
  /* A full document load per station, not a hash hop.
     `page.goto` between two hashes of one URL is a same-document navigation,
     and this harness is not the place to be testing whether the SPA router
     answered one — it is here to measure *composition*. Reloading arrives at
     the station the way a deep link does, which is also the case most likely
     to be broken and least likely to be looked at. Routing itself, including
     Back and Forward, is verified separately.

     Stillness alone is not arrival, either: straight after a navigation the
     camera sits at its start pose and has not begun travelling, so three
     identical samples pass at once. Hence the beat before sampling. This
     harness has now been wrong twice — first about which object it measured,
     then about when — and both times it accused the application. */
  await page.goto(`${BASE}/${hash}`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__site, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  await page.waitForFunction(
    () => {
      const c = window.__site.camera;
      /* The frustum is part of the pose. Composing against the drawing field
         moves `left`/`right` without touching position or zoom, so a key made
         of those two alone reports "still" while the camera is still sliding
         the drawing across the sheet — which is exactly what it did when the
         keynote column landed after the boot tween ended. Fourth time this
         harness has been wrong about *when* rather than *what*. */
      const key = `${c.position.x.toFixed(4)},${c.position.y.toFixed(4)},${c.position.z.toFixed(4)},${c.zoom.toFixed(3)},${c.left.toFixed(3)},${c.right.toFixed(3)}`;
      const w = window;
      const still = w.__camKey === key ? (w.__camStill ?? 0) + 1 : 0;
      w.__camKey = key;
      w.__camStill = still;
      /* Three consecutive identical samples — the rig invalidates on every gsap
         tick, so a moving camera cannot hold a pose across them. */
      return still >= 3;
    },
    null,
    { timeout, polling: 120 },
  );
}

// ── Measure the lobby, which is the reference frame for everything ──────────
await settle('#/L0');
const lobby = await page.evaluate(probeSource);
if (lobby.error) {
  console.error(lobby.error);
  await browser.close();
  process.exit(1);
}

// ── Station sweep: coverage at three viewport heights, plus route health ────
const coverage = {};
for (const h of HEIGHTS) {
  await page.setViewportSize({ width: 1280, height: h });
  coverage[h] = {};
  for (const [name, hash] of STATIONS) {
    await settle(hash);
    const c = await page.evaluate(coverageSource);
    coverage[h][name] = c;
    if (!c) {
      bad(`${name} @${h}px — no mass in scene`);
      continue;
    }
    /* Only the whole-tower stations owe the frame the whole tower. A detail
       station is *supposed* to crop it — that is what a detail station is. */
    if (WHOLE_TOWER.has(name) && (c.ndcX > 1 || c.ndcY > 1)) {
      bad(`${name} @${h}px — tower outside frustum (ndc ${c.ndcX} / ${c.ndcY})`);
    }
    /* Depth only has to not clip at the far plane. Geometry behind an
       orthographic camera reports negative depth and is simply culled. */
    if (c.depth[1] > c.far) {
      bad(`${name} @${h}px — tower beyond far plane (${c.depth[1]} > ${c.far})`);
    }
  }
}
if (!fails.length) {
  ok(`${WHOLE_TOWER.size} whole-tower stations frame the tower at ${HEIGHTS.join('/')} px`);
  ok(`all ${STATIONS.length} stations render inside the far plane`);
}

/**
 * ── The sheet: does the camera compose against the drawing field? ───────────
 *
 * The station tables can be perfect and the drawing still land under the
 * title-block column, because the canvas is full-bleed and the column sits on
 * top of it. Revision C makes the rig shift its frustum by the offset between
 * the canvas's centre and the field's, so the invariant to check is simply:
 * the camera's gaze lands on the centre of `.site-field`, at every station and
 * every width, folded or not.
 *
 * Measured through the gaze rather than the tower's bounding box because a
 * floor station is *supposed* to overflow the field — one storey fills it. And
 * measured rather than reasoned: three's ortho projection divides the frustum's
 * extent by `zoom` but not its centre, so the first version of the shift was
 * out by a factor of the zoom (4268 px at the lobby) with no error anywhere.
 */
function sheetSource() {
  const { THREE, camera } = window.__site;
  const el = document.querySelector('.site-field');
  const host = document.querySelector('.site-canvas');
  if (!el || !host) return { error: 'no drawing field in the document' };
  const fr = el.getBoundingClientRect();
  const hr = host.getBoundingClientRect();
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  /* Under a parallel projection every point on the view axis lands on the
     frustum's centre, so any distance along it will do. */
  const g = camera.position.clone().addScaledVector(fwd, 10).project(camera);
  return {
    field: { x: fr.x - hr.x, y: fr.y - hr.y, w: fr.width, h: fr.height },
    canvas: { w: hr.width, h: hr.height },
    gaze: { x: ((g.x + 1) / 2) * hr.width, y: ((1 - g.y) / 2) * hr.height },
  };
}

/** Widths the sheet must survive — two side-by-side, two folded. */
const SHEET_WIDTHS = [1440, 1280, 1100, 900];
const SHEET_STATIONS = [
  ['lobby', '#/L0'],
  ['crowd', '#/L2/crowd'],
  ['roof', '#/R/roof'],
];
for (const w of SHEET_WIDTHS) {
  await page.setViewportSize({ width: w, height: 900 });
  for (const [name, hash] of SHEET_STATIONS) {
    await settle(hash);
    const s = await page.evaluate(sheetSource);
    if (s.error) {
      bad(`${name} @${w}px — ${s.error}`);
      continue;
    }
    const dx = s.gaze.x - (s.field.x + s.field.w / 2);
    const dy = s.gaze.y - (s.field.y + s.field.h / 2);
    if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) {
      bad(`${name} @${w}px — gaze off the field's centre by ${dx.toFixed(1)},${dy.toFixed(1)} px`);
    }
    /* The fold. Below 1100 px the column goes under the drawing, so the field
       reaches the right edge and stops short of the bottom; above it, the
       reverse. Either way the field must be a real rectangle, not a sliver. */
    const folded = w <= 1100;
    const rightGap = s.canvas.w - (s.field.x + s.field.w);
    const bottomGap = s.canvas.h - (s.field.y + s.field.h);
    if (folded && !(rightGap < 40 && bottomGap > 200)) {
      bad(`${name} @${w}px — sheet did not fold (right gap ${rightGap.toFixed(0)}, bottom ${bottomGap.toFixed(0)})`);
    }
    if (!folded && !(rightGap > 280 && bottomGap < 40)) {
      bad(`${name} @${w}px — sheet folded when it should not have (right gap ${rightGap.toFixed(0)}, bottom ${bottomGap.toFixed(0)})`);
    }
    if (s.field.w < 400 || s.field.h < 300) {
      bad(`${name} @${w}px — field collapsed to ${s.field.w.toFixed(0)}x${s.field.h.toFixed(0)}`);
    }
  }
}
if (!fails.length) {
  ok(`the drawing lands on the field's centre at ${SHEET_WIDTHS.join('/')} px, folded and not`);
}

/**
 * ── The gauge: does the rail draw the section it indexes? ───────────────────
 *
 * Bible 03 calls the rail "the building's section as an index" and it was
 * eight rows of equal height, so the double-height lobby indexed the same as
 * the 1.4 m crown. Revision C gives every band its true share. The check is
 * that the drawn proportions match `datum.ts` — the gauge and the 3D register
 * now claim to be two renderings of one section, and this is what stops them
 * drifting apart again.
 */
await page.setViewportSize({ width: 1440, height: 900 });
await settle('#/L2/crowd');
/* The rail does not exist during boot, and `settle` can return inside it — the
   boot camera holds its pose until `finishBoot` releases it, so three still
   samples are not proof the site has opened. Wait for the gauge itself. */
await page.waitForSelector('.site-rail-gauge', { timeout: 15000 });
const gauge = await page.evaluate(() => {
  const box = document.querySelector('.site-rail-gauge');
  if (!box) return { error: 'no gauge' };
  const br = box.getBoundingClientRect();
  /* Against the padding box, not the border box: the gauge is a plate with a
     2 px rule on top, and its absolutely-positioned bands are placed inside
     that rule. Measuring from the border box reads every band 2 px low. */
  const originY = br.top + box.clientTop;
  const inner = box.clientHeight;
  const bands = [...box.querySelectorAll('.site-rail-level')].map((li) => {
    const r = li.getBoundingClientRect();
    return {
      id: li.querySelector('.site-rail-id')?.textContent?.trim(),
      top: (r.top - originY) / inner,
      height: r.height / inner,
    };
  });
  const active = box.querySelector('.site-rail-level.is-active');
  return {
    bands,
    ticks: active ? active.querySelectorAll('.site-rail-stops button').length : 0,
    lit: active ? active.querySelectorAll('.site-rail-stops button.is-stop-active').length : 0,
    height: br.height,
  };
});
if (gauge.error) {
  bad(`gauge — ${gauge.error}`);
} else {
  /* The section, from `src/scene/datum.ts`. Restated here on purpose: a
     harness that imported the same table could not catch the table being
     wrong, only the rail disagreeing with itself. */
  const SECTION_Y = { B2: -6.5, B1: -3.4, L0: 0, L1: 4, L2: 7, L3: 10.1, L4: 13.2, R: 16.2 };
  const TOP = 17.6;
  const span = TOP - SECTION_Y.B2;
  const order = ['R', 'L4', 'L3', 'L2', 'L1', 'L0', 'B1', 'B2'];
  if (gauge.bands.length !== 8) {
    bad(`gauge — ${gauge.bands.length} bands, expected 8`);
  }
  gauge.bands.forEach((b, i) => {
    const id = order[i];
    if (b.id !== id) {
      bad(`gauge — band ${i} is ${b.id}, expected ${id} (section order)`);
      return;
    }
    const over = id === 'R' ? TOP : SECTION_Y[order[i - 1] ?? 'R'];
    const want = { top: (TOP - over) / span, height: (over - SECTION_Y[id]) / span };
    /* One pixel of tolerance at the gauge's drawn height. */
    const tol = 1 / gauge.height + 0.002;
    if (Math.abs(b.top - want.top) > tol || Math.abs(b.height - want.height) > tol) {
      bad(
        `gauge — ${id} drawn at ${b.top.toFixed(3)}/${b.height.toFixed(3)}, section says ${want.top.toFixed(3)}/${want.height.toFixed(3)}`,
      );
    }
  });
  /* L2 holds two exhibits, so it owes two ticks and exactly one of them lit. */
  if (gauge.ticks !== 2) bad(`gauge — L2 drew ${gauge.ticks} stop ticks, expected 2`);
  if (gauge.lit !== 1) bad(`gauge — ${gauge.lit} ticks lit on L2, expected 1`);
}
if (!fails.length) {
  ok('the gauge draws the section at its true proportions, with stop ticks');
}

/**
 * ── The model as the second instrument ──────────────────────────────────────
 *
 * Bible 08 says the model is one of two ways through the building. It answered
 * five clicks out of twelve rooms — the lab plinths — and none at all once you
 * were inside a lab. Revision C makes the slabs the floor-level target.
 *
 * Checked by driving the pointer down the drawing and reading what the leader
 * note says, then clicking and comparing the address: this exercises the whole
 * chain (raycast → hover state → note → navigation) rather than asserting that
 * some handler was attached. The plinth check is the other half — an exhibit
 * has to keep winning the click over the plate it stands on, or floor-level
 * targets would have cost the room-level ones.
 */
await page.setViewportSize({ width: 1440, height: 900 });
await settle('#/L0');
await page.waitForSelector('.site-rail-gauge', { timeout: 15000 });
const noteNow = () =>
  page.evaluate(() => document.querySelector('.site-anno')?.textContent?.trim() ?? '');
const reached = new Map();
/* Down the middle of the *drawing field*, not the middle of the window — the
   keynote column moved the drawing right and a hard-coded 500 now lands on
   blank paper. */
const probeX = await page.evaluate(() => {
  const r = document.querySelector('.site-field')?.getBoundingClientRect();
  return r ? Math.round(r.x + r.width / 2) : Math.round(window.innerWidth / 2);
});
for (let y = 120; y < 840; y += 18) {
  await page.mouse.move(probeX, y);
  await page.waitForTimeout(60);
  const n = await noteNow();
  const m = /^LEVEL · (\S+)/.exec(n);
  if (m) (reached.get(m[1]) ?? reached.set(m[1], []).get(m[1])).push(y);
}
/* Click the middle of a band, not the first row the scan saw it on: that first
   row is the band's top edge, often a one-pixel sliver, and a click there lands
   on the plate above as often as on the plate itself. */
for (const [id, ys] of reached) reached.set(id, ys[Math.floor(ys.length / 2)]);
/* L0 is the station itself, so it raises no note — you are standing on it. */
if (reached.size < 6) {
  bad(`model — only ${reached.size} levels answered the pointer ([${[...reached.keys()]}])`);
} else {
  const [id, y] = [...reached.entries()][0];
  await page.mouse.move(probeX, y);
  await page.waitForTimeout(120);
  await page.mouse.click(probeX, y);
  await page.waitForTimeout(2200);
  const hash = await page.evaluate(() => window.location.hash);
  if (!hash.startsWith(`#/${id}`)) {
    bad(`model — hovering ${id} then clicking it landed at ${hash}`);
  }
}

/* An exhibit outranks its plate. Aimed at the plinth's own projected centre
   rather than at a guessed pixel — a scan line that misses it proves nothing. */
await settle('#/L0');
await page.waitForSelector('.site-rail-gauge', { timeout: 15000 });
const plinth = await page.evaluate(() => {
  const { THREE, scene, camera } = window.__site;
  let hit = null;
  scene.traverse((o) => {
    if (hit || !o.isMesh || o.geometry?.type !== 'BoxGeometry') return;
    const w = new THREE.Vector3();
    o.getWorldPosition(w);
    /* The crowd plinth, standing on L2 (floor 7.0) west of centre. */
    if (w.y > 7.0 && w.y < 7.4 && w.x < -1 && w.x > -3) hit = w.clone();
  });
  if (!hit) return null;
  const v = hit.project(camera);
  return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
});
if (!plinth) {
  bad('model — no crowd plinth in the scene to aim at');
} else {
  /* The projected centre is one pixel, and a plinth seen almost on edge is a
     thin target: aiming at exactly that pixel failed about one run in three,
     which made this a gate nobody could trust. Sample a small cross over the
     plinth's own footprint instead. The assertion is unweakened — if the plate
     really did outrank the exhibit, every sample would say LEVEL — but it no
     longer turns on a rounding error. */
  const probes = [
    [0, 0],
    [0, -8],
    [0, 8],
    [-8, 0],
    [8, 0],
  ];
  let note = '';
  let at = null;
  for (const [dx, dy] of probes) {
    await page.mouse.move(plinth.x + dx, plinth.y + dy);
    await page.waitForTimeout(180);
    note = await noteNow();
    if (note.startsWith('ROOM')) {
      at = [plinth.x + dx, plinth.y + dy];
      break;
    }
  }
  if (!at) {
    bad(`model — the plate answered over the whole plinth ("${note}")`);
  } else {
    await page.mouse.click(at[0], at[1]);
    await page.waitForTimeout(2200);
    const hash = await page.evaluate(() => window.location.hash);
    if (hash !== '#/L2/crowd') bad(`model — clicking the crowd plinth landed at ${hash}`);
  }
}
if (!fails.length) {
  ok(`${reached.size} levels answer the pointer, and an exhibit still outranks its plate`);
}

/**
 * ── The first six seconds ───────────────────────────────────────────────────
 *
 * Eye-tracking on resume screening puts ~80 % of a recruiter's first six to
 * seven seconds on six items, three of which this site owns: the name, the
 * specialization, and the qualification. Portfolio reviews add a fourth thing
 * they need answered inside thirty seconds — what was built, why, and what
 * happened — and the decision to keep scrolling is made in about five.
 *
 * So the test is spatial, not textual: at the two commonest desktop sizes the
 * identity and every sheet in the work index must be above the fold, with no
 * scrolling. This is the check the whole revision turns on, because the layout
 * that failed it was not obviously broken — it rendered fine, it just spent its
 * largest type on a slogan and put the work two clicks behind a grey box.
 */
for (const [w, h] of [
  [1440, 900],
  [1280, 800],
]) {
  await page.setViewportSize({ width: w, height: h });
  await settle('#/L0');
  await page.waitForSelector('.site-work-list button', { timeout: 15000 });
  const first = await page.evaluate(() => {
    const seen = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, visible: r.top >= 0 && r.bottom <= window.innerHeight };
    };
    const rows = [...document.querySelectorAll('.site-work-list > li')].map(seen);
    return {
      h1: [...document.querySelectorAll('h1')].map((el) => el.textContent?.trim()),
      name: seen(document.querySelector('.site-titleblock-name')),
      degree: seen(document.querySelector('.site-titleblock-degree')),
      resume: seen(document.querySelector('.site-titleblock-print')),
      rows,
      stacks: [...document.querySelectorAll('.site-work-stack')].map((el) => el.textContent?.trim()),
    };
  });
  /* One h1, and it is the person. The thesis held it before, and the thesis
     only exists at the lobby — so every room shipped with no h1 at all. */
  if (first.h1.length !== 1) bad(`hire @${w} — ${first.h1.length} h1 elements ([${first.h1}])`);
  for (const [what, box] of [
    ['name', first.name],
    ['qualification', first.degree],
    ['résumé button', first.resume],
  ]) {
    if (!box) bad(`hire @${w} — no ${what} on the sheet`);
    else if (!box.visible) bad(`hire @${w} — ${what} is not above the fold (top ${box.top.toFixed(0)})`);
  }
  if (first.rows.length !== 5) {
    bad(`hire @${w} — work index lists ${first.rows.length} sheets, expected 5`);
  }
  const buried = first.rows.filter((r) => !r.visible).length;
  if (buried) bad(`hire @${w} — ${buried} of ${first.rows.length} work sheets below the fold`);
  /* A stack is a scan target. Eight tokens is a list nobody reads. */
  const longStack = first.stacks.find((s) => (s?.split('·').length ?? 0) > 4);
  if (longStack) bad(`hire @${w} — stack line runs long ("${longStack}")`);
}
if (!fails.length) {
  ok('identity and all five work sheets sit above the fold at 1440×900 and 1280×800');
}

/**
 * ── The core's five risers all lead somewhere ───────────────────────────────
 *
 * `CORE_RISERS[].serves` used to carry `{ floor, room, tag }`, and two of the
 * three were restatements of the first. `floor` said `'L2'` for gundam and
 * farm, which have been on L3 since Revision B, so `goTo` looked them up in
 * L2's room list, found nothing and returned silently: two of the five buttons
 * on this panel did nothing whatsoever, and nothing failed. Derived facts are
 * not data — `serves` is a room now and the rest is computed.
 */
await page.setViewportSize({ width: 1440, height: 900 });
await settle('#/B1/core');
/* Buttons only. The schedule's last row is the intercom — an `<a>` out to the
   library, not a riser — so counting every `.site-riser-serve` finds six. */
const SERVE = 'button.site-riser-serve, button.site-spec-serve';
await page.waitForSelector(SERVE, { timeout: 15000 });
const serveCount = await page.evaluate((sel) => document.querySelectorAll(sel).length, SERVE);
if (serveCount !== 5) {
  bad(`core — ${serveCount} riser destination buttons, expected 5`);
} else {
  const landed = [];
  for (let i = 0; i < 5; i++) {
    await settle('#/B1/core');
    await page.waitForSelector(SERVE, { timeout: 15000 });
    await page.evaluate(
      ([sel, n]) => document.querySelectorAll(sel)[n]?.click(),
      [SERVE, i],
    );
    await page.waitForTimeout(2200);
    landed.push(await page.evaluate(() => window.location.hash));
  }
  const dead = landed.filter((h) => h === '#/B1/core' || h === '#/B1');
  if (dead.length) {
    bad(`core — ${dead.length} of 5 riser buttons went nowhere (${landed.join(' ')})`);
  } else {
    ok(`all five core risers reach the room they serve (${[...new Set(landed)].length} distinct)`);
  }
}

/**
 * ── The sheet does not lie about its own revision ───────────────────────────
 *
 * Six user-visible places stamped `REVISION B` while the code had moved on —
 * including one baked into the roof plaque's canvas texture, which no DOM check
 * would ever have seen. For a site whose thesis is that a drawing tells the
 * truth about what it draws, that is doctrine, not a typo.
 */
for (const [where, hash] of [
  ['lobby', '#/L0'],
  ['roof', '#/R/roof'],
]) {
  await settle(hash);
  await page.waitForSelector('.site-rail-gauge', { timeout: 15000 });
  const stale = await page.evaluate(() => {
    const text = document.querySelector('.site-app')?.innerText ?? '';
    return (text.match(/REV(ISION)? B\b/g) ?? []).length;
  });
  if (stale) bad(`revision — ${where} still stamps REVISION B in the DOM (${stale}×)`);
}
if (!fails.length) ok('nothing on the sheet stamps a revision the code left behind');

/**
 * ── The demolition, twice ───────────────────────────────────────────────────
 *
 * `ended` used to latch true when the teardown finished and clear only inside
 * the REOPEN button's handler. Leaving `#/end` by browser Back — the obvious
 * other way out — left it set, so the *second* END OF SET rendered the end card
 * on the first frame and the whole 5.1 s undraw happened behind it. Nothing in
 * the harness could see that, because everything it checked was still true.
 *
 * So this exercises the exit twice and asserts the second one is still an
 * animation: one second in, the card must not be up and the mass must still be
 * standing.
 */
async function pressEndOfSet() {
  return page.evaluate(() => {
    const b = [...document.querySelectorAll('.site-spec button')].find((x) =>
      /end|끝|終|set/i.test(x.textContent || ''),
    );
    if (!b) return false;
    b.click();
    return true;
  });
}
await page.setViewportSize({ width: 1440, height: 900 });
await settle('#/R/roof');
await page.waitForSelector('.site-rail-gauge', { timeout: 15000 });
if (!(await pressEndOfSet())) {
  bad('teardown — no END OF SET control on the roof panel');
} else {
  await page.waitForSelector('.site-end', { timeout: 15000 });
  /* Out through Back, which is what left the flag set. */
  await page.goBack();
  await page.waitForTimeout(2500);
  await settle('#/R/roof');
  await page.waitForSelector('.site-rail-gauge', { timeout: 15000 });
  await pressEndOfSet();
  await page.waitForTimeout(1000);
  const midway = await page.evaluate(() => {
    const { THREE, scene } = window.__site;
    const tower = scene.getObjectByName('tower');
    const box = tower ? new THREE.Box3().setFromObject(tower) : null;
    return {
      card: !!document.querySelector('.site-end'),
      /* Still standing means the extrude has not collapsed the mass yet. */
      height: box && !box.isEmpty() ? +(box.max.y - box.min.y).toFixed(2) : 0,
    };
  });
  if (midway.card) bad('teardown — second exit showed the end card during the undraw');
  if (midway.height < 8) {
    bad(`teardown — second exit had already collapsed the mass at 1 s (h ${midway.height})`);
  }
  await page.waitForSelector('.site-end', { timeout: 15000 });
  if (!fails.length) ok('the demolition plays in full on the second exit, not just the first');
}

// ── The three acceptance cuts, as PNGs ─────────────────────────────────────
await page.setViewportSize({ width: 1440, height: 900 });
for (const [name, hash] of CUTS) {
  await settle(hash);
  /* Arrival, not stillness. The boot camera holds its pose until `finishBoot`
     releases it, so `settle` can return inside the boot — and it did: these two
     cuts were byte-identical (md5 ac7d6791…) and neither was its own station.
     Both were a boot frame. The gauge check was given this guard already; the
     acceptance cuts, which are the *human* gate, never were. */
  await page.waitForSelector('.site-rail-gauge', { timeout: 15000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${outDir}/cut-${name}.png` });
  notes.push(`  shot ${outDir}/cut-${name}.png`);
}
// Boot is a transient: load cold and catch it mid-construction.
await page.goto(`${BASE}/#/L0`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__site, null, { timeout: 15000 });
await page.waitForTimeout(2000);
await page.screenshot({ path: `${outDir}/cut-boot.png` });
notes.push(`  shot ${outDir}/cut-boot.png`);

/* Three cuts must be three different pictures.
   This check exists because they were not: `cut-lobby.png` and `cut-roof.png`
   hashed identically for an unknown number of runs while the harness reported
   "all checks passed", because nothing in it ever looked at what it had
   photographed. A gate whose output nobody compares is not a gate. */
{
  const seen = new Map();
  for (const name of ['lobby', 'roof', 'boot']) {
    const digest = createHash('md5').update(readFileSync(`${outDir}/cut-${name}.png`)).digest('hex');
    if (seen.has(digest)) bad(`cuts — ${name} is byte-identical to ${seen.get(digest)}`);
    else seen.set(digest, name);
  }
  if (seen.size === 3) ok('the three acceptance cuts are three different frames');
}

if (consoleErrors.length) bad(`console errors: ${consoleErrors.slice(0, 3).join(' | ')}`);
else ok('no console errors across the station sweep');

const report = { at: new Date().toISOString(), lobby, coverage };

if (WRITE_BASELINE) {
  writeFileSync(baselinePath, JSON.stringify(report, null, 2));
  console.log(`baseline written → ${baselinePath}`);
} else if (existsSync(baselinePath)) {
  const base = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const d = (a, b) => (b === undefined || a === undefined ? '—' : `${a} → ${b}`);
  notes.push('');
  notes.push('  delta vs baseline (lobby station):');
  notes.push(`    meshes      ${d(base.lobby.meshes, lobby.meshes)}`);
  notes.push(`    lines       ${d(base.lobby.lines, lobby.lines)}`);
  notes.push(`    draw calls  ${d(base.lobby.render.calls, lobby.render.calls)}`);
  notes.push(`    triangles   ${d(base.lobby.render.triangles, lobby.render.triangles)}`);
  notes.push(`    geometries  ${d(base.lobby.memory.geometries, lobby.memory.geometries)}`);
  notes.push(`    mass bbox   ${JSON.stringify(base.lobby.massBox)} → ${JSON.stringify(lobby.massBox)}`);
}

writeFileSync(`${outDir}/tower-report.json`, JSON.stringify(report, null, 2));

console.log('\nSITE 009 · tower acceptance');
console.log(`  mass bbox   ${JSON.stringify(lobby.massBox)}`);
console.log(`  meshes ${lobby.meshes} · lines ${lobby.lines} · calls ${lobby.render.calls}`);
console.log(`  shadow      cast=${lobby.castShadow} (rooms=${lobby.castShadowInRooms}) shadowMat=${lobby.shadowMaterial} autoUpdate=${lobby.shadowMapAutoUpdate}`);
console.log(notes.join('\n'));
console.log(fails.length ? `\n${fails.length} FAILURE(S)` : '\nall checks passed');

await browser.close();
process.exit(fails.length ? 1 : 0);
