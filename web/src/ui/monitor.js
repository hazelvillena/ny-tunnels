// The sign inside a station: its next trains, live, lit dot by dot like the countdown clocks on the platforms. The first
// line is always the next train; the second goes through the ones after it. It lists the platforms on screen, so it
// follows you as you zoom in or open a level. No live times, no sign. Press it for every train.
import { minutes } from '../live/next.js';
import { fitBoard, paint, textDots, widthOf, bulletWide, fitted, linesTall, ROW, PAD } from './led.js';
import { PHONE } from '../core/phone.js';
import { T, DARK_TEXT } from '../theme.js';

const TURN = 4000, SLIDE = 55, REST = 1400; // ms a train has the second line, a sliding name takes per dot and rests at its ends
const NONE = ['No trains due', 'in the next 2 hours'];

export function createMonitor(el, { colorFor, onOpen, still = false }) {
  const canvas = el.querySelector('canvas'), font = getComputedStyle(document.body).fontFamily;
  let fx = null, trains = [], key = '', turn = 0, turned = 0, since = 0, held = false, timer = 0, drawn = '';

  // the trains at the platforms on screen, once a second
  function read(now) {
    const list = fx.arrivals(), was = key;
    el.classList.toggle('live', !!list); trains = list || []; key = `${!!list}|${trains[0]?.stops}`;
    if (key !== was) { turn = 0; turned = since = now; }
    el.setAttribute('aria-label', `${trains.length ? `Next trains, live from the MTA: ${trains.slice(0, 3).map(t => `${t.route}${t.express ? ' express' : ''} to ${t.to}, ${minutes(t.at, Date.now() / 1000)}`).join('; ')}` : NONE.join(' ')}. Show all trains`);
  }
  // one line: "(6) Brooklyn Bridge    4 min"; the first is lit brightest and leaves room for the live lamp (app.css #monitor i)
  function line(t, y, cols, now) {
    const due = minutes(t.at, Date.now() / 1000), x0 = PAD + bulletWide(t.route) + 5, x1 = cols - PAD - 7 - widthOf(due), room = x1 - 6 - x0, color = y ? T.ledDim : T.led, top = PAD + y * ROW;
    const to = fitted(t.to, room), over = still ? 0 : Math.max(0, widthOf(to) - room), at = (now - since) % (over * SLIDE + 2 * REST), x = x0 - (over ? Math.round(Math.min(over, Math.max(0, (at - REST) / SLIDE))) : 0);
    return { over, bullet: { x: PAD, y: top, name: t.route, express: t.express, color: colorFor(t.route), ink: DARK_TEXT.has(t.route) ? T.ink : T.paper, font },
      items: [{ x, y: top + 2, dots: textDots(to), color, clip: [x0, x1 - 6] }, { x: x1, y: top + 2, dots: textDots(due), color }] };
  }
  function draw(now) {
    const dpr = Math.min(3, devicePixelRatio), { cols, pitch } = fitBoard(el.clientWidth), n = PHONE.matches ? 1 : 2; if (cols < 1) return false;
    const after = Math.max(0, trains.length - 1);
    if (after > 1 && !held && !still && now - turned > TURN) { turn = (turn + 1) % after; turned = now; }
    turn = Math.min(turn, Math.max(0, after - 1));
    const lines = trains.length ? [trains[0], trains[turn + 1]].slice(0, n).filter(Boolean).map((t, y) => line(t, y, cols, now))
      : NONE.slice(0, n).map((t, y) => ({ over: 0, items: [{ x: PAD + 1, y: PAD + y * ROW + 2, dots: textDots(t), color: T.ledDim }] }));
    const items = lines.flatMap(l => l.items), pic = `${cols}|${pitch}|${n}|${dpr}|${items.map(i => i.x)}|${trains.map(t => t.route + t.to + minutes(t.at, Date.now() / 1000))}|${turn}`;
    if (pic !== drawn) { drawn = pic; const rows = linesTall(n); Object.assign(canvas.style, { width: `${cols * pitch}px`, height: `${rows * pitch}px` }); paint(canvas, items, lines.flatMap(l => l.bullet || []), { cols, rows, pitch, dpr }); }
    return lines.some(l => l.over);
  }
  let readAt = -1e9;
  function step() {
    clearTimeout(timer); let quick = false;
    if (fx && !document.hidden) { const now = performance.now(); if (now - readAt > 900) { readAt = now; read(now); } quick = el.checkVisibility() && draw(now); }
    timer = setTimeout(step, quick ? SLIDE : 500);
  }
  for (const [on, off] of [['pointerenter', 'pointerleave'], ['focus', 'blur']]) { el.addEventListener(on, e => { held = e.pointerType !== 'touch'; }); el.addEventListener(off, () => { held = false; }); }
  el.addEventListener('click', onOpen);
  addEventListener('resize', () => { drawn = ''; step(); });
  // what is laid out below the sign keeps clear of it (app.css --hud-b)
  new ResizeObserver(() => document.documentElement.style.setProperty('--hud-b', `${Math.ceil(el.parentElement.getBoundingClientRect().bottom)}px`)).observe(el.parentElement);
  return { bind(next) { fx = next; key = drawn = ''; readAt = -1e9; step(); } };
}
