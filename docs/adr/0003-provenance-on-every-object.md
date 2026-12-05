# 0003. Provenance class on every object; dataset licensed ODbL

Date: 2026-12-05 · Status: Accepted

## Context
The project's promise is "as real as public records allow, and honest about the rest". OSM is the best source for indoor station geometry and is ODbL.

## Decision
Every spec object carries `src: {id, class, note?, url?}` with class `sourced | derived | estimated | artistic`. CI rejects objects without it. The derived dataset is published under ODbL.

## Consequences
Truth mode and cards are always correct by construction. Slightly heavier JSON. ODbL share-alike applies to our derived data, not the app code.
