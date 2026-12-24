import { addCockpit } from './cockpit.js';
import { stuntSeat } from './stuntcockpit.js';
// Stunt plane (an Extra 300-style aerobatic monoplane): low wing with sunburst stripes, bubble canopy, big
// three-blade propeller, fixed main gear in pants and a tail wheel. Flown by jet.js with STUNT_AIRFRAME
// (vehicletypes.js type 'stunt').
import * as THREE from 'three';
import { speedBrakePanels } from '../speedbrakes.js';
import { flapPanels } from '../flaps.js';
import { material, put, pivot, batch, loft, ribbon, rod, wheel, pant, propeller } from './planekit.js';
import { wing, upright, mirrored, pair, hoops, loftRing, ink, addLines, lampGlass } from './airparts.js';

// Geometry the physics needs (jet.js FIGHTER_AIRFRAME keys); matches the model below. Tail wheel first: it steers.
export const STUNT_AIRFRAME = {
  gear: [[0, -4.9, 0.335], [0.95, 0.9], [-0.95, 0.9]], gearH: 1.45, tail: 0.19, wb: 5.8, rotMax: 0.2,
  body: [[0, -0.02, 3.08], [0, 0.15, -4.95], [4.05, -0.3, 0.4], [-4.05, -0.3, 0.4], [0, 1.35, -4.6]],
  half: { x: 4.05, front: 3.08, back: -5 }, scrapeZ: -4, treeR: 0.9, treeZ: [-3.5, 0, 2.5], wing: 3.3, authV: 45,
  fixedGear: true, coord: true, airKmh: 330, radius: 0.28, prop: 1.4, eye: [0.78, -1.45],
};

const WRECK = 0x3a3a3a, K = 0.55, DIH = 0.02, WY = -0.36;
const BODY = [
  [2.62, 0.3, -0.3, 0.25], [2.2, 0.44, -0.42, 0.38], [1.0, 0.48, -0.5, 0.46], [-0.4, 0.46, -0.48, 0.46],
  [-1.9, 0.36, -0.36, 0.42], [-3.5, 0.17, -0.12, 0.34], [-4.95, 0.06, 0.06, 0.28],
];
const BUBBLE = [[0.3, 0.08, 0.36, 0.42], [-0.2, 0.32, 0.3, 0.8], [-1.2, 0.34, 0.3, 0.88], [-2.0, 0.24, 0.3, 0.66], [-2.55, 0.06, 0.32, 0.42]];

