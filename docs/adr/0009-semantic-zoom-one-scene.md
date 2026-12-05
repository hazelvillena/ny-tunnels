# 0009. Semantic zoom in one continuous scene

Date: 2026-12-05 · Status: Accepted

## Context
The prototype had separate tabs for Map and Fulton, which hides how they relate.

## Decision
City, complex and room are zoom bands of one scene. Depth exaggeration, label density, street lid peel and detail level (LOD) are functions of the visible span. Tabs remain as shortcuts that fly the camera; the URL hash records the band and focus.

## Consequences
"Where am I" is always answerable by zooming out. Complex chunks load lazily when the camera approaches them, which keeps the city view light.
