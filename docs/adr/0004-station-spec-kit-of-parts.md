# 0004 Station spec drives everything

Accepted, 2026-12-05

**Context.** Hand-building stations in code won't scale to 472.

**Decision.** The pipeline writes one JSON spec per complex. A kit of parts draws it. Nav, cards and drawing all read it. Hand-checked facts live in `pipeline/complexes/`, never in JS.

**Consequence.** A new station is a data task. The kit must cover the common layouts.
