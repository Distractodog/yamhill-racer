// The campus in the detailed look (?look=real; real.js hands it to campusmodel.js). It builds what placeCampus builds, from
// the same data, with one smooth-shaded material shared with the town, and collects small trims in blocks of ground that
// are drawn only near the camera. Where things stand, what is solid and which windows light up is decided elsewhere.
import * as THREE from '../../vendor/three/three.module.js';
import { ENTRANCE, partPts } from '../campus.js';
import { gym, larson, mainBuilding, trace } from '../campusdeco.js';
import { addGrounds } from '../campusgrounds.js';
import { nameLetters, nameSign } from '../campusprops.js';
import { buildingSeed, windowThreshold } from '../nightwindows.js';
import { Kit } from './campuskit.js';
import { mainTrims } from './campusmain.js';
import { parts } from './campusparts.js';
import { downpipes, trimsFor } from './campustrims.js';
import * as things from './campusthings.js';
import * as sport from './campussport.js';
import { addCourtyardDressing } from '../campuscourt.js';
import { addCampusPaint } from '../campuspaint.js';
import { groundsMaterial } from '../campusgrounds.js';
import { TRACK } from '../campustrack.js';
import { FLAT, flat, flats } from './campusflat.js';
export { flat };

export const items = far => things.items(Kit, far);
export const ITEM_NEAR = 75;                              // m: from here on lamps, benches, hedges … are their simple versions
export const gate = (terrainAt, plan) => { const k = new Kit({ night: true }); things.gate(k, terrainAt, plan); return k.geometry(); };
// one flat layer: plain triangles and colours in, a mesh out
export function layer(P, C, kinds, name, step, laidAt, ground) { const m = new THREE.Mesh(flats(P, C, kinds, laidAt, ground), groundsMaterial(step)); m.name = name; m.renderOrder = step === 4 ? 3 : step; m.receiveShadow = true; return m; }
// what a colour of the track and the courts stands for
export const flatKind = ([r, g, b]) => r > .9 ? FLAT.paint : Math.abs(r - g) < .03 ? FLAT.concrete : g > r && b < .3 ? FLAT.turf : g > r || r < .6 ? FLAT.court : FLAT.rubber;

const BLOCK = 30, BIG = 60;                             // m: one block of small and of larger trims
const SLICE = 1.5;                                      // ms of a frame for making them
// The shadow of a detailed building is cast by its simple copy, which has the same outline and far fewer faces. The caster
// shows only its back faces, drawn last: in the picture they lie behind the building's own walls and cost next to nothing.
const shade = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.BackSide, shadowSide: THREE.BackSide });
const caster = (near, far) => { near.castShadow = false; const o = new THREE.Mesh(far.geometry, shade); o.name = 'campus-shade'; o.castShadow = true; o.renderOrder = 1; return o; };
const solids = b => { const k = new Kit({ night: true }), seed = buildingSeed(b.parts.flatMap(partPts)); k.pane = a => { k.glow = windowThreshold(seed, ...a); }; return k; };
const MODELS = {
  'Main Building': (b, g, far, m) => { mainBuilding(b, g, far, m, (o, ground, far, m) => parts(o, ground, far, m)); return m; },
  Gym: (b, g, far, m) => { gym(b, g, far, m); return m; },
  'Larson Hall + Heron Books HQ': (b, g, far, m) => { larson(b, g, far, m); return m; },
  'Entrance flags': (b, g, far, m) => { things.flags(b, g, far, m); return m; },
};
// how far from the camera a block of trims is drawn (m), by the level's own numbers (graphics.js)
const reachOf = d => !d.shadows ? 28 : d.campusNear > 400 ? 60 : d.treeNear < 400 ? 24 : 28, FURTHER = 1.8;      // (times that for the larger ones)

