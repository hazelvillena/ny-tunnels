# Scaling up: adding stations

How to take the drawing from one complex to all 472 stations without hand work per station.
Decision: [ADR 0014](adr/0014-station-templates.md).

## Which path

| The station | Path |
|---|---|
| One stop | Template: draft, check, build |
| A transfer complex | One template station per stop, joined by passages (`pipeline/hub.py`, [ADR 0015](adr/0015-hubs.md)) |
| One stop whose published station plan was read | Template platforms, the plan's halls and stairs: `library/read/<stop id>.json` (`pipeline/read.py`) |
| A complex with mapped stairs or a published plan | Its real inside: `library/interiors/<open id>.json` (`pipeline/interior.py`, [ADR 0019](adr/0019-interiors.md)) |
| One no template takes, or that deserves art direction | Hand layout, like `pipeline/complexes/fulton.layout.json` |

`python3 pipeline/template.py <open id> <layout id>` says which: it stops with the reason when a station needs a hand layout.
The open id is the MTA complex id (`web/public/data/open/index.json`).

## Draft, check, build

1. **Draft.** `python3 pipeline/template.py 344 kingston-av-3` writes `pipeline/complexes/kingston-av-3.layout.json`.
   The families are island, side, express (two islands), local-express, island-side, one-side, islands (a terminal of many), stacked and stacked-side, below ground
   or elevated; the module docstring has the rules. `python3 pipeline/hub.py <open id>` prints a hub's draft.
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
5. **Audit.** `python3 pipeline/audit.py <id>` checks the drawing against its records: fare rows shut from wall to wall and
   between the street and the trains, every elevator and escalator the MTA lists by its code, every entrance, nothing in
   the way of a train. Without an id it lists the whole city, what to fix first on top; `data/audit.csv` has a row for each.
   `--keep` saves the counts in `data/audit.json`, and a test fails when a later change makes one worse.
6. **Look.** `node web/tools/golden.mjs --complex <id>` and open `web/golden-out/<id>/`. Approve with `--approve` once
   it reads right; commit the images with the change.

## In batches

The app takes drafts in reviewed batches, busiest stations first. `python3 pipeline/batch.py 20` drafts and builds the
next 20 by ridership that a template takes (layout ids are the name and routes, `astoria-ditmars-blvd-nw`), skipping
those already registered; `batch.py 611 610` drafts the complexes named, again if need be. Then lint, capture with `--complex` and the ids it prints, and look at every overview and
section before committing the batch. A rebuild keeps each complex in its place.

## All at once

`python3 pipeline/draft_all.py /tmp/drafts` drafts and builds every complex a template takes into a scratch registry
(nothing in the repo changes) and prints why the rest need a hand layout. Without station files it runs on the
rules alone, so it measures coverage, not correctness. Then
`cd web && NYT_COMPLEXES=/tmp/drafts npx vitest run test/detail.test.js test/geometry.test.js` runs every lint on all of
them. Every stop in the city is now drawn; the odd-shaped ones took a rule or a family of their own.

## Practices

- **Fix the rule, not the station.** A number that is right for one station belongs in `library/` (typology dims,
  standards) or in a rule in `pipeline/rules.py` with its source; never in the builder or a layout.
- **Say how it is known.** Everything a template places is `estimated` unless a record gives it; entrances are `sourced`,
  stop positions and OSM outlines `derived`. The drawing shows the difference (the How we know layer).
- **Prefer records to rules, rules to guesses.** Depths: documented, then summed escalator and elevator rises, then the laser survey (`library/heights.json`), then the
  estimate. Lengths: OSM outlines; a disagreement with Wikipedia is printed as `lint`, not hidden.
- **A deep station is deep because of a hill.** Its street and its far entrance lie at different heights: read the ground at both
  (`pipeline/hills.py`), climb the passage between them as a ramp, and draw the hill as solid earth in
  the section through it, never in the whole view, where the street and what stands on it are lifted off. Its house is drawn only where a source
  describes one (`library/entrances.json` `house`).
- **Mapped stairs give places, not depths.** Tried on Columbus Circle, Times Sq, Atlantic Av, Delancey St, Metropolitan Av
  and Jackson Hts: heights read from the length of OpenStreetMap's stairs put the J M Z under the F and the 1 beside the A,
  under one flat hall. Those complexes keep their template until a plan or record gives each level its height.
- **A published depth can be wrong.** Check it against the ground at every entrance: 190 St's station
  plan reads 205 ft by its elevations, but the same sheet has the passage climb from Bennett Avenue to the hall, which
  only the published 140 ft allows.
- **One check per lesson.** When a bug is found by eye, add the lint that would have caught it, so it holds for every
  station after.
- **Keep it fresh.** The weekly refresh ([data refresh](data-refresh.md)) re-runs the pipeline tests, so a changed OSM
  outline that breaks a pinned description stops the commit.

## Not yet true to life

How wide the slopes beside an open cut are (its walls are drawn upright, at the edge of the tracks); express tracks on their own level beneath a local station (77 St and 68 St on the 6: the
station file keeps the count right, the lower level is not drawn).

## The track network

Between stations the app draws the MTA's own track survey (`mta-track-lrs`, [data refresh](data-refresh.md)), joined to
each drawn track's open end (`web/src/station/approach.js`, [architecture](architecture.md)).
