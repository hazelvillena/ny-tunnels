# Explore redesign plan

**Goal:** Make NY Tunnels easy to explore, beautiful to look at and honest about its sources, for curious visitors and for people who read drawings.

**Spec:** docs/interaction.md, docs/visual-language.md

## What's wrong now (reproduced 2026-12-05)

| # | Problem | Cause |
|---|---|---|
| B1 | Clicking an underground room walks you on the street | The street floor catches the click even when faded |
| B2 | Walking anywhere takes minutes | 6.5 ft/s across a 1,500 ft complex; no fast travel |
| B3 | You lose the iso view | Free orbit drag |
| B4 | Hard to zoom into one spot | Zoom goes to the screen centre, no "fit to this" |
| B5 | Trains show outside station boxes | No clipping at the box ends |
| B6 | Labels pile up | No collision handling |
| B7 | Fog looks broken | Faded, dashed fills read as glitches |
| B8 | Section and street peel are gone | Dropped in the rewrite |
| B9 | Map tracks cross the complex | City layer stays on up close |

## Users

| Who | Wants | Must work |
|---|---|---|
| Curious visitor (phone) | A wow, then "what am I looking at?" | One tap to a station, three facts, no jargon |
| New Yorker | My station: how deep, which exit, what's next door | Search, entrances, levels |
| Architect / designer | Drawings: axon, section, plan, details, true dimensions | Modes, layers, cut levels, sources |
| Data person | What's real | Truth mode, sources, download |
| Player | Walk around, bump into people | Walk mode, emotes, others |

## Structure

```
City map ──click station──► Station: drawing set ──"Walk here"──► Walk
                             Axon · Section · Plan · Walk
                             Layers · Level · Truth · Sources
```

- **Explore first, walk second.** Clicking selects and explains. Walking is a mode you enter on purpose.
- **One panel for details**, docked right (bottom sheet on phone). It shows what you selected, its depth, facts and sources.
- **Hover tooltip** for everything: name, depth, truth class.
- **Onboarding**: three short coach marks on the first visit, skippable, replayable from `?`.

## Drawing modes

| Mode | Camera | Shows |
|---|---|---|
| Axon | Iso, 4 snapped angles | Whole complex; cut above a chosen level |
| Section | Straight elevation | Cut along Fulton St or Broadway; earth and rock poché, cut caps, depth ruler |
| Plan | Top down | One level at a time, the level below faint |
| Walk | Follows you | You, at true scale; fast travel to any found place |

Level picker = the depth strip (click a level).

## Navigation

- Use `camera-controls` 3.1.2 (fit to box, zoom to cursor, smooth transitions, boundaries) instead of OrbitControls.
- Drag pans, wheel zooms to the cursor, Q/R rotate in 90° steps, double-click fits a room.
- Minimap click flies there.
- Walk at 10 ft/s, run 24 ft/s; click a found place to walk there, shift-click to jump.

## Graphics (from the new references)

- Accent red `#b4483c` (from the reference) for selection, section cuts and brand. Yellow `#e4b420` stays for the player and platform edges.
- Uniform, heavier ink: 2 px object lines, silhouette 3 px.
- Cut walls get a paper-white cap with ink, like the reference cutaway.
- Neutral background with a faint dot screen, soft halftone on mid-tones (no paper grain). Flat contact shadows under trains and people.
- Trains clipped to their station box.

## Libraries

- **Three.js:** keep. It's the right tool for this. Moving to r187 is optional later.
- **camera-controls:** add for navigation.
- **Ink:** keep explicit edges plus the silhouette pass. They're crisper and more architectural than screen-space edge detection.
- **UI:** stays plain DOM, split into `ui/` modules.

## Order

1. B1, B2, B9 fixes.
2. camera-controls and the navigation rules.
3. Mode bar, level picker, layers.
4. Section mode.
5. Plan mode.
6. Detail panel and tooltips.
7. Onboarding.
8. Graphics pass.
9. Review loop: screenshot each persona's path on desktop and phone, fix, repeat until clean.

## Status

Done: 1–7, halftone, tokens, phone layout, first review pass. Next: cut-wall caps, contact shadows, second review pass.

## Later (not now)

Revenue ideas, to keep in mind without designing for them yet:
- Prints and posters of station drawings.
- A licensed dataset or API for architects and planners.
- Sponsored stations.
