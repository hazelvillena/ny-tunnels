# Visual language

Borrow the reference's graphic quality (flat fills, confident ink, cutaway clarity, wavy earth cuts).

## Colour

Tokens live in `web/src/styles/tokens.css` (ADR 0012).

| Token | Value | Use |
|---|---|---|
| `--bg` | #ededeb | Neutral ground, with a faint dot screen |
| `--surface` | #f7f7f5 | Panels |
| `--ink` | #18181a | Lines, text |
| `--accent` | #e0362c | Signal red: active state, hover, selection, the landing pin |
| `--yellow` | #e4b420 | Platform edges, focus ring |

Line colours are the MTA's own, at full strength: on the map they draw above the land veil, and in a station each box's wall caps carry its route colour with the track bed tinted toward it.

Every cut is black poché, the drafting convention: the level cut and the section alike fill whatever they slice with one even ink, because each solid draws its own inside faces in ink (complex.js). Side faces lean toward a soft lavender shade, a step darker than tops.

Type runs 11.5–15 px on desktop. Controls are 36 px high, 44 px on touch screens (`--hit`).

## Halftone

A soft 45° dot screen darkens mid-tones only (`render/halftone.js`). Paper and ink stay clean. The same pass lays the drawing on opaque paper with the page's dot grid, so stacked translucent layers never show the page through.

## Lines

| Weight | Use |
|---|---|
| Silhouette (~1.3 px) | Outer outline of the drawing only |
| Ink 1.1–1.3 | Object edges |
| Thin 0.55–0.6 | Detail: tiles, rails, steps, people |
| Dash | Estimated geometry, levels above you. Fine and short on screen at any zoom: 2.4 px on, 2.2 px off, 0.6 px thick; a stair is its slope, without treads |
| Faint | Unknown rooms |

Weights scale with zoom (`inkLOD` in `station/build.js`): zoomed out, edges thin to 0.8 px and detail lines and people fade away, so the axon stays light. They return as you close in.

## Fill

Flat colour, three fixed face shades (tops full, sides darker and slightly lavender), no lighting.

## True details

| Detail | Source |
|---|---|
| Platform type, levels | Wikipedia layout tables, OSM `level` |
| Lengths, widths | Wikipedia, MTA |
| Entrances | MTA Entrances and Exits |
| Tile motifs | Wikipedia, cited photos |
| Cars | MTA rolling stock dataset |
| Depth | Documented where possible, else estimated |

Finishes are parametric textures reused by era (Heins & LaFarge 1904–08, Vickers 1910s–30s, IND colour bands 1932–40).

People and props are always artistic.
