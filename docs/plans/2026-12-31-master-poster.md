# Master poster: Grand Central, first stage

Design, approved Dec 31, 2026: https://claude.ai/artifact/WhSDFA4HLjW4xwRAkh76TJ. This stage ends with three plain grey
compositions for the owner to choose from.

**How.** The app's own station, posed from outside: `web/src/poster/` says which floor each thing belongs to and how far
that floor is lifted; `web/tools/poster.mjs` poses the open station and takes the picture. Shared drawing code
(`station`, `kit`, `render`, `complex.js`) belongs to the evals branch and is not changed here.

| File | Holds |
|---|---|
| `web/src/poster/grand-central.json` | Floors, and each arrangement: view, lifts, what is left out and why |
| `web/src/poster/layout.js` | `tierOf(poster, z)`, `liftOf(poster, arrangement, thing)`, `guidesOf(spec, poster, arrangement)` |
| `web/test/poster.test.js` | The rules below |
| `web/tools/poster.mjs` | `--arrangement <id>` `--out <dir>` `--grey` |

**Rules, each a test.**

- Every room falls on exactly one floor; a floor's things all move by one amount, straight up or down.
- Floors keep their true order, top to bottom.
- A stair rides with the floor at its foot, and a guide runs from its head to where it arrives, for every stair whose two ends part.
- Whatever is left out is listed with a reason.

**Steps.** 1 layout and tests. 2 tool. 3 three arrangements, looked at whole and at half size. 4 show the owner.
