// The detailed look's race car: the same car, part for part and size for size (models/racecar.js), with its flat faces
// bent into the curves they stand for, light that runs smoothly over them, and surfaces of their own: paint under clear
// lacquer, carbon weave, glass, steel, rubber. Nothing here is moved by more than a few mm outward; collisions never see
// the model. refine() works on any triangle soup, so other vehicles only need a table of surfaces like FINISH.
import * as THREE from '../../vendor/three/three.module.js';

const CREASE = Math.cos(52 * Math.PI / 180), PARTS = 3, BULGE = .85;       // sharper than that stays an edge; cuts along each side
// roughness, metal, lacquer, kind (1 paint, 2 carbon, 0 other)
const FINISH = { '#e8402f': [.46, .08, 1, 1], '#ffffff': [.40, 0, 1, 1], '#ffd23a': [.34, 0, 1, 1], '#1b1c20': [.52, 0, .5, 2], '#2a2c31': [.55, 0, .4, 2], '#0b0c0e': [.95, 0, 0, 0], '#1c2a3a': [.10, .75, 1, 0],
  '#5a6b78': [.04, 1, 0, 0], '#8d9297': [.30, 1, 0, 0], '#b3121c': [.18, 0, 1, 0], '#e4ebf0': [.08, .1, 1, 0], '#f2c41a': [.75, 0, 0, 0], '#2e3034': [.35, .9, 0, 0] };
