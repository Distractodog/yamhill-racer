import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BODIES, R_EARTH, C_LIGHT, SPACE_ALT, G_GAME, G_EARTH, AU,
  bodyPositions, worldToSpace, spaceToWorld, altitude, asteroidField, eclipticRotation, setFrameEpoch } from '../game/src/space/solarsystem.js';
import { createSpaceView } from '../game/src/space/spacerender.js';

const expected = 'sun mercury venus earth mars jupiter saturn uranus neptune ceres vesta moon phobos deimos io europa ganymede callisto titan rhea iapetus dione tethys enceladus mimas titania oberon miranda ariel umbriel triton'.split(' ');
assert.equal(BODIES.length, 31);
assert.deepEqual(new Set(BODIES.map(b => b.id)), new Set(expected));
assert.equal(R_EARTH, 6371000); assert.equal(C_LIGHT, 299792458); assert.equal(SPACE_ALT, 100000);
assert.equal(G_GAME, 24); assert.equal(G_EARTH, 9.81);
assert.ok(Math.abs(BODIES.find(b => b.id === 'jupiter').radius / 69900000 - 1) < .01);
for (const b of BODIES) {
  assert.ok(b.radius > 0 && b.gravity > 0);
  assert.ok(['star', 'gas', 'solid', 'earth'].includes(b.kind));
  assert.ok(b.parent === null || expected.includes(b.parent));
}

function between(x, min, max, label) { assert.ok(x >= min && x <= max, `${label}: ${x}`); }
function finiteMatrix(m) { assert.ok(m.elements.every(Number.isFinite), 'finite matrix'); }
const positions = new Map();
for (const iso of ['2000-01-01T12:00:00Z', '2026-06-21T20:00:00Z', '2026-11-30T20:00:00Z', '2049-12-21T20:00:00Z']) {
  const date = new Date(iso);
  setFrameEpoch(date);
  assert.equal(bodyPositions(date, positions), positions);
  assert.equal(positions.size, 31);
  assert.deepEqual(positions.get('earth').toArray(), [0, 0, 0]);
  between(positions.get('sun').length() / AU, .98, 1.02, 'Sun AU');
  between(positions.get('jupiter').distanceTo(positions.get('sun')) / AU, 4.9, 6.5, 'Jupiter heliocentric AU');
  between(positions.get('moon').length(), 356e6, 407e6, 'Moon metres');
  for (const b of BODIES) {
    const p = positions.get(b.id);
    assert.ok(p.toArray().every(Number.isFinite));
    if (b.orbit) assert.ok(Math.abs(p.distanceTo(positions.get(b.parent)) / b.orbit.semiMajorAxis - 1) < 1e-8, `${b.id} parent distance`);
  }
  const frame = eclipticRotation(date);
  assert.ok(Math.abs(frame.determinant() - 1) < 1e-12);
}
const refs = Array.from(positions.values());
bodyPositions(new Date('2027-01-01T00:00:00Z'), positions);
assert.deepEqual(Array.from(positions.values()), refs);
for (let j = 0; j < refs.length; j++) assert.equal(positions.get(BODIES[j].id), refs[j]);
// Pacific noon and midnight, across both DST and standard time and both solstices.
for (const month of ['06', '12']) {
  const hour = month === '06' ? '19' : '20', midnight = month === '06' ? '07' : '08';
  setFrameEpoch(new Date(`2026-${month}-21T${hour}:00:00Z`));
  bodyPositions(new Date(`2026-${month}-21T${hour}:00:00Z`), positions);
  assert.ok(positions.get('sun').y > 0, `${month} noon Sun above horizon`);
  setFrameEpoch(new Date(`2026-${month}-21T${midnight}:00:00Z`));
  bodyPositions(new Date(`2026-${month}-21T${midnight}:00:00Z`), positions);
  assert.ok(positions.get('sun').y < 0, `${month} midnight Sun below horizon`);
}
const vector = new THREE.Vector3(12345.6, 100000, -98765.4), output = new THREE.Vector3();
assert.equal(worldToSpace(vector, output), output);
assert.ok(spaceToWorld(output, output).distanceTo(vector) < 1e-8, 'in-place round trip');
assert.equal(altitude(new THREE.Vector3(0, R_EARTH, 0)), 0);
assert.equal(altitude(new THREE.Vector3(R_EARTH + SPACE_ALT, 0, 0)), SPACE_ALT);
assert.equal(altitude(new THREE.Vector3()), -R_EARTH);

