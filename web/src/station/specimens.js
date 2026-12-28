// Specimens (docs/typology-protocol.md): every typology type drawn alone, by the same kit code the station uses,
// for the reference sheet (specimens.html). A family maps to a builder (type, spec) => Object3D, or null when
// the type has no drawing yet; the sheet says so on its card.
import * as THREE from 'three';
import { P, floorTex } from '../ink.js';
import { SHADE, solid, boxGeo } from '../kit/geom.js';
import { columns, columnDepth, track, platformEdge, tunnelBox, bench, bin, stair, escalator, guard, threeSides } from '../kit/parts.js';
import { columnSign, elevator, entranceMarker, fareArray } from '../kit/fittings.js';
import { amenity, posters } from '../kit/amenities.js';
import { finishTexture, BAY } from './finishes.js';
import { RISE, TREAD, MAX_RISERS } from './stairs.js';
import { texMat, flat } from './build.js';

// presentation only: how much of a run-type (a wall, a floor, a track) the card shows, and the storey a stair,
// escalator or elevator climbs. One flight of the most risers allowed.
const SAMPLE = { run: 2 * BAY, wall_h: 12, opening_w: 6, climb: MAX_RISERS * RISE, floor: 12 };

// the line a type belongs to in this complex (its colour, name and routes), else the first line
const lines = spec => Object.values(spec.lines);
const lineWith = (spec, key, id) => lines(spec).find(l => l[key] === id) || lines(spec)[0];
const wallType = (spec, id) => spec.types.wall[id];
// the paint a column takes: its photo's wall finish's (`photo.shows`), else its line's
const columnPaint = (spec, t, l) => wallType(spec, t.photo?.shows)?.column || l.paint?.columns || P.steelDark;

// a stair or escalator opening that climbs SAMPLE.climb along v
const opening = (run) => ({ rect: [0, 0, SAMPLE.opening_w, run], ramp: { axis: 'v', z0: 0, z1: SAMPLE.climb } });
const flight = () => SAMPLE.climb / RISE * TREAD + 2;

// a finish on one face of a wall, `len` long and `h` high, as the station draws it (BAY per texture repeat)
function wallOf(spec, w, len = SAMPLE.run, h = SAMPLE.wall_h) {
  const tile = w.tile && spec.types.wall_tile[w.tile];
  const line = lineWith(spec, 'finish', w.id);
  const mats = [0, 1, 2, 3, 4, 5].map(i => i === 4 ? texMat(finishTexture(w.id, tile?.dims, h, 0, line.station || '', line.paint), len / BAY, 1, SHADE[i]) : flat(P.concrete, SHADE[i]));
  const g = new THREE.BoxGeometry(len, h, 1.2); g.translate(len / 2, h / 2, 0);
  return new THREE.Mesh(g, mats);
}

export const SPECIMEN = {
  fare_control: t => t.look === 'railing' ? guard([[[0, 0], [SAMPLE.floor, 0]]], 0, t.dims.h, t.color, t.dims.picket) : t.look ? fareArray('u', 0, 0, Array(t.look === 'turnstile' ? 2 : 1).fill(t), 0) : null,
  floor: t => {
    const g = new THREE.BoxGeometry(SAMPLE.floor, 0.5, SAMPLE.floor); g.translate(0, -0.25, 0);
    const f = floorTex(t.look, t.color), k = SAMPLE.floor / f.cell;
    return new THREE.Mesh(g, [0, 1, 2, 3, 4, 5].map(i => i === 2 ? texMat(f.tex, k, k) : flat(P.concrete, SHADE[i])));
  },
  wall: (t, spec) => wallOf(spec, t),
  wall_tile: (t, spec) => { const w = Object.values(spec.types.wall).find(w => w.tile === t.id || w.band === t.id); return w ? wallOf(spec, w, BAY) : null; },
  stair: (t) => {
    const r = opening(flight()), g = new THREE.Group(), k = stair(r, P.concrete, t.dims);
    g.add(k.mesh); if (k.rails) g.add(k.rails);
    if (t.dims.picket) g.add(guard(threeSides(r.rect, 'v1'), SAMPLE.climb, t.dims.guard_h, t.color, t.dims.picket));
    return g;
  },
  escalator: t => escalator(opening(flight() * 1.4), t.dims, t.color).mesh,
  elevator: t => elevator(0, 0, 0, SAMPLE.climb, t.dims, t.color),
  column: (t, spec) => columns([[0, 0]], 0, SAMPLE.wall_h, t.look, t.dims.w, columnPaint(spec, t, lineWith(spec, 'column', t.id))),
  platform_edge: t => platformEdge([0, 0, 6, SAMPLE.run / 2], 'u1', 0, t.dims),
  track: t => { const g = new THREE.Group(), k = track({ axis: 'v', at: 0, range: [0, SAMPLE.run / 2], rail: 0, dir: 1 }, t.dims); g.add(k.rails, k.ties); return g; },
  tunnel_box: (t, spec) => { const g = new THREE.Group(), tr = { axis: 'v', at: 0, range: [0, SAMPLE.run / 2], rail: 0, dir: 1 }, k = track(tr, Object.values(spec.types.track)[0].dims); g.add(tunnelBox(tr, t.dims), k.rails, k.ties); return g; },
  // one bent of the el: two columns, the cross girder and a stub of each stringer
  elevated: t => {
    const { transverse: w, column_w: c, girder_d: d } = t.dims, h = SAMPLE.wall_h, us = [-w / 2, w / 2], g = new THREE.Group();
    g.add(columns(us.map(u => [u, 0]), 0, h, t.look, c, P.steelDark, 'v'),
      solid([[boxGeo(us[0] - c / 2, us[1] + c / 2, -c / 2, c / 2, h, h + d), P.steelDark], ...us.map(u => [boxGeo(u - c / 2, u + c / 2, -SAMPLE.run / 4, SAMPLE.run / 4, h, h + d), P.steelDark])]));
    return g;
  },
  bench: t => bench(0, 0, 0, 'u', t.dims),
  bin: t => bin(0, 0, 0, t.dims, t.color),
  // a plate on the column it is drawn for: the line that uses this sign type, its column and band
  sign: (t, spec) => {
    const l = lineWith(spec, 'sign', t.id), c = spec.types.column[l.column], g = new THREE.Group(), D = t.dims;
    const band = t.band && { z0: D.bottom - D.band, z1: D.bottom + D.h + D.band, color: t.band };
    g.add(columns([[0, 0]], 0, SAMPLE.wall_h, c.look, c.dims.w, columnPaint(spec, t, l), 'v', band), columnSign(0, 0, D.bottom, 'u', l.station, D, columnDepth(c.look, c.dims.w)));
    return g;
  },
  entrance_globe: t => entranceMarker(t),
  station_house: t => entranceMarker(t),
  amenity: (t, spec) => {
    const l = lines(spec)[0], at = { u: 0, v: 0, z: 0, axis: 'u', n: -1 };
    return t.look === 'poster' ? posters(t, [at]) : amenity(t, at, { routes: l.routes, color: l.color, text: l.station, top: SAMPLE.wall_h - 2 });
  },
  kiosk: () => null,
};
