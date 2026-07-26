# Chapter 11 — The Sheet

> Visual Design Bible · SITE 009 · The Architecture of Software
> Governed by the constitution: [`docs/ARCHITECTURE_OF_SOFTWARE.md`](../ARCHITECTURE_OF_SOFTWARE.md)
> Revision C chapter. It governs the *page* the drawing is on — the one thing
> the earlier chapters never named, and which by Revision C had become
> load-bearing in three places at once. Where this chapter and 03 or 05
> disagree about where something sits on screen, this chapter wins; where
> either disagrees with the constitution, the constitution wins.

## Why this chapter exists

Chapters 02–08 describe a building, a camera, and a set of drawings. None of
them describes the **surface those drawings are printed on**, and for four
revisions that was fine, because the surface was just "the window".

It stopped being fine when it was measured. The chrome sat as four overlays at
four corners of the model — rail hard left, controls top right, title block top
left, panel bottom right — costing 640 px of width at every viewport. Worse,
the camera knew about none of it: `fitHeight` divided the *window's* height, so
the building was centred in the window and therefore sat under whichever plate
happened to be widest. At 768 px the model's share of the width was 128 px.

A drawing does not work that way. It has a trim line, a field, and a title
block along one edge, and everything that is not the drawing lives in the title
block. That is this chapter.

## The three columns

```
┌─ trim line ──────────────────────────────────────────────┐
│  ┌ keynotes ─┐  ┌ field ─────────┐  ┌ title block ─────┐ │
│  │ the sheet │  │  the drawing   │  │ stamp            │ │
│  │ index —   │  │                │  │ ────────────     │ │
│  │ one row   │  │   the camera   │  │ the panel        │ │
│  │ per sheet │  │   composes     │  │ ────────────     │ │
│  │           │  │   against THIS │  │ the section gauge│ │
│  └───────────┘  └────────────────┘  └──────────────────┘ │
└──────────────────────────────────────────────────────────┘
```

**The field** is an empty marker element. It holds no content and paints
nothing; its only job is to be measured. **The title block** carries identity,
controls, the reading panel and the section gauge, in that order — the order a
recruiter's eye takes, not the order the building would suggest. **The keynote
column** carries the drawing index (08's third instrument).

Two rules bind the columns:

1. **A column is reserved by the sheet's geometry, not by its content.** The
   keynote column exists whenever the sheet is wide, whether or not there are
   keynotes to print in it. Gating it on what happens to be on screen was
   measured sliding the drawing 176 px sideways a second after the lobby
   settled — correct in every frame, and visibly a jump.
2. **Nothing floats over the field except a leader note.** The one exception is
   the annotation that names what the pointer is on, which belongs over the
   drawing by definition; it centres on the *field*, not the window.

## The camera composes against the field

**This is the chapter's one hard law.** The canvas is full-bleed; the drawing
is not. The camera's frustum is shifted by the offset between the canvas's
centre and the field's, and `fitHeight` is resolved against the *field's*
height. A station therefore states metres of **drawing**, not metres of window.

An asymmetric frustum, not `setViewOffset` — that API tiles a sub-rectangle
across the whole canvas, which is the opposite of what a full-bleed canvas with
a masked corner wants.

> **The trap, written down because it cost a day and produced no error.**
> `OrthographicCamera.updateProjectionMatrix` divides the frustum's *extent* by
> `zoom` and leaves its *centre* alone:
>
> ```
> dx = (right - left) / (2 * zoom);   cx = (right + left) / 2
> ```
>
> With a pixel-sized frustum the half-width is pixels-over-zoom — metres —
> while an offset added to both bounds is read as metres directly. Shifting by
> a raw pixel offset therefore moves the drawing by that many **metres**:
> measured at the lobby (zoom 21.6 px/m) a −198 px column offset threw the
> tower 4268 px off the sheet, silently. Convert the offset through `zoom`
> first, which is also why the frustum must be applied *after* zoom is assigned
> at every call site.

## The fold

Below **1100 px** the sheet folds: the field takes the top, the title block
becomes a strip along the bottom. This is what a real sheet does when the paper
is narrow, and it is the first layout ever defined for 768–1100 px — a band
that previously fell between the desktop chrome and the mobile gate and got
neither.

A folded sheet has one edge to spend and the title block has it, so the keynote
column does not exist there. The index **moves** into the title block rather
than being rendered in both places and hidden in one: two instances would put
five duplicate controls and a duplicate id into the document, which is the
disease this arrangement exists to cure.

Below **767 px** the sheet does not apply at all — `PlanFallback` is a whole
sheet of its own, and the reading panels are gated off so they cannot stack
over it.

## Targets

Every interactive target on the sheet clears **24 × 24 px** (WCAG 2.2 SC
2.5.8). Where a mark is deliberately smaller than its target — the gauge's stop
ticks are 8 px squares — the padding carries the hit area and the drawing stays
light. Where a band's *proportion* is the point and cannot be padded, the floor
goes under the whole gauge rather than under the band: the crown is 5.81 % of
the section, so the gauge is never shorter than 26 rem and the rail scrolls
instead. Proportion is the gauge's whole claim and is not negotiable against
layout convenience.

## Print

The stylesheet hides the sheet by allowlist, and **the allowlist is the whole
mechanism**: anything new on screen must be added to it or it prints over the
résumé. This has failed twice. Any new sheet element ships with its entry.