const date = new Date('2026-11-30T20:00:00Z');
setFrameEpoch(date);
const startPositions = bodyPositions(date), minutePositions = bodyPositions(+date + 60000);
for (const [id, limit] of [['moon', 2000], ['sun', 40000], ['uranus', 40000]]) {
  assert.ok(startPositions.get(id).distanceTo(minutePositions.get(id)) / 60 < limit, `${id} inertial speed`);
}
// Uranus's ~7 km/s is heliocentric. Earth-centred coordinates also include
// Earth's ~30 km/s orbit, so a <10 km/s geocentric limit is physically impossible.
const uranusStart = startPositions.get('uranus').clone().sub(startPositions.get('sun'));
const uranusEnd = minutePositions.get('uranus').clone().sub(minutePositions.get('sun'));
assert.ok(uranusStart.distanceTo(uranusEnd) / 60 < 10000, 'Uranus heliocentric orbital speed');
assert.deepEqual(eclipticRotation(date).elements, eclipticRotation(+date + 86400000).elements, 'frame does not spin');
const field = asteroidField(7183, date), same = asteroidField(7183, date);
assert.equal(field.length, 2000);
bodyPositions(date, positions);
for (let j = 0; j < field.length; j++) {
  const a = field[j];
  between(a.radius, 500, 50000, 'asteroid radius');
  between(a.pos.distanceTo(positions.get('sun')) / AU, 2.1, 3.3, 'belt AU');
  assert.ok(a.pos.equals(same[j].pos)); assert.equal(a.radius, same[j].radius);
}
const old = field[0].pos.clone(), fieldRef = field[0].pos;
assert.equal(field.update(new Date('2026-12-01T20:00:00Z')), field);
assert.equal(field[0].pos, fieldRef); assert.ok(fieldRef.distanceTo(old) > 1e6);
field.update(date);

