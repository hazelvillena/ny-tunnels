# NY Tunnels

**What's under New York, drawn at true depth.**
An inked, isometric atlas of the subway, built from public data. You can cut through it, read it, and walk it.

![The Fulton St and World Trade Center complex in axonometric](docs/img/hero.webp)

> **In progress.** One complex is drawn in full: Fulton St and the World Trade Center (7 subway stations and PATH). The rest of the city is mapped at estimated depth.

## What you can do

- **See it four ways.** Axon, Section, Plan and Walk are four drawings of the same model.
- **Cut through the ground.** Drag the cut from the street down to the deepest tunnel.
- **Walk it.** Use WASD or tap a floor to walk from the 4/5 through the Dey St passage and the Oculus to PATH.
- **Check every line.** Each object is marked *sourced*, *derived*, *estimated* or *artistic*. Truth mode shows which is which.

![A section cut along Fulton St, from the street down past the rock line](docs/img/section.webp)

## Run

```sh
cd web && npm install
npm run dev      # app at localhost:5173
npm test         # nav, input and data tests
npm run build    # static site in web/dist
```

Rebuild the complex after you edit its layout:

```sh
python3 pipeline/build_complex.py fulton web/public/data/system.json web/public/data/complexes/fulton.json
```

Refresh the open data (a GitHub Action does this every Monday, see [data refresh](docs/data-refresh.md)):

```sh
python3 pipeline/fetch/fetch.py && python3 pipeline/fetch/normalize.py
```

## How it's built

| Path | What |
|---|---|
| `web/` | Three.js + Vite app, static |
| `pipeline/` | Python builds from MTA, Wikipedia and OSM data |
| `docs/` | Architecture, interaction, visual language, [ADRs](docs/adr/) |

## Data

- **Sources:** MTA GTFS, MTA Stations and Entrances (NY Open Data), Wikipedia station articles (cited per object), OpenStreetMap.
- **Licence:** ODbL.
- **Kept fresh:** a weekly Action re-downloads every source that is due and commits what changed. See [data refresh](docs/data-refresh.md).
- **Where to look:** sources are listed in the in-app Sources panel and in [data and provenance](docs/data-and-provenance.md).
- **Estimates:** depths are estimates unless a record says otherwise.
