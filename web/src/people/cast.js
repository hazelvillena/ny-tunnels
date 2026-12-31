// The cast: personas from library/people.json, dressed. A persona fixes the clothes, the job and what is carried;
// skin, hair colour and the colours of clothes are dealt by seed, so no job belongs to one kind of person.
import LIB from '../../../library/people.json' with { type: 'json' };

export const PERSONAS = LIB.personas, GUESTS = LIB.guests, byId = new Map([...PERSONAS, ...GUESTS].map(p => [p.id, p])); // a guest is a real person, met once at a time (people/guest.js), never dealt into a crowd
const rnd = (seed, k) => ((Math.imul(Math.imul(seed + 1, 2654435761) ^ (k * 40503), 2246822519) >>> 7) % 9973) / 9973;
const pick = (list, x) => list[Math.floor(x * list.length)];

// one look: the persona with every colour chosen
export function dress(id, seed = 0) {
  const p = byId.get(id), color = {};
  Object.entries(p.color).forEach(([k, list], i) => { color[k] = list[p.match?.includes(k) ? Math.floor(rnd(seed, 3) * list.length) : Math.floor(rnd(seed, 5 + i) * list.length)]; });
  return { ...p, color, skin: p.skin || pick(LIB.skin, rnd(seed, 1)), hairColor: p.hairColor || pick(p.old ? LIB.hair_old : LIB.hair, rnd(seed, 2)) };
}
// a rider for a seed: personas turn up by their share, and neighbours in the seed never repeat
const DECK = PERSONAS.flatMap(p => Array(p.share).fill(p.id));
const ORDER = DECK.map((id, i) => [rnd(i, 11), id]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
for (let i = 1; i < ORDER.length; i++) if (ORDER[i] === ORDER[i - 1]) { const j = ORDER.findIndex((id, q) => id !== ORDER[i] && ORDER[q - 1] !== ORDER[i] && ORDER[q + 1] !== ORDER[i] && id !== ORDER[i - 1] && id !== ORDER[i + 1]); [ORDER[i], ORDER[j]] = [ORDER[j], ORDER[i]]; }
export const lookFor = seed => dress(ORDER[((seed * 7) % ORDER.length + ORDER.length) % ORDER.length], seed);
export const YOU = dress('you', 2);
