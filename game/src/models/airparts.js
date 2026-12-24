// Shared aircraft skin parts: profiled wings, panel lines, navigation lamp glass. Model space: +x = left wing, +y up,
// +z forward, metres. Everything is built once; nothing here runs per frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const geometry = pos => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals(); return g;
};
// Position / normal triangle soups only, so any of these parts can be merged.
export function soup(g) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  return out;
}
export const merge = parts => { const g = mergeGeometries(parts.map(soup)); parts.forEach(p => p.dispose()); return g; };

// Section heights as fractions of the station's half thickness, at fractions of the chord (0 = leading edge). The top is
// flat from 16% to 62%: Garage liveries and stowed speed brakes lie on it. The last value is the default trailing edge.
const TOP = [[0, 0], [.04, .55], [.16, 1], [.62, 1], [1, .06]];
const CAMBER = [[0, 0], [.04, .42], [.16, .72], [.62, .6], [1, .06]];
const mix = (a, b, t) => a + (b - a) * t;

// A closed wing half on the +x side through stations [x, leading z, trailing z, half thickness, blunt trailing edge?].
// `symmetric` for fins and tailplanes. skin(patch) gives faces lying just above the same surface.
export function wing(stations, { symmetric = false } = {}) {
  const low = symmetric ? TOP : CAMBER;
  const height = (shape, i, t, blunt = .06) => shape[i][1] === .06 ? blunt * t : shape[i][1] * t;
  const ring = ([x, lead, trail, t, blunt]) => [
    ...TOP.map(([c], i) => [x, height(TOP, i, t, blunt), mix(lead, trail, c)]),
    ...low.slice(1).reverse().map(([c], k) => [x, -height(low, low.length - 1 - k, t, blunt), mix(lead, trail, c)]),
  ];
  const rings = stations.map(ring), n = rings[0].length, pos = [], tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let j = 1; j < rings.length; j++) for (let i = 0; i < n; i++) {
    const a = rings[j - 1][i], b = rings[j - 1][(i + 1) % n], c = rings[j][(i + 1) % n], d = rings[j][i];
    tri(a, c, b); tri(a, d, c);
  }
  for (let i = 1; i < n - 1; i++) { tri(rings[0][0], rings[0][i], rings[0][i + 1]); const r = rings.at(-1); tri(r[0], r[i + 1], r[i]); }
  // the point on the top (side 1) or bottom (-1) at span x, chord fraction c, lifted off the surface
  const at = (x, c, side, lift) => {
    let j = 1; while (j < stations.length - 1 && x > stations[j][0]) j++;
    const [a, b] = [stations[j - 1], stations[j]], s = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0] || 1)));
    const shape = side > 0 ? TOP : low; let i = 1; while (i < shape.length - 1 && c > shape[i][0]) i++;
    const t = mix(a[3], b[3], s), blunt = mix(a[4] ?? .06, b[4] ?? .06, s), u = (c - shape[i - 1][0]) / (shape[i][0] - shape[i - 1][0]);
    return [x, side * (mix(height(shape, i - 1, t, blunt), height(shape, i, t, blunt), u) + lift), mix(mix(a[1], b[1], s), mix(a[2], b[2], s), c)];
  };
  // Faces over chord c0..c1 between span xa and xb, each a number or a function of the chord fraction; split where the
  // section or the planform bends so they lie flush.
  function skin({ c0 = 0, c1 = 1, xa, xb, sides = [1, -1], lift = .008 }) {
    const f = v => typeof v === 'function' ? v : () => v, A = f(xa), B = f(xb), out = [], constant = typeof xa !== 'function' && typeof xb !== 'function';
    const cs = [c0, ...TOP.map(p => p[0]).filter(c => c > c0 + 1e-6 && c < c1 - 1e-6), c1];
    const cuts = constant ? stations.map(s => s[0]).filter(x => x > xa + 1e-3 && x < xb - 1e-3) : [];
    const spans = [A, ...cuts.map(f), B];
    for (const side of sides) for (let i = 1; i < cs.length; i++) for (let k = 1; k < spans.length; k++) {
      const L = spans[k - 1], R = spans[k], a = at(L(cs[i - 1]), cs[i - 1], side, lift), b = at(L(cs[i]), cs[i], side, lift),
        c = at(R(cs[i]), cs[i], side, lift), d = at(R(cs[i - 1]), cs[i - 1], side, lift);
      if (side < 0) out.push(...a, ...b, ...c, ...a, ...c, ...d); else out.push(...a, ...c, ...b, ...a, ...d, ...c);
    }
    return geometry(out);
  }
  // panel lines: across the chord at each x in `ribs`, along the span at each chord fraction in `spars`
  function lines({ ribs = [], spars = [], width = .03, sides = [1, -1], from = stations[0][0], to = stations.at(-1)[0], c0 = .02, c1 = .98 }) {
    const chord = Math.abs(stations[0][1] - stations[0][2]);
    return merge([...ribs.map(x => skin({ c0, c1, xa: x - width / 2, xb: x + width / 2, sides, lift: .006 })),
      ...spars.map(c => skin({ c0: c - width / 2 / chord, c1: c + width / 2 / chord, xa: from, xb: to, sides, lift: .006 }))]);
  }
  return { geometry: geometry(pos), skin, lines, at };
}
// stand a wing() part up as a fin: span x becomes height
export const upright = g => g.rotateZ(Math.PI / 2);
// mirror left ↔ right, keeping the faces facing out
export function mirrored(g) {
  g = soup(g.clone()); const a = g.attributes.position;
  for (let i = 0; i < a.count; i += 3) {
    const x1 = a.getX(i + 1), y1 = a.getY(i + 1), z1 = a.getZ(i + 1);
    a.setXYZ(i, -a.getX(i), a.getY(i), a.getZ(i));
    a.setXYZ(i + 1, -a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2)); a.setXYZ(i + 2, -x1, y1, z1);
  }
  g.computeVertexNormals(); return g;
}
export const pair = g => merge([g, mirrored(g)]);

