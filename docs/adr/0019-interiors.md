# 0019: A complex whose inside is known is drawn from it

Date: Dec 28, 2026. Status: on trial (14 St-Union Sq and Grand Central-42 St).

**Context.** Templates give every station straight platforms and rooms square to them, and a hub's halls are estimated.
Big complexes come out small and wrong. For some, more is public: OpenStreetMap maps their stairs, and environmental
studies print their station plans (`library/plans.json`, `data/known.csv`).

**Decision.** `library/interiors/<open id>.json` switches a complex to `pipeline/interior.py`. It holds what was read off a
published plan, in the plan's own coordinates with how each sheet lies on the city; a complex with no plan has only
corrections there and is drawn from its mapped stairs. Facts are read and simplified, never traced. Where there is
no plan but an article describes the halls (14 St-Union Sq), `floor` and `gates` give them in a stop's own frame, laid round
the mapped stairs. The layout gains:

- `bend`: a station on a curve is laid out and walked straight, then warped along its spine (`pipeline/bend.py`,
  `web/src/station/warp.js`).
- `poly`, `run` + `turn`: halls of any outline, stairs at any angle (`web/src/core/shape.js`).
- `shared`: halls and street stairs every station of the complex walks, drawn by the open one.
- `fare` rows of a published plan with the ends the plan shows (`span`), and rows of railing alone.
- `mate`: another station's platforms and stairs, walked from here, drawn there. The whole complex can be walked.

**Consequences.** Heights come from the MTA's elevator rises. What a plan does not show is listed under `elsewhere` with the
reason. A plan is as old as its date: Grand Central's are 2013 and 2019, so later changes are missing until a source
shows them. The MTA's draft station pathways are for checking only: its terms do not let them be copied in.
