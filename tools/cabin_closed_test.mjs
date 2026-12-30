// Is a vehicle closed when you sit in it? From the driver's eye, for every way the head can turn (with its lean) and out to
// the edges of a 16:9 screen, each ray must first meet an inside surface or a glass pane: never the hull from outside, never
// nothing. Also: no inside part sticks more than 2.5 cm out of the hull, and nothing is so close that the near plane cuts it open.
// Lists the holes by direction for all vehicles; only the FINISHED ones must pass.   node tools/cabin_closed_test.mjs [jet/fighter]
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VEHICLE_TYPES, buildVehicleTypeModel } from '../game/src/vehicletypes.js';
import { ensureGroundInterior } from '../game/src/models/interiors.js';
import './lib/cabins.mjs';
import { headPose, insideFov } from '../game/src/insideview.js';

const FINISHED = new Set(['jet/fighter', 'jet/stealth', 'jet/blackbird', 'jet/airliner', 'jet/prop', 'jet/stunt', 'jet/heli', 'car/sports', 'car/race', 'car/rally', 'car/hatch', 'car/suv', 'car/truck', 'car/tank', 'bike/dirt', 'bike/sport']), only = process.argv[2], NEAR = .06, LIMIT = 5000;
const IN = 1, GLASS = 2, OUT = 3;
const shown = (o, top) => { for (let a = o; a && a !== top.parent; a = a.parent) { if (!a.visible) return false; if (a.parent?.isLOD && a !== a.parent.levels[0].object) return false; } return true; };

