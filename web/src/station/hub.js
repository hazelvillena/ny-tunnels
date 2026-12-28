// One drawn station on the board (its spec, walk mesh, drawing and the real tracks on from it), and a hub: a transfer
// complex, one such station per stop, each in its own frame at its true bearing, joined by the passages between them
// (data/complexes/hub-<id>.json, pipeline/hub.py). The open station leads; the others stand round it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildNav } from '../nav/navmesh.js';
import { buildComplex, Part } from './build.js';
import { approaches, approachParts, localTo, sweep, rect } from './approach.js';
import { inBox } from './tunnels.js';
import { warp } from './warp.js';
import { bent, unbend } from '../core/bend.js';
import { solidMat } from '../kit/geom.js';
import { P } from '../ink.js';

const FAR = 1e6, SILL = 3.5, WALL = 0.8; // ft: a passage is drawn cut at the sill, like every wall that faces you

// which station draws each surveyed track: the first one it runs into; the open station (first) also draws the rest
export function shareTracks(arounds) {
  const owner = new Map();
  arounds.forEach((a, i) => { for (const j of a?.joints || []) if (!owner.has(j.id)) owner.set(j.id, i); });
  return arounds.map((a, i) => (a?.runs || []).filter(r => (owner.get(r.id) ?? 0) === i));
}

export function placeStations(specs, city) {
  const arounds = specs.map(spec => city && approaches(spec, city)), runs = shareTracks(arounds);
  return specs.map((spec, i) => {
    const nav = buildNav(spec), cx = buildComplex(spec, nav, arounds[i]?.runs), { root } = cx, sp = spec.frame.bend || null;
    warp(root, sp, new Set([...cx.parts.trains.map(t => t.group), cx.youPart.group]));
    const el = spec.types.elevated && (spec.types.elevated[Object.values(spec.lines).find(l => l.el)?.el] || Object.values(spec.types.elevated)[0])?.dims;
    if (city) for (const p of approachParts(runs[i], Part, { track: Object.values(spec.types.track)[0].dims, box: Object.values(spec.types.tunnel_box)[0].dims, inside: ([u, v, z]) => inBox(spec, [...unbend(sp, u, v), z]), el: el || { bent_spacing: 50, column_w: 1.5 } })) { cx.parts.tunnels.push(p); root.add(p.group); }
    root.position.set(spec.frame.origin[0], 0, -spec.frame.origin[1]);
    root.rotation.y = -spec.frame.bearing_deg * Math.PI / 180;
    root.updateMatrixWorld(true);
    // a train shows inside its box and tunnels only; an end that runs on down the real track is open
    for (const t of cx.parts.trains) {
      const { axis, path } = t.train.t, r0 = path?.[0] ? -FAR : t.train.t.range[0] - t.train.T[0], r1 = path?.[1] ? FAR : t.train.t.range[1] + t.train.T[1];
      const planes = (axis === 'v' ? [[r0, 1], [r1, -1]].map(([v, way]) => { const [x, y, h] = bent(sp, 0, v), n = new THREE.Vector3(Math.sin(h) * way, 0, -Math.cos(h) * way); return new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(x, 0, -y)); })
        : [new THREE.Plane(new THREE.Vector3(1, 0, 0), -r0), new THREE.Plane(new THREE.Vector3(-1, 0, 0), r1)]).map(pl => pl.applyMatrix4(root.matrixWorld));
      t.group.traverse(o => { o.userData.planes = planes; });
    }
    // a hall the stations share is drawn once, by the open one
    if (i) for (const r of nav.rooms) if (r.shared) { const g = cx.parts.rooms.get(r.id)?.group; if (g) { root.remove(g); cx.parts.rooms.delete(r.id); } }
    // the station's (u, v) and where it lies in the drawing, which on a curve are not the same
    const at = (u, v, z) => { const [x, y] = bent(sp, u, v); return new THREE.Vector3(x, z, -y); }, uv = p => unbend(sp, p.x, -p.z), turn = v => bent(sp, 0, v)[2];
    const S = { spec, nav, cx, root, at, uv, turn };
    root.traverse(o => { o.userData.station = S; });
    return S;
  });
}

// the transfer passages, in the open station's frame: a floor between two low tiled walls, along the drawn route
export function passages(hub, spec, nameOf) {
  const local = localTo(spec);
  return hub.links.map(({ a, b, w, pts }) => {
    const part = new Part(`transfer-${a}-${b}`, { t: 'Transfer passage', cls: 'estimated', refs: [], facts: [['Joins', `${nameOf(a)} and ${nameOf(b)}`]],
      s: 'You can change trains here without paying again (MTA station complexes). The way it runs is our guess: no public plan gives it.' });
    const run = pts.map(local), h = w / 2, mesh = (gs, lod) => { const m = new THREE.Mesh(mergeGeometries(gs), solidMat()); m.userData.kit = true; if (lod) m.userData.lod = lod; part.mesh(m, 'ink'); };
    mesh([sweep(run, rect(-h, h, -1, 0), P.floor)]);
    mesh([[-h - WALL, -h], [h, h + WALL]].map(([x0, x1]) => sweep(run, rect(x0, x1, -1, SILL), P.tile)), 0.6);
    part.finish(); part.z = Math.min(...run.map(p => p[2]));
    return part;
  });
}
