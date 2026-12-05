# Walkable Fulton/WTC Complex Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the single-platform Fulton cutaway into the whole Fulton complex (4/5, 2/3, A/C, J/Z, Dey St passage, Cortlandt R/W, WTC Cortlandt 1, Fulton Center), built from a station spec, walkable with WASD and tap-to-move, with level cutaways, fog of war and mock live presence.

**Architecture:** A station spec JSON (docs/architecture.md) is the only input. `station/build.js` turns it into geometry, `nav/` turns it into a walkable mesh, and a fixed-tick loop drives the player. See ADRs 0004, 0005, 0006, 0009.

**Tech Stack:** Three.js r170, Vite 6, Vitest 2, Playwright (pre-installed), Python 3 + pytest for the pipeline.

**Spec:** docs/architecture.md, docs/interaction.md, docs/visual-language.md, docs/data-and-provenance.md, docs/live-server.md

## Global Constraints

- Units are feet; local frame x = east, y = north, z = up; three.js mapping is (x, z, −y).
- Every spec object has `src: {id, class}` with class in `sourced | derived | estimated | artistic`.
- `nav/`, `core/loop.js`, `core/input.js`, `data/` do not import three.
- Simulation tick is exactly 1/60 s; max 5 ticks per frame.
- Line weights: silhouette ≈1.8 px × DPR, ink 1.6, thin 0.85, dash 0.7/0.55.
- Facts used in the Fulton spec (from Wikipedia, Fulton Street station article, retrieved 2026-12-05):
  - 4/5: 2 tracks, 2 side platforms, under Broadway, opened 1905, platforms 525 ft.
  - 2/3: 2 tracks, 1 island platform 525 × 13.5 ft, under William St, opened 1918.
  - A/C: 2 tracks, 1 island ~22 ft wide, under Fulton St, third level below ground, opened 1933.
  - J/Z: split platforms, downtown upper level, uptown lower level, under Nassau St, 535 ft, opened 1931.
  - Dey St passage: 300 × 29 ft, opened 2016, links to Cortlandt St (R/W).

## Review Focus

1. Holding two keys (W+D) moves diagonally at the same speed as one key, not √2 faster.
2. Walking into a platform edge with no train slides along it; you never fall onto the tracks.
3. Tab switching away and back (huge dt) does not teleport the player through walls.
4. A spec with a link pointing to a missing room fails validation with the room id in the message.
5. Zooming fully in and out while walking never makes geometry vibrate.

---

### Task 1: Test harness and fixed-tick loop

**Files:** Create `web/src/core/loop.js`, `web/test/loop.test.js`; modify `web/package.json` (add `vitest`, script `test`).

**Interfaces:** Produces `createLoop({update(dt), render(alpha)}) -> {start(), stop(), step(realDtSeconds)}`.

- [ ] Test `step(1/30)` calls update twice with dt 1/60 and render once with alpha 0.
- [ ] Test `step(10)` calls update at most 5 times (Review Focus 3).
- [ ] Implement accumulator loop; run `npx vitest run` → PASS; commit.

### Task 2: Station spec, validator, Fulton spec

**Files:** Create `web/src/data/spec.js`, `web/public/data/complexes/fulton.json`, `web/test/spec.test.js`.

**Interfaces:** Produces `validateSpec(spec) -> string[]` (empty when valid); `roomsByLevel(spec) -> Map<levelId, Room[]>`.

- [ ] Tests: valid Fulton passes; link to missing room returns an error containing that id (Review Focus 4); object without `src` fails.
- [ ] Author `fulton.json` from the Global Constraints facts; geometry footprints `derived` from GTFS stop positions and street centrelines; depths `estimated`; cite each.
- [ ] Run tests → PASS; commit.

### Task 3: Nav mesh and movement

**Files:** Create `web/src/nav/navmesh.js`, `web/src/nav/move.js`, `web/src/nav/path.js`, `web/test/nav.test.js`.

**Interfaces:**
- `buildNav(spec) -> Nav` with `nav.locate(x, y, level) -> roomId|null`, `nav.z(x, y, level) -> number` (ramps along stairs).
- `createMover(nav, start) -> {state:{x,y,level,room,vx,vy}, tick(intent:{x,y,run}, dt)}`.
- `findPath(nav, from, to) -> [{x,y,level}]`.

- [ ] Tests: diagonal speed equals straight speed (Review Focus 1); pushing into an open edge keeps the player inside the room and preserves the tangential motion (Review Focus 2); walking onto a stair's far end changes `level`; path from 4/5 NB platform to A/C platform exists and passes through a stair.
- [ ] Implement: rooms as convex-or-concave polygons; movement = integrate, then if outside current room and not inside a linked room, project back onto nearest edge.
- [ ] Run tests → PASS; commit.

### Task 4: Input mapping

**Files:** Create `web/src/core/input.js`, `web/test/input.test.js`.

**Interfaces:** `createInput(target) -> {intent():{x,y,run}, on(action, fn)}`; `screenToWorld(dx, dy, camYaw) -> [x,y]`.

- [ ] Tests: W at yaw 45° maps to world (−√½, +√½)·… unit vector; keys released on window blur.
- [ ] Implement; PASS; commit.

### Task 5: Kit-of-parts builder

**Files:** Create `web/src/station/kit.js`, `web/src/station/build.js`, `web/src/station/finishes.js`; reuse `render/ink.js`.

**Interfaces:** `buildComplex(spec, {exag}) -> {root: THREE.Group, roomMeshes: Map<roomId, Object3D[]>, levelGroups: Map<levelId, Group>}`.

- [ ] Parts: slab (platform/mezz floor), walls with finish texture, columns on a grid, tracks + third rail, stairs/escalators between levels, entrance kiosks/globes at street, name tablets, plaques per finish.
- [ ] Verify with a Playwright screenshot of `#fulton`: all four lines visible, no console errors.
- [ ] Commit.

### Task 6: Camera rig, cutaways, fog of war

**Files:** Create `web/src/core/camera.js`, `web/src/nav/fog.js`; modify `web/src/main.js`.

**Interfaces:** `createRig(camera) -> {follow(target), zoomTo(span), update(dt)}`; `createFog(storage) -> {visit(roomId), state(roomId) -> 'known'|'glimpsed'|'unknown'}`.

- [ ] Fog tests in Vitest (glimpsed = linked to a known room).
- [ ] Levels above the player fade to outline; street lid peels with zoom.
- [ ] Screenshot check at three zooms while moving (Review Focus 5); commit.

### Task 7: HUD and controls

**Files:** Create `web/src/ui/hud.js`, `web/src/ui/minimap.js`; modify `web/index.html`.

- [ ] Breadcrumb, key help (`?`), minimap of the complex with your dot, tap-to-move on touch, phone layout.
- [ ] Playwright at 390×844 and 1440×900: no overlaps, no console errors; commit.

### Task 8: Mock presence

**Files:** Create `web/src/net/presence.js`, `web/src/actors/remote.js`.

**Interfaces:** `createPresence({mock:true}) -> {send(msg), on('snap'|'emote', fn)}`.

- [ ] Mock spawns 6 ghosts wandering the nav mesh and emoting; client interpolates them 150 ms behind.
- [ ] Commit.

### Task 9: Ingest workflow

**Files:** Create `.github/workflows/ingest.yml`, `pipeline/ingest.py`.

- [ ] Download sources listed in data-and-provenance.md into `data_raw/`, write the manifest, upload as release asset.
- [ ] Commit (push needs a token with workflow scope).
