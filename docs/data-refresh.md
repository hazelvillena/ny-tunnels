# Data refresh

Every dataset the app is built from is free, public and needs no key. A GitHub Action downloads the ones that are due, rebuilds the generated data, runs the tests and commits the result. Nothing here needs a person unless a test fails.

## How it runs

```
.github/workflows/refresh-data.yml   (Mondays 09:17 UTC, or Run workflow by hand)
  1. pipeline/fetch/fetch.py          download due sources into data_raw/, record them in data/manifest.json
  2. pipeline/fetch/normalize.py      one record per MTA complex    -> web/public/data/open/
  3. pipeline/build_system.py         tracks, stations, coast       -> web/public/data/system.json
                                      (pipeline/rules.py sums rises from open/ into platform depths;
                                      pipeline/open_air.py puts each line in its mapped tunnels, viaducts and cuts)
  4. pipeline/build_complex.py <id>   every complex with a layout   -> web/public/data/complexes/<id>.json
                                      (street_plan from open/streets/, platform lengths linted against OSM)
  5. pipeline + web tests             a broken download never reaches the site
  6. commit and push to main          only when web/public/data changed; the push redeploys the site
```

Each source has its own `every_days` in `pipeline/fetch/sources.json`. The job runs weekly and re-downloads a source only when its last good copy is older than that. Raw files are not committed. The Action keeps them in its cache between runs; if the cache is gone, it downloads everything again.

A failed download keeps the previous copy and is marked `"status": "error"` in `data/manifest.json`. The run fails only when a required source has never been fetched, or when a sanity check fails (fewer than 400 complexes, 1,800 entrances or 600 elevators and escalators).

### Run it yourself

```sh
pip install shapely
python3 pipeline/fetch/fetch.py              # only what is due; --force for everything; --only id,id
python3 pipeline/fetch/normalize.py
(cd pipeline && python3 build_system.py ../data_raw ../web/public/data/system.json)
python3 -m unittest discover -s pipeline/fetch -p 'test_*.py'
python3 -m unittest discover -s pipeline -p 'test_*.py'
```

### The track survey

`tracks.json` is not in the weekly job: the survey is a geodatabase that rarely changes. After `system.json` changes depths,
or a new survey comes out (data.ny.gov `dyuj-5if7`), rebuild it by hand; `web/test/approach.test.js` checks every drawing joins:

```sh
pip install pyogrio
python3 pipeline/build_tracks.py <Subways_Track_LRS.gdb>
```

### The streets

`ground.json` (streets, parks, neighbourhood names) is built by hand too; `web/test/ground.test.js` checks it against the stops:

```sh
pip install shapely
python3 pipeline/build_ground.py <folder>    # downloads what the folder lacks from NYC Open Data
```

### Change how often

- **How often the job looks:** the `cron` line in `.github/workflows/refresh-data.yml`.
- **How often a source is re-downloaded:** its `every_days` in `pipeline/fetch/sources.json`.
- **Refresh now:** GitHub, Actions, Refresh open data, Run workflow. Tick *force* to re-download everything.

### Add a source

Add an entry to `pipeline/fetch/sources.json`. `kind` is one of:

| kind | For |
|---|---|
| `zip` | A zip such as GTFS, unpacked into `data_raw/<out>/` (`keep` limits the files) |
| `json` | A JSON file, checked to parse |
| `socrata` | A data.ny.gov or NYC Open Data table, paged; `where` may use `{since:N}` for "N days ago" |
| `socrata_csv` | The same table as a CSV export with display headers |
| `overpass` | An OpenStreetMap Overpass query, tried on each mirror in turn |
| `per_complex` | A NYC Open Data table queried within `radius_m` of every complex the app draws in full |

`data/sources.yaml` is generated from the registry and manifest. Edit the registry, not the YAML.

## Sources

