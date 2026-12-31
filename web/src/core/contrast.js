// the contrast between two hex colours, 1 (the same) to 21 (WCAG 2.2)
const light = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => { const [lo, hi] = [light(a), light(b)].sort((x, y) => x - y); return (hi + 0.05) / (lo + 0.05); };
