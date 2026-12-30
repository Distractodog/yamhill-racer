// Every car and bike mirror seen from the driver's seat must face the driver: the way each glass points is worked out from its corners.
// A mirror shows the road straight behind when it points halfway between straight back and the eye. +x is the driver's left.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VEHICLE_TYPES, buildVehicleTypeModel } from '../game/src/vehicletypes.js';
import { ensureGroundInterior } from '../game/src/models/interiors.js';
import './lib/cabins.mjs';
const deg = THREE.MathUtils.radToDeg, yaw = n => deg(Math.atan2(n.x, -n.z)), pitch = n => deg(Math.atan2(n.y, Math.hypot(n.x, n.z)));     // yaw + = toward the driver's left
const facing = (c, eye) => {                                                // c: top left, top right, bottom right, bottom left as the driver sees them
  const mid = c.reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(1 / c.length), n = c[1].clone().sub(c[0]).cross(c[3].clone().sub(c[0])).normalize().negate();
  const to = eye.clone().sub(mid).normalize(); return { n, mid, to, half: to.clone().add(new THREE.Vector3(0, 0, -1)).normalize() };
};
let inside = 0;
for (const kind of ['car', 'bike']) for (const { id } of VEHICLE_TYPES[kind]) {
  if (id === 'tank') continue;                                               // glass blocks, no mirrors
  const model = buildVehicleTypeModel(kind, id), I = ensureGroundInterior(model, kind, id); I.setVisible(true); model.updateMatrixWorld(true);
  const list = [], glass = I.group.getObjectByName('mirror-glass'), eye = I.eye.clone(), own = I.group.matrixWorld.clone().invert().multiply(glass.matrixWorld), v = (a, i) => new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(own);      // (the dirt bike's sit on its bars)
  {
    const a = glass.geometry.attributes.position, uv = glass.geometry.attributes.uv;
    for (let i = 0; i < a.count; i += 6) {
      const c = [v(a, i), v(a, i + 2), v(a, i + 1), v(a, i + 4)]; list.push(c);
      assert(c[0].x > c[1].x && c[0].y > c[3].y, `${id}: corners in the driver's order`); assert(uv.getX(i) > uv.getX(i + 2) && uv.getY(i) > uv.getY(i + 4), `${id}: left stays left in the picture, up stays up`);
      const front = v(a, i + 1).sub(v(a, i)).cross(v(a, i + 2).sub(v(a, i))); assert(front.dot(eye.clone().sub(c[0])) > 0, `${id}: the glass is seen from its front`);
    }
    // glass in front of its frame: from the eye nothing of the cabin covers it
    const ray = new THREE.Raycaster(), { mid } = facing(list[0], eye); for (const p of [mid, ...list[0].map(q => q.clone().lerp(mid, .1))]) { const from = I.group.localToWorld(eye.clone()), to = I.group.localToWorld(p.clone()); ray.set(from, to.clone().sub(from).normalize()); const hit = ray.intersectObject(I.group, true)[0]; assert.equal(hit?.object, glass, `${id}: the frame covers the glass`); }
  }
  list.forEach((c, i) => {
    if (!c) return; const { n, to, half } = facing(c, eye), own = !i || id === 'race' || kind === 'bike', name = i ? `side ${i}` : 'inside', want = yaw(to); console.log(id, name, yaw(n).toFixed(1), pitch(n).toFixed(1), 'eye at', want.toFixed(1), pitch(to).toFixed(1));
    if (own) { assert(n.angleTo(half) < .03, `${id}: inside mirror ${yaw(n).toFixed(1)}° / ${pitch(n).toFixed(1)}°, wanted ${yaw(half).toFixed(1)}° / ${pitch(half).toFixed(1)}°`); if (!i) inside++; }      // (both of the race car's and the bikes' are their own)
    else assert(yaw(n) * Math.sign(want) > -1 && Math.abs(yaw(n)) < Math.abs(want), `${id}: ${name} mirror is not turned away from the driver`);     // these lie flat on the door mirrors' backs
  });
}
assert(inside >= 5); console.log(`PASS mirror angles: ${inside} inside mirrors face the driver`);
