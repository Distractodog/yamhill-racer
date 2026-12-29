// Shared aircraft skin parts: profiled wings, panel lines, navigation lamp glass. Model space: +x = left wing, +y up,
// +z forward, metres. Everything is built once; nothing here runs per frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fineForm } from './vehiclelook.js';

export const geometry = (pos, across = null) => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (across) g.setAttribute('across', new THREE.Float32BufferAttribute(across, 2));      // panel lines only, see ink()
  g.computeVertexNormals(); return g;
};
// Position / normal triangle soups only (panel lines also keep `across`), so any of these parts can be merged.
export function soup(g) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'across') out.deleteAttribute(name);
  return out;
}
export const merge = parts => { const g = mergeGeometries(parts.map(soup)); parts.forEach(p => p.dispose()); return g; };

// Second-colour paint lies about a centimetre above the skin; from 100 m on that is less than the depth buffer can tell.
// Two of its smallest steps (4 mm at 100 m, 6 cm at 400 m) keep the paint on top.
export const LAYER = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 };

// Section heights as fractions of the station's half thickness, at fractions of the chord (0 = leading edge). The top is
// flat from 16% to 62%: Garage liveries and stowed speed brakes lie on it. The last value is the default trailing edge.
const TOP = [[0, 0], [.04, .55], [.16, 1], [.62, 1], [1, .06]];
const CAMBER = [[0, 0], [.04, .42], [.16, .72], [.62, .6], [1, .06]];
const mix = (a, b, t) => a + (b - a) * t;
// A line's quads reach this far past its edges, room for the shader's soft edge (half a pixel) up to the fade-out.
export const SOFT = .04;
// the part of a convex polygon where side(point) >= 0
export const clip = (poly, side) => poly.flatMap((p, i) => {
  const q = poly[(i + 1) % poly.length], a = side(p), b = side(q), out = a >= 0 ? [p] : [];
  if (a > 0 && b < 0 || a < 0 && b > 0) out.push(p.map((v, k) => mix(v, q[k], a / (a - b))));
  return out;
});
export const fan = (poly, emit) => { for (let i = 2; i < poly.length; i++) emit(poly[0], poly[i - 1], poly[i]); };