let renderCalls = 0, depthClears = 0;
const renderer = { autoClear: true, clearDepth() { depthClears++; }, render(scene, camera) {
  assert.equal(renderer.autoClear, false); assert.ok(scene.isScene && camera.isPerspectiveCamera); renderCalls++;
} };
const view = createSpaceView({ renderer }), q = new THREE.Quaternion(), cam = new THREE.Vector3();
assert.equal(view.skyFade(0), 0); assert.equal(view.skyFade(15000), 0);
assert.equal(view.skyFade(37500), .5); assert.equal(view.skyFade(60000), 1); assert.equal(view.skyFade(1e9), 1);
const geometries = new Set(), materials = new Set(), scratch = new THREE.Matrix4();
function inspect() {
  assert.deepEqual(view.camera.position.toArray(), [0, 0, 0]);
  finiteMatrix(view.camera.projectionMatrix); finiteMatrix(view.camera.matrixWorldInverse);
  view.scene.traverse(o => {
    finiteMatrix(o.matrixWorld);
    if (o.geometry) geometries.add(o.geometry);
    if (o.material) materials.add(o.material);
    if (o.isInstancedMesh) {
      assert.ok(o.count <= 200);
      for (let j = 0; j < o.count; j++) { o.getMatrixAt(j, scratch); finiteMatrix(scratch); }
    }
  });
  for (const b of BODIES) {
    const root = view.scene.getObjectByName(b.id), d = positions.get(b.id).distanceTo(cam);
    if (d > 0) assert.ok(Math.abs(root.scale.x / root.position.length() - b.radius / d) < 1e-8, `${b.id} angular size`);
    assert.ok(root.position.length() + root.scale.x < view.camera.far, `${b.id} far plane`);
  }
}
// Earth launch, every landing surface (including large giants), deep space, and
// a seeded rock encounter. The camera itself always remains at GPU origin.
for (const b of BODIES) {
  cam.copy(positions.get(b.id)).add(new THREE.Vector3(0, b.radius + 1000, 0));
  view.update(cam, q, 67, 16 / 9, date); inspect();
  const root = view.scene.getObjectByName(b.id);
  assert.equal(root.scale.x, b.radius, `${b.id} true-scale landing approach`);
}
cam.copy(field[0].pos).add(new THREE.Vector3(100000, 0, 0));
view.update(cam, q, 67, 16 / 9, date); inspect();
assert.ok(view.scene.getObjectByName('belt-asteroids').count >= 1, 'nearby rock is drawn');
cam.set(0, R_EARTH + 100000, 0); view.update(cam, q, 60, 1, date); inspect();
assert.equal(view.scene.getObjectByName('belt-asteroids').count, 0, 'no fake dense belt near Earth');
cam.set(1e16, -1e16, 1e16); view.update(cam, q, 90, 2, date); inspect();
const geometryCount = geometries.size, materialCount = materials.size;
for (let j = 0; j < 20; j++) { view.update(cam, q, 90, 2, date); inspect(); }
assert.equal(geometries.size, geometryCount); assert.equal(materials.size, materialCount);
cam.set(0, R_EARTH + 100000, 0); view.update(cam, q, 60, 1, date);
const sunBefore = view.scene.getObjectByName('sun').position.clone();
const later = new Date('2026-11-30T22:00:00Z');
bodyPositions(later, positions); view.update(cam, q, 60, 1, later); inspect();
assert.ok(view.scene.getObjectByName('sun').position.distanceTo(sunBefore) > 1000, 'renderer follows orbital motion');
const streaks = view.scene.getObjectByName('warp-streaks');
const velocity = new THREE.Vector3(), opts = { velocity, dt: 1 / 60 };
view.update(cam, q, 60, 1, later, null, opts);
assert.equal(streaks.visible, false);
const starsBefore = view.scene.getObjectByName('space-stars').quaternion.clone();
const streakBuffer = streaks.geometry.attributes.position;
velocity.set(0, 0, -.5 * C_LIGHT);
for (let j = 0; j < 120; j++) view.update(cam, q, 60, 1, later, null, opts);
assert.equal(streaks.visible, true); assert.ok(streaks.material.opacity > .5);
assert.ok(streakBuffer.array.every(Number.isFinite));
assert.equal(streaks.geometry.attributes.position, streakBuffer);
assert.ok(view.camera.fov > 65 && view.camera.fov <= 70, 'bounded eased FOV kick');
const firstZ = streakBuffer.array[2];
view.update(cam, q, 60, 1, +later + 60000, null, opts);
assert.notEqual(streakBuffer.array[2], firstZ, 'streaks stream');
assert.ok(view.scene.getObjectByName('space-stars').quaternion.equals(starsBefore), 'stars stay inertial');
velocity.set(0, 0, 0);
view.update(cam, q, 60, 1, later, null, opts);
assert.equal(streaks.visible, false);
const idleVersion = streakBuffer.version;
view.update(cam, q, 60, 1, later, null, opts);
assert.equal(streakBuffer.version, idleVersion, 'no idle buffer uploads');
view.render(); assert.equal(renderCalls, 1); assert.equal(depthClears, 1); assert.equal(renderer.autoClear, true);
renderer.render = () => { throw Error('test renderer failure'); };
assert.throws(() => view.render(), /test renderer failure/); assert.equal(renderer.autoClear, true);
let disposed = 0;
for (const geometry of geometries) geometry.addEventListener('dispose', () => disposed++);
view.dispose(); view.dispose(); assert.equal(disposed, geometryCount); assert.equal(view.scene.children.length, 0);
console.log('PASS: 31 bodies, real distances/radii, local daytime Sun, reusable coordinates, seeded belt, finite camera-relative landing/deep-space matrices, angular sizes, asteroid culling, resource reuse and disposal.');
