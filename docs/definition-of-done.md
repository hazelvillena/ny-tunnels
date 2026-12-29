# Definition of done: a clean station

The bar is [ADR 0020](adr/0020-the-bar.md): good as a whole axon, in every section, and close up. Judge a change on unlike
stations: 77 St (R) shallow, 168 St (1) a deep vault, 74 St-Broadway (7) elevated, 14 St-Union Sq a curve, Grand Central
a stack, and one express station.

A station is clean when every reference view below passes on desktop (1280×860), tablet (820×1180) and phone (390×844).
`web/tools/golden.mjs` captures them for every registered complex and compares with the approved set in
`docs/golden/<complex>/`; `--approve` replaces it. A change that alters a view replaces its image in the same commit, so
the diff shows what moved.

Status is for the 25 stations in `docs/golden/`, Dec 27, 2026; every lint runs on all 487 drawings. Template-drafted stations skip the phone and tablet
captures: the screen layout they check is the same for every station.

## Every view

| Rule | Status |
|---|---|
| No script errors, no console errors | pass |
| No two controls or panels overlap, in any drawing or screen size (`web/tools/layout.mjs`) | pass |
| Zooming in never ends on blank paper (`web/tools/zoom.mjs`) | pass |
| Every label inside the screen, none stacked on another | fail: section and plan labels can collide |
| Ink only on real edges: no scraps where the cut slices a part | pass for fittings and stair feet; walls still to check |
| The level cut slices structure only: rails, gates, signs, bins and people show whole or not at all | pass |
| No two surfaces share a plane (they z-fight into hatching) | pass where checked: stair feet sit under floors |
| Nothing is drawn through anything else: estimated fittings sit in the bays of the column grid | pass (`web/test/geometry.test.js`) |
| A click strokes the exact item in the accent | pass |
| Every stair and escalator opens every floor and trackbed it passes | pass (test) |
| Every room reachable on foot from the street | pass (test) |

## Per view

| View | Done when | Status |
|---|---|---|
| Map | whole city at estimated depth, mapped station marked, loads in 4 s | pass |
| Network | every route and stop in 2D, drawn stations marked, names never collide | pass |
| Axon | lands on the whole complex; trains in the boxes and their tunnels | pass |
| Axon close-ups (one per line) | platform, track, columns, signs and train legible at 5 ft per px | pass |
| Section | names beside the drawing, never over it (test); tracks, roof and platforms cut as built; the cut is framed on the complex; a cut along a platform looks toward its trains; every void it cuts is named with its depth; tunnels cut as voids | pass (framing by eye, facing by test) |
| Plan | one level solid, deeper levels dashed; level picked from the lift | pass |
| Walk | key plan sharp; fog reveals as you go; tap-to-go works on touch | partly: phone tap opens no detail sheet |
| Phone, all views | no wrapped header; controls 44 px; section fills the screen height | pass (the depth range fills the height in portrait too) |

## Content (what makes it worth exploring)

| Rule | Status |
|---|---|
| Every platform has its real wall finish, floor, name tablets and signage | partly: 341 of 496 floors from a photo or article, the rest estimated |
| Every space has something to find: art, a record, a story with a source | fail: one artwork, few stories |
| People move through it | pass: 30 New Yorkers (`library/people.json`) |

## Performance

| Rule | Status |
|---|---|
| Draws no more than the device can keep up with (ADR 0016) | pass on a desktop; no real phone tested |
| Leaving a station frees its GPU memory | fail |
