# Working on NY Tunnels

Standing rules for anyone (person or agent) changing this repo. The why is in `docs/`; start at `docs/README.md`.

## Rules

- **Nothing about a real object is hardcoded.** Sizes, spacings, colours and assignments live in `library/` (typology,
  cars, standards, sources) or come from a rule in `pipeline/rules.py` with its note. Code draws; data decides.
- **Every object says how it is known**: sourced, derived, estimated or artistic, with its refs.
- **Fix the rule, not the station.** A wrong draft means a template or rule is wrong for every station like it.
- **Sourced facts beat rules.** A drafted station joins the app with its station file (`library/stations/<id>.json`:
  platforms and tracks from its Wikipedia infobox), in reviewed batches, busiest first (`docs/scaling-up.md`).
- **One check per lesson.** A bug found by eye gets the lint that would have caught it, run on every complex.
- **Succinct and DRY.** Short docs, short code, one source of truth per fact. No filler.
- **Original art only.** No copied sprites, logos or station art; reference photos are linked, never traced.
- Don't delete files or add deploy or scheduled automation without the owner's OK.

## Commands

```sh
python3 pipeline/template.py <open id> <id>        # draft a simple station (docs/scaling-up.md)
python3 pipeline/build_complex.py <id> web/public/data/system.json web/public/data/complexes/<id>.json
python3 pipeline/batch.py 20                       # the next 20 busiest drafts, into the app's registry
python3 pipeline/interior.py 610                   # a complex drawn from its plan or mapped stairs: what it draws
python3 pipeline/station_files.py <pages.json>     # station files from Wikipedia infoboxes; --write to save
python3 pipeline/station_colors.py <pages.json>    # library/colors.json: each stop's real colours
python3 pipeline/build_record.py                   # data/record.json: what is on record for each stop (the network sheet)
python3 pipeline/audit.py                         # what is wrong with every drawing and what to fix first; <id> for one; --keep the counts
python3 pipeline/hills.py 190-st-a                 # the hill over a deep station's passage, from USGS ground heights
python3 pipeline/draft_all.py /tmp/drafts          # every station a template takes, into a scratch registry
python3 -m unittest discover -s pipeline && python3 pipeline/library.py
python3 pipeline/track_coverage.py                 # OSM tracks against the station files (after a refresh)
cd web && npm test                                 # NYT_COMPLEXES=/tmp/drafts to lint the scratch registry
cd web && node evals/run.mjs                       # every drawing against every check, in a minute; --quick the 12 reference ones; then the jury (evals/jury.md)
cd web && node evals/journeys.mjs --on phone       # a thumb's (or --on desk) way through the levels, every move checked; then the judges (evals/journeys.md)
cd web && npm run build && npx vite preview --port 4173 & node tools/golden.mjs   # --complex <ids>; --approve to accept
cd web && node evals/device/run.mjs                # the device judge (evals/device/jury.md); on a real phone or computer open /device.html
cd web && node evals/device/same.mjs               # what render/spare.js leaves out and still.js joins looks the same
cd web && node tools/plates.mjs                    # a picture of each new station for the Library; --all to redraw
cd web && node tools/peek.mjs                      # the look inside each station the map's lenses show; --all to redraw
cd web && node tools/piece.mjs 49-st-nrw           # where to cut a station's illustration out: an entry for library/illustrations.json
cd web && node tools/illustrate.mjs                # the Library's illustrations: add a station there first; --check measures them all
cd web && node tools/welcome.mjs                 # the welcome card's three drawings, from `welcome` in library/illustrations.json
cd web && node tools/zoom.mjs                      # zooming in never ends on blank paper
cd web && node tools/levels.mjs                    # the levels column never leads to nothing, every station; --part 1/3
cd web && node tools/layout.mjs                    # no control overlaps another, every drawing and screen size
```

Rebuild a complex after any layout, library or typology edit. Approve golden images in the same commit as the change
that moved them.

## Git

`git pull --rebase` before every push (other sessions push to main). `git restore pipeline/__pycache__` before
committing (the .pyc files are still tracked).
