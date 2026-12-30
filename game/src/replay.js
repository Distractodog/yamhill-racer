// The replay's view: plays replaybuffer.js on the real model while the game stands still, from four angles, then puts every
// part back exactly. main.js opens it and holds the game; loaded when first used.
import * as THREE from 'three';
import { isKey, keyText, onKeys } from './keys.js';
import { keepPose } from './replaybuffer.js';
const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./photomode.css', import.meta.url).href;
document.head.append(css);
const ANGLES = [['behind', 'Behind'], ['front', 'Front'], ['roadside', 'Roadside'], ['above', 'Above']];
const STOP = 2.6, WAIT = 12;             // seconds of driving per roadside place; the longest wait for ground
const clamp = THREE.MathUtils.clamp, UP = new THREE.Vector3(0, 1, 0);

// ready(x, z): the ground there is loaded · groundAt(x, z, y) · trees(x, z, r, cb) · close(): back to the game
export function createReplay({ camera, buffer, vehicle, ready, groundAt, trees, close }) {
  const root = document.createElement('section');
  root.id = 'replay-view'; root.className = 'stage-panel'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Replay');
  root.innerHTML = `<div class="stage-row">${ANGLES.map(([id, name]) => `<button type="button" data-angle="${id}" aria-pressed="false">${name}</button>`).join('')}</div>
    <div class="stage-row"><button type="button" class="replay-play">Pause</button><input class="replay-time" type="range" min="0" step="0.05" aria-label="Time in the replay"><output></output><button type="button" class="replay-slow" aria-pressed="false">Slow motion</button><button type="button" class="replay-done">Done</button></div>
    <p class="stage-help"></p><p class="stage-status" role="status"></p>`;
  document.body.append(root);
  const $ = c => root.querySelector(c), play = $('.replay-play'), slider = $('.replay-time'), slow = $('.replay-slow'), status = $('.stage-status');
  const name = () => { $('.stage-help').textContent = keyText('{camera} next angle · Space pauses · {replay} or Esc ends'); };
  name(); onKeys(name);
  const at = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, 1), eye = new THREE.Vector3(), look = new THREE.Vector3(), q = new THREE.Quaternion(), f = new THREE.Vector3(), p = new THREE.Vector3();
  const spot = { k: null, eye: new THREE.Vector3() }, home = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 70 };
  let kept = null, from = 0, to = 0, t = 0, angle = 0, playing = true, leaving = false, waited = 0, size = 6, shown = '';
  const actor = {};
  const paint = () => { root.querySelectorAll('[data-angle]').forEach((b, i) => b.setAttribute('aria-pressed', i === angle)); slow.setAttribute('aria-pressed', slow.on === true); };
  function setAngle(i) { angle = i; spot.k = null; paint(); }
  function toggle() { if (t >= to) { t = from; playing = true; } else playing = !playing; }
  root.addEventListener('click', e => { const i = ANGLES.findIndex(a => a[0] === e.target.dataset?.angle); if (i >= 0) setAngle(i); });
  play.addEventListener('click', toggle); slow.addEventListener('click', () => { slow.on = !slow.on; paint(); }); $('.replay-done').addEventListener('click', () => close());
  slider.addEventListener('input', () => { t = from + +slider.value; playing = false; });
  // the way the vehicle points, averaged over about a second so a spin or a bounce does not throw the camera about
  function heading(when) {
    dir.set(0, 0, 0);
    for (let i = -4; i <= 2; i++) { f.set(0, 0, 1).applyQuaternion(buffer.turn(clamp(when + i * .15, from, to), q)); f.y = 0; dir.add(f); }
    if (dir.lengthSq() < .01) dir.set(0, 0, 1); dir.normalize();
  }
  // a place beside the way driven in this stretch, on the side and at the distance with the fewest trees between
  function roadside() {
    const k = Math.floor((t - from) / STOP); if (spot.k === k) return; spot.k = k;
    const start = from + k * STOP, end = Math.min(to, start + STOP), mid = (start + end) / 2;
    heading(mid); buffer.place(mid, p); const sx = -dir.z, sz = dir.x; let least = Infinity;
    const long = buffer.place(start, f).distanceTo(buffer.place(end, look)), off = Math.max(size * 1.3, Math.min(long * .22, size * 9));
    for (const [side, m] of [[1, 1], [-1, 1], [1, .6], [-1, .6], [1, 1.6], [-1, 1.6]]) {
      const x = p.x + sx * off * m * side, z = p.z + sz * off * m * side, ground = groundAt(x, z, p.y); let cost = Math.abs(m - 1) + Math.max(0, ground - p.y) * .3;
      for (let i = 0; i <= 6; i++) {
        buffer.place(start + (end - start) * i / 6, look);
        for (let n = 0; n < 5; n++) { const s = n / 5; trees(x + (look.x - x) * s, z + (look.z - z) * s, n ? 2.5 : 4, () => { cost += n ? 1 : 3; }); }
      }
      if (cost < least) { least = cost; spot.eye.set(x, Math.max(ground + 1.5, p.y + size * .12), z); }
    }
  }
  function view() {
    camera.up.copy(UP); let fov = 60;
    const kind = ANGLES[angle][0]; look.copy(at); look.y += size * .08;
    if (kind === 'roadside') { roadside(); eye.copy(spot.eye); fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(size * .85 / eye.distanceTo(at))), 9, 65); }
    else {
      heading(t);
      if (kind === 'behind') { eye.copy(at).addScaledVector(dir, -size); eye.y += size * .33; look.addScaledVector(dir, size * .4); }
      else if (kind === 'front') { eye.copy(at).addScaledVector(dir, size * 1.05); eye.x -= dir.z * size * .4; eye.z += dir.x * size * .4; eye.y += size * .2; }
      else { eye.copy(at); eye.y += size * 3.2; camera.up.copy(dir); }
    }
    eye.y = Math.max(eye.y, groundAt(eye.x, eye.z, Math.max(at.y, eye.y)) + .6);
    camera.position.copy(eye); camera.lookAt(look);
    if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }
  // ready also around the place, as the game needs it to drive on
  const around = v => ready(v.x, v.z) && [[250, 0], [-250, 0], [0, 250], [0, -250]].every(([x, z]) => ready(v.x + x, v.z + z));
  const say = text => { if (text !== shown) { shown = text; status.textContent = text; } };
  // the burnt look of a crashed aircraft only from the crash on
  let burnt = false, was = 0;
  const burn = on => { if (on !== burnt) { burnt = on; vehicle().mesh.userData.wreck?.(on); } };
  function restore() { if (kept) { burn(vehicle().mode === 'crashed'); kept.restore(); const cut = vehicle().mesh.userData.breakup; cut?.sync(was); kept = null; } }
  return {
    kind: 'replay', root, get focus() { return leaving ? vehicle().renderPos : at; }, get time() { return t - from; }, get length() { return to - from; }, get angle() { return ANGLES[angle][0]; },
    // the vehicle as shown, for its shadow on the ground
    get actor() { return leaving ? vehicle() : actor.it; }, seek(s) { t = from + clamp(s, 0, to - from); playing = false; },
    open() {
      const v = vehicle(), span = buffer.span();
      if (!span || buffer.mesh !== v.mesh || span[1] - span[0] < 1) return false;
      [from, to] = span; t = from; angle = 0; playing = true; leaving = false; waited = 0; slow.on = false; spot.k = null; shown = ''; status.textContent = '';
      size = v.cam?.jet ? 15 * (v.cam.chaseDistance ?? 1) : (v.cam?.dist ?? 5.4) * 1.1;
      home.p.copy(camera.position); home.q.copy(camera.quaternion); home.fov = camera.fov;
      burnt = v.mode === 'crashed'; was = v.mesh.userData.breakup?.burnt || 0; kept = keepPose(buffer.nodes);
      actor.it = Object.create(v, { renderPos: { value: at }, renderQuat: { value: new THREE.Quaternion() } });
      slider.max = (to - from).toFixed(2); root.hidden = false; paint(); buffer.place(t, at);
      return true;
    },
    // false: not yet. The ground at the vehicle may have been let go while the replay was somewhere else
    leave() {
      if (leaving) return false;
      restore(); leaving = true; camera.position.copy(home.p); camera.quaternion.copy(home.q);
      return around(vehicle().pos);
    },
    end() { restore(); root.hidden = true; if (root.contains(document.activeElement)) document.activeElement.blur(); camera.up.copy(UP); camera.position.copy(home.p); camera.quaternion.copy(home.q); camera.fov = home.fov; camera.updateProjectionMatrix(); },
    keydown(e) {
      if (e.repeat) return true;
      if (e.code === 'Escape' || isKey(e, 'replay')) close(); else if (isKey(e, 'camera')) setAngle((angle + 1) % ANGLES.length); else if (e.code === 'Space') toggle(); else return false;
      return true;
    },
    keyup() {}, letGo() {},
    pose(dt) {
      if (leaving) return;
      buffer.place(t, at);
      if (playing && !ready(at.x, at.z) && waited < WAIT) { waited += dt; say('Loading the ground here…'); } else {
        say(''); if (playing) t = Math.min(to, t + dt * (slow.on ? .25 : 1));
      }
      if (t >= to) playing = false;
      burn(buffer.wrecked(t)); buffer.pose(t, i => kept.shown(i)); vehicle().mesh.userData.breakup?.sync(buffer.burnt(t)); buffer.place(t, at); buffer.turn(t, actor.it.renderQuat);
      const label = playing ? 'Pause' : t >= to ? 'Play again' : 'Play'; if (play.textContent !== label) play.textContent = label;
      const s = (t - from).toFixed(1); if (slider.nextElementSibling.textContent !== s + ' s') { slider.nextElementSibling.textContent = s + ' s'; slider.value = t - from; }
    },
    frame() {
      if (leaving) { camera.position.copy(home.p); camera.quaternion.copy(home.q); say('Loading the ground here…'); if (around(vehicle().pos)) close(true); return; }
      view();
    },
  };
}
