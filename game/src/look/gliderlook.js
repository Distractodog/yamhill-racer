// The glider wing of the car and the bike in the detailed look: sewn cloth over round tubes, with battens and wires. It takes
// its corners and rods from the old model (glider.js), keeps the names glider-sail and glider-fin, and keeps
// userData.gliderPanels, so the Garage paints it as before (glidercolors.js).
import * as THREE from 'three';
import { VehiclePaint, SURFACE, finishBytes, geometryOf } from './vehiclepaint.js';
import { Parts } from './partskit.js';
import { mix, off, unit, sheet } from './aircraftkit.js';

const PANELS = 6, SAG = .18, kindOf = i => i === 0 ? 0 : i % 2 ? 1 : 2, lerp = (a, b, u) => a.map((v, i) => mix(v, b[i], u));
function sailGeometry([nose, tail, tip], lite) {
  const k = new Parts(), key = ['#000000', '#808080', '#ffffff'];                    // (the panel's number, until the vertices are joined)
  const at = (u, v, s, lift = 0) => { const P = (a, b) => { const l = lerp(nose, tip, a), t = lerp(tail, tip, a), y = -SAG * Math.sin(Math.PI * a) * b + .030 * Math.sin(Math.PI * Math.min(1, b)) * (1 - a); return [mix(l[0], t[0], b), mix(l[1], t[1], b) + y, mix(l[2], t[2], b)]; }, e = .004, p = P(u, v), a = P(Math.min(1, u + e), v), b = P(Math.max(0, u - e), v), c = P(u, Math.min(1, v + e)), d = P(u, Math.max(0, v - e)), A = a.map((q, i) => q - b[i]), B = c.map((q, i) => q - d[i]); let n = u > .995 ? [0, 1, 0] : unit([A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]); if (n[1] < 0) n = n.map(q => -q); const o = off(p, n, lift); return [[o[0] * s, o[1], o[2]], [n[0] * s, n[1], n[2]]]; };
  const cloth = (i, name) => k.paint(key[kindOf(i)], name), n = lite ? 2 : 5, m = lite ? 3 : 10;
  for (const s of [1, -1]) for (let i = 0; i < PANELS; i++) {
    const u0 = i / PANELS, u1 = (i + 1) / PANELS; cloth(i, 'sail'); sheet(k, Array.from({ length: n + 1 }, (_, a) => Array.from({ length: m + 1 }, (_, b) => at(mix(u0, u1, a / n), b / m, s))));
    // the sleeve round the front tube
    const R = .047, ring = lite ? 6 : 14, tube = Array.from({ length: n + 1 }, (_, a) => { const c = lerp(nose, tip, mix(u0, u1, a / n)), d = unit(tip.map((v, q) => v - nose[q])), side = unit([-d[2], 0, d[0]]), up = [side[1] * d[2] - side[2] * d[1], side[2] * d[0] - side[0] * d[2], side[0] * d[1] - side[1] * d[0]]; return Array.from({ length: ring + 1 }, (_, j) => { const w = j / ring * Math.PI * 2, e = side.map((v, q) => v * Math.cos(w) + up[q] * Math.sin(w)); return [[(c[0] + e[0] * R) * s, c[1] + e[1] * R, c[2] + e[2] * R], [e[0] * s, e[1], e[2]]]; }); }); cloth(i, 'sail'); sheet(k, tube);
    if (lite) continue;
    // seams, hems and pockets for the battens lie on both sides of the cloth
    cloth(i, 'seam'); const len = Math.max(.2, tip[0] * .9);
    for (const q of [.003, -.003]) { const lay = (rows, flip = q < 0) => sheet(k, rows.map(r => r.map(([p, w]) => [p, flip ? w.map(v => -v) : w])));
      const across = (u, wide) => lay(Array.from({ length: m + 1 }, (_, b) => [u - wide / len, u + wide / len].map(x => at(Math.min(1, Math.max(0, x)), b / m, s, q)))); if (i) across(u0 + .010 / len, .010); across((u0 + u1) / 2, .013);
      lay(Array.from({ length: n + 1 }, (_, a) => [.962, 1].map(v => at(mix(u0, u1, a / n), v, s, q)))); lay(Array.from({ length: n + 1 }, (_, a) => [.10, .115].map(v => at(mix(u0, u1, a / n), v, s, q)))); }
  }
  const g = geometryOf({ p: k.p.slice(), n: k.n.slice(), c: k.c.slice(), f: k.f.slice(), own: true }), c = g.attributes.color; g.panels = Array.from({ length: c.count }, (_, i) => c.getX(i) > .9 ? 2 : c.getX(i) > .1 ? 1 : 0); g.computeBoundingSphere(); return g;
}
function frameGeometry(rods, [nose, tail, tip], lite) {
  const k = new Parts(), dark = '#2b2e35', seg = lite ? 6 : 16; rods.forEach(([a, b, r], i) => { if (i === 1 || i === 2) r = .034; if (i === 3) { const mid = [0, a[1] - .06, a[2]]; a = [a[0], a[1] - .25, a[2]]; b = [b[0], a[1], b[2]]; rods[3] = [a, b, r]; for (const e of [a, b]) k.tube(mid, e, r, dark, 'gloss', { seg, bevel: .006 }); } else k.tube(a, b, r, dark, 'gloss', { seg, bevel: .006 }); if (lite) return; for (const e of [a, b]) k.ball(e, [r * 1.15, r * 1.15, r * 1.15], '#15171a', 'plastic', { seg: 12 }); });
  if (lite) return k.geometry(); const bar = rods[3], feet = rods.slice(4).map(r => r[0]), low = feet.reduce((a, b) => a.map((v, i) => v + b[i] / feet.length), [0, 0, 0]);
  const wire = (a, b) => k.tube(a, b, .0045, '#aeb4b9', 'steel', { seg: 5, open: true }); for (const e of [bar[0], bar[1], nose, tail]) wire(low, e); for (const e of [bar[0], bar[1]]) { k.tube([e[0], e[1] - .02, e[2]], [e[0], e[1] + .05, e[2]], .042, '#8d949a', 'steel', { seg: 14 }); }
  k.box(.11, .05, .16, [0, bar[0][1] + .20, bar[0][2]], '#8d949a', 'steel', { bevel: .008 }); k.ball(nose, [.06, .055, .07], '#15171a', 'plastic', { seg: 18 }); for (const s of [1, -1]) k.ball([s * tip[0], tip[1], tip[2]], [.05, .05, .055], '#15171a', 'plastic', { seg: 14 });
  for (const f of feet) k.tube([f[0], f[1] - .012, f[2]], [f[0], f[1] + .035, f[2]], .062, '#8d949a', 'steel', { seg: 18, bevel: .006 }); return k.geometry();
}
export function dressGlider(model, spec, entry, lite) {
  const sail = model.getObjectByName('glider-sail'), fin = model.getObjectByName('glider-fin'), rods = model.children.filter(o => o !== sail && o !== fin), P = sail.geometry.attributes.position, at = i => [P.getX(i), P.getY(i), P.getZ(i)], corners = [at(0), at(1), at(P.count / 2 - 3)], old = sail.geometry.userData.gliderPanels, palette = [0, 1, 2].map(k => new THREE.Color().fromBufferAttribute(sail.geometry.attributes.color, old.indexOf(k)));
  if (!entry.length) { const line = o => { const h = o.geometry.parameters.height / 2, e = [-1, 1].map(s => new THREE.Vector3(0, s * h, 0).applyQuaternion(o.quaternion).add(o.position).toArray()); return [...e, o.geometry.parameters.radiusTop]; }; entry.push(sailGeometry(corners, lite), frameGeometry(rods.map(line), corners, lite)); entry[1].computeBoundingSphere(); }
  const copy = kit => { const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(kit.attributes)) g.setAttribute(n, a); g.setIndex(kit.index); g.boundingSphere = kit.boundingSphere?.clone() || null; return g; };
  const g = copy(entry[0]), c = entry[0].attributes.color.clone(); entry[0].panels.forEach((k, i) => c.setXYZ(i, palette[k].r, palette[k].g, palette[k].b)); g.setAttribute('color', c); g.userData.gliderPanels = entry[0].panels;
  sail.geometry.dispose(); sail.material.dispose(); sail.geometry = g; sail.material = new VehiclePaint({ air: true, vertexColors: true, side: THREE.DoubleSide });
  const f = fin.geometry, b = finishBytes(SURFACE.sail), flat = f.attributes.position.array.slice(); fin.geometry = geometryOf({ p: flat, n: f.attributes.normal.array.slice(), c: null, f: new Uint8Array([...b, ...b, ...b]), own: true }); f.dispose(); const paint = new VehiclePaint({ air: true, color: fin.material.color.clone(), side: THREE.DoubleSide }); fin.material.dispose(); fin.material = paint; fin.castShadow = true;
  const frame = rods[0]; rods.forEach((o, i) => { o.geometry.dispose(); if (i) { o.removeFromParent(); } }); frame.material.dispose(); frame.geometry = copy(entry[1]); frame.position.set(0, 0, 0); frame.quaternion.identity(); frame.material = new VehiclePaint({ air: true, vertexColors: true }); return model;
}
