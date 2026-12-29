// The fighter jet: a single-engine swept-wing fighter of no particular make, white with orange. +z nose, +x left wing,
// origin = the centre of mass jet.js flies. The airframe (gear, collision points) comes from FIGHTER_AIRFRAME.
import * as THREE from 'three';
import { addCockpit } from './cockpit.js';
import { STRIPE, fighterSeat } from './fightercockpit.js';
import { linings } from './cabinkit.js';
import { speedBrakePanels } from '../speedbrakes.js';
import { flapPanels } from '../flaps.js';
import { fineForm } from './vehiclelook.js';
import { material, put, pivot, batch, loft, ribbon } from './planekit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { soup, wing, upright, mirrored, pair, hoops, loftRing, ink, addLines, lampGlass } from './airparts.js';

// Fuselage sections [z, half width, bottom, top]; NOSE stays in view from the cockpit, HULL is hidden there.
const NOSE = [[6.7, .2, -.24, .13], [5.6, .4, -.43, .32], [4.25, .58, -.56, .5]];
const HULL = [[4.25, .58, -.56, .5], [3, .68, -.62, .58], [1.4, .78, -.66, .66], [-1, .84, -.66, .72], [-3.2, .78, -.62, .7], [-4.85, .62, -.58, .6]];
const SPINE = [[1.5, .36, .48, 1.05], [.2, .3, .5, .98], [-1, .2, .5, .87], [-1.66, .06, .6, .73]];
const GLASS = [[4.05, .06, .44, .5], [3.3, .36, .42, .98], [2.6, .43, .44, 1.17], [1.9, .41, .46, 1.15], [1.5, .37, .48, 1.06]];
const INTAKE = [[2.25, .24, -.52, .3], [1.1, .29, -.56, .36], [-.8, .29, -.5, .34], [-2.4, .13, -.3, .22], [-3.3, .02, -.1, .08]];
const TE = x => -2.6 + (x - .6) * .1395;         // wing trailing edge (z) at span x
const PAINT_WRECK = 0x3a3a3a;

