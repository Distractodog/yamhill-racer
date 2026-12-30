// What a fast wheel looks like: a picture of THIS wheel, worked out once from its own triangles and colours (hub, spokes,
// dark gaps, lip) as seen square on, unrolled into angle × radius, and smeared round by several widths. effects.js lays it
// over the turning wheel at the depth of its spokes, turned with it: sharp it is the wheel itself, then the spokes smear
// into each other as the wheel speeds up, so the light and colour stay the same all the way. See-through wheels stay
// see-through (their own spokes are not drawn while the smeared ones are). Colours are linear.
import * as THREE from 'three';
import { soilGLSL } from './models/dirt.js';

const NA = 128, NR = 24, FINE = 4, TAU = Math.PI * 2, REACH = .9;         // angles, radii, finer angles while measuring, part of the wheel looked at
const SMEAR = [0, 6, 14, 30, 72, 180].map(d => d / 360), LEVELS = SMEAR.length, H = NR * LEVELS, SLOTS = 24;   // half widths (turns); the last = all round
const BYTES = NA * H * 4, RINGS = NR, GAP = .04, SEGMENTS = 24;
const layers = () => { const t = new THREE.DataArrayTexture(new Uint8Array(BYTES * SLOTS), NA, H, SLOTS); t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
let paintTex = null, shapeTex = null; const slots = Array(SLOTS).fill(null), pictures = new Map();
const COS = Float64Array.from({ length: NA * FINE }, (_, i) => Math.cos((i + .5) / NA / FINE * TAU)), SIN = COS.map((_, i) => Math.sin((i + .5) / NA / FINE * TAU));
const clamp8 = x => x <= 0 ? 0 : x >= 1 ? 255 : Math.round(x * 255);

// the triangles that turn, in the wheel's own frame: near detail only; `rim` = painted in the Garage's wheel colour
function parts(g) {
  const out = [], paint = g.rimColor || g.spin.children[1]?.material?.color;
  const walk = (o, m) => {
    if (o.isLOD) { const near = o.levels[0]?.object; if (near) { near.updateMatrix(); walk(near, m.clone().multiply(near.matrix)); } return; }
    if (o.isMesh && o.geometry?.attributes.position && o.material?.color && !o.material.transparent) out.push({ o, m });
    for (const c of o.children) if (c.visible || c.isLOD) { c.updateMatrix(); walk(c, m.clone().multiply(c.matrix)); }
  };
  walk(g.spin, new THREE.Matrix4());
  return out.map(({ o, m }) => {
    const pos = o.geometry.attributes.position, colour = o.material.vertexColors ? o.geometry.attributes.color : null, index = o.geometry.index, c = o.material.color;
    const n = index ? index.count : pos.count, p = new Float32Array(n * 3), col = new Float32Array(n), rgb = new Float32Array(n), v = new THREE.Vector3();
    const role = o.material.userData.cosmeticRole === 'wheels' || !g.rimColor && o === g.spin.children[1] || !!g.rimColor && c === g.rimColor, near = (r, q, b) => paint && Math.abs(r - paint.r) + Math.abs(q - paint.g) + Math.abs(b - paint.b) < 1e-4;
    for (let i = 0; i < n; i++) {
      const k = index ? index.getX(i) : i; v.fromBufferAttribute(pos, k).applyMatrix4(m).toArray(p, i * 3);
      if (i % 3) continue;
      const r = c.r * (colour ? colour.getX(k) : 1), q = c.g * (colour ? colour.getY(k) : 1), b = c.b * (colour ? colour.getZ(k) : 1);
      col[i] = role || colour && near(r, q, b) ? 1 : 0; rgb[i] = r; rgb[i + 1] = q; rgb[i + 2] = b;
    }
    return { o, p, col, rgb };
  });
}
// look at them from side s (±1) along the axle: for each radius and angle the outermost face. Seen from outside with y up,
// angles run from y to s·z, so both sides of the car use the same picture.
function look(list, s, R) {
  const N = NA * FINE, cells = N * NR, depth = new Float32Array(cells).fill(-1e9), spoke = new Uint8Array(cells), c = new Float32Array(cells * 6);     // fixed r g b, rim share, normal out, normal along the radius
  for (const { p, col, rgb, go } of list) for (let t = 0; t < p.length; t += 9) {
    const ay = p[t + 1], az = s * p[t + 2], by = p[t + 4], bz = s * p[t + 5], cy = p[t + 7], cz = s * p[t + 8], ax = s * p[t], bx = s * p[t + 3], cx = s * p[t + 6];
    const area = (by - ay) * (cz - az) - (bz - az) * (cy - ay); if (area <= 1e-9) continue;                       // edge on, or its back
    const nx = area, ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), nl = Math.hypot(nx, ny, nz);
    const edge = (y0, z0, y1, z1) => { const dy = y1 - y0, dz = z1 - z0, k = Math.max(0, Math.min(1, -(y0 * dy + z0 * dz) / (dy * dy + dz * dz || 1))); return Math.hypot(y0 + dy * k, z0 + dz * k); };
    const w0 = (by * cz - bz * cy) / area, w1 = (cy * az - cz * ay) / area, w2 = (ay * bz - az * by) / area, inside = w0 >= 0 && w1 >= 0 && w2 >= 0;
    const r0 = inside ? 0 : Math.min(edge(ay, az, by, bz), edge(by, bz, cy, cz), edge(cy, cz, ay, az)), r1 = Math.max(Math.hypot(ay, az), Math.hypot(by, bz), Math.hypot(cy, cz));
    let from = 0, to = N - 1;                                        // (all the way round when the hub's middle is in it or on its edge)
    if (r0 > 1e-4) { const a0 = Math.atan2(az, ay), turn = (y, z) => { const d = Math.atan2(z, y) - a0; return d - TAU * Math.round(d / TAU); }, d1 = turn(by, bz), d2 = turn(cy, cz); from = Math.floor((a0 + Math.min(0, d1, d2)) / TAU * N) - 1; to = Math.min(from + N - 1, Math.ceil((a0 + Math.max(0, d1, d2)) / TAU * N) + 1); }
    for (let j = Math.max(0, Math.floor(r0 / R * NR - .5)); j < NR && (j + .5) / NR * R <= r1; j++) for (let i = from; i <= to; i++) {
      const r = (j + .5) / NR * R, turn = (i % N + N) % N, y = r * COS[turn], z = r * SIN[turn];
      const u = ((by - y) * (cz - z) - (bz - z) * (cy - y)) / area, v = ((cy - y) * (az - z) - (cz - z) * (ay - y)) / area, w = 1 - u - v; if (u < 0 || v < 0 || w < 0) continue;
      const k = j * N + turn, d = u * ax + v * bx + w * cx; if (d <= depth[k]) continue;
      depth[k] = d; spoke[k] = go ? go[t / 9] : 0; const q = k * 6, i0 = t / 3, rim = col[i0];
      c[q] = rim ? 0 : rgb[i0]; c[q + 1] = rim ? 0 : rgb[i0 + 1]; c[q + 2] = rim ? 0 : rgb[i0 + 2]; c[q + 3] = rim; c[q + 4] = nx / nl; c[q + 5] = (ny * COS[turn] + nz * SIN[turn]) / nl;
    }
  }
  // what lies well behind the spokes (the dark inside of a dished wheel) is a gap: the wheel shows it itself, and a brake that stands still in it
  let backed = 0;
  for (let j = 0; j < NR; j++) { let top = -1e9; for (let i = 0; i < N; i++) top = Math.max(top, depth[j * N + i]); for (let i = 0, k = j * N; i < N; i++, k++) if (depth[k] > -1e8 && depth[k] < top - GAP && !spoke[k]) { backed++; depth[k] = -1e9; c.fill(0, k * 6, k * 6 + 6); } }
  const cover = Array.from({ length: NR }, (_, j) => { let n = 0; for (let i = 0; i < N; i++) if (depth[j * N + i] > -1e8) n++; return n / N; });
  return { N, depth, c, cover, backed: backed / cells };
}
// does the picture change on the way round at radius j? (what doesn't needs no smearing: the wheel itself shows it)
function uneven({ N, depth, c }, j) {
  for (let q = 0; q < 4; q++) { let lo = 9, hi = -9; for (let i = 0; i < N; i++) { const v = c[(j * N + i) * 6 + q]; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo > .015) return true; }
  let n = 0; for (let i = 0; i < N; i++) if (depth[j * N + i] > -1e8) n++; return n > 0 && n < N;
}
function picture(list, s, r) {
  // out to the last band that really changes (a single uneven radius is only the corners of a round part)
  let R = r * REACH, seen = look(list, s, R), last = -1, run = 0; for (let j = 0; j < NR; j++) { run = uneven(seen, j) ? run + 1 : 0; if (run > 1) last = j; }
  if (last < 0) return null;
  R = Math.min(R, (last + 1.5) / NR * R); seen = look(list, s, R);
  const { N, depth, c, cover, backed } = seen, ch = 7, base = new Float32Array(NA * NR * ch), deep = new Float32Array(NR).fill(-1e9);     // fixed rgb, rim, cover, normal ×2
  for (let j = 0; j < NR; j++) {
    let n0 = 0, n1 = 0, n = 0; for (let i = 0; i < N; i++) { const k = j * N + i; if (depth[k] < -1e8) continue; n0 += c[k * 6 + 4]; n1 += c[k * 6 + 5]; n++; if (depth[k] > deep[j]) deep[j] = depth[k]; }
    n0 = n ? n0 / n : 1; n1 = n ? n1 / n : 0;
    for (let i = 0; i < N; i++) { const k = j * N + i, o = (j * NA + (i / FINE | 0)) * ch, on = depth[k] > -1e8; for (let q = 0; q < 4; q++) base[o + q] += c[k * 6 + q] / FINE; base[o + 4] += on / FINE; base[o + 5] += (on ? c[k * 6 + 4] : n0) / FINE; base[o + 6] += (on ? c[k * 6 + 5] : n1) / FINE; }
  }
  // a hairline dip where two parts of a spoke meet would spin into a dark ring: filled from both sides
  const light = Array.from({ length: NR }, (_, j) => { let v = 0; for (let i = 0; i < NA; i++) { const o = (j * NA + i) * ch; v += base[o] + base[o + 1] + base[o + 2] + base[o + 3]; } return v; });
  for (const w of [1, 2]) for (let j = 1; j + w < NR; j++) {
    const a = j - 1, b = j + w; if (Math.max(...light.slice(j, b)) > .93 * Math.min(light[a], light[b])) continue;
    for (let q = j; q < b; q++) { const t = (q - a) / (b - a); light[q] = light[a] + (light[b] - light[a]) * t; for (let i = 0; i < NA * ch; i++) base[q * NA * ch + i] = base[a * NA * ch + i] * (1 - t) + base[b * NA * ch + i] * t; }
  }
  // the surface it is drawn on: as far out as anything near that radius, so no spoke comes through it
  const out = Array.from(deep, (_, j) => Math.max(...deep.slice(Math.max(0, j - 1), j + 2))), any = Math.max(...out.filter(d => d > -1e8)), open = cover.filter(k => k > .01 && k < .98).length >= NR * .15;
  let key = R.toFixed(4); { let h = 2166136261; for (const v of base) h = Math.imul(h ^ Math.round(v * 255), 16777619); for (const v of out) h = Math.imul(h ^ Math.round(v * 1000), 16777619); key += h; }
  const known = pictures.get(key); if (known) return known;
  const paint = new Uint8Array(BYTES), shape = new Uint8Array(BYTES), ring = new Float32Array(NA), sum = new Float64Array(NA * 3 + 1);
  for (let l = 0; l < LEVELS; l++) for (let j = 0; j < NR; j++) {
    const row = (l * NR + j) * NA * 4, d = (out[j] > -1e8 ? out[j] : any) / R, x = Math.min(255, Math.ceil((d + .5) / 2 * 255));
    for (let q = 0; q < ch; q++) {
      for (let i = 0; i < NA; i++) ring[i] = base[(j * NA + i) * ch + q];
      if (l === LEVELS - 1) ring.fill(ring.reduce((m, v) => m + v, 0) / NA);
      else if (l) for (let pass = 0; pass < 2; pass++) {                 // twice a box: a soft, even smear
        const half = SMEAR[l] * NA / 2; for (let i = 0; i < NA * 3; i++) sum[i + 1] = sum[i] + ring[i % NA];
        const at = t => { const k = Math.floor(t); return sum[k] + (sum[k + 1] - sum[k]) * (t - k); };
        for (let i = 0; i < NA; i++) ring[i] = (at(NA + i + .5 + half) - at(NA + i + .5 - half)) / (2 * half);
      }
      for (let i = 0; i < NA; i++) { const o = row + i * 4, v = ring[i]; if (q < 3) paint[o + q] = clamp8(Math.sqrt(v)); else if (q === 3) shape[o] = clamp8(v); else if (q === 4) paint[o + 3] = clamp8(v); else shape[o + q - 4] = clamp8(v * .5 + .5); }
    }
    for (let i = 0; i < NA; i++) shape[row + i * 4 + 3] = x;
  }
  const pic = { key, R, open, dark: backed > .1 ? 1 : 0, paint, shape, cover, slot: -1, used: 0 }; pictures.set(key, pic); if (pictures.size > SLOTS * 2) pictures.delete(pictures.keys().next().value);
  return pic;
}
// put a picture where the shader finds it; -1: no room among those in use
export function slotOf(pic, now = performance.now()) {
  if (slots[pic.slot] !== pic) {
    let best = -1; for (let i = 0; i < SLOTS; i++) if (!slots[i]) { best = i; break; } else if (now - slots[i].used > 500 && (best < 0 || slots[i].used < slots[best].used)) best = i;
    if (best < 0) return -1;
    slots[best] = pic; pic.slot = best;
    for (const [t, d] of [[paintTex, pic.paint], [shapeTex, pic.shape]]) { t.image.data.set(d, best * BYTES); t.addLayerUpdate(best); t.needsUpdate = true; }
  }
  pic.used = now; return pic.slot;
}

