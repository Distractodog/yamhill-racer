// The detailed look's tyre marks, smoke, dust, spray, stones and grass, in place of the shaders of effects.js. The same ring
// buffers feed them (fxpool.js), so what appears, when and for how long is the game's own; only how it is drawn is new.
import * as THREE from '../../vendor/three/three.module.js';
import { lookUniforms, shadeUniforms } from '../groundlook.js';
import { MarkStrip, TrackStrip } from '../fxpool.js';
import { LIT, light, times2 } from './fxlight.js';
export { lightUp } from './fxlight.js';
import { CELLS, marksOf, sprites } from './sprites.js';
export { sprites } from './sprites.js';

const fogs = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);

export const FLY = 'float fly(float k, float g, float v0, float a) { k = max(k, 0.05); return (g / k) * a + (v0 - g / k) * (1.0 - exp(-k * a)) / k; }';
const OFF = 'gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return;';
// how much sun gets to a place: the coarse shadow picture (farshadows.js), one look-up for a whole puff
export const SHADE = `uniform float farShade; uniform highp sampler2DShadow farShadeMap; uniform mat4 farShadeMatrix;
float fxOpen(vec3 at) { if (farShade <= 0.0) return 1.0; vec3 p = (farShadeMatrix * vec4(at, 1.0)).xyz; vec2 rim = abs(p.xy - 0.5); return mix(1.0, texture(farShadeMap, p), farShade * (1.0 - smoothstep(0.40, 0.5, max(rim.x, rim.y)))); }`;

