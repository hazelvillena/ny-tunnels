import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { SPECIMEN } from '../src/station/specimens.js';

// docs/typology-protocol.md, section 4: the reference sheet covers every family, and every photo is fetched
const spec = JSON.parse(readFileSync(new URL('../public/data/complexes/fulton.json', import.meta.url)));
const registry = readFileSync(new URL('../src/station/specimens.js', import.meta.url), 'utf8');
const body = registry.slice(registry.indexOf('export const SPECIMEN'));

describe('reference sheet', () => {
  it('has a specimen entry for every typology family', () => {
    const missing = Object.keys(spec.types).filter(f => !new RegExp(`^  ${f}:`, 'm').test(body));
    expect(missing).toEqual([]);
  });
  it('every named photo has its credit, licence and thumbnail (python3 pipeline/photos.py)', () => {
    const bad = Object.entries(spec.types).flatMap(([f, ts]) => Object.values(ts).filter(t => t.photo)
      .filter(t => !t.photo.license || !t.photo.credit || !existsSync(new URL(`../public/img/ref/${f}/${t.id}.jpg`, import.meta.url)))
      .map(t => `${f}.${t.id}`));
    expect(bad).toEqual([]);
  });
  it('every type draws a shape with no missing size', () => {
    const bad = [];
    for (const [f, ts] of Object.entries(spec.types)) for (const t of Object.values(ts)) SPECIMEN[f]?.(t, spec)?.traverse(o => { const p = o.geometry?.attributes.position; if (p && !p.array.every(Number.isFinite)) bad.push(`${f}.${t.id}`); });
    expect([...new Set(bad)]).toEqual([]);
  });
});