// ---- one wheel of a model
const WHEELS = new WeakMap();
const state = g => { let n = 0; for (const o of g.spin.children) n = n * 3 + (o.visible ? 1 + o.scale.y : 0); return n + g.spin.children.length * .001 + (g.look || 0) * 1e-6; };       // the Garage's wheel styles show and size a hub
// { sides: [right, left] pictures (null: nothing to smear), hide(on) } — made on first use, again when the wheel style changes
export function wheelLook(g, only = false) {                               // only: what there is, make nothing
  let w = WHEELS.get(g); const now = state(g); if (w?.state === now) return w; if (only) return null;
  w?.hide(false);
  const list = parts(g), spokes = [], reach = g.r * REACH;
  // spokes: triangles that reach across radii their own part leaves open
  for (const part of list) {
    const views = [-1, 1].map(s => look([part], s, reach).cover), n = part.p.length / 9; part.go = new Uint8Array(n);
    for (let t = 0; t < n; t++) {
      let lo = 9, hi = 0; for (let k = 0; k < 3; k++) { const r = Math.hypot(part.p[t * 9 + k * 3 + 1], part.p[t * 9 + k * 3 + 2]); lo = Math.min(lo, r); hi = Math.max(hi, r); }
      if (hi - lo < g.r * .1 || lo > reach) continue;
      const a = Math.floor(lo / reach * NR), b = Math.min(NR - 1, Math.floor(hi / reach * NR)); let open = 0; for (let j = a; j <= b; j++) if (views.some(v => v[j] > 0 && v[j] < .8)) open++;
      part.go[t] = open >= (b - a + 1) * .4 ? 1 : 0;
    }
    if (!part.go.includes(1)) continue;                                    // with their ends: the rest of a piece that is mostly spoke
    const at = new Map(), up = Int32Array.from({ length: n }, (_, t) => t), root = t => { while (up[t] !== t) t = up[t] = up[up[t]]; return t; }, size = new Map();
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const o = t * 9 + k * 3, id = `${Math.round(part.p[o] * 5e3)},${Math.round(part.p[o + 1] * 5e3)},${Math.round(part.p[o + 2] * 5e3)}`; if (at.has(id)) up[root(t)] = root(at.get(id)); else at.set(id, t); }
    for (let t = 0; t < n; t++) { const k = size.get(root(t)) || [0, 0]; k[0]++; k[1] += part.go[t]; size.set(root(t), k); }
    for (let t = 0; t < n; t++) { const [all, go] = size.get(root(t)); if (go >= all * .4) part.go[t] = 1; }
  }
  const sides = [-1, 1].map(s => picture(list, s, g.r));
  // on wheels one can see into they go last in the draw order, so they can be left out
  if (sides.some(p => p?.open)) for (const { o, go } of list) {
    const all = [...go.keys()], last = all.filter(t => go[t]); if (!last.length) continue;
    const geo = o.geometry, old = geo.index, stay = all.length - last.length; geo.setIndex([...all.filter(t => !go[t]), ...last].flatMap(t => [0, 1, 2].map(k => old ? old.getX(t * 3 + k) : t * 3 + k))); spokes.push([geo, stay * 3]);
  }
  let hidden = false;
  w = { state: now, sides, spokes, hide(on) { if (on === hidden) return; hidden = on; for (const [geo, stay] of spokes) geo.setDrawRange(0, on ? stay : Infinity); } };
  WHEELS.set(g, w); return w;
}

