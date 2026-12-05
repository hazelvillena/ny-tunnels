// Fixed-timestep loop: simulation at exactly 60 Hz, rendering interpolates (ADR 0005).
export const DT = 1 / 60;
export const MAX_STEPS = 5;
export function createLoop({ update, render }) {
  let acc = 0, raf = 0, last = 0;
  function step(real) {
    acc += Math.max(0, real);
    let n = 0;
    while (acc >= DT && n < MAX_STEPS) { update(DT); acc -= DT; n++; }
    if (n === MAX_STEPS) acc = 0;
    render(acc / DT);
  }
  function frame(now) { step(last ? (now - last) / 1000 : 0); last = now; raf = requestAnimationFrame(frame); }
  return { step, start() { last = 0; raf = requestAnimationFrame(frame); }, stop() { cancelAnimationFrame(raf); } };
}
