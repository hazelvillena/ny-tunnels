import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { typeOf, typeInfo, typed } from '../src/station/types.js';

const spec = JSON.parse(readFileSync(new URL('../public/data/complexes/fulton.json', import.meta.url)));

describe('typology', () => {
  it('unknown types stop the drawing', () => {
    expect(() => typeOf(spec, 'bin', 'nope')).toThrow(/library\/typology.json/);
  });
  it('a type card has its name, class, sources and size', () => {
    const i = typeInfo(typeOf(spec, 'fare_control', 'turnstile'));
    expect(i.t).toBe('Waist-high turnstile');
    expect(i.cls).toBe('sourced');
    expect(i.refs.every(r => r.url)).toBe(true);
    expect(i.facts.find(([k]) => k === 'Size')[1]).toMatch(/height 3.1 ft/);
  });
  it('a record overrides the title and keeps the type sources', () => {
    const m = typed({ userData: {} }, typeOf(spec, 'elevator', 'elevator'), '', { t: 'Elevator EL1', refs: [{ id: 'x' }] });
    expect(m.userData.info.t).toBe('Elevator EL1');
    expect(m.userData.info.refs[0].id).toBe('x');
    expect(m.userData.info.refs.length).toBeGreaterThan(1);
  });
  it('every non-inferred type carries a source', () => {
    for (const [f, fam] of Object.entries(spec.types)) for (const t of Object.values(fam))
      if (t.conf !== 'inferred') expect(t.src.length, `${f}.${t.id}`).toBeGreaterThan(0);
  });
  it('every room and line names a known type', () => {
    for (const r of spec.rooms) {
      if (r.floor) typeOf(spec, 'floor', r.floor);
      if (r.type) typeOf(spec, ...r.type);
      for (const fc of r.fare || []) for (const [id] of fc.devices) typeOf(spec, 'fare_control', id);
    }
    for (const l of Object.values(spec.lines)) typeOf(spec, 'wall', l.finish || 'concrete');
  });
});
