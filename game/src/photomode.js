// Photo mode: the game stands still while a free camera flies around the vehicle. Field of view, a preview of another
// time of day (put back afterwards), the picture as a PNG without any of the screen's text, and the system's share sheet
// where the browser has one. main.js opens it and holds the game; loaded when first used.
import * as THREE from 'three';
import { isKey, keyDown, keyText, onKeys } from './keys.js';
const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./photomode.css', import.meta.url).href;
document.head.append(css);
const RANGE = 300;                       // metres from the vehicle: its ground must stay loaded
const WIDTH = 2560;                      // the saved picture is at least this wide
const clamp = THREE.MathUtils.clamp;

// at(): the vehicle's place · groundAt(x, z, y) · draw(camera): the scene as the game draws it · timeLocked(): the clock is
// shared with other players · hidden: names of objects that are guidance, not world · close(): back to the game
export function createPhotoMode({ camera, renderer, canvas, scene, at, groundAt, draw, atmosphere, timeLocked, hidden, close }) {
  const root = document.createElement('section');
  root.id = 'photo-mode'; root.className = 'stage-panel'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Photo mode');
  root.innerHTML = `<div class="stage-row"><label for="photo-fov">Zoom</label><input id="photo-fov" type="range" min="12" max="110" step="1"><output for="photo-fov"></output>
      <label for="photo-time">Time of day</label><input id="photo-time" type="range" min="0" max="3000" step="10"><output for="photo-time"></output></div>
    <p class="stage-help"></p>
    <div class="stage-row"><button type="button" class="photo-save">Save photo</button><button type="button" class="photo-share" hidden>Share</button><button type="button" class="photo-hide">Hide this bar</button><button type="button" class="photo-done">Done</button></div>
    <p class="stage-status" role="status"></p>`;
  document.body.append(root);
  const $ = c => root.querySelector(c), fov = $('#photo-fov'), time = $('#photo-time'), status = $('.stage-status'), help = $('.stage-help');
  const name = () => { help.textContent = keyText('{flyForward} {flyLeft} {flyBack} {flyRight} move · {flyUp} / {flyDown} up and down · {flyFast} faster · drag to look · {photoTake} saves · Esc ends'); };
  name(); onKeys(name);
  const held = new Set(), dir = new THREE.Vector3();
  let yaw = 0, pitch = 0, drag = null, own = null, clock = 0, start = 0, busy = false, noteT = 0, last = null, padWas = [];
  const show = () => {
    fov.value = camera.fov; fov.nextElementSibling.textContent = `${Math.round(camera.fov)}°`;
    time.value = atmosphere.time; time.nextElementSibling.textContent = atmosphere.phases.find(p => p.id === atmosphere.phase)?.name || ''; time.disabled = timeLocked();
  };
  const say = text => { status.textContent = text; noteT = 5; };
  fov.addEventListener('input', () => { camera.fov = +fov.value; camera.updateProjectionMatrix(); show(); });
  time.addEventListener('input', () => {
    if (timeLocked()) return;
    if (!own) { own = { ...atmosphere.own }; clock = atmosphere.time; }
    if (!atmosphere.settings.cycle) atmosphere.set({ cycle: true }, false);
    atmosphere.jump(+time.value); show();
  });
  const pointer = {
    pointerdown: e => { e.preventDefault(); document.activeElement?.blur?.(); if (root.classList.contains('away')) root.classList.remove('away'); drag = e.pointerId; canvas.setPointerCapture(e.pointerId); },
    pointermove: e => { if (drag !== e.pointerId) return; const k = .0045 * camera.fov / 70; yaw += e.movementX * k; pitch = clamp(pitch + e.movementY * k, -1.5, 1.5); },
    pointerup: () => { drag = null; }, pointercancel: () => { drag = null; }, contextmenu: e => e.preventDefault(),
    wheel: e => { e.preventDefault(); camera.fov = clamp(camera.fov * Math.exp(e.deltaY * .001), 12, 110); camera.updateProjectionMatrix(); show(); },
  };
  async function picture() {
    const ratio = renderer.getPixelRatio(), gone = [];
    for (const n of hidden) { const o = scene.getObjectByName(n); if (o?.visible) { o.visible = false; gone.push(o); } }
    let promise;
    try {
      renderer.setPixelRatio(clamp(WIDTH / innerWidth, Math.max(1, devicePixelRatio), 4)); draw(camera);
      promise = new Promise((done, fail) => canvas.toBlob(b => (b ? done(b) : fail(Error('No picture'))), 'image/png'));       // the bitmap is taken now, before the next frame
    } finally { renderer.setPixelRatio(ratio); for (const o of gone) o.visible = true; draw(camera); }
    const d = new Date(), two = n => String(n).padStart(2, '0');
    return new File([await promise], `yamhill-racer-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.png`, { type: 'image/png' });
  }
  const canShare = file => { try { return !!navigator.canShare?.({ files: [file] }); } catch { return false; } };
  $('.photo-share').hidden = !canShare(new File(['x'], 'x.png', { type: 'image/png' }));
  async function take(share) {
    if (busy) return; busy = true;
    try {
      const file = last = await picture();
      if (share) await navigator.share({ files: [file], title: 'Yamhill Racer' });
      else {
        const url = URL.createObjectURL(file), a = Object.assign(document.createElement('a'), { href: url, download: file.name });
        a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); say('Photo saved to your downloads.');
      }
    } catch (e) { if (e.name !== 'AbortError') say('The photo could not be made. Try again.'); } finally { busy = false; }
  }
  $('.photo-save').addEventListener('click', () => take(false)); $('.photo-share').addEventListener('click', () => take(true));
  $('.photo-hide').addEventListener('click', e => { root.classList.add('away'); e.currentTarget.blur(); }); $('.photo-done').addEventListener('click', () => close());
  return {
    kind: 'photo', root, get last() { return last; }, get focus() { return at(); },
    open() {
      held.clear(); own = null; start = camera.fov; status.textContent = ''; root.hidden = false; root.classList.remove('away');
      camera.getWorldDirection(dir); yaw = Math.atan2(-dir.x, -dir.z); pitch = Math.asin(clamp(dir.y, -1, 1));
      for (const type in pointer) canvas.addEventListener(type, pointer[type], { passive: false });
      show();
    },
    end() {
      for (const type in pointer) canvas.removeEventListener(type, pointer[type]);
      root.hidden = true; if (root.contains(document.activeElement)) document.activeElement.blur();
      if (own) { atmosphere.set(own, false); atmosphere.jump(clock); own = null; }
      camera.fov = start; camera.updateProjectionMatrix(); last = null;
    },
    keydown(e) {
      if (e.code === 'Escape' || isKey(e, 'photo')) { if (!e.repeat) close(); return true; }
      if (isKey(e, 'photoTake') && !(e.target.closest?.('.stage-panel button'))) { if (!e.repeat) take(false); return true; }
      held.add(e.code); return false;
    },
    keyup(e) { held.delete(e.code); }, letGo() { held.clear(); drag = null; },
    frame(dt, gp) {
      if (noteT > 0 && (noteT -= dt) <= 0) status.textContent = '';
      const k = id => (keyDown(id, held) ? 1 : 0), axis = i => (Math.abs(gp?.axes[i] || 0) > .15 ? gp.axes[i] : 0), b = i => gp?.buttons[i]?.value || 0;
      let x = k('flyRight') - k('flyLeft') + axis(0), z = k('flyBack') - k('flyForward') + axis(1), y = k('flyUp') - k('flyDown') + b(7) - b(6);
      yaw -= axis(2) * dt * 1.8 * camera.fov / 70; pitch = clamp(pitch - axis(3) * dt * 1.4 * camera.fov / 70, -1.5, 1.5);
      if (b(0) > .5 && !padWas[0]) take(false);
      padWas = [b(0) > .5];
      camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.up.set(0, 1, 0);
      if (x || y || z) {
        dir.set(x, 0, z).applyQuaternion(camera.quaternion); dir.y += y;
        camera.position.addScaledVector(dir, dt * (k('flyFast') ? 45 : 9));
      }
      const v = at(), d = camera.position.distanceTo(v);
      if (d > RANGE) camera.position.sub(v).multiplyScalar(RANGE / d).add(v);
      camera.position.y = Math.max(camera.position.y, groundAt(camera.position.x, camera.position.z, camera.position.y) + .25);
    },
  };
}
