import type { FloorId } from '../building/program';

/**
 * SITE 009 · REVISION B — the vertical datum.
 *
 * This module is the single source of truth for where the building *is*.
 * Bible 02 ("Scale and Rhythm") legislated the section — basements B2/B1 below
 * the sheet, lobby on the ground, timeline, the laboratory floors, archive, and
 * the roof in open air — but the built shell was one 3.4 m box with the floors
 * faked by swapping room contents into the same volume. Revision B builds the
 * section it was always specified to be.
 *
 * Every consumer (shell, ground, camera, facade, rooms, lights) derives its
 * numbers from here. Nothing re-states an elevation by hand; if a storey height
 * moves, it moves once, in this table.
 */

/** Footprint — bible 02: "a rectangle, eight meters by six", drawn in one stroke. */
export const FW = 8;
export const FD = 6;

/** The sheet. Level floors are measured from it; L0 sits exactly on it. */
export const GRADE = 0;

export type SlabMaterial = 'concrete' | 'resin';

export interface Level {
  id: FloorId;
  /** Top of this level's slab — the surface things stand on. */
  floorY: number;
  /** Slab thickness, hanging *below* floorY (bible 02's named millimetres). */
  slabT: number;
  /** Ground and roof plates are concrete; intermediate plates are white resin. */
  slab: SlabMaterial;
}

/**
 * The section, bottom to top. Storey heights follow the codebase's existing
 * voice (`SectionDiagram.tsx` STOREY_M = 2.9) except where the program earns
 * more: B1 is a tall plant room the risers stand in, and L0 is a double-height
 * lobby — the entry is the one place the building spends height on ceremony.
 */
export const LEVELS: Level[] = [
  { id: 'B2', floorY: -6.4, slabT: 0.1, slab: 'concrete' },
  { id: 'B1', floorY: -3.4, slabT: 0.1, slab: 'concrete' },
  { id: 'L0', floorY: 0.0, slabT: 0.1, slab: 'concrete' },
  { id: 'L1', floorY: 4.0, slabT: 0.08, slab: 'resin' },
  { id: 'L2', floorY: 7.0, slabT: 0.08, slab: 'resin' },
  { id: 'L3', floorY: 10.1, slabT: 0.08, slab: 'resin' },
  { id: 'L4', floorY: 13.2, slabT: 0.08, slab: 'resin' },
  { id: 'R', floorY: 16.2, slabT: 0.12, slab: 'concrete' },
];

export const LEVEL: Record<FloorId, Level> = Object.fromEntries(
  LEVELS.map((l) => [l.id, l]),
) as Record<FloorId, Level>;

/** Floor of a level, and the underside of the slab above it (its ceiling). */
export function floorY(id: FloorId): number {
  return LEVEL[id].floorY;
}
export function ceilY(id: FloorId): number {
  const i = LEVELS.findIndex((l) => l.id === id);
  const above = LEVELS[i + 1];
  return above ? above.floorY - above.slabT : LEVEL[id].floorY;
}
/** Clear height of a level — floor to the underside of the plate above. */
export function clearH(id: FloorId): number {
  return ceilY(id) - floorY(id);
}

/** Columns overshoot the roof deck as exposed structure — the crown (bible R). */
export const CROWN_RISE = 1.4;

/** Full vertical extent of the built mass, foundation underside to crown head. */
export const TOWER_MIN = LEVELS[0].floorY - LEVELS[0].slabT; // -6.50
export const TOWER_MAX = LEVEL.R.floorY + CROWN_RISE; //  17.60

/**
 * The structural grid. Columns stand 0.4 m inside the footprint on every side
 * (bible 02: "inside, not at, so they read as structure that *chose* its
 * position"), which puts the column envelope at 7.2 × 5.2 and gives four bays
 * of 1.8 across the long axis, two of 2.6 across the short.
 */
export const BAY_X = [-3.6, -1.8, 0, 1.8, 3.6];
export const BAY_Z = [-2.6, 0, 2.6];

/** 220 mm brushed aluminium, square (bible 02). */
export const COLUMN_SIZE = 0.22;

/**
 * Twelve columns, on the perimeter of the grid only — every intersection where
 * x is an outer bay line OR z is. The three inner intersections (x = ±1.8 and
 * 0 at z = 0) are omitted deliberately: z = 0 is the middle of a six-metre
 * depth, not an edge, so a column there would stand in the centre of every
 * floor plate and pierce the exhibits standing on it. The perimeter ring reads
 * as a colonnade; a column in the middle of a room reads as an obstruction.
 *
 * Every one of them runs TOWER_MIN → TOWER_MAX unbroken: "the columns are the
 * only members that touch both the ground and the roof, and that continuity is
 * visible" (bible 02).
 */
