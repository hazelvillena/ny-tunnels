# The device judge

One judge, apart from the drawing jury (`../jury.md`) and the journey judge. It asks of a phone and of a desktop: does this
device give its owner the whole experience?

**The rule it serves** (Hazel, Dec 31, 2026): keep the original quality wherever a device can carry it, and adapt only where
it can't, so nobody misses the experience of finding their way. A phone is moved through differently; it is its own craft.
So a fix that buys speed with quality on a device that did not need it scores worse, not better.

**Five questions**, 1 to 5 each, phone and desktop scored apart: 1 broken, 2 weak, 3 fair, 4 good, 5 excellent. A device
passes with nothing under 4. A score is the lowest reading under it, never an average.

| Question | Read from |
|---|---|
| Opens fast | time to the city and to a station, the longest freeze, megabytes |
| Moves smoothly | refreshes that come late in the worst gesture: slide, zoom, turn, cut, section, walk |
| Keeps the drawing | how many of the screen's own pixels are drawn, at the softest moment |
| Goes easy on the device | cost of one drawing, orders to the graphics chip, memory, what a visit leaves behind |
| Looks clean | the eye, below |

**Where a number may come from.** Speed only from a real device: `device.html`, opened on it. Its own graphics chip is
named on the result. A phone-sized window on a computer is not a phone. `run.mjs` reads what does not depend on speed
(downloads, orders, triangles, memory) anywhere. What was not measured is left blank, never guessed.

**Looks clean.** Look at each picture at the size it is seen, then at its full pixels. Say the score; the place in the
picture; the fault. 1: something covers what you came to see, or cannot be read. 2: a fault you notice without looking for
it. 3: faults once you look. 4: none at normal size. 5: none at full pixels. Ask:
1. Edges and patterns: jagged or doubled lines, broken dashes, hatching that buzzes or thickens into grey.
2. Crowding: names over names, controls over the drawing's subject, more on a phone than a phone can hold.
3. Fingers: anything pressed is at least 44 px, reachable by a thumb.
4. The same drawing: beside the desktop's, has the phone lost a line, a colour or a word that matters?

**Before it counts**, it must catch planted faults: `web/test/device.test.js`, and `device.html?go&fault=slow` on the device.
