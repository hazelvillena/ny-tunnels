# NY Tunnels

An inked isometric map of everything under New York, at true depth. Walk through station complexes; every element says whether it is sourced, derived, estimated or artistic.

## Run

```sh
cd web && npm install
npm run dev     # local app
npm test        # unit tests
```

Rebuild data: `python3 pipeline/build_system.py <raw> web/public/data/system.json` and `python3 pipeline/build_complex.py fulton web/public/data/system.json web/public/data/complexes/fulton.json`.

## Layout

| Path | What |
|---|---|
| `web/` | App (Three.js + Vite) |
| `pipeline/` | Data builds (Python) |
| `docs/` | Design docs and ADRs |
| `.planning/` | Roadmap and status |

Data: ODbL. Sources: `data/sources.yaml` and the in-app Sources panel.
