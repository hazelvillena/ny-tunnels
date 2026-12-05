# Requirements

## v1 (Phases 0.5-4)
| ID | Requirement | Phase |
| --- | --- | --- |
| LOOK-01 | Approved style frame of the Fulton St 4/5 platform matching the reference's graphic qualities | 0.5 |
| LOOK-02 | Motion test: peel slider, camera zoom, one moving train | 0.5 |
| DATA-01 | Fetcher per Tier 1 source, runnable by one command and on a GitHub Actions schedule | 1 |
| DATA-02 | `data/sources.yaml` entry (url, publisher, license, accessed, checksum, use) for every source | 1 |
| DATA-03 | Conflated station record for >=95% of stations (GTFS, MTA ID, OSM, Wikipedia) | 1 |
| DATA-04 | Wikipedia "Station layout" scraper producing a level stack per station | 1 |
| DATA-05 | PATH GTFS + stations ingested | 1 |
| DEPTH-01 | Every track point has depth and a +/- band | 2 |
| DEPTH-02 | USGS bedrock surface used to bound cut-and-cover vs rock-tunnel rules | 2 |
| DEPTH-03 | Held-out documented depths fall inside predicted bands | 2 |
| VIEW-01 | Orthographic isometric viewer, city view with x-ray ground and depth exaggeration | 3 |
| VIEW-02 | Truth mode drawing the four provenance classes distinctly; click-to-source cards | 3 |
| VIEW-03 | "What's under me" address/location entry with layer peel slider | 3 |
| VIEW-04 | Live trains from GTFS-realtime | 3 |
| VIEW-05 | Architectural drawing conventions: north arrow, scale bar, depth ruler, callouts | 3 |
| HERO-01 | Fulton/WTC/Oculus complex modeled at room level with provenance on every element | 4 |
| HERO-02 | Cut earth block with USGS rock line around the complex | 4 |
| UX-01 | 5-person usability test after Phases 0.5, 3 and 4 (3 tasks), issues fixed | 0.5, 3, 4 |

## v1.1
| ID | Requirement | Phase |
| --- | --- | --- |
| KIT-01 | Station kit of parts generates every station at complex level | 5 |

## v2+
- LAYER: LIRR/Amtrak tunnels, water tunnels, abandoned stations (Phase 6)
- EXPLORE: room-level walk mode, lore, journal (Phase 7)
- PLAY: anonymous zone presence, emotes: shoulder-check, yell, toss trash, wave, sit (Phase 8)
