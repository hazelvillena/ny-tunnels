# 0002. Three.js with an orthographic isometric camera and a screen-space silhouette

Date: 2026-12-05 · Status: Accepted

## Context
We want the look of a hand-drafted isometric cutaway, but also continuous zoom from the whole city to one platform, walking, and live avatars. SVG/2D iso would need a hand-sorted painter's algorithm and could not zoom across 4 orders of magnitude.

## Decision
Render in Three.js (r170) with an orthographic camera at the iso angle. Flat `MeshBasicMaterial` fills with fixed per-face shades, `LineSegments2` fat lines for ink, and a screen-space pass that draws the bold outer silhouette from a mask of the drawn chunk.

## Consequences
True 3D depth sorting and continuous zoom come free. Line weights are in screen pixels, so they stay drafting-consistent at any zoom. The silhouette pass costs one extra render target.
