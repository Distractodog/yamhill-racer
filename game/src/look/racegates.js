// Start, checkpoints and finish of a race in the detailed look: two towers and a beam of round tubes with a cloth banner
// on both sides, the rings of the flying races, the beam of light over the next gate, the start rings in free roam and
// the painted line on the road. Places, widths and heights are those of challenges.js; so are the materials that say
// which gate is next (MAT there): they only get folds, a hem and a little shape in their light here.
import * as THREE from 'three';
import { DARK, IRON, STEEL, PAINT, block, colour, geometryOf, raceMaterial, run } from './racekit.js';
import { quality } from './surfaces.js';

const V = 'varying vec3 vRaceN, vRaceTo, vRaceOwn; varying vec2 vRaceHem;';
// the light of a banner or a glowing tube: always as bright as before, whatever the hour
function lively(m, { beam = false } = {}) {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 hem; ${V}`).replace('#include <project_vertex>', `#include <project_vertex>
      vRaceOwn = normal; vRaceN = normalize(mat3(modelMatrix) * normal); vRaceTo = cameraPosition - (modelMatrix * vec4(transformed, 1.0)).xyz; vRaceHem = ${beam ? 'uv' : 'hem'};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${V}`).replace('#include <color_fragment>', beam ? `#include <color_fragment>
      { vec2 n = normalize(vRaceN.xz), e = normalize(vRaceTo.xz); diffuseColor.a *= 1.25 * pow(abs(dot(n, e)), 1.3) * smoothstep(0.0, 0.05, vRaceHem.y); }` : `#include <color_fragment>
      { vec3 n = normalize(vRaceN); float face = abs(dot(n, normalize(vRaceTo)));
        if (vRaceHem.x > 0.5) { vec2 q = vRaceHem - 1.0, w = fwidth(q) + 1e-4; float d = min(q.x, q.y), band = 1.0 - smoothstep(0.07, 0.07 + max(w.x, w.y), d), seam = (1.0 - smoothstep(0.004, 0.004 + max(w.x, w.y), abs(d - 0.07))) * clamp(0.012 / max(w.x, w.y), 0.0, 1.0);
          diffuseColor.rgb *= (0.86 + 0.12 * face + 0.9 * vRaceOwn.y - 0.8 * vRaceOwn.x * sign(vRaceOwn.z)) * (1.0 - 0.13 * band - 0.35 * seam); }
        else diffuseColor.rgb *= 0.66 + 0.40 * face + 0.08 * n.y; }`);
  };
  m.customProgramCacheKey = () => beam ? 'yr-race-beam' : 'yr-race-glow'; m.needsUpdate = true;
}
function checks() {                                              // two by two, 0.7 m each
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 4; i++) { g.fillStyle = (i + (i >> 1)) % 2 ? '#111' : '#fff'; g.fillRect((i & 1) * 64, (i >> 1) * 64, 64, 64); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
let mats = null;
export function gateMaterials(MAT) {
  mats = MAT;
  for (const k of ['next', 'later', 'start', 'finish', 'ringFinish']) lively(MAT[k]); lively(MAT.beam, { beam: true });
  MAT.finish.map.dispose(); MAT.finish.map = checks();
}

// ---- the frame: outer size 0.9 m square, 7 m high, the banner between 5.6 and 7 m
const H = 7, LOW = H - 1.4, S = .24;
function tower(m, x) {
  block(m, x, .3, 0, .9, 1, .9, colour(0xa8a49a, 11), .05, 'y-');                                     // the weight it stands on
  for (const s of [-1, 1]) { block(m, x, .62, s * .452, .34, .1, .03, IRON, .01); block(m, x + s * .452, .62, 0, .03, .1, .34, IRON, .01); }
  block(m, x, .82, 0, .66, .04, .66, IRON, .01, 'y-'); for (const i of [-1, 1]) for (const j of [-1, 1]) { m.lathe(x + i * S, j * S, [[.075, .84], [.075, .87], [.045, .875], [.045, H - .02], [.03, H], [0, H]], 10, STEEL); m.lathe(x + i * .29, j * .29, [[.02, .84], [.02, .865], [0, .87]], 6, STEEL); }
  const bays = 8, up = (H - .15 - .95) / bays;
  for (let b = 0; b <= bays; b++) { const y = .95 + b * up, k = b % 2 ? 1 : -1;
    for (const s of [-1, 1]) { m.tube([[x - S, y, s * S], [x + S, y, s * S]], .02, 6, STEEL); m.tube([[x + s * S, y, -S], [x + s * S, y, S]], .02, 6, STEEL);
      if (b < bays) { m.tube([[x - S * k, y, s * S], [x + S * k, y + up, s * S]], .017, 5, STEEL); m.tube([[x + s * S, y, S * k], [x + s * S, y + up, -S * k]], .017, 5, STEEL); } } }
}
function frame(m, w) {
  for (const s of [-1, 1]) tower(m, s * w / 2);
  const a = w / 2 - S, n = Math.max(2, Math.round(2 * a / 1.4)), step = 2 * a / n;
  for (const y of [LOW, H - .05]) for (const z of [-S, S]) m.tube([[-a, y, z], [a, y, z]], .042, 10, STEEL);
  for (let i = 0; i <= n; i++) { const x = -a + i * step, k = i % 2 ? 1 : -1; for (const y of [LOW, H - .05]) m.tube([[x, y, -S], [x, y, S]], .018, 5, STEEL); for (const z of [-S, S]) { m.tube([[x, LOW, z], [x, H - .05, z]], .018, 5, STEEL); if (i < n) m.tube([[x, k < 0 ? LOW : H - .05, z], [x + step, k < 0 ? H - .05 : LOW, z]], .016, 5, STEEL); } }
  for (let x = -a + .35; x < a - .1; x += .7) for (const s of [-1, 1]) for (const [y, d] of [[LOW, .1], [H - .05, -.1]]) m.tube([[x, y, s * (S + .045)], [x, y + d, s * (S + .062)]], .012, 4, DARK);      // cords
}
// from afar, where a lattice bar is a fraction of a dot: the legs, the four long tubes and the weights
function farFrame(m, w, thin = 1) {
  const a = w / 2 - S; for (const s of [-1, 1]) { block(m, s * w / 2, .3, 0, .9, 1, .9, colour(0xa8a49a, 11), 0, 'y-'); for (const i of [-1, 1]) for (const j of [-1, 1]) m.tube([[s * w / 2 + i * S, .8, j * S], [s * w / 2 + i * S, H, j * S]], .055 * thin, 4, STEEL); }
  for (const y of [LOW, H - .05]) for (const z of [-S, S]) m.tube([[-a, y, z], [a, y, z]], .05 * thin, 4, STEEL);
}
// painted steel in plain light, as the old posts were: hundreds of thin bars must be cheap to colour
let metal = null;
// the close frame; in the shadow picture only its thin far shape is drawn (the first `cast` corners), which lies inside the tubes
const nearFrame = w => { let cast = 0; const g = geometryOf(m => { farFrame(m, w, .7); cast = m.k; frame(m, w); }, { size: 9000 }); g.setDrawRange(cast, Infinity); g.userData.cast = cast; return g; };
// two sheets of cloth, pulled at their cords; u runs 0 … 1 (or in checks) as on the old board
function banner(w, checked, small = false) {
  const a = w / 2 - .47, y0 = LOW + .07, y1 = H - .12, nx = small ? 24 : Math.max(8, Math.round(a * 2 / .117)), ny = small ? 2 : 6, P = [], N = [], U = [], E = [], I = [];
  const deep = (x, t) => { const edge = Math.sin(Math.PI * t); const cord = Math.cos((x + a - .35 + .47) * Math.PI * 2 / .7); return .075 + .03 * edge * Math.sin(x * 1.3 + 2.2 * t) + .018 * edge * Math.sin(x * 3.1 - 3 * t + Math.sin(x)) - .022 * (1 - edge) ** 1.5 * cord; };
  for (const s of [1, -1]) { const base = P.length / 3; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = -a + 2 * a * i / nx, t = j / ny, y = y0 + (y1 - y0) * t, d = deep(x, t), dx = (deep(x + .02, t) - d) / .02, dy = (deep(x, t + .02) - d) / (.02 * (y1 - y0)), l = Math.hypot(dx, dy, 1);
      P.push(x, y, s * (S + d)); N.push(-dx / l, -dy / l, s / l); U.push(checked ? s * x / 1.4 : .5 + s * x / w, checked ? (y - y0) / 1.21 * (1.4 / 1.4) : t); E.push(1 + Math.min(x + a, a - x), 1 + Math.min(y - y0, y1 - y)); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = base + j * (nx + 1) + i, q = p + nx + 1; if (s > 0) I.push(p, p + 1, q + 1, p, q + 1, q); else I.push(p, q + 1, p + 1, p, q, q + 1); } }
  const g = new THREE.BufferGeometry(), set = (n, v, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(v, k)); set('position', P, 3); set('normal', N, 3); set('uv', U, 2); set('hem', E, 2); g.setIndex(I); g.computeBoundingSphere(); return g;
}
// which of the two shapes, by the distance from the car; asked four times a second (racewalls.js)
const live = new Set();
export function gatesNear(at) {
  const reach = quality.tier === 'fine' ? 125 : quality.tier ? 45 : 75;
  for (const a of live) { const p = a.grp.position, far = !!at && Math.hypot(p.x - at.x, p.z - at.z) > (a.far ? reach * .88 : reach); if (far === a.far) continue; a.far = far; [a.stand.geometry, a.bar.geometry] = a.shapes[+far]; }
}
const kept = new Map(), once = (k, make) => { if (!kept.has(k)) kept.set(k, make()); return kept.get(k); };
export function arch(g, kind, MAT) {
  const grp = new THREE.Group(); grp.position.set(g.x, g.y ?? 0, g.z); grp.rotation.y = g.yaw; grp.visible = false;
  if (g.y !== undefined) {
    const bar = new THREE.Mesh(once(`ring ${g.r}`, () => new THREE.TorusGeometry(g.r, Math.max(1.2, g.r * .05), 20, 120)), kind === 'finish' ? MAT.ringFinish : MAT.later);
    grp.add(bar); return { grp, bar, kind, placed: true, ring: true };
  }
  const w = Math.round(g.w * 100) / 100, stand = new THREE.Mesh(once(`frame ${w}`, () => nearFrame(w)), metal ||= new THREE.MeshLambertMaterial({ vertexColors: true }));
  stand.onBeforeShadow = () => { const g = stand.geometry; if (g.userData.cast) g.setDrawRange(0, g.userData.cast); }; stand.onAfterShadow = () => { const g = stand.geometry; if (g.userData.cast) g.setDrawRange(g.userData.cast, Infinity); };
  const bar = new THREE.Mesh(once(`banner ${w} ${kind === 'finish'}`, () => banner(w, kind === 'finish')), kind === 'finish' ? MAT.finish : kind === 'start' ? MAT.start : MAT.later);
  stand.castShadow = true; grp.add(stand, bar);
  const a = { grp, bar, kind, placed: false, stand, shapes: [[stand.geometry, bar.geometry], [once(`far frame ${w}`, () => geometryOf(m => farFrame(m, w))), once(`far banner ${w} ${kind === 'finish'}`, () => banner(w, kind === 'finish', true))]], far: false }; live.add(a); return a;
}

// ---- the line across the road under the start and the finish, painted in squares on the asphalt there. Laid on the
// road's own height corner by corner, 3 cm up (road paint is at 2).
const WHITE = colour(0xe9e7df, PAINT), BLACK = colour(0x1d1f21, PAINT); let paint = null;
const linePaint = () => paint ||= raceMaterial(.55, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
export function line(a, g, world) {
  if (a.ring || a.kind === 'cp') return;
  const c = Math.cos(g.yaw), s = Math.sin(g.yaw), at = (x, z) => [g.x + x * c + z * s, g.z + z * c - x * s], Y0 = a.grp.position.y, h = (x, z) => world.heightAt(...at(x, z)) - Y0 + .03, n = Math.floor((g.w - 1) / .5);
  const geo = geometryOf(m => { for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) { const x = (i - n / 2) * .5, z = (j - 1.5) * .5, q = at(x + .25, z + .25); if (world.surfaceAt(...q) !== 3) continue;
    m.quad([x, h(x, z), z], [x + .5, h(x + .5, z), z], [x + .5, h(x + .5, z + .5), z + .5], [x, h(x, z + .5), z + .5], (i + j) % 2 ? WHITE : BLACK, [0, 1, 0]); } });
  if (!geo.index.count) return geo.dispose();
  const mesh = new THREE.Mesh(geo, linePaint()); mesh.name = 'race-line'; mesh.receiveShadow = true; a.grp.add(mesh); a.line = mesh;
}
// one mesh for each material of a gate (look/race.js warm)
export function samples() {
  const a = arch({ x: 0, z: 0, yaw: 0, w: 16 }, 'start', mats), plate = new THREE.Mesh(a.stand.geometry, linePaint()); live.delete(a); plate.receiveShadow = true; a.grp.removeFromParent();
  return [a.grp, plate, ...['next', 'later', 'finish', 'ringFinish', 'beam'].map(k => new THREE.Mesh(a.bar.geometry, mats[k]))];
}
export const gone = a => { live.delete(a); a.line?.geometry.dispose(); };

// ---- light
export const beamGeometry = high => new THREE.CylinderGeometry(2.2, 2.2, 260, 40, 1, true).translate(0, 130 + high, 0);
// the start rings: a round glowing tube on the ground and the soft wall over it
export function marker(R, wall) {
  const tube = new THREE.TorusGeometry(R - .2, .13, 12, 96).rotateX(-Math.PI / 2), g = new THREE.CylinderGeometry(R - .2, R - .2, wall, 96, 6, true).translate(0, wall / 2, 0), p = g.attributes.position, col = [];
  for (let i = 0; i < p.count; i++) { const k = (1 - p.getY(i) / wall) ** 1.6; col.push(k, k, k); } g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return { ring: tube, wall: g };
}
export const markerMaterials = ring => lively(ring);
