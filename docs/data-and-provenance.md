# Data and provenance

## Truth classes

| Class | Meaning | Truth mode |
|---|---|---|
| sourced | From a cited record | Solid |
| derived | Computed by a stated rule | Solid |
| estimated | Our best guess | Dashed |
| artistic | Atmosphere | Faded |

## Sources

| id | What | Licence |
|---|---|---|
| mta-gtfs | Routes, stops | MTA terms |
| mta-stations | Complexes, structure | NY Open Data |
| mta-entrances | Entrances by type | NY Open Data |
| mta-elevators | Elevators, escalators | NY Open Data |
| mta-rolling-stock | Car classes | NY Open Data |
| osm | Platforms, passages, levels | ODbL |
| wikipedia | Layouts, sizes, finishes | CC BY-SA (facts, cited) |
| usgs-dr1176 | Bedrock surface | Public domain |

## Pipeline

1. Actions downloads sources into `data_raw/` with a manifest (URL, date, hash).
2. Build scripts write `system.json`, `complexes/*.json`, `trains.json`.
3. CI fails on objects without provenance.

When sources disagree: cited override > MTA > OSM > Wikipedia > estimate.
