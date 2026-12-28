# Interaction

It should read like an infographic, move like a game and reward close study like a drawing.

## Scales

| Scale | See | Move |
|---|---|---|
| City | All lines, drawn vs. undrawn stations | Pan, zoom, click a station |
| Complex | Every level, passage and entrance | Zoom, click a room |
| Room | One platform at true depth | WASD or tap; camera follows |

Depth exaggeration eases from ×15 (city) to ×1 (room). A breadcrumb shows where you are.

## Landing

A place to wander: the page opens on the city map. Only a drawn station's own link opens a station, and `#ride` the ride (`core/landing.js`); a page that lies over the drawing (`#library`) has the map behind it. A first visit adds a short caption, no tour; `?` runs the tour.

The map (`#map`) shows borough names, full-colour lines and every station: a white dot is drawn inside, a grey one is not yet. Zoom in and stations get their names, the biggest interchanges first. Round lenses open over the busiest drawn stations on screen, each a look inside (`tools/peek.mjs`); press one to go in. More open as you zoom, pointing at a drawn station opens its own, and zooming right in on a drawn station takes you inside. A press on a dot opens its card. The flat 2D network stays at `#network`.

## Getting around

- **Find a station** (`/`): type a name, a street or a line ("42 st", "union sq", "fulton 4"). `data/find.js`.
- **Next stop**: signs at the ends of the tracks name the station they run to. Press one and the camera travels there over the city's tracks while the next drawing is made; the page never reloads, and Back works. Neighbours and headings come from the routes' own tracks (`data/lines.js`).
- **The levels** (left): depth and plan in one panel. The station as a stack of small plans at the drawing's own angle, each level with its platforms in their lines' colours, its bullets and its depth. Press a level, or Page Up and Page Down, to open the ground there; press a spot on a plan to go to it. A yellow dot is where you look, or where you stand. In Section a red line crosses every plan: drag it, hold ◂ ▸ or press `[` `]`, and the cut slides through the station. On a phone it folds to three buttons at the thumb: up, the level (press for the stack), down.
- **The station panel**: press the station's name for its next trains (live), next stops and exits, each one press away. An exit flies you to it and flags it. Exits come from the MTA's entrance records, named by street where the layout has streets (`data/exits.js`). On the map it says what the city drawing holds.
- **Near me**: asks for your position only when pressed. It shows you on the map, the drawing and the levels with a ring for how sure the phone is, and opens the station you are at. The position never leaves the page and is not stored.

