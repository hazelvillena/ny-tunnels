# 0002 Three.js, orthographic iso, screen-space silhouette

Accepted, 2026-12-05

**Context.** We need a hand-drafted look with zoom from city to platform. SVG can't sort depth or zoom that far.

**Decision.** Use Three.js with an ortho iso camera, flat fills, fat-line ink and a mask pass for the outer silhouette.

**Consequence.** Depth and zoom come free. Line weights stay in screen pixels.
