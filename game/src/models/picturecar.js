// Ethan's own cars from Rally 56, in both looks. A car's shape and picture come from assets/cars/<file>.bin (made by
// tools/look/import/picturecar.mjs), fetched when the car is first wanted; until then a simple stand-in of the same outline
// shows. Every model of that car is then finished in place, and whoever holds it is told (vehiclelook.js onModel).
// The body is one mesh with three levels in one index: your own car, other players', and from afar; the middle one also throws
// the shadow. The stand-in stays, unseen, as what bodyclearance.js and the wheel arches measure.
// All numbers in CARS are in the car's own space: metres, +z forward, +x its left, the road at y = 0.
//   wheels: [half track, front axle z, rear axle z, tyre radius, tyre width] as the body was made for them
//   front: [half track, width as a share of the rear] of front wheels that stand further in. tyre: our own tyre's radius and width (share of those), lift: the body sits this much higher over it (room for the springs)
//   style -1: plain paint, no stripes unless the Garage puts some on. clear: the picture itself says what is a window (its fourth channel is 0 there, picturecar_prep.py)
//   chrome: its bright parts are chrome, but for the lamps round x and x at y, of radius r
//   rim: wheelkit.js. glass: windows lie above y, between z and z. door: race number [z, y, size]. bonnet: [z, size]
//   mirror: the left door mirror { x: [in, out], y: [low, high], z: at its middle, own: the file's are torn, all beyond [x, y] between z and z and over the door's shoulder goes, chromeMirrors() stand there, in the picture's colours at [u, v] }; its glass is in mirrorshapes.js
//   head / tail / reverse / turn / mirror: places on the left side; exhaust. style: which stripes (carpaint.js)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WHEEL_POS } from '../wheelplaces.js';
import { SHAPES } from './carshapes.js';
import { PictureLambert, skinUniforms, paintSkin } from './carpaint.js';
import { wheelGeometry } from '../look/wheelkit.js';
import { Parts } from '../look/partskit.js';
import { addModelSource, carSkin, lightNow } from './vehiclelook.js';
import { soilModel } from './dirt.js';
import { chromeMirrors, shoulder } from './mirrorshapes.js';

