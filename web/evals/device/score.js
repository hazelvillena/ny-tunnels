// From what was measured to a score of 1 to 5 for each question. The lowest reading is the score: nothing is averaged away.
import bar from './bar.json' with { type: 'json' };
export const QUESTIONS = { opens: 'Opens fast', smooth: 'Moves smoothly', quality: 'Keeps the drawing', light: 'Goes easy on the device', clean: 'Looks clean' };
const GESTURE = /slide|zoom|turn|cut|walk/;

// a journey's steps (probe.js) as the readings of bar.json
export function readings({ steps, device, ready }) {
  const moves = Object.entries(steps).filter(([k, v]) => GESTURE.test(k) && v.fps), top = f => moves.reduce((a, b) => (f(b[1]) > f(a[1]) ? b : a)), timed = Object.values(steps).filter(v => v.sharp), opens = Object.values(steps).filter(v => v.freeze !== undefined), out = {};
  const put = (k, v, at) => { if (Number.isFinite(v)) out[k] = { v: +v.toFixed(1), at }; };
  if (ready) put('ready_s', ready / 1000);
  if (opens.length) { put('station_s', Math.max(...opens.map(o => o.ms)) / 1000); put('freeze_ms', Math.max(...opens.map(o => o.freeze))); }
  if (moves.length) { let w = top(v => v.late); put('late_pct', w[1].late, w[0]); w = top(v => v.p95); put('p95_ms', w[1].p95, w[0]); }
  if (timed.length) put('sharp_pct', 100 * Math.min(...timed.map(v => v.sharp)) / device.dpr);
  if (steps['one drawing']?.n) put('drawing_ms', steps['one drawing'].p95);
  return out;
}
export const mark = (rule, kind, v) => { const i = rule[kind].findIndex(l => (rule.better === 'high' ? v >= l : v <= l)); return i < 0 ? 1 : 5 - i; };

// kind: phone or desktop; real: did a real device's own graphics chip draw it
export function score(got, { kind, real }) {
  const out = {};
  for (const q of Object.keys(QUESTIONS)) {
    const rows = Object.entries(bar[q] || {}).map(([k, rule]) => ({ k, what: rule.what, ...(got[k] && (real || !rule.real) ? { ...got[k], mark: mark(rule, kind, got[k].v) } : { blank: true }) })), said = rows.filter(r => !r.blank);
    out[q] = { mark: said.length ? Math.min(...said.map(r => r.mark)) : null, partial: said.length < rows.length, rows };
  }
  return out;
}
