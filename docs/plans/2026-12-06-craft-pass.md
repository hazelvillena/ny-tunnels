# Craft, navigation and network pass

Goal: beautiful, calm, true. Every screen readable at first glance, every line earned.

## Feedback (Hazel, 2026-12-05)

| # | Note | Cause found | Fix |
|---|---|---|---|
| 1 | Landing lines jitter, "fighting" | Ink underlay and colour line at equal depth (z-fight); camera re-dollied every zoom step, moving near/far | Underlay writes no depth; camera never chases zoom ✓ |
| 2 | Drawing disappears when zooming | Near/far ±1,200 ft clipped the 2,000 ft complex; drawing swapped for the city at 2,600 ft | Near/far ≥ 8,000 ft; swap at 9,000 ft ✓ |
| 3 | Axon looks thick before zooming in | Every detail line drawn at full pixel width at any zoom, so tiles, steps and people pile into black | Level of detail: detail lines fade out and edges thin as you zoom out |
| 4 | Lines and colours dead, rough | Grey faces, one ink weight, no light | Three-tone faces with lavender shade (reference 2), line colours on trims and edges, warmer paper |
| 5 | Desktop type too small | Last pass went down a step | Base 14 px, labels 12 px |
| 6 | Dashes too big | Dash length is in feet, so it grows as you zoom in | Dashes fixed at 5 px on screen |
| 7 | Does hover do anything? | Tooltip only | Hover outlines the part in red, cursor changes, tooltip shows depth and source class |
| 8 | Can I rotate? When not? | Right-drag and Q/R, both hidden | Visible controls: zoom, rotate 90°, fit. Locked in Section, with a note why |
| 9 | Are stairs true to NYC? | Rise came from the drawn length | 7 in risers, 11 in treads, ≤14 risers per flight, 5 ft landings; street railings ✓ |
| 10 | Tiles? | Generic | Per-station finishes from Wikipedia at 2× resolution ✓ |
| 11 | More tunnels | — | Chambers St–WTC (A C, E) and Park Place (2 3) ✓ |
| 12 | Research, journeys, all screens | — | Journeys below, screenshots in `docs/research/journeys/` |

## Journeys

| Who | Path | Friction today | After |
|---|---|---|---|
| Visitor (phone) | Land → map → Fulton → tour → tap a platform | Map framing, thick axon, tiny targets | Calm axon, 44 px targets, tour of 4 steps |
| New Yorker | "How do I get from the 4 5 to PATH?" | Has to find Walk, then tap | Card action "Walk here" from any room; path drawn |
| Architect | Section, plan, cut, finishes | Rotation unclear, dashes, no dimensions | Controls, fixed dashes, stair and platform facts on cards |
| Data person | Truth mode, sources | Fine | Source class in hover |
| Player | Walk, emotes | Street feels empty | Unchanged this pass |

## Rendering decisions (researched)

- Keep Three.js, camera-controls, CSS labels (crisp, accessible; no SDF text needed).
- Keep explicit ink edges (LineSegments2): they give architectural control (cut lines, dashed estimates). Add level of detail rather than a screen-space edge pass.
- Screen-space surface-ID outlines (Omar Shehata) are the next step if edges still crowd; prototype behind a flag, compare screenshots, adopt only if better.
- No new dependencies this pass.

## Order

Status: done, plus a landing pass (full-colour lines, preview pins, zoom-pan flights). Journeys: `docs/research/journeys/`.

1. LOD for lines, fixed-size dashes, line weight by zoom.
2. Face shading and colour.
3. Type and HUD sizes.
4. Hover highlight and navigation controls.
5. Journeys with screenshots, fix what they show, repeat once.
6. Docs, push, preview.