export function buildFighterModel(air) {
  const root = new THREE.Group(); root.name = 'jet';
  const white = material(0xeef0f2, 'body'), orange = material(0xff6a1a, 'trim'), dark = material(0x2a2e36), black = material(0x101318);
  const metal = material(0x747b83), grey = material(0x565d66);
  // ---- fuselage: grey radome with a probe, nose, body, spine behind the canopy
  put(root, loft([[7.35, .035, -.05, 0], [6.7, .2, -.24, .13]]), grey);
  put(root, new THREE.CylinderGeometry(.012, .03, .5, 5).rotateX(Math.PI / 2), dark, 0, -.025, 7.5);
  put(root, loft(NOSE), white);
  const cockpitHull = put(root, loft(HULL), white);
  put(root, loft(SPINE), white);
  put(root, loft([[1.1, .1, .9, 1.045], [.2, .09, .9, 1.0], [-1, .06, .8, .885], [-1.5, .03, .7, .785]]), orange);      // spine stripe
  put(root, ribbon(NOSE, .1, .045), orange);
  // two bands along the nose's flat top, the ones you see from the seat
  const deck = [...NOSE].map(([z, w,, t]) => [z, w * Math.tan(Math.PI / 8), t + .006]), bands = [1, -1].flatMap(s => deck.slice(1).map((b, i) => { const a = deck[i], at = ([z, w, y], k) => [s * w * STRIPE[k], y, z]; return [at(a, 0), at(b, 0), at(b, 1), at(a, 1)]; }));
  put(root, linings(new THREE.Group(), orange, [0, 9, 5], bands).geometry, orange);
  for (const s of [1, -1]) {
    // ---- side intakes: raked lips a hand's width off the body, dark ducts, splitter plates
    const rake = g => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > 2) p.setZ(i, p.getZ(i) + (p.getY(i) + .1) * .5); if (!fineForm('light', g)) g.computeVertexNormals(); return g; };
    put(root, rake(loft(INTAKE, .72)), white, s * 1.0);
    put(root, rake(loft([[2.262, .2, -.475, .255], [2.1, .2, -.475, .255]], .72)), black, s * 1.0);
    put(root, rake(loft([[2.42, .018, -.5, .32], [1.5, .018, -.5, .32]], .9)), metal, s * .74);
    put(root, new THREE.BoxGeometry(.03, .05, .55), black, s * .705, .16, 3.0);                                          // gun port
    const fin = upright(wing([[0, .5, -.6, .035], [.42, -.1, -.65, .02]], { symmetric: true }).geometry);           // ventral fins
    const ventral = put(root, fin, white, s * .42, -.52, -3.9); ventral.rotation.z = Math.PI + s * .35;
  }
  // ---- engine: collar, petals and a dark duct with the glowing turbine face behind the flame's root
  put(root, new THREE.CylinderGeometry(.63, .6, .3, 12).rotateX(Math.PI / 2), dark, 0, 0, -4.9);
  put(root, new THREE.CylinderGeometry(.585, .5, .85, 12, 1, true).rotateX(Math.PI / 2), metal, 0, 0, -5.42);
  for (let i = 0; i < 12; i++) {
    const a = (i + .5) * Math.PI / 6, petal = put(root, new THREE.BoxGeometry(.05, .02, .8), dark, Math.sin(a) * .545, Math.cos(a) * .545, -5.42);
    petal.rotation.z = -a;
  }
  const duct = material(0x14171b, null, { side: THREE.BackSide });
  put(root, new THREE.CylinderGeometry(.44, .49, .8, 12, 1, true).rotateX(Math.PI / 2), duct, 0, 0, -5.44);
  put(root, new THREE.RingGeometry(.485, .502, 12, 1).rotateY(Math.PI), dark, 0, 0, -5.846);
  put(root, new THREE.CircleGeometry(.45, 12).rotateY(Math.PI), material(0x2a1710, null, { emissive: 0x4a1c08 }), 0, 0, -5.08);
  // ---- wings with orange tips and rails, ailerons on the swept trailing edge
  const W = wing([[.6, 1.6, TE(.6), .115, .2], [2, .688, TE(2), .098, .28], [4.4, -.875, TE(4.4), .055, .4], [4.9, -1.2, TE(4.9), .045, .06]]);
  const lines = ink();
  put(root, pair(W.geometry), white);
  put(root, pair(W.skin({ xa: 4.42, xb: 4.86 })), orange);
  put(root, pair(W.skin({ xa: .95, xb: 4.42, c0: 0, c1: .035, lift: .006 })), grey);
  const wingLines = W.lines({ ribs: [1.5, 3.05], spars: [.2, .7], from: .95, to: 4.4, width: .026 });
  for (const s of [1, -1]) put(root, loft([[-.72, .015, -.02, .02], [-1.0, .06, -.06, .06], [-2.05, .06, -.06, .06], [-2.3, .02, -.02, .02]]), orange, s * 4.94);
  const aileronL = pivot(root, 3.2, 0, -2.2), aileronR = pivot(root, -3.2, 0, -2.2);
  const edge = x => TE(x + 3.2) + 2.2 + .015;
  const aileron = wing([[-1.15, edge(-1.15), edge(-1.15) - .4, .026], [1.15, edge(1.15), edge(1.15) - .4, .02]], { symmetric: true }).geometry;
  put(aileronL, aileron, orange); put(aileronR, mirrored(aileron), orange);
  // ---- tailplanes (all-moving), fin, rudder on the fin's trailing edge, a fairing over the engine that carries them
  const elevator = pivot(root, 0, .1, -5);
  const T = wing([[.5, .74, -1.02, .055], [2.4, -.6, -1.1, .025]], { symmetric: true });
  put(elevator, pair(T.geometry), white); put(elevator, pair(T.skin({ xa: 2.02, xb: 2.37 })), orange);
  put(root, loft([[-3.3, .16, .5, .74], [-4.6, .16, .5, .8], [-5.55, .13, .55, .78], [-5.82, .05, .6, .68]]), white);
  const FIN = wing([[.55, -3.55, -5.46, .075, .6], [2.55, -4.75, -5.46, .04, .6], [3, -5.02, -5.46, .03, .6]], { symmetric: true });
  put(root, upright(FIN.geometry), white);
  put(root, upright(FIN.skin({ xa: 2.56, xb: 2.98 })), orange);
  const rudder = pivot(root, 0, .5, -5.48);
  put(rudder, upright(wing([[.32, .0, -.46, .045, .3], [2.32, 0, -.34, .026, .3]], { symmetric: true }).geometry), orange);
  addLines(root, [pair(wingLines), hoops(loftRing(NOSE), [5.55], .024, { sections: NOSE }), hoops(loftRing(HULL), [.95, -1.7, -3.3], .026, { sections: HULL }),
    upright(FIN.lines({ ribs: [1.5], spars: [.3], from: .85, to: 2.5, width: .024 }))], lines);
  // ---- canopy: clear glass on the body with the pilot inside, hidden together (first person and wreck). One mesh with
  // vertex colours and opacity: tub, pilot, seat and frames first (solid), the glass drawn over them.
  const inside = [], part = (g, color, x = 0, y = 0, z = 0, alpha = 1) => {
    g = soup(g).translate(x, y, z);
    const c = new THREE.Color(color), n = g.attributes.position.count, rgba = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) rgba.set([c.r, c.g, c.b, alpha], i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(rgba, 4)); inside.push(g);
  };
  part(loft([[3.55, .24, .5, .6], [2.95, .37, .5, .66], [1.7, .36, .5, .7]]), 0x101318);                                  // cockpit tub
  part(loft([[3.35, .1, .6, .72], [3.05, .2, .6, .8], [2.95, .2, .6, .76]]), 0x2a2e36);                                   // glare shield
  part(loft([[2.42, .2, .6, .74], [2.25, .23, .6, .82], [2.08, .2, .6, .82]], .6), 0x4d5a46);                             // shoulders
  part(new THREE.IcosahedronGeometry(.15, 1).scale(1, 1.05, 1.1), 0xe9e6da, 0, .945, 2.24);                               // helmet
  part(new THREE.BoxGeometry(.2, .085, .09), 0x101318, 0, .94, 2.355);                                                    // visor
  part(new THREE.BoxGeometry(.07, .06, .08), 0x2a2e36, 0, .855, 2.38);                                                    // mask
  part(new THREE.BoxGeometry(.3, .44, .09), 0x2a2e36, 0, .86, 1.99);                                                      // seat
  part(hoops(loftRing(GLASS), [2.84, 1.54], .055, { lift: .012, soft: 0 }), 0x565d66);                                             // canopy bows
  part(loft(GLASS), 0x3c6a8c, 0, 0, 0, .42);
  const canopy = put(root, mergeGeometries(inside), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true }));
  inside.forEach(g => g.dispose());
  // ---- exhaust flame (jet.js scales it from the throttle)
  const flame = put(root, new THREE.ConeGeometry(.45, 2.2, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -1.1),
    new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: .6, depthWrite: false, blending: THREE.AdditiveBlending }), 0, 0, -5.8);
  flame.castShadow = false;
  // ---- landing gear: legs + wheels, folded away in flight
  const gearGroup = pivot(root, 0, 0, 0), wheels = [];
  let noseWheel = null;
  for (const [i, [x, z]] of air.gear.entries()) {
    const leg = pivot(gearGroup, x, -.3, z);
    put(leg, new THREE.CylinderGeometry(.07, .07, 1, 6), metal, 0, -.5, 0);
    const holder = pivot(leg, 0, -air.gearH + .35 + .3, 0), spin = pivot(holder, 0, 0, 0);
    put(spin, new THREE.CylinderGeometry(.35, .35, .25, 10).rotateZ(Math.PI / 2), dark);
    put(spin, new THREE.CylinderGeometry(.17, .17, .262, 6).rotateZ(Math.PI / 2), metal);
    if (i === 0) noseWheel = holder;
    wheels.push({ holder, spin, r: .35, front: i === 0, leg });
  }
  const setGear = k => { for (const w of wheels) { w.leg.scale.y = Math.max(.05, k); w.leg.visible = k > .06; } };
  batch(root, new Set([cockpitHull, canopy, flame]));
  const setFlaps = flapPanels(root, orange, [{ x: .95, y: 0, z: TE(.95), w: 1.05, d: .34, k: .14 }]);
  const setSpeedBrake = speedBrakePanels(root, orange, [
    { x: 0, y: .755, z: -1.75, w: .6, d: 1.6 },
    { x: 1.25, y: .175, z: -4.9, w: .85, d: .7 },
    { x: -1.25, y: .175, z: -4.9, w: .85, d: .7 },
  ]);
  // ---- wreck look: blackened and the flame out
  const mats = [white, orange];
  let wrecked = false, base = [];          // paint is snapshotted on entering the wreck (Garage colours), restored on leaving
  const wreck = on => {
    if (on && !wrecked) base = mats.map(m => m.color.getHex());
    if (on || wrecked) mats.forEach((m, i) => m.color.setHex(on ? PAINT_WRECK : base[i]));
    wrecked = on;
    // Crumpled airframe, bent controls and shattered canopy remain attached while tumbling.
    root.scale.set(on ? 1.15 : 1, on ? .65 : 1, on ? .78 : 1);
    canopy.visible = !on;
    elevator.rotation.z = on ? .65 : 0; rudder.rotation.z = on ? -.8 : 0;
    aileronL.rotation.z = on ? 1.1 : 0; aileronR.rotation.z = on ? -.7 : 0;
  };
  const nav = {
    left: new THREE.Vector3(5.02, 0, -1.6), right: new THREE.Vector3(-5.02, 0, -1.6),     // on the tip rails
    tail: new THREE.Vector3(0, .64, -5.86), strobe: new THREE.Vector3(0, .98, -.4),
  };
  lampGlass(root, nav, .055);
  // wreckMats / wreckColor / canopy: what wreck() changes, for copies with merged paint (mp/remotes.js)
  root.userData = { guns: [new THREE.Vector3(0, -.15, 7.8)], missiles: [new THREE.Vector3(2, -.4, 1)], wheels, setGear, setSpeedBrake, setFlaps,
    flame, noseWheel, elevator, rudder, aileronL, aileronR, wreck, canopy, wreckMats: mats, wreckColor: PAINT_WRECK, blob: [9.8, 13],
    // Garage livery and scuffs on the flat part of the wing tops (cosmetics.js)
    decalSpots: [1, -1].map(s => [1.3, 1, s * 2.65, .112, -.78, -Math.PI / 2]),
    lights: { head: [], tail: [], nav, halo: 1 } };
  addCockpit(root, { blockers: [cockpitHull], fit: fighterSeat({ hull: cockpitHull, trim: orange }) });
  return root;
}
