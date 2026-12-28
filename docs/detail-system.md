# Detail system

How a station is drawn up close. Plan and audit: `docs/plans/2026-12-06-detail-system.md`.

## Rules

1. Nothing floats.
2. Everything registers to its grid (15 ft column bay, 7 in / 11 in steps, 3 × 6 in tile).
3. Nothing smaller than 1.5 px; hide it instead (`userData.lod`, px per ft). Parts dissolve over the last 30% of their range in an ordered dither (`render/dither.js`), so nothing pops; outlines join only once a part is solid.
4. One weight per line role; outlines come from the screen-space pass, not from meshes, found on a finer grid than the screen and smoothed (`render/outline.js`): no line may climb in steps.
5. Route colour only where the MTA puts it (bullets, signs, the R211's blue door block).
6. Opaque is opaque: a part is filled or a ghost of lines.
7. Every detail has a source or is marked estimated or artistic.
8. Text is never blurry (finish tiles at 32 px per ft, signs at 48).
9. Every part is checked at the golden views before it ships (`npm run golden`).

## Kit of parts

| Part | File | Built from |
|---|---|---|
| Columns: cast-iron Doric (Lex), steel H elsewhere, between-track row at 5 ft | `kit/parts.js` | LPC LP-1096; IRT standard |
| Track: rails at standard gauge, ties at 2 ft, third rail and cover board, concrete invert | `kit/parts.js` | 4 ft 8.5 in gauge |
| Stairs: solid treads and soffit, handrails at 36 in with 12 in extensions, posts ≤ 5 ft, centre rail over 88 in | `kit/parts.js` | 1920 standard, ZR 37-41, ADA |
| Guards: 42 in rail, mid rail, posts ≤ 4 ft at every floor opening and street stair | `kit/parts.js` | NYC Building Code |
| Platform edge: 24 in yellow strip, rubbing board | `kit/parts.js` | ADA |
| Cars: body from class size, floor 3 ft 9 in over the rail, doors, trucks, roof units, real liveries | `kit/parts.js` | MTA rolling stock, R211 spec |
| Signs on columns, fare arrays, art panels | `kit/fittings.js` | MTA Graphics Standards Manual (1970) |
| Elevators: glazed shaft from lowest to highest landing | `kit/fittings.js` | MTA asset inventory (`pipeline/complexes/fulton.equipment.csv`) |
| Escalators: truss, step band, glass balustrades, handrails | `kit/parts.js` | Forms typical |
| Wall finishes, registered to the column bay | `station/finishes.js` | LPC, Wikipedia station articles |
| Elevated structure: windscreens, a canopy over the middle of each platform, two stringers and a bent every 50 ft from the street, the deck running on as a viaduct | `station/build.js` | nycsubway.org ch. 13 (Dual Contracts el standard) |
| People: 16 × 32 pixel paper dolls, true size with crisp texels and a dither fade, 4 facings, idle and 2-frame walk | `people/` | Original art |

## Elevators and escalators

`pipeline/complexes/fulton.equipment.csv` is the MTA Subway Elevator and Escalator Asset Inventory (data.ny.gov 94fv-bak7) for the Fulton St and Chambers St–WTC complexes. Eight elevators are drawn (EL716, EL719–EL723, EL732, EL23X). The layout's `equipment` list says which levels each links and, with a reason, moves any whose data point lands on a track or column. Still to draw: the Transit Center and Cortlandt units, whose data points sit on building centroids or are clearly wrong, and the escalators beyond the three in the layout, which need the levels they link added first.

## Trains

Close up (2.4 px per ft and more), the real car with its route lit in the side and end signs. Further out, a map symbol in the route colour. A car hides once it is past the end of its station.

Each class is drawn from `library/cars.json` (front, doors, windows, side line), checked against the photo it links. Every car wears its line's bullet by the doors, so a train can be read from anywhere: on the real R62, R62A, R68, R68A and R211 the sign is a coloured bullet too; the R142, R142A, R143, R160, R179 and R188 light their line in one colour, and the R46 shows it on a one-colour screen.

## Checks

Every lint runs on every complex in the registry (`web/test/complexes.js`), and on a batch of drafts with `NYT_COMPLEXES`.

- `test/detail.test.js`: platforms and tracks in their boxes; every stair and escalator opens what it passes; every stair changes level in true 7 in / 11 in steps; no two stairs share floor space; level boarding by car class; no room side opens onto nothing; every room reachable from the street; a section along a platform looks toward its trains.
- `test/geometry.test.js`: builds the station and checks no fitting overlaps another or stands in a stair opening.
- `test/clean.test.js`: clean geometry, as a builder would check it. No wall across a track, in the station or beyond; walls close at their corners; no wall through the floor or bed above; a tunnel starts square on the station and keeps out of its neighbours; a street railing only round a way down; a lift reaches its floors, with nobody and no column in the shaft. Nothing is drawn nowhere, and no station name runs off the end of its wall.
- `pipeline/test_template.py`: each template against a real station, and every layout against its station file's platforms and tracks.
- `tools/golden.mjs`: per complex, overview, a close-up per line, cut, section, plan, walk, and (hand-drawn complexes only) phone and tablet; plus map and network. Trains are berthed and the feed is off, so runs repeat; a view fails when over 1% of its pixels move. `--complex` limits it to a batch; `--approve` writes `docs/golden/<complex>/`.
- `tools/people-sheet.mjs`: preview sheet of the people.
