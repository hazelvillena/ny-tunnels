# Below Ground

**Every New York City subway station, drawn in 3D from public records.**
An inked, isometric atlas of the subway, built from public data. You can cut through it, read it, and walk it.

![The Fulton St and World Trade Center complex in axonometric](docs/img/hero.webp)

> **Every stop is drawn.** All 496 stops of the city's 445 station complexes, joined by the MTA's surveyed tracks. Fulton St and the World Trade Center is laid out by hand; the rest are built from open data by template, with platforms, tracks and colours from each station's Wikipedia article and photo where there is one. Depths are estimates unless a record says otherwise.

## What you can do

- **See it four ways.** Axon, Section, Plan and Walk are four drawings of the same model.
- **Cut through the ground.** Drag the cut from the street down to the deepest tunnel.
- **Walk it.** Use WASD or tap a floor to walk from the 4/5 through the Dey St passage and the Oculus to PATH.
- **Move through the city.** Zoom in on the map and you are inside; follow a sign to the next station.
- **Browse the Library.** Illustrations to keep, trains, stations, New Yorkers and parts.
- **Check every line.** Each object is marked *sourced*, *derived*, *estimated* or *artistic*. Truth mode shows which is which.

![A section cut along Fulton St, from the street down past the rock line](docs/img/section.webp)

## Run

```sh
cd web && npm install
npm run dev      # app at localhost:5173
npm test         # nav, data and every drawing lint, on every drawn station
npm run build    # static site in web/dist
```

Draft a station from open data, or rebuild one after you edit its layout ([scaling up](docs/scaling-up.md)):

```sh
python3 pipeline/batch.py 20                 # or: the next 20 busiest stations a template takes
python3 pipeline/template.py 344 kingston-av-3
python3 pipeline/build_complex.py kingston-av-3 web/public/data/system.json web/public/data/complexes/kingston-av-3.json
python3 -m unittest discover -s pipeline     # rules, and each template against the real station
```

Refresh the open data (a GitHub Action does this every Monday, see [data refresh](docs/data-refresh.md)):

```sh
python3 pipeline/fetch/fetch.py && python3 pipeline/fetch/normalize.py
```

## How it's built

| Path | What |
|---|---|
| `web/` | Three.js + Vite app, static |
| `pipeline/` | Python: fetch, rules, station templates, builds |
| `library/` | Typology, car classes, standards and sources: every real size and colour |
| `docs/` | [Index](docs/README.md): architecture, scaling up, interaction, visual language, [ADRs](docs/adr/) |

## Data

- **Sources:** MTA GTFS, MTA Stations, Entrances, Elevators and Escalators, and Amenities (NY Open Data), NYC planimetrics, Wikipedia station and car articles (cited per object), OpenStreetMap.
- **Licence:** ODbL.
- **Kept fresh:** a weekly Action re-downloads every source that is due and commits what changed. See [data refresh](docs/data-refresh.md).
- **Where to look:** sources are listed in the in-app Sources panel and in [data and provenance](docs/data-and-provenance.md).
