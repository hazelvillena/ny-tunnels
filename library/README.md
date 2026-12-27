# NYC subway reference library

Facts, standards and rules of thumb used to map stations. Every entry names its sources and a confidence class. Reusable across stations; station-specific facts live in `stations/`.

## Files

| File | What |
|---|---|
| `sources.json` | Every source: title, URL, kind. |
| `track.json` | Gauge, third rail, rails, ties, curves, grades. |
| `tunnel.json` | Box sections by era, column and bent spacing, wall/roof/floor. |
| `platform.json` | Heights by division, gaps, edge strip, lengths, barriers. |
| `cars.json` | Car classes and route assignments. |
| `circulation.json` | Stairs, handrails, ramps, escalators, elevators, capacities. |
| `fittings.json` | Benches, bins, fare gates, lighting, signs, amenity types. |
| `entrances.json` | Entrance types and what the dataset does and doesn't say. |
| `colors.json` | Each stop's tile band, columns, canopy and windscreen, in its article's words. |
| `seen.json` | What a photo of each stop shows and its article leaves out: platform floor (material, colour, frame), columns, tile band. Read by eye from one linked Commons photo. |
| `paints.json` | The shade each colour word is drawn in. |
| `illustrations.json` | The stations hung as illustrations in the app's Library, and where each picture looks. |
| `typology.json` | Every element we draw, as named types: dims, era, note, sources, confidence. |
| `stations/<id>.json` | Station facts, levels, connections, gaps. |
| `data/*.csv` | Raw open-data rows (entrances, equipment rises, amenity counts). |
| `inference.md` | When we may assume, and what. |

## Entry shape

`{id, v, unit, q, applies, src[], conf, note}` — `v` in feet unless `unit` says otherwise; `q` quotes the source.

## Confidence classes, strongest first

1. `record` — open-data row for this exact asset.
2. `source` — published description of this station or class.
3. `standard` — code or standard that governs new or rebuilt work.
4. `historic` — original-era design text; true for that era's structure.
5. `vendor` — manufacturer data typical of the type.
6. `inferred` — ours. Must say the rule used. Shown as such in the app.

The pipeline loads this folder (`pipeline/library.py`), checks every `src` exists, and lints each complex against it.

## Typology

Every drawn element names a type in `typology.json`; the renderer draws the type and never a generic part. Unknown ids stop the build.

- A type: `{id, name, era, look, dims, dims_conf, note, src[], conf}`. `conf` is for the type existing in NYC; `dims_conf` for its numbers.
- A family's `ref` (standards entries) and `record` (an open dataset) add to every type's sources (`library.type_src`).
- Layouts pick types by id: rooms name a `floor` and fare `devices`, lines a wall `finish` and `column`. Stairs and escalators get theirs from the layout.
- Clicking a typed element shows its name, era, size, class and sources (`web/src/station/types.js`).
- Edit with `library.save_typology(doc)`: one type per line.
