// Interceptor model contracts; no tile loads or renderer.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildSpaceshipModel, SHIP_AIRFRAME } from '../game/src/models/spaceship.js';

{
  const id = 'Interceptor', mesh = buildSpaceshipModel(), ud = mesh.userData, air = SHIP_AIRFRAME;
  assert.equal(mesh.name, 'jet-ship');
  assert.equal(ud.airframe, air);
  assert.equal(ud.cores.length, 5);
  assert.equal(ud.wheels.length, 3);
  assert(ud.glow.isMeshStandardMaterial && ud.gear.isGroup && ud.canopy.isMesh);
  for (const key of ['wreck', 'syncMesh']) assert.equal(typeof ud[key], 'function');
  for (const key of ['setVisible', 'update']) assert.equal(typeof ud.cockpit[key], 'function');
  assert.deepEqual(ud.cockpit.eye, air.eye);
  assert.deepEqual(ud.blob, [air.wing, 24]);
  let triangles = 0;
  mesh.updateMatrixWorld(true);
  mesh.traverse(o => {
    for (const n of [...o.position, ...o.quaternion, ...o.scale]) assert(Number.isFinite(n));
    if (!o.isMesh) return;
    triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    for (const a of Object.values(o.geometry.attributes)) for (const n of a.array) assert(Number.isFinite(n), `${id}: finite geometry`);
  });
  assert(triangles < 8000, `${id}: triangle budget ${triangles}`);
  const box = new THREE.Box3().setFromObject(mesh), size = box.getSize(new THREE.Vector3());
  assert(size.x >= 16 && size.x <= 19, `${id}: span ${size.x}`);
  assert(size.z >= 23 && size.z <= 25, `${id}: length ${size.z}`);
  assert(size.y <= air.gearH + 2.5, `${id}: height including extended gear ${size.y}`);
  assert(Math.abs(box.min.x + box.max.x) < 1e-5, `${id}: symmetric bounds`);
  const body = mesh.getObjectByName('ship-hull');
  const skinBox = new THREE.Box3().setFromObject(body).expandByScalar(1e-5);
  const ray = new THREE.Raycaster();
  for (let i = 0; i < air.gear.length; i++) {
    const [x, z] = air.gear[i], wheel = ud.wheels[i];
    assert(box.containsPoint(new THREE.Vector3(x, -air.gearH + .01, z)));
    ray.set(new THREE.Vector3(x, -5, z), new THREE.Vector3(0, 1, 0));
    assert(ray.intersectObject(body).length, `${id}: gear under solid hull`);
    assert(wheel.holder.isGroup && wheel.spin.isGroup && wheel.spin.children.length === 2);
    assert.equal(wheel.r, .4); assert.equal(wheel.front, i === 0);
    assert.deepEqual(wheel.holder.position.toArray(), [x, -air.gearH + .4, z]);
  }
  // Body contacts are actual skin vertices, not arbitrary points inside its AABB.
  const vertices = body.geometry.attributes.position;
  for (const p of air.body) {
    assert(skinBox.containsPoint(new THREE.Vector3(...p)), `${id}: body contact inside bounds`);
    let distance = Infinity;
    for (let i = 0; i < vertices.count; i++) distance = Math.min(distance,
      Math.hypot(p[0] - vertices.getX(i), p[1] - vertices.getY(i), p[2] - vertices.getZ(i)));
    assert(distance < 1e-5, `${id}: body point lies on hull`);
  }
  assert(Math.abs(air.half.x - box.max.x) < .12, `${id}: half-width includes fins`);
  assert(Math.abs(air.half.front - box.max.z) < .05);
  assert(Math.abs(air.half.back - box.min.z) < .1);
  assert.equal(air.wing, air.half.x);
  // Verify all faces are non-degenerate and mirror across x (including flush glass).
  for (const surface of [body, ud.canopy]) {
    const p = surface.geometry.attributes.position, points = new Set();
    const key = (x, y, z) => [x, y, z].map(v => v.toFixed(4).replace('-0.0000', '0.0000')).join(',');
    for (let i = 0; i < p.count; i++) points.add(key(p.getX(i), p.getY(i), p.getZ(i)));
    for (let i = 0; i < p.count; i++) assert(points.has(key(-p.getX(i), p.getY(i), p.getZ(i))), `${id}: mirrored skin`);
    for (let i = 0; i < p.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1), c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
      assert(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-12, `${id}: nonzero face area`);
    }
  }
  const accents = [];
  mesh.traverse(o => { if (o.isMesh && o.material.emissive?.getHex() === 0x39e6ff) accents.push(o); });
  assert.equal(accents.length, 1, 'static cyan strips share one geometry batch');
  assert(accents[0].material.emissiveIntensity >= 2.5, 'daylight edge emission');
  const accentColor = accents[0].material.emissive.clone();
  const v = { mesh, renderPos: new THREE.Vector3(1, 2, 3), renderQuat: new THREE.Quaternion(),
    vel: new THREE.Vector3(), burning: false, throttle: 1, inSpace: false, gear: 1, steer: .4,
    wheels: [{ spin: 2 }, { spin: 3 }, { spin: 4 }] };
  ud.syncMesh.call(v, 1 / 60);
  assert(mesh.position.equals(v.renderPos));
  assert(mesh.quaternion.equals(v.renderQuat));
  assert.equal(ud.wheels[0].holder.rotation.y, -.2);
  ud.wheels.forEach((w, i) => assert.equal(w.spin.rotation.x, i + 2));
  const airGlow = ud.glow.emissive.clone(), airSize = ud.cores[0].scale.x;
  v.inSpace = true; v.gear = 0; ud.syncMesh.call(v, 1 / 60);
  assert(!ud.gear.visible && ud.gear.scale.y === .01);
  assert(ud.glow.emissiveIntensity > 4 && !ud.glow.emissive.equals(airGlow));
  assert(ud.cores.every(c => c.scale.x > airSize));
  v.burning = true; ud.syncMesh.call(v, 1 / 60); assert.equal(ud.glow.emissiveIntensity, 0);
  assert(accents[0].material.emissive.equals(accentColor), 'engine state leaves edge glow unchanged');
  ud.cockpit.setVisible(true); ud.cockpit.update(v);
  assert(ud.cockpit.group.visible && !body.visible && !ud.canopy.visible);
  ud.wreck(true); assert(!ud.cockpit.group.visible && !ud.canopy.visible);
  ud.cockpit.setVisible(false); ud.wreck(false);
  assert(body.visible && ud.canopy.visible && !ud.cockpit.group.visible);
  assert.equal(body.material.color.getHex(), 0xffffff);
  // Every core is visible through its own tail opening, rather than behind a solid cap.
  mesh.position.set(0, 0, 0); mesh.updateMatrixWorld(true);
  for (const core of ud.cores) {
    ray.set(new THREE.Vector3(core.position.x, 0, -15), new THREE.Vector3(0, 0, 1));
    const hit = ray.intersectObject(body)[0];
    assert(!hit || hit.point.z > core.position.z, `${id}: unobstructed engine aperture`);
  }
  console.log(`PASS ${id}: ${triangles} triangles; ${size.z.toFixed(2)} × ${size.x.toFixed(2)} × ${size.y.toFixed(2)} m; hooks, symmetry, contacts, apertures`);
}
