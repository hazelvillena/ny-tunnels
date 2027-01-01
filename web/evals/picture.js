// What a composed illustration (tools/frame.mjs `piece`) is measured against, once everybody is in place. Each check is a
// rule a picture broke once; test/picture.test.js plants each fault. Runs inside the page, so it stands on its own.
export function pictureFaults({ rooms, people, piece }) {
  const out = [], in4 = ([a, b, c, d], u, v, m = 0) => u > a + m && u < c - m && v > b + m && v < d - m, met = new Map();
  for (const { id, u, v, z, seated, stays, moving } of people) {
    const at = `${id} at ${Math.round(u)}, ${Math.round(v)}`, r = rooms.find(r => !r.ramp && Math.abs(r.z - z) < 0.5 && in4(r.rect, u, v));
    if (!in4(piece, u, v, 1.4)) out.push([at, 'sliced by the cut']);
    if (!r) continue;
    const key = `${id} ${r.id}`; if (met.has(key)) out.push([at, 'on one floor twice']); met.set(key, 1);
    if (r.kind === 'platform' && !stays && !moving) for (const e of r.edge || []) { const k = e[0] === 'u' ? 0 : 1, line = r.rect[k + (e[1] === '1' ? 2 : 0)]; if (Math.abs([u, v][k] - line) < 3.9) out.push([at, 'over the yellow edge']); }
    if (!seated && !stays) for (const f of r.fare || []) { if (f.line) continue; let a = f.from; const [x, y] = f.axis === 'u' ? [u, v] : [v, u];
      for (const [kind, n] of f.devices) { if (!/turnstile/.test(kind) && Math.abs(y - f.at) < 14 && x > a - 6 && x < a + n * 3 + 6) out.push([at, 'in the way to the wide gate']); a += n * 3; } }
  }
  return out;
}