// all drawn triangles in the frame of the camera's mount, by class
function collect(model, mount, inside, panes, open = false) {
  const wheels = (model.userData.wheels || []).map(w => w.holder);           // an open car's wheels stand clear of the tub
  model.updateMatrixWorld(true); const inv = mount.matrixWorld.clone().invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(), tris = { p: [], kind: [], two: [], skin: [] };
  const has = (o, set) => { for (let a = o; a; a = a.parent) if (set.includes(a)) return true; return false; };
  model.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.name === 'cabin-hud' || open && has(o, wheels)) return; const pane = panes.includes(o); if (!pane && !shown(o, model)) return;
    const mat = o.material, own = has(o, inside) && !/^cabin-(hull|nose|trim)$/.test(o.name), kind = pane || (!own && mat.transparent && mat.opacity < .6) ? GLASS : own ? IN : OUT;
    if (mat.transparent && kind !== GLASS) return;
    M.multiplyMatrices(inv, o.matrixWorld); const g = o.geometry, a = g.attributes.position, n = g.index?.count ?? a.count, flip = M.determinant() < 0;
    for (let i = 0; i < n; i += 3) {
      for (const k of flip ? [0, 2, 1] : [0, 1, 2]) { v.fromBufferAttribute(a, g.index ? g.index.getX(i + k) : i + k).applyMatrix4(M); tris.p.push(v.x, v.y, v.z); }
      tris.kind.push(kind); tris.skin.push(o.name === 'lining' || !has(o, inside.slice(0, 1))); tris.two.push(kind === GLASS || mat.side === THREE.DoubleSide ? 0 : mat.side === THREE.BackSide ? -1 : 1);
    }
  });
  const p = new Float64Array(tris.p), N = tris.kind.length, e = new Float64Array(N * 9);
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { e[i * 9 + k] = p[i * 9 + k]; e[i * 9 + 3 + k] = p[i * 9 + 3 + k] - p[i * 9 + k]; e[i * 9 + 6 + k] = p[i * 9 + 6 + k] - p[i * 9 + k]; }
  return { e, N, kind: tris.kind, two: tris.two, skin: tris.skin, p };
}
// first drawn hit: writes { t, kind, i, back }
const hit = { t: 0, kind: 0, i: -1, back: false };
function cast(T, ox, oy, oz, dx, dy, dz, sided = true, skip = 0) {
  const e = T.e; hit.t = Infinity; hit.kind = 0; hit.i = -1;
  for (let i = 0, j = 0; i < T.N; i++, j += 9) {
    if (T.kind[i] === skip) continue;
    const ax = e[j + 3], ay = e[j + 4], az = e[j + 5], bx = e[j + 6], by = e[j + 7], bz = e[j + 8], px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz;   // det > 0: facing the ray
    if (det > -1e-12 && det < 1e-12 || sided && T.two[i] * det < 0) continue;
    const inv = 1 / det, tx = ox - e[j], ty = oy - e[j + 1], tz = oz - e[j + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
    const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax, w = (dx * qx + dy * qy + dz * qz) * inv; if (w < 0 || u + w > 1) continue;
    const t = (bx * qx + by * qy + bz * qz) * inv; if (t > 1e-6 && t < hit.t) { hit.t = t; hit.kind = T.kind[i]; hit.i = i; hit.back = det < 0; }
  }
  return hit;
}
const place = (x, y, z) => { const a = THREE.MathUtils.radToDeg(Math.atan2(x, z)), h = THREE.MathUtils.radToDeg(Math.asin(y)); return `${h < -50 ? 'floor' : h > 50 ? 'roof' : Math.abs(a) < 45 ? 'ahead' : Math.abs(a) > 125 ? 'behind' : a > 0 ? 'left' : 'right'}${Math.abs(h) <= 50 ? h < -12 ? ' low' : h > 12 ? ' high' : '' : ''}`; };

const triangles = o => { let n = 0; o.traverse(m => { if (m.isMesh) n += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3; }); return n; };
let failed = 0;
for (const kind of ['car', 'bike', 'jet']) for (const { id } of VEHICLE_TYPES[kind]) {
  const name = `${kind}/${id}`; if (id === 'ship' || only && only !== name) continue;
  const model = buildVehicleTypeModel(kind, id); let seat;
  if (kind === 'jet') { seat = model.userData.cockpit; if (seat.build) { assert.equal(model.getObjectByName('cockpit'), undefined, 'nothing built before the first look'); seat = seat.build(); } } else { seat = ensureGroundInterior(model, kind, id); }
  seat.setVisible(true); const v = { vel: new THREE.Vector3(0, 0, 30), steer: 0, t: { topSpeed: 300 }, throttle: .5, mesh: model, renderPos: new THREE.Vector3(), renderQuat: new THREE.Quaternion() }; seat.update(v, {});
  const mount = seat.mount || model, eye = seat.mount ? seat.eye : new THREE.Vector3(seat.eye[2] || 0, seat.eye[0], seat.eye[1]), glass = seat.glass || [];
  const T = collect(model, mount, [seat.group, ...(seat.shell || [])], glass, !!seat.open), fov = insideFov(kind, seat), tan = Math.tan(THREE.MathUtils.degToRad(fov / 2)), head = seat.head, H = head || { yaw: 2.6, up: .96, down: .96 };
  const holes = {}, pose = {}, q = new THREE.Quaternion(), turn = new THREE.Quaternion(), d = new THREE.Vector3(), f = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0); let rays = 0, bad = 0, close = 0, worst = '';
  for (let a = -9; a <= 9; a++) for (const up of [-1, -.45, 0, .5, 1]) {
    headPose(a / 9 * H.yaw, up * (up < 0 ? H.down : H.up), head, pose);
    const ox = eye.x + pose.side, oy = eye.y, oz = eye.z + pose.forward;
    q.setFromAxisAngle(UP, pose.yaw).multiply(turn.setFromAxisAngle(RIGHT, -pose.pitch + (seat.pitch || 0))); f.set(0, 0, 1).applyQuaternion(q);
    for (let i = -5; i <= 5; i++) for (let j = -3; j <= 3; j++) {
      d.set(i / 5 * tan * 16 / 9, j / 3 * tan, 1).normalize().applyQuaternion(q); let h = cast(T, ox, oy, oz, d.x, d.y, d.z); rays++;
      if (seat.open) { h = cast(T, ox, oy, oz, d.x, d.y, d.z, false); if (!(h.kind === OUT && h.back)) { if (h.kind === IN && h.t * d.dot(f) < NEAR * 1.05) close++; continue; } }      // an open car: the sky and its own outside are fine, a look out through its skin from within is a hole
      // a part of the outside that stands a little way in (a wiper on the glass): what matters is the glass right behind it
      if (h.kind === OUT) { const t = h.t, g = cast(T, ox, oy, oz, d.x, d.y, d.z, true, OUT); if (g.kind === GLASS && g.t - t < .06) continue; h = cast(T, ox, oy, oz, d.x, d.y, d.z); }
      if (h.kind !== IN && h.kind !== GLASS) { bad++; const at = place(d.x, d.y, d.z); holes[at] = (holes[at] || 0) + 1; if (process.env.V) console.log('  hole', d.toArray().map(n => n.toFixed(1)).join(), 'at', [ox + d.x * h.t, oy + d.y * h.t, oz + d.z * h.t].map(n => n.toFixed(3)).join()); worst ||= `yaw ${pose.yaw.toFixed(2)} pitch ${pose.pitch.toFixed(2)} toward ${d.toArray().map(n => n.toFixed(2))} ${h.kind ? 'hull at ' + h.t.toFixed(2) : 'nothing'}`; }
      else if (h.kind === IN && h.t * d.dot(f) < NEAR * 1.05) { close++; }
    }
  }
  // inside points out of the hull: upward from there most rays must meet glass or the hull's inner side
  let out = 0, sample = '';
  if (name === 'car/tank') {                                               // the driver's glass blocks stand on the deck, higher than the low hull (hidden from outside): everything stays between the hull's sides and under the gun
    for (let i = 0; i < T.N; i++) if (T.kind[i] === IN) for (let k = 0; k < 9; k += 3) { const [x, y, z] = [T.p[i * 9 + k], T.p[i * 9 + k + 1], T.p[i * 9 + k + 2]]; if (Math.abs(x) > 1.301 || y < -.25 || y > 1.0 || z > 2.0 || z < -.251) { out++; sample ||= [x, y, z].map(n => n.toFixed(2)).join(); } }
  } else if (FINISHED.has(name) && !seat.open) {
    const seen = new Set(), c = new THREE.Vector3(), skip = new Set(); seat.group.traverse(o => { if (/mirror-glass/.test(o.name)) skip.add(o); });
    const dirs = [[.009, 1, .012], [.5, .87, .01], [-.5, .87, -.01]], mirrors = []; skip.forEach(o => { const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i++) mirrors.push(new THREE.Vector3().fromBufferAttribute(a, i)); });
    for (let i = 0; i < T.N; i++) if (T.kind[i] === IN && !T.skin[i]) for (let k = 0; k < 9; k += 3) {
      c.set(T.p[i * 9 + k], T.p[i * 9 + k + 1], T.p[i * 9 + k + 2]); const key = c.toArray().map(n => n.toFixed(2)).join(); if (seen.has(key) || mirrors.some(q => q.distanceTo(c) < .13)) continue;       // (a mirror on its stalk may touch the glass)
      seen.add(key);
      let inner = 0;                                                    // as it is, or 2.5 cm down or toward the eye
      for (const [k, to] of [[0, eye], [.025, eye], [.025, d.set(c.x, -9, c.z)]]) {
        f.copy(to).sub(c).normalize().multiplyScalar(k).add(c); let n = 0; for (const [x, y, z] of dirs) { let h = cast(T, f.x, f.y, f.z, x, y, z, false, IN); if (h.kind === OUT && !h.back) { const t = h.t + 1e-4; h = cast(T, f.x + x * t, f.y + y * t, f.z + z * t, x, y, z, false, IN); if (h.t > .03) continue; }      // (the underside of a roof scoop set into the skin, then the skin)
          if (h.i >= 0 && (h.kind === GLASS || h.back)) n++; } inner = Math.max(inner, n);
      }
      if (inner < 2) { out++; if (process.env.V) console.log('  out', key); sample ||= key; }
      if (inner < 2) { out++; if (process.env.V) console.log('  out', key, dirs.map(([x, y, z]) => { const h = cast(T, c.x, c.y, c.z, x, y, z, false, IN); return h.kind + (h.back ? 'b' : 'f') + h.t.toFixed(2); }).join(' ')); sample ||= key; }
    }
  }
  const list = Object.entries(holes).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${(n / rays * 100).toFixed(1)}%`).join(', '), added = triangles(seat.group) - (seat.group.getObjectByName?.('cabin-hull') ? triangles(seat.group.getObjectByName('cabin-hull')) : 0);
  console.log(`${FINISHED.has(name) ? bad || close || out ? 'FAIL' : 'PASS' : 'open'} ${name}: ${(bad / rays * 100).toFixed(1)}% open${list ? ` (${list})` : ''}${close ? `, ${close} rays cut by the near plane` : ''}${out ? `, ${out} inside points out of the hull, first ${sample}` : ''}, ${Math.round(added)} triangles`);
  if (FINISHED.has(name)) { if (bad) console.log('   first hole:', worst); assert(head && seat.fov && (seat.open || glass.length), `${name}: head limits, width and panes`); if (bad || close || out || added > (seat.dials ? 12000 : LIMIT + 1500)) failed++; }
  seat.setVisible(false);
}
if (failed) { console.log(`FAIL: ${failed} finished cabin(s) not closed`); process.exit(1); }
console.log('PASS: the finished cabins are closed all round');
