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
