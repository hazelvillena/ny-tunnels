# Detail system: plan

Goal: up close, Fulton should hold up like a measured drawing. Every detail is clean, sits on the grid, has a source, and follows one set of rules.

Status: phases 0–4 and 6 done; people samples awaiting review before the full set (phase 5). Rules and kit: `docs/detail-system.md`.

Evidence: 31 close-ups at walking zoom plus Hazel's two screenshots, in `docs/research/audit-2026-12-06/`.

## 1. What's wrong (audit)

| Area | Seen | Where |
|---|---|---|
| People | Stacked boxes, no faces, no silhouette | everywhere |
| Halftone | Dots over modelled surfaces (platforms, walls, trains) | everywhere |
| Trains | Plain boxes in one lavender. Roof equipment floats above the body. Flat doors and windows. No ends, trucks or gangways. Looks see-through in section | ac-p, jz-up, wtc1, path-*, Hazel 2 |
| Track | Bed tinted with the route colour (bright green, yellow and red fields). Rails are flat bars. No third rail | lex-x, 23-p, hub-x, pp-x |
| Stairs | Underside drawn as a comb of slats. One long handrail line overshoots the stair and crosses the floor. No posts, no second rail | wtc1-nb, 23-p, conc |
| Handrails, guards | Missing at floor openings and stair wells | lex-x, wtc1-nb, pp-x |
| Columns | Square boxes. Lex columns are round cast-iron Doric (LPC, Wikipedia) | lex-*, rw-* |
| Wall finishes | Name tablets cut by columns ("F LTON ST"). Textures not registered to the column bay. Blurry text | Hazel 2, jz-* |
| Furniture | Bench and bin are single boxes | all platforms |
| Passages, mezzanines | Empty floors: no fare arrays, lights, signs or finishes | dey, 23-ms, oculus, hub-*, e-pass |
| Platform barriers | 2/3 and J/Z have fixed barriers near the edge (Wikipedia). Not drawn | 23-p, jz-* |
| Line work | Weights vary by mesh. Some edges missing, some doubled, some overshoot | everywhere |

## 2. Root causes

1. No kit of parts. Details are ad hoc boxes in one 500-line file, with no dimensions, grid or level of detail.
2. Edges come from each mesh's angle threshold, so line quality depends on how each mesh happens to be built.
3. Effects apply to everything (halftone, translucency).
4. Detail hides in textures, which blur and drift off the column grid.
5. Nothing checks the result. Floating, overlapping and misaligned states ship.

## 3. The system

### Units and grids

Feet. Every part snaps to a declared module:

| Module | Value | Source |
|---|---|---|
| Column bay (IRT) | 15 ft | LPC LP-1096 |
| Roof beams | 5 ft | LPC LP-1096 |
| Stair | 7 in rise, 11 in tread, 14 risers max, 5 ft landing | NYC subway standard (1920), ZR 37-41 |
| Wall tile | 3 × 6 in | LPC LP-1096 |
| Wainscot | 2.5 ft | LPC LP-1096 |
| Platform edge | 24 in yellow detectable warning | ADA (US Access Board) |
| Handrail | 34–38 in high, 12 in extension, on both sides; intermediate rail on wide stairs | ADA / NYC Building Code |

Other stations declare their own bay from records, or mark it estimated.

### Part spec

Each part is one small module in `web/src/kit/` with:

`id`, `refs` (sources), `dims` (ft), `anchor` (what it rests on), `grid`, `lod` (what draws at each tier), `materials` (token slots), `lines` (roles), `class` (sourced, derived, estimated, artistic).

### Level of detail

| Tier | Scale | Draws |
|---|---|---|
| L0 | > 3 ft/px | Masses only |
| L1 | 1–3 ft/px | Primary forms: columns, platforms, cars |
| L2 | 0.3–1 ft/px | Secondary: handrails, doors, benches, rails |
| L3 | < 0.3 ft/px | Tertiary: text, tile joints, bolts, faces |

Rule: never draw a feature smaller than 1.5 px. Hide it until it can be drawn cleanly. Switch with hysteresis so nothing flickers.

### Line roles

| Role | How | Weight |
|---|---|---|
| Outline | Screen-space pass from surface IDs, depth and normals | 1.25 px |
| Crease | Declared in the part spec | 0.9 px |
| Detail | Declared, L2 and up | 0.6 px |
| Cut | Section and level cuts | 2 px |
| Estimate | Dashed, 5 on and 4 off | role weight |

Lines never come from mesh angle thresholds again.

### Colour and surfaces

- Material tokens (concrete, white glass tile, rose marble, cast iron, stainless, ballast and so on) live next to the UI tokens.
- Route colour only where the MTA uses it: bullets, signs, car stripes. Never on structure. This reverts my track-bed tint.
- Halftone only on earth, poché and cast shadows, through a mask. Modelled surfaces stay flat.
- Opaque things are opaque. Ghosted parts are a dashed outline with no fill.

### Text and signs

In-world text uses SDF text (`troika-three-text`, MIT), so it stays crisp and sits centred in its panel. Canvas textures only for tile patterns, at 2× density with anisotropic filtering.

### People