// A closed wing half on the +x side through stations [x, leading z, trailing z, half thickness, blunt trailing edge?].
// `symmetric` for fins and tailplanes. skin(patch) gives faces lying just above the same surface.
export function wing(stations, { symmetric = false } = {}) {
  const fine = fineForm('wing', stations, symmetric); if (fine) return fine;
  const low = symmetric ? TOP : CAMBER;
  const height = (shape, i, t, blunt = .06) => shape[i][1] === .06 ? blunt * t : shape[i][1] * t;
  const ring = ([x, lead, trail, t, blunt]) => [
    ...TOP.map(([c], i) => [x, height(TOP, i, t, blunt), mix(lead, trail, c)]),
    ...low.slice(1).reverse().map(([c], k) => [x, -height(low, low.length - 1 - k, t, blunt), mix(lead, trail, c)]),
  ];
  const rings = stations.map(ring), n = rings[0].length, pos = [], tri = (a, b, c) => pos.push(...a, ...b, ...c), faces = { 1: [], [-1]: [] }, crown = TOP.length - 1;
  for (let j = 1; j < rings.length; j++) for (let i = 0; i < n; i++) {
    const a = rings[j - 1][i], b = rings[j - 1][(i + 1) % n], c = rings[j][(i + 1) % n], d = rings[j][i];
    tri(a, c, b); tri(a, d, c); if (i !== crown) faces[i < crown ? 1 : -1].push([a, c, b], [a, d, c]);
  }
  for (let i = 1; i < n - 1; i++) { tri(rings[0][0], rings[0][i], rings[0][i + 1]); const r = rings.at(-1); tri(r[0], r[i + 1], r[i]); }
  // span x, chord fraction c → z
  const zAt = (x, c) => {
    let j = 1; while (j < stations.length - 1 && x > stations[j][0]) j++;
    const [a, b] = [stations[j - 1], stations[j]], s = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0] || 1)));
    return mix(mix(a[1], b[1], s), mix(a[2], b[2], s), c);
  };
  // Lay a convex outline [[x, z], …] on the wing's own triangles, `lift` above them: cut along their edges, so it can
  // neither sink into the skin nor stand off it.
  const drape = (outline, side, lift, emit) => {
    for (const [a, b, c] of faces[side]) {
      const area = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]); if (Math.abs(area) < 1e-8) continue;
      const edge = (p, q) => ([x, z]) => ((q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0])) / area;
      const A = edge(b, c), B = edge(c, a), C = edge(a, b), piece = clip(clip(clip(outline, A), B), C);
      const up = piece.map(p => [p[0], A(p) * a[1] + B(p) * b[1] + C(p) * c[1] + side * lift, p[1]]);
      fan(up, (p, q, r) => {
        const turn = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]); if (Math.abs(turn) < 1e-9) return;
        turn * side > 0 ? emit(p, q, r) : emit(p, r, q);
      });
    }
  };
  const cutsBetween = (from, to) => stations.map(s => s[0]).filter(x => x > from + 1e-3 && x < to - 1e-3);
  // Faces over chord c0..c1 between span xa and xb, each a number or a function of the chord fraction.
  function skin({ c0 = 0, c1 = 1, xa, xb, sides = [1, -1], lift = .008 }) {
    const f = v => typeof v === 'function' ? v : () => v, A = f(xa), B = f(xb), out = [], constant = typeof xa !== 'function' && typeof xb !== 'function';
    const cs = constant ? [c0, c1] : [c0, ...TOP.map(p => p[0]).filter(c => c > c0 + 1e-6 && c < c1 - 1e-6), c1];
    const spans = [A, ...(constant ? cutsBetween(xa, xb) : []).map(f), B], on = (X, c) => [X(c), zAt(X(c), c)];
    for (const side of sides) for (let i = 1; i < cs.length; i++) for (let k = 1; k < spans.length; k++) {
      const L = spans[k - 1], R = spans[k];
      drape([on(L, cs[i - 1]), on(L, cs[i]), on(R, cs[i]), on(R, cs[i - 1])], side, lift, (p, q, r) => out.push(...p, ...q, ...r));
    }
    return geometry(out);
  }
  // panel lines: across the chord at each x in `ribs`, along the span at each chord fraction in `spars`
  function lines({ ribs = [], spars = [], width = .03, sides = [1, -1], from = stations[0][0], to = stations.at(-1)[0], c0 = .02, c1 = .98 }) {
    const pos = [], across = [], half = width / 2, chord = Math.abs(stations[0][1] - stations[0][2]);
    const lay = (outline, of) => { for (const side of sides) drape(outline, side, .006, (...t) => { for (const p of t) { pos.push(...p); across.push(...of(p)); } }); };
    for (const x of ribs) {
      const xs = [x - half - SOFT, ...cutsBetween(x - half - SOFT, x + half + SOFT), x + half + SOFT];
      for (let i = 1; i < xs.length; i++) lay([[xs[i - 1], c0], [xs[i - 1], c1], [xs[i], c1], [xs[i], c0]].map(([X, c]) => [X, zAt(X, c)]), p => [p[0] - x, half]);
    }
    for (const c of spars) {                                                               // a spar narrows with the chord
      const xs = [from, ...cutsBetween(from, to), to], thick = x => half / chord * Math.abs(zAt(x, 0) - zAt(x, 1));
      for (let i = 1; i < xs.length; i++) {
        const [l, r] = [xs[i - 1], xs[i]], zl = zAt(l + 1e-9, c), zr = zAt(r, c), tl = thick(l + 1e-9), tr = thick(r), k = x => (x - l) / (r - l);
        lay([[l, zl - tl - SOFT], [l, zl + tl + SOFT], [r, zr + tr + SOFT], [r, zr - tr - SOFT]], p => [p[2] - mix(zl, zr, k(p[0])), mix(tl, tr, k(p[0]))]);
      }
    }
    return geometry(pos, across);
  }
  return { geometry: geometry(pos), skin, lines };
}
// stand a wing() part up as a fin: span x becomes height
export const upright = g => g.rotateZ(Math.PI / 2);
// mirror left ↔ right, keeping the faces facing out
export function mirrored(g) {
  g = soup(g.clone()); const a = g.attributes.position, l = g.attributes.across;
  for (let i = 0; i < a.count; i += 3) {
    const x1 = a.getX(i + 1), y1 = a.getY(i + 1), z1 = a.getZ(i + 1);
    a.setXYZ(i, -a.getX(i), a.getY(i), a.getZ(i));
    a.setXYZ(i + 1, -a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2)); a.setXYZ(i + 2, -x1, y1, z1);
    if (l) { const d = l.getX(i + 1), h = l.getY(i + 1); l.setXY(i + 1, l.getX(i + 2), l.getY(i + 2)); l.setXY(i + 2, d, h); }
  }
  if (!fineForm('mirror', g)) g.computeVertexNormals(); return g;
}
export const pair = g => merge([g, mirrored(g)]);

