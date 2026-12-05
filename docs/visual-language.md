# Visual language

Reference: `.planning/research/reference/style-reference-01.png`. We borrow its *graphic quality* (flat fills, confident ink, crisp hierarchy, cutaway clarity), not its palette.

## Line hierarchy

| Weight | Use | Value (px @1x) |
|---|---|---|
| Silhouette | Only the outermost visible outline of the drawn chunk, computed in screen space | ~1.8 px × DPR |
| Ink | Object edges: walls, platforms, cars, columns | 1.6 |
| Thin | Secondary detail: tile joints, rails, stair nosings, people | 0.85 |
| Dash | Estimated geometry (Truth mode), hidden overhead levels | dash 0.7 / gap 0.55 |
| Faint | Unknown rooms, grid, ground lines | 0.6, 35% |

Bold is never applied per object; it only exists as the silhouette pass.

## Fills and tone

Flat colour with three fixed face shades (top 1.0, left 0.80, right 0.66–0.91). No lighting, no shadows except a flat contact tone under trains. Earth is cut in section with a soil texture above the rock line and a hatched schist below it.

## True details we draw (and where they come from)

| Detail | Source | Example at Fulton |
|---|---|---|
| Platform type and level order | Wikipedia station layout tables, OSM `level=*` | J/Z split: downtown upper, uptown lower; A/C island three levels down |
| Platform length and width | Wikipedia, MTA station envelopes when available | 2/3 island 525 × 13.5 ft; A/C island ~22 ft wide |
| Entrances | MTA Subway Entrances and Exits dataset (type: stair, elevator, escalator, easement) | Corbin Building escalators, Fulton Center |
| Elevators | MTA elevator and escalator dataset | Fulton Center elevators |
| Tile motif | Station finish records, Wikipedia, photos (cited) | Lex: pink marble wainscot, Clermont steamboat faience, blue-and-green "F" plaques; A/C: purple band, "FULTON" tiles |
| Train cars | MTA rolling stock dataset (`kir5-i9xt`), car-class assignments | Lex 4/5: R142; A: R46/R211; C: R46/R211A; J/Z: R160/R179; 2/3: R142/R62 |
| Depth | Documented depths where they exist, otherwise estimated from structure type and level count | All Fulton depths are estimated until a primary source is found |

Car-class assignments change; the build reads them from the dataset and the library notes the date.

## Finishes as reusable motifs

Tile motifs are parametric canvas textures keyed by finish id: wall field colour, band colour and height, name tablet text and frame, plaque type and spacing, wainscot material. A finish is defined once and reused by every station built in that era by that architect (Heins & LaFarge 1904–08, Squire Vickers IRT/BMT 1910s–30s, IND colour-coded bands 1932–40).

## Typography

Archivo for UI and callouts, all set on a 4 px grid. Callout: title 12/14 semibold, note 10/12 regular grey. Station names in the drawing use the real tablet text where known.

## People and props

Simple capsule people in 8 palette colours, benches, cans, puddles, a rat. These are always `artistic` and fade in Truth mode.