export const CARS = {
  sports: { file: 'comet', style: 2, wheels: [.765, 1.165, -1.24, .31, .28], front: [.695, .84], tyre: [.97, .96], lift: .022, mirror: { x: [.742, .846], y: [.776, .864], z: .437 }, ends: [-2.1, 2.1], glass: [.78, -.50, 1.02], door: [.12, .54, .50], bonnet: [1.42, .52],
    rim: { style: 'y', spokes: 7, share: .78, fat: .8 }, caliper: '#d9a300', head: [[.50, .50, 1.83]], tail: [[.50, .72, -1.93]], reverse: [[.34, .57, -2.0]], turn: [[.60, .56, 1.70], [.69, .72, -1.88]], exhaust: [[0, .35, -2.02]] },
  race: { file: 'halcyon', style: 4, wheels: [.83, 1.415, -1.515, .35, .32], tyre: [.985, .95], lift: .010, ends: [-2.4, 2.4], glass: [.60, -.27, 1.12], door: [-2.25, .91, .40], bonnet: [1.62, .40], behind: .26, aside: .54,
    rim: { style: 'twin', spokes: 10, share: .74, fat: .8 }, caliper: '#3a3d42', head: [[.82, .53, 1.99]], tail: [[.72, .47, -2.40]], reverse: [[.34, .40, -2.40]], turn: [[.74, .70, 1.70], [.93, .47, -2.38]], exhaust: [[.12, .40, -2.36], [-.12, .40, -2.36]] },
  rally: { file: 'yarrow', style: -1, wheels: [.785, 1.135, -1.33, .335, .235], tyre: [1, 1], lift: 0, ends: [-2.05, 2.05], clear: true, glass: [.90, -1.90, .97], door: [.10, .62, .50], bonnet: [1.25, .50], mirror: { x: [.805, .92], y: [.908, .990], z: .345 },
    rim: { style: 'star', spokes: 10, share: .78, fat: 1.05, tread: 'road', metal: 'enamel' }, caliper: '#1c1d20', head: [[.58, .67, 1.62]], tail: [[.62, .83, -1.83]], reverse: [[.60, .75, -1.86]], turn: [[.66, .70, 1.50], [.66, .92, -1.80]], high: [0, 1.30, -1.66], exhaust: [[-.36, .17, -2.0]] },
  truck: { file: 'nomad', style: 3, wheels: [.77, 1.35, -1.21, .42, .30], tyre: [.98, .97], lift: .02, ends: [-2.246, 2.249], glass: [1.02, -.27, 1.02], door: [.34, .80, .62], bonnet: [1.42, .50], behind: .035, room: [.69, .3, 1.15, -.31, .96], mirror: { x: [.794, .940], y: [1.096, 1.234], z: .578 },
    rim: { style: 'beadlock', spokes: 8, share: .56, tread: 'block', lugs: 24, fat: .8 }, head: [[.65, .91, 1.99]], tail: [[.65, .90, -2.12]], reverse: [[.62, .78, -2.17]], turn: [[.80, .90, 1.82], [.66, 1.03, -2.14]], exhaust: [[.45, .52, -2.18]] },
  classic: { file: 'drifter', style: -1, wheels: [.785, 1.59, -1.37, .302, .235], tyre: [1, 1], lift: 0, ends: [-2.5, 2.5], clear: true, chrome: [.47, .70, .610, .088], glass: [.92, -1.66, .90], door: [.02, .62, .55], bonnet: [1.45, .50], mirror: { x: [.87, .975], y: [.943, 1.03], z: .46, own: [.83, .935, .28, .62], chrome: [7604, 14950], paint: [8464, 48591] },
    rim: { style: 'magnum', spokes: 5, share: .66, tread: 'road' }, caliper: '#2a2b2d', head: [[.70, .61, 2.36], [.47, .61, 2.38]], tail: [[.69, .745, -2.43]], reverse: [[.60, .685, -2.43]], turn: [[.88, .585, 2.36], [.78, .745, -2.42]], exhaust: [[.54, .325, -2.42], [-.54, .325, -2.42]] },
  muscle: { file: 'talon', style: -1, wheels: [.83, 1.395, -1.302, .342, .265], tyre: [1, 1], lift: 0, ends: [-2.4, 2.38], clear: true, glass: [.93, -1.72, .72], door: [.02, .62, .55], bonnet: [1.35, .50], mirror: { x: [.955, 1.10], y: [.935, 1.06], z: .36 },
    rim: { style: 'star', spokes: 10, share: .795, fat: 1.0, tread: 'road' }, caliper: '#1c1d20', head: [[.76, .65, 2.12]], tail: [[.62, .845, -2.26]], reverse: [[.50, .84, -2.28]], turn: [[.88, .66, 1.98], [.76, .85, -2.22]], exhaust: [[.60, .28, -2.36], [-.60, .28, -2.36]] },
};
const RADIUS = .38, FAR_AT = 70, NEAR_OTHERS = 1;
const V3 = THREE.Vector3, lin = hex => new THREE.Color(hex);

// ---- where the body sits: his axles on ours. to: car space → body space
export function seatOf(type, p = null, suspension) {
  const row = CARS[type], [track, zf, zr, R, W] = row.wheels, mass = p?.mass ?? 750, long = p?.length ?? 1, rad = p?.radius ?? RADIUS, r0 = R * row.tyre[0];
  const sag = .3 - suspension.restLength + mass * 24 / (4 * suspension.springK), F = WHEEL_POS[0], B = WHEEL_POS[2], ZF = F[2] * long, ZB = B[2] * long;
  let s = (ZF - ZB) / (zf - zr); const hub = (y, r) => y + sag - (rad - r), yF = hub(F[1], r0 * s), yB = hub(B[1], r0 * s), turn = Math.atan2(yF - yB, ZF - ZB); s = Math.hypot(yF - yB, ZF - ZB) / (zf - zr);
  const wide = s * (row.wide || 1), c = Math.cos(turn) * s, q = Math.sin(turn) * s, low = R - (row.lift || 0) / 1;                       // (his axle height at our hubs, the body a little higher)
  const to = new THREE.Matrix4().set(wide, 0, 0, 0, 0, c, q, yB - c * low - q * zr, 0, -q, c, ZB + q * low - c * zr, 0, 0, 0, 1);
  return { s, wide, to, from: to.clone().invert(), hubs: [yF, yF, yB, yB], z: [ZF, ZF, ZB, ZB], x: track * wide, r: r0 * s, w: W * row.tyre[1] * s, front: row.front ? { x: row.front[0] * wide, w: W * row.tyre[1] * s * row.front[1] } : null };
}

