// Keyboard + pointer → intents. Screen-relative movement: W is "up the screen". No three.js.
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
export const ACTIONS = { PageUp: 'levelUp', PageDown: 'levelDown', BracketLeft: 'cutBack', BracketRight: 'cutOn', Slash: 'find', KeyE: 'interact', Space: 'interact', KeyQ: 'rotL', KeyR: 'rotR', KeyM: 'map', KeyT: 'truth', KeyL: 'labels', KeyY: 'yell', KeyX: 'toss', KeyC: 'check', Escape: 'back', Equal: 'zoomIn', Minus: 'zoomOut', KeyF: 'reset', Digit1: 'v1', Digit2: 'v2', Digit3: 'v3', Digit4: 'v4' };

export function createInput(target = window) {
  const down = new Set();
  const handlers = new Map();
  const typing = e => /input|textarea|select/i.test(e.target?.tagName || '') && e.target.type !== 'range';
  target.addEventListener('keydown', e => {
    if (typing(e) || e.metaKey || e.ctrlKey) return;
    if (MOVE[e.code]) { down.add(e.code); e.preventDefault(); return; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { down.add('Shift'); return; }
    const a = e.key === '?' ? 'help' : ACTIONS[e.code];
    if (a && (!e.repeat || /^cut/.test(a))) { (handlers.get(a) || []).forEach(fn => fn(e)); if (/^(Space|Slash|Page)/.test(e.code)) e.preventDefault(); }
  });
  target.addEventListener('keyup', e => { down.delete(e.code); if (e.key === 'Shift') down.delete('Shift'); });
  target.addEventListener('blur', () => down.clear());
  return {
    // screen-space intent: x right, y up
    intent() {
      let x = 0, y = 0;
      for (const k of down) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; }
      return { x: Math.sign(x), y: Math.sign(y), run: down.has('Shift') };
    },
    on(action, fn) { if (!handlers.has(action)) handlers.set(action, []); handlers.get(action).push(fn); },
    clear: () => down.clear(),
    active: () => [...down].some(k => MOVE[k]),
  };
}

// Screen intent → complex-frame direction, given the screen's right and up vectors in that frame.
export function screenToFrame(intent, right, up) {
  const u = intent.x * right[0] + intent.y * up[0], v = intent.x * right[1] + intent.y * up[1];
  const len = Math.hypot(u, v);
  return len > 1e-6 ? { u: u / len, v: v / len } : { u: 0, v: 0 };
}
