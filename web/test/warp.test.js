// A station on a curve is built straight, then laid on its curve; a turned stair and a hall of any outline are built where they lie.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { warp, refine } from '../src/station/warp.js';
import { bent } from '../src/core/bend.js';

const R = 600, sp = Array.from({ length: 25 }, (_, i) => { const h = (i - 12) * 25 / R; return [(i - 12) * 25, R - R * Math.cos(h), R * Math.sin(h), h]; });
const verts = m => { const p = m.geometry.attributes.position, out = []; m.updateMatrixWorld(true); for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)); return out; };

describe('laying a station on its curve', () => {
  it('bends a long floor along the curve, every edge short enough to follow it', () => {
    const g = new THREE.BoxGeometry(20, 1, 500), root = new THREE.Group(), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); root.add(m);
    warp(root, sp);
    const on = verts(m).map(p => Math.hypot(p.x - R, -p.z) - R);
    expect(Math.max(...on.map(d => Math.abs(d)))).toBeLessThan(10.3);
    expect(m.geometry.attributes.position.count).toBeGreaterThan(300);
  });
  it('leaves no crack: an edge two faces share is split in one place', () => {
    const g = refine(new THREE.BoxGeometry(20, 1, 500), 25), p = g.attributes.position, seen = new Map();
    for (let i = 0; i < p.count; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const k = [a, b].map(j => [p.getX(i + j), p.getY(i + j), p.getZ(i + j)].map(x => x.toFixed(3)).join()).sort().join('|'); seen.set(k, (seen.get(k) || 0) + 1); }
    expect([...seen.values()].every(n => n === 2)).toBe(true);
  });
  it('sets a small thing down whole, turned with the station', () => {
    const root = new THREE.Group(), g = new THREE.Group(); g.position.set(10, -20, -200); g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial())); root.add(g);
    warp(root, sp);
    const [x, y, h] = bent(sp, 10, 200);
    expect(g.position.toArray().map(v => +v.toFixed(3))).toEqual([x, -20, -y].map(v => +v.toFixed(3)));
    expect(g.rotation.y).toBeCloseTo(-h);
  });
});