// A tube through rings of points (nose to tail), closed at both ends. ringAt(z) → points, for the bands below.
export function tube(rings, { front = true, back = true } = {}) {
  const fine = fineForm('tube', rings); if (fine) return fine;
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
// The point on edge a → b of ring `at(z)` where the diagonal of that skin face crosses it (faces are split a → c, front
// ring to back ring), how far along the edge it is, and `sag`: how deep a straight line across the face would
// sink there (at worst, `deepest`). `zs` = the z of the body's sections, nose to tail.
export function crease(at, zs, i, z) {
  let j = 1; while (j < zs.length - 1 && z < zs[j]) j++;
  const F = at(zs[j - 1]), B = at(zs[j]), t = Math.min(1, Math.max(0, (z - zs[j - 1]) / (zs[j] - zs[j - 1]))), a = F[i], b = F[(i + 1) % F.length], c = B[(i + 1) % B.length], d = B[i];
  const [u, v, w] = [b, c, d].map(q => q.map((x, k) => x - a[k])), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const off = Math.abs(n[0] * w[0] + n[1] * w[1] + n[2] * w[2]) / (Math.hypot(...n) || 1);
  return { t, sag: off * t * (1 - t), deepest: off / 4, p: [mix(a[0], c[0], t), mix(a[1], c[1], t), z] };
}
// Lines drawn round a body at each z: ringAt(z) = its section's points, anticlockwise seen from the front. `sections` =
// the body's sections [z, …] when its faces are not flat: the line then bends where they do. `soft` = room for ink()'s
// soft edge (0 for solid bands).
export function hoops(ringAt, zs, width = .03, { skip = () => false, lift = .008, sections = null, soft = SOFT } = {}) {
  const pos = [], across = [], stops = sections?.map(s => s[0]);
  for (const z of zs) {
    const w = width / 2 + soft, edges = [z + w, ...(stops || []).filter(s => s < z + w - 1e-3 && s > z - w + 1e-3), z - w];
    const loops = edges.map((at, e) => {
      // a section's own ring belongs to the faces on both sides of it: nudge into the span being drawn
      const r = ringAt(at), cy = r.reduce((s, p) => s + p[1], 0) / r.length, up = ([x, y, zz]) => { const d = Math.hypot(x, y - cy) || 1; return [x + x / d * lift, y + (y - cy) / d * lift, zz]; };
      return near => stops ? r.flatMap((p, i) => [up(p), up(crease(ringAt, stops, i, at + near).p).with(2, at)]) : r.map(up);
    });
    for (let e = 1; e < edges.length; e++) {
      const F = loops[e - 1](-1e-6), B = loops[e](1e-6), f = edges[e - 1] - z, b = edges[e] - z, h = width / 2;
      for (let i = 0, k; i < F.length; i = k) {
        // with sections, every second point is a face's crease: step over it when the face is as good as flat
        k = i + (stops && i % 2 === 0 && crease(ringAt, stops, i / 2, (edges[e - 1] + edges[e]) / 2).sag < .002 ? 2 : 1);
        const K = k % F.length; if (skip((F[i][0] + F[K][0]) / 2, (F[i][1] + F[K][1]) / 2, z)) continue;
        pos.push(...F[i], ...B[i], ...B[K], ...F[i], ...B[K], ...F[K]); across.push(f, h, b, h, b, h, f, h, b, h, f, h);
      }
    }
  }
  return geometry(pos, soft ? across : null);
}
// One straight line from a to b on a flat face; `up` = the direction across it. Seen from the side where up is on the
// left going from a to b.
export function strip([a, b], up, width) {
  const w = width / 2 + SOFT, h = width / 2, at = (p, k) => p.map((v, i) => v + up[i] * k * w), q = [at(a, 1), at(a, -1), at(b, -1), at(b, 1)];
  return geometry([0, 1, 2, 0, 2, 3].flatMap(i => q[i]), [0, 1, 2, 0, 2, 3].flatMap(i => [i % 3 ? -w : w, h]));
}
// linear interpolation of sections [z, …numbers] (nose to tail) at z
export function sectionAt(sections, z) {
  let j = 1; while (j < sections.length - 1 && z < sections[j][0]) j++;
  const a = sections[j - 1], b = sections[j], t = (z - a[0]) / (b[0] - a[0]);
  return a.map((v, i) => mix(v, b[i], t));
}

// Panel-line ink. `across` = (distance from the line's middle, half its width) in metres: the shader gives each pixel the
// share of it the line covers, so a line thinner than a pixel gets fainter instead of breaking into crawling dashes. The
// lines also fade out with distance. See-through, so model batching keeps them apart from the paint. One draw call per
// aircraft (or moving part).
export function ink(color = 0x10151a, { opacity = .42, near = 18, far = 42 } = {}) {
  const m = new THREE.MeshLambertMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false });
  m.onBeforeCompile = shader => {
    shader.uniforms.inkRange = { value: new THREE.Vector2(near, far) };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 across;\nvarying vec2 vAcross;\nvarying float vInkDistance;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvInkDistance = length( mvPosition.xyz );\nvAcross = across;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAcross;\nvarying float vInkDistance;\nuniform vec2 inkRange;')
      .replace('#include <opaque_fragment>', `float inkPixel = max( length( vec2( dFdx( vAcross.x ), dFdy( vAcross.x ) ) ), 1e-5 );
diffuseColor.a *= clamp( ( min( vAcross.x + inkPixel * .5, vAcross.y ) - max( vAcross.x - inkPixel * .5, - vAcross.y ) ) / inkPixel, 0.0, 1.0 );
diffuseColor.a *= 1.0 - smoothstep( inkRange.x, inkRange.y, vInkDistance );
#include <opaque_fragment>`);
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