// ---- files
const kits = new Map(), asked = new Map(), waiting = new Map(), listeners = new Set(), queue = new Set(); let open = typeof window === 'undefined';
export function unpackCar(buffer) {
  const v = new DataView(buffer); if (v.getUint32(0, true) !== 0x31435259) throw new Error('not a packed car');
  const n = v.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n))), from = 8 + n, total = h.levels.reduce((a, b) => a + b);
  return { ...h, q: new Uint16Array(buffer, from + h.at[0], h.corners * 3), uv: new Uint16Array(buffer, from + h.at[1], h.corners * 2), light: new Int8Array(buffer, from + h.at[2], h.corners * 4),
    index: new (h.wide === 2 ? Uint16Array : Uint32Array)(buffer, from + h.at[3], total), image: new Uint8Array(buffer, from + h.at[4], h.picture) };
}
// modelled door mirrors in place of the file's own, in the two levels that are seen from near (row: `mirror` of the car's line)
function newMirrors(row, file) {
  if (!row?.own) return file; const { corners: n, q, uv, light, index, levels: [a, b, c], lo, hi } = file, { p, n: N, faces, painted } = chromeMirrors(), more = p.length / 3, grow = (A, k) => { const out = new A.constructor((n + more) * k); out.set(A); return out; }, Q = grow(q, 3), U = grow(uv, 2), L = grow(light, 4), [X, Y, Z0, Z1] = row.own;
  for (let i = 0; i < more; i++) { for (let k = 0; k < 3; k++) { Q[(n + i) * 3 + k] = Math.round(Math.min(1, Math.max(0, (p[i * 3 + k] - lo[k]) / (hi[k] - lo[k]))) * 65535); L[(n + i) * 4 + k] = Math.round(N[i * 3 + k] * 127); } U.set(i < painted ? row.chrome : row.paint, (n + i) * 2); }
  const mid = (i, k) => lo[k] + (q[index[i] * 3 + k] + q[index[i + 1] * 3 + k] + q[index[i + 2] * 3 + k]) / 3 * (hi[k] - lo[k]) / 65535, num = (i, j, k) => lo[k] + q[index[i + j] * 3 + k] * (hi[k] - lo[k]) / 65535,
    under = i => [0, 1, 2].every(j => { const x = Math.abs(num(i, j, 0)), z = num(i, j, 2); return x > .838 && x < .918 && z > .385 && z < .855 && num(i, j, 1) > shoulder(x) - .03; }), side = (i, j) => Math.abs(lo[0] + q[index[i + j] * 3] * (hi[0] - lo[0]) / 65535);
  const level = (from, count) => { const out = []; for (let i = from; i < from + count; i += 3) if (!((mid(i, 2) > Z0 && mid(i, 2) < Z1 && mid(i, 1) > Y && Math.max(side(i, 0), side(i, 1), side(i, 2)) > X || mid(i, 2) > .44 && mid(i, 2) < .86 && Math.abs(mid(i, 0)) > .836 && Math.abs(mid(i, 0)) < .915 && mid(i, 1) > shoulder(Math.abs(mid(i, 0))) + .003 || under(i)))) out.push(index[i], index[i + 1], index[i + 2]); for (const f of faces) out.push(n + f); return out; };
  const near = level(0, a), next = level(a, b), all = new index.constructor(near.length + next.length + c); all.set(near); all.set(next, near.length); all.set(index.subarray(a + b), near.length + next.length);
  return { ...file, first: n, corners: n + more, q: Q, uv: U, light: L, index: all, levels: [near.length, next.length, c] };
}
const quiet = () => new Promise(done => typeof requestIdleCallback === 'function' ? requestIdleCallback(done, { timeout: 200 }) : setTimeout(done, 0));
const tell = (name, model) => listeners.forEach(fn => { try { fn(name, model); } catch (e) { console.warn('car model:', e); } });
async function pictureOf(image) {
  if (typeof createImageBitmap !== 'function') return null;
  const small = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? { resizeWidth: 1024, resizeHeight: 1024, resizeQuality: 'medium' } : {};
  const map = await createImageBitmap(new Blob([image], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...small });
  const t = new THREE.Texture(map); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
}
// (also for tests in Node, which hand in the file themselves)
export async function installCar(type, buffer) {
  const file = newMirrors(CARS[type].mirror, unpackCar(buffer)), picture = await pictureOf(file.image); await quiet(); const kit = { file, picture: { value: picture }, bodies: new Map() }; kits.set(type, kit);
  for (const ref of waiting.get(type) || []) { const model = ref.deref(); if (!model) continue; await quiet(); finish(model, kit); tell(`car/${type}`, model); }
  waiting.delete(type); tell(`car/${type}`, null); return kit;
}
function want(name) {
  const type = name.startsWith('car/') ? name.slice(4) : ''; if (!CARS[type]) return false; if (kits.has(type)) return true; if (!open) { queue.add(name); return false; }
  if (asked.has(type) || typeof fetch !== 'function' || typeof window === 'undefined') return false;
  asked.set(type, fetch(new URL(`../../assets/cars/${CARS[type].file}.bin`, import.meta.url).href, { priority: 'low' }).then(r => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }).then(b => installCar(type, b))
    .catch(e => { console.warn(`car ${type}:`, e.message || e); setTimeout(() => asked.delete(type), 15000); }));
  return false;
}
// the start map is up (main.js): from now on cars may be fetched; the one that is driven first
export function openCars(first) { if (open) return; open = true; want(`car/${first}`); for (const name of queue) want(name); queue.clear(); }
addModelSource({ want, onFitted: fn => { listeners.add(fn); return () => listeners.delete(fn); }, fitted: name => name.startsWith('car/') && kits.has(name.slice(4)) });

