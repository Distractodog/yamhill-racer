// Broken trees of the detailed look. The falling top is the very tree that stood there (realtrees.js), cut raggedly at the
// break; what stays is a stump of the same thickness and bark with torn, light wood; twigs, bark and splinters fly off.
// treebreakfx.js keeps the clock, the fall and the life of it all; this only gives it things to show.
import * as THREE from '../../vendor/three/three.module.js';
import { SHAPE_STEP } from '../treeshapes.js';
import { CARDS, bare, maps, treeMaterial } from './foliage.js';
import { ROLE } from './treemodels.js';

const CUT = .5, STUMPS = 160, BITS = 260, TOPS = 12, LIFE = 3, WOOD = -1, TAU = Math.PI * 2;      // CUT: m above the ground, as in treebreakfx.js
const must = (s, a, b) => { if (!s.includes(a)) throw Error('foliage.js has changed: ' + a); return s.replace(a, b); };
// ragged height of the break round the trunk, u 0..1
const rim = u => CUT + .06 + .075 * Math.sin(u * TAU * 3 + 1) + .06 * Math.sin(u * TAU * 7 + 2) + .04 * Math.sin(u * TAU * 13);

// the falling tree: seasons, wind and shade go by where it stood, so nothing changes when it breaks; no trunk below the cut
export function topMaterial() {
  const m = treeMaterial({ alone: true }), base = m.onBeforeCompile, key = m.customProgramCacheKey() + '|torn'; m.userData.rootAt = { value: new THREE.Vector3() };
  m.onBeforeCompile = shader => {
    base(shader); shader.uniforms.rootAt = m.userData.rootAt;
    shader.vertexShader = must(must(must(shader.vertexShader, 'void main() {\n  #ifdef USE_INSTANCING', 'uniform vec3 rootAt; varying float lfUp;\nvoid main() {\n  #ifdef USE_INSTANCING'), 'root = way[3].xyz', 'root = rootAt'), 'float role = leafAt.w', 'lfUp = position.y * size.y; float role = leafAt.w');
    shader.fragmentShader = must(must(shader.fragmentShader, 'varying vec4 lfAt,', 'varying float lfUp; varying vec4 lfAt,'), 'if (seasonOn > 0.0) card.rgb', `if (lfAt.z > ${CARDS - .5} && lfUp < ${(CUT - .06).toFixed(2)} + 0.09 * sin(lfAt.x * 18.85) + 0.05 * sin(lfAt.x * 43.98 + 1.0)) discard;\n  if (seasonOn > 0.0) card.rgb`);
  };
  m.customProgramCacheKey = () => key; return m;
}
// stumps and flying pieces. pieceAt: where the tree stood (x, z), which picture, what it is: above 0 a stump (how much wider it
// is at the ground), below 0 a piece: -1 bark, -2 leaves, -3 bare twig, -4 needles, -9 wood. pieceFade: 1 .. 0
function pieceMaterial() {
  const m = treeMaterial({ alone: true }), base = m.onBeforeCompile, key = m.customProgramCacheKey() + '|piece';
  m.onBeforeCompile = shader => {
    base(shader); let v = shader.vertexShader;
    v = must(v, 'void main() {\n  #ifdef USE_INSTANCING', 'attribute vec4 pieceAt; attribute float pieceFade; varying vec2 lfPiece;\nvoid main() {\n  #ifdef USE_INSTANCING');
    v = must(v, 'float role = leafAt.w', 'if (pieceAt.w > 0.0) p.xz *= mix(pieceAt.w, 1.0, clamp(p.y / 0.5, 0.0, 1.0)); else if (pieceAt.w > -1.5 || pieceAt.w < -8.0) { float seed = instanceMatrix[3].w * 0.0 + float(gl_InstanceID) * 1.7, end = abs(p.y * 2.0 + 0.3 * sin(seed)); p.x = p.x * (1.0 - 0.72 * end * end) + 0.16 * sin(p.y * 9.0 + seed); p.y += p.x * 0.35 * sin(seed * 2.3); } float role = pieceAt.w > 0.0 ? leafAt.w : pieceAt.w < -8.0 ? -1.0 : -1.0 - pieceAt.w');
    v = must(v, 'if (gone >= 1.0 ||', 'lfPiece = vec2(role < -0.5 ? 1.0 : 0.0, pieceFade); if (distance(root, cameraPosition) > 420.0 || pieceFade <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }\n  if (gone >= 1.0 ||');
    v = v.replace(/float leans = [^;]+;/, 'float leans = 0.0;').replace(/p\.x \+= sin\(windTime \* 1\.15[^\n]+\n/, '\n').replace(/p \+= vec3\(sin\(windTime \* 2\.3[^\n]+\n/, '\n');
    v = must(v, 'vec4(uv.x * max(1.0, floor(size.y * 0.09 + 0.5)), uv.y * size.y * 0.55, leafAt.x + ' + CARDS + '.0, 0.0)', `vec4(uv, pieceAt.z + ${CARDS}.0, 0.0)`); v = must(v, 'vec4(uv, leafAt.x,', 'vec4(uv, pieceAt.z,');
    v = v.replace('floor(root.xz * 4.0)', 'floor(pieceAt.xy * 4.0)'); shader.vertexShader = v;
    shader.fragmentShader = must(must(must(shader.fragmentShader, 'varying vec4 lfAt,', 'varying vec2 lfPiece; varying vec4 lfAt,'), 'grain >= opacity', 'grain >= lfPiece.y'), 'if (seasonOn > 0.0) card.rgb', 'if (lfPiece.x > 0.5) card.rgb = vec3(0.60, 0.43, 0.25) * (0.50 + 2.6 * min(dot(card.rgb, vec3(0.333)), 0.36));\n  if (seasonOn > 0.0) card.rgb');
  };
  m.customProgramCacheKey = () => key; return m;
}
// its shadow while it falls and lies
function shadeMaterial() {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { leafMap: maps.leaf, bare }, vertexShader: `attribute vec4 leafAt; uniform float bare; varying vec3 vAt;
void main() { float role = leafAt.w; vAt = vec3(uv, role < 0.5 ? -1.0 : leafAt.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); if (((role > 0.5 && role < 1.5) || role > 4.5) && bare > 0.5 || role > 1.5 && role < 2.5 && bare < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `#include <packing>
precision highp sampler2DArray; uniform sampler2DArray leafMap; varying vec3 vAt; void main() { if (vAt.z >= 0.0 && texture(leafMap, vAt).a < 0.4) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }` });
}
class Shape {
  constructor(seed) { this.p = []; this.n = []; this.uv = []; this.at = []; this.u = []; this.v = []; this.s = seed; }
  rnd(a = 0, b = 1) { this.s = (this.s * 48271) % 2147483647; return a + (b - a) * this.s / 2147483647; }
  tri(a, b, c, role, uvs, normals) {
    const e = b.map((x, i) => x - a[i]), f = c.map((x, i) => x - a[i]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1;
    [a, b, c].forEach((q, i) => { const m = normals ? normals[i] : n.map(x => x / l), h = Math.hypot(m[0], m[2]) || 1; this.p.push(...q); this.n.push(...m); this.uv.push(...uvs[i]); this.at.push(0, role === WOOD ? 1 : .95, 0, role); this.u.push(m[2] / h, 0, -m[0] / h); this.v.push(0, 1, 0); });
  }
  geometry() { const g = new THREE.BufferGeometry(); for (const [k, a, w] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.uv, 2], ['leafAt', this.at, 4], ['alongU', this.u, 3], ['alongV', this.v, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, w)); return g; }
}
// a stump of radius 1, heights in metres: bark outside, torn wood inside, splinters standing up from it
function stumpShape() {
  const m = new Shape(77), N = 22, at = (i, r, y) => { const a = (i % N) / N * TAU; return [Math.cos(a) * r, y, Math.sin(a) * r]; }, out = i => { const a = (i % N) / N * TAU; return [Math.cos(a), 0, Math.sin(a)]; }, rows = [-.4, .12, .3, 1];
  for (let i = 0; i < N; i++) for (let j = 1; j < rows.length; j++) {
    const y = (k, q) => rows[q] === 1 ? rim((k % N) / N) : rows[q], a = at(i, .985, y(i, j - 1)), b = at(i + 1, .985, y(i + 1, j - 1)), c = at(i + 1, .985, y(i + 1, j)), d = at(i, .985, y(i, j)), t = (k, h) => [k / N * 2, h * .55];
    m.tri(a, c, b, 0, [t(i, a[1]), t(i + 1, c[1]), t(i + 1, b[1])], [out(i), out(i + 1), out(i + 1)]); m.tri(a, d, c, 0, [t(i, a[1]), t(i, d[1]), t(i + 1, c[1])], [out(i), out(i), out(i + 1)]);
  }
  const rings = [.985, .86, .62, .34, 0], high = rings.map((r, q) => Array.from({ length: N }, (_, i) => q === 0 ? rim(i / N) : CUT - .04 + .5 * (rim(i / N) - CUT) + m.rnd(-.09, .13) * (q === 4 ? 0 : 1))), w = p => [(p[0] + p[2] * .7) * .23, p[1] * .4 + p[2] * .1];
  for (let q = 1; q < rings.length; q++) for (let i = 0; i < N; i++) { const k = (i + 1) % N, a = at(i, rings[q - 1], high[q - 1][i]), b = at(k, rings[q - 1], high[q - 1][k]), c = at(k, rings[q], high[q][k]), d = at(i, rings[q], high[q][q === 4 ? 0 : i]); m.tri(a, c, b, WOOD, [w(a), w(c), w(b)]); if (q < 4) m.tri(a, d, c, WOOD, [w(a), w(d), w(c)]); }
  for (let i = 0; i < 30; i++) {                                       // splinters
    const a = i * 2.4 + m.rnd(-.3, .3), r = m.rnd(.25, .93), h = CUT + m.rnd(.04, .16) + (i % 4 ? 0 : m.rnd(.08, .26)), wide = m.rnd(.05, .12), foot = CUT - .12, c = [Math.cos(a) * r, 0, Math.sin(a) * r], tip = [c[0] * m.rnd(.92, 1.06), h, c[2] * m.rnd(.92, 1.06)];
    const base = [0, 1, 2].map(k => { const b = a + k * TAU / 3 + .4; return [c[0] + Math.cos(b) * wide * (k ? .5 : 1), foot, c[2] + Math.sin(b) * wide * (k ? .5 : 1)]; });
    for (let k = 0; k < 3; k++) m.tri(base[k], tip, base[(k + 1) % 3], WOOD, [[i * .37, 0], [i * .37 + .02, .3], [i * .37 + .05, 0]]);
  }
  return m.geometry();
}
// a small bent plate, two by three: a twig, a piece of bark or a splinter, by its picture and its size
function plateShape() {
  const m = new Shape(5), at = (i, j) => { const x = i / 2 - .5, y = j / 3 - .5; return [x, y, .22 * (.25 - x * x) * 1.6 + .10 * Math.sin(j * 1.3)]; }, n = i => { const x = (i / 2 - .5) * .7, l = Math.hypot(x, 1); return [x / l, 0, 1 / l]; }, t = (i, j) => [i / 2, 1 - j / 3];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) { m.tri(at(i, j), at(i + 1, j), at(i + 1, j + 1), 0, [t(i, j), t(i + 1, j), t(i + 1, j + 1)], [n(i), n(i + 1), n(i + 1)]); m.tri(at(i, j), at(i + 1, j + 1), at(i, j + 1), 0, [t(i, j), t(i + 1, j + 1), t(i, j + 1)], [n(i), n(i + 1), n(i)]); }
  return m.geometry();
}

export function treeCrash(world, group, whole) {
  const material = pieceMaterial(), shade = shadeMaterial();
  const pool = (geo, cap, name) => {
    const m = new THREE.InstancedMesh(geo, material, cap), piece = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), fade = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); m.instanceMatrix.array.fill(0); geo.setAttribute('pieceAt', piece); geo.setAttribute('pieceFade', fade);
    for (const a of [m.instanceMatrix, m.instanceColor, piece, fade]) a.setUsage(THREE.DynamicDrawUsage); m.name = name; m.frustumCulled = false; m.receiveShadow = true; m.count = 0; m.visible = false; m.userData = { piece, fade }; group.add(m); return m;
  };
  const stumps = pool(stumpShape(), STUMPS + TOPS, 'tree-stumps'), bits = pool(plateShape(), BITS, 'tree-bits');      // the first TOPS: the torn ends of falling tops
  const slots = new Map(), held = new Array(STUMPS).fill(null); let next = 0, bit = 0, until = -1, clock = 0, tops = null, primer = null, frames = 0;
  const pose = new THREE.Object3D(), color = new THREE.Color(), matrix = new THREE.Matrix4(), flip = new THREE.Matrix4(), e = new THREE.Euler(), all = m => { m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = m.userData.piece.needsUpdate = m.userData.fade.needsUpdate = true; };
  const flying = Array.from({ length: BITS }, () => ({ age: LIFE, p: new THREE.Vector3(), v: new THREE.Vector3(), floor: 0, wide: 0, long: 0, drag: 0, fall: 18, a: 0, b: 0, spin: 0 }));
  // how thick each kind of tree is where it breaks and at the ground (shares of its drawn width), its bark and its pictures of leaves
  const kinds = whole.map(g => {
    const p = g.attributes.position, l = g.attributes.leafAt, rings = new Map(), k = { bark: 0, leaf: 0, role: ROLE.ever, bare: 7 };
    for (let i = 0; i < p.count; i++) { const role = l.getW(i); if (role === ROLE.bark && p.getY(i) < .22 && Math.hypot(p.getX(i), p.getZ(i)) < .2) { const y = p.getY(i).toFixed(3); rings.set(y, Math.max(rings.get(y) || 0, Math.hypot(p.getX(i), p.getZ(i)))); k.bark = l.getX(i); } else if (role === ROLE.leaf || role === ROLE.ever) { k.leaf = l.getX(i); k.role = role; } else if (role === ROLE.bare) k.bare = l.getX(i); }
    const list = [...rings].map(([y, r]) => [+y, r]).sort((a, b) => a[0] - b[0]);
    k.thick = y => { for (let i = 1; i < list.length; i++) if (y <= list[i][0]) { const [a, r] = list[i - 1], [b, q] = list[i]; return r + (q - r) * Math.max(0, (y - a) / (b - a)); } return list.at(-1)?.[1] || .05; }; return k;
  });
  const size = [0, 0]; let kind = kinds[0], tone = 1, yaw = 0;
  // what tree this is, from its place in the woods (realtrees.js colours: shape and shade in one number)
  function read(chunk, slot, h) {
    chunk.near.getColorAt(slot, color); const s = Math.floor(color.r / SHAPE_STEP); kind = kinds[s] || kinds[0]; tone = color.r - s * SHAPE_STEP; color.r = tone; return kind;
  }
  function measure(mats, o, h) { const w = Math.hypot(mats[o], mats[o + 1], mats[o + 2]); size[0] = kind.thick(CUT / h) * w; size[1] = kind.thick(0) * w; yaw = Math.atan2(-mats[o + 2], mats[o]); }
  function write(m, i, x, z, what, layer, fade = 1) { m.userData.piece.setXYZW(i, x, z, layer, what); m.userData.fade.array[i] = fade; m.setColorAt(i, color); m.setMatrixAt(i, pose.matrix); }
  const seen = () => { stumps.visible = stumps.count > 0; };
  return {
    stumpGeo: stumps.geometry, material: topMaterial, extras: [stumps, bits],
    // a shadow is drawn once before the start with nothing in it, so the first falling tree does not have to compile it
    prime(list) {
      tops = list; for (const t of tops) { t.mesh.castShadow = true; t.mesh.customDepthMaterial = shade; t.mesh.receiveShadow = true; t.mesh.frustumCulled = false; }
      const g = new THREE.BufferGeometry(); for (const [k, w] of [['position', 3], ['normal', 3], ['uv', 2], ['leafAt', 4], ['alongU', 3], ['alongV', 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(3 * w), w));
      primer = new THREE.Mesh(g, tops[0].mesh.material); primer.castShadow = true; primer.customDepthMaterial = shade; primer.frustumCulled = false; group.add(primer);
    },
    stump(event, chunk, slot, mats, x, y, z, h) {
      let i = slots.get(event.id);
      if (!event.broken) { if (i === undefined) return; slots.delete(event.id); held[i] = null; stumps.userData.fade.array[TOPS + i] = 0; stumps.userData.fade.needsUpdate = true; return; }
      if (i === undefined) { i = held.indexOf(null); if (i < 0) { i = next++ % STUMPS; slots.delete(held[i]); } held[i] = event.id; slots.set(event.id, i); }
      read(chunk, slot); measure(mats, event.ref[2] * 16, h); pose.position.set(x, y, z); pose.rotation.set(0, yaw, 0); pose.scale.set(size[0], 1, size[0]); pose.updateMatrix();
      write(stumps, TOPS + i, x, z, Math.max(1, size[1] / size[0]), kind.bark); stumps.count = Math.max(stumps.count, TOPS + i + 1); all(stumps); seen();
    },
    // the top begins to fall: its torn end, and what flies off
    fall(top, event, x, y, z, h, dx, dz) {
      const n = tops.indexOf(top); top.mesh.material.userData.rootAt.value.set(x, y, z); top.torn = n; top.wood = size[0]; top.yaw = yaw; top.at = { x, z, bark: kind.bark, tone }; color.setRGB(tone, tone, tone); this.end(top, 1);
      const r = Math.random, crown = top.mesh.scale.x * .33, low = h * .24, dry = kind.role === ROLE.leaf && bare.value > .5;
      for (let j = 0; j < 64; j++) {
        const i = bit++ % BITS, f = flying[i], leaf = j < 34, bark = j >= 34 && j < 48, big = j < 12, a = r() * TAU; f.age = 0; f.floor = y; f.a = r() * TAU; f.b = r() * TAU; f.spin = (r() - .5) * (leaf ? 9 : 22);
        if (leaf) { const d = Math.sqrt(r()) * crown; f.p.set(x + Math.cos(a) * d, y + low + r() ** 1.6 * h * .4, z + Math.sin(a) * d); f.v.set(dx * 3 + (r() - .5) * 5, r() * 3.5, dz * 3 + (r() - .5) * 5); f.wide = f.long = big ? .42 + r() * .45 : .13 + r() * .16; f.drag = big ? 1.1 : 2.4; f.fall = big ? 14 : 9; }
        else { f.p.set(x + Math.cos(a) * size[0], y + .35 + r() * (bark ? 1.6 : .5), z + Math.sin(a) * size[0]); f.v.set(dx * 6 + (r() - .5) * 8, 2.5 + r() * 6.5, dz * 6 + (r() - .5) * 8); f.wide = bark ? .07 + r() * .13 : .018 + r() * .03; f.long = bark ? .14 + r() * .30 : .12 + r() * .42; f.drag = .4; f.fall = 18; }
        const s = leaf ? .7 + r() * .3 : .9; color.setRGB(tone * s, tone * s, tone * s); pose.matrix.makeScale(0, 0, 0);
        write(bits, i, x, z, leaf ? dry ? -3 : -1 - kind.role : bark ? -1 : -9, leaf ? dry ? kind.bare : kind.leaf : bark ? kind.bark : 4);
      }
      bits.count = Math.min(BITS, bit); bits.visible = true; until = LIFE; bits.instanceColor.needsUpdate = bits.userData.piece.needsUpdate = bits.userData.fade.needsUpdate = true;
    },
    // the torn end goes with its top (a stump upside down in the trunk)
    end(top, fade) {
      const n = top.torn; if (n === undefined) return; const { x, z, bark, tone: t } = top.at;
      pose.position.set(0, .54, 0); pose.rotation.set(Math.PI, top.yaw + .5, 0); pose.scale.set(top.wood * .93, 1, top.wood * .93); pose.updateMatrix(); matrix.makeRotationFromQuaternion(top.pivot.quaternion).setPosition(top.pivot.position); pose.matrix.premultiply(matrix);
      color.setRGB(t, t, t); write(stumps, n, x, z, .9, bark, fade); stumps.count = Math.max(stumps.count, TOPS); all(stumps); seen(); if (fade <= 0) top.torn = undefined;
    },
    update(dt) {
      if (primer && ++frames > 6) { group.remove(primer); primer.geometry.dispose(); primer = null; }
      if (until < 0) return; until -= dt;
      const step = Math.min(.1, dt);
      for (let i = 0; i < bits.count; i++) {
        const f = flying[i]; if (f.age >= LIFE) continue; f.age += dt; f.v.multiplyScalar(Math.exp(-f.drag * step)); f.v.y -= f.fall * step; f.p.addScaledVector(f.v, step);
        if (f.p.y < f.floor + .03) { f.p.y = f.floor + .03; f.v.set(0, 0, 0); f.spin = 0; f.a = Math.PI / 2 + .1 * Math.sin(i); }
        f.a += f.spin * step; f.b += f.spin * .7 * step; const s = Math.max(0, Math.min(1, (LIFE - f.age) * 2)); pose.position.copy(f.p); pose.rotation.set(f.a, f.b, f.a * .3); pose.scale.set(f.wide * s, f.long * s, f.wide * s); pose.updateMatrix(); bits.setMatrixAt(i, pose.matrix);
      }
      bits.instanceMatrix.needsUpdate = true; if (until < 0) bits.visible = false;
    },
    dispose() { for (const m of [stumps, bits]) { group.remove(m); m.geometry.dispose(); m.dispose(); } material.dispose(); shade.dispose(); },
  };
}
