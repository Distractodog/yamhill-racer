// Instanced street props for one tile. One mesh per type. Only the ones within PROP_R
// of the camera are copied into the mesh, and that copy waits until the camera has
// moved, so a parked bench does not rebuild them every frame.
import { nightAttribute, lampPoolSteps } from './nightlights.js';
import * as THREE from 'three';
import { SAG, WIRE } from './props.js';
import { REAL } from './look/look.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PROP_R = 250;
const MOVE2 = 30 * 30;

const up = new THREE.Vector3(0, 1, 0);
const q = new THREE.Quaternion();
const pos = new THREE.Vector3();
const scl = new THREE.Vector3(1, 1, 1);
const m4 = new THREE.Matrix4();

function paint(g, hex) {
  g = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return nightAttribute(g);
}
const lit = g => { g.attributes.nightStart.array.fill(.15); return g; };
const box = (w, h, d, y, z, hex) => {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(0, y, z); return paint(g, hex);
};
const pole = (r0, r1, h, hex) => {
  const g = new THREE.CylinderGeometry(r0, r1, h, 6); g.translate(0, h / 2, 0); return paint(g, hex);
};

// S T O P as white bars: [letter, x, y, width, height] in quarters of a letter
function stopLetters(y, z) {
  const bars = [[0, 0, 0, 4, 1], [0, 0, 3, 4, 1], [0, 0, 6, 4, 1], [0, 3, 1, 1, 2], [0, 0, 4, 1, 2], [1, 0, 6, 4, 1], [1, 1.5, 0, 1, 6],
    [2, 0, 0, 4, 1], [2, 0, 6, 4, 1], [2, 0, 1, 1, 5], [2, 3, 1, 1, 5], [3, 0, 0, 1, 7], [3, 1, 6, 3, 1], [3, 1, 3, 3, 1], [3, 3, 4, 1, 2]], k = 0.034;
  return paint(mergeGeometries(bars.map(([n, x, u, w, h]) => {
    const g = new THREE.PlaneGeometry(w * k, h * k); g.translate((n * 5.1 - 9.65 + x + w / 2) * k, y + (u - 3.5 + h / 2) * k, z); return g;
  })), 0xf4f4f0);
}

export function propGeometries() {
  const light = mergeGeometries([
    pole(0.05, 0.07, 7.4, 0x3c3f46),
    box(0.08, 0.08, 1.25, 7.25, 0.62, 0x3c3f46),
    lit(box(0.52, 0.1, 0.28, 7.12, 1.22, 0xf2d48a)),
  ]);
  const power = mergeGeometries([
    pole(0.09, 0.13, 10.2, 0x6b4a32),
    box(2.3, 0.1, 0.1, 9.25, 0, 0x5a4030),
  ]);
  const bits = [];
  for (let i = 0; i < 4; i++) {
    const t0 = i / 4, t1 = (i + 1) / 4, sag = t => Math.sin(Math.PI * t) * SAG;
    const g = new THREE.BoxGeometry((t1 - t0), 0.025, 0.025);
    g.translate((t0 + t1) / 2, 0, 0);
    // each piece slopes from one end's height to the other's, so the pieces meet, and spans meet at the pole
    const p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) - sag(p.getX(k)));
    bits.push(paint(g, 0x241f1c));
  }
  const line = mergeGeometries(bits);
  const plate = (r, z, hex, turn = 0) => { const g = new THREE.CircleGeometry(r, 8, Math.PI / 8); g.rotateY(turn); g.translate(0, 2.4, z); return paint(g, hex); };
  const stop = mergeGeometries([pole(0.035, 0.045, 2.4, 0x7d8488), plate(0.46, 0.05, 0xf4f4f0), plate(0.42, 0.065, 0xb8261f), plate(0.46, 0.045, 0x9aa1a5, Math.PI), stopLetters(2.4, 0.08)]);
  const mail = mergeGeometries([
    pole(0.035, 0.04, 1.05, 0x4a4e52),
    box(0.56, 0.32, 0.28, 1.16, 0, 0x2c4a7a),
    box(0.4, 0.2, 0.03, 1.16, 0.15, 0xd5d7da),
  ]);
  const postL = new THREE.BoxGeometry(0.05, 1.02, 0.09); postL.translate(-1.025, 0.44, 0);
  const postR = new THREE.BoxGeometry(0.05, 1.02, 0.09); postR.translate(1.025, 0.44, 0);
  const railHi = new THREE.BoxGeometry(2.1, 0.07, 0.05); railHi.translate(0, 0.72, 0);
  const railLo = new THREE.BoxGeometry(2.1, 0.07, 0.05); railLo.translate(0, 0.38, 0);
  const fence = mergeGeometries([paint(postL, 0x6d5128), paint(postR, 0x6d5128), paint(railHi, 0x8a6840), paint(railLo, 0x8a6840)]);
  return { light, pole: power, line, stop, mail, fence };
}

