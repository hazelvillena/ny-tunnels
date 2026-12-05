# 0006 Camera distance follows zoom

Accepted, 2026-12-05

**Context.** The drawing vibrated up close. The camera sat 300,000 ft away and float precision ran out.

**Decision.** Each frame, set distance to `clamp(span × 2, 1500, 300000)` and near/far to `distance ± max(1200, span × 2.5)`.

**Consequence.** Stable at every zoom.
