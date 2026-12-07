// Heights against the street (ft, negative = below), in words: the one place that knows about down and up
export const ftIn = f => { const i = Math.round(f * 48) / 4, ft = Math.floor(i / 12), r = i - ft * 12, w = Math.floor(r), q = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' }[r - w]; return `${ft} ft${w || q ? ` ${w || ''}${q} in` : ''}`; };
const num = f => +Math.abs(f).toFixed(2);
const side = z => (z < 0 ? 'below' : 'above');
// "16 ft down", "30 ft up", "street level"
export const levelShort = z => (Math.abs(z) < 0.5 ? 'street level' : `${Math.round(Math.abs(z))} ft ${z < 0 ? 'down' : 'up'}`);
// a ruler tick: depth below the street as a plain number, height above it with a plus ("30", "+30")
export const levelTick = z => (z > 0.5 ? `+${Math.round(z)}` : `${Math.round(-z)}`);
// "17 ft 2 in below street"
export const levelLong = (z, fmt = ftIn) => (Math.abs(z) < 0.05 ? 'street level' : `${fmt(Math.abs(z))} ${side(z)} street`);
// several heights as one phrase: "the street and 17.2, 36.2 ft below street"
export function levelList(zs) {
  const on = s => zs.filter(z => Math.sign(z) === s && Math.abs(z) >= 0.05).map(z => +Math.abs(z).toFixed(1));
  return [zs.some(z => Math.abs(z) < 0.05) && 'the street', on(1).length && `${on(1).join(', ')} ft above street`, on(-1).length && `${on(-1).join(', ')} ft below street`]
    .filter(Boolean).join(' and ');
}
// a ramp's run: "the street to 17.17 ft below street", "17.17 to 36.18 ft below street"
export function levelSpan(a, b) {
  const [n, f] = Math.abs(a) < Math.abs(b) ? [a, b] : [b, a]; // near the street, far from it
  if (n * f < 0) return `${levelLong(n, x => `${num(x)} ft`)} to ${levelLong(f, x => `${num(x)} ft`)}`;
  return `${Math.abs(n) < 0.05 ? 'the street' : num(n)} to ${num(f)} ft ${side(f)} street`;
}
