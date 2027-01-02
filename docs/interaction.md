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

A place to wander: the page opens on the city map. Only a drawn station's own link opens a station, and `#ride` the ride (`core/landing.js`); a page that lies over the drawing (`#library`) has the map behind it. A first visit adds a short caption, no tour; More has the tour.

The map (`#map`) shows borough names, full-colour lines and every station: a white dot is drawn inside, a grey one is not yet. Zoom in and stations get their names, the biggest interchanges first. Round lenses open over the busiest drawn stations on screen, each a look inside (`tools/peek.mjs`); press one to go in. More open as you zoom, pointing at a drawn station opens its own, and zooming right in on a drawn station takes you inside. A press on a dot opens its card. The flat 2D network stays at `#network`.

**You land** on the whole city and close in on its five busiest stations (MTA riders, last 12 months), each with a lens open, framed in whatever the controls leave free (`core/landing.js`). The first time, one card says what you can do in three of the app's own drawings (`tools/welcome.mjs`); any first move closes it for good (local storage `nyt-welcome`), and nothing else introduces itself after it.

**The whole network** (`#network`) is a survey sheet of what is on record. Three layers (layout, colors, depth) switch on and off; a stop's mark grows with how many of them it has, from an open dot to red crosshairs. The counts come from `data/record.json` (`pipeline/build_record.py`).

## Getting around

- **Find a station** (`/`): type a name, a street or a line ("42 st", "union sq", "fulton 4"). `data/find.js`.
- **Next stop**: signs at the ends of the tracks name the station they run to. Press one and the camera travels there over the city's tracks while the next drawing is made; the page never reloads, and Back works. Neighbours and headings come from the routes' own tracks (`data/lines.js`).
- **The levels** (left): depth, plan and cut in one column. Each level is a small plan at the drawing's own angle, with its lines and its depth. Slide the red knife down it, with a mouse or a finger, and the station opens at that depth; it settles on a level when you let go, slides to that level's nearest floor if none is in view, never cuts below the lowest floor (`tools/levels.mjs`), and its tab reads the feet below the street. Or press a level, or Page Up and Page Down. Press a spot on a plan to go to it. A yellow dot is where you look; while you walk, a yellow tab rides at your own depth. In Section a red line crosses every plan: drag it, hold ◂ ▸ or press `[` `]`, and the cut slides through the station. On a phone, Section has the same knife lying down (`ui/slice.js`).
- **The live sign**: under the station's name, a small lit board like a platform's countdown clock, sized to the window (`ui/monitor.js`). Line 1 is the next train; line 2 goes through the five after it (a phone shows line 1 only). It lists the platforms on screen, or the level you opened, so it follows you in. Its type is no taller than the buttons' round it. Only MTA real-time arrivals go on it: with the feed out of reach there is no sign. Press it for every train.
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

Click anything (a person too) to outline it in red and open its card: that thing itself, alone and live, whole or, when it is longer than a train car, a clean square piece of it, to turn by dragging (`render/item.js`), what it is, where, the next trains and a fact or two, then the actions (walk here, section, plan). Everything else, and how it is known, is under Details and sources. The card is a callout beside what you clicked, its pointer on it, and follows it as the view or the person moves; on a phone it is a sheet at the bottom that moves to the top when it would cover it. The quick tour, in More, has four steps; each step sits beside the control it explains.

Section is one flat cut looked at square on, by one rule (`src/nav/cut.js`): along the platforms, through the main room of the level you are on, never from wherever you were looking. You turn it or slide it; nothing else does. It offers the streets that cross the station; a station with none (most drafts) gets Along the line and Across the line.

Click a person (in any view, walking too) for their card: the station's riders over 12 months (MTA), how many people the room holds at 9 sq ft each (1920 standard), and the lines they wait for. Who they are and where they stand is artistic. People are drawn at true size whatever the zoom, so they scale smoothly; their pixels stay crisp, and when they get too small to read they dissolve in an ordered dither rather than pop.

## Panels per drawing

The Library and Sources open as a large modal over the drawing (a native dialog: Esc, a click outside or × closes it), so you never lose your place.

The Library is a sheet per kind of thing: Illustrations, Trains, Stations, New Yorkers, Parts. An illustration opens large, saves as a print with its name and lines, or takes you inside. What hangs there is `library/illustrations.json`; `tools/illustrate.mjs` draws it. One with a `piece` is lifted out whole and cut clean on four sides; nothing is saved of it that breaks a rule of `evals/picture.js`.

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

Hover shows a tooltip and re-inks the part under the pointer in red, so you know what a click will pick. Click for the source card. **How we know** (T) is a layer over the model: every part takes a colour wash by its truth class (sourced, derived, estimated, artistic), estimates also dash and atmosphere steps back. It works both ways: point at or press a class, or a part, and everything known that way is ringed while the rest fades.

