// Thunderstorms: now and then a low-poly bolt from the clouds to the ground, a short brightening of sky and land, and
// thunder after the time sound takes to arrive. The bolt is one mesh whose points are rewritten per strike; the flash
// only changes light and sky values, so nothing compiles. calm() (Settings → Reduce flashes, or the system's reduced
// motion) keeps the thunder and shows a soft, dim bolt that fades in and out, with no brightening at all.
import * as THREE from 'three';
import { fxLook } from './fxlook.js';

const SOUND = 343, GAP = [5, 16], POINTS = 14, FORKS = 2, FORK_POINTS = 6, SEGMENTS = POINTS - 1 + FORKS * (FORK_POINTS - 1);
export const NEAR = 350, FAR = 4200;
// Brightness after a strike (s): two pulses, the second weaker. At most two in any GAP[0] seconds: far below the three
// a second that can harm people with photosensitive epilepsy.
export const flashAt = t => t < 0 || t > .62 ? 0 : t < .16 ? 1 - t / .2 : t < .24 ? .2 : .55 * (1 - (t - .24) / .38);
export const calmAt = t => t < 0 || t > 1.4 ? 0 : .35 * Math.sin(Math.PI * t / 1.4);

export function createLightning({ scene, sun, hemi, ground = () => 0, calm = () => false, random = Math.random }) {
  const position = new THREE.BufferAttribute(new Float32Array(SEGMENTS * 18), 3).setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', position);
  const material = new THREE.MeshBasicMaterial({ color: '#eef3ff', transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material); mesh.name = 'lightning'; mesh.frustumCulled = false; mesh.visible = false; mesh.raycast = () => {}; scene.add(mesh);
  const fine = fxLook()?.bolt(scene, SEGMENTS);               // the detailed look's bolt along the same way
  const white = new THREE.Color('#cdd8f5'), side = new THREE.Vector3(), look = new THREE.Vector3(), sounds = [];
  const source = new THREE.Vector3();
  let age = Infinity, next = 4, distance = 0, roof = null, bright = 1, thunder = () => {}, eye = null;
  function line(start, points, top, foot, width, wander, o) {
    let px = top[0], py = top[1], pz = top[2], pw = width;
    for (let i = 1; i < points; i++) {
      const f = i / (points - 1), loose = i < points - 1 ? wander : 0;
      const x = top[0] + (foot[0] - top[0]) * f + side.x * (random() - .5) * loose, z = top[2] + (foot[2] - top[2]) * f + side.z * (random() - .5) * loose;
      const y = top[1] + (foot[1] - top[1]) * f, w = width * (1 - .65 * f), sx = side.x, sz = side.z;
      o.set([px - sx * pw, py, pz - sz * pw, px + sx * pw, py, pz + sz * pw, x + sx * w, y, z + sz * w, px - sx * pw, py, pz - sz * pw, x + sx * w, y, z + sz * w, x - sx * w, y, z - sz * w], (start + i - 1) * 18);
      px = x; py = y; pz = z; pw = w;
    }
    return start + points - 1;
  }
  // ahead of the camera more often than not, so it is seen
  function strike(d = NEAR + (FAR - NEAR) * random() ** 1.4) {
    if (!eye) return;
    eye.getWorldDirection(look);
    const turn = Math.atan2(look.x, look.z) + (random() - .5) * (random() < .75 ? 1.1 : 6.28);
    const x = eye.position.x + Math.sin(turn) * d, z = eye.position.z + Math.cos(turn) * d, g = ground(x, z), y = Number.isFinite(g) ? g : 0;
    side.set(Math.cos(turn), 0, -Math.sin(turn));
    const lean = (random() - .5) * 260, top = [x + side.x * lean, roof ?? Math.max(y + 620, 900), z + side.z * lean], foot = [x, y - 2, z], w = 1.2 + d * .0022, a = position.array;
    source.fromArray(top);
    let n = line(0, POINTS, top, foot, w, 130, a);
    for (let k = 0; k < FORKS; k++) {                       // forks leave the main line part of the way down
      const i = (3 + Math.floor(random() * 5) + k * 2) * 18, from = [(a[i] + a[i + 3]) / 2, a[i + 1], (a[i + 2] + a[i + 5]) / 2], out = (random() < .5 ? -1 : 1) * (90 + 160 * random());
      n = line(n, FORK_POINTS, from, [from[0] + side.x * out, from[1] - 120 - 200 * random(), from[2] + side.z * out], w * .5, 50, a);
    }
    fine?.strike(a, side); position.needsUpdate = true; age = 0; distance = d; sounds.push({ d, wait: d / SOUND });
  }
  return {
    mesh, strike, source,
    get flash() { return calm() ? 0 : flashAt(age); }, get pending() { return sounds.length; },
    set onThunder(fn) { thunder = fn; },
    // the sky's brightness now (cloudcover.js lights its underside with it)
    get glow() { return calm() ? 0 : flashAt(age) * (1 - .6 * Math.min(1, distance / FAR)) * bright; },
    // after the atmosphere has set this frame's light: storm = 0..1; ceiling: the cloud the bolts come from (m, or null);
    // above 0..1: over that cloud only a faint glimmer is left
    update(dt, camera, storm, ceiling = null, above = 0) {
      roof = ceiling; bright = 1 - .92 * above;
      eye = camera?.getWorldDirection ? camera : null; age += dt;
      for (let i = sounds.length - 1; i >= 0; i--) if ((sounds[i].wait -= dt) <= 0) thunder(sounds.splice(i, 1)[0].d);
      if (storm > .6 && (next -= dt) <= 0) { next = GAP[0] + (GAP[1] - GAP[0]) * random(); strike(); }
      const soft = calm(), f = soft ? 0 : flashAt(age), shown = soft ? calmAt(age) : f;
      mesh.visible = shown > .01; material.opacity = Math.min(1, shown * 1.6);
      if (fine) { fine.show(shown); mesh.visible = false; }
      if (f <= 0) return;
      const k = f * (1 - .6 * Math.min(1, distance / FAR)) * bright;
      if (hemi) hemi.intensity += 2.7 * k;
      scene.background?.lerp?.(white, .22 * k); scene.fog?.color.lerp(white, .17 * k);
    },
    dispose() { fine?.dispose(); scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
