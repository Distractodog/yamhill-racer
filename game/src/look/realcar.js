// A car whose shape comes from a file (realmodels.js): the old model stays as the frame that moves, its shells and wheels are
// changed. The settings give surfaces, wheel, hubs, lamps and decals (tools/look/import/vehicle.mjs); a row for it:
//   'car/…': { file, share: the rim's radius of the tyre's, sit: [the tub's width (share), how much higher, further forward everybody sits], prepare: prepareCar, fit: fitCar }
// The view from its seat keeps the cabin of the old body: a body with other edges needs that closed up to them.
import * as THREE from 'three';
import { REST } from './vehiclepaint.js';
import { smoother, smoothNormals } from './bodykit.js';
import { wheelGeometry } from './wheelkit.js';
import { joined, withLight, lighter, view, quiet } from './realmodels.js';

export async function prepareCar(kit) {
  const { parts } = kit;
  // (before the dark panes join the fixed parts: glass throws no shadow)
  for (const [k, ...light] of [['body', 1], ['trim', 1], ['fixed', 1, 2]]) { parts[k + 0] = withLight(parts[k + 0], ...light.map(l => parts[k + l])); await quiet(); }
  for (const [to, from] of [['fixed2', 'glass2'], ['fixed2', 'inner2'], ['fixed1', 'inner1']]) if (parts[to] && parts[from]) { parts[to] = joined(parts[to], parts[from]); delete parts[from]; }
  let hub = -1; { const p = parts.rim0?.attributes.position.array || []; for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i + 1], p[i + 2]) < .16) hub = Math.max(hub, p[i]); }      // the face of the rim's middle, as a share of half the tyre's width
  kit.hub = hub; return kit;
}
// a dented car's light is worked out again from its shape
const dented = from => { const P = from.attributes.position.array, N = from.attributes.normal.array, g = view(from); g.userData.smooth = all => { from.same ||= smoother(P, N); smoothNormals(all.attributes.position.array, all.attributes.normal.array, { p: P, n: N }, from.same, from.index.array); all.attributes.normal.needsUpdate = true; }; return g; };

// ---- wheels: our own tyre, the file's rim; the other side is the same wheel turned half round the upright
function rimOf(kit, level, { r, w }, share, side) {
  const key = [level, r, w, side].join(); let g = (kit.rims ||= new Map()).get(key); if (g) return g;
  const from = kit.parts[`rim${level}`], R = r * share * 1.012, W = w / 2 - .002; g = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(from.attributes)) g.setAttribute(name, name === 'finish' ? a : a.clone()); g.setIndex(from.index);
  const p = g.attributes.position.array, n = g.attributes.normal.array, q = g.attributes.rest.array;
  for (let i = 0, j = 0; i < p.length; i += 3, j += 4) { const x = n[i] / W, y = n[i + 1] / R, z = n[i + 2] / R, l = 1 / Math.hypot(x, y, z); n[i] = x * l * side; n[i + 1] = y * l; n[i + 2] = z * l * side; p[i] *= W * side; p[i + 1] *= R; p[i + 2] *= R * side; for (let k = 0; k < 3; k++) q[j + k] = Math.round(p[i + k] / REST * 32767); }
  g.computeBoundingSphere(); kit.rims.set(key, g); return g;
}

