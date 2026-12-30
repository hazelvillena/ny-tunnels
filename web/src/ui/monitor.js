// The sign inside a station: its next trains, live, lit dot by dot like the countdown clocks on the platforms. The first
// line is always the next train; the second goes through the ones after it. It lists the platforms on screen, so it
// follows you as you zoom in or open a level. Press it for every train.
import { minutes } from '../live/next.js';
import { fitBoard, paint, textDots, widthOf, bulletDots, lamp, fitted, linesTall, ROW, PAD, BULLET } from './led.js';
import { T } from '../theme.js';

const SHORT = 600, TURN = 4000, SLIDE = 55, REST = 1400; // px: a window lower than this gets the next train only; ms a train has the second line, a sliding name takes per dot and rests at its ends
const NOTES = { connecting: ['Connecting'], sim: ['No live times now', 'Trains are simulated'], none: ['No trains due', 'in the next 2 hours'] };

export function createMonitor(el, { colorFor, onOpen, still = false }) {
  const canvas = el.querySelector('canvas'), note = el.querySelector('.src');
  let fx = null, trains = [], state = '', key = '', turn = 0, turned = 0, since = 0, held = false, timer = 0, drawn = '';
  const shown = () => !document.hidden && el.checkVisibility();

  // the trains at the platforms on screen, once a second
  function read(now) {
    const list = fx.arrivals(), was = key;
    state = list ? (list.length ? 'live' : 'none') : fx.liveStatus() === 'connecting' ? 'connecting' : 'sim';
    trains = list || []; key = `${state}|${trains[0]?.stops}`;
    if (key !== was) { turn = 0; turned = since = now; }
    const live = state === 'live' || state === 'none';
    el.classList.toggle('live', live); note.textContent = live ? 'Live from the MTA' : state === 'sim' ? 'MTA feed out of reach' : 'MTA real-time';
    el.setAttribute('aria-label', trains.length ? `Next trains, live: ${trains.slice(0, 3).map(t => `${t.route}${t.express ? ' express' : ''} to ${t.to}, ${minutes(t.at, Date.now() / 1000)}`).join('; ')}. Show all trains` : `${NOTES[state].join(', ')}. Show all trains`);
  }
  // one line: "2. (6) Brooklyn Bridge    4min"
  function line(t, i, y, cols, now) {
    const b = bulletDots(t.route, t.express), n = `${i + 1}.`, due = minutes(t.at, Date.now() / 1000).replace(' ', ''), x0 = PAD + 9 + b.w + 4, x1 = cols - PAD - widthOf(due), room = x1 - 4 - x0;
    const to = fitted(t.to, room), over = still ? 0 : Math.max(0, widthOf(to) - room), at = (now - since) % (over * SLIDE + 2 * REST), x = x0 - (over ? Math.round(Math.min(over, Math.max(0, (at - REST) / SLIDE))) : 0);
    return { over, items: [{ x: PAD, y: y + 2, dots: textDots(n), color: T.led }, { x: PAD + 9, y, dots: b.dots, color: lamp(colorFor(t.route)) },
      { x, y: y + 2, dots: textDots(to), color: T.led, clip: [x0, x1 - 4] }, { x: x1, y: y + 2, dots: textDots(due), color: T.led }] };
  }
  function draw(now) {
    const dpr = Math.min(3, devicePixelRatio), { cols, pitch } = fitBoard(canvas.parentElement.clientWidth - 2 * canvas.offsetLeft, dpr), n = innerHeight < SHORT ? 1 : 2; if (cols < 1) return false;
    const after = Math.max(0, trains.length - 1);
    if (after > 1 && !held && !still && now - turned > TURN) { turn = (turn + 1) % after; turned = now; }
    turn = Math.min(turn, Math.max(0, after - 1));
    const lines = trains.length ? [[trains[0], 0], [trains[turn + 1], turn + 1]].slice(0, n).filter(([t]) => t).map(([t, i], y) => line(t, i, PAD + y * ROW, cols, now))
      : (NOTES[state] || []).slice(0, n).map((t, y) => ({ over: 0, items: [{ x: PAD + 1, y: PAD + y * ROW + 2, dots: textDots(t), color: T.led }] }));
    const items = lines.flatMap(l => l.items), pic = `${cols}|${pitch}|${n}|${dpr}|${items.map(i => `${i.x},${i.y},${i.color},${i.dots.length},${i.dots.slice(0, 40)}`)}|${trains.map(t => t.to + minutes(t.at, Date.now() / 1000))}|${turn}`;
    if (pic !== drawn) { drawn = pic; const rows = linesTall(n); Object.assign(canvas.style, { width: `${cols * pitch}px`, height: `${rows * pitch}px` }); paint(canvas, items, { cols, rows, pitch, off: T.ledOff, dpr }); }
    return lines.some(l => l.over);
  }
  let readAt = -1e9;
  function step() {
    clearTimeout(timer); let quick = false;
    if (fx && shown()) { const now = performance.now(); if (now - readAt > 900) { readAt = now; read(now); } quick = draw(now); }
    timer = setTimeout(step, quick ? SLIDE : 500);
  }
  for (const [on, off] of [['pointerenter', 'pointerleave'], ['focus', 'blur']]) { el.addEventListener(on, e => { held = e.pointerType !== 'touch'; }); el.addEventListener(off, () => { held = false; }); }
  el.addEventListener('click', onOpen);
  addEventListener('resize', () => { drawn = ''; step(); });
  // what is laid out below the sign keeps clear of it (app.css --hud-b)
  new ResizeObserver(() => document.documentElement.style.setProperty('--hud-b', `${Math.ceil(el.parentElement.getBoundingClientRect().bottom)}px`)).observe(el.parentElement);
  return { bind(next) { fx = next; key = drawn = ''; readAt = -1e9; step(); } };
}
