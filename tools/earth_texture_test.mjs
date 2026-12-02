import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSpaceView, earthTextureRotation } from '../game/src/space/spacerender.js';
import { R_EARTH } from '../game/src/space/solarsystem.js';

const rad = Math.PI / 180, rotation = earthTextureRotation();
function direction(lat, lon) {
  const u = (lon + 180) / 360, v = (lat + 90) / 180;
  // The actual SphereGeometry parameterization, including TextureLoader's flipY.
  const phi = 2 * Math.PI * u, theta = Math.PI * (1 - v);
  return new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta),
    Math.sin(phi) * Math.sin(theta)).applyQuaternion(rotation);
}
const yamhill = direction(45.2, -123.2);
assert(yamhill.angleTo(new THREE.Vector3(0, 1, 0)) < .1 * rad);
const north = direction(45.201, -123.2).sub(yamhill).normalize();
assert(north.angleTo(new THREE.Vector3(0, 0, -1)) < .1 * rad);
const east = direction(45.2, -123.199).sub(yamhill).normalize();
assert(east.angleTo(new THREE.Vector3(1, 0, 0)) < .1 * rad);

const originalLoad = THREE.TextureLoader.prototype.load;
let requests = 0, ready, failed;
THREE.TextureLoader.prototype.load = function(url, onLoad, progress, onError) {
  requests++;
  assert(url.endsWith('/game/assets/space/earth.jpg'));
  ready = onLoad; failed = onError;
};
const renderer = { capabilities: { getMaxAnisotropy: () => 8 } };
const pose = new THREE.Quaternion(), date = Date.UTC(2026, 6, 1);
function update(view, height) { view.update(new THREE.Vector3(0, R_EARTH + height, 0), pose, 60, 1, date); }
try {
  const view = createSpaceView({ renderer });
  const root = view.scene.getObjectByName('earth'), mesh = root.getObjectByName('earth-surface');
  const fallback = mesh.material, geometry = mesh.geometry;
  assert.equal(requests, 0);
  update(view, 100); assert.equal(requests, 0, 'normal play requests no photo');
  update(view, 16000); assert.equal(requests, 1);
  assert.equal(mesh.material, fallback, 'procedural surface stays until ready');
  update(view, 100000); assert.equal(requests, 1, 'request only once');
  const texture = new THREE.Texture(); ready(texture);
  assert(mesh.material.isMeshLambertMaterial && !mesh.material.flatShading);
  assert.equal(mesh.material.map, texture);
  assert.equal(texture.colorSpace, THREE.SRGBColorSpace);
  assert.equal(texture.anisotropy, 8); assert(texture.generateMipmaps);
  assert.equal(texture.minFilter, THREE.LinearMipmapLinearFilter);
  assert(root.quaternion.angleTo(rotation) < 1e-7);
  for (const height of [100000, 299000, 1e8]) {
    update(view, height);
    assert.equal(mesh.geometry, geometry, 'Earth keeps smooth geometry at every distance');
    assert(root.quaternion.angleTo(rotation) < 1e-7);
  }
  assert.equal(geometry.parameters.widthSegments, 256);
  assert.equal(geometry.parameters.heightSegments, 128);
  let released = false;
  texture.addEventListener('dispose', () => { released = true; });
  view.dispose(); assert(released);

  const errorView = createSpaceView({ renderer });
  update(errorView, 100000); failed();
  assert(errorView.scene.getObjectByName('earth-surface').material.isShaderMaterial);
  update(errorView, 100000); assert.equal(requests, 2, 'errors do not retry every frame');
  errorView.dispose();
  const lateView = createSpaceView({ renderer });
  update(lateView, 100000); lateView.dispose();
  const lateTexture = new THREE.Texture(); let lateReleased = false;
  lateTexture.addEventListener('dispose', () => { lateReleased = true; });
  ready(lateTexture); assert(lateReleased, 'late loads disposed safely');
} finally {
  THREE.TextureLoader.prototype.load = originalLoad;
}
console.log('Earth texture: orientation, lazy load, fallback, smooth geometry and disposal PASS');
