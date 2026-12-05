# NY Tunnels

## Vision
One continuous, depth-true isometric model of everything under New York City, drawn in an inked cutaway
illustration style (see `research/reference/style-reference-01.png`). Every element states whether it comes
from a public record or from our own estimate. Later it becomes an explorable, lightly social space.

## Core value
Beautiful, intuitive and informational at once: it reads like an architectural drawing, feels like an
illustration, and is honest about what is known versus reconstructed.

## Users
- Curious New Yorkers: "what's under me?"
- Architects, designers, urbanists: how stations stack, how the city is built below grade.
- Later: explorers and players (dungeon-like wandering, anonymous presence).

## Constraints
- Public records only. No restricted infrastructure data (NYC 3DUnderground is out of scope).
- Security: public-record level of detail; no utility geometry; vents, exits and track access schematic only.
- Safety: exploration is virtual; nothing rewards entering real track areas; presence blurred to zone level.
- Licensing: published dataset under ODbL (we use OpenStreetMap). Wikipedia facts with attribution (CC BY-SA).
  Vanshnookenraggen and Candy Chan work = visual reference only unless permission is given.

## Key decisions (2026-12-05)
| Decision | Choice |
| --- | --- |
| Hero complex | Fulton St / WTC / Oculus |
| v1 scope | City x-ray view + Fulton hero (Phases 1-4); all stations = v1.1 (Phase 5) |
| Layers in v1 | Subway + PATH (incl. Hudson tubes) |
| Dataset license | ODbL |
| Where scrapers run | Scheduled GitHub Actions job in this repo |
| Look development | Claude builds style frames in code, Hazel art-directs |
| Visual style | Inked black outlines, flat fills, white cut-wall caps, tile grids, lived-in detail |

## Provenance model
Every feature carries `provenance: {class, sources[], confidence, z_range_ft?, note}` where class is one of:
- `sourced`: taken directly from a public record
- `derived`: computed from sourced data by a named rule
- `estimated`: informed guess with recorded reasoning (+ uncertainty band on depths)
- `artistic`: atmosphere only, not a claim about reality

Sources live in `data/sources.yaml`; estimation rules live in `pipeline/rules/`, each with a rationale.

Full plan doc: https://claude.ai/artifact/AxKjDvsmMw6Xa9dLQ4caiP
