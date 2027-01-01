// How often the drawing is redrawn, and how sharply. A device that keeps up always gets the full drawing: sharpness only
// gives way, a step at a time, when frames run late. It comes back if giving it up did not help, and, at rest, once the
// device has kept up for a while. At rest (no pan, zoom or walk) trains and people move at half the rate, which reads the same and halves the work and the heat.
export const RATE = { moving: 60, rest: 30 }; // frames a second, at most
const LATE = 26, SAMPLE = 40, HELPED = 0.85;  // ms a frame; frames a judgement rests on; a step must cut the time to this much of it
const CALM = 4000, LONGEST = 120000; // ms on time, then at rest, before a step back up; each climb that proves too much doubles the wait, up to this

// `steps`: how many levels of sharpness there are; `apply(level)` sets one, 0 the sharpest
export function createPace({ steps, apply }) {
  let level = 0, drawn = -1e9, last = 0, before = false, settled = false, start = null, lateAt = 0, wait = CALM, climbed = false;
  const took = [];
  function judge(now) {
    const ms = took.sort((a, b) => a - b)[SAMPLE >> 1]; took.length = 0;
    if (ms <= LATE) { start = null; return; }
    lateAt = now; if (climbed) { wait = Math.min(wait * 2, LONGEST); climbed = false; }
    start ??= { level, ms };
    if (level < steps - 1) apply(++level);
    // as low as it goes: keep that only if it bought something
    else if (ms > start.ms * HELPED && start.level < level) { apply(level = 0); settled = true; }
  }
  return {
    get level() { return level; },
    // true when this screen refresh should be drawn; `now` in ms. `judged`: does this one say anything about the device?
    due(now, moving, judged = true) {
      if (!judged) took.length = 0;
      else if (before && !settled) { took.push(now - last); if (took.length === SAMPLE) judge(now); }
      last = now;
      if (level && !moving && now - lateAt > wait) { apply(--level); lateAt = now; climbed = true; start = null; took.length = 0; }
      const gap = 1000 / (moving ? RATE.moving : RATE.rest);
      return (before = now - drawn > gap - 4) && (drawn = now, true); // 4 ms: a refresh a hair early still counts
    },
    // a new station compiles and uploads for a moment: its first frames say nothing about the device
    fresh() { took.length = 0; },
  };
}
