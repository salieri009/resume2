# Chapter 05 — Camera & Motion

> Visual Design Bible · SITE 009 · The Architecture of Software
> Governed by the constitution: [`docs/ARCHITECTURE_OF_SOFTWARE.md`](../ARCHITECTURE_OF_SOFTWARE.md)
> This chapter codifies the camera and motion rules the room chapters (04) use in prose. Where a room chapter and this chapter disagree on a number, this chapter wins; where either disagrees with the constitution, the constitution wins.

## The Projection

One camera, orthographic, always. Its frame is measured in **metres of
world**, never in pixels — a station states how much building it contains
vertically, and the renderer's zoom is derived from that against the live
viewport. *(Revision B.1: this paragraph used to fix the frustum at "a
half-height of twelve world-meters" and the far plane at 200. The
intention was right and the numbers were not. The renderer's orthographic
frustum is pixel-based, so a station stated as a zoom recomposes itself
with the window — the crowd bench held 2.14 m of world at a 600 px
viewport and 3.86 m at 1080 — and that is precisely the failure this
sentence existed to forbid. Stations now carry a `fitHeight` in metres,
which is this rule implemented rather than merely written. The far plane
is 400: the sheet is 400 m across and its far edge sits ~199 m along the
view axis at the roof station, so 200 clipped the paper out from under
the building.)* Near plane at 0.1. Depth of view never changes; *zoom* is the orthographic
kind — a change of scale, not of lens — and it is the only "focal" word in
the site's vocabulary. There is no perspective camera anywhere, in any
state, for any effect, including transitions: the constitution's ban is
total, and the reason is doctrinal (Chapter 01): parallel projection is
testimony. Consequences the whole design leans on: nothing foreshortens, a
meter reads as a meter at any distance, overlap and shadow carry all depth,
and a camera move feels like a drawing sliding under a camera stand —
which is exactly the feeling the site wants.

## The Stations

The camera does not roam; it *resolves* — always at one of the named
stations, or traveling between two of them. Each station is a drawing in
the set: a fixed position, gaze target, and zoom, composed once and never
improvised. The canon:

Stations are stated as **an offset from their subject**, not as absolute
coordinates: a lab station is its exhibit's position (`anchors.ts` +
`datum.ts`) plus a lift and a camera offset, so a storey height can move
and thirteen cameras follow. `Fit` is the metres of world the frame
holds vertically.

| Station | Subject | Camera offset (x, y, z) | Fit (m) | Note |
|---|---|---|---|---|
| BOOT | the mass centroid | 4.9, 16.5, 25.0 | 38 | the maquette whole |
| LOBBY | centroid + 1.25 | 4.0, 5.2, 20.8 | 30 | the reading distance; the whole section in one frame |
| LAB CROWD | crowd, +0.6 | 4.5, 3.25, 7.7 | 3.4 | the workbench register |
| LAB IOTBAY | iotbay, +0.6 | −4.5, 3.25, 7.7 | 3.4 | crowd's mirror — the offset is reflected in x |
| LAB GUNDAM | gundam, +0.75 | −4.5, 3.2, 7.5 | 3.4 | the house, raised diagonal |
| LAB FARM | farm, +0.75 | 4.5, 3.2, 7.5 | 3.4 | the greenhouse, raised mirror |
| LAB EPHEMERAL | ephemeral, +0.8 | 0, 2.0, 8.2 | 3.4 | the one frontal lab — gallery presentation |
| TIMELINE | L1 + 0.83 | 0, 2.25, 14 | 3.75 | frontal elevation; lateral pan with stops |
| CORE | B1 + 1.2 (the gauge line) | 8, 2.5, 8.2 | 8.6 | into the open poché |
| SERVER | B2 + 0.7 | 6.2, −0.1, 7.2 | 5.45 | deepest station |
| ARCHIVE | L4, the chest | 2.0, 0.9, 2.6 | 3.4 | *inside* the vault — see below |
| LIBRARY | L4, the desk | 2.0, 0.9, 2.2 | 2.9 | one westward pan from the archive |
| ROOF | R + 1.6 (the plate) | 0, 4.2, 9.5 | 5.8 | building below the frame's waist |

Positions are nominal — the composition each room chapter describes is
the binding truth, and the roadmap may adjust coordinates to achieve it —
but the *relationships* are law: labs share the intimate fit (3.4 m);
mirrored labs mirror; EPHEMERAL alone is frontal; descent stations sit
low and oblique; TIMELINE and ROOF are the two civic frontal views.

