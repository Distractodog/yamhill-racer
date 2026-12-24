import { addCockpit } from './cockpit.js';
import { propSeat } from './propcockpit.js';
// Prop plane (a Cessna 172-style trainer): high wing on struts, fixed tricycle gear with wheel pants, big cabin
// windows, a two-blade propeller. Flown by jet.js with PROP_AIRFRAME (vehicletypes.js type 'prop').
import * as THREE from 'three';
import { speedBrakePanels } from '../speedbrakes.js';
import { flapPanels } from '../flaps.js';
import { material, put, pivot, batch, loft, ribbon, rod, wheel, pant, propeller } from './planekit.js';
import { wing, upright, mirrored, pair, hoops, loftRing, ink, addLines, lampGlass } from './airparts.js';

// Geometry the physics needs (jet.js FIGHTER_AIRFRAME keys); matches the model below.
export const PROP_AIRFRAME = {
  gear: [[0, 2.55], [1.25, -0.35], [-1.25, -0.35]], gearH: 1.35, wb: 2.9, poseK: 0.35 / 2.9, rotMax: 0.2,
  body: [[0, -0.1, 4.25], [0, 0.2, -4.75], [5.55, 1.05, 0.6], [-5.55, 1.05, 0.6], [0, 1.75, -4.6]],
  half: { x: 5.5, front: 4.25, back: -4.8 }, scrapeZ: -4, treeR: 1, treeZ: [-3.5, 0, 3], wing: 4.5, authV: 35,
  fixedGear: true, coord: true, airKmh: 210, radius: 0.28, prop: 1, eye: [0.74, 0.25],
};

const WRECK = 0x3a3a3a;
const BODY = [  // fuselage below the cabin windows: [z, half width, bottom, top]
  [3.78, 0.36, -0.36, 0.22], [3.3, 0.5, -0.52, 0.36], [2.2, 0.57, -0.6, 0.42], [1.35, 0.6, -0.62, 0.3],
  [-0.6, 0.6, -0.6, 0.3], [-1.9, 0.46, -0.42, 0.66], [-3.6, 0.2, -0.05, 0.5], [-4.75, 0.08, 0.15, 0.4],
];
// cabin glass: a slightly narrower tube rising out of the body (big windows all round, framed by the posts)
const CABIN = [[2.2, 0.53, -0.3, 0.4], [1.35, 0.58, -0.3, 0.97], [-0.6, 0.58, -0.3, 0.97], [-1.95, 0.42, -0.2, 0.62]];
const BOX = 0.75;     // loft sides: a boxy cabin

