# Data and provenance

## Truth classes

| Class | Meaning | How we know layer |
|---|---|---|
| sourced | From a cited record | Green wash |
| derived | Computed by a stated rule | Blue wash |
| estimated | Our best guess | Amber wash, dashed |
| artistic | Atmosphere | Pink wash, faded |

The layer's colours are tokens (`--sourced` …) and the wash is `web/src/render/wash.js`.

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
| nyc-streets, nyc-parks, nyc-nta | Every street at its recorded width, parks and neighbourhood names on the map: all sourced, a street with no width drawn 30 ft (`pipeline/build_ground.py`) | NYC Open Data |
| nyc-planimetric-curbs, nyc-planimetric-sidewalks | Streets around drawn complexes | NYC Open Data |

The full list, with refresh intervals and checksums, is `data/sources.yaml` (generated from `pipeline/fetch/sources.json`).

## Pipeline

1. A weekly Action downloads due sources into `data_raw/` and records each in `data/manifest.json` (URL, date, hash). See [data refresh](data-refresh.md).
2. Build scripts write `system.json`, `complexes/*.json` and `open/` (one record per MTA complex).
3. The job fails, and commits nothing, when a sanity check or a test fails.

When sources disagree: cited override > MTA > OSM > Wikipedia > estimate.

## Rules

Where no record gives a value, a stated rule derives it (`pipeline/rules.py`, tested in `pipeline/test_rules.py`). Each
returns its note, which the drawing shows.

| Rule | Gives | Class |
|---|---|---|
| Rises | Platform depth, summed from MTA escalator and elevator rises out from the street; beats an estimate, never a documented depth. Halls between lie where the same rises put them, when most readings agree within 3 ft; where a landing between street and hall is on record, the flights are cut there | derived |
| Inside | Platform depth at a stop drawn from its plan or its mapped stairs: the drawing's own level, so the map and the drawing agree | derived |
| Survey | Platform height at stops in the open air: the rails, read off the USGS laser survey (`library/heights.json`, only its `clear` readings), plus a car floor; beats an estimate, never a record | derived |
| Over or under | A stop is drawn over the street where the MTA files it so or its measured height says so: "Open Cut" is a label for a stretch of line, not a height. Raised but not filed as elevated: an embankment | derived |
| In the open | A stop on or below the street that the MTA files Open Cut or At Grade has no roof and no tile: concrete walls up to the street in a cut, windscreens on the ground. An article that puts one underground wins (`library/tunnel.json`, `cover.underground`) | derived |
| Track source | A track is derived where it follows its routes' GTFS shapes (median distance under 20 ft), else placed by hand | derived / estimated |
| Platform length | OpenStreetMap outline length, matched by route name and overlap; a disagreement with the drawing is printed as lint | derived |
| Passing routes | Routes whose shapes pass a stop without serving it run on express tracks there | derived |
| Express stop | A route stopping here skips the next stop either way that another route from here serves: two islands (skip-stop J Z excepted) | derived |
| Platforms and tracks | A station file's Wikipedia infobox counts win over both rules above | sourced |
| Station colours | Tile band, columns, canopy from the article (`library/colors.json`), then floor and the rest read by eye from one linked Commons photo (`library/seen.json`); a guess is marked | sourced / estimated |
| Street plan | Roadway and curbs from the NYC planimetric sidewalks and curbs, opened at street stairs | sourced |

Station depths read *documented*, *from MTA records*, *from its plan or mapped stairs*, *laser survey* or *estimated* everywhere they show (`web/src/data/depth.js`).

## Drafted stations

`pipeline/template.py` drafts a simple station from the same data ([scaling up](scaling-up.md)). Entrances are
sourced; stop position, track and platform outlines derived; mezzanines, fare arrays, stair positions and box sizes
estimated. Each draft names its template in `template`, `_note` and its blurb. Every stop but Fulton St's is drafted; most have a station file in `library/stations/` with its platforms and tracks from Wikipedia,
which the template follows and the build checks.

| Station | Template | Checked against |
|---|---|---|
| 77 St (R) | side platforms, mezzanine at the 77 St entrances | Wikipedia: fare control on a mezzanine at the south end |
| Grant Av (A) | island, street-level station house | Wikipedia: brick station house on Grant Av, stairs down |
| Kingston Av (3) | stacked, express beside each local, fare control on the upper level | Wikipedia: two levels, one central fare control |
| Gates Av (J Z) | elevated, three tracks, station house under the deck | Wikipedia: middle express track unused, house under the tracks |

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