function writeYaw(buf, i, x, y, z, yaw) {
  q.setFromAxisAngle(up, yaw);
  m4.compose(pos.set(x, y, z), q, scl.set(1, 1, 1));
  m4.toArray(buf, i * 16);
}

// A panel is 2.10 m wide in local coordinates, with half a post at either
// end. Join adjacent halves exactly, including on slopes. Keep posts vertical.
function writeFence(buf, i, { x, z, yaw, span }, yAt) {
  const c = Math.cos(yaw), s = -Math.sin(yaw), u = span * .5;
  const a = yAt(x - c * u, z - s * u), b = yAt(x + c * u, z + s * u);
  m4.set(c * span / 2.1, 0, -s, x, (b - a) / 2.1, 1, 0, (a + b) / 2, s * span / 2.1, 0, c, z, 0, 0, 0, 1);
  m4.toArray(buf, i * 16);
}

function writeLine(buf, i, x, y, z, x2, y2, z2) {
  const dx = x2 - x, dy = y2 - y, dz = z2 - z, len = Math.hypot(dx, dy, dz) || 1;
  const xx = dx / len, xy = dy / len, xz = dz / len;
  let zx = xy * 0 - xz * 1, zy = xz * 0 - xx * 0, zz = xx * 1 - xy * 0;
  const zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  m4.set(xx * len, yx, zx, x, xy * len, yy, zy, y, xz * len, yz, zz, z, 0, 0, 0, 1);
  m4.toArray(buf, i * 16);
}

function pack(group, mat, geo, name, items, yAt) {
  if (!items.length) return null;
  const src = new Float32Array(items.length * 16), xz = new Float32Array(items.length * 2);
  items.forEach((it, i) => {
    xz[i * 2] = it.x2 !== undefined ? (it.x + it.x2) / 2 : it.x;
    xz[i * 2 + 1] = it.x2 !== undefined ? (it.z + it.z2) / 2 : it.z;
    if (it.x2 !== undefined) writeLine(src, i, it.x, yAt(it.x, it.z) + WIRE, it.z, it.x2, yAt(it.x2, it.z2) + WIRE, it.z2);
    else if (name === 'fence' && it.span) writeFence(src, i, it, yAt);
    else writeYaw(src, i, it.x, yAt(it.x, it.z), it.z, it.yaw);
  });
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  mesh.name = 'prop:' + name; mesh.count = 0; mesh.visible = false;
  mesh.frustumCulled = false; mesh.castShadow = REAL; mesh.receiveShadow = false;
  const { casts } = geo.userData;                 // (the detailed look: a few plain shapes behind the drawn ones throw the shadow)
  if (casts) { mesh.onBeforeShadow = () => geo.setDrawRange(...casts); mesh.onAfterShadow = () => geo.setDrawRange(0, casts[0]); }
  group.add(mesh);
  return { mesh, src, xz, n: items.length };
}

// Builds the meshes and yields once. `lods` receives one record per tile that has props.
// placed: props.js placeProps(tile), worked out with the tile's meshes (tilemeshes.js)
export function* addProps(group, lods, td, geos, mat, placed) {
  const yAt = (x, z) => td.terrainAt(x, z);
  yield* lampPoolSteps(group, placed.lights, (x, z) => (td.heightAt || td.terrainAt)(x, z), 6, 1.22);
  const types = [];
  for (const name of ['light', 'pole', 'line', 'stop', 'mail', 'fence']) {
    const key = name === 'mail' ? 'mailboxes' : name === 'light' ? 'lights' : name === 'pole' ? 'poles' : name === 'line' ? 'lines' : name === 'stop' ? 'stops' : 'fences';
    const rec = pack(group, mat, geos[name], name, placed[key], yAt);
    if (rec) types.push(rec);
  }
  if (types.length) lods.push({ x: Infinity, z: Infinity, types });
  yield 'props';
}

// Copies nearby instances into the live meshes. No work when the camera has stayed put.
// r: Settings → Graphics shortens it (world.js setDetail)
export function showProps(lods, cam, r = PROP_R) {
  const r2 = r * r;
  for (const tile of lods) {
    const dx = tile.x - cam.x, dz = tile.z - cam.z;
    if (dx * dx + dz * dz < MOVE2) continue;
    tile.x = cam.x; tile.z = cam.z;
    for (const t of tile.types) {
      let n = 0;
      const dst = t.mesh.instanceMatrix.array;
      for (let i = 0; i < t.n; i++) {
        const ox = t.xz[i * 2] - cam.x, oz = t.xz[i * 2 + 1] - cam.z;
        if (ox * ox + oz * oz > r2) continue;
        dst.set(t.src.subarray(i * 16, i * 16 + 16), n * 16);
        n++;
      }
      t.mesh.count = n; t.mesh.visible = n > 0; t.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
