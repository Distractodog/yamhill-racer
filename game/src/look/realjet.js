// An aircraft whose shape comes from a file (realmodels.js). The old model stays as the frame: its pivots, places, paint
// and cockpit. Everything that moves (gear legs and their doors, wheels, tail, flaps) is a bone of one skeleton, so the
// whole aircraft is one mesh for each paint however much of it moves; the file tells hinges and how the gear folds.
import * as THREE from 'three';
import { VehiclePaint, geometryOf } from './vehiclepaint.js';
import { Parts } from './partskit.js';
import { navLamps } from './aircraftdetails.js';
import { flameGeometry } from './aircraft.js';
import { seatBlockers } from '../models/vehiclelook.js';
import { flapAngle } from '../flaps.js';
import { joined, withLight, lighter, view, quiet } from './realmodels.js';

// Places of the Stealth fighter (model space, m). ground: where its wheels stand; the source's legs are pressed together,
// ours are let out to it. nozzles: [x, y, radius, length, share of the width, of the height]
const GROUND = -1.6, NOZZLE_Z = -3.55, NOZZLES = [.52, -.52].flatMap(x => [[x, -.25, .27, 2.5, 1.25, .8]]);
const NAV = { left: [4.80, -.345, -2.25], right: [-4.80, -.345, -2.25], tail: [0, -.10, -5.16] }, GUN = [-.93, .10, 1.75], BAY = [.45, -1.05, 1.1], TIPS = [4.80, -.34, -2.6];

// who sits in it, seen through the canopy: helmet with its visor and mask, shoulders, arms on the consoles
function pilot(k, lite) {
  const y = .455, z = 4.02, seg = lite ? 10 : 32, m = lite ? 8 : 20;
  k.ball([0, y, z], [.104, .112, .122], '#c9ccc8', 'gloss', { seg }); k.ball([0, y + .008, z + .016], [.101, .084, .118], '#0d1115', 'glass', { seg, cut: [.22, .66], around: [-1.45, 1.45] });
  k.ball([0, y - .066, z + .092], [.046, .048, .052], '#24272b', 'plastic', { seg: m }); if (!lite) k.pipe([[0, y - .10, z + .12], [.03, y - .19, z + .13], [.09, y - .26, z + .04]], .016, '#2a2d31', 'rubber', { smooth: 2, seg: 8 });
  k.ball([0, y - .235, z - .035], [.185, .125, .105], '#4b5443', 'cloth', { seg: m }); k.pipe([[0, y - .17, z - .02], [0, y - .06, z - .01]], .062, '#3a4236', 'cloth', { seg: m });
  for (const s of [1, -1]) { k.pipe([[s * .165, y - .20, z - .03], [s * .235, y - .37, z + .07], [s * .20, y - .40, z + .28]], [.056, .046, .036], '#4b5443', 'cloth', { smooth: 2, seg: lite ? 6 : 14 }); k.ball([s * .20, y - .395, z + .31], [.036, .034, .046], '#22252a', 'leather', { seg: m }); k.tube([s * .075, y - .14, z + .06], [s * .065, y - .34, z + .085], .018, '#8b8f7c', 'cloth', { seg: 6 }); }
}
export function drawn(fill) { const k = new Parts(); fill(k); const g = geometryOf({ p: k.p.slice(), n: k.n.slice(), c: k.c.slice(), f: k.f.slice(), own: true }), n = g.attributes.position.count, one = new Uint8Array(n * 4); for (let i = 0; i < n; i++) one[i * 4] = 255; g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(n * 4), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(one, 4, true)); return g; }
export const alike = (a, b) => { for (const name of Object.keys(b.attributes)) if (!a.attributes[name]) b.deleteAttribute(name); return b; };

export async function prepareJet(kit) {
  const { parts, spots } = kit; kit.nav = Object.fromEntries(Object.entries({ ...NAV, strobe: [0, spots.strobe[1], spots.strobe[2]] }).map(([k, p]) => [k, new THREE.Vector3(...p)]));
  for (const level of [0, 1]) { const lite = level > 0; for (const [name, fill] of [['fixed', k => navLamps(k, kit.nav, .045, lite)], ['seat fixed', k => pilot(k, lite)]]) { const g = parts[name + level]; parts[name + level] = joined(g, alike(g, drawn(fill))); await quiet(); } }
  kit.near = Object.fromEntries(Object.entries(parts).filter(([k]) => k.endsWith('0')).map(([k, g]) => { const name = k.slice(0, -1), light = parts[`${name}1`]; return [name, light && name !== 'seat body' && name !== 'glass' ? withLight(g, light) : g]; }));      // (the seat's floor is cut from that one: models/jetcockpit.js)
  kit.lining = joined(parts.body1, parts['seat body1']);
  kit.flames = [false, true].map(lite => flameGeometry(NOZZLES.flatMap(([x, y, r, l, sx, sy]) => [[x, y, r, l, sx, sy], [x, y, r * .8, l * .28, sx, sy]]), lite)); return kit;
}

