// JS view of the design tokens in styles/tokens.css, so drawings and UI share one palette.
const css = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
const v = (name, fallback) => (css && css.getPropertyValue(name).trim()) || fallback;
export const T = {
  bg: v('--bg', '#ededeb'), surface: v('--surface', '#f7f7f5'), ink: v('--ink', '#18181a'), quiet: v('--quiet', '#6c6c6e'),
  rule: v('--rule', '#d2d2cf'), accent: v('--accent', '#e0362c'), yellow: v('--yellow', '#e4b420'), teal: v('--teal', '#2f6f68'),
  paper: v('--surface-2', '#ffffff'), earth: v('--earth', '#e9dcc2'),
  cut: v('--cut', '#fbfaf6'), shade: v('--shade', '#1f2550'),
  sourced: v('--sourced', '#1f9e89'), derived: v('--derived', '#3f74d8'), estimated: v('--estimated', '#f0a818'), artistic: v('--artistic', '#d24f9e'),
  led: v('--led', '#35f05a'), ledOff: v('--led-off', '#242826'),
};
// MTA bullets in the yellow trunk (N Q R W) take black text; all others white (Graphics Standards Manual, 1970).
export const DARK_TEXT = new Set(['N', 'Q', 'R', 'W']);
