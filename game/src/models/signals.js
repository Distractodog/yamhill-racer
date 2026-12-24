// Brake, reverse and turn lamps for a car whose model has userData.lights.signals (AGENTS.md "Fitting a vehicle"):
//   { brake, reverse, left, right }: [{ at: [x, y, z], outline: [[x, y, z], …], face?: [x, y, z], glow? }] in the lightMount's space.
// lights.js makes and drives them with the other lamps, for your car and for other players'. Everything is worked out
// from the pedals, the steering and the speed: nothing is sent, no key. What is lit is kept in the position of one empty
// node ("signal-state"), so the replay recorder, which stores every part's position, plays the lamps back.
import * as THREE from 'three';

export const BLINK = .72, TURN_FROM = .3, TURN_OFF = .14, TURN_KMH = 48, TURN_HOLD = .45;   // s per flash; steering; km/h; s of steady steering
const COLORS = { brake: '#ff1020', reverse: '#f4f7ff', left: '#ff8a08', right: '#ff8a08' }, GLOW = { brake: .62, reverse: .5, left: .55, right: .55 };

export const newSignals = () => ({ brake: 0, reverse: 0, turn: 0, held: 0, loose: 0, side: 0, clock: 0 });
// One step of the lamps' logic. d: { along: m/s forward (negative = backward), throttle, brake, handbrake, steer (+ = right, as input.steer),
// grounded, drifting }. st.turn: the side whose lamps are lit now (1 left, -1 right, 0 dark between flashes or off).
export function stepSignals(st, d, dt) {
  const back = d.along < -.5, pedal = d.brake || 0, kmh = Math.abs(d.along) * 3.6;
  st.reverse = d.grounded && (back || (pedal > .1 && d.along < .3)) ? 1 : 0;
  st.brake = d.grounded && (d.handbrake || (st.reverse ? back && d.throttle > .1 : pedal > .05)) ? 1 : 0;
  const side = d.steer > TURN_FROM ? -1 : d.steer < -TURN_FROM ? 1 : 0;       // the lamps' side: 1 left, -1 right
  if (st.side) {
    st.loose = Math.abs(d.steer) < TURN_OFF || side === -st.side || kmh > TURN_KMH * 1.25 || kmh < 1 || back ? st.loose + dt : 0;
    if (st.loose > .3) st.side = st.held = 0;
    st.clock += dt;
  } else {
    const steady = side && side === Math.sign(st.held || side) && kmh > 4 && kmh < TURN_KMH && !back && !d.drifting && d.grounded;
    st.held = steady ? st.held + side * dt : 0;
    if (Math.abs(st.held) > TURN_HOLD) { st.side = side; st.loose = st.clock = 0; }
  }
  st.turn = st.side && st.clock % BLINK < BLINK / 2 ? st.side : 0;
  return st;
}

const _f = new THREE.Vector3(), _drive = { along: 0, throttle: 0, brake: 0, handbrake: false, steer: 0, grounded: false, drifting: false };
// what stepSignals reads, from a vehicle (car.js, or mp/remotes.js's stand-in) and its pedals; one shared object
export function readDrive(v, input) {
  _f.set(0, 0, 1); if (v.renderQuat) _f.applyQuaternion(v.renderQuat);
  _drive.along = v.vel ? _f.dot(v.vel) : 0; _drive.throttle = input.throttle || 0; _drive.brake = input.brake || 0; _drive.handbrake = !!input.handbrake;
  _drive.steer = v.steer || 0; _drive.drifting = !!v.drifting; _drive.grounded = v.grounded === true && !v.glide?.active;
  return _drive;
}

// A glow is added to the picture, so in fog and cloud it has to fade away: the usual fog would add the fog's own colour.
export function fadeInFog(material) {
  material.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', '#ifdef USE_FOG\n  gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);\n#endif'); };
  material.customProgramCacheKey = () => 'yr-glow'; return material;
}

const LIFT = .012;
function lensGeometry(lamps) {
  const p = [], n = new THREE.Vector3(), out = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const { outline, face } of lamps) for (let i = 1; i < outline.length - 1; i++) {
    a.fromArray(outline[0]); b.fromArray(outline[i]); c.fromArray(outline[i + 1]);
    n.subVectors(b, a).cross(out.subVectors(c, a)).normalize();
    out.fromArray(face);
    const flip = n.dot(out) < 0; if (flip) n.negate();
    for (const v of flip ? [a, c, b] : [a, b, c]) p.push(v.x + n.x * LIFT, v.y + n.y * LIFT, v.z + n.z * LIFT);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
}
// a soft square facing the way each lamp shines, all in one geometry
function glowGeometry(lamps) {
  const p = [], uv = [], q = new THREE.Quaternion(), v = new THREE.Vector3(), z = new THREE.Vector3(0, 0, 1);
  for (const { at, face, glow = .5 } of lamps) {
    q.setFromUnitVectors(z, v.fromArray(face).normalize());
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      v.set(x * glow / 2, y * glow / 2, .035).applyQuaternion(q); p.push(at[0] + v.x, at[1] + v.y, at[2] + v.z); uv.push((x + 1) / 2, (y + 1) / 2);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}

// The lamps themselves, added to `group`. map: lights.js's round glow picture. A dark lamp is not drawn at all.
export function createSignalLamps(group, signals, map) {
  const state = newSignals(), node = new THREE.Object3D(), lamps = {}, owned = [];
  node.name = 'signal-state'; group.add(node);
  for (const key of Object.keys(COLORS)) {
    const list = (signals[key] || []).map(l => ({ face: [0, 0, key === 'brake' || key === 'reverse' ? -1 : l.at[2]], ...l })); if (!list.length) continue;
    const lit = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: COLORS[key], toneMapped: false });
    const halo = fadeInFog(new THREE.MeshBasicMaterial({ map, color: COLORS[key], transparent: true, opacity: GLOW[key], blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    const lens = new THREE.Mesh(lensGeometry(list), lit), glow = new THREE.Mesh(glowGeometry(list), halo);
    lens.name = `vehicle-signal-${key}`; glow.name = `vehicle-signal-${key}-glow`; glow.renderOrder = 2;
    lens.visible = glow.visible = false; group.add(lens, glow); lamps[key] = [lens, glow]; owned.push(lens.geometry, glow.geometry, lit, halo);
  }
  const show = (key, on) => { const l = lamps[key]; if (l && l[0].visible !== on) l[0].visible = l[1].visible = on; };
  const apply = () => {
    const { x, y, z } = node.position;
    show('brake', x > .5); show('reverse', y > .5); show('left', z > .5); show('right', z < -.5);
  };
  return {
    state, lamps, node,
    get braking() { return node.position.x > .5; },
    // drive: readDrive(…); null = as the node says (a replay has just put it back)
    update(drive, dt) { if (drive) { stepSignals(state, drive, dt); node.position.set(state.brake, state.reverse, state.turn); } apply(); },
    dispose() { owned.forEach(o => o.dispose()); node.removeFromParent(); for (const l of Object.values(lamps)) l.forEach(m => m.removeFromParent()); },
  };
}
