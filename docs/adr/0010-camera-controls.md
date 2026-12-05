# 0010 camera-controls for the camera

Accepted, 2026-12-05

**Context.** OrbitControls jittered when we nudged it every frame, and flights fought user input.

**Decision.** Use `camera-controls` (MIT). One rig (`core/camera.js`) owns view, fit, zoom and rotate. Nothing else moves the camera.

**Consequence.** Smooth, interruptible flights and one place to tune feel. Near and far follow distance (ADR 0006).
