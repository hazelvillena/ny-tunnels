# Detail system

How Fulton is drawn up close. Plan and audit: `docs/plans/2026-12-06-detail-system.md`.

## Rules

1. Nothing floats.
2. Everything registers to its grid (15 ft column bay, 7 in / 11 in steps, 3 × 6 in tile).
3. Nothing smaller than 1.5 px; hide it instead (`userData.lod`, px per ft).
4. One weight per line role; outlines come from the screen-space pass, not from meshes.
5. Route colour only where the MTA puts it (bullets, signs, the R211 stripe).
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
| People: 16 × 32 pixel paper dolls, true size with crisp texels and a dither fade, 4 facings, idle and 2-frame walk | `people/` | Original art |

## Elevators and escalators

`pipeline/complexes/fulton.equipment.csv` is the MTA Subway Elevator and Escalator Asset Inventory (data.ny.gov 94fv-bak7) for the Fulton St and Chambers St–WTC complexes. Eight elevators are drawn (EL716, EL719–EL723, EL732, EL23X). The layout's `equipment` list says which levels each links and, with a reason, moves any whose data point lands on a track or column. Still to draw: the Transit Center and Cortlandt units, whose data points sit on building centroids or are clearly wrong, and the escalators beyond the three in the layout, which need the levels they link added first.

## Trains

Close up (2.4 px per ft and more), the real car with its route lit in the side and end signs. Further out, a map symbol in the route colour. A car hides once it is past the end of its station.

## Checks

- `test/detail.test.js`: platforms in their boxes, tracks in their boxes, platforms 3.75 ft over the rail, every stair changes level, no squeezed steps.
- `tools/golden.mjs`: 12 fixed views; compare before and after.
- `tools/people-sheet.mjs`: preview sheet of the people.
