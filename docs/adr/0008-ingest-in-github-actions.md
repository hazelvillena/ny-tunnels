# 0008. Data ingest runs in GitHub Actions with a pinned raw snapshot

Date: 2026-12-05 · Status: Accepted

## Context
The dev sandbox cannot reach data.ny.gov or Overpass directly, and builds must be reproducible.

## Decision
A weekly + manual `ingest.yml` workflow downloads every source, writes `data_raw/manifest.json` (URL, date, SHA-256) and uploads the snapshot as a release asset. The build scripts read only from a snapshot.

## Consequences
Anyone can rebuild from a snapshot. A changed upstream file shows up as a diff in the manifest. Requires the repository to allow Actions and a token with workflow scope to push the workflow file.
