// Autoland in the game (autoland.js does the flying): K or the HUD's LAND button, shown while flying a fixed-wing plane
// more than 30 m up in free roam / open multiplayer (not in races). While it flies: "AUTOLAND · 3.2 km to runway" on the
// button (click = off), and the chosen road marked in the pin guide's magenta (a beacon at the touchdown point, a strip
// along the road). The whole map's road graph (assets/navigation.json.gz, as Directions uses) is fetched on first use;
// the chosen runway's tiles are loaded straight away so it can be checked early.
import * as THREE from 'three';
import { Autoland, isPlane, navRoads, landingSpec } from './autoland.js';
import { PIN_COLOR } from './minimap.js';
import { loadNavigation } from './loadnavigation.js';
import { fmtDist } from './units.js';
import { keyText, onKeys } from './keys.js';

export function createAutolandUI({ scene, world, hud, current, allowed, area = () => null }) {
  // the chosen runway's ground loads at once (the races' tile pinning; autoland never runs in a race)
  const pilot = new Autoland(world, null, points => { if (allowed()) pilot.world.setRaceLoadPoints?.(points); });
  const btn = Object.assign(document.createElement('button'), { id: 'autoland-btn', type: 'button', textContent: 'LAND', title: keyText('Autoland ({autoland})') });
  btn.style.cssText = 'display:none;pointer-events:auto;margin:0 0 6px;padding:4px 10px;border:1px solid #f8efdc80;border-radius:8px;' +
    'background:#0008;color:#fff;font:700 12px system-ui,sans-serif;letter-spacing:.04em;cursor:pointer;font-variant-numeric:tabular-nums;';
  onKeys(() => { btn.title = keyText('Autoland ({autoland})'); });
  hud.prepend(btn);
  btn.addEventListener('click', e => { e.preventDefault(); btn.blur(); toggle(); });

  // marker: built once, moved onto the chosen runway
  const mat = { color: PIN_COLOR, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide };
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 260, 20, 1, true), new THREE.MeshBasicMaterial({ ...mat, opacity: 0.28 }));
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
    new THREE.MeshBasicMaterial({ ...mat, opacity: 0.22, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  beacon.name = 'autoland-beacon'; strip.name = 'autoland-strip';
  beacon.renderOrder = strip.renderOrder = 5; beacon.visible = strip.visible = false;
  scene.add(beacon, strip);
  let shown = null;
  function mark(rw) {
    if (rw === shown) return;
    shown = rw;
    const L = landingSpec(pilot.v).need;
    beacon.position.set(rw.ax, rw.ay + 130, rw.az);
    strip.position.set(rw.tx, rw.y + 0.6, rw.tz);
    strip.rotation.set(-Math.atan(rw.grade), rw.yaw, 0, 'YXZ');
    strip.scale.set(Math.max(6, pilot.spec.span * 2), 1, L);
    beacon.updateMatrixWorld(); strip.updateMatrixWorld();
  }

  let loading = null, homeNav;
  const loadRoads = () => loading ??= loadNavigation()
    .then(data => { homeNav = navRoads(data); }).catch(() => { loading = null; });

  async function toggle() {
    if (pilot.active) { pilot.stop('Autoland off'); return; }
    const v = current();
    if (!isPlane(v)) { pilot.say(v, 'Autoland is for planes'); return; }
    if (!allowed()) { pilot.say(v, 'No autoland in races'); return; }
    if (v.mode !== 'air') { pilot.say(v, 'Autoland works in the air'); return; }
    const earth = area();
    if (!earth && !homeNav) {
      v.say?.('Finding a runway…', 10);
      await loadRoads();
      if (current() !== v || v.mode !== 'air' || !allowed() || pilot.active) return;
    }
    if (earth !== area()) return;
    pilot.world = earth || world;
    pilot.nav = earth ? navRoads(earth.network(v.pos,true)) : homeNav;
    pilot.start(v);
  }

  // each frame after the controls are read: the player's own stick / throttle / brakes take over; the HUD
  let label = '', show = false;
  function frame(input) {
    const v = current();
    if (pilot.active && (pilot.cancelled(input) || !allowed() || v !== pilot.v)) pilot.stop('Autoland off');
    const on = pilot.active;
    if (on) mark(pilot.rw);
    beacon.visible = strip.visible = on;
    const want = on || isPlane(v) && v.mode === 'air' && v.agl > 30 && allowed();
    if (want !== show) { btn.style.display = want ? '' : 'none'; show = want; }
    const text = on ? `AUTOLAND · ${pilot.phase === 'rollout' ? 'braking' : `${fmtDist(pilot.distance, { round: 100 })} to runway`}` : 'LAND';
    if (text !== label) { btn.textContent = label = text; btn.style.background = on ? '#a0168acc' : '#0008'; }
  }
  // before each physics step: the autopilot's controls
  function step(dt, input) { if (pilot.active) pilot.step(dt, current(), input); }
  function off() { if (pilot.active) pilot.stop('Autoland off'); }
  return { toggle, frame, step, off, pilot };
}
