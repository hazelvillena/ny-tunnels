// Preview sheet of the pixel people: node tools/people-sheet.mjs <out.png> [scale]
import fs from 'fs';
import zlib from 'zlib';
import { sheet, SAMPLES, W, H, FACINGS, FRAMES } from '../src/people/pixel.js';

const out = process.argv[2] || 'people.png', S = +(process.argv[3] || 8), PAD = 6, BG = [237, 237, 235];
const sh = sheet(SAMPLES), cols = FACINGS.length * FRAMES.length;
// layout: each frame scaled S×, with a gap; then a strip of the idle 'se' frame at 1×, 2×, 3×
const fw = W * S + PAD * 2, fh = H * S + PAD * 2, strip = (W * 6 + PAD * 4);
const w = cols * fw + strip, h = SAMPLES.length * fh, img = new Uint8Array(w * h * 4);
for (let i = 0; i < w * h; i++) img.set([...BG, 255], i * 4);
const put = (x, y, rgba) => { if (rgba[3] && x >= 0 && y >= 0 && x < w && y < h) img.set(rgba, (y * w + x) * 4); };
const src = (x, y) => sh.data.subarray((y * sh.width + x) * 4, (y * sh.width + x) * 4 + 4);
for (let r = 0; r < SAMPLES.length; r++) for (let c = 0; c < cols; c++)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = src(c * W + x, r * H + y); for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) put(c * fw + PAD + x * S + dx, r * fh + PAD + y * S + dy, p); }
// true-size strip
for (let r = 0; r < SAMPLES.length; r++) { let x0 = cols * fw + PAD; for (const k of [1, 2, 3]) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = src(x, r * H + y); for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) put(x0 + x * k + dx, r * fh + fh - PAD - H * k + y * k + dy, p); } x0 += W * k + PAD; } }

const crc = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = ~0; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; }; })();
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(img.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 6, 0, 0, 0], 8);
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(out, w, h);
