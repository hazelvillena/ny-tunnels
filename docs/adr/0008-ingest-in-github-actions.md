# 0008 Ingest in GitHub Actions

Accepted, 2026-12-05

**Context.** The dev sandbox can't reach the data hosts. Builds must be reproducible.

**Decision.** A weekly workflow downloads all sources with a hashed manifest and stores the snapshot as a release asset.

**Consequence.** Rebuildable from any snapshot. Needs a token with workflow scope.
