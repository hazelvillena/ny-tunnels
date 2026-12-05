# Architecture

## Principles

1. **One scene, all scales.** City, complex and room are zoom levels of one 3D scene.
2. **Data in, drawing out.** Each complex is a JSON spec. A kit of parts draws any spec.
3. **Provenance on everything.** Each object carries its source and truth class.
4. **Simulation apart from rendering.** Movement runs at a fixed 60 Hz, has no three.js, and is unit tested.

## Data flow

```
GitHub Actions ─► data_raw/ ─► pipeline/*.py ─► web/public/data/ ─► web/src/
 (MTA, OSM,                    build_system     system.json          city/
  Wikipedia)                   build_complex    complexes/<id>.json  station/, nav/
                               build_trains     trains.json          ui/
```

## Station spec

`complexes/<id>.json`, in a street-aligned local frame (u, v, z in feet; origin at a GTFS stop):

| Key | Holds |
|---|---|
| `lines` | Routes, layout, opening year, finish, car class |
| `shells` | Station boxes: rect, floor, ceiling, finish |
| `rooms` | Walkable rects with `z`, or `ramp` for stairs and escalators |
| `tracks` | Axis, offset, range, rail height |
| `entrances` | MTA entrance points and their type |
| `streets` | Street rects for the lid |

Every shell, room and entrance has `src: {class, refs[]}`.

## Modules (`web/src/`)

| Folder | Role | three.js? |
|---|---|---|
| `core/` | Loop, input, camera | loop and input: no |
| `nav/` | Nav mesh, mover, path, fog | no |
| `data/` | Load and validate specs | no |
| `station/` | Spec → geometry | yes |
| `city/`, `render/`, `ui/` | Map, ink, halftone, HUD, station panel | yes |
| `styles/`, `theme.js` | Design tokens and components | no |
| `net/` | Presence (mock for now) | no |

## Tests

pytest for the pipeline, Vitest for `nav/`, `core/` and `data/`, Playwright smoke screenshots per route.
