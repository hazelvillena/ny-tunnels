// Near me: where you really are, on the map and on the station's drawing. It asks only when you press the button; the
// position stays in this page (nothing is sent or stored) and goes when you press again.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { projector, nearest, far } from '../data/where.js';

const HERE = 1500, CITY = 5280 * 6; // ft: at a station; too far from any to be near one

export function createNear(button, { scene, data, index, say, onFound, onMove, geo = navigator.geolocation }) {
  const xy = projector(data);
  let watch = null, first = true, spot = null;
  const el = document.createElement('div'); el.className = 'here'; el.innerHTML = '<i></i><b>You</b>';
  const pin = new CSS2DObject(el); pin.center.set(0.5, 0.5); pin.visible = false; scene.add(pin);
  // how sure the phone is: a ring on the ground
  const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([...Array(72)].map((_, i) => new THREE.Vector3(Math.cos(i / 36 * Math.PI), 0, Math.sin(i / 36 * Math.PI)))), new THREE.LineBasicMaterial({ color: '#18181a', transparent: true, opacity: 0.55 }));
  ring.visible = false; scene.add(ring);

  function at(p) {
    const [x, y] = xy(p.coords.latitude, p.coords.longitude), sure = Math.max(15, p.coords.accuracy * 3.281), n = nearest(index, x, y);
    button.classList.remove('busy');
    if (n.d > CITY) { stop(); say(`The nearest station is ${n.e.name}, ${far(n.d)} from you.`); return; }
    spot = { x, y, sure }; pin.position.set(x, 0, -y); ring.position.set(x, 0.5, -y); ring.scale.set(sure, 1, sure); pin.visible = ring.visible = true;
    onMove(spot);
    if (!first) return; first = false;
    const there = n.d < HERE;
    say(there ? `You’re at ${n.e.name}, give or take ${far(sure)}.` : `${n.e.name} is nearest, ${far(n.d)} away.`);
    onFound(n.e, spot, there);
  }
  function failed(e) {
    if (spot) return; // a fix came before; underground, later ones often fail
    stop(); say(e.code === 1 ? 'Location is off for this page. You can turn it on in your browser’s site settings.' : 'Couldn’t find you. Try again above ground.');
  }
  function start() {
    if (!geo) { say('This browser can’t share a location.'); return; }
    first = true; button.classList.add('busy'); button.setAttribute('aria-pressed', 'true');
    watch = geo.watchPosition(at, failed, { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 });
  }
  function stop() {
    if (watch !== null) geo.clearWatch(watch);
    watch = null; spot = null; pin.visible = ring.visible = false; button.classList.remove('busy'); button.setAttribute('aria-pressed', 'false'); onMove(null);
  }
  button.addEventListener('click', () => (button.getAttribute('aria-pressed') === 'true' ? stop() : start()));
  return { get spot() { return spot; } };
}