export function tile(td) {
  const kit = new Kit({ size: BLOCK }), big = new Kit({ size: BIG }), nets = new Kit({ size: BIG }), pipes = [], does = Object.assign(trimsFor(kit, big), { pipes }), ground = td.terrainAt; kit.queue = big.queue = nets.queue = [];
  // what the builders report (campusdeco.js trace) is noted down and made at the end
  const hear = Object.fromEntries(Object.keys(does).filter(k => typeof does[k] === 'function').map(k => [k, (...a) => { kit.queue.push(() => does[k](...a)); }]));
  const near = fn => { trace.on = hear; try { return fn(); } finally { trace.on = null; } };
  const mesh = (kitOf, mat, far) => { const o = new THREE.Mesh(kitOf.geometry(), mat); o.name = far ? 'campus-far' : 'campus-near'; o.castShadow = o.receiveShadow = true; return o; };
  return {
    kit, ground,
    // one building; other buildings are pushed onto `geos` and merged by the caller
    *place(group, lods, geos, b, mat) {
      if (b.with === 'grounds') return;
      const some = (...list) => { const o = new THREE.Group(); o.visible = false; if (list.length) o.add(...list); group.add(o); return o; }, model = MODELS[b.name];
      let cx = 0, cz = 0, n = 0; for (const p of b.parts) for (const q of partPts(p)) { cx += q[0]; cz += q[1]; n++; } cx /= n; cz /= n;
      if (!b.with && !model && !b.satelliteDetail) { geos.push(near(() => parts(b, ground, false, solids(b))).geometry()); return; }
      if (!b.with && !model) { const a = near(() => mesh(parts(b, ground, false, solids(b)), mat, false)); yield 'buildings'; const c = mesh(parts(b, ground, true, solids(b)), mat, true); lods.push({ near: some(a, caster(a, c)), far: some(c), cx, cz }); return; }
      const real = { near: some(), far: some() }, plain = { near: some(), far: some() };
      if (!b.with) {        // (steps, canopies … belong to a building's own model; only the Low level's plain ones draw them apart)
        const a = near(() => mesh(model(b, ground, false, solids(b)), mat, false)); real.near.add(a); yield 'buildings'; const c = mesh(model(b, ground, true, solids(b)), mat, true); real.far.add(c); if (b.name !== 'Entrance flags') real.near.add(caster(a, c)); yield 'buildings';
      }
      plain.near.add(mesh(parts(b, ground, false, solids(b), true), mat, false)); plain.far.add(mesh(parts(b, ground, true, solids(b), true), mat, true)); yield 'buildings';
      if (b.name === 'Main Building') {
        const { at, N } = ENTRANCE, letters = nameLetters([at[0] - N[0] * 0.12, b.floor + 3.98, at[1] - N[1] * 0.12], N), sign = nameSign(ground); if (letters) real.near.add(letters); if (sign) plain.near.add(sign);
        mainTrims(kit, b, big); yield 'buildings';
        const court = addCourtyardDressing(group, ground); addCampusPaint(group, ground); yield 'buildings';
        const a = some(), c = some(), jobs = []; addGrounds(a, c, ground, mat, { kit, things, Kit, flats, court, jobs, caster }); for (const job of jobs) { yield 'buildings'; job(); } lods.push({ near: a, far: c, cx, cz }); yield 'buildings';
      }
      lods.push({ ...real, plain, cx, cz });
    },
    // goals and tennis nets stand in the campus's own mesh
    more(geos) { if (td.tx || td.tz) return; const k = new Kit({ night: true }); sport.goals(k, nets, TRACK.level ?? ground(...TRACK.c)); sport.nets(k, nets, ground); geos.push(k.geometry()); },
    landmark(geos, b) { geos.push(near(() => parts(b, ground, false, solids(b))).geometry()); },
    // The trims are made once the tile stands, a little in every frame while the camera is around, so the tile is there as
    // soon as before. The answer is called every frame (world.js updateLOD): it makes, shows and hides them.
    finish(group, mat) {
      const work = kit.queue, list = []; if (!work.length) return null; let blocks = null, next = 0; const was = new THREE.Vector3(); kit.queue = big.queue = nets.queue = null;
      work.push(() => downpipes(big, pipes, ground));
      const add = ([b, far, always]) => {
        if (!b.n) return; const g = kit.geometry(b); g.computeBoundingBox(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat);
        m.name = 'campus-trims'; m.receiveShadow = true; m.renderOrder = -1;      // (before the walls they cover, which then need no light worked out)
        m.visible = false; m.matrixWorld.copy(group.matrixWorld); m.userData.far = far; m.userData.always = !!always; group.add(m); list.push(m);
      };
      return (cam, detail) => {
        const slow = Math.hypot(cam.x - was.x, cam.y - was.y, cam.z - was.z) < 1.5; was.copy(cam);      // (not in a fast flight past)
        if (slow && blocks?.length !== 0) { const end = performance.now() + SLICE; do { if (next < work.length) { work[next](); work[next++] = null; } else { blocks ||= [...[...kit.blocks.values()].map(b => [b, 1]), ...[...big.blocks.values()].map(b => [b, FURTHER]), ...[...nets.blocks.values()].map(b => [b, FURTHER, true])]; const b = blocks.pop(); if (b) add(b); if (!blocks.length) { kit.blocks.clear(); big.blocks.clear(); nets.blocks.clear(); break; } } } while (performance.now() < end); }
        // (the Low level draws the plain models, which these trims do not fit; the nets of goals and courts stay)
        const r = reachOf(detail), low = !detail.shadows; for (const m of list) m.visible = (!low || m.userData.always) && m.geometry.boundingBox.distanceToPoint(cam) < r * m.userData.far;
      };
    },
  };
}
