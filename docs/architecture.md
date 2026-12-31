# Architecture

## Principles

1. **One scene, all scales.** City, complex and room are zoom levels of one 3D scene.
2. **Data in, drawing out.** Each complex is a JSON spec. A kit of parts draws any spec; nothing in the app names a station.
3. **Provenance on everything.** Each object carries its source and truth class.
4. **Simulation apart from rendering.** Movement runs at a fixed 60 Hz, has no three.js, and is unit tested.

## Data flow

```
GitHub Action ─► data_raw/ ─► pipeline/fetch/normalize ─► web/public/data/open/   (one record per MTA complex)
 (MTA, OSM,                   pipeline/build_system    ─► system.json             (every route and stop, depth)
  NYC, Wikipedia)             pipeline/template, batch ─► complexes/<id>.layout.json  (a draft, from open/)
MTA track survey (by hand) ─► pipeline/build_tracks    ─► tracks.json             (every real track, depth estimated)
NYC Open Data (by hand)    ─► pipeline/build_ground    ─► ground.json             (streets, parks, neighbourhood names)
                              pipeline/build_complex   ─► complexes/<id>.json + index.json (the registry)
library/ (typology, sources, standards, stations/) ───┘
```

`pipeline/rules.py` holds the rules that derive geometry from open data (depth from escalator and elevator rises, which
track a train runs on, platform length, express tracks). `pipeline/template.py` drafts a layout by station family, following
the station's sourced facts in `library/stations/<id>.json` where there are any; a transfer complex is laid out by hand (`pipeline/complexes/fulton.layout.json`). [Scaling up](scaling-up.md) has the steps.

## Tunnels between stations

`tracks.json` holds the MTA's surveyed centrelines. Their depth is estimated from the route running the same way, and where two lines cross below ground they are moved a tunnel's height apart (`apart()`). `web/src/station/approach.js` joins them to a drawing: each drawn track
takes the surveyed track it lies on, follows it out of the station, and the station's own stub ends where the real tunnel
starts. Trains run down the same path. Close up a tunnel is bed, walls and rails; from afar it is its line's colour. The plan
is sourced; the depth between stations is estimated from the stations on either side.

## Station spec

`complexes/<id>.json`, in a local frame (u across the track, v along it, z up; feet; origin at a GTFS stop):

| Key | Holds |
|---|---|
| `lines` | Routes, layout, structure (`subway`, `elevated`, `open`), finish, column, sign and el types, car consist |
| `shells` | Station boxes (or decks): rect, floor, ceiling |
| `rooms` | Walkable rects with `z`, or `ramp` for stairs and escalators; `fare` arrays, `shell` for rooms with their own walls |
| `tracks` | Axis, offset, range, rail height, `through` for express tracks, `src` (GTFS-derived or placed) |
| `entrances`, `equipment` | MTA entrance points; elevators and escalators with their landings |
| `stops` | The GTFS stop of each line, placed in the frame |
| `streets`, `street_plan` | Street rects; roadway and curbs from the NYC planimetrics |
| `types` | Every typology family the spec uses, sources resolved |
| `lint` | Where the drawing and a source disagree (printed by the build, shown nowhere else yet) |

Every shell, room, track and entrance has `src: {class, refs[]}`. `web/src/data/spec.js` fills defaults (start, sections,
depth range) so a sparse spec still draws.

## Modules (`web/src/`)

| Folder | Role | three.js? |
|---|---|---|
| `core/` | Loop, pace, input, landing, camera rig, html escaping | only the rig |
| `nav/` | Nav mesh, mover, path, fog | no |
| `data/` | Spec defaults; heights in words (`level.js`); depth provenance (`depth.js`) | no |
| `station/` | Spec → geometry: builder, placement, stairs, finishes, section, types, specimens | yes |
| `kit/` | Parts drawn from typology dims: columns, track, stairs, fittings | yes |
| `render/` | Outline pass, halftone, water, ordered-dither fades, prints | yes |
| `people/`, `live/`, `modes/` | Pixel people; GTFS-realtime trains; Ride mode | partly |
| `ui/` | Cards, modal, network, sources, library, pins, station panel and tour, search, lift, key plan, near me, map names | no |
| `city.js`, `complex.js`, `main.js` | The map, one complex's views and HUD, the app shell | yes |
| `styles/`, `theme.js` | Design tokens and components | no |
| `net/` | Presence (mock for now) | no |

## Tests

| Run | Checks |
|---|---|
| `python3 -m unittest discover -s pipeline` (and `-s pipeline/fetch`) | rules, templates against real stations and station files, the registry; open-data normalising |
| `python3 pipeline/library.py` | every type sourced, every source exists |
| `cd web && npm test` | nav, data, placement; every lint on every registered complex (`test/complexes.js`) |
| `node web/tools/golden.mjs` | the standard views of the complexes in `docs/golden/`, against the approved ones |
| `node web/tools/layout.mjs`, `zoom.mjs` | no control overlaps another; no zoom ends on blank paper |
