// Presence client. Only the local mock exists so far: wandering anonymous ghosts (docs/live-server.md).
import { createMover } from '../nav/move.js';
import { findPath, steer } from '../nav/path.js';

const SHOUTS = ['HEY', 'yo', 'mind the gap', 'it’s showtime', 'excuse me', '…'];
const LOOKS = ['#e07a5f', '#3d5a80', '#7a8450', '#8e5572', '#c44536', '#4a4e69'];

export function createPresence(nav, { count = 6, seed = 7 } = {}) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const walkable = nav.rooms.filter(r => !r.ramp && r.kind !== 'street');
  const spot = () => { const r = walkable[Math.floor(rnd() * walkable.length)]; return { room: r.id, u: r.rect[0] + 2 + rnd() * (r.rect[2] - r.rect[0] - 4), v: r.rect[1] + 2 + rnd() * (r.rect[3] - r.rect[1] - 4) }; };
  const listeners = { emote: [] };
  const peers = Array.from({ length: count }, (_, i) => {
    const p = spot();
    return { id: `g${i}`, look: LOOKS[i % LOOKS.length], mover: createMover(nav, p), path: null, wait: rnd() * 4, next: 6 + rnd() * 20 };
  });
  return {
    peers,
    on(ev, fn) { listeners[ev].push(fn); },
    tick(dt) {
      for (const p of peers) {
        p.next -= dt;
        if (p.next < 0) { p.next = 12 + rnd() * 30; listeners.emote.forEach(fn => fn({ from: p.id, kind: 'yell', text: SHOUTS[Math.floor(rnd() * SHOUTS.length)] })); }
        if (!p.path || !p.path.length) {
          p.wait -= dt;
          if (p.wait <= 0) { p.path = findPath(nav, p.mover.state, spot()); p.wait = 2 + rnd() * 6; }
          p.mover.tick({ u: 0, v: 0 }, dt);
        } else p.mover.tick({ ...steer(p.path, p.mover.state), run: false }, dt);
      }
    },
  };
}
