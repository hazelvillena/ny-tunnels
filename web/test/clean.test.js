// Clean geometry: what a builder would refuse. Nothing stands in a train's way, walls close at their corners, a tunnel
// carries straight on from its station, a railing guards an opening, and a lift reaches the floor it serves.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as THREE from 'three';
import { complexes } from './complexes.js';
import { normalizeSpec } from '../src/data/spec.js';
import { buildNav } from '../src/nav/navmesh.js';
import { buildComplex } from '../src/station/build.js';
import { approaches, rings, tunnelWalls } from '../src/station/approach.js';
import { tunnelOf } from '../src/station/tunnels.js';
import { unbend } from '../src/core/bend.js';

const { tracks } = JSON.parse(fs.readFileSync(new URL('../public/data/tracks.json', import.meta.url)));
const CAR = 4.8, TALL = [1, 9]; // ft: half a car and its sway; from the rail up, what a train fills
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;

// a wall mesh as built: its two ends, each [inner corner, outer corner] in plan, and the heights it stands between
function wallOf(m) {
  m.updateMatrix(); const p = m.geometry.attributes.position, v = new THREE.Vector3(), pts = [], { n, H } = m.userData.wall;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.y > 0.01) continue; v.applyMatrix4(m.matrix); const q = [v.x, -v.z]; if (!pts.some(o => near(o, q))) pts.push(q); }
  const out = q => q[0] * n[0] + q[1] * n[1], along = q => q[1] * n[0] - q[0] * n[1], mid = pts.reduce((a, q) => a + out(q), 0) / pts.length;
  const [i0, i1] = pts.filter(q => out(q) < mid).sort((a, b) => along(a) - along(b)), [o0, o1] = pts.filter(q => out(q) > mid).sort((a, b) => along(a) - along(b));
  return { ends: [[i0, o0], [i1, o1]], z: [m.position.y, m.position.y + H], part: m.userData.part.id };
}
const foot = (a, b, u, v) => { const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1; return Math.min(1, Math.max(0, ((u - a[0]) * (b[0] - a[0]) + (v - a[1]) * (b[1] - a[1])) / l2)); };
const cross = (a, b, u, v, k = foot(a, b, u, v)) => Math.hypot(a[0] + (b[0] - a[0]) * k - u, a[1] + (b[1] - a[1]) * k - v); // how far (u, v) lies from the segment a b

