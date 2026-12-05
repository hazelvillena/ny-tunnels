# 0005 Walkable rooms, screen-relative WASD, fixed tick

Accepted, 2026-12-05

**Context.** People expect to walk through connected tunnels.

**Decision.** Rooms are rects with a height or a ramp. Stairs cut holes in the floors they pass, so you enter only at their ends. A mover with acceleration and wall sliding runs at a fixed 60 Hz. Click-to-move searches room links.

**Consequence.** Smooth, frame-rate independent, testable without WebGL.