export function buildPropPlaneModel() {
  const root = new THREE.Group(), inked = []; root.name = 'jet-prop';
  const white = material(0xf3f3ef, 'body'), stripe = material(0x1f5fae, 'trim'), dark = material(0x2a2e36), metal = material(0x9aa0a8);
  const glass = material(0x24425a, null, { emissive: 0x0a1a28, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 2 }), tyre = material(0x1d1e22);
  // fuselage, cabin glass, cheat line and the window frames
  const cockpitHull = put(root, loft(BODY, BOX), white);
  const canopy = put(root, loft(CABIN, BOX), glass);
  put(root, ribbon(BODY, 0.05, 0.07, 0, 6, BOX), stripe);
  put(root, ribbon(BODY, -0.3, 0.035, 0, 6, BOX), stripe);
  const cockpitFrames = [];
  for (const z of [1.33, 0.35, -0.62]) for (const s of [1, -1]) cockpitFrames.push(put(root, new THREE.BoxGeometry(0.05, 0.72, 0.09), white, s * 0.6, 0.62, z));
  cockpitFrames.push(put(root, new THREE.BoxGeometry(1.1, 0.06, 0.12), white, 0, 0.97, 1.36));              // windscreen top frame
  const cockpitFrame = pivot(root, 0, 0, 0);
  put(root, new THREE.BoxGeometry(0.62, 0.1, 0.5), dark, 0, -0.38, 3.82);                 // air intake under the spinner
  put(root, new THREE.BoxGeometry(0.08, 0.06, 0.6), dark, 0.22, -0.58, 2.6);             // exhaust stub
  // high wing: constant-chord inner panel, slight taper outboard, rounded painted tips; flaps inboard, ailerons outboard
  const DIH = 0.025, WY = 1.06, lines = ink();
  const ROOF = .62, C = wing([[0, 1.42, -0.2, 0.13, 0.2], [ROOF, 1.42, -0.2, 0.13, 0.2]]);          // the part over the cabin: hidden while you sit in it
  const W = wing([[ROOF, 1.42, -0.2, 0.13, 0.2], [2.75, 1.42, -0.2, 0.13, 0.2], [2.751, 1.42, 0.12, 0.13, 0.35], [5.3, 1.31, 0.12, 0.12, 0.35]]);
  const TIP = wing([[5.3, 1.31, 0.12, 0.12, 0.35], [5.55, 1.2, 0.16, 0.1, 0.3], [5.67, 0.98, 0.3, 0.05, 0.3]]);
  const wingLines = W.lines({ ribs: [0.75, 1.75, 2.75, 3.85], spars: [0.17, 0.66], from: 0.62, to: 5.28, width: 0.024 });
  for (const s of [1, -1]) {
    const half = g => (s > 0 ? g.clone() : mirrored(g)).rotateZ(s * DIH).translate(0, WY, 0);
    cockpitFrames.push(put(root, half(C.geometry), white)); put(root, half(W.geometry), white); put(root, half(TIP.geometry), stripe); inked.push(half(wingLines));
    // struts: fuselage bottom to the wing, a jury strut half way
    rod(root, metal, [s * 0.52, -0.42, 0.35], [s * 3.25, 0.98 + 3.25 * DIH, 0.62], 0.045);
    rod(root, metal, [s * 1.9, 0.29, 0.5], [s * 1.9, 0.98 + 1.9 * DIH, 0.55], 0.025);
  }
  cockpitFrames.forEach(part => cockpitFrame.add(part)); batch(cockpitFrame);
  const aileronL = pivot(root, 4.15, WY + 4.15 * DIH, 0.12), aileronR = pivot(root, -4.15, WY + 4.15 * DIH, 0.12);
  aileronL.rotation.z = DIH; aileronR.rotation.z = -DIH;
  const surface = (w, d, t) => wing([[-w / 2, 0.012, -d, t, 0.25], [w / 2, 0.012, -d, t, 0.25]], { symmetric: true }).geometry;
  for (const a of [aileronL, aileronR]) put(a, surface(2.5, 0.3, 0.045), white);
  // tail: tailplane + elevator, swept fin + rudder, dorsal fillet
  put(root, pair(wing([[0.05, -3.75, -4.42, 0.06, 0.6], [1.62, -4.0, -4.42, 0.045, 0.6], [1.75, -4.14, -4.42, 0.03, 0.6]], { symmetric: true }).geometry), white, 0, 0.28, 0);
  const elevator = pivot(root, 0, 0.28, -4.42);
  put(elevator, surface(3.5, 0.36, 0.036), white);
  const FIN = wing([[0.4, -2.6, -4.74, 0.045, 0.6], [0.75, -3.7, -4.75, 0.06, 0.6], [1.7, -4.33, -4.77, 0.045, 0.6], [1.8, -4.46, -4.77, 0.03, 0.6]], { symmetric: true });
  put(root, upright(FIN.geometry), white);
  put(root, upright(FIN.skin({ xa: 1.4, xb: 1.79 })), stripe);                              // painted fin top
  const rudder = pivot(root, 0, 0.42, -4.76);
  const RUD = [[0, 0, -0.33, 0.04, 0.25], [1.06, 0, -0.33, 0.032, 0.25], [1.38, 0, -0.33, 0.028, 0.25]];
  put(rudder, upright(wing(RUD.slice(0, 2), { symmetric: true }).geometry), white);
  put(rudder, upright(wing(RUD.slice(1), { symmetric: true }).geometry), stripe);
  addLines(root, [...inked, hoops(loftRing(BODY, BOX), [2.62, -2.05, -3.3], 0.022, { skip: (x, y) => y > 0.6, sections: BODY }),
    upright(FIN.lines({ ribs: [], spars: [0.35], from: 0.8, to: 1.38, width: 0.02 }))], lines);
  // propeller (two blades, painted tips) on the cowl
  const prop = propeller(root, { y: -0.07, z: 3.82, radius: 0.95, blades: 2, chord: 0.13, blade: dark, tip: stripe, spinner: stripe, spinnerR: 0.17, spinnerL: 0.38, idle: 14, max: 92 });
  // fixed tricycle gear: physics wheel order (nose, left main, right main)
  const wheels = [], r = 0.28;
  for (const [i, [x, z]] of PROP_AIRFRAME.gear.entries()) {
    const y = -PROP_AIRFRAME.gearH + r;
    if (i === 0) rod(root, metal, [0, -0.55, z + 0.05], [0, y + 0.1, z], 0.05);
    else rod(root, metal, [Math.sign(x) * 0.5, -0.55, z + 0.05], [x, y + 0.05, z], 0.05);
    const w = wheel(root, tyre, metal, x, y, z, r, 0.16, i === 0);
    pant(w.holder, white, r, 0.16);
    wheels.push(w);
  }
  // Navigation lights on the tips, white tail light, strobe on the fin
  const lights = { head: [], tail: [], nav: {
    left: new THREE.Vector3(5.7, 1.2, 0.8), right: new THREE.Vector3(-5.7, 1.2, 0.8),
    tail: new THREE.Vector3(0, 0.62, -5.12), strobe: new THREE.Vector3(0, 1.88, -4.6),
  }, halo: .9 };
  // wreck: blackened, crumpled, canopy gone, controls and propeller bent (kept attached)
  const mats = [white, stripe];
  let wrecked = false, base = [];          // paint is snapshotted on entering the wreck (Garage colours), restored on leaving
  const wreck = on => {
    if (on && !wrecked) base = mats.map(m => m.color.getHex());
    if (on || wrecked) mats.forEach((m, i) => m.color.setHex(on ? WRECK : base[i]));
    wrecked = on;
    root.scale.set(on ? 1.12 : 1, on ? 0.65 : 1, on ? 0.8 : 1);
    canopy.visible = !on;
    elevator.rotation.z = on ? 0.6 : 0; rudder.rotation.z = on ? -0.7 : 0;
    aileronL.rotation.y = on ? 0.5 : 0; aileronR.rotation.y = on ? -0.3 : 0;
    prop.blades.rotation.x = on ? 0.6 : 0;
  };
  const deck = WY + 0.13;      // wing top
  batch(root, new Set([canopy, cockpitHull]));
  lampGlass(root, lights.nav, .055);
  const setFlaps = flapPanels(root, white, [{ x: .6, y: 1.06, z: -.2, w: 2, d: .35, dihedral: .025 }]);
  const setSpeedBrake = speedBrakePanels(root, stripe, [-1, 1].map(s => ({ x: s * 2.7, y: 1.29, z: .97, w: 1.7, d: .48 })));
  root.userData = { setSpeedBrake, setFlaps,
    wheels, setGear: () => {}, noseWheel: wheels[0].holder, elevator, rudder, aileronL, aileronR, wreck, canopy, propeller: prop,
    wreckMats: mats, wreckColor: WRECK, blob: [11.2, 8.6], lights,
    // Garage liveries / scuffs on top of the wings (cosmetics.js)
    decalSpots: [[1.05, .8, 4.2, deck + 4.2 * DIH + 0.022, .74, -Math.PI / 2], [1.05, .8, -4.2, deck + 4.2 * DIH + 0.022, .74, -Math.PI / 2]],
    animate(v, dt) {
      prop.spin(v, dt);
      v.wheels?.forEach((wh, i) => { if (wheels[i]) wheels[i].spin.rotation.x = wh.spin; });
    },
  };
  addCockpit(root, { blockers: [cockpitHull, cockpitFrame], fit: propSeat({ hull: cockpitHull, trim: stripe }) });
  return root;
}
