// How often the drawing is redrawn, and how sharply. A device that keeps up always gets the full drawing: sharpness only
// gives way, a step at a time, when frames run late, and comes back if giving it up did not help. At rest (no pan, zoom
// or walk) trains and people move at half the rate, which reads the same and halves the work and the heat.
export const RATE = { moving: 60, rest: 30 }; // frames a second, at most
const LATE = 26, SAMPLE = 40, HELPED = 0.85;  // ms a frame; frames a judgement rests on; a step must cut the time to this much of it

// `steps`: how many levels of sharpness there are; `apply(level)` sets one, 0 the sharpest
export function createPace({ steps, apply }) {
  let level = 0, drawn = -1e9, last = 0, before = false, settled = false, start = null;
  const took = [];
  function judge() {
    const ms = took.sort((a, b) => a - b)[SAMPLE >> 1]; took.length = 0;
    if (ms <= LATE) { start = null; return; }
    start ??= { level, ms };
    if (level < steps - 1) { apply(++level); return; }
    // as low as it goes: keep that only if it bought something
    if (ms > start.ms * HELPED && start.level < level) apply(level = start.level);
    settled = true;
  }
  return {
    get level() { return level; },
    // true when this screen refresh should be drawn; `now` in ms
    due(now, moving) {
      if (before && !settled) { took.push(now - last); if (took.length === SAMPLE) judge(); }
      last = now;
      const gap = 1000 / (moving ? RATE.moving : RATE.rest);
      return (before = now - drawn > gap - 4) && (drawn = now, true); // 4 ms: a refresh a hair early still counts
    },
    // a new station compiles and uploads for a moment: its first frames say nothing about the device
    fresh() { took.length = 0; },
  };
}
