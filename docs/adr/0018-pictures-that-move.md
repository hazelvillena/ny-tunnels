# 18. On a phone, the picture moves while the next is drawn

Date: 2026-12-27 · Status: accepted

## Context
A big station is about 2,000 draw calls over four passes. On a phone every step of a finger redrew all of it, so dragging
and pinching were choppy (ADR 0016 only made the drawing less sharp, which does not cut draw calls).

## Decision
The view is orthographic, so a drawing slid or scaled is the same drawing slid or scaled. On touch screens
(`render/glide.js`) a picture is drawn a little larger than the screen; each refresh shows the last one where the fingers
have put it, and the next is drawn one pass at a time in between. Turning and walking, where that does not hold, draw in full.
At rest trains and people move as before; a map nobody touches is redrawn a few times a second. The white inside of a cut
solid (poché) is drawn only while something is cut, on every device.

## Consequences
- Script time for a step on Fulton St fell from 22 ms to 2 ms, and draw calls from 2,079 to 1 (Dec 27, 2026, software
  rendering at an iPhone 16's size; not measured on a real phone).
- Trains and people update a few times a second while a finger moves the drawing.
- Phones draw at up to 2.5 px per css px instead of 2.