## Screen layout: the rulebook

Who comes and what they need is in [direction](direction.md); this is where it goes. `node web/tools/layout.mjs` holds
every screen to it.

**Everywhere**

1. The drawing is the page. Controls keep to the edges, and nothing overlaps: not a panel, a menu, a caption or a first visit.
2. A control never moves or changes its meaning. Where you are is inked; press it again to see all of it.
3. What hangs from a control is exactly as wide as it, or lined up with its edge.
4. One thing opens at a time: a panel, a menu and a card close each other.
5. A thing you do has a button or a gesture. A key is only ever a shortcut.
6. More holds two short groups: what shows in the drawing (Names, How we know), and what it is about.
7. A hint shows for seven seconds after you change drawing, then goes.

| | Desktop (a pointer) | Phone (a thumb) |
|---|---|---|
| Where to go | Top right: City, Ride, Library, More | One bar at the bottom: City, Near me, Ride, Library |
| In a station | The four drawings, top centre | The same bar holds the four drawings; the way back is top left |
| Find a station | Top left, Near me beside it | Across the top, More beside it |
| Levels | A panel, left | One small control, right: the level you are on, one up, one down. Press it for the list, or slide: the row under your thumb opens. The platforms of the stations it joins are in the list: press one to change there |
| Street | The whole complex, the street lifted off | The platforms you are at, always from the side you first saw; under a raised station, the city's streets |
| A level | Framed whole | Come in on, close enough to see people, a long floor turned to run up the page |
| Lines of a hub, turn, live sign | On screen | In the station's sheet; under More; one line, only with live times |
| Section | The plans carry the cut | Close on the room of your level, marked in red; one bar to slide the cut, which never stops on bare ground and takes your level with it, and Turn |
| Zoom | Wheel, + and − (framing to framing) | Pinch, or two taps (framing to framing) |
| Turn | Buttons, right-drag | Two fingers, or one button |
| Read a part | Hover names it, a click opens a card beside it | A tap opens a sheet at the bottom |
| Keys | A short list, under More | None, and none are mentioned |
| Size | 36 px controls | 44 px or more, all within a thumb's reach but search and back |

A window narrower than 1,130 px moves the four drawings to the bottom; under 700 px, or a phone on its side, it is the phone's layout. A level stays open from one drawing to the next. Opening a station shows a card in the middle of the screen until it is drawn. `web/evals/journeys.mjs` makes these moves by touch and by mouse and checks each; [its judges](../web/evals/journeys.md) look at the rest.

A station with more than six next-stop signs, seen whole, shows only its stations' names; pick a level or a platform, or
zoom in, for its signs.

## Zooming

The map draws more as you come near (`render/ground.js`, `city.js` `bold`): boroughs, then parks, wide streets and
neighbourhoods, then every street; lines grow from a thread to a band and stops from a dot to a ring. Over a station the
ground opens and its drawing comes up through it, the lens closing onto the place it showed; the streets stay behind it,
faint. Zoom out and it closes again.

A wheel or a pinch goes anywhere, but nothing rests between the map and a station (`core/stops.js`): let go there and the
drawing finishes the move, in to the whole station or out to the map. + and −, their keys and a double tap go from one good
framing to the next: the city, a borough, a neighbourhood, a few stations, the whole station, a platform, the people on it.

Axon, Plan and Walk turn in 90° steps; right-drag, or two fingers, turn freely. Section can't turn because it looks
square-on at the cut; you change the view by picking another cut line.

## Keys (desktop)

| Key | Action |
|---|---|
| / | Find a station |
| 1–4 | Axon, Section, Plan, Walk |
| Arrows (or WASD) | Walk; in other drawings, move the drawing |
| + / − | Closer, farther |
| Page Up / Down | Level above, below |
| Q / R | Turn |
| F | See all of it |
| M | City map |

Also there, and named only where they are used: Shift runs, `[` `]` move the section cut, T and L are How we know and Names.

Touch (`core/touch.js`): what you touch stays under your fingers, even if they start on a name, a lens or, for the second, a control. Let go while moving and it glides to a stop; if only paper is left, the nearest thing drawn slides back in. Two taps come closer (keep the second down and slide to zoom with one thumb), two fingers tapped step back, and two that clearly turn, turn the drawing. City to platform is one zoom, never a step back out: pinch (or scroll) in and the station appears where you are, its drawing made while your hand is off the map; press a bubble and one flight goes down to the platform it shows. Zoom out and you are back on the map. Reduced motion turns off camera flights and button motion.
