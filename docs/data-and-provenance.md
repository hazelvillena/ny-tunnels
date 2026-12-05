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

## Fulton St and WTC complex

| Part | From | Class |
|---|---|---|
| Stop positions | MTA GTFS | derived |
| Entrances (28) | MTA Entrances and Exits | sourced |
| Dey St passage: 350 × 29 ft, 2014, hub link 2016 | Wikipedia | sourced |
| WTC Cortlandt (1): Greenwich St, ~20 ft down, 2 side platforms, mezzanines under the tracks to PATH | Wikipedia | sourced |
| PATH: 5 tracks, 3 island + 1 side platform, four stories down, mezzanine under the memorial plaza | Wikipedia | sourced |
| E: terminal on Church St, 600 ft platforms, passage from its south end to the hub | Wikipedia | sourced |
| Oculus block: Fulton, Church, Dey, Greenwich | Wikipedia | sourced |
| All depths except the 1, exact footprints, PATH platform order | — | estimated |