*(**Revision C amendment — the table above is now a result, not a source.**
Thirteen hand-composed poses meant the relationships below were upheld by
discipline rather than by construction, and discipline had already lost once.
They are derived now, from two registers:

**SECTION** — the whole tower, and there are exactly two: `boot` (fit 38 m)
and `lobby` (fit 30 m), sharing the 79° bearing.

**FLOOR** — one storey. Every floor station applies **the same offset vector**
at its own level's height: 2.2 m out on the shared 79° bearing, at a pitch
that varies by programme (basements low and looking up into the cut, the civic
rooms near level, the laboratories on the workbench register, the crown looking
down). `fit = clearH(level) + 1.2`. So floor-to-floor travel is a **pure
vertical translation** — "ascent is narrative, descent is candor" (02) becomes
a property of the camera rather than a sentence it does not participate in.

The distance is 2.2 m and not more **on purpose**: in parallel projection
distance buys nothing, so the only thing it decides is what stands between the
camera and the exhibit. At 9.5 m every floor was read through its own south
facade, and L4 — a solid vault — read as a blank wall with the archive simply
not there.

What this does to the law below: **the mirror moves out of the camera and into
the building.** Crowd and iotbay are symmetric because their plinths are
(`anchors.ts`), not because two poses were composed as reflections. The labs
share one fit because `clearH` is shared, not because three numbers were kept
equal by hand. And **a floor's exhibits are stops along it** (`scene/stops.ts`)
— the model this chapter already wrote for the timeline hall and for the
archive/library pan, generalised to every floor. Adding an exhibit now costs
no camera work at all.

The coordinates in the table remain accurate as *output*. They are no longer
where the numbers live.)*

*(Revision B.1 amendment. Three of these were broken by a pass that
recomposed each station individually against the new section: the labs
had drifted to five different scales and the mirrored pair mirrored in no
axis. They are restored. Two changes are new law rather than repair.
**Boot and lobby share one azimuth (79°)**, so the opening is a pure
dolly and never an orbit — better doctrine than the old 45°/45° pair,
which was also 8° off the fixed sun and hid the tower's entire shadow
behind its own silhouette. **Archive and library stand inside the
building**, the only two stations that do: L4 is a vault, solid on all
four faces, and a station outside it reads a blank wall. An archive you
can see into from the street is not an archive.)*

## Travel

All travel is one grammar: position, gaze, and zoom tween together on the
single ease `cubic-bezier(0.22, 1, 0.36, 1)` — fast out, long soft
arrival, no bounce, no overshoot, ever. Durations are a fixed menu, chosen
by the *meaning* of the move, never by its distance:

| Move | Duration | Meaning |
|---|---|---|
| Civic dolly (boot→lobby, floor→floor) | 1.1 s | crossing a hall |
| Threshold dolly (lobby→room) | 1.35 s | entering a room; the extra quarter-second is the doorway |
| Leaving a room (room→lobby) | 1.1 s | the reverse shot, always retracing the entry |
| Lateral pan (timeline stops, archive→library) | 1.1 s | reading sideways; hard stops, never free scroll |
| The roof ascent (L4→R) | 1.6 s | the journey's longest single move; quiet must be earned |

Two rules bind the menu. **Reversibility:** every entry has an exit that
retraces it — unmatched exits break continuity and are forbidden.
**Arrival:** when a move ends, it ends completely; the camera never idles,
drifts, breathes, or parallaxes at rest. A resting frame in SITE 009 is as
still as a printed sheet, and that stillness is what makes the next move
legible.

*(**Revision C amendment — the path between the two ends.** The menu above says
how long a move takes. It never said what shape it has, and the answer used to
be a half-sine multiplier on the zoom, picked because it was zero at both ends.
It happened to widen the frame at roughly the right moment and was invented
about everything else — the amount, the curve, and its relationship to the pan.

A move that both travels and changes scale is a solved problem. Jarke van Wijk
and Wim Nuij, *Smooth and Efficient Zooming and Panning* (IEEE InfoVis 2003),
model the pair as one path through space-scale and show the optimal path is a
hyperbolic arc which, for any move long relative to the frame, **widens the
view on the way and closes it on arrival**. That zoom-out is not a flourish; it
is what makes the two ends read as one motion instead of a jump. ρ is the one
free parameter; the paper's experiment reports ρ = 1.42 ± 0.47 and V = 0.90 ±
0.43, and √2 sits inside that. Taking the published figure rather than tuning
one by eye is the point of using the model.

Two departures, both because this building has doctrine the paper does not.
**The ease wins.** The model assumes the path parameter advances uniformly,
which is what makes perceived velocity constant; this chapter mandates one ease
with a long soft arrival on every move in the site. A camera that stops dead is
more wrong here than one whose velocity is not perfectly uniform, so the
constant-velocity claim is knowingly given up. **The menu still disposes.** The
model derives duration from path length (S / V); that number is allowed to
propose, and is then clamped into the range above — durations stay chosen by
the meaning of the move.)*

