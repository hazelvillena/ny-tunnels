# The poster

Any station as a 24 × 36 in sheet: its floors lifted apart, close-ups in bubbles, on the app's crosshair paper. One kit
draws them all. A station's own file (`web/src/poster/<id>.json`) holds only what an eye chose for it.

## Making one

From `web/`, with the app built and served (`npm run build && npx vite preview --port 4173`):

1. **Is it ready?** `lacks()` says what a station still needs: three floors or more, a stair to every platform, and most
   halls and stairs placed from a real plan. Today only Grand Central passes; Union Sq lacks its stairs; 19 more have the
   floors but no plan.
2. **See the views.** `node tools/poster.mjs <id> --proof --out dir` writes a page of every view tried for each bubble.
3. **Pick.** Put the best in the station's file: `"bubbles": [{"id": "hall", "views": [[[u, v, z], turn], ...]}]`. Give two
   to five spots each: every sheet uses the one with room beside it. `"drop": true` leaves a bubble out. Floors can be
   renamed (`floors`) and a composition fixed (`angles`). With no file, the numbers pick.
4. **Draw.** `--close` draws the close-ups once for every sheet; then the same with
   `--dpr 2 --pdf` makes **two versions**, never fewer: a side whose sheet has a `FAULT` gives way to the next of five, and
   a run that ends with fewer than two that pass fails. `--angle crossing` redraws one. `--lay` lays a sheet out again from what was drawn, without drawing.
5. **Check.** Each sheet is measured as it is laid out (`faults()`); any `FAULT` line must be gone.
6. **Judge.** Four fresh judges (`web/evals/jury.md`) see each sheet with a copy that has faults planted in it. Each scores
   their seat, beauty, craft and words, 1 to 5. A sheet passes when none is under 4 and all caught the planted faults. A
   fault that would repeat is fixed in the rule, then judged again. The owner's eye has the last word.

## The parts

| Part | Where | Rule |
| --- | --- | --- |
| Sides | `layout.js` ANGLES | Crossing and spine, with three in reserve: the same for every station, measured from its platforms. None looks straight along them, no two are near alike. |
| Floors | `floorsOf`, `arrange` | Each platform level is a floor; so is all between two. They part straight up, in true order, until each shows 70% of itself. A stair rides with the floor at its foot. |
| Dashes | `guidesOf`, `dashes` | From a stair's head to the floor it reaches, only where both ends land on something drawn. Side by side, one speaks for all. None to the street, which is not drawn. |
| Bubbles | `poster.mjs` closeUps, VIEW | The gates, a platform of each line, the longest climb, a street stair on its piece of sidewalk. A low eye, close in, under the floor above. A platform is seen where there is most room between stairs, a street stair with nothing under the hall it reaches, and a stair leans in its lens as on the sheet. Nothing hangs from a ceiling that is not drawn, and no stair shows only its underside. |
| Wedge | `wedgeOf` | A thin pair of lines from the spot to the bubble's edges, as on the city map. It goes round every floor but its own, and so does a tunnel's name (SHUN). |
| People | `crowdOf`, `peopled` | In the halls, thickest by stairs and gates; in twos and threes where a bubble looks; on the stairs. For scale, not a count. One of each kind dealt in turn, clear of the gates and platform edges, nobody on wheels on a stair. |
| Tracks | `poster.mjs` apart | A short way past the platforms, in their line's colour, cut square, naming the next stop. One that serves no platform here, or runs on past the last stop, is left out. |
| Placing | `place`, `layOut` | Title, bubbles as big as fit, names. A bubble may cover a track running off, never the station. A name with no room near its place is left off. |
| Landscape | `"wide": true` on a side in the station's file | For a station wider than a tall page from that side. It is laid out in a run of its own, 36 × 24 in. |
| Tunnels | `leaveBy` | Named for the next stop. Where four tracks run side by side the local is named on the outer pair, the express on the inner. |
| Names | `tagOf`, `ledger` | A name's line starts level with its first line, by its last letter, and is short. It lands on open floor, in the broad part of a hall, never on a wall, stair, elevator or train roof, and pays to cross one. Every floor and hall has a name, a platform's in its bubble when it has one, never twice; a platform off the sheet is named where its hall leaves. |
| Words | `sayOf`, `climbOf`, `linksOf` | Plain and factual: a bubble's title names what is there, its note states one fact on record, printed nowhere else on the sheet. No slogans, no invitations. A hall says what it links. |
| Pen | `sheet.js` PEN, TYPE | Every weight, size and colour, once. Type and lines are vector; letters are measured, and no cross of the paper runs through a word. |

## The checks

`faults()` fails a sheet when a dash ends in the air, a bubble points at bare paper or at something hidden, is missing or is too small to read,
lines cross each other or run through a caption, two things overlap, a floor has no name, or a name's line
starts away from its words, is too long or points at bare paper. `test/poster.test.js` plants each fault to prove it is
seen, and checks floors and dashes on every station.
