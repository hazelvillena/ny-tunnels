# 0004. A station spec JSON is the only interface between pipeline and renderer

Date: 2026-12-05 · Status: Accepted

## Context
The first prototype hand-built Fulton in code. That does not scale to 472 stations.

## Decision
The pipeline writes `complexes/<id>.json` (levels, rooms, tracks, links, entrances, finishes, cars; see architecture.md). The browser builds geometry from it using a kit of parts. Hand-checked facts live in `pipeline/complexes/<id>.overrides.yaml` with citations, never in JS.

## Consequences
A new station is a data task. The nav mesh, cards and drawing can't disagree because they read the same rooms. The kit needs enough parts to cover the common types (side, island, split-level, express, elevated), which is the v1.1 work.