## The Motion Grammar

Everything that moves in the building moves in one of six verbs, all eased
by the single curve unless the verb itself is a drawing act:

**Ink-on** — a line drawing itself along its true length (the boot
footprint, 1.4 s; flow-traces; leader lines). Ink-on is not motion but
*drawing*: it moves like a hand, symmetric, accelerating across open
stretches and slowing into corners. This is the grammar's sole departure
from the single ease, permitted because the subject is the stroke, not
the camera or a mass — and it is the only one.

**Extrude** — mass rising from a drawn footprint (the boot's 1.8 s
raising; any future assembly of a room's exhibit). Extrusion is fast out
of the ground and settles like poured work finding level. *(Revision B.1:
on a 3.4 m box this was one mass rising. On a 24 m section, scaling the
whole height read as an elevator — the building squashed flat and then
telescoping open, every plate moving at once and none of them meaning
anything. The frame now climbs and the plates land behind it, which is
both how a frame is actually built and what the section is *for*.)*

**Ortho dolly** — station-to-station travel, per the menu above.

**Assemble** — parts arriving into a composed whole (plates, labels, and
panels taking their places on arrival at a station; 0.3–0.5 s, staggered
at most 80 ms apart, never cascading longer than half a second in total).

**Isolate** — the future floor-focus move: the selected floor holding
full presence while the rest of the building thins toward line. Isolation
is a change of line weight and opacity, not of position — nothing flies
apart.

**Cut-reveal** — the section acts: the paper cutting away for the
basements, hatched edges appearing at the cut. Cut-reveal is the only verb
that removes matter, and it removes it the way a drafter erases: cleanly,
along a rule.

Micro-choreography inherits the verbs: the archive drawer slides a hand's
width (ortho dolly at furniture scale, 0.4 s); the Gundam trace holds one
readable beat (~0.25 s) at the lockset before continuing; the signal
current dies instantly on attention's exit everywhere, and *most* instantly
at the pavilion, where stillness is the exhibit's subject.

## What Motion May Not Do

No bounce, spring, elastic, or overshoot — the ease menu is closed. No
idle loops: nothing rotates on a turntable, no light breathes, no particles
drift while the visitor rests. No scroll-driven camera: travel is chosen,
not accumulated. No motion whose absence loses information: every animated
sequence terminates in a pose that teaches the same facts standing still —
this is the reduced-motion contract, and it is testable.

## Reduced Motion

`prefers-reduced-motion` converts the site from film to sheet set: every
travel becomes a hard cut to the destination station's final pose; the
boot resolves instantly to the completed building with labels placed; the
flow-traces render as fully-drawn signal lines while hovered instead of
animating; the drawer opens open. Cuts are instant — a slow fade is still
motion. Nothing is omitted, nothing is substituted; the visitor flips
drawings instead of watching dollies, and the set was designed to be read
both ways from the start.

## Critique

**The Awwwards juror** pressed on sameness — twelve stations and one ease
risk monotony — and the chapter answers with the duration menu keyed to
meaning (a threshold costs more than a hall; the roof costs most) and the
two frontal exceptions (TIMELINE, EPHEMERAL) placed where frontality *is*
the meaning. Variety lives in composition, not in easing.

**Ando's chair** contributed the arrival rule: complete stillness at rest,
stated as the condition that makes movement legible. The chair also struck
a proposed slow ambient zoom at the boot's end — the model holds still,
and the visitor looks.

**Rams' chair** closed the ease menu — one curve, one exception (ink-on),
both justified by subject rather than taste — and collapsed a draft's
nine verbs into six by deleting synonyms. It also demanded the stagger cap
(80 ms) on assemble, because uncapped cascades are decoration.

**The director** built the reversibility law (exits retrace entries),
priced the roof ascent at 1.6 seconds so the ending's quiet is bought with
travel time, and ruled that pans have hard stops — a reading camera, like
a reading eye, lands on lines, not between them.

**The curator** verified the station table against every room chapter's
header, confirmed the nominal-coordinates caveat points authority at the
compositions rather than the numbers, and endorsed the reduced-motion
contract's phrasing as a testable acceptance rule for the roadmap.