Original pixel-art isometric sprites: the genre Hazel pointed to, with our own characters and palette, not any game's art. Four facings with idle and two-frame walk, a 1 px ink outline, integer scale (×1, ×2, ×3) so pixels stay crisp. Feet anchored to the floor, hidden behind walls by depth.

### Geometry

- 2D profiles extruded for I-beams, rails, car bodies, stair stringers and handrail tubes.
- `InstancedMesh` for repeats (columns, ties, steps, benches), which keeps the frame rate as detail grows.

## 4. Methods and libraries

| Need | Options looked at | Decision |
|---|---|---|
| Clean, even outlines | Mesh angle edges (now). Screen-space surface-ID, depth and normal pass ([Shehata](https://omar-shehata.medium.com/better-outline-rendering-using-surface-ids-with-webgl-e13cdab1fd94), [Red Blob isometric outlines](https://www.redblobgames.com/x/1942-isometric/)). [three-edge-projection](https://github.com/gkjohnson/three-edge-projection) (offline, projects along one axis) | Screen-space pass for outlines. Authored lines only for creases, details, cuts and estimates. three-edge-projection later, for SVG export of Plan and Section |
| Crisp text | Canvas textures, CSS labels, [troika-three-text](https://www.npmjs.com/package/troika-three-text) | troika for signs. CSS stays for UI labels |
| People | Boxes, low-poly figures, pixel sprites | Pixel sprites |
| Halftone | Global, masked | Masked |
| Repeats | Separate meshes, merged meshes, instancing | Instancing |

New dependencies: `troika-three-text` only.

## 5. Records for Fulton

| Source | Gives | Status |
|---|---|---|
| [LPC LP-1096](https://s-media.nyc.gov/agencies/lpc/lp/1096.pdf) (1979) | Lex finishes: Clermont plaques, F plaques, green vine cornice, 15 ft panels, tablets; IRT typicals | Read |
| [Wikipedia: Fulton Street station](https://en.wikipedia.org/wiki/Fulton_Street_station_(New_York_City_Subway)) | Layouts, lengths, widths, Lex round Doric columns at 15 ft, 5 ft between tracks, barriers, IND curved walls, Marine Grill murals | Read |
| [HAER, The Interborough Subway](https://nycsubway.org/wiki/The_Interborough_Subway_(Historic_American_Engineering_Record)) / Library of Congress | Typical IRT structure, sections, stairs | To pull drawings |
| NRHP IRT nominations ([NPGallery](https://npgallery.nps.gov/AssetDetail/NRIS/05000224)) | Station descriptions | To read |
| [Fulton Center](https://en.wikipedia.org/wiki/Fulton_Center), [Dey Street Passageway](https://en.wikipedia.org/wiki/Dey_Street_Passageway), FTA Fulton Street Transit Center EIS | Fulton Center, Sky Reflector-Net, the passage (300 × 29 ft), sections and depths | To read the EIS figures |
| Car pages ([R211](https://en.wikipedia.org/wiki/R211_(New_York_City_Subway_car)), R142, R160, R62A, PA5) | Length, width, height, doors, floor height, livery | R211 read: 60.21 × 10 × 12 ft, 4 door pairs a side, 58 in doors, blue stripe with gold |
| OSM indoor, MTA elevator data | Footprints, levels, units | In use |
| Wikimedia Commons photos | Visual check of finishes and furniture | Reference only |

Each room gets a dossier (facts, refs and class) in `pipeline/complexes/fulton.layout.json`. Parts read from it. A gap stays dashed and marked estimated.

## 6. Checks

- **Detail lint (Vitest):** nothing floats, tablets never overlap columns, every stair has rails on both sides, trains sit on rails with floors at platform height, parts stay inside their rooms, every part has a class and refs.
- **Golden views:** 12 fixed cameras (far, mid and close on key rooms) captured by script. Each phase compares before and after and saves them to `docs/research/`.

## 7. Phases

| # | Phase | Done when |
|---|---|---|
| 0 | Golden views, lint harness, baseline | Script and tests run; baseline saved |
| 1 | Render foundations: outline pass (behind a flag, compared, then default), halftone mask, track-bed revert, opacity fixes, L0–L3 | No dots on surfaces, even lines, no see-through trains |
| 2 | Kit core: profiles and instancing; columns per station, platform edge, track (rails, ties, third rail), stairs with stringers, handrails and guards | Lint passes; close-ups clean |
| 3 | Walls and signs: bay-registered finishes, SDF tablets and signs, station dossiers | Tablets centred between columns, crisp |
| 4 | Trains per class: R142, R160, R211A, R62A, PA5 | Ends, doors, windows, trucks, livery from specs |
| 5 | People sprites: three sample characters for Hazel first, then the set | Approved, crisp at all three scales |
| 6 | Rooms: fare arrays, lights, signage, Fulton Center, Oculus, Dey St, Marine Grill murals, CHORUS | No empty rooms |
| 7 | Journeys again, golden diff, docs, push, preview | Every close-up passes the rules |

## 8. Rules

1. Nothing floats.
2. Everything registers to its grid.
3. Nothing smaller than 1.5 px; hide it instead.
4. One weight per line role.
5. Route colour only where the MTA puts it.
6. Opaque is opaque.
7. Every detail has a source or is marked estimated or artistic.
8. Text is never blurry.
9. Every part is checked at three golden views before it ships.
