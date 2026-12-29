// Best-run ghosts: bounded local recording, interpolation, and a single non-colliding silhouette.
import * as THREE from 'three';
import { raceLook } from './racelook.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export const GHOST_KEY = 'yr-ghost-1';
import { GHOST_LIMITS, ghostCourse, validGhost, kinds, durationLimit } from './ghostformat.js';
export { GHOST_LIMITS, ghostCourse, validGhost };
const pose = (time, vehicle) => [time, ...vehicle.pos.toArray(), ...vehicle.quat.toArray()];
function readStore(storage) {
  try {
    const raw = storage?.getItem(GHOST_KEY);
    if (!raw || raw.length > GHOST_LIMITS.bytes) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, GHOST_LIMITS.races).filter(r => validGhost(r, r?.course)) : [];
  } catch { return []; }
}
export function loadGhost(storage, course, kind) { return readStore(storage).find(r => r.course === course && r.kind === kind) || null; }
export function saveGhost(storage, run) {
  if (!validGhost(run, run?.course)) return false;
  const old = readStore(storage), existing = old.find(r => r.course === run.course && r.kind === run.kind);
  if (existing && existing.time <= run.time) return false;
  const runs = [run, ...old.filter(r => r.course !== run.course)].slice(0, GHOST_LIMITS.races);
  let text = JSON.stringify(runs);
  while (text.length > GHOST_LIMITS.bytes && runs.length > 1) { runs.pop(); text = JSON.stringify(runs); }
  if (text.length > GHOST_LIMITS.bytes) return false;
  try { storage?.setItem(GHOST_KEY, text); return !!storage; } catch { return false; }
}
export function createGhostRecorder(course, kind, vehicle, interval = .05) {
  const samples = [pose(0, vehicle)]; let invalid = false;
  return {
    sample(t, v, force = false) {
      if (invalid || !Number.isFinite(t) || t < samples.at(-1)[0]) { invalid = true; return; }
      if (t > durationLimit(kind)) { invalid = true; return; }
      const last = samples.at(-1);
      if (t === last[0]) return;
      if (force || t - last[0] >= interval - 1e-9) {
        if (samples.length >= GHOST_LIMITS.samples) { invalid = true; return; }
        samples.push(pose(t, v));
      }
    },
    finish(time, v) {
      this.sample(time, v, true);
      const run = { course, kind, time, samples };
      return !invalid && validGhost(run, course) ? run : null;
    },
  };
}
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
export function ghostPoseAt(run, time, position, quaternion) {
  if (!run || time < 0 || time > run.time) return false;
  const samples = run.samples; let lo = 0, hi = samples.length - 1;
  while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (samples[mid][0] <= time) lo = mid; else hi = mid; }
  const a = samples[lo], b = samples[hi], gap = b[0] - a[0], f = Math.max(0, Math.min(1, (time - a[0]) / gap));
  // Resets and missing frames should not draw a ghost sweeping through scenery.
  if (f > 0 && f < 1 && (gap > .25 || Math.hypot(b[1] - a[1], b[2] - a[2], b[3] - a[3]) > Math.max(40, gap * 600))) return false;
  position.set(a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f);
  qa.fromArray(a, 4); qb.fromArray(b, 4); quaternion.slerpQuaternions(qa, qb, f); return true;
}
function silhouette(kind) {
  const pieces = [], box = (x, y, z, dx, dy, dz) => pieces.push(new THREE.BoxGeometry(dx, dy, dz).translate(x, y, z));
  if (kind === 'jet') { box(0, 0, 0, 1.1, 1, 12); box(0, 0, -1, 10, .18, 2.2); box(0, .9, -4.5, .18, 2, 2); }
  else if (kind === 'bike') { box(0, 0, 0, .5, .6, 1.8); box(0, .75, -.1, .5, 1, .5); for (const z of [-.9, .9]) box(0, -.4, z, .25, .7, .7); }
  else { box(0, 0, 0, 1.25, .55, 3.2); box(0, .45, -.2, .7, .6, 1.1); for (const x of [-1, 1]) for (const z of [-1.3, 1.3]) box(x, -.1, z, .35, .7, .7); }
  const geometry = mergeGeometries(pieces); pieces.forEach(g => g.dispose());
  const material = new THREE.MeshBasicMaterial({ color: 0x8ce8ff, transparent: true, opacity: .24, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, material); mesh.name = 'race-ghost'; mesh.visible = false;
  return mesh;
}
export function createGhost({ scene, storage } = {}) {
  if (storage === undefined) { try { storage = globalThis.localStorage; } catch { storage = null; } }
  let recorder = null, replay = null, mesh = null, kind = null;
  const position = new THREE.Vector3(), quaternion = new THREE.Quaternion();
  return {
    // while a race loads: the detailed ghost is made ready, if there will be one
    soon(ch, vehicle, opponent) { const k = ch.vehicle || 'car'; if (raceLook.on && scene && (opponent || loadGhost(storage, ghostCourse(ch), k))) raceLook.on.ghostSoon(k, vehicle.type, scene); },
    start(ch, vehicle, opponent) {
      this.stop(); kind = ch.vehicle || 'car'; const course = ghostCourse(ch);
      if (!kinds.has(kind) || vehicle.kind !== kind) return;
      // Keep long races inside the same sample and storage budgets.
      recorder = createGhostRecorder(course, kind, vehicle, ch.medals?.bronze > GHOST_LIMITS.seconds ? .1 : .05);
      replay = opponent || loadGhost(storage, course, kind);
      if (replay && scene) { mesh = raceLook.on?.ghost(kind, vehicle.type) || silhouette(kind); scene.add(mesh); }
    },
    update(time, vehicle) {
      if (vehicle.kind !== kind) { this.stop(); return; }
      recorder?.sample(time, vehicle);
      if (mesh) {
        mesh.visible = ghostPoseAt(replay, time, position, quaternion) && position.distanceToSquared(vehicle.pos) < 300 * 300;
        if (mesh.visible) { mesh.position.copy(position); mesh.quaternion.copy(quaternion); }
      }
    },
    gate(time, vehicle) { recorder?.sample(time, vehicle, true); },
    finish(time, vehicle, isBest) {
      const run = recorder?.finish(time, vehicle); if (isBest && run) saveGhost(storage, run); this.stop(); return run;
    },
    stop() {
      recorder = replay = null; kind = null;
      if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); mesh = null; }
    },
  };
}