describe.each(complexes)('clean: %s', (id, raw) => {
  const spec = normalizeSpec(raw), { runs, joints } = approaches(spec, tracks), cx = buildComplex(spec, buildNav(spec), runs), walls = cx.walls.map(wallOf);
  const box = Object.values(spec.types.tunnel_box)[0].dims, stands = (w, rail) => w.z[0] < rail + TALL[1] && w.z[1] > rail + TALL[0];
  it('every shape has a place', () => {
    const lost = new Set(); cx.root.traverse(o => { if (o.geometry?.attributes.position?.array.some(x => !Number.isFinite(x))) lost.add(o.userData.info?.t || o.parent.userData.part?.id); });
    expect([...lost]).toEqual([]);
  });
  it('no station name runs off the end of its wall', () => {
    const cut = [];
    for (const m of cx.walls) for (const g of m.geometry.groups) if (m.material[g.materialIndex].map && m.material.length === 7 && g.materialIndex !== 6) {
      const { repeat, offset } = m.material[g.materialIndex].map, uv = m.geometry.attributes.uv, x = Array.from({ length: g.count }, (_, i) => uv.getX(m.geometry.index ? m.geometry.index.getX(g.start + i) : g.start + i) * repeat.x + offset.x);
      for (const e of [Math.min(...x), Math.max(...x)]) if (Math.abs(e - Math.round(e)) > 0.03) cut.push(e);
    }
    expect(cut).toEqual([]);
  });
  it('no wall stands across a track', () => {
    const hit = new Set();
    for (const w of walls) {
      const [a, b] = [w.ends[0][0], w.ends[1][0]];
      for (const t of spec.tracks) if (stands(w, t.rail)) {
        const T = tunnelOf(spec, t), i = t.axis === 'v' ? 1 : 0, lo = t.range[0] - T[0], hi = t.range[1] + T[1];
        const s0 = Math.min(a[i], b[i]), s1 = Math.max(a[i], b[i]), c0 = Math.min(a[1 - i], b[1 - i]), c1 = Math.max(a[1 - i], b[1 - i]);
        if (s1 > lo + 1.5 && s0 < hi - 1.5 && c1 > t.at - CAR && c0 < t.at + CAR) hit.add(`${w.part} across ${t.id}`);
      }
    }
    expect([...hit]).toEqual([]);
  });
  it('no track beyond the station runs into its walls', () => {
    const hit = new Set();
    for (const r of runs) for (let i = 1; i < r.pts.length; i++) {
      const p = r.pts[i - 1], q = r.pts[i], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6);
      if (p[2] > 6 && q[2] > 6 && !spec.shells.some(s => s.floor > 0)) continue;
      for (let k = 0; k <= n; k++) {
        const at = j => p[j] + (q[j] - p[j]) * k / n, [u, v] = unbend(spec.frame.bend || null, at(0), at(1));
        for (const w of walls) if (stands(w, at(2)) && cross(w.ends[0][0], w.ends[1][0], u, v) < 3.5) hit.add(`${w.part} across ${r.id}`);
      }
    }
    expect([...hit]).toEqual([]);
  });
  it('no wall pokes up through a track bed or a floor over it', () => {
    const hit = new Set(), over = [...spec.shells.map(x => [x.id, x.rect, x.floor]), ...spec.rooms.filter(r => !r.ramp && r.kind !== 'street' && !r.poly).map(r => [r.id, r.rect, r.z])];
    for (const w of walls) for (const [what, [u0, v0, u1, v1], z] of over) if (z > w.z[0] + 6 && w.z[1] > z - 1) for (let k = 0; k <= 20; k++) {
      const [a, b] = [w.ends[0][0], w.ends[1][0]], u = a[0] + (b[0] - a[0]) * k / 20, v = a[1] + (b[1] - a[1]) * k / 20;
      if (u > u0 + 2 && u < u1 - 2 && v > v0 + 2 && v < v1 - 2) hit.add(`${w.part} through ${what}`);
    }
    expect([...hit]).toEqual([]);
  });
  it('walls that meet at a corner close it', () => {
    const open = new Set(), long = walls.filter(w => Math.hypot(...w.ends[0][0].map((x, i) => x - w.ends[1][0][i])) > 3.6); // a jog no longer than a wall is thick has no outer corner of its own, nor has a spike
    for (const w of long) for (const x of long) if (w !== x && w.part === x.part) for (const [i, o] of w.ends) for (const [j, p] of x.ends) if (near(i, j) && !near(o, p) && Math.hypot(o[0] - i[0], o[1] - i[1]) < 3.5) open.add(`${w.part} at ${i.map(Math.round)}`);
    expect([...open]).toEqual([]);
  });
  it('a tunnel starts square on the station it leaves, and no wall of it stands in another track', () => {
    const bad = new Set(), h = box.w / 2;
    for (const j of joints) for (const r of runs) for (const i of [0, r.pts.length - 1]) if (Math.hypot(...r.pts[i].slice(0, 3).map((x, k) => x - j.E[k])) < 0.01) {
      const [a, b] = rings(r.pts, [[-h, 0], [h, 0]])[i], side = [j.h[1] * h, -j.h[0] * h], want = [[j.E[0] - side[0], j.E[1] - side[1]], [j.E[0] + side[0], j.E[1] + side[1]]], got = [a, b].map(p => [p[0], -p[2]]);
      if (!(near(got[0], want[0]) && near(got[1], want[1]) || near(got[0], want[1]) && near(got[1], want[0]))) bad.add(`${j.track} askew`);
    }
    const [bu, bv] = [(spec.bounds?.[0] + spec.bounds?.[2]) / 2 || 0, (spec.bounds?.[1] + spec.bounds?.[3]) / 2 || 0], here = p => Math.hypot(p[0] - bu, p[1] - bv) < 1500;
    for (const w of tunnelWalls(runs, box)) for (const p of w.pts) if (here(p)) for (const r of runs) if (r.id !== w.id) for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i]; if (Math.abs(a[0] - p[0]) > 60 || Math.abs(a[1] - p[1]) > 60) continue;
      if (Math.abs(a[2] + (b[2] - a[2]) * foot(a, b, p[0], p[1]) - p[2]) < 6 && cross(a, b, p[0], p[1]) < CAR - 1.5) bad.add(`${w.id} wall in ${r.id}`);
    }
    expect([...bad]).toEqual([]);
  });
  it('a street railing stands round a way down, and goes when the street is cut away', () => {
    const stray = [];
    for (const r of spec.rooms) if (r.ramp) cx.parts.rooms.get(r.id)?.group.traverse(o => { if (o.userData.railing !== undefined && (Math.min(r.ramp.z0, r.ramp.z1) > o.userData.railing - 2 || o.userData.base !== o.userData.railing)) stray.push(r.id); });
    expect(stray).toEqual([]);
  });
  it('nobody and nothing stands in a lift shaft', () => {
    const within = [], b = new THREE.Box3(), M = new THREE.Matrix4(), p = new THREE.Vector3(), shafts = [];
    cx.root.traverse(o => { if (o.isMesh && /^Elevator /.test(o.userData.info?.t || '')) { o.updateMatrix(); shafts.push([o.userData.info.t, b.setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(o.matrix).clone()]); } });
    const see = (what, at) => { for (const [code, box] of shafts) if (at.y < box.max.y - 3 && at.y > box.min.y - 1 && at.x > box.min.x + 0.3 && at.x < box.max.x - 0.3 && at.z > box.min.z + 0.3 && at.z < box.max.z - 0.3) within.push(`${what} in ${code}`); };
    for (const n of cx.npcs) see('a rider', n.position);
    for (const r of cx.parts.rooms.values()) r.group.traverse(o => { if (o.isInstancedMesh && /olumn/.test(o.userData.info?.t || '')) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); see('a column', p.setFromMatrixPosition(M)); } });
    expect(within).toEqual([]);
  });
  it('no tunnel wall stands inside the station', () => {
    const inside = [], b = new THREE.Box3();
    for (const tun of cx.parts.tunnels) tun.group.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.lod) return; const p = o.geometry.attributes.position; b.setFromBufferAttribute(p);
      const s = spec.shells.find(x => `${x.id}-tunnel` === tun.id); if (!s || spec.lines[s.line].el) return;
      const [u0, v0, u1, v1] = s.rect, top = Math.max(...spec.tracks.filter(t => t.line === s.line && t.rail > s.floor && t.rail < s.ceil).map(t => t.rail)) + 3;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > top && p.getY(i) < s.ceil && p.getX(i) > u0 + 2 && p.getX(i) < u1 - 2 && -p.getZ(i) > v0 + 2 && -p.getZ(i) < v1 - 2) { inside.push(tun.id); break; }
    });
    expect([...new Set(inside)]).toEqual([]);
  });
  it('a lift stands a door’s height over every floor it serves but the street', () => {
    const short = [], b = new THREE.Box3();
    cx.root.traverse(o => { const m = /^Elevator (.*)/.exec(o.userData.info?.t || ''); if (!m || !o.isMesh) return; const e = spec.equipment.find(x => x.code === m[1]); if (e.z1 > 2 || e.z1 < -2) { b.setFromBufferAttribute(o.geometry.attributes.position); if (b.max.y < e.z1 + 7) short.push(e.code); } });
    expect(short).toEqual([]);
  });
  it('nothing hangs where a stair or a lift comes through the ceiling, and no fence runs into a shaft', () => {
    const hung = new Set(Object.values(spec.types.amenity).filter(t => /^(hang|centre|ceiling)$/.test(t.place.where)).map(t => t.name)), fence = spec.types.fare_control.railing?.name, hit = new Set(), b = new THREE.Box3(), shafts = [];
    const plan = o => { o.updateMatrix(); b.setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(o.matrix); return [b.min.x, -b.max.z, b.max.x, -b.min.z, b.min.y, b.max.y]; }, over = (a, q) => a[0] < q[2] && q[0] < a[2] && a[1] < q[3] && q[1] < a[3];
    cx.root.traverse(o => { if (o.isMesh && /^Elevator /.test(o.userData.info?.t || '')) shafts.push(plan(o).map((x, i) => x + [0.3, 0.3, -0.3, -0.3, 0.3, -0.3][i])); });
    for (const r of spec.rooms) if (!r.ramp && !r.mate) cx.parts.rooms.get(r.id)?.group.traverse(o => {
      const t = o.isMesh && !o.isInstancedMesh && !o.isLineSegments2 && o.userData.info?.t; if (!t || !hung.has(t) && t !== fence || o.userData.only) return;
      const q = plan(o); if (t === fence && q[2] - q[0] > 0.6 && q[3] - q[1] > 0.6) return; // a slanted row: its box is not its shape
      for (const s of shafts) if (over(q, s) && q[4] < s[5] && s[4] < q[5]) hit.add(`${t} in a shaft, ${r.id}`);
      if (hung.has(t)) for (const h of r.holes || []) if (!h.ring && over(q, h)) hit.add(`${t} in a stair, ${r.id}`);
    });
    expect([...hit]).toEqual([]);
  });
  it('a lift cut by a level is not an empty tube, and a handrail goes with the wall it is on', () => {
    const bad = []; let shafts = 0, cores = 0; const wall = new Set(Object.values(spec.types.handrail).filter(t => t.fixed === 'wall').map(t => t.name));
    cx.root.traverse(o => { const t = o.userData.info?.t || ''; if (!o.isMesh || o.isLineSegments2) return; if (/^Elevator /.test(t)) o.userData.skip === 'section' ? cores++ : shafts++; if (wall.has(t) && o.userData.skip !== 'axon') bad.push(t); });
    expect([cores, bad]).toEqual([shafts, []]);
  });
  it('no tunnel wall stands between a track and the eye: cut lower than a train’s floor', () => expect(box.wall_h).toBeLessThan(3));
});
