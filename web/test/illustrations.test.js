import fs from 'fs';
import { describe, it, expect } from 'vitest';

const read = f => JSON.parse(fs.readFileSync(f)), { pictures, welcome } = read('../library/illustrations.json'), shelf = read('public/data/illustrations.json');
const drawn = new Map(read('public/data/complexes/index.json').complexes.map(c => [c.id, c]));

describe('illustrations', () => {
  it('the shelf hangs exactly what the library asks for, in its order', () => expect(shelf.map(a => a.id)).toEqual(pictures.map(p => p.id)));
  it.each(shelf.map(a => [a.id, a]))('%s: a drawn station, with its picture, its lines and what it shows', (id, a) => {
    expect(drawn.has(id)).toBe(true);
    expect(a.routes.length).toBeGreaterThan(0);
    expect(a.shows).toMatch(/^[A-Z]\w+ .*(tile|concrete|terrazzo|brick|granite|walls|columns)/);
    for (const f of [`${id}.webp`, `small/${id}.webp`]) expect(fs.existsSync(`public/img/illustrations/${f}`), `${f}: run tools/illustrate.mjs`).toBe(true);
  });
  it('the welcome card shows the app\'s own drawings, never icons', () => {
    const card = fs.readFileSync('index.html', 'utf8').match(/<section id="welcome"[^]*?<\/section>/)[0];
    expect(card).not.toContain('<svg'); expect([...card.matchAll(/img\/welcome\/(\w+)\.webp/g)].map(m => m[1])).toEqual(Object.keys(welcome));
    for (const [k, w] of Object.entries(welcome)) { expect(pictures.some(p => p.id === w.id), k).toBe(true); expect(fs.existsSync(`public/img/welcome/${k}.webp`), `${k}: run tools/welcome.mjs`).toBe(true); }
  });
});
