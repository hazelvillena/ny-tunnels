// A whole station on a curve: its drawing, its trains, the tracks on from it and the cut through it all lie on the curve
// it is walked along; and two stations with one hall between them draw it once.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { complexes } from './complexes.js';
import { normalizeSpec } from '../src/data/spec.js';
import { placeStations } from '../src/station/hub.js';
import { approaches } from '../src/station/approach.js';
import { buildSection } from '../src/station/section.js';
import { stepTrain } from '../src/station/build.js';
import { bent, unbend } from '../src/core/bend.js';
import { inRing, laid, ringOf } from '../src/core/shape.js';

const R = 700, bend = Array.from({ length: 25 }, (_, i) => { const h = (i - 12) * 25 / R; return [(i - 12) * 25, R - R * Math.cos(h), R * Math.sin(h), h]; });
const [, raw] = complexes.find(([id, s]) => !s.hub && s.rooms.filter(r => r.kind === 'platform').length === 2 && s.tracks.every(t => t.axis === 'v') && s.lines[Object.keys(s.lines)[0]].structure === 'subway');
const make = () => { const s = structuredClone(raw); s.frame.bend = bend; return normalizeSpec(s); };
const corners = o => { o.updateWorldMatrix(true, false); const p = o.geometry.attributes.position; return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)); };

describe('a station on a curve', () => {
  const [S] = placeStations([make()], null);
  it('lays every platform along the curve', () => {
    for (const r of S.nav.rooms.filter(x => x.kind === 'platform')) {
      const f = S.cx.floors.find(m => m.userData.room === r.id), uv = corners(f).map(p => S.uv(S.root.worldToLocal(p)));
      const out = uv.map(([u, v]) => Math.max(r.rect[0] - u, u - r.rect[2], r.rect[1] - v, v - r.rect[3]));
      expect(Math.max(...out)).toBeLessThan(0.3);
    }
  });
  it('runs its trains along it', () => {
    for (const p of S.cx.parts.trains) {
      const { t } = p.train; p.train.phase = 'dwell'; p.train.low = t.range[0]; stepTrain(p, 0);
      // every car on its rail, and one car's length and gap from the next, on the inside of the curve as on the outside
      const mids = p.train.cars.map(c => { const mid = (c.a + c.b) / 2, at = new THREE.Vector3(t.at, 0, -mid).applyEuler(c.mesh.rotation).add(c.mesh.position).add(p.group.position); return [at.x, -at.z]; });
      for (const m of mids) expect(Math.abs(unbend(bend, ...m)[0] - t.at)).toBeLessThan(0.5);
      const pitch = p.train.cars[1].a - p.train.cars[0].a;
      for (let i = 1; i < mids.length; i++) expect(Math.abs(Math.hypot(mids[i][0] - mids[i - 1][0], mids[i][1] - mids[i - 1][1]) - pitch)).toBeLessThan(0.2);
    }
  });
  it('stands its fittings on it, none left where the straight station had them', () => {
    const lost = []; S.cx.npcs.forEach(n => { const [u, v] = S.uv(n.position), r = S.nav.byId.get(n.children[0].userData.room), out = n.userData.staged ? 6 : 0; /* just through the gates, already on the platform */ if (u < r.rect[0] - out || u > r.rect[2] + out || v < r.rect[1] - out || v > r.rect[3] + out) lost.push(n.children[0].userData.room); });
    expect(lost).toEqual([]);
  });
  it('is cut square across: the section meets each platform where it lies', () => { expect(() => ['u', 'v'].map(a => buildSection(S.spec, S.nav, a, 5))).not.toThrow(); });
  it('is carried on by the surveyed track that follows the curve', () => {
    const s = make(), { origin: [ox, oy], bearing_deg } = s.frame, b = bearing_deg * Math.PI / 180, t = s.tracks[0], pts = [];
    for (let v = -2000; v <= 2000; v += 50) { const [U, V] = bent(bend, t.at, v); pts.push([ox + U * Math.cos(b) + V * Math.sin(b), oy - U * Math.sin(b) + V * Math.cos(b), t.rail]); }
    const { joints } = approaches(s, [{ id: 'x', color: s.lines[t.line].color, pts }]);
    expect(joints.filter(j => j.t === t).length).toBe(2);
    expect(Math.max(...joints.filter(j => j.t === t).map(j => Math.hypot(j.du, j.dv)))).toBeLessThan(2);
  });
});
describe('a hall two stations share', () => {
  it('is drawn once, by the open one', () => {
    const hall = { id: 'hall', name: 'Mezzanine', kind: 'mezzanine', z: -12, ceil: 9, shell: true, shared: true, line: Object.keys(raw.lines)[0], floor: 'concrete', src: { class: 'estimated', refs: [] }, rect: [-60, -400, 60, -330], poly: [[-60, -400], [20, -400], [60, -360], [20, -330], [-60, -330]] };
    const specs = [0, 1].map(() => { const s = structuredClone(raw); s.rooms.push(structuredClone(hall)); return normalizeSpec(s); });
    expect(placeStations(specs, null).map(S => S.cx.parts.rooms.has('hall'))).toEqual([true, false]);
  });
});

describe('the first section cuts', () => {
  const opens = (s, sp) => { for (const { axis, at } of s.view.sections) expect(s.shells.some(b => inRing(laid(ringOf(b), sp), ...(axis === 'u' ? [at, s.view.section_focus.u] : [s.view.section_focus.v, at]))), axis).toBe(true); };
  it('open on the station wherever its curve has carried it', () => opens(make(), bend));
  it('open on the station, not the middle of a hall that runs far past it', () => {
    const s = structuredClone(raw); s.rooms.push({ id: 'far', name: 'Hall', kind: 'mezzanine', z: -12, ceil: 9, shell: true, shared: true, src: { class: 'estimated', refs: [] }, rect: [400, -900, 1500, -700] });
    opens(normalizeSpec(s), null);
  });
});