// the skin first, then what it hides: works, underside, cabin are not worked out where they cannot be seen
const FIRST = { body: -14, trim: -13, fixed: -11 }, LAST = -10;
const roleOf = o => o.material.userData.cosmeticRole || (o.material.transparent ? 'glass' : 'fixed');
const shells = group => group.children.filter(o => o.isMesh && !/^cabin-|^vehicle-|^cosmetic-/.test(o.name));
export function fitCar(model, kit, lite, row) {
  const ud = model.userData, [near, far] = ud.lod.levels.map(l => l.object);
  for (const [group, level] of [[near, lite ? 1 : 0], [far, 2]]) for (const o of shells(group)) {
    const g = kit.parts[roleOf(o) + level]; o.geometry.dispose(); o.visible = !!g; if (g) { o.geometry = dented(g); lighter(o, 5.5); o.castShadow = roleOf(o) !== 'glass'; if (roleOf(o) in FIRST) o.renderOrder = FIRST[roleOf(o)]; } else o.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    o.material.uSeams?.value.forEach(v => v.set(0, 0, 0, 0));                  // the gaps between panels are in the shape now
  }
  ud.wheels.forEach((w, i) => {
    const size = kit.wheels[w.front ? 0 : 1], side = Math.sign(w.holder.position.x) || 1, [tyre, rim] = w.spin.children, own = wheelGeometry({ side, light: lite, ...size, rim: size.r * row.share, tread: 'road', style: 'none', disc: 0, hollow: true, through: true });
    rim.renderOrder = -13; tyre.renderOrder = -12; for (const o of w.holder.children) if (o.isMesh) o.renderOrder = LAST;
    tyre.geometry.dispose(); rim.geometry.dispose(); own.rim.dispose(); tyre.geometry = own.tyre; rim.geometry = view(rimOf(kit, lite ? 1 : 0, size, row.share, side));
    w.holder.position.y += size.r - w.r; w.r = size.r; for (const o of w.holder.children) if (o.isMesh) o.position.x = side * (size.w / 2 * kit.hub - .012 - (w.front ? .27 : .36) / 2 + .089);      // the brake's bell just behind the rim's middle
    w.look = (w.look || 0) + 1; ud.wheelArch[i] = kit.arches[w.front ? 0 : 1];
  });
  // who sits in it, and the tub round them, as seen from outside: under this roof, within these doors
  for (const o of [ud.cabin.shell, ud.cabin.occupants]) { o.position.set(0, row.sit[1], row.sit[2]); o.scale.x = o === ud.cabin.shell ? row.sit[0] : 1; o.traverse(m => { if (m.isMesh && !m.material.transparent && !m.renderOrder) m.renderOrder = LAST; }); }
  if (!lite && kit.parts.inner0) {      // the underside of the roof and the deck under the glass
    const fixed = shells(near).find(o => roleOf(o) === 'fixed'), inner = ud.cabin.inner ||= new THREE.Mesh(undefined, fixed.material); inner.name = 'cabin-inner'; inner.geometry = dented(kit.parts.inner0); inner.renderOrder = LAST; near.add(inner);
  }
  // lamps: the left side's shapes and their mirror image
  const L = kit.lamps, flip = tris => { const o = []; for (let i = 0; i < tris.length; i += 3) o.push(...[tris[i], tris[i + 2], tris[i + 1]].map(([x, y, z]) => [-x, y, z])); return o; }, middle = pts => pts.reduce((s, p) => s.map((v, k) => v + p[k] / pts.length), [0, 0, 0]);
  const both = tris => [{ tris }, { tris: flip(tris) }], place = tris => { const m = middle(tris); return [new THREE.Vector3(...m), new THREE.Vector3(-m[0], m[1], m[2])]; };
  const signal = (pts, s, face, glow) => { const out = pts.map(([x, y, z]) => [s * x, y, z]); return { at: middle(out), outline: out, face, glow }; }, pairs = (list, ...more) => [1, -1].flatMap(s => list.map(pts => signal(pts, s, ...more))), front = pts => pts[0][2] > 0;
  ud.lights = { head: place(L.head), tail: place(L.tail), lens: { head: both(L.head), tail: both(L.tail) }, signals: {
    brake: pairs([...L.brake, L.high], [0, 0, -1], .5), reverse: pairs(L.reverse, [0, 0, -1], .4), left: L.turn.map(p => signal(p, 1, [0, 0, front(p) ? 1 : -1], .5)), right: L.turn.map(p => signal(p, -1, [0, 0, front(p) ? 1 : -1], .5)) } };
  ud.decalPanels = kit.decals; ud.nearTriangles = near.children.reduce((s, o) => s + (o.geometry?.userData.n || o.geometry?.index?.count || 0) / 3, 0);
  if (kit.mirror) { const [[x0, y0], [x1, y1], [a, b, c]] = kit.mirror; ud.sideMirrors = { x: [x0 + .008, x1 - .010], y: [y0 + .008, y1 - .012], at: (x, y) => a + b * x + c * y - .004 }; }
  if (ud.interior) { ud.interior.setVisible(false); ud.interior = null; }                                 // made again on the next look from inside, round the new body
  model.updateMatrixWorld(true); return model;
}