export const COLUMN_XZ: [number, number][] = BAY_X.flatMap((x) =>
  BAY_Z.filter((z) => Math.abs(x) === 3.6 || Math.abs(z) === 2.6).map(
    (z) => [x, z] as [number, number],
  ),
);

/**
 * The atrium — a light slot behind the south curtain, cut through every slab
 * from L0 to the roof, capped by a lantern. Three columns (x = 0, ±1.8 at
 * z = 2.6) pass straight through it, which is the whole point: from the lobby
 * station you read eight slab edges and unbroken structure through one plane of
 * glass. Its width sits inside the curtain's 55% so the void is always framed.
 */
export const ATRIUM = { x: 0, z: 2.1, w: 4.0, d: 1.2 };

/**
 * The lantern over the void, on the roof deck.
 *
 * 450 mm, not the 1.1 m it was built at. A glass box that stands over a metre
 * proud of its deck is not a lantern, it is a penthouse — and at the roof
 * station it was the largest object in frame, nearer the camera than the
 * identity plaque and four times its width, which is the direct cause of "the
 * plaque is invisible". A rooflight over a light slot lies close to the deck.
 */
export const LANTERN_H = 0.45;

/**
 * Excavation — the sheet is cut open around the foundation, permanently, with a
 * hatched rim. The basements are not a room you unlock; they are a section you
 * can always see into (bible 03 · cut-reveal).
 */
export const EXCAVATION = { w: 11, d: 9 };

/**
 * Roof fog (bible 06 · merged light): "with nothing left to shade, key and fill
 * fuse into sourceless white, and the void becomes fog by running out of
 * references."
 *
 * Camera-relative, and tuned against the roof station in `OrthoRig`. From there
 * the identity plaque sits ~10.4 units out and the lobby floor ~17.6, so the
 * fog does not touch the plaque at all while the tower below it dissolves as it
 * descends — the building running out of references beneath you, which is the
 * whole point of arriving here last.
 *
 * This never rendered before Revision B.1: the `<fog>` was mounted inside a
 * `<group>`, where `attach="fog"` sets a property three does not read.
 */
export const ROOF_FOG = { near: 11, far: 24 };

/* ── The camera's two registers (REVISION C) ─────────────────────────────── */

/**
 * The one bearing. Every station in the building looks from 79° — the whole
 * tower and every floor alike — so travel is never a turn.
 *
 * The number is not free. The sun is fixed by law at [8, 14, 6] (bible 06),
 * whose ground azimuth is 36.9°; the pre-Revision-B stations sat at 45°, eight
 * degrees off it, which put the tower's entire 12.6 m shadow behind its own
 * silhouette. 79° clears the throw onto open paper and reads the south curtain
 * near-frontally, so the mullion grid is a grid rather than a foreshortened
 * veil.
 */
export const STATION_AZIMUTH = (79 * Math.PI) / 180;

/**
 * The floor register's camera offset, applied at every level's own height.
 *
 * This single vector is what makes travel between floors a pure vertical
 * translation — the visitor rides the section instead of being re-placed
 * beside it. Before Revision C each of eleven floor stations carried its own
 * hand-composed pose, and "ascent is narrative, descent is candor" (bible 02)
 * was a sentence the camera did not participate in.
 *
 *   D = 2.2 m out, θ = 22° up
 *   x = D·cos 79° = 0.420   y = D·tan 22° = 0.889   z = D·sin 79° = 2.159
 *
 * **The distance puts the camera inside the building, and that is the whole
 * point of it.** In parallel projection distance buys nothing — `fitHeight`
 * owns the scale and a metre reads as a metre at any range — so the only thing
 * D decides is what stands between the camera and the exhibit. At 9.5 m the
 * station sat outside the envelope and read every floor through its own south
 * facade: the curtain, its mullions, the spandrel band. On L4, which is a solid
 * vault, it read a blank wall and the archive was simply not there.
 *
 * At 2.2 m every stop falls inside the 120 mm perimeter (the furthest, the
 * library at z = 0.7, lands at 2.86 against an inner face of 2.94), so the
 * facade is *behind* the camera and culls itself. You are in the room. The
 * angle — which is what the eye actually reads in an orthographic frame — is
 * unchanged, and so is the single-vector invariant.
 */
const FLOOR_DIST = 2.2;

/**
 * The pitch each floor is read at, in degrees above its eye line.
 *
 * The horizontal part of the offset — bearing and distance — is identical for
 * every floor, so the vertical axis and the single-vector invariant hold
 * exactly: floor-to-floor is still a pure vertical translation. What varies is
 * only how far the camera stands *above* the line it looks at, and that is not
 * decoration. Bible 05 already legislates two of these: "descent stations sit
 * low and oblique", and the roof is "high frontal, the building below the
 * frame's waist". A single pitch for all eight floors was the model's one real
 * cost — every storey framed identically — and it is the cheapest part of it to
 * give back.
 *
 *   B2 · B1   below the paper, read low and looking slightly up into the cut
 *   L0 · L1   the civic rooms, near level — a hall is read standing in it
 *   L2 · L3   the laboratories, the workbench register: down onto a bench
 *   L4        the vault, between the two
 *   R         the crown, looking down onto the plate
 */
