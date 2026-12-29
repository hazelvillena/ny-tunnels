# Visual language

Borrow the reference's graphic quality (flat fills, confident ink, cutaway clarity, wavy earth cuts).

## Colour

Tokens live in `web/src/styles/tokens.css` (ADR 0012).

| Token | Value | Use |
|---|---|---|
| `--bg` | #ededeb | Neutral ground: a drafting sheet round a station, its fine crosses pinned to the drawing and parting as you zoom; plain round the map |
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
| 4 | People, wall art, signs, machines | Small accents | `library/` |
| 5 | Platform and mezzanine floors | The station's own material, in a pale lit shade | `library/seen.json`, `paints.json` `floor` |
| 6 | Track beds and cast shadows navy | One, everywhere | `ink.js`, `--shade` |
| 7 | Trains, stairs, bare structure | Pale steel and warm grey | `parts.js`, `ink.js` |

- `library/paints.json` holds the shade each colour word is drawn in, as one saturated family.
- Where no article gives a colour, `pipeline/rules.py` `paint` picks one, marked estimated. A guess never covers a large surface: an undescribed canopy stays bare metal.
- In the shade a colour goes deeper and keeps its hue; only neutrals turn lavender (`toned`, `kit/geom.js`).

Every cut is white poché edged in ink: the level cut and the section alike fill whatever they slice with one even white, because each solid draws its own inside faces (complex.js). A person is never cut: feet above the cut and they are gone, below it and they show whole.

### Sections

What the knife meets is worked out once (`station/profile.js`), so a line falls only where one thing meets another.

- Weights, in css px (`WEIGHT`, `station/section.js`): 2.5 where structure meets the ground, 1.9 where it meets open space, the pen (1.1) for what is seen beyond, 0.9 for a cut track, 0.5 for the finest. Change them together.
- Earth is an even ruled hatch, no dots (`render/halftone.js`): sandy soil leans one way, blue-grey rock the other and closer. Lines swell beside the structure and under the street. New lines grow in between as you zoom, so the spacing on screen stays fine at any scale.
- Tracks are cut as built (`library/track.json`): rails on plates and wood blocks in concrete, the drain between, the third rail under its board. Beyond the box, the tunnel is a dark mouth.
- Names stand beside the station on a short leader, never over the drawing.
- It opens close, on the platforms and the halls next to them; on a tall screen a wide station runs off the sides sooner than shrink.
- A roof is drawn as it was built (`library/tunnel.json` `roof.*`): jack arches between steel beams every 5 ft, one vault, or flat. Along the tracks you see the row of arches; across them, the next beam. The rise is an estimate.
- A platform is a slab on piers over a hollow (estimated). Sizes come from the types `cut_and_cover` and `ballastless_ties` (`library/typology.json`).
- A stair, escalator or elevator is cut as its shaft: a slope with 8 ft clear over the steps (estimated), in its own concrete. The ground round it is whole.
- An elevated platform is a deck on steel girders.
- What hangs on a wall goes when the wall is cut low; what stands on a floor goes when the cut reaches that floor. Trains of the complex's other lines stay behind the ground.
- A train is never sliced: the car the cut runs through shows whole. On a curve it would slide through the wall, so it is left out and the next car shows; where the station turns out of sight it is dark, not paper. The cut steps up to 4 ft aside to pass between columns, bins and benches.

Type runs 11.5–15 px on desktop. Controls are 36 px high, 44 px on touch screens (`--hit`).

## Halftone

`render/halftone.js` draws the earth of a section (above) and lays the drawing on opaque paper, so stacked translucent layers never show the page through.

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