const PALETTE = Object.entries(FINISH).map(([hex, f]) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b, f]; });
function finishes(color) {
  const out = new Float32Array(color.length / 3 * 4);
  for (let i = 0; i < color.length / 3; i++) { let best = null, d = 1e-4; for (const [r, g, b, f] of PALETTE) { const e = Math.abs(color[i * 3] - r) + Math.abs(color[i * 3 + 1] - g) + Math.abs(color[i * 3 + 2] - b); if (e < d) { d = e; best = f; } } out.set(best || [.6, 0, 0, 0], i * 4); }
  return out;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (list, w) => { const o = [0, 0, 0]; list.forEach((p, i) => { o[0] += p[0] * w[i]; o[1] += p[1] * w[i]; o[2] += p[2] * w[i]; }); return o; };
const key = p => `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)}`;

// Curved triangles (Vlachos' PN triangles): every corner gets the mean direction of the faces that meet there without an
// edge, and the face bends to stand square to it. What lies a few mm over a face (stripes, louvres) bends with that face.
function curve(P, C) {
  const tris = [], at = new Map(), sides = new Map();
  for (let i = 0; i < P.length; i += 9) {
    const p = [0, 3, 6].map(k => [P[i + k], P[i + k + 1], P[i + k + 2]]), n = cross(sub(p[1], p[0]), sub(p[2], p[0])), t = { p, area: Math.hypot(...n), n: unit(n), k: p.map(key), c: [C[i], C[i + 1], C[i + 2]] };
    tris.push(t); t.k.forEach(k => at.get(k)?.push(t) || at.set(k, [t]));
  }
  for (const t of tris) t.m = t.k.map((k, i) => { const s = [0, 0, 0]; for (const o of at.get(k)) if (dot(o.n, t.n) > CREASE) { const a = o.p[o.k.indexOf(k)], q = o.p.filter(v => v !== a), w = Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(q[0], a)), unit(sub(q[1], a)))))); for (let j = 0; j < 3; j++) s[j] += o.n[j] * w; } return unit(s); });
  // a side is bent only if both its faces agree about it: no cracks
  const side = (t, i) => { const j = (i + 1) % 3; return t.k[i] < t.k[j] ? [t.k[i] + t.k[j], key(t.m[i]) + key(t.m[j])] : [t.k[j] + t.k[i], key(t.m[j]) + key(t.m[i])]; };
  for (const t of tris) for (let i = 0; i < 3; i++) { const [k, v] = side(t, i), s = sides.get(k); if (!s) sides.set(k, { v, n: 1, same: true }); else { s.n++; if (s.v !== v) s.same = false; } }
  for (const t of tris) {
    const bent = [0, 1, 2].map(i => { const s = sides.get(side(t, i)[0]); return s.n === 2 && s.same; });
    const third = (i, j, on) => { const a = t.p[i], b = t.p[j], w = on ? dot(sub(b, a), t.m[i]) * BULGE : 0; return [0, 1, 2].map(q => (2 * a[q] + b[q] - w * t.m[i][q]) / 3); };
    t.e = [third(0, 1, bent[0]), third(1, 0, bent[0]), third(1, 2, bent[1]), third(2, 1, bent[1]), third(2, 0, bent[2]), third(0, 2, bent[2])];
    const E = mix(t.e, Array(6).fill(1 / 6)), V = mix(t.p, [1 / 3, 1 / 3, 1 / 3]); t.mid = [0, 1, 2].map(q => E[q] + (E[q] - V[q]) / 2);
    t.flat = !bent.some(Boolean) || t.m.every(m => dot(m, t.n) > .99995);
  }
  const place = (t, u, v, w) => mix([...t.p, ...t.e, t.mid], [u ** 3, v ** 3, w ** 3, 3 * u * u * v, 3 * u * v * v, 3 * v * v * w, 3 * v * w * w, 3 * w * w * u, 3 * w * u * u, 6 * u * v * w]), way = (t, u, v, w) => unit(mix(t.m, [u, v, w]));
  const large = tris.filter(t => !t.flat && t.area > 4e-4);
  // the bent face a point lies closely over, and where on it
  const under = (p, self) => { for (const t of large) {
    if (t === self || dot(t.n, self.n) < .985) continue; const d = dot(sub(p, t.p[0]), t.n); if (d < .0008 || d > .0075) continue;
    const a = sub(t.p[1], t.p[0]), b = sub(t.p[2], t.p[0]), q = sub(p, t.p[0]), aa = dot(a, a), ab = dot(a, b), bb = dot(b, b), qa = dot(q, a), qb = dot(q, b), det = aa * bb - ab * ab, v = (bb * qa - ab * qb) / det, w = (aa * qb - ab * qa) / det;
    if (v > -.002 && w > -.002 && v + w < 1.002) return { t, d, uvw: [1 - v - w, v, w] }; } return null; };
  const outP = [], outN = [], outC = [];
  for (const t of tris) {
    const over = under(mix(t.p, [1 / 3, 1 / 3, 1 / 3]), t), n = over || !t.flat ? PARTS : 1;
    const point = (i, j) => {
      const u = 1 - (i + j) / n, v = i / n, w = j / n; if (!over) return n === 1 ? [t.p[i ? 1 : j ? 2 : 0], t.m[i ? 1 : j ? 2 : 0]] : [place(t, u, v, w), way(t, u, v, w)];
      const p = mix(t.p, [u, v, w]), o = under(p, t) || { ...over, uvw: null }; if (!o.uvw) return [p, t.n];
      const s = place(o.t, ...o.uvw), m = way(o.t, ...o.uvw); return [[0, 1, 2].map(q => s[q] + m[q] * o.d), m];
    };
    const put = (...c) => { for (const [p, m] of c) { outP.push(...p); outN.push(...m); outC.push(...t.c); } };
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { put(point(i, j), point(i + 1, j), point(i, j + 1)); if (i + j < n - 1) put(point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)); }
  }
  return { p: outP, n: outN, c: outC };
}
// after a dent: the same corners share their light as before (cardamage.js)
function smoother(p, n) {
  const ids = new Map(), group = new Uint32Array(n.length / 3); for (let i = 0; i < group.length; i++) { const k = key([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]) + key([n[i * 3], n[i * 3 + 1], n[i * 3 + 2]]); let g = ids.get(k); if (g === undefined) ids.set(k, g = ids.size); group[i] = g; }
  const sum = new Float32Array(ids.size * 3);
  return g => {
    const P = g.attributes.position.array, N = g.attributes.normal.array; sum.fill(0);
    for (let i = 0; i < P.length; i += 9) {
      const ax = P[i + 3] - P[i], ay = P[i + 4] - P[i + 1], az = P[i + 5] - P[i + 2], bx = P[i + 6] - P[i], by = P[i + 7] - P[i + 1], bz = P[i + 8] - P[i + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
      for (let k = i / 3; k < i / 3 + 3; k++) { const q = group[k] * 3; sum[q] += x; sum[q + 1] += y; sum[q + 2] += z; }
    }
    for (let i = 0; i < group.length; i++) { const q = group[i] * 3, l = 1 / (Math.hypot(sum[q], sum[q + 1], sum[q + 2]) || 1); N[i * 3] = sum[q] * l; N[i * 3 + 1] = sum[q + 1] * l; N[i * 3 + 2] = sum[q + 2] * l; }
    g.attributes.normal.needsUpdate = true;
  };
}

// ---- surfaces
let kept = null, tread = null;
function bodyMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: .07 });
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; attribute vec3 rest; varying vec4 vFinish; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish; vRest = rest;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vFinish; varying vec3 vRest;
float seam(float d, float wide) { float w = fwidth(d); return (1.0 - smoothstep(wide, wide + w, abs(d))) * min(1.0, 2.0 * wide / max(w, 1e-5)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float gap = 0.0;
  if (vFinish.w > 0.5 && vFinish.w < 1.5) {          // where the panels meet: nose cone, cockpit surround, engine cover, sidepod lids
    float mid = step(abs(vRest.x), 0.34), pod = step(0.27, abs(vRest.x)) * step(abs(vRest.x), 0.70) * step(vRest.y, 0.24) * step(-0.27, vRest.y);
    gap = max(mid * max(seam(vRest.z - 1.92, 0.0022), max(seam(vRest.z - 0.78, 0.0018), seam(vRest.z + 1.34, 0.0018))), pod * max(seam(vRest.z + 0.60, 0.0018), seam(vRest.y - 0.125, 0.0015) * step(vRest.z, 0.28) * step(-0.60, vRest.z)));
    float light = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb = max(mix(vec3(light), diffuseColor.rgb, 1.05), 0.0) * mix(0.74, 0.93, smoothstep(0.25, 0.8, light)) * (1.0 - 0.86 * gap);      // (as deep as the other cars': vehiclepaint.js)
  } else if (vFinish.w > 1.5) {                      // carbon: a 2/2 twill, two directions of thread that catch the light differently
    vec2 q = (abs(vRest.x) > 0.5 && abs(vNormal.x) > 0.7 ? vRest.zy : vRest.xz) * 90.0; float fade = 1.0 - smoothstep(0.25, 0.8, max(fwidth(q.x), fwidth(q.y)));
    float over = step(0.5, fract((floor(q.x) + floor(q.y)) * 0.25)); diffuseColor.rgb *= mix(1.0, 0.72 + 0.62 * over, fade);
  }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vFinish.x, 0.9, gap);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y * (1.0 - gap);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= vFinish.z * (1.0 - gap);')
      // the sky in the lacquer, held back: the paint's own colour must win
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nbool lacquered = vFinish.w > 0.5 && vFinish.w < 1.5; radiance *= mix(lacquered ? 0.16 : 0.35, 0.8, vFinish.y); iblIrradiance *= lacquered ? 0.46 : 0.70; clearcoatRadiance *= vFinish.w > 1.5 ? 0.30 : lacquered ? 0.40 : 0.55; if (lacquered) clearcoatRadiance *= mix(vec3(0.95), diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 0.05), 0.55);');
  };
  m.customProgramCacheKey = () => 'yr-real-car'; return m;
}
// the tyres' pattern, drawn here: grooves round the tyre and slanting cuts, as a height picture
function treadPicture() {
  if (tread || typeof document === 'undefined') return tread;
  const c = document.createElement('canvas'), W = c.width = 128, H = c.height = 256, g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = g.strokeStyle = '#000';
  // across the tyre (x here: v of the lathe) the tread is the middle 70 %
  for (const y of [.30, .43, .57, .70]) g.fillRect(0, y * H - 3, W, 6);
  g.lineWidth = 6; for (const [a, b, s] of [[.18, .30, 26], [.30, .43, -20], [.57, .70, 20], [.70, .82, -26]]) for (let x = -W; x < W * 2; x += 32) { g.beginPath(); g.moveTo(x, a * H); g.lineTo(x + s, b * H); g.stroke(); }
  tread = new THREE.CanvasTexture(c); tread.wrapS = THREE.RepeatWrapping; tread.repeat.set(16, 1); tread.anisotropy = 8; return tread;
}
const V = (x, y) => new THREE.Vector2(x, y);
// lathe profile → smooth where the profile is rounded; u round the wheel, v along the profile
function wheelParts(r, w, side) {
  const hw = w / 2, rim = r * .70, turn = g => { g.rotateZ(-Math.PI / 2); if (side < 0) g.rotateY(Math.PI); return g; }, soup = g => g.index ? g.toNonIndexed() : g;
  const arc = (cx, cy, rad, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return V(cx + rad * Math.sin(a), cy + rad * Math.cos(a)); });
  const s = .055, prof = [V(rim, -hw + .015), V(rim + (r - rim) * .45, -hw - .004), ...arc(r - s, -hw + s, s, Math.PI, Math.PI / 2, 5), V(r, 0), ...arc(r - s, hw - s, s, Math.PI / 2, 0, 5), V(rim + (r - rim) * .45, hw + .004), V(rim, hw - .015)];
  const tyre = new THREE.LatheGeometry(prof, 48); { const uv = tyre.attributes.uv, pos = tyre.attributes.position; for (let i = 0; i < uv.count; i++) uv.setY(i, .5 + pos.getY(i) / w * .86 * (Math.hypot(pos.getX(i), pos.getZ(i)) > r - .03 ? 1 : 1.16)); }
  const back = new THREE.CircleGeometry(rim, 24).rotateX(Math.PI / 2).translate(0, -hw + .02, 0);
  const join = list => { const flat = list.map(soup), n = flat.reduce((a, g) => a + g.attributes.position.count, 0), out = new THREE.BufferGeometry(); for (const [name, k] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = new Float32Array(n * k); let at = 0; for (const g of flat) { a.set(g.attributes[name].array, at); at += g.attributes[name].array.length; } out.setAttribute(name, new THREE.BufferAttribute(a, k)); } return turn(out); };
  // rim: a rounded lip, the barrel behind it, ten twin spokes that rise to the hub
  const parts = [new THREE.LatheGeometry([V(rim * .90, hw - .13), V(rim * .915, hw - .03), V(rim * .935, hw - .010), V(rim * .965, hw - .002), V(rim * .995, hw - .006), V(rim * 1.012, hw - .016)], 48), new THREE.LatheGeometry([V(rim * .30, hw - .075), V(rim * .27, hw - .030), V(rim * .20, hw - .018), V(.001, hw - .016)], 32)];
  for (let i = 0; i < 20; i++) {
    const a = (Math.floor(i / 2) + (i % 2 ? .19 : -.19)) / 10 * Math.PI * 2, shape = new THREE.CylinderGeometry(.5, .5, 1, 6, 1); shape.rotateX(Math.PI / 2);      // along z, from the hub out
    const p = shape.attributes.position; for (let k = 0; k < p.count; k++) { const out = p.getZ(k) + .5, wide = .030 - .010 * out, high = .034 - .010 * out; p.setXYZ(k, p.getX(k) * wide, p.getY(k) * high + hw - .042 + .018 * out * out, rim * (.22 + .72 * out)); }
    shape.computeVertexNormals(); shape.rotateY(a); parts.push(shape);
  }
  return { tyre: join([tyre, back]), rim: join(parts), hw, rimR: rim };
}
function decoration(r, hw, rim, side, material) {
  const list = [], add = (g, hex) => { const s = g.index ? g.toNonIndexed() : g, n = s.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); list.push([s, a]); };
  const wall = q => hw - .015 + .021 * (q - rim) / (r - .055 - rim);
  add(new THREE.LatheGeometry([V(r - .064, wall(r - .064) + .004), V(r - .084, wall(r - .084) + .004)], 48), '#f2c41a');
  add(new THREE.LatheGeometry([V(rim * .90, hw - .125), V(.001, hw - .13)], 24), '#0b0c0e');                          // the dark inside
  add(new THREE.LatheGeometry([V(rim * .74, hw - .105), V(rim * .40, hw - .105)], 40), '#8d9297');                    // brake disc
  add(new THREE.CylinderGeometry(rim * .085, rim * .10, .03, 6).translate(0, hw - .010, 0), '#2e3034');
  const n = list.reduce((a, [g]) => a + g.attributes.position.count, 0), g = new THREE.BufferGeometry(), arrays = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3) }; let at = 0;
  for (const [s, c] of list) { arrays.position.set(s.attributes.position.array, at); arrays.normal.set(s.attributes.normal.array, at); arrays.color.set(c, at); at += c.length; }
  for (const k in arrays) g.setAttribute(k, new THREE.BufferAttribute(arrays[k], 3)); g.rotateZ(-Math.PI / 2); if (side < 0) g.rotateY(Math.PI); dress(g); return new THREE.Mesh(g, material);
}
const dress = g => { g.setAttribute('finish', new THREE.BufferAttribute(finishes(g.attributes.color.array), 4)); g.setAttribute('rest', new THREE.BufferAttribute(g.attributes.position.array.slice(), 3)); };