Long moves fly like a map (van Wijk and Nuij's zoom-pan path, as in d3.interpolateZoom): out a little, across, then in, so you never lose your place. The land veil fades as you sink toward the complex.

## Ride

Pick a line and follow one of its trains, in real time, over the line's depth profile. `live/where.js` places every train the MTA reports: at the stop it was last seen at, or between two stops by its due times, so a place between stops is an estimate. Arrows, a train's bullet on the map or its disc on the profile change trains. The profile draws tunnels as a bore, viaducts on legs. A line at the top always says where the trains come from: live, with the feed's age, or, on yellow, **not live** (feed out of reach, or no trains listed for the line), when one simulated train runs instead and gets Pause and Speed. The W and Z, which the schedule file can leave out, run on the tracks of the lines they share.

Riders wait, board and step off by chance (`station/riders.js`): some trains take a crowd, some nobody, and whoever comes back down the stairs is someone else.

## Four drawings

| Drawing | Shows | Use |
|---|---|---|
| Axon | The whole complex | Orient, click anything |
| Section | A cut through the ground, with soil, rock and depth ruler | See how deep |
| Plan | One level from above | Pick a level on the lift |
| Walk | You, inside | WASD or tap |

Picking a level clips the model just above it. Depths read as plain feet and heights above the street with a plus ("25 ft", "+30 ft"). Zoom in on the Axon without setting a cut and it cuts for you, just above the station at the centre of the screen; zoom back out and the cut lifts. Picking a level yourself turns this off until you zoom far out. In the Axon the street is drawn as dashed lines, so it never hides the stations. Axon, Plan and Walk cut in place; Section already is a cut (a vertical one), so picking a level there looks at that depth.

Zoom into the paper between stations and a button offers the way back to the station.

Click anything (a person too) to outline it in red and open its card: what it is, where, the next trains and a fact or two, then the actions (walk here, section, plan). Everything else, and how it is known, is under Details and sources. The card is a callout beside what you clicked, its pointer on it, and follows it as the view or the person moves; on a phone it is a sheet at the bottom that moves to the top when it would cover it. `?` runs a short tour; each step sits beside the control it explains.

Section offers the streets that cross the station; a station with none (most drafts) gets a cut along its longest platform and one across the line.

Click a person (in any view, walking too) for their card: the station's riders over 12 months (MTA), how many people the room holds at 9 sq ft each (1920 standard), and the lines they wait for. Who they are and where they stand is artistic. People are drawn at true size whatever the zoom, so they scale smoothly; their pixels stay crisp, and when they get too small to read they dissolve in an ordered dither rather than pop.

## Panels per drawing

The Library and Sources open as a large modal over the drawing (a native dialog: Esc, a click outside or × closes it), so you never lose your place.

The Library is a sheet per kind of thing: Illustrations, Trains, Stations, New Yorkers, Parts. An illustration opens large, saves as a print with its name and lines, or takes you inside. What hangs there is `library/illustrations.json`; `tools/illustrate.mjs` draws it.

The levels are in every drawing. Labels never sit under a panel. Zooming in leans towards what is drawn, so it never ends on blank paper (`nav/steer.js`, `core/camera.js`; `tools/zoom.mjs` checks it).

## Walking

- WASD/arrows are screen-relative. Shift runs.
- You walk on rooms only. Platform edges are walls. Stairs and escalators change level.
- Passages connect stations, so you can walk from the 4/5 to the A/C without leaving the drawing.
- Click or tap to walk somewhere: the shortest way over the mesh (`nav/path.js`), at a walk, faster when it is far. Every
  platform in every drawing can be walked to (`test/nav.test.js`).
- Teleport here: from nearby you run all the way; from farther you land at the stair nearest the spot and take it. Your
  feet follow the drawn treads; on an escalator you stand and ride.
- A wave spreads over the floor where you click, and beats where you are going until you are there. You stand in a red ring.

## Seeing inside

- The street lid fades when you go below.
- Levels above you fade to outline.
- Walls facing the camera are cut low, like a plan section.

## Fog of war

Rooms you visit are known. Rooms next to them are glimpsed. The rest stay faint. Stored only in your browser.

## Reading

Hover shows a tooltip and re-inks the part under the pointer in red, so you know what a click will pick. Click for the source card. **How we know** (T) is a layer over the model: every part takes a colour wash by its truth class (sourced, derived, estimated, artistic), estimates also dash and atmosphere steps back. Its legend works both ways: pick a class to find every part known that way while the rest mutes, and pick or hover a part to see its class lit in the legend.

## Screen layout

The drawing is the page; controls keep to the edges and to fixed places, and only what you need now is on screen.

- **Desktop**: search and the station's name top left, the four drawings top centre, City map, Ride and More top right. More holds the library, sources, How we know, labels, the tour and keys. The lift is left, zoom and turn right, scale and north bottom right.
- **Phone**: one row on top (search on the map; in a station the way back, its name and More), the four drawings in one bar under your thumb, levels above it on one side and a turn on the other. The city and every station stand tall to fill the screen. Press the drawing you are in again to see all of it. Hints show once
- **Quiet by default**: a hint shows for seven seconds after you change drawing, then goes. A station with more than six next-stop signs, seen whole, shows only its stations' names; pick a level or a platform, or zoom in, for its signs.

`node web/tools/layout.mjs` checks every drawing, with the layer off and on, at desktop, laptop, two narrow windows, tablet and phone: nothing overlaps, and on a phone every control is at least 40 px tall.

## Turning and zooming

Buttons on the right: zoom in, zoom out, turn left, turn right, fit. Axon, Plan and Walk turn in 90° steps; right-drag, or two fingers, turn freely. Section can't turn because it looks square-on at the cut, so its turn buttons go; you change the view by picking another cut line. A phone has no zoom buttons: pinch, or double-tap a part.

## Controls

| Key | Action |
|---|---|
| 1–4 | Axon, Section, Plan, Walk |
| WASD / arrows | Walk (pan in other drawings) |
| Shift | Run |
| Q / R | Rotate 90° |
| + / − | Zoom |
| F | Fit the drawing |
| C | Shoulder-check |
| Y / X | Yell / toss trash |
| T / L | How we know (provenance layer) / labels |
| M | City map |
| ? | Help |

Touch (`core/touch.js`): what you touch stays under your fingers, even if they start on a name, a lens or, for the second, a control. Let go while moving and it glides to a stop; if only paper is left, the nearest thing drawn slides back in. Two taps come closer (keep the second down and slide to zoom with one thumb), two fingers tapped step back, and two that clearly turn, turn the drawing. City to platform is one zoom, never a step back out: pinch (or scroll) in and the station appears where you are, its drawing made while your hand is off the map; press a bubble and one flight goes down to the platform it shows. Zoom out and you are back on the map. Reduced motion turns off camera flights and button motion.
