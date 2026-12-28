# 0014 Stations are drafted by template from open data

Accepted, 2026-12-07

**Context.** Fulton took weeks of hand layout. There are 472 stations, most of them one stop with one or two platforms,
and the open data (OpenStreetMap platform outlines and levels, MTA entrances and fare counts, GTFS stops and shapes,
escalator and elevator rises) already holds most of what a simple station's drawing needs.

**Decision.** `pipeline/template.py` drafts a layout by station family (island, side, express, stacked, elevated) from that data,
and marks everything it places without a record as estimated. Each station's platform and track counts come from its
Wikipedia infobox, kept in its station file, which the template follows and the build checks; richer descriptions are
pinned in `pipeline/test_template.py`. A wrong draft is fixed in the template rule, not in the layout. Stations join the
app in reviewed batches, busiest first. Every
drawing lint runs on every registered complex. Transfer complexes: one such station per stop ([0015](0015-hubs.md)).

**Consequence.** Adding a simple station is a command and a test case. The quality of all of them moves together, and a
new family or rule is the unit of work. Drafts are honest about what is guessed; the guesses (fare positions, mezzanine
sizes) are where hand review still pays.