// ---- the body of one car in our space: its numbers are shared by all its models
function bodyOf(kit, seat) {
  const key = seat.to.elements.map(v => v.toFixed(5)).join(); let g = kit.bodies.get(key); if (g) return g;
  const { corners: n, q, lo, hi, uv, light, index, levels } = kit.file, P = new Float32Array(n * 3), N = new Float32Array(n * 3), rest = new Int16Array(n * 4), e = seat.to.elements, d = seat.from.elements, step = [0, 1, 2].map(k => (hi[k] - lo[k]) / 65535);
  for (let i = 0, o = 0, r = 0; i < n; i++, o += 3, r += 4) {
    const x = lo[0] + q[o] * step[0], y = lo[1] + q[o + 1] * step[1], z = lo[2] + q[o + 2] * step[2], a = light[r], b = light[r + 1], c = light[r + 2];
    P[o] = e[0] * x; P[o + 1] = e[5] * y + e[9] * z + e[13]; P[o + 2] = e[6] * y + e[10] * z + e[14];
    const X = d[0] * a, Y = d[5] * b + d[6] * c, Z = d[9] * b + d[10] * c, l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1); N[o] = X * l; N[o + 1] = Y * l; N[o + 2] = Z * l;
    rest[r] = P[o] / 8 * 32767; rest[r + 1] = P[o + 1] / 8 * 32767; rest[r + 2] = P[o + 2] / 8 * 32767; rest[r + 3] = 32767;
  }
  g = new THREE.BufferGeometry(); const set = (name, a, k, norm = false) => g.setAttribute(name, new THREE.BufferAttribute(a, k, norm)); set('position', P, 3); set('normal', N, 3); set('uv', uv, 2, true); set('rest', rest, 4, true); g.setIndex(new THREE.BufferAttribute(index, 1)); g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData = { levels, smooth: smoother(kit, P, N) }; kit.bodies.set(key, g); return g;
}
// a dent bends the light the file came with: by how much the faces round each place have turned
function smoother(kit, P, N) {
  const near = kit.file.levels[0], index = kit.file.index; let id = null, rest = null, places = 0;
  const faces = p => { const s = new Float32Array(places * 3); for (let i = 0; i < near; i += 3) { const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (let k = 0; k < 3; k++) { const o = id[index[i + k]] * 3; s[o] += x; s[o + 1] += y; s[o + 2] += z; } }
    for (let o = 0; o < s.length; o += 3) { const l = 1 / (Math.sqrt(s[o] ** 2 + s[o + 1] ** 2 + s[o + 2] ** 2) || 1); s[o] *= l; s[o + 1] *= l; s[o + 2] *= l; } return s; };
  return g => {
    if (!id) { const q = kit.file.q, at = new Map(); id = new Uint32Array(q.length / 3); for (let i = 0; i < id.length; i++) { const k = (q[i * 3] * 65536 + q[i * 3 + 1]) * 65536 + q[i * 3 + 2]; let j = at.get(k); if (j === undefined) at.set(k, j = places++); id[i] = j; } rest = faces(P); }
    const now = faces(g.attributes.position.array), n = g.attributes.normal.array;
    for (let i = 0, o = 0; o < n.length; i++, o += 3) { const k = id[i] * 3, x = N[o] + now[k] - rest[k], y = N[o + 1] + now[k + 1] - rest[k + 1], z = N[o + 2] + now[k + 2] - rest[k + 2], l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); n[o] = x * l; n[o + 1] = y * l; n[o + 2] = z * l; }
    g.attributes.normal.needsUpdate = true;
  };
}
const _at = new V3();
function finish(model, kit) {
  const ud = model.userData, { body, standIn, seat, light } = ud.picture, from = bodyOf(kit, seat), g = new THREE.BufferGeometry(), [a, b, c] = from.userData.levels, parts = [[0, a], [a, b], [a + b, c]];
  for (const [name, x] of Object.entries(from.attributes)) g.setAttribute(name, x); g.setIndex(ud.picture.index = from.index); g.boundingBox = from.boundingBox.clone(); g.boundingSphere = from.boundingSphere.clone(); g.userData = from.userData; g.dispose = () => {};      // (its numbers belong to all of them)
  body.geometry = g; body.visible = true; body.userData.kinds = new Map(kit.file.spots.map(([u, v], k) => [u * 65536 + v, k])); standIn.visible = false; body.material.skin.tCar.value = kit.picture.value;
  const draw = i => body.geometry.setDrawRange(...(ud.picture.cut?.parts || parts)[i]); draw(light ? NEAR_OTHERS : 0);
  // The distant shell leaves holes through the bed, bonnet and wheel wells. Cast from the intact
  // middle level even in the seat, where the visible level has its roof and pillars cut away.
  body.onBeforeShadow = () => draw(1); body.onAfterShadow = () => draw(light ? NEAR_OTHERS : 0); body.onBeforeRender = (r, scene, camera) => draw(camera?.isPerspectiveCamera && _at.setFromMatrixPosition(body.matrixWorld).distanceToSquared(camera.position) > FAR_AT * FAR_AT ? 2 : light ? NEAR_OTHERS : 0);
  ud.nearTriangles = a / 3; ud.farTriangles = c / 3; if (ud.picture.eye) seatedIn(model, ud.picture.eye); model.updateMatrixWorld(true);
}
// While you sit in it (eye: where, in our space; null = you have left): the faces of its windows, pillars and roof that are
// turned to you go, the cabin has its own. The mirrors stay.
export function seatedIn(model, eye) {
  const ud = model.userData, pic = ud.picture, g = pic.body.geometry; pic.eye = eye; pic.dark.visible = !eye; if (!g.userData.levels) return; const kit = kits.get(pic.type), [a, b, c] = g.userData.levels, index = kit.file.index; let cut = null;
  if (eye) {
    cut = kit.cut ||= (() => {
      const { row, seat } = pic, P = g.attributes.rest.array, e = eye.clone().applyMatrix4(seat.from), M = row.mirror, k = 8 / 32767, keep = [], p = [0, 0, 0].map(() => new V3()), n = new V3(), m = new V3();
      for (let i = 0; i < a; i += 3) {
        for (let j = 0; j < 3; j++) { const o = index[i + j] * 4; p[j].set(P[o] * k, P[o + 1] * k, P[o + 2] * k).applyMatrix4(seat.from); } m.copy(p[0]).add(p[1]).add(p[2]).divideScalar(3); const x = Math.abs(m.x);
        const mirror = M && p.every(q => Math.abs(q.x) > M.x[0] - .05) && m.y > M.y[0] - .11 && Math.abs(m.z - M.z) < .2, behind = row.behind ?? .30, house = m.y > row.glass[0] - .05 && x < Math.min(.74, row.aside ?? 9) && m.z > row.glass[1] - behind && m.z < row.glass[2] - .35, near = m.y > .3 && x < (row.aside ?? 9) && m.z > row.glass[1] - behind - .1 && m.z < row.glass[2] + .06;
        n.crossVectors(p[1].clone().sub(p[0]), p[2].clone().sub(p[0])); const long = Math.max(p[0].distanceToSquared(p[1]), p[1].distanceToSquared(p[2]), p[2].distanceToSquared(p[0])), sliver = row.room && n.length() < long * .12 && long > .01 && x < .74 && m.y > row.glass[0] && m.z > row.glass[1] - .10 && m.z < 0; n.normalize();
        const room = row.room && x < row.room[0] && m.y > row.room[1] && m.y < row.room[2] && m.z > row.room[3] && m.z < row.room[4];
        if (M?.own && (index[i] < kit.file.first ? x > .66 && m.y > .925 && m.z > .22 && m.z < .82 : x < .885 && m.y > .89 && m.y < .947 && m.z > .50)) continue;      // (the pillar's foot and the door's edge beside it: the cabin's pillar stands there)
        if (!mirror && (house || room || sliver || near && n.y < .35 && n.dot(m.sub(e)) < 0)) continue; keep.push(index[i], index[i + 1], index[i + 2]);
      }
      const all = new index.constructor(keep.length + b + c);
      all.set(keep); all.set(index.subarray(a), keep.length);
      return { index: new THREE.BufferAttribute(all, 1), parts: [[0, keep.length], [keep.length, b], [keep.length + b, c]] };
    })();
  }
  pic.cut = cut; g.setIndex(cut ? cut.index : pic.index); pic.body.onAfterShadow();
}
// the car as a plain coloured shape for afar, all its dots by kind (mp and ghost shapes, look/players.js); all = every corner of the near one
export function plainBody(mesh, matrix, near = false) {
  const g = mesh.geometry, [a, b, c] = g.userData.levels, from = near ? 0 : a + b, count = near ? a : c, P = g.attributes.position, N = g.attributes.normal, uv = g.attributes.uv, paint = mesh.material.color, p = new Float32Array(count * 3), n = new Float32Array(count * 3), col = new Float32Array(count * 3), what = new Uint8Array(count), OTHER = [lin('#16181b'), lin('#0d1318'), lin('#7d0d15'), lin('#dfe5ea')];
  const spots = near ? null : mesh.userData.kinds;
  for (let i = 0; i < count; i++) { const j = g.index.array[from + i]; p.set([P.array[j * 3], P.array[j * 3 + 1], P.array[j * 3 + 2]], i * 3); n.set([N.array[j * 3], N.array[j * 3 + 1], N.array[j * 3 + 2]], i * 3); const k = spots ? spots.get(uv.array[j * 2] * 65536 + uv.array[j * 2 + 1]) : 0; what[i] = k; (k ? OTHER[k - 1] : paint).toArray(col, i * 3); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(p, 3)); out.setAttribute('normal', new THREE.BufferAttribute(n, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.userData.kinds = what; return out.applyMatrix4(matrix);
}

// ---- the stand-in: the same outline, in paint and black
const outlines = new Map();
function outlineOf(row, seat) {
  const p = [], c = [], dark = lin('#101317').toArray(), paint = [1, 1, 1], v = new V3(), rows = SHAPES[row.file].map(([z, half]) => [...half.map(([x, y, k]) => [x, y, z, k]), ...half.slice(1, -1).reverse().map(([x, y, k]) => [-x, y, z, k])]);
  const put = (...pts) => { const k = pts.map(q => q[3]).filter(x => x === 0).length > pts.length / 2 ? paint : dark; for (const q of pts) { v.set(q[0], q[1], q[2]).applyMatrix4(seat.to); p.push(v.x, v.y, v.z); c.push(...k); } };
  for (let i = 1; i < rows.length; i++) { const A = rows[i - 1], B = rows[i], n = A.length; for (let j = 0; j < n; j++) { const k = (j + 1) % n; put(A[j], A[k], B[k]); put(A[j], B[k], B[j]); } }
  for (const [ring, flip] of [[rows[0], true], [rows.at(-1), false]]) for (let j = 1; j < ring.length - 1; j++) flip ? put(ring[0], ring[j + 1], ring[j]) : put(ring[0], ring[j], ring[j + 1]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}
// dark floor and wheel wells behind the body, so nothing shows through the arches
function wells(row, seat) {
  const [tw, zf, zr, R, W] = row.wheels, A = R + .05, box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), list = [box(.8, .2, zf - zr - A * 1.9, 0, R + .02, (zf + zr) / 2)];
  for (const s of [1, -1]) for (const z of [zf, zr]) list.push(box(.08, A * 1.15, A * (row.clear ? 2.3 : 1.8), s * (tw - W / 2 - .12), R + A * .36, z));
  if (row.clear) for (const s of [1, -1]) for (const z of [zf, zr]) for (const e of [1, -1]) list.push(box(W + .10, .50, .02, s * (tw - .06), R + .10, z + e * (R + .085)));
  const g = mergeGeometries(list.map(b => b.toNonIndexed())); g.deleteAttribute('uv'); return g.applyMatrix4(seat.to);
}
function caliper(row, seat, w, side) {      // round the disc, at the back of the front wheels and the front of the rear ones
  const k = new Parts(), R = seat.r * row.rim.share, x = w / 2 - .12; k.paint(row.caliper, 'gloss');
  for (let i = 0; i < 5; i++) { const a = (i - 2) * .17 + Math.PI, q = R * .70; k.box(.075, R * .20, R * .30, [side * x, q * Math.sin(-a) * 1, q * Math.cos(a)], row.caliper, 'gloss', { bevel: .008, rx: a }); }
  return k.geometry();
}

// p: the type's physics (vehicletypes.js), suspension: its tuning, for the parked stance
export function buildPictureCar(type, p, suspension) {
  const row = CARS[type], seat = seatOf(type, p, suspension), light = lightNow(), root = new THREE.Group(), pivot = new THREE.Group(); root.name = `car-${type}`; root.add(pivot);
  const plain = (color, role, more) => { const m = new THREE.MeshLambertMaterial({ color, ...more }); if (role) m.userData.cosmeticRole = role; return m; }, real = carSkin();
  const uniforms = skinUniforms(row, { value: null }, seat.from, type), skin = real ? new real.Skin(uniforms) : new PictureLambert(uniforms); skin.userData.cosmeticRole = 'body'; skin.shadowSide = row.clear ? THREE.DoubleSide : THREE.FrontSide;
  let outline = outlines.get(type); if (!outline) outlines.set(type, outline = outlineOf(row, seat));
  const standIn = new THREE.Mesh(outline.clone(), plain('#e8402f', 'body', { vertexColors: true, flatShading: true })), body = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3)), skin), dark = new THREE.Mesh(wells(row, seat), plain('#0b0c0e'));
  standIn.name = 'car-stand-in'; body.name = 'car-body'; dark.name = 'car-wells'; standIn.castShadow = body.castShadow = true; body.receiveShadow = !!real; body.visible = false; body.userData.cosmetic = body.userData.picture = true; pivot.add(standIn, body, dark);
  const rimMat = real ? real.metal('#d9dce2') : plain('#d9dce2', 'wheels'), tyreMat = real ? real.rubber('#1d1e22') : plain('#1d1e22', null, { vertexColors: true }), brakeMat = real ? real.metal('#ffffff', true) : plain('#ffffff', null, { vertexColors: true }); rimMat.userData.cosmeticRole = 'wheels';
  const wheels = WHEEL_POS.map(([x, y, , front], i) => {
    const side = Math.sign(x), own = front && seat.front || seat, holder = new THREE.Group(), spin = new THREE.Group(); holder.position.set(side * own.x, seat.hubs[i], seat.z[i]); holder.add(spin); root.add(holder);
    const { share, ...rim } = row.rim, g = wheelGeometry({ side, r: seat.r, w: own.w, rim: seat.r * share, light, hollow: true, tread: 'road', ...rim }), tyre = new THREE.Mesh(g.tyre, tyreMat), wheel = new THREE.Mesh(g.rim, rimMat); tyre.castShadow = true; spin.add(tyre, wheel);
    if (row.caliper && !light) { const b = new THREE.Mesh(caliper(row, seat, own.w, side), brakeMat); b.rotation.x = front ? 0 : Math.PI; holder.add(b); }
    return { holder, spin, restY: y, r: seat.r, front, hubWidth: own.w + .02 };
  });
  const at = ([x, y, z], s = 1) => new V3(s * x, y, z).applyMatrix4(seat.to), both = list => (list || []).flatMap(q => q[0] ? [at(q), at(q, -1)] : [at(q)]), scale = seat.s;
  const lamp = (q, face, w, h, glow) => { const v = at(q).toArray(), [x, y, z] = v, f = face[2]; return { at: v, outline: [[-w, -h], [w, -h], [w, h], [-w, h]].map(([a, b]) => [x + a, y + b, z + f * .01]), face, glow }; }, turn = s => row.turn.map(([x, y, z]) => lamp([s * x, y, z], [0, 0, Math.sign(z)], .05, .014, .5));
  const dot = q => ({ ...lamp(q, [0, 0, -1], .002, .002, .6) }), sides = list => (list || []).flatMap(([x, y, z]) => [[x, y, z], [-x, y, z]]);
  root.userData = { bodyPivot: pivot, wheels, lightMount: pivot, picture: { body, standIn, dark, seat, light, row, type }, blob: [seat.x * 2 + seat.w, (row.ends[1] - row.ends[0]) * scale], decalPanels: [], scuffPanels: [], cabinType: type,
    wheelArch: seat.hubs.map(y => y + seat.r + ((row.arch || .02) + (row.lift || 0)) * scale),
    lights: { head: both(row.head), tail: both(row.tail), signals: { brake: [...sides(row.tail), ...(row.high ? [row.high] : [])].map(dot), reverse: sides(row.reverse).map(q => lamp(q, [0, 0, -1], .05, .016, .42)), left: turn(1), right: turn(-1) } },
    // lights.js says what is lit; cosmetics.js how it is painted
    lampLight(head, tail, brake) { uniforms.uLamp.value.set(head ? 1 : 0, tail ? 1 : 0, brake ? 1 : 0, 0); },
    paintJob(job, wear) { paintSkin(uniforms, job); uniforms.uScuff.value = wear.scuff > .01 ? wear.scuff : 0; } };
  soilModel(root); const kit = kits.get(type); if (kit) finish(root, kit); else { if (!waiting.has(type)) waiting.set(type, []); waiting.get(type).push(new WeakRef(root)); }
  return root;
}
