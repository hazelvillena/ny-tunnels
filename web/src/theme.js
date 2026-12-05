// JS view of the design tokens in styles/tokens.css, so drawings and UI share one palette.
const css = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
const v = (name, fallback) => (css && css.getPropertyValue(name).trim()) || fallback;
export const T = {
  bg: v('--bg', '#ededeb'), surface: v('--surface', '#f7f7f5'), ink: v('--ink', '#18181a'), quiet: v('--quiet', '#6c6c6e'),
  rule: v('--rule', '#d2d2cf'), accent: v('--accent', '#b4483c'), yellow: v('--yellow', '#e4b420'), teal: v('--teal', '#2f6f68'),
};
