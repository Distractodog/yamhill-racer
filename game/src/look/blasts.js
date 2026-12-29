// Sparks, flashes, tracers, explosions and what they leave, for the detailed look (drivingfx.js, weapons.js). Everything is a
// fixed pool; the smoke and fire of an explosion are puffs in effects.js's ring, which the graphics chip moves by itself.
import * as THREE from '../../vendor/three/three.module.js';
import { fxHost, light, times2 } from './fxlight.js';
import { sprites } from './sprites.js';

const HOT = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
// a line of light from a to b (view space), w wide and never thinner than about a pixel
const LINE = `vec4 lineAt(vec3 a, vec3 b, float w, vec2 q, out float share) { vec2 d = b.xy / max(-b.z, 0.1) - a.xy / max(-a.z, 0.1); float l = length(d); vec2 on = l > 1e-5 ? d / l : vec2(0.0, 1.0); vec3 c = mix(a, b, q.y * 0.5 + 0.5); float wide = max(w, -c.z * 0.0011); share = w / wide; c.xy += vec2(on.y, -on.x) * q.x * wide + on * q.y * wide; return projectionMatrix * vec4(c, 1.0); }`;

// ---- sparks: a glowing thread along the way each one flies, from white over orange to red
let made = {};
const sparkMaterial = () => made.spark ||= new THREE.ShaderMaterial({ ...HOT, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: `attribute vec3 sPos, sVel; attribute float sAlpha, sSize; varying vec2 vQ; varying vec3 vC; ${LINE}
void main() { if (sAlpha <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } float share, heat = sAlpha / 0.65; vec3 b = (viewMatrix * vec4(sPos, 1.0)).xyz, a = (viewMatrix * vec4(sPos - sVel * 0.030, 1.0)).xyz;
  gl_Position = lineAt(a, b, sSize * 0.95, position.xy, share); if (b.z > -0.4 || a.z > -0.4) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vQ = position.xy; vC = mix(vec3(0.9, 0.16, 0.02), mix(vec3(1.0, 0.55, 0.14), vec3(1.0, 0.92, 0.70), smoothstep(0.6, 1.0, heat)), smoothstep(0.1, 0.6, heat)) * smoothstep(0.0, 0.25, heat) * (0.35 + 0.65 * share); }`,
  fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main() { float x = abs(vQ.x), y = vQ.y * 0.5 + 0.5, core = 1.0 - smoothstep(0.08, 0.26, x), glow = (1.0 - x) * (1.0 - x) * (1.0 - x); float long_ = smoothstep(0.0, 0.8, y) * (1.0 - smoothstep(0.88, 1.0, y)); gl_FragColor = vec4((vC * glow * 0.7 + (vC * 0.75 + 0.25 * vC.r) * core) * long_, long_ * min(1.0, core + glow * 0.6) * min(1.0, vC.r * 1.3)); }' });      // it covers what is behind it, so it also shows in daylight
const vapourMaterial = () => made.vapour ||= new THREE.ShaderMaterial({ uniforms: light, transparent: true, depthWrite: false, vertexShader: `attribute vec3 sFrom, sTo; attribute float sAlpha; uniform vec3 fxSun, fxSky; varying vec2 vQ; varying vec4 vC; ${LINE}
void main() { if (sAlpha <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } float share, age = 1.0 - sAlpha / 0.32; vec3 a = (viewMatrix * vec4(sFrom, 1.0)).xyz, b = (viewMatrix * vec4(sTo, 1.0)).xyz; gl_Position = lineAt(a, b, 0.07 + 0.30 * age, position.xy, share); if (a.z > -0.4 || b.z > -0.4) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vQ = position.xy; vC = vec4(vec3(0.88, 0.93, 1.0) * (fxSky + fxSun * 0.55), sAlpha * 1.5 * (0.3 + 0.7 * share)); }`,
  fragmentShader: `varying vec2 vQ; varying vec4 vC; void main() { float x = 1.0 - vQ.x * vQ.x; gl_FragColor = vec4(vC.rgb, vC.a * x * x);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
export function drivingPools(scene, d) {
  const at = (g, name, array, n, stride = 0, off = 0) => { if (!stride) { const a = new THREE.InstancedBufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; } const b = stride.isInterleavedBuffer ? stride : null; g.setAttribute(name, new THREE.InterleavedBufferAttribute(b, n, off)); return b; };
  const s = quad(), sent = [at(s, 'sPos', d.pos, 3), at(s, 'sVel', d.vel, 3), at(s, 'sAlpha', d.alpha, 1), at(s, 'sSize', d.size, 1)]; s.instanceCount = d.life.length;
  const v = quad(), ends = new THREE.InstancedInterleavedBuffer(d.trailPos, 6).setUsage(THREE.DynamicDrawUsage), faint = new THREE.InstancedInterleavedBuffer(d.trailA, 2).setUsage(THREE.DynamicDrawUsage); at(v, 'sFrom', null, 3, ends, 0); at(v, 'sTo', null, 3, ends, 3); at(v, 'sAlpha', null, 1, faint, 0); v.instanceCount = d.trailLife.length;
  const points = new THREE.Mesh(s, sparkMaterial()), trails = new THREE.Mesh(v, vapourMaterial()); for (const m of [points, trails]) { m.frustumCulled = m.visible = false; m.renderOrder = 4; scene.add(m); }
  if (!fxHost.driving) fxHost.driving = d;
  const alive = l => { for (let i = 0; i < l.length; i++) if (l[i] > 0) return true; return false; };
  return { points, trails, send() { if (points.visible = alive(d.life)) for (const a of sent) a.needsUpdate = true; if (trails.visible = alive(d.trailLife)) ends.needsUpdate = faint.needsUpdate = true; } };
}
const chip = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: .1, flat: .4, ax: 0, ay: 0, wx: 0, wy: 0, drag: .5, r: 0, g: 0, b: 0, ground: 0 }, white = new THREE.Color('#ffd9a0'), rnd = Math.random;
const GLASS = [-.55, -.66, -.64], BLACK = [.018, .019, .021], METAL = [.30, .31, .33], LAMP = [-.75, -.05, -.03];
function toss(kind, p, vel, ground, big, up, out) {
  const e = fxHost.effects; if (!e) return; const s = .8 + rnd() * .4;
  chip.x = p.x + (rnd() - .5) * 1.2; chip.y = Math.max(ground + .15, p.y + (rnd() - .3) * .5); chip.z = p.z + (rnd() - .5) * 1.2; chip.ground = ground; chip.vx = vel.x * .35 + (rnd() - .5) * out; chip.vy = up * (.35 + rnd()); chip.vz = vel.z * .35 + (rnd() - .5) * out;
  chip.size = big * (.5 + rnd()); chip.flat = kind[0] < 0 ? .4 : .24 + rnd() * .4; chip.life = 1.1 + rnd() * .7; chip.ax = rnd() * 6.28; chip.ay = rnd() * 6.28; chip.wx = (rnd() - .5) * 34; chip.wy = (rnd() - .5) * 34; chip.r = kind[0] * s; chip.g = kind[1] * s; chip.b = kind[2] * s; e.chips.spawn(chip, e.time);
}
// the colour a car wears: the strongest one among a few hundred points of its biggest painted piece
function paintOf(car) {
  let body = null; car.mesh?.traverse(o => { const c = o.isMesh && o.geometry?.attributes.color; if (c && c.count > (body?.count || 0)) body = c; }); if (!body) return null;
  const seen = new Map(); let best = null;
  for (let i = 0, step = Math.max(1, Math.floor(body.count / 300)); i < body.count; i += step) { const c = [body.getX(i), body.getY(i), body.getZ(i)], k = c.map(v => Math.round(v * 12)).join(), e = seen.get(k) || { n: 0, c }; e.n += .15 + Math.max(...c) - Math.min(...c); seen.set(k, e); if (!best || e.n > best.n) best = e; }
  return best.c.map(v => Math.max(.004, v));
}
// a hit that throws sparks in drivingfx.js: more of them, and from a hard one glass and small broken parts
export function crash(driving, car) {
  const more = Math.min(26, Math.ceil(car.hit * 1.6)), p = driving.p; for (let n = 0; n < more; n++) driving.emit(p, car.vel, white, .045 + rnd() * .04, .18 + rnd() * .32, 14, 9);
  if (car.hit < 9 || car.kind === 'jet') return;
  const y = car.world?.heightAt?.(p.x, p.z, p.y); if (!Number.isFinite(y)) return;
  const hard = Math.min(1, (car.hit - 9) / 25), own = paintOf(car) || METAL;
  if (car.kind === 'car') for (let n = 0; n < 10 + 16 * hard; n++) toss(n % 9 ? GLASS : LAMP, p, car.vel, y, .034, 5, 8);
  for (let n = 0; n < 5 + 9 * hard; n++) { const c = n % 3 ? own : BLACK; toss([c[0], -c[1], c[2]], p, car.vel, y, .10, 5, 7); }
}

// ---- weapons.js: the same meshes it moves about, but lights instead of solid shapes
const glowMaterial = (soft) => made['glow' + soft] ||= new THREE.ShaderMaterial({ ...HOT, uniforms: { uTex: { value: sprites() } }, vertexShader: `varying vec2 vQ; varying vec3 vC; varying float vTurn;
void main() { vec4 c = viewMatrix * instanceMatrix[3]; float size = length(instanceMatrix[0].xyz) * ${soft ? '2.2' : '1.9'}; size = min(size, -c.z * 0.55); vQ = position.xy; vTurn = fract(dot(instanceMatrix[3].xz, vec2(0.731, 0.417))) * 6.28;
  #ifdef USE_INSTANCING_COLOR
    vC = instanceColor;
  #else
    vC = vec3(1.0, 0.62, 0.25);
  #endif
  gl_Position = c.z > -0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * (c + vec4(position.xy * size, 0.0, 0.0)); }`,
  fragmentShader: soft ? 'varying vec2 vQ; varying vec3 vC; varying float vTurn; void main() { float r = length(vQ), g = max(0.0, 1.0 - r); gl_FragColor = vec4(vC * (g * g * g * 0.75) + vec3(1.0, 0.95, 0.85) * (1.0 - smoothstep(0.05, 0.22, r)), 1.0); }'
    : 'varying vec2 vQ; varying vec3 vC; varying float vTurn; void main() { float r = length(vQ), a = atan(vQ.y, vQ.x) + vTurn, rays = 0.62 + 0.23 * sin(a * 5.0) + 0.15 * sin(a * 11.0 + 1.3), g = max(0.0, 1.0 - r / rays); float h = max(0.0, 1.0 - r); gl_FragColor = vec4(vC * (g * 1.4 + h * h * h * 0.8) + vec3(1.0, 0.93, 0.75) * smoothstep(0.35, 0.8, g), 1.0); }' });
const pool = (geo, material, count) => new THREE.InstancedMesh(geo, material, count), plane = () => new THREE.PlaneGeometry(2, 2);
const tracerMaterial = () => made.tracer ||= new THREE.ShaderMaterial({ ...HOT, vertexShader: `varying vec2 vQ; varying float vShare; ${LINE} void main() { vec3 at = instanceMatrix[3].xyz, on = instanceMatrix[2].xyz * 5.0; vec3 a = (viewMatrix * vec4(at - on, 1.0)).xyz, b = (viewMatrix * vec4(at + on, 1.0)).xyz; gl_Position = lineAt(a, b, 0.17, position.xy, vShare); if (a.z > -0.4 || b.z > -0.4) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vQ = position.xy; }`,
  fragmentShader: 'varying vec2 vQ; varying float vShare; void main() { float x = abs(vQ.x), y = vQ.y * 0.5 + 0.5; gl_FragColor = vec4((vec3(1.0, 0.50, 0.14) * pow(1.0 - x, 2.5) * 0.8 + vec3(1.0, 0.9, 0.62) * (1.0 - smoothstep(0.1, 0.32, x))) * smoothstep(0.0, 0.9, y) * (1.0 - smoothstep(0.96, 1.0, y)) * (0.45 + 0.55 * vShare), 1.0); }' });
function missileShape() {
  const list = [], paint = (g, r, gr, b) => { g = g.index ? g.toNonIndexed() : g; const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) c.set([r, gr, b], i); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); list.push(g); };
  const lathe = pts => new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), 18).rotateX(Math.PI / 2);
  paint(lathe([[.075, -.9], [.09, -.86], [.09, .52]]), .72, .74, .76); paint(lathe([[.091, .30], [.091, .36]]), .62, .42, .05); paint(lathe([[.09, .52], [.082, .66], [.06, .79], [.03, .87], [0, .9]]), .10, .11, .12); paint(lathe([[0, -.84], [.06, -.86], [.075, -.9]]), .03, .03, .03);
  for (let i = 0; i < 4; i++) for (const [z, l, w] of [[-.72, .26, .20], [.22, .14, .12]]) { const s = new THREE.Shape([[0, -l / 2], [w, -l / 2], [w, -l / 8], [0, l / 2]].map(q => new THREE.Vector2(...q))); paint(new THREE.ExtrudeGeometry(s, { depth: .012, bevelEnabled: false }).translate(.085, 0, -.006).rotateX(Math.PI / 2).translate(0, 0, z).rotateZ(i * Math.PI / 2 + .785), .66, .68, .70); }
  const count = list.reduce((n, g) => n + g.attributes.position.count, 0), out = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(count * 3); let at = 0; for (const g of list) { a.set(g.attributes[k].array, at); at += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, 3)); } return out;
}
export const weaponShapes = {
  tracer: n => pool(plane(), tracerMaterial(), n), flash: n => pool(plane(), glowMaterial(false), n), flare: n => pool(plane(), glowMaterial(true), n),
  missile: n => pool(missileShape(), made.missile ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .35 }), n),
};

// ---- scorched ground: a burnt patch that follows the land, darker than whatever it lies on
const SPOTS = 10, G = 10, SPOT = 5.2;
const scorchMaterial = () => made.scorch ||= new THREE.ShaderMaterial({ ...times2, toneMapped: false, uniforms: { uTex: { value: sprites() }, uTime: { value: 0 }, fogFar: { value: 900 } }, vertexShader: 'attribute vec3 burnt; varying vec3 vB; varying vec2 vQ; varying float vD; void main() { vB = burnt; vQ = uv; vec4 p = viewMatrix * vec4(position, 1.0); vD = -p.z; gl_Position = projectionMatrix * p; }',
  fragmentShader: `uniform sampler2D uTex; uniform float uTime, fogFar; varying vec3 vB; varying vec2 vQ; varying float vD;
void main() { vec2 q = vQ * 2.0 - 1.0; float r = length(q), a = atan(q.y, q.x) + vB.y, n = texture2D(uTex, vec2(0.125, 0.25) + q * 0.055).b, m = texture2D(uTex, vec2(0.375, 0.25) + q.yx * 0.10).b, rays = 0.5 + 0.28 * sin(a * 7.0 + n * 6.0) + 0.22 * sin(a * 17.0 + 2.0);
  float burn = (1.0 - smoothstep(0.12, 0.62 + 0.36 * rays, r + (n - 0.5) * 0.45)) * (1.0 - smoothstep(0.86, 1.0, r)), ash = smoothstep(0.42, 0.10, r + (m - 0.5) * 0.4) * m, k = vB.z * (1.0 - smoothstep(45.0, 150.0, uTime - vB.x)) * (1.0 - smoothstep(fogFar * 0.4, fogFar, vD)); if (k < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(1.0), mix(vec3(0.20, 0.19, 0.185), vec3(0.46, 0.45, 0.44), ash * 0.6), burn * 0.92 * k) * 0.5, 1.0); }` });
export function blasts(scene, effects, world) {
  const V = (G + 1) ** 2, geo = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array(SPOTS * V * 3), 3), uv = new Float32Array(SPOTS * V * 2), burnt = new THREE.BufferAttribute(new Float32Array(SPOTS * V * 3), 3), index = [];
  for (let s = 0; s < SPOTS; s++) for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { const k = s * V + j * (G + 1) + i; uv.set([i / G, j / G], k * 2); if (i < G && j < G) index.push(k, k + G + 1, k + 1, k + 1, k + G + 1, k + G + 2); }
  geo.setAttribute('position', pos); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('burnt', burnt); geo.setIndex(index); const material = scorchMaterial(); material.uniforms.uTime = effects.uTime;
  const mesh = new THREE.Mesh(geo, material); mesh.name = 'scorch'; mesh.frustumCulled = mesh.visible = false; mesh.renderOrder = 1; scene.add(mesh); let spot = 0, until = -1;
  const O = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 1, grow: 1, rot: 0, spin: 0, r: 0, g: 0, b: 0, alpha: 1, ground: 0, drag: 1, lift: 0, kind: 0, birth: 0 }, still = { x: 0, y: 0, z: 0 };
  function scorch(p, y) {
    const s = spot++ % SPOTS, from = s * V, turn = rnd() * 6.28, wide = SPOT * (.85 + rnd() * .3);
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { const k = from + j * (G + 1) + i, x = p.x + (i / G - .5) * 2 * wide, z = p.z + (j / G - .5) * 2 * wide, h = world.heightAt(x, z, y + 2); pos.setXYZ(k, x, (Number.isFinite(h) && Math.abs(h - y) < 4 ? h : y) + .05, z); burnt.setXYZ(k, effects.time, turn, 1); }
    pos.needsUpdate = burnt.needsUpdate = true; mesh.visible = true; until = effects.time + 150;
  }
  const throwPuff = () => effects.puffs.spawn(O, effects.time);
  return {
    // fire that rolls up and cools to smoke, dark smoke behind it, embers, clods, a burnt patch
    big(p) {
      const now = effects.time, y = world.heightAt(p.x, p.z), low = Number.isFinite(y) ? y : p.y, ground = p.y - low < 5; O.ground = p.y - 1;
      // the smoke first: what is thrown later is drawn over it. It climbs, the top wider than the stem
      for (let i = 0; i < 12; i++) { const a = i * 2.4 + 1, k = i / 11, s = .035 + rnd() * .05, out = (.6 + 2.6 * k) * (.6 + rnd() * .8); Object.assign(O, { birth: now + .20 + .35 * rnd() + .25 * k, x: p.x + Math.cos(a) * out, y: p.y + .8 + 5 * k * (.6 + rnd() * .6), z: p.z + Math.sin(a) * out, vx: Math.cos(a) * (1 + 3.5 * k) + 1.2, vy: 1.5 + 6 * k + rnd() * 2, vz: Math.sin(a) * (1 + 3.5 * k), life: 1.7 + 1.5 * rnd(), size: 2.4 + 2.6 * k * (.7 + rnd() * .6), grow: 2 + 2 * k, rot: rnd() * 6.28, spin: (rnd() - .5) * .8, r: s, g: s * .94, b: s * .88, alpha: .85, drag: 1.5, lift: 1.8 }); throwPuff(); }
      for (let i = 0; i < 9; i++) { const a = i * 2.4, s = .04 + rnd() * .05; Object.assign(O, { birth: now + .75 + i * .13, x: p.x + Math.cos(a) * .9, y: p.y + .6, z: p.z + Math.sin(a) * .9, vx: 1.2 + Math.cos(a), vy: 4 + rnd() * 2, vz: Math.sin(a), life: 1.6 + rnd() * .5, size: 1.7 + rnd(), grow: 2.8, rot: rnd() * 6.28, spin: (rnd() - .5) * .8, r: s, g: s * .95, b: s * .9, alpha: .7, drag: .9, lift: 2.4 }); throwPuff(); }
      for (let i = 0; i < 16; i++) { const a = i * 2.4, d = i ? .6 + rnd() * 2.2 : 0; Object.assign(O, { birth: now + rnd() * .09, x: p.x + Math.cos(a) * d, y: p.y + .8 + rnd() * 3, z: p.z + Math.sin(a) * d, vx: Math.cos(a) * (2 + rnd() * 6), vy: 3 + rnd() * 8, vz: Math.sin(a) * (2 + rnd() * 6), life: .55 + rnd() * .45, size: 1.5 + rnd() * 2.2, grow: 5, rot: rnd() * 6.28, spin: (rnd() - .5) * 2, r: 1, g: .2, b: .006, alpha: 1.15, drag: 2.4, lift: 4 }); throwPuff(); }
      const d = fxHost.driving; if (d) for (let i = 0; i < 46; i++) { d.emit(p, still, white, .06 + rnd() * .06, .35 + rnd() * .55, 11, 26); }
      if (ground) { for (let i = 0; i < 18; i++) toss(i % 3 ? [.075, .055, .035] : [.03, .028, .026], p, still, low, .13, 13, 22); scorch(p, low); }
    },
    update() { if (mesh.visible && effects.time > until) mesh.visible = false; },
    dispose() { scene.remove(mesh); geo.dispose(); },
  };
}
// one of each kind, to be compiled before the start
export function standing() {
  const one = (g, m, colour) => { const o = new THREE.InstancedMesh(g, m, 1); if (colour) o.setColorAt(0, white); return o; }, flat = plane();
  return [new THREE.Mesh(quad(), sparkMaterial()), new THREE.Mesh(quad(), vapourMaterial()), new THREE.Mesh(flat, scorchMaterial()), one(flat, glowMaterial(false), true), one(flat, glowMaterial(true)), one(flat, tracerMaterial())];
}
