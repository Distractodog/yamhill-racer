// Looking around with the mouse: hold the right button (the middle one in a vehicle whose right button fires), or lock
// the mouse to the view. It only turns the finished camera of this frame, so driving and the chase camera are untouched.
// Saved as `yr-look-1` { mode: 'hold' | 'lock' | 'off', speed: 0.2..3 }.
import * as THREE from 'three';
import { headPose } from './insideview.js';
const KEY = 'yr-look-1', MODES = ['hold', 'lock', 'off'];
const clamp = THREE.MathUtils.clamp;

export function readLook(storage) {
  const s = { mode: 'hold', speed: 1 };
  try { const v = JSON.parse(storage?.getItem(KEY) || 'null'); if (MODES.includes(v?.mode)) s.mode = v.mode; if (Number.isFinite(v?.speed)) s.speed = clamp(v.speed, .2, 3); } catch {}
  return s;
}

// blocked(): a menu or another view has the mouse · fires(): the right button is the missile's now
export function createMouseLook({ canvas, blocked, fires, storage = null }) {
  const settings = readLook(storage), doc = canvas.ownerDocument || document;
  let yaw = 0, pitch = 0, holding = null, idle = 0;
  const turn = new THREE.Quaternion(), side = new THREE.Vector3(), offset = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), local = new THREE.Quaternion(), pose = { yaw: 0, pitch: 0, side: 0, forward: 0 };
  const locked = () => doc.pointerLockElement === canvas;
  function move(dx, dy) {
    yaw = clamp(yaw - dx * .0045 * settings.speed, -Math.PI, Math.PI); pitch = clamp(pitch - dy * .0035 * settings.speed, -1.2, 1.2); idle = 0;
  }
  canvas.addEventListener('pointerdown', e => {
    if (settings.mode === 'off' || blocked()) return;
    if (settings.mode === 'lock' && !locked()) { canvas.requestPointerLock?.()?.catch?.(() => {}); return; }
    if (settings.mode === 'hold' && e.button === (fires() ? 1 : 2)) { e.preventDefault(); holding = e.pointerId; canvas.setPointerCapture(e.pointerId); }
  });
  canvas.addEventListener('pointermove', e => { if (!blocked() && (locked() || holding === e.pointerId)) move(e.movementX, e.movementY); });
  const release = e => { if (holding === e.pointerId) holding = null; };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', e => { if (settings.mode !== 'off' && !blocked()) e.preventDefault(); });
  return {
    settings, blocked, turn: move, grab(id) { holding = id; },            // a finger on the view (touch.js)
    get yaw() { return yaw; }, get pitch() { return pitch; }, get active() { return !!yaw || !!pitch; },
    set(next) { Object.assign(settings, next); if (settings.mode !== 'lock' && locked()) doc.exitPointerLock(); try { storage?.setItem(KEY, JSON.stringify(settings)); } catch {} },
    rest() { yaw = pitch = 0; },                 // look straight ahead again (crashview.js)
    // after the camera is placed: at = what it looks at, inside = a view from the vehicle (its
    // head limits, insideview.js, or true), groundAt(x, z), sx/sy = the
    // controller's right stick, moving = the vehicle's speed
    apply(camera, at, inside, groundAt, dt, moving = 0, sx = 0, sy = 0) {
      if (blocked()) { holding = null; if (locked()) doc.exitPointerLock(); }
      idle += dt;
      const stick = Math.abs(sx) > .12 || Math.abs(sy) > .12;
      if (stick) { const k = Math.min(1, dt * 8); yaw += (-sx * 2.6 - yaw) * k; pitch += (-sy * .8 - pitch) * k; idle = 0; }
      else if (holding === null && !(locked() && (idle < 2.5 || moving < 3))) { const k = Math.exp(-dt * 6); yaw *= k; pitch *= k; if (Math.abs(yaw) + Math.abs(pitch) < .002) yaw = pitch = 0; }
      if (!yaw && !pitch) return;
      if (inside) {
        headPose(yaw, pitch * .8, inside === true ? null : inside, pose); yaw = pose.yaw; pitch = pose.pitch / .8;
        if (pose.side || pose.forward) camera.position.add(offset.set(-pose.side, 0, -pose.forward).applyQuaternion(camera.quaternion));   // a camera looks along -z
        camera.quaternion.multiply(local.setFromAxisAngle(UP, yaw)).multiply(local.setFromAxisAngle(RIGHT, pose.pitch));
        return;
      }
      offset.subVectors(camera.position, at);
      turn.setFromAxisAngle(UP, yaw); offset.applyQuaternion(turn); camera.quaternion.premultiply(turn);
      side.set(1, 0, 0).applyQuaternion(camera.quaternion);
      // not over the top of the vehicle, and not through the ground
      const now = Math.asin(clamp(offset.y / offset.length(), -1, 1)), want = clamp(now - pitch, -.35, 1.4);
      turn.setFromAxisAngle(side, now - want); offset.applyQuaternion(turn); camera.quaternion.premultiply(turn);
      camera.position.addVectors(at, offset);
      const low = groundAt(camera.position.x, camera.position.z) + .5;
      if (camera.position.y < low) { camera.position.y = low; camera.up.set(0, 1, 0); camera.lookAt(at.x, at.y + .8, at.z); }
    },
  };
}
