// Every car and bike mirror seen from the driver's seat must face the driver: the way each glass points is worked out from its outline.
// A mirror shows the road straight behind when it points halfway between straight back and the eye. +x is the driver's left.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VEHICLE_TYPES, buildVehicleTypeModel } from '../game/src/vehicletypes.js';
import { ensureGroundInterior } from '../game/src/models/interiors.js';
import './lib/cabins.mjs';
const deg = THREE.MathUtils.radToDeg, yaw = n => deg(Math.atan2(n.x, -n.z)), pitch = n => deg(Math.atan2(n.y, Math.hypot(n.x, n.z)));     // yaw + = toward the driver's left
const facing = (c, eye) => {                                                // c: any three or more points round the glass, clockwise as the driver sees them
  const mid = c.reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(1 / c.length), n = c.reduce((m, p, i) => m.add(p.clone().sub(mid).cross(c[(i + 1) % c.length].clone().sub(mid))), new THREE.Vector3()).normalize().negate();
  const to = eye.clone().sub(mid).normalize(); return { n, mid, to, half: to.clone().add(new THREE.Vector3(0, 0, -1)).normalize() };
};
let inside = 0;
for (const kind of ['car', 'bike']) for (const { id } of VEHICLE_TYPES[kind]) {
  if (id === 'tank') continue;                                               // glass blocks, no mirrors
  const model = buildVehicleTypeModel(kind, id), I = ensureGroundInterior(model, kind, id); I.setVisible(true); model.updateMatrixWorld(true);
  const list = [], glass = I.group.getObjectByName('mirror-glass'), eye = I.eye.clone(), own = I.group.matrixWorld.clone().invert().multiply(glass.matrixWorld), v = (a, i) => new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(own);      // (the dirt bike's sit on its bars)
  {
    const a = glass.geometry.attributes.position, uv = glass.geometry.attributes.uv;
    // each glass is a fan of triangles: its middle, then two neighbours on the outline
    const parts = glass.userData.parts; parts.forEach((from, k) => {
      const c = [], to = parts[k + 1] ?? a.count;
      for (let i = from; i < to; i += 3) {
        c.push(v(a, i + 1)); assert(v(a, i + 1).sub(v(a, i)).cross(v(a, i + 2).sub(v(a, i))).dot(eye.clone().sub(v(a, i))) > 0, `${id}: the glass is seen from its front`);
        assert(uv.getX(i + 1) >= 0 && uv.getX(i + 1) <= 1 && uv.getY(i + 1) >= 0 && uv.getY(i + 1) <= 1, `${id}: inside the picture`); const d = v(a, i + 1).sub(v(a, i)); if (Math.abs(d.x) > .02) assert(d.x * (uv.getX(i + 1) - uv.getX(i)) > 0, `${id}: left stays left in the picture`); if (Math.abs(d.y) > .02 && Math.abs(d.x) < .05) assert(d.y * (uv.getY(i + 1) - uv.getY(i)) > 0, `${id}: up stays up`);
      }
      assert(c.length >= 16, `${id}: a round outline`); if (v(a, from + 2).distanceTo(v(a, from + 4)) < 1e-6) c.reverse(); list.push(c); const side = k && parts.length > 2 || kind === 'bike' ? Math.sign(c[0].x) : 0; assert(side * (uv.getX(from) - .5) >= 0 && (!side || Math.abs(uv.getX(from) - .5) > .1), `${id}: the left one shows the left side`);
    });
    // glass in front of its frame: from the eye nothing of the cabin covers it
    const ray = new THREE.Raycaster(), { mid } = facing(list[0], eye); for (const p of [mid, ...list[0].map(q => q.clone().lerp(mid, .12))]) { const from = I.group.localToWorld(eye.clone()), to = I.group.localToWorld(p.clone()); ray.set(from, to.clone().sub(from).normalize()); const hit = ray.intersectObject(I.group, true)[0]; assert.equal(hit?.object, glass, `${id}: the frame covers the glass`); }
  }
  list.forEach((c, i) => {
    if (!c) return; const { n, to, half } = facing(c, eye), own = !i || id === 'race' || kind === 'bike', name = i ? `side ${i}` : 'inside', want = yaw(to); console.log(id, name, yaw(n).toFixed(1), pitch(n).toFixed(1), 'eye at', want.toFixed(1), pitch(to).toFixed(1));
    if (own) { assert(n.angleTo(half) < .03, `${id}: inside mirror ${yaw(n).toFixed(1)}° / ${pitch(n).toFixed(1)}°, wanted ${yaw(half).toFixed(1)}° / ${pitch(half).toFixed(1)}°`); if (!i) inside++; }      // (both of the race car's and the bikes' are their own)
    else assert(yaw(n) * Math.sign(want) > -1 && Math.abs(yaw(n)) < Math.abs(want), `${id}: ${name} mirror is not turned away from the driver`);     // these lie flat on the door mirrors' backs
  });
}
assert(inside >= 5); console.log(`PASS mirror angles: ${inside} inside mirrors face the driver`);
