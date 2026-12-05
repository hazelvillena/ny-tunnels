# Interaction

The experience has to work three ways at once: as an **infographic** (read it at a glance), as a **place** (walk through it), and as a **drawing to study** (zoom in on true details). Every interaction choice below serves one of those.

## Three scales, one camera

| Scale | What you see | How you move | What it answers |
|---|---|---|---|
| City | All lines at exaggerated depth, discovered vs. undiscovered stations | Drag to pan, scroll/pinch to zoom, click a station | Where am I? What's drawn? |
| Complex | A whole station complex (e.g. Fulton/WTC) with every level, passage and entrance | Same, plus double-click a room to drop in | How do these stations connect? |
| Room | One platform or passage at true depth, people, trains, tiles | WASD / arrows / joystick; the camera follows you | What is it like down here? |

Zoom is continuous. Depth exaggeration eases from ×15 at city scale to ×1 at room scale (`exagFor(span)`), so true depth is always what you see up close. A breadcrumb in the top bar (`NYC › Fulton/WTC › 4/5 northbound platform`) always shows where you are and jumps back up.

## Walking (WASD)

- **Screen-relative.** W moves "up the screen" (away from the viewer along the iso diagonal), S toward the viewer, A/D left/right on screen. Arrows do the same. Shift runs. This is what people expect from iso games; world-relative keys feel broken after rotating.
- **Walkable mesh, not free space.** You can only stand on rooms (platforms, mezzanines, passages, stairs). The edge of a platform is a wall unless a train is berthed with doors open, then it is a door into the car. You slide along walls instead of stopping dead.
- **Links change level.** Walking onto a stair, escalator or ramp moves you between levels along its slope. Elevators are entered with Space and show a short ride. Turnstiles are passable both ways (we're not judging).
- **Passages connect stations.** The Dey St passage, the Fulton Center concourse and the WTC/Oculus connection are just more rooms, so you can walk from the 4/5 to the PATH without leaving the drawing.
- **Click to move.** Clicking a reachable spot pathfinds there (A* over the nav mesh portals). This is the default on touch screens, with a virtual joystick as an option.
- **Smooth by construction.** Movement runs on a fixed 60 Hz tick with acceleration and friction; rendering interpolates between ticks. The camera follows with a critically damped spring and its near/far planes track the zoom (ADR 0006), which removes the vibration seen in the first prototype.

## Seeing inside: automatic cutaways

You should never lose the player behind a ceiling or the street.

- The **street lid** peels away automatically as you zoom in and is fully gone at room scale. The manual peel slider stays for drawing-study mode.
- **Levels above you fade to outline.** When you are on the A/C platform (third level down), the J/Z and Lex levels above draw only their ink outlines, like a dashed overhead line in a plan.
- **Near walls drop** (Sims-style) on the camera side of the room you are in.

## Fog of war (discovery)

- Rooms you have stood in are **discovered** and draw fully. Rooms you can see through a doorway are **glimpsed** (outline + tone). Everything else in a drawn complex is **unknown** (faint dashed outline).
- On the city map, stations have three states: *not yet drawn* (grey ring), *drawn* (filled), *visited by you* (filled + your colour tick).
- Discovery is stored only in your browser (localStorage). Nothing is sent anywhere.

## Reading the drawing

- **Hover** highlights an object and its room, and shows a one-line label.
- **Click / Space** opens the card: what it is, its depth, opened year, and the source with its provenance class.
- **Truth mode (T)** dashes everything estimated and fades everything artistic, and the legend shows counts for each class.
- **Callouts** appear progressively: at complex scale only room names; at room scale tile motifs, plaques, car class, platform width.
- **Depth ruler** follows the player and shows feet below street for the current floor.

## Controls

| Key | Action |
|---|---|
| W A S D / arrows | Walk (screen-relative) |
| Shift | Run |
| Space / E | Interact (card, elevator, board train) |
| Q / R | Rotate view 90° left / right (iso snap) |
| + / − or wheel | Zoom |
| M | Back to city map |
| T | Truth mode |
| L | Labels on/off |
| Y | Yell |
| X | Toss trash |
| Esc | Close card / up one scale |
| ? | Show this table |

Every action is reachable by keyboard and by pointer. `prefers-reduced-motion` disables camera flights (cuts instead) and idle animations.

## Phone

Tap to move (pathfind). Pinch to zoom, two-finger drag to pan. A bottom sheet replaces the side card. The HUD collapses to one row: breadcrumb, map, truth, emote.