const FLOOR_PITCH_DEG: Record<FloorId, number> = {
  B2: -6,
  B1: -6,
  L0: 10,
  L1: 8,
  L2: 22,
  L3: 22,
  L4: 16,
  R: 26,
};

/** The camera's offset from a floor's eye point. */
export function floorOffset(id: FloorId): [number, number, number] {
  const pitch = ((FLOOR_PITCH_DEG[id] ?? 16) * Math.PI) / 180;
  return [
    FLOOR_DIST * Math.cos(STATION_AZIMUTH),
    FLOOR_DIST * Math.tan(pitch),
    FLOOR_DIST * Math.sin(STATION_AZIMUTH),
  ];
}

/** How far up the section a level sits, 0 at the foundation, 1 at the crown. */
export function levelHeightFraction(id: FloorId): number {
  return (LEVEL[id].floorY - TOWER_MIN) / (TOWER_MAX - TOWER_MIN);
}

/**
 * A level's share of the section, measured from the crown down — the numbers
 * the floor rail draws itself with (REVISION C).
 *
 * Bible 03 already calls the rail "the building's section as an index", and it
 * was eight rows of equal height, which is a drawing that lies about the one
 * thing it claims to index. Proportional bands make the section's own facts
 * visible without a word of copy: the double-height lobby is the deepest band
 * on the gauge, the crown is a sliver, and the two basements fall below the
 * grade line rather than merely being listed after it.
 *
 * A level owns the height from its own slab to the next one up; B2 starts at
 * the foundation underside and the roof band is the crown's overshoot, so the
 * eight bands tile the section exactly.
 */
export interface LevelBand {
  /** 0 at the crown, 1 at the foundation — a CSS `top` fraction. */
  top: number;
  /** The level's share of the whole section. */
  height: number;
}
export function levelBand(id: FloorId): LevelBand {
  const i = LEVELS.findIndex((l) => l.id === id);
  const span = TOWER_MAX - TOWER_MIN;
  const under = i === 0 ? TOWER_MIN : LEVELS[i].floorY;
  const over = i === LEVELS.length - 1 ? TOWER_MAX : LEVELS[i + 1].floorY;
  return { top: (TOWER_MAX - over) / span, height: (over - under) / span };
}

/** Where the sheet's own line falls on the gauge — ±0.000, the grade. */
export const GRADE_FRACTION = (TOWER_MAX - GRADE) / (TOWER_MAX - TOWER_MIN);

/** How far above its plate a floor station aims — an exhibit's reading height. */
export const FLOOR_EYE = 0.75;

/**
 * Metres of frame a floor station holds: the storey, plus enough to keep the
 * plates above and below it in view. Losing them would be losing your place in
 * the section, which is the one thing the whole rebuild exists to give.
 */
export function floorFit(id: FloorId): number {
  /* The roof has no storey above it, so it has no clear height — `clearH`
     returns 0 and the frame would collapse. Its "storey" is the crown: the
     columns' 1.4 m overshoot, the ring beam on their heads, and the 2 m
     identity plate standing between them. 5.8 m is the frame that puts the
     plate at a third of the height with the massing in the lower third, which
     is the composition `docs/concept/R-ROOF.md` fixes. */
  if (id === 'R') return 5.8;
  return clearH(id) + 1.2;
}

/**
 * The section register — the two stations whose subject is the whole tower.
 * `boot` is pulled back far enough that the move into `lobby` is a real dolly
 * (1.27×), which is the proportion bible 05 specified as zoom 28 → 36.
 */
export const SECTION = {
  boot: { lift: 16.45, dist: 25.5, fit: 38 },
  lobby: { lift: 5.2, dist: 21.2, fit: 30 },
} as const;

/** What a section station looks at — the mass's vertical centre. */
export const TOWER_MID = (TOWER_MIN + TOWER_MAX) / 2;

/**
 * Where each level's exhibits stand, in floor-local coordinates.
 * Until Revision B the labs shared one volume and were stacked along Z to keep
 * out of each other's way; on real floor plates they sit side by side, clear of
 * the atrium slot (which begins at z = 1.5) and clear of the 120 mm walls.
 */
export interface ExhibitSpot {
  level: FloorId;
  /** [x, y above the level's floor, z] — y is 0 for anything standing on it. */
  offset: [number, number, number];
}
