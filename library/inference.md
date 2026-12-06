# Inference rules

Map from records first. Fill in only when a part is needed and no record exists, and tag it `inferred` with the rule's id.

## Never assume
- **Benches** — no dataset lists them, and many were removed in 2021. Draw only where a photo or source shows them (`benches: true` on the room); else none.
- **Ramps** — only where a source names one (e.g. Chambers St 1987 ramp). Slope ≤ 1:12 if new, ≤ 11% if pre-ADA.
- **Connections** — a passage exists only if a source names both ends.
- **Elevator/escalator positions** — inventory coordinates are approximate; place by the `notes` text (from → to), not lat/lon.
- **Depths** — never invent a platform depth when a rise record or level equivalence fixes it.

## May assume (with rule id)
- **R-track**: every revenue track has two running rails at standard gauge, ties, and a top-contact third rail with board on the side away from the platform.
- **R-height**: platform top = rail top + 3.646 ft (A Division) or 3.76 ft (B Division).
- **R-edge**: 2 ft yellow detectable strip along every boarding edge.
- **R-columns**: column rows follow the era: IRT 1904 Doric @15 ft on platforms, track columns @5 ft; later eras use I-beams. Width ≈ 8 in.
- **R-section**: box height above rail by era (`tunnel.json`); roof ≈ 2 ft thick for IRT.
- **R-stair**: 7 in riser / 11 in tread → run = rise × 1.57. Street stairs ≥ 5 ft wide (pre-war) or ≥ 8 ft (ZR relocated). Landing every ≤ 14 risers (≤ 8.2 ft rise).
- **R-handrail**: both sides, 34–38 in, 12 in top extension.
- **R-esc**: 30°, run = rise × 1.732, 3 flat steps each end (≈ 4 ft), 40 in step, balustrade 40 in; rise from the record when present.
- **R-elev**: car ≥ 68 × 51 in; shaft ≈ 7 ft square; serves the landings the record's mezz/platform flags say.
- **R-train**: route's car class and car count from `cars.json`; stop aligned to the platform's far end.
- **R-fare**: turnstile banks where a source puts fare control; count from amenities when per-station.
- **R-bins**: platform bins are standard (`fittings.json` bin.platform); positions inferred, about one per 120 ft.
- **R-signs**: hanging and column signs at ≥ 7.5 ft clear.

## Order of trust when sources disagree
record > source > standard > historic > vendor > inferred. Note every conflict in the station file's `gaps`.
