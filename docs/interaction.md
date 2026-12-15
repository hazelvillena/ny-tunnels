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

The map stays quiet: borough names, full-colour lines and a red ring on the complex the page draws (Fulton St unless the address names another). Any other drawn station's card, on the map or in Network, has Open the drawing. Hover (or focus, or a first tap on phones) opens a preview card after 120 ms: a drawing, the route bullets, stations, depth and a Go down button. The card stays while the pointer is on it and closes 260 ms after you leave. Clicking the ring or the button flies you down.

Long moves fly like a map (van Wijk and Nuij's zoom-pan path, as in d3.interpolateZoom): out a little, across, then in, so you never lose your place. The land veil fades as you sink toward the complex.

## Four drawings

| Drawing | Shows | Use |
|---|---|---|
| Axon | The whole complex | Orient, click anything |
| Section | A cut through the ground, with soil, rock and depth ruler | See how deep |
| Plan | One level from above | Pick a level on the depth strip |
| Walk | You, inside | WASD or tap |

A vertical cut slider, on screen in every drawing, clips the model at any height from the top of the drawing (the street, or an elevated station's canopy) to the deepest tunnel, settling on platform levels. Depths read as plain feet and heights above the street with a plus ("25 ft", "+30 ft") on the slider, the depth strip and the section. The depth strip shows the cut as a red dashed line. Zoom in on the Axon without setting a cut and it cuts for you, just above the station at the centre of the screen; zoom back out and the cut lifts. Moving the slider yourself turns this off until you zoom far out. In the Axon the street is drawn as dashed lines, so it never hides the stations. Axon, Plan and Walk cut in place; Section already is a cut (a vertical one), so moving the slider there takes you to the Axon at that height.

Zoom into the paper between stations and a button offers the way back to the station.

Click anything (a person too) to outline it in red and open its card: facts, sources, and actions (walk here, cut a section, plan this level). The card is a callout beside what you clicked, its pointer on it, and follows it as the view or the person moves; on a phone it is a sheet at the bottom that moves to the top when it would cover it. A short tour runs on first visit; each step sits beside the control it explains.

Section offers the streets that cross the station; a station with none (most drafts) gets a cut along its longest platform and one across the line.

Click a person (in any view, walking too) for their card: the station's riders over 12 months (MTA), how many people the room holds at 9 sq ft each (1920 standard), and the lines they wait for. Who they are and where they stand is artistic. People are drawn at true size whatever the zoom, so they scale smoothly; their pixels stay crisp, and when they get too small to read they dissolve in an ordered dither rather than pop.

## Panels per drawing

Network, Trains and Sources open as a large modal over the drawing (a native dialog: Esc, a click outside or × closes it), so you never lose your place.

Depth strip in Axon, Plan and Walk. Minimap in Walk only. Title block in Axon and Plan. Labels never sit under a panel. On phones the drawing bar moves to the bottom and side panels hide.

## Walking

- WASD/arrows are screen-relative. Shift runs.
- You walk on rooms only. Platform edges are walls. Stairs and escalators change level.
- Passages connect stations, so you can walk from the 4/5 to the A/C without leaving the drawing.
- Click or tap to walk somewhere (pathfinding).

## Seeing inside

- The street lid fades when you go below.
- Levels above you fade to outline.
- Walls facing the camera are cut low, like a plan section.

## Fog of war

Rooms you visit are known. Rooms next to them are glimpsed. The rest stay faint. Stored only in your browser.

## Reading

Hover shows a tooltip and re-inks the part under the pointer in red, so you know what a click will pick. Click for the source card. **How we know** (T) is a layer over the model: every part takes a colour wash by its truth class (sourced, derived, estimated, artistic), estimates also dash and atmosphere steps back. Its legend works both ways: pick a class to find every part known that way while the rest mutes, and pick or hover a part to see its class lit in the legend. The depth strip shows every platform level and where you are.

## Screen layout

Controls keep to fixed places and never overlap: sheets top left, view bar top centre, layers top right with their stack (emotes, ride, legend) docked left of the nav buttons, cut slider left. `node web/tools/layout.mjs` checks every drawing, with the layer off and on, at desktop, laptop, two narrow windows, tablet and phone.

## Turning and zooming

Buttons on the right: zoom in, zoom out, turn left, turn right, fit. Axon, Plan and Walk turn in 90° steps. Section can't turn because it looks square-on at the cut; the turn buttons grey out and say so, and you change the view by picking another cut line.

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

Phone: tap to walk, pinch to zoom, three fingers to turn. Reduced motion turns off camera flights and the pin pulse.
