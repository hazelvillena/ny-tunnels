# Portfolio kit

The boards and loops on the portfolio's project page, drawn from the live model and data. Re-run it after the drawing
changes and every picture, count and station name updates; nothing is retouched by hand.

```sh
cd web && npm run build && npx vite preview --port 4173 &
cd web && npm run portfolio                                  # everything, into web/kit-out/ (about 5 minutes)
npm run portfolio -- --only hero,section                     # just these
npm run portfolio -- --to ../../hazel-site/src/assets/projects/ny-tunnels   # and copy them to the site
```

Then in the site, `npm run media -- ny-tunnels` and `npm run check -- --drafts`.

Needs Playwright (`npm i -g playwright`, then set `NODE_PATH` to `npm root -g`), ffmpeg and a network connection for
the board fonts.

| File | Shows |
|---|---|
| `cover.mp4` | The cut sinking through Fulton St (1200 × 900, seamless loop) |
| `hero` | The whole Fulton St and World Trade Center complex (16:9, the page's cover) |
| `idea` | The mind map, drawn as a transit map: why, data, system, views, explore, next |
| `city` | Every route and stop, seen from the air |
| `section` | A slice under William St |
| `depth` | Every stop whose depth comes from a record |
| `trace` | One depth followed from the MTA record to the drawing |
| `levels` | Fulton St pulled apart, level by level |
| `views` | Axon, section, plan, walk |
| `sources` | The How we know layer, with live counts |
| `parts` | The kit of parts, from the reference sheet |
| `walk.mp4` | Walking the uptown 4/5 platform (1440 × 900) |
| `stations` | Every template-drafted station, and how many are left |

## The format

- One board, one idea: mark, a headline of six words or so, one line under it, one drawing. 1440 × 900 at 2x.
- Ground `#f6f6f4`, the same as the portfolio's other software boards. Boards about ideas and data go on ink (`dark`).
- Instrument Sans for type. Colour comes only from the drawing and the MTA's lines.
- Numbers are read from the data, never typed. Estimates are called estimates.

## Add a board

Add an entry to `BOARDS` in `web/tools/portfolio/boards.mjs`: a `title`, a `sub`, `plates` (a camera shot of a station
or the map) and the `html` around them. `look(at(u, v, z), dir(1, 1, 1), span)` aims the camera in station feet. Then run
`--only <id>`. A loop goes in `LOOPS`, with a `setup` and a `frame`.
