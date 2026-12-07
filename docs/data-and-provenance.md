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
| mta-amenities, mta-ridership-monthly, mta-elevator-availability, mta-station-envelopes | Fare arrays, riders, machine availability, station outlines | NY Open Data |
| nyc-planimetric-curbs, nyc-planimetric-sidewalks | Streets around drawn complexes | NYC Open Data |

The full list, with refresh intervals and checksums, is `data/sources.yaml` (generated from `pipeline/fetch/sources.json`).

## Pipeline

1. A weekly Action downloads due sources into `data_raw/` and records each in `data/manifest.json` (URL, date, hash). See [data refresh](data-refresh.md).
2. Build scripts write `system.json`, `complexes/*.json` and `open/` (one record per MTA complex).
3. The job fails, and commits nothing, when a sanity check or a test fails.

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
| A/C at Chambers St: through island, Concord Violet band bordered black, CHAMBERS in white on black | Wikipedia | sourced |
| 2/3 at Park Place: blue I-beam columns, gold trim, "P" tablets | Wikipedia | sourced |
| Stairs: 7 in risers, 11 in treads, at most 14 risers a flight, 5 ft landings | NYC subway design standard (1920), NYC Zoning Resolution 37-41 | sourced |
| All depths except the 1, exact footprints, PATH platform order | — | estimated |
