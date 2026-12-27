// The last picture, moved, shows what a new one would (src/render/glide.js).
import { it, expect } from 'vitest';
import * as THREE from 'three';
import { between, bare } from '../src/render/glide.js';

const cam = (x, zoom, wide = 1, turn = 0) => {
  const c = new THREE.OrthographicCamera(-200 * wide, 200 * wide, 400 * wide, -400 * wide, 0.1, 5000); c.zoom = zoom;
  c.position.set(x + 900 * Math.cos(turn), 1000, 900 * Math.sin(turn)); c.lookAt(x, 0, 0); c.updateProjectionMatrix(); c.updateMatrixWorld(); return c;
};
it('slid and scaled, every point lands where the new view puts it', () => {
  const shot = cam(0, 2, 1.3), now = cam(25, 3), [sx, sy, tx, ty] = between(shot, now);
  for (const p of [[0, 0, 0], [30, -40, 12], [-22, 10, 55]]) {
    const a = new THREE.Vector3(...p).project(now), b = new THREE.Vector3(...p).project(shot);
    expect(a.x * sx + tx).toBeCloseTo(b.x, 6); expect(a.y * sy + ty).toBeCloseTo(b.y, 6);
  }
});
it('knows when it no longer covers the screen, or cannot serve at all', () => {
  expect(bare(between(cam(0, 2, 1.3), cam(0, 2)))).toBe(false); expect(bare(between(cam(0, 2, 1.3), cam(0, 1.2)))).toBe(true);
  expect(between(cam(0, 2), cam(0, 2, 1, 0.1))).toBe(null);
});