// A tube through rings of points (nose to tail), closed at both ends. ringAt(z) → points, for the bands below.
export function tube(rings, { front = true, back = true } = {}) {
  const n = rings[0].length, pos = [], tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let j = 1; j < rings.length; j++) for (let i = 0; i < n; i++) {
    const a = rings[j - 1][i], b = rings[j - 1][(i + 1) % n], c = rings[j][(i + 1) % n], d = rings[j][i];
    tri(a, d, c); tri(a, c, b);
  }
  for (let i = 1; i < n - 1; i++) {
    if (front) { const r = rings[0]; tri(r[0], r[i], r[i + 1]); }
    if (back) { const r = rings.at(-1); tri(r[0], r[i + 1], r[i]); }
  }
  return geometry(pos);
}
// Rings drawn round a body at each z: ringAt(z) = its section's points, anticlockwise seen from the front.
export function hoops(ringAt, zs, width = .03, { skip = () => false, lift = .008 } = {}) {
  const pos = [];
  for (const z of zs) {
    const [F, B] = [z + width / 2, z - width / 2].map(at => {
      const r = ringAt(at), cy = r.reduce((s, p) => s + p[1], 0) / r.length;
      return r.map(([x, y, zz]) => { const d = Math.hypot(x, y - cy) || 1; return [x + x / d * lift, y + (y - cy) / d * lift, zz]; });
    });
    for (let i = 0; i < F.length; i++) {
      const k = (i + 1) % F.length; if (skip((F[i][0] + F[k][0]) / 2, (F[i][1] + F[k][1]) / 2, z)) continue;
      pos.push(...F[i], ...B[i], ...B[k], ...F[i], ...B[k], ...F[k]);
    }
  }
  return geometry(pos);
}
// linear interpolation of sections [z, …numbers] (nose to tail) at z
export function sectionAt(sections, z) {
  let j = 1; while (j < sections.length - 1 && z < sections[j][0]) j++;
  const a = sections[j - 1], b = sections[j], t = (z - a[0]) / (b[0] - a[0]);
  return a.map((v, i) => mix(v, b[i], t));
}

// Panel-line ink. The lines fade out with distance in the shader, before they get thinner than a pixel, so they never
// shimmer; see-through, so model batching keeps them apart from the paint. One draw call per aircraft (or moving part).
export function ink(color = 0x10151a, { opacity = .42, near = 18, far = 42 } = {}) {
  const m = new THREE.MeshLambertMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false });
  m.onBeforeCompile = shader => {
    shader.uniforms.inkRange = { value: new THREE.Vector2(near, far) };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vInkDistance;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvInkDistance = length( mvPosition.xyz );');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vInkDistance;\nuniform vec2 inkRange;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= 1.0 - smoothstep( inkRange.x, inkRange.y, vInkDistance );\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'aircraft-ink';
  return m;
}
export function addLines(parent, parts, material) {
  const m = new THREE.Mesh(merge(parts), material); m.name = 'panel-lines'; m.castShadow = false; parent.add(m); return m;
}

// The lamps' coloured glass, seen by day. At night lights.js shows its glowing lenses (slightly larger) over them and,
// with `lights.halo`, a soft glow around each. One vertex-coloured mesh; add it after a model's own batching.
const GLASS = { left: 0x8e2026, right: 0x17693a, tail: 0xb9c0c4, strobe: 0xb9c0c4 };
export function lampGlass(root, nav, radius = .085) {
  const parts = Object.entries(nav).map(([role, p]) => {
    const g = soup(new THREE.OctahedronGeometry(radius, 0)).translate(p.x, p.y, p.z), c = new THREE.Color(GLASS[role]);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    return g;
  });
  const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  parts.forEach(p => p.dispose()); m.name = 'lamp-glass'; m.castShadow = false; root.add(m); return m;
}
// ringAt for hoops() on a planekit loft(): the same eight-sided sections [z, half width, bottom, top]
export function loftRing(sections, k = Math.tan(Math.PI / 8)) {
  const P = [[1, -k], [1, k], [k, 1], [-k, 1], [-1, k], [-1, -k], [-k, -1], [k, -1]];
  return at => { const [z, w, b, t] = sectionAt(sections, at); return P.map(([px, py]) => [w * px, (b + t) / 2 + (t - b) / 2 * py, z]); };
}
