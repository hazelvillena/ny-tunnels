// Preview sheet of the people library, four views each: node tools/people-sheet.mjs <out.png> [scale]
import fs from 'fs';
import zlib from 'zlib';
import { drawFrame, W, H } from '../src/people/pixel.js';
import { PERSONAS, dress } from '../src/people/cast.js';

const out = process.argv[2] || 'people.png', S = +(process.argv[3] || 4), PER = 6, BG = [251, 250, 246];
const VIEWS = [['se', 'idle'], ['se', 'w0'], ['ne', 'idle'], ['sw', 'w3']]; // front, stepping, back, the other way
const rows = Math.ceil(PERSONAS.length / PER), w = PER * VIEWS.length * W * S, h = rows * H * S, img = new Uint8Array(w * h * 4);
for (let i = 0; i < w * h; i++) img.set([...BG, 255], i * 4);
PERSONAS.forEach((p, i) => VIEWS.forEach(([facing, frame], j) => {
  const f = drawFrame(dress(p.id, i + 1), facing, frame), x0 = ((i % PER) * VIEWS.length + j) * W * S, y0 = Math.floor(i / PER) * H * S;
  for (let y = 0; y < H * S; y++) for (let x = 0; x < W * S; x++) { const q = ((y / S | 0) * W + (x / S | 0)) * 4; if (f[q + 3]) img.set(f.subarray(q, q + 4), ((y0 + y) * w + x0 + x) * 4); }
}));

const crc = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = ~0; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; }; })();
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(img.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 6, 0, 0, 0], 8);
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(out, w, h);
