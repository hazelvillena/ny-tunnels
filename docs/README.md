# NY Tunnels docs

How the project is put together, and why. Start with the overview, then read the area you are working on.

| Doc | What it covers |
|---|---|
| [architecture.md](architecture.md) | Module layout, data flow, the station spec, the frame loop |
| [interaction.md](interaction.md) | How you move and look around: scales, WASD, cutaways, fog of war, controls |
| [visual-language.md](visual-language.md) | Line weights, palette, tile motifs, entrances, cars, levels, drawing conventions |
| [data-and-provenance.md](data-and-provenance.md) | Every source, how it is ingested, and how truth vs. filled-in is tracked |
| [live-server.md](live-server.md) | Anonymous presence, emotes, privacy, and how the server scales |
| [adr/](adr/) | Architecture decision records, one decision per file |
| [plans/](plans/) | Step-by-step build plans |

The GSD project state (requirements, roadmap, phase status) lives in `.planning/`. These docs are the durable design; `.planning/` is the working log.