// ---------------- smoke, dust, spray, drops, ripples. Slots: fxpool.js PuffRing
// A colour of the ring says what it is: fire (effects.js FIRE: hardly any blue), else its own colour.
const PUFF_VS = `attribute vec4 pA, pB, pC, pD, pE;
uniform float uTime, uMaxScreen; uniform vec3 uLamp, uSpotPos, uSpotDir; uniform vec4 uSpot; ${LIT}
varying vec2 vUv; varying vec4 vSoft; varying vec3 vSun, vSky, vLand; varying vec4 vWay; varying vec4 vLife;      // vWay: up and the sun on the picture; vLife: thickness, how far it is eaten away, fire, sun behind it
#include <fog_pars_vertex>
${FLY}
${SHADE}
void main() {
  float age = uTime - pA.w, life = pB.w, kind = pE.w;
  if (age < 0.0 || age >= life) { ${OFF} }
  float k = pE.y, t = age / life; vec3 c0 = pA.xyz + vec3(fly(k, 0.0, pB.x, age), fly(k, pE.z, pB.y, age), fly(k, 0.0, pB.z, age));
  float size = pC.x + pC.y * (age - age * age / (2.0 * life)), alpha, cell, eaten = 0.0; bool lying = abs(kind - 2.0) < 0.5, drop = kind > 2.5;
  if (lying) { alpha = pD.w * (1.0 - t) * min(1.0, age / 0.06); cell = 4.0; }
  else if (drop) { alpha = c0.y < pE.x - 0.02 ? 0.0 : pD.w * min(1.0, (1.0 - t) * 4.0); cell = 5.0; size = size * 3.1 + age * 0.6; }
  else { alpha = pD.w * mix(0.70, 1.0, smoothstep(2.0, 6.0, pC.x)) * min(1.0, age / 0.12) * pow(1.0 - t, 1.15); eaten = t; size *= mix(1.75, 1.0, smoothstep(2.0, 6.0, pC.x)); c0.y = max(c0.y, pE.x + size * 0.2); cell = pD.w < 0.0 ? (pD.r - 0.3 > pD.b * 20.0 ? 7.0 : 6.0) : floor(fract(pA.w * 37.7 + pC.z) * 4.0); alpha = abs(alpha); }
  // Wheel spray hugs the road. A broad soft footprint overlaps its
  // neighbours even when the vehicle crosses several metres in one frame.
  bool spray = kind < -0.5;
  if (spray) c0.y = pE.x + 0.085 + size * 0.075;
  vec4 mvC = viewMatrix * vec4(c0, 1.0); float dist = -mvC.z;
  if (alpha < 0.003 || (!lying && dist < 0.8)) { ${OFF} }
  float rot = pC.z + pC.w * age; vec2 tall = vec2(1.0);
  if (spray) { rot = 0.0; tall = vec2(1.48, 0.53); }
  if (drop) { vec3 v = mat3(viewMatrix) * vec3(pB.x * exp(-k * age), pE.z / k + (pB.y - pE.z / k) * exp(-k * age), pB.z * exp(-k * age)); rot = atan(-v.x, v.y + 1e-4); tall.y = 1.0 + min(length(v.xy) * 0.07, 1.4); }
  mat2 turn = mat2(cos(rot), sin(rot), -sin(rot), cos(rot)); vec2 q = turn * (position.xy * tall);
  vec4 mvPosition; vec3 wp;
  if (lying) { wp = c0 + vec3(q.x, 0.0, q.y) * size; mvPosition = viewMatrix * vec4(wp, 1.0); }
  else {
    size = min(size, uMaxScreen * dist / projectionMatrix[1][1]); mvPosition = mvC + vec4(q * size, 0.0, 0.0);
    wp = c0 + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * q.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * q.y) * size;
  }
  gl_Position = projectionMatrix * mvPosition; vec2 at = position.xy + 0.5; vUv = (at * 0.992 + 0.004 + vec2(mod(cell, 4.0), floor(cell / 4.0))) / vec2(${CELLS[0]}.0, ${CELLS[1]}.0);
  vec3 d = c0 - uSpotPos; float dl = max(length(d), 0.001), lamp = uSpot.w * smoothstep(uSpot.x, uSpot.y, dot(d, uSpotDir) / dl) * pow(max(0.0, 1.0 - dl / uSpot.z), 2.0);
  float fire = step(pD.b * 20.0, pD.r - 0.3), thick = drop || lying ? 0.0 : 1.0; vec3 eye = normalize(c0 - cameraPosition), sunSeen = mat3(viewMatrix) * fxSunDir;
  float open = fire > 0.5 ? 1.0 : fxOpen(c0 + vec3(0.0, 0.6, 0.0)); vec3 own = pD.rgb;
  vSun = own * fxSun * open; vSky = own * (fxSky + uLamp * min(lamp, 1.5) * 0.9); vLand = own * (fxLand + uLamp * min(lamp, 1.5) * 0.7);
  vWay = lying ? vec4(0.0) : vec4(vec2(0.0, 1.0) * turn, sunSeen.xy * turn); vLife = vec4(alpha, eaten, fire > 0.5 ? 1.0 + t : 0.0, pow(max(dot(eye, fxSunDir), 0.0), 5.0));
  vSoft = vec4(wp.y - pE.x, lying ? 0.0 : 0.42 * size + 0.06, lying ? 1.0 : smoothstep(0.8, 4.0, dist), thick * sunSeen.z);
  if (spray) { vSoft.y = 0.12 * size; vLife.y = -1.0; vWay.xy = position.xy; }
  #include <fog_vertex>
}`;
const PUFF_FS = `uniform sampler2D uTex; varying vec2 vUv; varying vec4 vSoft; varying vec3 vSun, vSky, vLand; varying vec4 vWay, vLife;
#include <fog_pars_fragment>
void main() {
  vec4 tx = texture2D(uTex, vUv);
  // thinning smoke is eaten away between its lumps, it does not just grow paler
  float a = tx.a * smoothstep(vLife.y * 0.62 - 0.12, vLife.y * 0.62 + 0.34, tx.b * 0.75 + tx.a * 0.35) * vLife.x * vSoft.z;
  if (vLife.y < 0.0) a = vLife.x * vSoft.z * exp(-13.0 * dot(vWay.xy, vWay.xy)) * (0.72 + 0.38 * tx.b);
  if (vSoft.y > 0.0) { float s = clamp(vSoft.x / vSoft.y, 0.0, 1.0); a *= s * s * (3.0 - 2.0 * s); }
  if (a < 0.004) discard;
  vec2 n = tx.rg * 2.0 - 1.0; float z = sqrt(max(0.0, 1.0 - dot(n, n))), up = dot(n, vWay.xy), sun = dot(n, vWay.zw) + z * vSoft.w;
  // light goes some way into a cloud: soft round the edge, and bright where the sun stands behind thin parts
  float lit = 0.34 + 0.66 * smoothstep(-0.9, 1.0, sun) + vLife.w * (1.0 - tx.a * 0.8) * 1.2;
  vec3 c = mix(vLand, vSky, 0.62 + 0.38 * up) * (0.80 + 0.28 * tx.b) + vSun * lit * 0.62;
  float cover = a;
  if (vLife.z > 0.0) { float heat = clamp(tx.a * (0.25 + 1.35 * tx.b) - (vLife.z - 1.0) * 0.95, 0.0, 1.0); c = mix(vec3(0.42, 0.030, 0.002), vec3(1.9, 0.42, 0.022), smoothstep(0.06, 0.42, heat)) + vec3(1.7, 1.25, 0.30) * smoothstep(0.42, 0.9, heat); c = mix(vec3(0.035) * (vSky.r + vSun.r * lit), c, smoothstep(0.0, 0.16, heat)); }
  gl_FragColor = vec4(c, cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
export const puffMaterial = (own, max = .6) => new THREE.ShaderMaterial({ uniforms: { ...fogs(), uTex: { value: sprites() }, uMaxScreen: { value: max }, ...own, ...light, ...shadeUniforms }, vertexShader: PUFF_VS, fragmentShader: PUFF_FS, fog: true, transparent: true, depthWrite: false });

// ---------------- stones, clods, blades of grass; glass and bits of a car (red below 0: glass, green below 0: a thin panel)
const CHIP_VS = `attribute vec4 cA, cB, cC, cD, cE; uniform float uTime; uniform vec3 uLamp, uSpotPos, uSpotDir; uniform vec4 uSpot; ${LIT} varying vec3 vC;
#include <fog_pars_vertex>
${FLY}
${SHADE}
void main() {
  float age = uTime - cA.w, life = cB.w; if (age < 0.0 || age >= life) { ${OFF} }
  float a = min(age, cD.z), k = cD.w, s = cC.x * min(1.0, (life - age) / 0.3), fl = cC.y; bool blade = fl < 0.24, glass = cE.r < 0.0, panel = !glass && cE.g < 0.0;
  vec3 c = cA.xyz + vec3(fly(k, 0.0, cB.x, a), fly(k, -20.0, cB.y, a), fly(k, 0.0, cB.z, a)); c.y = max(c.y, cE.w) + s * fl;
  float rx = cC.z + cD.x * a, ry = cC.w + cD.y * a; mat3 R = mat3(cos(ry), 0.0, -sin(ry), 0.0, 1.0, 0.0, sin(ry), 0.0, cos(ry)) * mat3(1.0, 0.0, 0.0, 0.0, cos(rx), sin(rx), 0.0, -sin(rx), cos(rx));
  // no two alike: each stone is pushed in and out on its own
  float seed = cC.z * 3.1 + cC.w; vec3 shape = blade ? vec3(0.09, 0.05, 1.0) : glass ? vec3(1.0, 0.12, 0.8) : panel ? vec3(1.0, 0.09, 0.45 + 0.4 * fract(seed * 3.7)) : vec3(1.0, fl, 1.0 + 0.4 * sin(seed));
  vec3 p = position * (blade ? 1.0 : 1.0 + 0.22 * sin(dot(position, vec3(2.3, 3.7, 1.9)) + seed) + 0.12 * sin(dot(position, vec3(-5.1, 4.3, 6.7)) + seed * 2.0)); if (blade) p.y += p.z * p.z * 2.2;
  vec3 n = normalize(R * (normal / max(shape, vec3(0.05)))); vec4 mvPosition = viewMatrix * vec4(c + R * (p * shape * s), 1.0); gl_Position = projectionMatrix * mvPosition;
  vec3 own = abs(cE.rgb) * (0.86 + 0.28 * fract(seed * 7.3)), d = c - uSpotPos; float dl = max(length(d), 0.001), lamp = uSpot.w * smoothstep(uSpot.x, uSpot.y, dot(d, uSpotDir) / dl) * pow(max(0.0, 1.0 - dl / uSpot.z), 2.0);
  float sun = max(dot(n, fxSunDir), 0.0); if (blade) sun = 0.35 + 0.5 * abs(dot(n, fxSunDir));
  vC = own * (fxSun * sun * fxOpen(c + vec3(0.0, 0.4, 0.0)) + mix(fxLand, fxSky, 0.5 + 0.5 * n.y) + uLamp * lamp);
  if (glass) { vec3 eye = normalize(cameraPosition - c); vC = own * (fxSky + uLamp * lamp) + (fxSun * 9.0 + uLamp * lamp * 4.0) * pow(max(dot(reflect(-eye, n), fxSunDir), 0.0), 24.0); }
  #include <fog_vertex>
}`;
const CHIP_FS = `varying vec3 vC;
#include <fog_pars_fragment>
void main() { gl_FragColor = vec4(vC, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
export const chipShape = () => { const g = new THREE.IcosahedronGeometry(1, 1); const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g; };
export const chipMaterial = own => new THREE.ShaderMaterial({ uniforms: { ...fogs(), ...own, ...light, ...shadeUniforms }, vertexShader: CHIP_VS, fragmentShader: CHIP_FS, fog: true });

// ---------------- tyre marks. The strip keeps, in place of a colour, which way is across (x, z) and what the ground is; in
// info: how strong, across 0..1, when it was laid, metres along (below 0: rubber on a hard road, above: a rut)
const REPEAT = 512, EASE = 1.3;                                    // m; how long a mark takes to begin
const groundOf = (r, g, b) => g > r ? 1 : r < .05 ? 2 : r < .13 ? 3 : 4;      // grass, forest floor, dirt, gravel (effects.js SURF rut)
export class Marks extends MarkStrip {
  constructor(max) { super(max); this.open = new Set(); }
  add(t, x, y, z, halfW, alpha, r, g, b, time, rut, minLen, maxLen) {
    const fresh = !t.has || !t.started, was = t.started ? t.long : 0, x0 = t.x, z0 = t.z;
    if (fresh) t.run = 0;
    if (!super.add(t, x, y, z, halfW, alpha * Math.min(1, ((t.run || 0) + minLen) / EASE), r, g, b, time, rut, minLen, maxLen)) return false;
    const len = Math.hypot(x - x0, z - z0), s = t.seg, C = this.col, I = this.info, from = 1 + was, to = from + len, sign = rut ? 1 : -1, kind = rut ? groundOf(r, g, b) : 0; t.run = (t.run || 0) + len; t.long = to - 1 > REPEAT ? to - 1 - REPEAT : to - 1; t.quad = s; t.count = this.total; this.open.add(t);
    for (let v = 0; v < 4; v++) { const c = s * 12 + v * 3; C[c] = t.sx; C[c + 1] = t.sz; C[c + 2] = kind; I[s * 16 + v * 4 + 3] = sign * (v < 2 ? from : to); }
    return true;
  }
  // a mark that has stopped runs out thin instead of ending in a straight cut
  takeDirty() {
    for (const t of this.open) if (!t.has || !t.started) { this.open.delete(t); if (t.count > this.total - this.max) { this.info[t.quad * 16 + 8] = this.info[t.quad * 16 + 12] = 0; this.changed.push(t.quad); } }
    return super.takeDirty();
  }
}
const MARK_VS = `attribute vec3 mcol; attribute vec4 info; varying vec4 vI; varying vec3 vK; varying float vSunSide; uniform vec3 fxSunDir, fxSun, fxSky;
#include <fog_pars_vertex>
void main() {
  vI = info; vK = vec3(mcol.z, position.x, position.z); float all = fxSun.g * max(fxSunDir.y, 0.0) + fxSky.g; vSunSide = dot(mcol.xy, fxSunDir.xz) * fxSun.g / max(all, 1e-3);
  vec4 mvPosition = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
  gl_Position.z += projectionMatrix[3][2] * 0.006 * smoothstep(30.0, 400.0, length(mvPosition.xyz));      // far off, coarser ground may rise through it
  #include <fog_vertex>
}`;
// It does not cover the road, it changes what is there: the picture below times this (half: as it is). So a mark lies in the
// same shade, wet and lamplight as its road.
const MARK_FS = `uniform float uTime, snowCover, fogNear, fogFar; uniform sampler2D uMarks; varying float vFogDepth; varying vec4 vI; varying vec3 vK; varying float vSunSide;
void main() {
  float x = vI.y, along = abs(vI.w) - 1.0, amount = vI.x * (1.0 - smoothstep(45.0, 150.0, uTime - vI.z)) * (1.0 - snowCover) * (1.0 - smoothstep(fogNear, fogFar, vFogDepth));
  vec2 uv = vec2(x, along / 4.0), dx = dFdx(uv), dy = dFdy(uv); vec3 tx = texture2D(uMarks, uv).rgb; float slow = texture2D(uMarks, vec2(x * 0.3 + 0.2, along / 23.0)).b, far = smoothstep(0.12, 0.6, fwidth(x));
  vec3 f = vec3(1.0);
  if (amount < 0.004) discard;
  if (vI.w < 0.0) {
    // rubber: a light touch only blackens the tops of the stones, in streaks; a hard slide fills everything
    float e = abs(x - 0.5) * 2.0 + (tx.r - 0.5) * 0.22 + (tx.g - 0.5) * 0.05, edge = 1.0 - smoothstep(0.58, 1.0, e), press = amount * (0.74 + 0.5 * slow) * (0.82 + 0.3 * smoothstep(0.25, 0.62, e));
    float rub = smoothstep(0.86 - press * 0.80, 1.36 - press * 0.72, tx.r) * (0.72 + 0.28 * tx.r); rub = mix(rub, press * 0.62, far);
    f = mix(vec3(1.0), vec3(0.27, 0.275, 0.29), clamp(rub * edge * (0.55 + 0.45 * press), 0.0, 0.92));
  } else {
    // a rut: torn floor, sides that catch the light or lie in shade, crumbs thrown up along both rims
    float e = (x - 0.5) * 2.0, w = abs(e) + (tx.g - 0.5) * 0.34, floor_ = 1.0 - smoothstep(0.42, 0.66, w), wall = smoothstep(0.40, 0.58, w) * (1.0 - smoothstep(0.60, 0.78, w)), rim = smoothstep(0.62, 0.74, w) * (1.0 - smoothstep(0.80, 1.0, w));
    float k = vK.x; vec3 soil = k < 1.5 ? vec3(0.60, 0.52, 0.56) : k < 2.5 ? vec3(0.66, 0.60, 0.56) : k < 3.5 ? vec3(0.74, 0.68, 0.62) : vec3(0.78, 0.77, 0.75), loose = k < 1.5 ? vec3(0.86, 0.77, 0.76) : vec3(1.13, 1.09, 1.03);
    float lumps = 0.72 + 0.62 * tx.g, tread = 1.0 + 0.10 * sin(along * 34.0 + abs(e) * 5.0) * (1.0 - far);
    f = mix(vec3(1.0), soil * lumps * tread, floor_); f *= 1.0 + wall * (0.62 * vSunSide * -sign(e) - 0.16); f = mix(f, loose * (0.80 + 0.42 * tx.g) * (1.0 + 0.22 * vSunSide * sign(e)), rim * smoothstep(0.34, 0.52, tx.g + 0.12));
    f = mix(f, mix(vec3(1.0), soil, 0.6), far); f = mix(vec3(1.0), f, min(1.0, amount * 1.2) * (0.7 + 0.45 * slow) * (1.0 - smoothstep(0.86, 1.0, abs(e))));
  }
  gl_FragColor = vec4(f * 0.5, 1.0);
}`;
export const markMaterial = uTime => new THREE.ShaderMaterial({ uniforms: { ...fogs(), uTime, uMarks: { value: marksOf() }, snowCover: lookUniforms.snowCover, ...light }, vertexShader: MARK_VS, fragmentShader: MARK_FS, fog: true, toneMapped: false, ...times2 });

// ---------------- tracks in snow: info's first number carries the metres along (1 + m), for the tread
export class Tracks extends TrackStrip {
  lay(t, ...rest) {
    const was = t.seg, before = t.long || 0; super.lay(t, ...rest); const s = t.seg; if (s < 0) { t.from = t.long = 0; return; }
    if (s !== was) t.from = t.prev >= 0 ? before % REPEAT : 0; t.long = t.from + this.metres[s];
    const I = this.info, q = s * 16; I[q] = I[q + 4] = 1 + t.from; I[q + 8] = I[q + 12] = 1 + t.long;
  }
}
// groundlook.js's track with a pressed floor, tread and rims that the sun lights from the side
export function track(shader) {
  Object.assign(shader.uniforms, light);
  shader.fragmentShader = shader.fragmentShader.replace('diffuseColor.a = vTrack.x * lies', `{
    vec2 aX = dFdx(vAt), aY = dFdy(vAt), s = vec2(dFdx(vTrack.y), dFdy(vTrack.y)); float det = aX.x * aY.y - aX.y * aY.x; vec2 side = vec2(s.x * aY.y - s.y * aX.y, s.y * aX.x - s.x * aY.x) / (abs(det) > 1e-12 ? det : 1e-12); side /= max(length(side), 1e-4); vec2 on = vec2(-side.y, side.x);
    float e = vTrack.y * 2.0 - 1.0, m = (vTrack.x - 1.0) * 46.0 + abs(e) * 7.0, near = (1.0 - thin) * (1.0 - rough * 0.8), bite = cos(m) * (1.0 - smoothstep(0.38, 0.5, off)) * near;
    vec2 lean = side * sign(e) * (-1.05 * wall + 0.75 * rim * (off - 0.72) * 3.0) * (1.0 - thin) + on * bite * 0.42;
    float crumb = texture2D(grainMap, vAt / 0.23).r - 0.5; lean += (side + on) * crumb * (0.5 * rim + 0.7 * rough * (1.0 - rim)) * (1.0 - thin);
    normal = normalize(normal + (viewMatrix * vec4(lean.x, 0.0, lean.y, 0.0)).xyz); diffuseColor.rgb *= 1.0 - 0.10 * (0.5 - 0.5 * sin(m)) * near * (1.0 - rim); }
  diffuseColor.a = lies`);
}
export { treeCrash } from './treecrash.js';
export { bolt, flakes, rain } from './weather.js';
export { blasts, crash, drivingPools, standing, weaponShapes } from './blasts.js';

// ---------------- water off wet roads: a fine mist and drops behind the back wheels. sp: m/s, press: how much room the ring has
const mist = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 1, grow: 1, rot: 0, spin: 0, r: 0, g: 0, b: 0, alpha: 1, ground: 0, drag: 1.6, lift: -1.5, kind: -1 }, bead = { ...mist, grow: .3, drag: .5, lift: -16, kind: 3 }, SMOOTH = [3, 6, 7];
export function wheelSpray(effects, tyre, wheel, half, car, side, sp, press, dt) {
  const wet = car.world?.wetness || 0; if (wet < .25 || sp < 8 || wheel.front || !SMOOTH.includes(wheel.surf) || car.world.snowCover > .2) return;
  const cp = wheel.contactPoint, v = car.vel, k = wet * Math.min(1, (sp - 6) / 30), r = Math.random;
  const speed = Math.min(55, sp), out = Math.sign(wheel.mount?.x || 0);
  for (tyre.mist = (tyre.mist || 0) + 66 * k * press * dt; tyre.mist >= 1; tyre.mist--) {
    const back = (tyre.mist - 1) / (66 * k * press), s = .6 + r() * .09, carry = .62 + r() * .18, spread = out * (1.15 + speed * .046) + (r() - .5) * 1.8;
    mist.x = cp.x - v.x * back + (r() - .5) * half; mist.y = cp.y + .09 + r() * .15; mist.z = cp.z - v.z * back + (r() - .5) * half;
    mist.vx = v.x * carry + side.x * spread; mist.vy = .8 + r() * 1.1 + speed * .018; mist.vz = v.z * carry + side.z * spread;
    mist.life = .36 + r() * .22; mist.size = .49 + half; mist.grow = 2.8 + speed * .058; mist.rot = r() * 6.28; mist.spin = r() - .5;
    mist.r = s; mist.g = s * 1.04; mist.b = s * 1.07; mist.alpha = -(.11 + .14 * k); mist.ground = cp.y;
    effects.puffs.spawn(mist, effects.time);
  }
  for (tyre.drops = (tyre.drops || 0) + 10 * k * press * dt; tyre.drops >= 1; tyre.drops--) {
    const back = r() * dt, s = .55 + r() * .12, carry = .4 + r() * .36, spread = out * r() * 2 + (r() - .5) * 2.6;
    bead.x = cp.x - v.x * back + (r() - .5) * half * 2; bead.y = cp.y + .08; bead.z = cp.z - v.z * back + (r() - .5) * half * 2;
    bead.vx = v.x * carry + side.x * spread; bead.vy = (1.2 + speed * .048) * (.4 + r() * .8); bead.vz = v.z * carry + side.z * spread;
    bead.life = .3 + r() * .4; bead.size = .018 + r() * .025; bead.rot = r() * 6.28;
    bead.r = s; bead.g = s * 1.04; bead.b = s * 1.08; bead.alpha = .10 + r() * .11; bead.ground = cp.y;
    effects.puffs.spawn(bead, effects.time);
  }
}