// ---- drawing them: one instanced draw for all wheels, lit like the wheels themselves
export function wheelDiscs(cap) {
  paintTex ||= layers(); shapeTex ||= layers();
  const p = [], index = [], at = (i, j) => i ? 1 + (i - 1) * SEGMENTS + j % SEGMENTS : 0; p.push(0, 0, 0);
  for (let i = 1; i <= RINGS; i++) for (let j = 0; j < SEGMENTS; j++) { const a = j / SEGMENTS * TAU, r = i / RINGS; p.push(0, r * Math.cos(a), r * Math.sin(a)); }
  for (let j = 0; j < SEGMENTS; j++) { index.push(0, at(1, j), at(1, j + 1)); for (let i = 1; i < RINGS; i++) index.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 ? 0 : 1), 3)); g.setIndex(index);
  const own = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const alpha = own('aAlpha', 1), color = own('aColor', 3), wheel = own('aWheel', 4), soil = own('aSoil', 4);      // aWheel: slot, turned (turns), smear (level), side × radius; aSoil: dirt, dark gaps
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = shader => {
    shader.uniforms.wheelPaint = { value: paintTex }; shader.uniforms.wheelShape = { value: shapeTex };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray wheelShape;
attribute float aAlpha; attribute vec3 aColor; attribute vec4 aSoil, aWheel;
varying vec3 vAt, vRim, vOut, vY, vZ; varying vec4 vDirt; varying float vA; flat varying vec4 vWheel;`)
      .replace('#include <begin_vertex>', `float ring = length(position.yz);
float deep = texelFetch(wheelShape, ivec3(0, int(min(ring * ${NR}., ${NR - 1}.)), int(aWheel.x + .5)), 0).a * 2. - .5;
vec3 transformed = vec3(deep + .003 / abs(aWheel.w), position.yz);
vAt = vec3(deep, position.yz); vA = aAlpha; vRim = aColor; vDirt = aSoil; vWheel = aWheel;
{ mat3 turn = mat3(modelViewMatrix) * mat3(instanceMatrix); vOut = normalize(turn[0]); vY = normalize(turn[1]); vZ = normalize(turn[2]); }`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray wheelPaint, wheelShape; varying vec3 vAt, vRim, vOut, vY, vZ; varying vec4 vDirt; varying float vA; flat varying vec4 vWheel;
${soilGLSL.noise}`)
      .replace('#include <color_fragment>', `float ring = length(vAt.yz), angle = atan(vAt.z, vAt.y), level = min(floor(vWheel.z), ${LEVELS - 2}.), row = clamp(ring * ${NR}., .5, ${NR - .5});
vec3 at0 = vec3(angle / ${TAU.toFixed(6)} - vWheel.y, (level * ${NR}. + row) / ${H}., vWheel.x), at1 = at0 + vec3(0., ${NR}. / ${H}., 0.);
vec4 p0 = textureLod(wheelPaint, at0, 0.), p1 = textureLod(wheelPaint, at1, 0.); p0.rgb *= p0.rgb; p1.rgb *= p1.rgb;
vec4 wPaint = mix(p0, p1, vWheel.z - level), wShape = mix(textureLod(wheelShape, at0, 0.), textureLod(wheelShape, at1, 0.), vWheel.z - level);
if (wPaint.a * vA < .004) discard;
// the screen mixes see-through colours in its own (gamma) values: over a dark inside that would come out darker than the spokes' true share of light
float share = vDirt.w > .5 ? pow(wPaint.a, .55) : wPaint.a;
diffuseColor = vec4((wPaint.rgb + vRim * wShape.r) / max(wPaint.a, .004), share * vA);
if (vDirt.x + vDirt.y + vDirt.z > .004) {                                  // the wheel's own dirt (models/dirt.js), smeared as well
  float a = angle - vWheel.y * ${TAU.toFixed(6)}, k = clamp(vWheel.z / 3., 0., 1.); vec3 p = vec3(vAt.x, ring * cos(a), ring * sin(a) * sign(vWheel.w)) * abs(vWheel.w); p.x *= sign(vWheel.w);
  ${soilGLSL.wheel('vDirt', 'mix(soilNoise(p * 5.), .5, k)', 'mix(soilNoise(p * 19.), .5, k)', 'k * .16')}
}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
normal = normalize(vOut * (wShape.g * 2. - 1.) + (vY * cos(angle) + vZ * sin(angle)) * (wShape.b * 2. - 1.) + vOut * 1e-3);`);
  };
  m.customProgramCacheKey = () => 'wheel-blur';
  const mesh = new THREE.InstancedMesh(g, m, cap); mesh.name = 'wheel-blur'; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0; mesh.frustumCulled = false; mesh.visible = false;
  return { mesh, alpha, color, wheel, soil };
}
// smear half width (turns) → which two of the ready-made widths, as one number
export function smearLevel(h) { let i = 0; while (i < LEVELS - 2 && h > SMEAR[i + 1]) i++; return Math.min(LEVELS - 1, i + (h - SMEAR[i]) / (SMEAR[i + 1] - SMEAR[i])); }