export function buildStuntPlaneModel() {
  const root = new THREE.Group(); root.name = 'jet-stunt';
  const white = material(0xf4f2ec, 'body'), stripe = material(0xd8262e, 'trim'), dark = material(0x24272e), metal = material(0x9aa0a8);
  const glass = material(0x2a4a63, null, { emissive: 0x0b1c2a }), tyre = material(0x1d1e22);
  // fuselage, bubble canopy, bold side stripes
  const cockpitHull = put(root, loft(BODY, K), white);
  const canopy = put(root, loft(BUBBLE), glass);
  const cockpitBow = put(root, new THREE.BoxGeometry(0.66, 0.05, 0.06), dark, 0, 0.83, -1.0);                      // canopy bow
  put(root, ribbon(BODY, 0.1, 0.1, 0, 6, K), stripe);
  put(root, ribbon(BODY, -0.75, 0.03, 0, 5, K), stripe);
  put(root, new THREE.BoxGeometry(0.4, 0.1, 0.3), dark, 0, -0.32, 2.5);                          // cowl intake
  for (const s of [1, -1]) put(root, new THREE.BoxGeometry(0.06, 0.06, 0.4), dark, s * 0.2, -0.47, 1.9);   // exhausts
  // low symmetrical wing; tips and sunburst stripes in the trim colour, top and bottom
  const lines = ink(), inked = [], sym = { symmetric: true };
  const ROOT = .44, chord = 1.25 - .129 * ROOT / 1.1, thick = .16 - .005 * ROOT / 1.1, C = wing([[0, 1.25, -0.62, 0.16, 0.2], [ROOT, chord, -0.62, thick, 0.2]], sym), centre = [];     // the part through the cabin floor: hidden while you sit in it
  const W = wing([[ROOT, chord, -0.62, thick, 0.2], [1.1, 1.121, -0.62, 0.155, 0.2], [1.101, 1.121, -0.2, 0.155, 0.4], [4, 0.78, -0.2, 0.12, 0.45]], sym);
  const TIP = wing([[4, 0.78, -0.2, 0.12, 0.45], [4.1, 0.7, -0.2, 0.1, 0.4], [4.16, 0.55, -0.16, 0.05, 0.4]], sym);
  for (const s of [1, -1]) {
    const half = g => (s > 0 ? g : mirrored(g)).rotateZ(s * DIH).translate(0, WY, 0);
    centre.push(put(root, half(C.geometry.clone()), white)); put(root, half(W.geometry.clone()), white); put(root, half(TIP.geometry.clone()), stripe);
    for (const x0 of [1.12, 1.95, 2.75]) {          // rays from the trailing edge out to the leading edge
      const ray = (from, to) => c => from + (to - from) * (1 - c);
      put(root, half(W.skin({ c0: 0.02, c1: 0.98, xa: ray(x0, Math.min(3.98, x0 + 1.3)), xb: ray(x0 + 0.45, Math.min(3.99, x0 + 1.8)) })), stripe);
    }
    inked.push(half(W.lines({ ribs: [1.1], spars: [0.7], from: 0.5, to: 3.98, width: 0.018 })));
  }
  const ay = WY + 2.575 * DIH;
  const aileronL = pivot(root, 2.575, ay, -0.2), aileronR = pivot(root, -2.575, ay, -0.2);
  aileronL.rotation.z = DIH; aileronR.rotation.z = -DIH;
  const surface = (w, d, t) => wing([[-w / 2, 0.012, -d, t, 0.2], [w / 2, 0.012, -d, t, 0.2]], sym).geometry;
  for (const a of [aileronL, aileronR]) put(a, surface(2.85, 0.42, 0.056), white);
  // tail: tailplane + elevator (trim colour), fin with a stripe + rudder (trim colour)
  put(root, pair(wing([[0.05, -3.95, -4.45, 0.055, 0.6], [1.35, -4.13, -4.45, 0.042, 0.6], [1.46, -4.25, -4.45, 0.03, 0.6]], sym).geometry), white, 0, 0.14, 0);
  const elevator = pivot(root, 0, 0.14, -4.45);
  put(elevator, surface(3.0, 0.4, 0.034), stripe);
  const FIN = wing([[0.28, -3.28, -4.75, 0.055, 0.6], [1.2, -4.2, -4.75, 0.045, 0.6], [1.31, -4.38, -4.75, 0.03, 0.6]], sym);
  put(root, upright(FIN.geometry), white);
  put(root, upright(FIN.skin({ xa: 0.62, xb: 1.0 })), stripe);
  const rudder = pivot(root, 0, 0.3, -4.76);
  put(rudder, upright(wing([[0, 0, -0.44, 0.036, 0.25], [1.05, 0, -0.38, 0.028, 0.25]], sym).geometry), stripe);
  addLines(root, [...inked, hoops(loftRing(BODY, K), [1.35, -2.75], 0.018, { sections: BODY })], lines);
  // big three-blade propeller
  const prop = propeller(root, { y: -0.02, z: 2.66, radius: 1.0, blades: 3, chord: 0.16, blade: dark, tip: stripe, spinner: stripe, spinnerR: 0.2, spinnerL: 0.42, idle: 16, max: 110 });
  // gear: tail wheel (steers), left main, right main
  const wheels = [];
  for (const [i, [x, z, h = STUNT_AIRFRAME.gearH]] of STUNT_AIRFRAME.gear.entries()) {
    const r = i === 0 ? 0.1 : 0.28, y = -h + r;
    if (i === 0) rod(root, dark, [0, 0.05, -4.62], [0, y + 0.03, z], 0.03);
    else rod(root, metal, [Math.sign(x) * 0.35, -0.46, z + 0.05], [x, y + 0.05, z], 0.05);
    const w = wheel(root, tyre, metal, x, y, z, r, i === 0 ? 0.06 : 0.15, i === 0);
    if (i) pant(w.holder, white, r, 0.15);
    wheels.push(w);
  }
  // Navigation lights on the tips, tail light, strobe on the fin
  const lights = { head: [], tail: [], nav: {
    left: new THREE.Vector3(4.18, WY + 4.1 * DIH, 0.45), right: new THREE.Vector3(-4.18, WY + 4.1 * DIH, 0.45),
    tail: new THREE.Vector3(0, 0.36, -5.0), strobe: new THREE.Vector3(0, 1.4, -4.55),
  }, halo: .8 };
  const mats = [white, stripe];
  let wrecked = false, base = [];          // paint is snapshotted on entering the wreck (Garage colours), restored on leaving
  const wreck = on => {
    if (on && !wrecked) base = mats.map(m => m.color.getHex());
    if (on || wrecked) mats.forEach((m, i) => m.color.setHex(on ? WRECK : base[i]));
    wrecked = on;
    root.scale.set(on ? 1.12 : 1, on ? 0.65 : 1, on ? 0.8 : 1);
    canopy.visible = !on;
    elevator.rotation.z = on ? -0.5 : 0; rudder.rotation.z = on ? 0.7 : 0;
    aileronL.rotation.y = on ? 0.4 : 0; aileronR.rotation.y = on ? -0.5 : 0;
    prop.blades.rotation.x = on ? -0.6 : 0;
  };
  // Garage liveries / scuffs on the fuselage sides behind the canopy (cosmetics.js)
  const tilt = 0.118;
  batch(root, new Set([canopy, cockpitHull, cockpitBow, ...centre]));
  lampGlass(root, lights.nav, .055);
  const setFlaps = flapPanels(root, white, [{ x: .15, y: -.36, z: -.62, w: .9, d: .3, dihedral: .02 }]);
  const setSpeedBrake = speedBrakePanels(root, stripe, [-1, 1].map(s => ({ x: s * 2.3, y: -.13, z: .74, w: 1.5, d: .42 })));
  root.userData = { setSpeedBrake, setFlaps,
    wheels, setGear: () => {}, noseWheel: wheels[0].holder, elevator, rudder, aileronL, aileronR, wreck, canopy, propeller: prop,
    wreckMats: mats, wreckColor: WRECK, blob: [8.2, 7.9], lights,
    decalSpots: [[0.6, 0.32, 0.287, 0.07, -2.65, 0, Math.PI / 2 + tilt], [0.6, 0.32, -0.287, 0.07, -2.65, 0, -Math.PI / 2 - tilt]],
    animate(v, dt) {
      prop.spin(v, dt);
      v.wheels?.forEach((wh, i) => { if (wheels[i]) wheels[i].spin.rotation.x = wh.spin * (i ? 1 : 2.8); });
    },
  };
  addCockpit(root, { blockers: [cockpitHull, cockpitBow, ...centre], fit: stuntSeat({ hull: cockpitHull, trim: stripe }) });
  return root;
}