| id | What | Every | Feeds |
|---|---|---|---|
| mta-gtfs-subway | MTA subway static GTFS | 7 d | system.json: tracks, stops, route names and colours |
| mta-gtfs-supplemented | GTFS with the next 7 days of planned work | 7 d | Fetched, not drawn yet |
| path-gtfs | PATH static GTFS | 30 d | Fetched, not joined yet (DATA-05) |
| mta-stations | MTA Subway Stations (39hk-dx4f) | 7 d | system.json stations; open/ stops |
| mta-complexes | MTA Subway Stations and Complexes (5f5g-n3cz) | 7 d | open/ complex list |
| mta-entrances | Entrances and Exits (i9wp-a4ja) | 30 d | open/ entrances |
| mta-elevator-inventory | Elevator and Escalator Asset Inventory (94fv-bak7) | 7 d | open/ equipment: rise, steps, landings, links |
| mta-elevator-equipment | MTA equipment list, `nyct_ene_equipments.json` | 7 d | open/ equipment: plain-English "serving" text |
| mta-elevator-availability | Elevator and Escalator Availability (rc78-7x78), last 13 months | 30 d | open/equipment-status.json |
| mta-amenities | Station Amenities (6yjv-fk7g), last 100 days | 30 d | open/ fare-array and amenity counts |
| mta-ridership-monthly | Station Monthly Ridership (ak4z-sape), last 13 months | 30 d | open/ridership.json |
| mta-station-envelopes | Subway and Rail Station Envelopes (vkng-7ivg) | 90 d | open/ station outline |
| mta-rolling-stock | Subway Rolling Stock (kir5-i9xt) | 90 d | open/rolling-stock.json |
| osm-subway-platforms | OpenStreetMap subway platforms in NYC | 30 d | open/ platform outlines and lengths |
| osm-subway-tracks | OpenStreetMap subway tracks in NYC (`railway=subway`, one way per track) | 30 d | open/ tracks near each complex; `track-coverage.json`; where each line runs in a tunnel, on a viaduct or in the open (system.json `ways`) |
| osm-subway-interiors | OpenStreetMap stairs, escalators and corridors in stations | 30 d | open/interiors.json: each flight, its levels and the platforms it lands on |
| nyc-boroughs | Borough boundaries, shoreline clipped | 180 d | system.json coast and land test |
| nyc-planimetric-curbs | NYC Planimetric Curbs (5xvt-8cbk) | 180 d | open/streets/ for drawn complexes |
| nyc-planimetric-sidewalks | NYC Planimetric Sidewalk (52n9-sdep) | 180 d | open/streets/ for drawn complexes |
| usgs-dr1176 | USGS bedrock surface | once | Rock line (published 2021, not refreshed) |

**Live, not stored.** Trains (GTFS-realtime) and elevator outages (`nyct_ene.json`, `nyct_ene_upcoming.json`) are free, keyless and CORS-open, so the browser reads them directly. Storing them would only make them stale.

**Found but not fetched.** These are free too, and can be added as registry entries when a feature needs them: Subway Hourly Ridership (5wq4-mkjj, large), Origin-Destination Ridership (28vm-gjqr), Subway Service Lines geometry (s692-irgq), Subway Paths (tdmq-asac), Accessible Platform Availability (thh2-syn7), LIRR and Metro-North GTFS (`rrgtfsfeeds.s3.amazonaws.com/gtfslirr.zip`, `gtfsmnr.zip`), NYC Building Footprints (5zhs-2jue), Planimetric Elevation Points (9uxf-ng6q) and the NYC 1 ft DEM (dpc8-z3jc).

## Outputs in `web/public/data/open/`

Positions are given as `lat`, `lon` and `xy`, feet in the `system.json` frame (x east, y north). Every file lists its `_sources`.

