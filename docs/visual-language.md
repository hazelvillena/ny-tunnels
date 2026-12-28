# Visual language

Borrow the reference's graphic quality (flat fills, confident ink, cutaway clarity, wavy earth cuts).

## Colour

Tokens live in `web/src/styles/tokens.css` (ADR 0012).

| Token | Value | Use |
|---|---|---|
| `--bg` | #ededeb | Neutral ground, a paper grain |
| `--surface` | #f7f7f5 | Panels |
| `--ink` | #18181a | Lines, text |
| `--accent` | #e0362c | Signal red: active state, hover, selection, the landing pin |
| `--yellow` | #e4b420 | Platform edges, focus ring |

### What gets which colour

Colour says what a thing is, strongest first. Each level is quieter than the one above it.

| Level | What | Colour | From |
|---|---|---|---|
| 1 | The shell: a station box's outside and cut top, and its tracks from afar | Its line's MTA colour, full strength | `system.json` |
| 2 | Platform edge | Safety yellow | `--yellow` |
| 3 | Tile band, name tablet, columns, canopy, windscreen | The station's own | `library/colors.json`, read from its article (`pipeline/station_colors.py`), then `library/seen.json`, read from its photo |
| 4 | People, posters, signs, machines | Small accents | `library/` |
| 5 | Platform and mezzanine floors | The station's own material, in a pale lit shade | `library/seen.json`, `paints.json` `floor` |
| 6 | Track beds and cast shadows navy | One, everywhere | `ink.js`, `--shade` |
| 7 | Trains, stairs, bare structure | Pale steel and warm grey | `parts.js`, `ink.js` |

- `library/paints.json` holds the shade each colour word is drawn in, as one saturated family.
- Where no article gives a colour, `pipeline/rules.py` `paint` picks one, marked estimated. A guess never covers a large surface: an undescribed canopy stays bare metal.
- In the shade a colour goes deeper and keeps its hue; only neutrals turn lavender (`toned`, `kit/geom.js`).

Every cut is white poché edged in ink: the level cut and the section alike fill whatever they slice with one even white, because each solid draws its own inside faces (complex.js). A person is never cut: feet above the cut and they are gone, below it and they show whole.

Type runs 11.5–15 px on desktop. Controls are 36 px high, 44 px on touch screens (`--hit`).

## Halftone

A soft 45° dot screen darkens mid-tones only (`render/halftone.js`). Paper and ink stay clean. The same pass lays the drawing on opaque paper with the page's dot grid, so stacked translucent layers never show the page through.

The water on the map is a halftone too (`render/sea.js`): darkest at the shore, paling to open sea in waterlines, the rings an engraver draws along a coast, each wider than the last so there are some to see at every zoom. Parks carry the same dots in green. Dots stay round and the same size on screen however the map is turned or scaled.

## Lines

Screen-space ink (`PEN`, `render/outline.js`), in css px:

| Weight | Use |
|---|---|
| 1.1, full ink | The drawing against the paper |
| 0.65, 85% | The edge of a part, or a step in one, whatever is behind it |
| 0.65, 50% | A crease in one part: the colour shows through |
| None | Anything thinner than the pen (handrails, pickets, running rails): it is a line in its own colour (kit `fine`) |

A line lies on the far side of its edge, never on the thing in front, so a column keeps its paint at any zoom. An edge keeps one weight along its whole length: the hand drifts its position, and its width by a tenth at most.

| Other lines | Use |
|---|---|
| Dash | Estimated geometry, levels above you. Fine and short on screen at any zoom: 2.4 px on, 2.2 px off, 0.6 px thick; a stair is its slope, without treads |
| Faint | Unknown rooms |

Weights scale with zoom (`inkLOD` in `station/build.js`): zoomed out, edges thin to 0.8 px and detail lines and people fade away, so the axon stays light. They return as you close in.

## Fill

Flat colour, three fixed face shades (tops full, sides darker), no lighting.

## True details

| Detail | Source |
|---|---|
| Platform type, levels | Wikipedia layout tables, OSM `level` |
| Lengths, widths | Wikipedia, MTA |
| Entrances | MTA Entrances and Exits |
| Tile motifs | Wikipedia, cited photos |
| Cars | MTA rolling stock dataset |
| Depth | Documented where possible, else estimated |

Finishes are parametric textures reused by era (Heins & LaFarge 1904–08, Vickers 1910s–30s, IND colour bands 1932–40). A floor is its material (tile, brick, terrazzo, granite, concrete) in the colour and frame its photo shows; with neither photo nor article it is concrete, marked estimated.

People and props are always artistic.
