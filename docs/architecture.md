# Architecture

## Goals that shape the code

1. **One scene, many scales.** The city map, a station complex, and a single platform are the same 3D world seen at different zooms. No page loads between them.
2. **Data in, drawing out.** Stations are not hand-modelled. A pipeline writes a *station spec* (JSON) for each complex; a kit-of-parts builder turns any spec into geometry. Adding station #2 should be a data task, not a code task.
3. **Every element knows where it came from.** Provenance (`sourced`, `derived`, `estimated`, `artistic`) rides on every object so Truth mode and the Sources drawer are always correct.
4. **Simulation is separate from rendering.** Movement, collisions and presence run on a fixed 60 Hz tick; rendering interpolates. This keeps motion smooth and makes the rules testable without WebGL.

## Data flow

```
GitHub Actions (weekly)                 pipeline/ (Python)                  web/public/data/            web/src/ (browser)
-----------------------                 -------------------                 ----------------            -------------------
MTA GTFS, stations, entrances,   ──►    build_system.py   ──► system.json   (city: routes, stations) ──► city/   (map view)
elevators, rolling stock,               build_complex.py  ──► complexes/<id>.json (station spec)     ──► station/ (kit of parts)
OSM (platforms, passages, levels),                                                                    ──► nav/    (walkable mesh)
Wikipedia layout tables,                build_trains.py   ──► trains.json   (car classes, per line)   ──► ui/library
NYC 3D buildings, USGS rock                                                                            
```

Raw downloads are cached under `data_raw/` in the Actions run and attached as a release artifact, so a build is reproducible from a pinned snapshot.

## Station spec (the key interface)

One JSON file per station complex. The renderer, nav mesh and info cards all read this and nothing else.

```jsonc
{
  "id": "fulton",
  "name": "Fulton St",
  "frame": { "origin": [x_ft, y_ft], "bearing_deg": 30 },   // local frame, feet
  "levels":  [ { "id": "street", "z": 0 }, { "id": "mezz", "z": -12 }, ... ],
  "rooms":   [ { "id": "lex-nb", "kind": "platform|mezzanine|passage|concourse|fare-control|stair-hall",
                 "level": "lex", "poly": [[x,y],...], "ceiling": 11, "finish": "lex-1905", "src": {...} } ],
  "tracks":  [ { "id": "lex-n", "routes": ["4","5"], "level": "lex", "line": [[x,y],...], "src": {...} } ],
  "links":   [ { "kind": "stair|escalator|elevator|ramp|turnstile|door", "from": "lex-nb", "to": "mezz-n",
                 "at": [[x,y],[x,y]], "src": {...} } ],
  "entrances": [ { "id": "...", "kind": "stair|elevator|escalator|building", "street": [lon,lat],
                   "to": "mezz-n", "src": { "id": "mta-entrances", "class": "sourced" } } ],
  "finishes": { "lex-1905": { "wainscot": "pink marble", "plaque": "clermont-steamboat", "band": null, "src": {...} } },
  "cars":    { "lex": "R142" }
}
```

`src` is always `{ "id": <sources registry id>, "class": "sourced|derived|estimated|artistic", "note"?: string, "url"?: string }`.

A JSON Schema lives at `pipeline/schema/complex.schema.json` and is checked both in the pipeline (pytest) and in the browser loader (dev builds only).

## Module layout (`web/src/`)

```
core/      app.js        boot, mode router (#map, #fulton, #ride, #trains, #sources)
           loop.js       fixed-timestep loop: update(dt=1/60) + render(alpha)
           camera.js     iso camera rig: target, zoom, spring follow, dynamic near/far (ADR 0006)
           input.js      keyboard, pointer, touch → intents {move:[x,y], run, interact, emote}
           store.js      tiny observable state (mode, selection, truth, discovered rooms)
render/    ink.js        palette, line materials, face shading, canvas textures
           silhouette.js screen-space outer-edge pass
           labels.js     CSS2D labels + collision culling
data/      load.js       fetch + validate system.json, complexes/*.json, trains.json
           sources.js    source registry
city/      city.js       map view
station/   kit.js        parts: box, slab, wall, column, stair, escalator, track, tablet, globe
           build.js      spec → THREE.Group, tagged with provenance and room ids
           finishes.js   tile motifs, plaques, bands per finish id
nav/       navmesh.js    rooms + links → walkable polygons with portals
           move.js       kinematic WASD controller, slide along walls, stairs change level
           path.js       A* over portals for click-to-move
           fog.js        discovered rooms, persisted in localStorage
actors/    player.js, npc.js, remote.js
net/       presence.js   interface + local mock; ws client when the server exists (live-server.md)
ui/        hud.js, card.js, legend.js, profile.js, minimap.js, library.js, drawer.js
```

Rules: `nav/`, `core/input.js`, `core/loop.js` and `data/` must not import three.js, so they run in Vitest under Node. Rendering modules never mutate simulation state.

## Testing

- **pipeline:** pytest for depth interpolation, spec building, schema validity.
- **web unit:** Vitest for nav mesh, movement, pathfinding, fog, spec validation, input mapping.
- **web smoke:** Playwright opens each route, fails on console errors, and saves screenshots for the design review.

## Hosting

Static site (GitHub Pages or Cloudflare Pages) for the app and data. The live server is a separate Cloudflare Worker with one Durable Object per station complex (ADR 0007).