| File | Size | Holds | Changes |
|---|---|---|---|
| `index.json` | ~120 KB | One row per MTA complex (445): name, routes, structure, ADA, `xy`, GTFS stops, counts, riders over 12 months, `file` | Monthly |
| `complexes/<mta id>.json` | 2–45 KB | Stops; entrances by type; every elevator and escalator with `rise_ft`, steps, landings, links and "serving" text; fare-array counts by station; station envelope rings; OSM platforms with `length_ft` and `level`; OSM tracks within 1,500 ft of a stop, with `tunnel`, `layer`, `level`, `service` and `railway:track_ref` | Only when the MTA changes a station |
| `ridership.json` | ~250 KB | Riders and transfers per complex per month | Monthly |
| `equipment-status.json` | ~90 KB | Per machine: status, 13-month availability, outage count | Monthly |
| `rolling-stock.json` | 2 KB | Active car classes, counts, years built | Rarely |
| `track-coverage.json` | ~3 KB | For each station with a station file: OSM tracks crossing its platforms against the file's count (`pipeline/track_coverage.py`) | Monthly |
| `streets/<app id>.json` | ~140 KB | Curb lines and sidewalk polygons within 300 m of each drawn complex | Twice a year |

Ridership and availability live in their own files so the 445 complex files only change when a station does. That keeps the git history small (about 0.5 MB of changes a month).

To find a drawn complex's MTA record, match its stops: `complexes/index.json` lists GTFS stops per app complex, and `open/index.json` lists them per MTA complex. Fulton is MTA complex 628.

### Coverage, December 2026

| | Covered |
|---|---|
| Complexes with stops | 445 of 445 |
| Entrances | 2,120 |
| Elevators and escalators joined to a complex | 736 of 759 (23 have no station) |
| Machines with a rise in feet | 333 of 736 |
| Complexes with fare and amenity counts | 425 of 445 |
| Complexes with ridership | 424 of 445 (Staten Island Railway has none) |
| Complexes with a station envelope | 444 of 445 |
| Complexes with OSM platforms | 445 of 445 |

## Scalability inspection

What was checked, and what it means for drawing every station.

**Builds are fast.** `build_system.py` rebuilds all 496 stops and 24 routes in under 2 s. `normalize.py` joins all 445 complexes in 2 s. Its loops are per stop and per point, with a grid lookup where it matters, so neither is near a limit.

**The build reproduces what is live.** Re-running `build_system.py` on fresh data gives the same routes, land and stations as the committed `system.json`, apart from real MTA changes since it was built (new ADA stations, route changes at a few stops, a moved Rockaway stop). `build_complex.py fulton` reproduces `fulton.json` byte for byte. The app's tests pass on the refreshed `system.json`.

**The app loads per complex.** The city needs `system.json` (390 KB) and at most `open/index.json` (120 KB). A complex's detail is one 2–45 KB file, fetched when you open it. Nothing loads all 445.

**Hand-made tables can go.** `library/data/entrances.fulton-wtc.csv`, `equipment-rise.fulton-wtc.csv` and `amenities.fulton.csv`, and `pipeline/scrape_amenities.py`, hold for Fulton alone what `open/complexes/628.json` now holds for every complex. A station template can read entrances, rises and fare counts from `open/` instead.

**Depth from rises.** No open dataset gives depth. Summing the rises of the escalators and elevators that run street to platform gives a sourced depth for about 330 machines' stations, in place of the default by structure.

**Gaps to know about.**
- Rise is missing for over half the machines in the MTA inventory.
- OSM platforms are matched to the nearest stop within 600 ft, which can pick the wrong station inside a tight complex. Check `name` and `ref` before trusting a length.
- OSM tracks are not fetched from this container (Overpass is blocked); the weekly job fetches them. The OSM wiki warns underground crossovers may be missing, so `track-coverage.json` counts running tracks only.
- PATH is fetched but not joined; PATH stations are not in the MTA tables.
- Wikipedia station layouts (DATA-04) are not fetched automatically. Their text varies too much to parse safely without review.
- Overpass is often busy. The fetcher tries three mirrors and keeps the last good copy.
- NYC Open Data sometimes answers 503 for a minute. The fetcher retries with a back-off.
