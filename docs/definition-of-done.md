# Definition of done: a clean station

A station is clean when every reference view below passes on desktop (1280×860), tablet (820×1180) and phone (390×844).
`node web/tools/golden.mjs <dir>` captures them; the approved set lives in `docs/golden/`. A change that alters a view
replaces its image in the same commit, so the diff shows what moved.

Status is for Fulton St, Dec 6, 2026.

## Every view

| Rule | Status |
|---|---|
| No script errors, no console errors | pass |
| Header, view bar, detail panel and nav buttons never overlap | pass |
| Every label inside the screen, none stacked on another | fail: section and plan labels can collide |
| Ink only on real edges: no scraps where the cut slices a part | fail: debris at some cuts |
| Every stair and escalator opens every floor and trackbed it passes | pass (test) |
| Every room reachable on foot from the street | pass (test) |

## Per view

| View | Done when | Status |
|---|---|---|
| Map | whole city at estimated depth, mapped station marked, loads in 4 s | pass |
| Network | every route and stop in 2D, drawn stations marked, names never collide | pass |
| Axon | lands on the whole complex; trains in the boxes and their tunnels | pass |
| Axon close-ups (one per line) | platform, track, columns, signs and train legible at 5 ft per px | pass |
| Section | the cut is framed on the complex; every void it cuts is named with its depth; tunnels cut as voids | partly: framing starts on empty ground |
| Plan | one level solid, deeper levels dashed; level picked from the depth strip | pass |
| Walk | minimap sharp; fog reveals as you go; tap-to-go works on touch | partly: phone tap opens no detail sheet |
| Phone, all views | no wrapped header; controls 44 px; section fills the screen height | fail: section too small on phone |

## Content (what makes it worth exploring)

| Rule | Status |
|---|---|
| Every platform has its real wall finish, name tablets and signage | partly |
| Every space has something to find: art, a record, a story with a source | fail: one artwork, few stories |
| People move through it | fail: cast not yet approved |

## Performance

| Rule | Status |
|---|---|
| Renders only when something moves | fail |
| Leaving a station frees its GPU memory | fail |
