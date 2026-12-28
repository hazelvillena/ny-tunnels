# Stairs, street entrances and wall art: what is really there

A study from 28 December 2026: what the real ones look like, which types we draw, and what is left. The types and their
sizes live in `library/typology.json` (families `stair`, `handrail`, `escalator`, `entrance`, `wall_art`); each names its
sources and its photo. The reference sheet (`specimens.html`) shows every one beside its photo.

## How it was done

About 150 photos from Wikimedia Commons were looked through, by category: stairs in Manhattan, Brooklyn and Queens;
escalators; entrances in Manhattan, Queens and at Times Square; 1980s, renovated and 21st-century entrances. Each type
keeps one, with its author and licence. Street View was not used. Counts below are of what the photos show, not of the whole system.

## Stairs

| What the photos show | Drawn as |
|---|---|
| From the sidewalk: steps between two walls, a steel tube on each | `street_stair` + `wall_tube` |
| On a platform: free-standing steel, open black pickets with a tube inside them | `internal_stair` + `picket_black` |
| Wide stairs: a double tube down the middle on one row of posts | `wide_stair` + `centre_double` |
| Up to an elevated station: steel, picket sides, roofed | `el_stair` + `picket_green`, roof left off |
| First and last step painted yellow, nearly everywhere | `strip` on every stair type |
| Escalators: stainless sides with round ends and black handrails, often in pairs | `escalator` |

- **Which stair a flight is** follows from the levels it joins and its width (`rules.flight_type`), never from the station.
- **The middle rail** appears over 7 ft 4 in (88 in) of width: nobody is then more than 44 in from a rail. That number is
  from InspectAPedia, citing the 1997 Uniform Building Code. New York's own code was not checked: its page would not load
  in full.
- Most stairs in our drawings are 6 ft wide, an estimate, so few have a middle rail yet. Real widths will bring more.

## Street entrances

| Type | What makes it | Where |
|---|---|---|
| `green_railing` | Green pickets on a stone curb; a black panel with the station's name across the closed end; an advertising frame over it; globes on the posts along one side | The usual one |
| `steel_pylon` | Teal pickets under a broad steel band; a pylon with a green light, no globes | 1980s; 137 St |
| `dark_panels` | Low dark walls, a light screen, a solid end panel, a tall sign with a map | Renovated since 2017; 57 St |
| `dark_canopy` | The same, under a flat canopy with *Subway* along its edge | Renovated since 2017; Cathedral Pkwy-110 St and others |

- **The solid panel faces you as you go down.** It closes the end over the low part of the stair, where there is headroom
  under the sidewalk. The opening is therefore shorter than the stair (`openingOf`): it ends where a person clears the slab.
- **Nothing stands in the way in.** `web/test/stairs.test.js` drops a plumb line on every part of the opening of every type.
- `library/entrances.json` `shown` lists the stops whose photo shows another type than the usual one. The MTA's entrance
  data has no such field, so every stop not listed is an assumption. 23 St (F M) was renovated but kept its green railing.
- The globe's colour is estimated: the record has no booth hours.

Seen but not drawn: the 1904 cast-iron kiosk (Astor Pl has a replica), entrances inside buildings, glass elevator houses,
the roofed stairs of elevated stations, neon and other one-off signs.

## Wall art

| | Framed | Long |
|---|---|---|
| Advertising | `two_sheet` 46 × 60 in, `one_sheet` 30 × 46 in, `lightbox` | `poster_row`, `wall_wrap` |
| Art | `mosaic_panel` | `mosaic_frieze`, `enamel_mural` (the Times Square Mural is 6 × 53 ft) |

- Every picture is our own, with made-up goods. Real murals are in copyright, so they are neither copied nor kept as photos;
  these types are checked against published sizes only.
- **Which piece hangs where is estimated** (`station/place.js` `hang`). About half of the walls over 30 ft get one long
  piece, cut to the wall. The rest get framed ones, mostly one kind to a wall, never the same picture twice in a row.
- To place a real artwork, a station's layout names it under `art`, as Fulton St does the Marine Grill murals.

## Open question: the rest of the street

At street level we draw the blocks, the entrances and nothing else, so it looks empty. Not decided, and not drawn: buildings,
curbs and crossings, trees, lamps, vents and gratings, street names on corners. To settle first: how much of the street
serves a map of what is under it, and which open data (building footprints, street trees, curbs) is worth its weight.
