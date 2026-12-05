# 0005. Movement on a walkable mesh, screen-relative WASD, fixed 60 Hz tick

Date: 2026-12-05 · Status: Accepted

## Context
The first prototype let you click to teleport along a platform. People expect to walk with WASD through connected tunnels, and on touch to tap where to go.

## Decision
Rooms are walkable polygons per level; links (stairs, escalators, ramps, doors, elevators) are portals between them. A kinematic controller moves the player with acceleration and friction on a fixed 60 Hz tick, sliding along polygon edges. WASD is screen-relative. Click/tap pathfinds with A* over portal midpoints. The simulation code has no three.js dependency and is unit tested.

## Consequences
Movement feels consistent regardless of frame rate. The same mesh will clamp remote avatars on the server. Rooms must form closed, connected polygons, which the spec validator checks.
