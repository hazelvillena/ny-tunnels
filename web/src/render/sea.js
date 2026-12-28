// The water: a halftone of dots, thickest along the coast and thinning out to sea, printed on the map so it pans and
// turns with it. Dots keep their size on screen: zooming out, three in four shrink away as the rest close up.
import * as THREE from 'three';

const N = 1500, MARGIN = 45000, REACH = 26000; // field texels a side; ft of water round the city; ft from shore to open sea

// distance to the nearest shore, 0 to 255 for 0 to REACH, over the city's square: its own rings and those across the water
export function shoreField(city, across = [], n = N) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const { pts } of city) for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const size = Math.max(x1 - x0, y1 - y0) + 2 * MARGIN, ox = (x0 + x1 - size) / 2, oy = (y0 + y1 - size) / 2, k = n / size;
  const d = new Float32Array(n * n).fill(1e9);
  // even-odd fill, a row at a time
  for (const { pts } of [...city, ...across]) {
    const rows = new Map();
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = (pts[i][0] - ox) * k, ay = (pts[i][1] - oy) * k, bx = (pts[i + 1][0] - ox) * k, by = (pts[i + 1][1] - oy) * k;
      const lo = Math.max(0, Math.ceil(Math.min(ay, by) - 0.5)), hi = Math.min(n - 1, Math.ceil(Math.max(ay, by) - 0.5) - 1);
      for (let j = lo; j <= hi; j++) (rows.get(j) || rows.set(j, []).get(j)).push(ax + (j + 0.5 - ay) / (by - ay) * (bx - ax));
    }
    for (const [j, xs] of rows) {
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let c = Math.max(0, Math.ceil(xs[i] - 0.5)); c < Math.min(n, xs[i + 1] - 0.5); c++) d[j * n + c] = 0;
    }
  }
  // two sweeps of a chamfer: within 8% of the true distance
  const D = Math.SQRT2, m = n - 1;
  for (let j = 1; j < n; j++) for (let i = j * n + 1, end = j * n + m; i < end; i++) if (d[i]) d[i] = Math.min(d[i], d[i - 1] + 1, d[i - n] + 1, d[i - n - 1] + D, d[i - n + 1] + D);
  for (let j = m - 1; j >= 0; j--) for (let i = j * n + m - 1, end = j * n; i > end; i--) if (d[i]) d[i] = Math.min(d[i], d[i + 1] + 1, d[i + n] + 1, d[i + n + 1] + D, d[i + n - 1] + D);
  const out = new Uint8Array(n * n);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(255, d[i] / k / REACH * 255);
  return { data: out, n, ox, oy, size };
}

export function createSea(city, across, color) {
  const f = shoreField(city, across), tex = new THREE.DataTexture(f.data, f.n, f.n, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
  const u = { shore: { value: tex }, box: { value: new THREE.Vector3(f.ox, f.oy, f.size) }, color: { value: new THREE.Color(color) }, ftPx: { value: 1 }, dpr: { value: 1 }, opacity: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = vec2(p.x, -p.z); gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `uniform sampler2D shore; uniform vec3 box, color; uniform float ftPx, dpr, opacity; varying vec2 w;
      const float STEP = 5.0; // css px between the closest dots
      void main(){
        vec2 at = (w - box.xy) / box.z, rim = smoothstep(0.5, 0.42, abs(at - 0.5));
        float d = mix(1.0, texture2D(shore, at).r, rim.x * rim.y); // open sea past the city's square
        float l = log2(ftPx * STEP), cell = exp2(floor(l) + 1.0), keep = smoothstep(1.0, 0.7, fract(l));
        if (d <= 0.0005) discard; // ground
        vec2 q = w / cell;
        // on screen the dots are round, however the map is turned or tipped
        vec2 i = floor(q + 0.5), o = inverse(mat2(dFdx(w), dFdy(w))) * (q - i) * cell;
        float tone = mix(0.17, 0.02, sqrt(d)), even = step(mod(i.x, 2.0) + mod(i.y, 2.0), 0.5);
        // the tone holds as dots go: those left take up the ink of those that shrink
        float r = cell / ftPx * dpr * sqrt(tone * 0.764 / (1.0 + 3.0 * keep) * mix(keep, 1.0, even));
        float ink = smoothstep(0.6, -0.6, length(o) - r) * min(1.0, r * 1.6);
        gl_FragColor = vec4(color, ink * opacity * 0.62);
        #include <colorspace_fragment>
      }`,
  });
  const g = new THREE.PlaneGeometry(4e6, 4e6).rotateX(-Math.PI / 2), mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = 4; mesh.frustumCulled = false;
  return { mesh, set(ftPx, dpr, opacity) { u.ftPx.value = ftPx; u.dpr.value = dpr; u.opacity.value = opacity; } };
}