const AWAY = 14;                                                             // m: from here the lighter shape is less than a pixel off
let dark = null;
const LEAVE = /^cabin-|^vehicle-|^cosmetic-|^cockpit/, _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
export function fitJet(model, kit, lite) {
  const ud = model.userData, hidden = seatBlockers.get(model), [hull, rim] = hidden, keep = new Set([hull, rim, ud.canopy, ud.flame]), roles = new Map(), gone = [];
  ud.cockpit?.again?.();                                                       // sat in already: the seat is made anew round the new body
  const walk = o => { if (LEAVE.test(o.name)) return; if (o.isMesh) { const r = o.material.userData?.cosmeticRole; if (r && !roles.has(r)) roles.set(r, o.material); if (!keep.has(o)) gone.push(o); } o.children.forEach(walk); };
  walk(model); for (const o of gone) { o.removeFromParent(); o.geometry.dispose(); } hidden.length = 2;

  // ---- the skeleton: the old legs, forks and wheels are its bones too
  const bones = [new THREE.Bone()], still = new THREE.Matrix4(), inverse = [still.clone()], legs = [], find = Object.fromEntries(kit.bones.map((b, i) => [b.name, i + 1])); model.add(bones[0]); bones[0].name = 'still';
  kit.bones.forEach((b, i) => {
    const leg = /^leg(\d)/.exec(b.name), n = +b.name.at(-1), w = ud.wheels[n]; let o;
    if (leg) { const s = kit.bones[find[`spin${n}`] - 1], drop = b.at[1] - s.at[1]; w.leg.scale.set(1, 1, 1); w.leg.position.fromArray(b.at); o = new THREE.Bone(); w.leg.add(o); w.holder.position.set(s.at[0] - b.at[0], -drop, s.at[2] - b.at[2]); w.r = s.r; w.hubWidth = s.w * 1.02; legs[n] = { w, strut: o, drop, let: (b.at[1] - GROUND - s.r) / drop }; }
    else if (/^steer/.test(b.name)) o = w.holder; else if (/^spin/.test(b.name)) { o = w.spin; o.position.set(0, 0, 0); } else { o = new THREE.Bone(); o.position.fromArray(b.at); model.add(o); }
    if (!o.name) o.name = b.name; bones.push(o); inverse.push(new THREE.Matrix4().makeTranslation(-b.at[0], -b.at[1], -b.at[2]));
  });
  const skeleton = new THREE.Skeleton(bones, inverse), folds = kit.bones.map((b, i) => b.keys && { o: /^leg/.test(b.name) ? ud.wheels[+b.name.at(-1)].leg : bones[i + 1], keys: b.keys }).filter(Boolean);

  // ---- the meshes: one for each paint, and what the view from the seat hides apart from the rest
  const plain = new VehiclePaint({ air: true, vertexColors: true }), of = name => /body$/.test(name) ? roles.get('body') : /trim$/.test(name) ? roles.get('trim') : name === 'wheels' ? roles.get('wheels') || plain : plain;
  const shape = name => { const g = view(lite ? kit.parts[`${name}1`] : kit.near[name]); if (lite) g.userData.far = kit.parts[`${name}2`] || null; return g; };
  for (const name of ['body', 'trim', 'wheels', 'fixed']) { const o = new THREE.SkinnedMesh(shape(name), of(name)); o.name = `skin-${name}`; o.bind(skeleton, still); o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, .5), 9.5); o.boundingBox = new THREE.Box3(new THREE.Vector3(-4.85, GROUND, -6), new THREE.Vector3(4.85, 1.9, 7.15)); o.castShadow = o.receiveShadow = true; lighter(o, AWAY); model.add(o); }
  const seat = (o, name) => { o.geometry.dispose(); o.geometry = shape(name); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); o.material = of(name); o.castShadow = o.receiveShadow = true; o.visible = true; lighter(o, AWAY); };
  seat(hull, 'seat body'); seat(rim, 'seat trim'); const inside = new THREE.Mesh(new THREE.BufferGeometry(), plain); model.add(inside); seat(inside, 'seat fixed'); hidden.push(inside);
  // the gaps between panels are real: behind them stands the inner side of the far skin, plain black, or the sky would show
  if (!lite) { dark ||= new THREE.MeshBasicMaterial({ color: '#07080a', side: THREE.BackSide }); const o = new THREE.SkinnedMesh(view(kit.lining), dark); o.name = 'skin-lining'; o.bind(skeleton, still); o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, .5), 9.5); o.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, .5, 1)); o.renderOrder = 1; model.add(o); hidden.push(o); }
  const c = ud.canopy; c.geometry.dispose(); c.geometry = shape('glass'); c.position.set(0, 0, 0); c.material = new VehiclePaint({ air: true, vertexColors: true, transparent: true }); c.castShadow = false;
  if (ud.flame) { ud.flame.geometry.dispose(); ud.flame.geometry = view(kit.flames[lite ? 1 : 0]); ud.flame.position.set(0, 0, NOZZLE_Z); }

  // ---- gear: 0 folded … 1 down, along the file's own keys; the legs are let out as they come down
  let gear = -1, flaps = 0, brake = 0;
  ud.setGear = k => {
    k = Math.max(0, Math.min(1, k)); if (k === gear) return; gear = k;
    for (const { o, keys } of folds) { const u = k * (keys.length - 1), i = Math.min(keys.length - 2, Math.floor(u)), t = u - i, a = keys[i], b = keys[i + 1]; o.position.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); o.quaternion.set(a[3], a[4], a[5], a[6]).slerp(_q.set(b[3], b[4], b[5], b[6]), t); }
    for (const { w, strut, drop, let: far } of legs) { const s = 1 + (far - 1) * k; strut.scale.y = s; w.holder.position.y = -drop * s; w.leg.visible = k > .02; }
  };
  // ---- control surfaces: the angles are the old model's (jet.js syncMesh), the hinges the file's
  const hinge = name => ({ o: bones[find[name]], axis: new THREE.Vector3(...kit.bones[find[name] - 1].axis) }), [flapL, flapR, aileronL, aileronR, tailL, tailR, rudderL, rudderR] = ['flapL', 'flapR', 'aileronL', 'aileronR', 'tailL', 'tailR', 'rudderL', 'rudderR'].map(hinge);
  const swing = ({ o, axis }, a, bent = 0) => { o.quaternion.setFromAxisAngle(axis, a); if (bent) o.quaternion.premultiply(_r.setFromAxisAngle(Z, bent)); };
  ud.setFlaps = p => { flaps = flapAngle(p); }; ud.setSpeedBrake = a => { brake = a; };
  // air brake: no panel of its own; as on the real one the rudders spread, the ailerons go up and the flaps down
  ud.animate = vehicle => {
    const yaw = -(vehicle.input?.jet?.yaw || 0) * .4, e = ud.elevator.rotation, l = ud.aileronL.rotation, r = ud.aileronR.rotation; ud.rudder.rotation.y = 0;
    swing(flapL, -flaps - brake * .5); swing(flapR, -flaps - brake * .5); swing(aileronL, l.x + brake * .5, l.z); swing(aileronR, r.x + brake * .5, r.z); swing(tailL, e.x, e.z); swing(tailR, e.x, e.z); swing(rudderL, yaw - brake * .5); swing(rudderR, yaw + brake * .5);
    legs.forEach(({ w }, i) => { w.spin.rotation.x = vehicle.wheels[i].spin; });
  };
  ud.setGear(1);

  // ---- places
  ud.guns = [new THREE.Vector3(...GUN)]; ud.missiles = [new THREE.Vector3(...BAY)]; ud.tips = TIPS; ud.blob = [9.6, 13]; ud.decalPanels = kit.decals; ud.lights = { ...ud.lights, nav: kit.nav };
  ud.scuffPanels = kit.decals.map(([w, h, x, y, z, a]) => [w, h * .8, x, y - .002, z, a]); model.getObjectByName('cosmetic-scuffs')?.children.forEach((o, i) => { const p = ud.scuffPanels[i]; if (p) { o.position.set(p[2], p[3], p[4]); o.rotation.x = p[5]; } });
  ud.nearTriangles = Object.values(kit.near).reduce((s, g) => s + (g.userData.n || g.index.count) / 3, 0);
  model.updateMatrixWorld(true); return model;
}
