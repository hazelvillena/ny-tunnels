# Scaling up: adding stations

How to take the drawing from one complex to all 472 stations without hand work per station.
Decision: [ADR 0014](adr/0014-station-templates.md).

## Which path

| The station | Path |
|---|---|
| One stop, one or two OpenStreetMap platform outlines | Template: draft, check, build |
| A transfer complex, more than two outlines, or a template draft that is wrong | Hand layout, like `pipeline/complexes/fulton.layout.json` |

`python3 pipeline/template.py <open id> <layout id>` says which: it stops with the reason when a station needs a hand layout.
The open id is the MTA complex id (`web/public/data/open/index.json`).

## Draft, check, build

1. **Draft.** `python3 pipeline/template.py 344 kingston-av-3` writes `pipeline/complexes/kingston-av-3.layout.json`.
   The families are island, side, express (two islands), stacked and elevated; the module docstring has the rules.
2. **Check against a description.** Read the station's Wikipedia article and write its station file,
   `library/stations/<id>.json`: the infobox's platforms (`1 island`, `2 side`, `2 island`, `2 island, stacked`, ...)
   and tracks, keyed by MTA station id, with the article in `library/sources.json`. With a station file the template
   follows it, and the build lints the drawing against it, so a sourced fact always beats a rule. Where the article says
   more that the draft can show (which level holds the fare control, where the entrances land), add a case to
   `pipeline/test_template.py`. A wrong draft means a template rule is wrong: fix the rule for every station, not the one
   layout.
3. **Build.** `python3 pipeline/build_complex.py <id> web/public/data/system.json web/public/data/complexes/<id>.json`.
   This adds the station to `complexes/index.json`, the registry the app and the tests read.
4. **Lint.** `cd web && npm test` runs every drawing lint on every registered complex: boxes, stair openings, true steps,
   no two stairs in one place, level boarding, closed rooms, reach from the street, no fitting through another, and a
   section along a platform that looks toward its trains.
5. **Look.** `node web/tools/golden.mjs --complex <id>` and open `web/golden-out/<id>/`. Approve with `--approve` once
   it reads right; commit the images with the change.

## In batches

The app takes drafts in reviewed batches, busiest stations first. `python3 pipeline/batch.py 20` drafts and builds the
next 20 by ridership that a template takes (layout ids are the name and routes, `astoria-ditmars-blvd-nw`), skipping
those already registered. Then lint, capture with `--complex` and the ids it prints, and look at every overview and
section before committing the batch. The first complex in `web/public/data/complexes/index.json` is the one the app
opens on (Fulton St); a rebuild keeps each complex in its place.

## All at once

`python3 pipeline/draft_all.py /tmp/drafts` drafts and builds every complex a template takes into a scratch registry
(nothing in the repo changes) and prints why the rest need a hand layout. Without station files it runs on the
rules alone, so it measures coverage, not correctness. Then
`cd web && NYT_COMPLEXES=/tmp/drafts npx vitest run test/detail.test.js test/geometry.test.js` runs every lint on all of
them. On Dec 7, 2026: 357 of 445 complexes draft, and all 357 pass every lint. The rest: 35 transfer complexes,
15 with three or more platform outlines, 14 whose OpenStreetMap outlines overlap or run wider than an island, 8 with no
stair entrance in the data, 7 deeper than 60 ft (escalators and elevators), 7 whose outline crosses the GTFS bearing,
1 shuttle and 1 with a platform no entrance reaches.

## Practices

- **Fix the rule, not the station.** A number that is right for one station belongs in `library/` (typology dims,
  standards) or in a rule in `pipeline/rules.py` with its source; never in the builder or a layout.
- **Say how it is known.** Everything a template places is `estimated` unless a record gives it; entrances are `sourced`,
  stop positions and OSM outlines `derived`. The drawing shows the difference (the How we know layer).
- **Prefer records to rules, rules to guesses.** Depths: documented, then summed escalator and elevator rises, then the
  estimate. Lengths: OSM outlines; a disagreement with Wikipedia is printed as `lint`, not hidden.
- **One check per lesson.** When a bug is found by eye, add the lint that would have caught it, so it holds for every
  station after.
- **Keep it fresh.** The weekly refresh ([data refresh](data-refresh.md)) re-runs the pipeline tests, so a changed OSM
  outline that breaks a pinned description stops the commit.

## Not yet templated

Transfer complexes; stations with elevator-only or easement entrances; three-outline stations; embankments and open cuts
(drawn as subways for now); express tracks on their own level beneath a local station (77 St and 68 St on the 6: the
station file keeps the count right, the lower level is not drawn).

## The track network

Between stations the app draws GTFS route lines, so a tunnel stops where the drawn complexes stop. OpenStreetMap maps
every subway track as its own way, with `tunnel`, `layer`, `level` and crossovers. Step 1: the weekly refresh fetches
them (`osm-subway-tracks`) and `pipeline/track_coverage.py` counts the OSM tracks across each station-file station's
platforms. Drawing from them starts only when `open/track-coverage.json` shows they match the station files.