// how far the bent body stands over a flat panel (livery, scuffs: x, y, z, turned by rx) that lay on the flat faces
function lift([w, h, x, y, z, rx], P) {
  const n = [0, Math.cos(rx + Math.PI / 2), Math.sin(rx + Math.PI / 2)]; let up = -1;
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i] - x) < w / 2 && Math.abs(P[i + 2] - z) < h / 2) { const d = (P[i + 1] - y) * n[1] + (P[i + 2] - z) * n[2]; if (d < .05) up = Math.max(up, d); }
  return Math.max(0, up + .003);
}
export const carLook = {
  panels(list) { return list.map(p => { const q = [...p]; q[3] += lift(p, kept.p); return q; }); },
  refine(shape) {
    if (!kept) { kept = curve(shape.p, shape.c); kept.smooth = smoother(kept.p, kept.n); }
    shape.p = kept.p.slice(); shape.c = kept.c.slice(); return kept;
  },
  finish(near, far, skin, wheels, spec, mats) {
    const material = bodyMaterial(), g = near.geometry, normals = g.attributes.normal.array; normals.set(skin.n);
    // (the suspension arms after the body keep their own faces)
    const body = skin.n.length; g.userData.smooth = all => { const arms = all.attributes.normal.array.slice(body), part = { attributes: { position: { array: all.attributes.position.array.subarray(0, body) }, normal: all.attributes.normal } }; skin.smooth(part); all.attributes.normal.array.set(arms, body); all.attributes.normal.needsUpdate = true; };
    for (const m of [near, far]) { dress(m.geometry); m.material = material; }
    const tyre = new THREE.MeshStandardMaterial({ color: mats.tyre.color, roughness: .88, bumpMap: treadPicture(), bumpScale: 3 }), rim = new THREE.MeshStandardMaterial({ color: mats.rim.color, roughness: .28, metalness: .75 }); rim.userData.cosmeticRole = 'wheels';
    wheels.forEach((w, i) => {
      const { r, w: wide, hub } = spec[i], side = Math.sign(hub[0]), old = [...w.spin.children], made = wheelParts(r, wide, side); for (const o of old) { o.removeFromParent(); o.geometry.dispose(); }
      const t = new THREE.Mesh(made.tyre, tyre), k = new THREE.Mesh(made.rim, rim), d = decoration(r, made.hw, made.rimR, side, material); t.castShadow = true; w.spin.add(t, k, d);
    });
  },
};
