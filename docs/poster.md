# The poster

Any station as a 24 × 36 in sheet: its floors lifted apart, real close-ups in bubbles, on the app's crosshair paper. One
template; a station's own file (`web/src/poster/<id>.json`) only names floors, picks close-ups or fixes a composition the
owner chose.

`cd web && node tools/poster.mjs <id> --out dir --dpr 2 --pdf` draws the three sheets; `--lay` lays them out again in
seconds from what was drawn.

## The rules

- **Three sides.** Crossing, cascade and spine: the same three angles, measured from the platforms (`layout.js` ANGLES).
- **Floors.** Each platform level is a floor, and so is all that lies between two of them. They part straight up, in their
  true order, until each shows at least 70% of itself. A stair rides with the floor at its foot; a red dash runs from its
  head to where it lands. The strip by the title gives the true depths.
- **Tracks** past the station wear their line's colour, as on the map, and name the next stop. A track that serves no
  platform here is left out.
- **Life.** A train stands at every platform. People fill the halls, thickest by stairs and gates: for scale, not a count.
- **Bubbles.** The gates, a platform of each line, the longest climb inside, a way in. Each is tried from four sides and
  keeps the fullest picture, looking in under the floor above.
- **Placing.** The title, then the bubbles as big as fit, then the names. A bubble may cover a track running off the sheet,
  never the station. No leader crosses another; a name with no room near its place is left off.
- **One pen.** Every weight, size and colour is in `sheet.js` (PEN, TYPE). Type and lines are vector.

## Which stations

`lacks()` says what a station still needs: three floors or more, a stair to every platform, and most halls and stairs placed
from a real plan. Today only Grand Central passes; Union Sq lacks its stairs, and 19 more have the floors but no plan.
