import { test, expect } from 'vitest';
import { biasFt } from '../src/render/light.js';

// a floor seen from the iso camera is drawn this far behind itself, per foot of pixel: its slope across one
const SET_BACK = Math.SQRT2;

test('a floor never shades itself, however coarse the drawing', () => {
  for (const texel of [0.1, 0.56, 1.1, 4]) for (const px of [0.1, 0.35, 0.7, 1.43, 4]) expect(biasFt(texel, px)).toBeGreaterThan(SET_BACK * px + texel);
});
