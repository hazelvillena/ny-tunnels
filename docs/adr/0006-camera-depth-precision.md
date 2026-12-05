# 0006. Camera distance and near/far follow zoom

Date: 2026-12-05 · Status: Accepted

## Context
The prototype vibrated when zoomed in. The ortho camera sat 300,000 ft from its target with a fixed huge near/far range so the whole city fit; at platform zoom, float32 depth and position precision were too coarse, so geometry and lines jittered frame to frame.

## Decision
Each frame, set camera distance to `clamp(span × 2, 1500, 300000)` along the same view direction, and near/far to `distance ∓ max(1200, span × 2.5)`. The camera follows its target with a critically damped spring, not a lerp with a variable dt.

## Consequences
Stable rendering at every scale. Anything farther than the far plane at close zoom is clipped, which is fine because it is off-screen in an ortho view.
