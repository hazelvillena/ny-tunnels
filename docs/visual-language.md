# Visual language

Borrow the reference's graphic quality (flat fills, confident ink, cutaway clarity, wavy earth cuts).

## Colour

Tokens live in `web/src/styles/tokens.css` (ADR 0012).

| Token | Value | Use |
|---|---|---|
| `--bg` | #ededeb | Neutral ground, with a faint dot screen |
| `--surface` | #f7f7f5 | Panels |
| `--ink` | #18181a | Lines, text |
| `--accent` | #e0362c | Signal red: active state, cut structure, selection |
| `--yellow` | #e4b420 | Platform edges, focus ring |

Line colours are the MTA's own.

Type runs 10.5–14 px on desktop. Controls are 34 px high, 44 px on touch screens (`--hit`).

## Halftone

A soft 45° dot screen darkens mid-tones only (`render/halftone.js`). Paper and ink stay clean.

## Lines

| Weight | Use |
|---|---|
| Silhouette (~1.3 px) | Outer outline of the drawing only |
| Ink 1.1–1.3 | Object edges |
| Thin 0.55–0.6 | Detail: tiles, rails, steps, people |
| Dash | Estimated geometry, levels above you |
| Faint | Unknown rooms |

## Fill

Flat colour, three fixed face shades, no lighting.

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
