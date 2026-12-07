# Typology protocol

How every element gets into the drawing ([ADR 0013](adr/0013-typology-for-every-element.md)). Follow it for anything new: a bench, a tile, a gate, a sign.

## 1. The type

One line in `library/typology.json`, under its family. Write it with `library.save_typology`.

| Field | What |
|---|---|
| `id`, `name` | Stable id; the name a rider would use. |
| `era` | When it was in use. |
| `look` | Which drawing in the kit renders it. Several types can share a look. |
| `dims` | Every size, spacing and height the drawing needs, in ft (`_in` keys in inches). |
| `dims_conf` | Where the numbers come from: `record` … `inferred`. |
| `color` | Only when the colour is a fact of the type (globes, railings, bins, wall paint). Other facts a look needs sit beside it: a globe's `color_lower`, a sign's `band`. |
| `note` | One or two sentences a rider would find useful. |
| `src` | Source ids from `sources.json`. The family's standards and record are added automatically. |
| `conf` | How sure we are the type exists as described. |
| `photo` | Reference photo. Write `{file}`, a Wikimedia Commons file name, and `shows` when it shows one wall finish (the sheet paints columns from it); `python3 pipeline/photos.py` checks the licence is open, fills in `credit`, `license` and `page`, and saves a thumbnail to `web/public/img/ref/<family>/<id>.jpg`. |
| `review` | `{date, against, found}`: when the drawing was last checked by eye, against the photo's file (or `note` while it has none), and what was found or fixed. |

A family may name a `default` type. A layout line that names no `finish`, `column` or `sign` gets its family's default in the pipeline, so the web never guesses.

## 2. The drawing

- The kit draws a `look` from `dims` only. A number in kit code is geometry detail (a bevel, a bracket), never a real size.
- Placement is data too: `station/place.js` puts structure first (the column grid), then estimated parts in its bays, clear of openings. Nothing is drawn through anything else.
- Fittings declare their height so the level cut shows them whole or not at all.
- Surfaces never share a plane: a part sits on a floor, not in it.
- A part fixed to another (a plate on a column, a strip in the floor) is marked `mounted`; it is the only kind allowed to touch.
- A new family gets a builder in `web/src/station/specimens.js` that draws one type alone with the same kit call the station uses.
- `typed(mesh, type)` tags the mesh, so a click strokes it and its card shows name, era, size, confidence and sources.

## 3. The review

1. Open the reference sheet (`specimens.html`, linked from Sources): the type drawn alone beside its photo, with its size and sources.
2. Compare form, proportion, colour, detail. Fix the dims or the look, not the scene.
3. Record `review` with the date, the photo's file (or `note`) and one line on what you found. Changing the photo voids the review.

## 4. The checks

| Check | Where |
|---|---|
| Every type has a source unless inferred; every source exists | `python3 pipeline/library.py` |
| Every id a layout names exists | the pipeline build |
| Every family has a specimen; every named photo is fetched with its licence | `web/test/specimens.test.js` |
| Every type has a card | `web/test/types.test.js` |
| No two fittings overlap unless mounted; none stands in an opening | `npm test` (web/test/geometry.test.js) |
| Every type has a review against its current photo, or its note while it has none; note-only reviews are counted | `python3 pipeline/library.py` |
