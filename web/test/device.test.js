// The device judge (evals/device): a sound visit scores well, each planted fault is caught, and nothing unmeasured is scored.
import { describe, it, expect } from 'vitest';
import bar from '../evals/device/bar.json';
import { QUESTIONS, readings, score } from '../evals/device/score.js';

const good = () => ({ ready: 900, device: { dpr: 2 }, steps: { 'open a station': { ms: 900, freeze: 60 }, 'station, slide': { fps: 60, late: 0, p95: 17, sharp: 2 }, 'station, turn': { fps: 60, late: 1, p95: 17, sharp: 2 }, 'one drawing': { n: 40, p95: 5 } } });
const judge = (r, real = true, extra = {}) => score({ ...readings(r), ...extra }, { kind: 'desktop', real });

describe('the device judge', () => {
  it('passes a sound visit', () => { const s = judge(good()); for (const q of ['opens', 'smooth', 'quality', 'light']) expect(s[q].mark).toBe(5); });
  it.each([
    ['one bad gesture among good ones', 'smooth', r => { r.steps['station, turn'].late = 50; }],
    ['a freeze on the way into a station', 'opens', r => { r.steps['open a station'].freeze = 1300; }],
    ['speed bought with a blurred drawing', 'quality', r => { r.steps['station, slide'].sharp = 1; }],
    ['a drawing too dear for the screen', 'light', r => { r.steps['one drawing'].p95 = 40; }],
  ])('catches %s', (_, q, plant) => { const r = good(); plant(r); expect(judge(r)[q].mark).toBeLessThanOrEqual(2); });
  it('catches memory a visit leaves behind', () => expect(judge(good(), true, { leak_mb: { v: 40 } }).light.mark).toBe(1));
  it('scores no speed from emulated graphics', () => { const s = judge(good(), false); expect(s.smooth.mark).toBe(null); expect(s.quality.mark).toBe(null); });
  it('has limits that run one way, for both devices', () => { for (const q of Object.keys(QUESTIONS)) for (const r of Object.values(bar[q] || {})) for (const k of ['phone', 'desktop']) { expect(r[k]).toHaveLength(4); r[k].reduce((a, b) => { expect(r.better === 'high' ? a > b : a < b).toBe(true); return b; }); } });
});
