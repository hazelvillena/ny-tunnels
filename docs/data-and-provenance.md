# Data and provenance

## Principle

Use real public data first. When we must fill in, say so on the object itself. The four classes:

| Class | Meaning | Drawn as (Truth mode) |
|---|---|---|
| `sourced` | Taken directly from a cited dataset or document | Solid |
| `derived` | Computed from sourced data by a stated rule (e.g. track depth interpolated between station anchors) | Solid, card says how |
| `estimated` | A best guess from typical values (e.g. cut-and-cover platform at −25 ft) | Dashed |
| `artistic` | Added for life and legibility (people, rats, puddles) | Faded |

The Sources drawer lists every registry entry with its status (`in use`, `planned`, `reference`) and licence.

## Sources

| id | What | Licence | Ingest |
|---|---|---|---|
| `mta-gtfs` | Routes, shapes, stops | MTA terms | Actions, weekly |
| `mta-stations` | Station complexes, structure type, division | NY Open Data | Actions |
| `mta-entrances` | Entrance points with type | NY Open Data | Actions |
| `mta-elevators` | Elevators and escalators | NY Open Data | Actions |
| `mta-rolling-stock` | Car numbers, classes, in-service dates (`kir5-i9xt`) | NY Open Data | Actions |
| `osm` | `railway=platform`, `highway=footway` + `indoor`, `level=*`, `railway=subway_entrance` | ODbL | Actions (Overpass), Lower Manhattan bbox first |
| `wikipedia` | Station layout tables, platform dimensions, finishes | CC BY-SA (facts only, cited) | Actions, parsed tables |
| `nyc-boroughs` | Land outlines | NYC Open Data | committed |
| `nyc-3d` | Building footprints / 3D | NYC Open Data | planned |
| `usgs-dr1176` | Bedrock surface | Public domain | planned |
| `untapped-2013` | Documented deepest stations | Cited article | manual overrides |

## Pipeline

1. `ingest.yml` (GitHub Actions, weekly + manual) downloads raw files into `data_raw/`, records URL, date and SHA-256 in `data_raw/manifest.json`, and uploads them as a release asset.
2. `build_system.py` writes `system.json` (city scale).
3. `build_complex.py <id>` merges OSM indoor geometry, MTA entrances/elevators, Wikipedia layout facts and `pipeline/complexes/<id>.overrides.yaml` (hand-checked facts with citations) into `complexes/<id>.json`, validated against the schema.
4. `build_trains.py` writes `trains.json` from the rolling stock dataset.
5. CI fails if any object lacks `src`, or if a `sourced` object has no URL.

## Conflicts

When sources disagree, the order is: hand-checked override with citation > MTA dataset > OSM > Wikipedia > estimate. The card shows the losing value too when the difference is more than 10 ft or 10%.
