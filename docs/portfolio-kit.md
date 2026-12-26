# Portfolio kit

The boards and loops on the portfolio's project page, drawn from the live model and data. Re-run it after the drawing
changes and every picture, depth and station name updates; nothing is retouched by hand.

```sh
cd web && npm run build && npx vite preview --port 4173 &
cd web && npm run portfolio                                  # everything, into web/kit-out/ (about 10 minutes)
npm run portfolio -- --only hero,section                     # just these
npm run portfolio -- --to ../../hazel-site/src/assets/projects/ny-tunnels   # and copy them to the site
```

Then in the site, `npm run media -- ny-tunnels` and `npm run check -- --drafts`.

Needs Playwright (`npm i -g playwright`, then set `NODE_PATH` to `npm root -g`), ffmpeg and a network connection for
the board fonts.

| File | Shows |
|---|---|
| `cover.mp4` | The cut sinking through Fulton St (seamless loop, the grid tile) |
| `hero` | The end of the uptown 4/5 platform (16:9, the page's cover) |
| `dive.mp4` | One continuous zoom, from the whole complex to a column on the uptown 4/5 platform |
| `zoom-1-city` … `zoom-8-column` | One isometric angle at eight scales, each with a true scale bar |
| `section` | A slice under William St, with feet below the street |
| `levels` | Fulton St pulled apart, level by level |
| `depths` | The whole network hung at its depth; solid where a record gives the depth |
| `made` | How a station gets made: streets, tracks and elevators, levels, drawing |
| `parts` | A dozen types from the kit of parts |
| `walk.mp4` | Walking the uptown 4/5 platform |
| `stations` | Every template-drafted station |

## The format

- Let the drawing speak: white ground, no headline, no frame.
- Words only where the drawing can't say it: a scale, a depth, a name. Small and grey.
- Everything isometric at the app's own angle, except the section.
- Colour comes only from the drawing and the MTA's lines.
- Numbers are read from the data, never typed. Estimates are marked as estimates.

## Add a board

Add an entry to `BOARDS` in `web/tools/portfolio/boards.mjs`: `plates` (a camera shot of a station
or the map) and the `html` over them. `look(at(u, v, z), dir(1, 1, 1), span)` aims the camera in station feet. Then run
`--only <id>`. A new zoom is one `zoom(...)` line. A loop goes in `LOOPS`, with a `setup` and a `frame`.
