// The detailed look's surfaces for vehicles: one material class for everything on a vehicle's body and one for its wheels'
// rubber, both told per corner what they are made of (attribute `finish`: roughness, metal, lacquer, kind). The Garage
// paints them like the old ones: material.color for a paint role, corner colours for the fixed parts.
import * as THREE from 'three';
import { soilPaint, SOIL_HEAD } from '../models/dirt.js';

// kinds of surface the shader knows
export const KIND = { plain: 0, paint: 1, carbon: 2, cloth: 3, lamp: 4, red: 5, grille: 6, armour: 7, glass: 8, grain: 9, tread: 10, amber: 11, chain: 12, skin: 13, heat: 14, sail: 15 };
// name → roughness, metal, lacquer, kind
export const SURFACE = {
  paint: [.42, .0, 1, KIND.paint], satin: [.5, .0, .35, KIND.paint], carbon: [.5, 0, .6, KIND.carbon], plastic: [.62, 0, 0, KIND.grain], dark: [.95, 0, 0, 0], gloss: [.25, 0, .8, 0],
  glass: [.06, 0, 1, KIND.glass], steel: [.34, 1, 0, 0], chrome: [.07, 1, 0, 0], alloy: [.30, .85, .25, 0], iron: [.55, .8, 0, 0], gold: [.28, 1, 0, 0], rubber: [.86, 0, 0, KIND.grain],
  lamp: [.05, 0, 1, KIND.lamp], red: [.08, 0, 1, KIND.red], amber: [.08, 0, 1, KIND.amber], bulb: [.1, .3, 1, 0], grille: [.5, .2, 0, KIND.grille], cloth: [.86, 0, 0, KIND.cloth], leather: [.55, 0, .12, KIND.cloth],
  armour: [.62, .12, 0, KIND.armour], worn: [.5, .7, 0, KIND.armour], plate: [.45, 0, .3, 0], mirror: [.03, 1, 0, 0], chain: [.4, .9, 0, KIND.chain],
  tinted: [.12, .8, 0, 0], military: [.60, 0, 0, KIND.skin], coated: [.56, .05, 0, KIND.skin], enamel: [.40, 0, .9, KIND.paint], burnt: [.36, 1, 0, KIND.heat], hot: [.5, .6, 0, KIND.heat], sail: [.95, 0, 0, KIND.sail], seam: [.95, 0, 1, KIND.sail],      // aircraft
};
export const KIND_STEP = 16;                                   // the kind is stored as kind × 16 / 255
export const ON_TOP = 4;                                       // added to that: paint a hair over the skin, drawn a step nearer (models/airparts.js LAYER)
export const finishBytes = f => [f[0] * 255, f[1] * 255, f[2] * 255, f[3] * KIND_STEP];

const NONE = { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 0)) }, CLEAN = { value: new THREE.Vector3() };
export const SEAMS = 8;
// seams: gaps between panels, on paint only: { x | y | z: where, wide (m), min (|x| at least), max, y: [lo, hi], z: [lo, hi], lean }
export function seams(list = []) {
  const value = Array.from({ length: SEAMS * 2 }, () => new THREE.Vector4(0, 0, 0, 0));
  list.slice(0, SEAMS).forEach((s, i) => {
    const axis = s.x !== undefined ? 0 : s.at !== undefined ? 1 : 2, c = s.x ?? s.at ?? s.z, [y0, y1] = s.y || [-9, 9], [z0, z1] = s.along || [-9, 9];
    value[i * 2].set(axis + 1, c, s.wide || .0022, s.lean || 0); value[i * 2 + 1].set(axis === 1 ? s.min || 0 : y0, axis === 1 ? s.max || 9 : y1, axis === 2 ? s.min || 0 : z0, axis === 2 ? s.max || 9 : z1);
  });
  return { value };
}

export const REST = 8;                                                // `rest` holds ±8 m in two bytes; all zero = the place itself is asked (aircraft: larger, and never dented)
const HEAD = `
varying vec4 vFinish; varying vec3 vRest, vEyeTo, vUpOwn; uniform vec4 uSeams[${SEAMS * 2}];
float yrGap = 0.0, yrDull = 0.0, yrMetal = 0.0, yrKind = 0.0;
float yrSeam(float d, float wide) { float w = fwidth(d); return (1.0 - smoothstep(wide, wide + w, abs(d))) * min(1.0, 2.0 * wide / max(w, 1e-5)); }
float yrHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float yrNoise(vec3 x) { return soilNoise(x); }`;
const COLOUR = `
yrKind = floor(vFinish.w * 255.0 / ${KIND_STEP}.0 + 0.5); vec3 eyeTo = normalize(vEyeTo), upOwn = normalize(vUpOwn);
#ifndef YR_PLAIN_SEAMS
if (yrKind > 0.5 && yrKind < 1.5) {
  for (int i = 0; i < ${SEAMS}; i++) {
    vec4 a = uSeams[i * 2], b = uSeams[i * 2 + 1]; if (a.x < 0.5) break;
    float ax = abs(vRest.x), d, on;
    if (a.x < 1.5) { d = ax - a.y - a.w * vRest.z; on = step(b.x, vRest.y) * step(vRest.y, b.y) * step(b.z, vRest.z) * step(vRest.z, b.w); }
    else if (a.x < 2.5) { d = vRest.y - a.y - a.w * vRest.z; on = step(b.x, ax) * step(ax, b.y) * step(b.z, vRest.z) * step(vRest.z, b.w); }
    else { d = vRest.z - a.y - a.w * vRest.y; on = step(b.x, vRest.y) * step(vRest.y, b.y) * step(b.z, ax) * step(ax, b.w); }
    yrGap = max(yrGap, on * yrSeam(d, a.z));
  }
}
#endif
if (yrKind < 0.5) {}
#if defined(YR_AIR) || defined(YR_ANY)
else if (yrKind > 12.5) {
  if (yrKind < 13.5) {                                                  // a military skin: matt, a white one is grey; faint patches, stains drawn out by the wind
    float l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), n = yrNoise(vRest * vec3(1.3, 1.3, 0.55)), s = yrNoise(vRest * vec3(7.0, 7.0, 0.8));
    diffuseColor.rgb *= mix(vec3(0.80), vec3(0.265, 0.285, 0.31), smoothstep(0.30, 0.85, l)) * (0.86 + 0.16 * n + 0.14 * s);
  } else if (yrKind < 14.5) {                                           // metal that has been hot: straw, violet and blue in soft bands
    float n = yrNoise(vRest * vec3(2.2, 2.2, 5.0)) + 0.25 * yrNoise(vRest * vec3(14.0, 14.0, 2.0)); vec3 t = mix(vec3(1.0, 0.86, 0.66), vec3(0.72, 0.62, 0.78), smoothstep(0.35, 0.62, n)); t = mix(t, vec3(0.56, 0.68, 0.86), smoothstep(0.62, 0.88, n)); diffuseColor.rgb *= t * (0.85 + 0.25 * n);
  } else diffuseColor.rgb *= (1.0 - 0.45 * vFinish.z) * (0.80 + 0.10 * yrNoise(vRest * 9.0));      // sail cloth; its hems and seams are doubled
}
#endif
else if (yrKind < 1.5) {                                                // paint: the colour itself deep and full; light on top comes from the lacquer
  float l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb = max(mix(vec3(l), diffuseColor.rgb, 1.05), 0.0) * mix(0.74, 0.93, smoothstep(0.25, 0.8, l)) * (1.0 - 0.86 * yrGap);
} else if (yrKind < 2.5) {                                              // carbon: a 2/2 twill
  vec2 q = (abs(upOwn.x) > 0.7 ? vRest.zy : abs(upOwn.y) > 0.6 ? vRest.xz : vRest.xy) * 110.0; float fade = 1.0 - smoothstep(0.25, 0.8, max(fwidth(q.x), fwidth(q.y)));
  diffuseColor.rgb *= mix(1.0, 0.72 + 0.62 * step(0.5, fract((floor(q.x) + floor(q.y)) * 0.25)), fade);
} else if (yrKind < 3.5) {                                              // leather and cloth: a fine grain, darker in the folds
  float fade = 1.0 - smoothstep(0.3, 1.0, length(fwidth(vRest)) * 260.0), n = yrNoise(vRest * 260.0) - 0.5; diffuseColor.rgb *= (1.0 + 0.30 * n * fade) * (0.90 + 0.2 * yrNoise(vRest * 11.0));
} else if (yrKind < 5.5 || yrKind > 10.5 && yrKind < 11.5) {            // lamps: a glass front with the works some way behind it
  bool clear = yrKind < 4.5; vec2 at = abs(upOwn.x) > 0.75 ? vRest.zy : vRest.xy, to = (abs(upOwn.x) > 0.75 ? eyeTo.zy : eyeTo.xy) / max(abs(dot(eyeTo, upOwn)), 0.35);
  vec2 q = at + to * -0.035; float px = max(length(fwidth(q)), 1e-5), fade = 1.0 - smoothstep(0.004, 0.012, px);
  if (clear) {      // clear: upright flutes over a dark chrome bowl, its bright middle moving with the eye
    float flute = 0.5 + 0.5 * sin(at.x * 420.0), run = fract(q.x / 0.16) - 0.5, core = 1.0 - smoothstep(0.05, 0.34, abs(run)); vec3 bowl = mix(vec3(0.13, 0.14, 0.16), vec3(0.95, 0.95, 0.92), core * 0.75) * (0.72 + 0.28 * flute);
    diffuseColor.rgb = mix(diffuseColor.rgb * 0.55, bowl * diffuseColor.rgb, fade); }
  else { vec2 rib = abs(fract(q / vec2(0.016, 0.016)) - 0.5); float net = smoothstep(0.28, 0.5, max(rib.x, rib.y)), deep = 0.55 + 0.45 * smoothstep(-0.03, 0.03, sin(at.y * 90.0) * 0.03); diffuseColor.rgb *= mix(0.80, mix(0.62, 1.55, net) * deep, fade); }
} else if (yrKind < 6.5) {                                              // a grille: dark holes between thin bars, honeycomb
  vec2 at = (abs(upOwn.y) > 0.75 ? vRest.xz : abs(upOwn.x) > 0.75 ? vRest.zy : vRest.xy) / 0.026; vec2 s = vec2(1.0, 1.732), g1 = mod(at, s) - s * 0.5, g2 = mod(at - s * 0.5, s) - s * 0.5, g = dot(g1, g1) < dot(g2, g2) ? g1 : g2;
  float hex = max(abs(g.x), dot(abs(g), vec2(0.5, 0.866))), fade = 1.0 - smoothstep(0.35, 0.9, max(fwidth(at.x), fwidth(at.y))), bar = smoothstep(0.36, 0.42, hex); diffuseColor.rgb *= mix(0.62, mix(0.10, 1.9, bar), fade); yrMetal = fade * (1.0 - bar);
} else if (yrKind < 7.5) {                                              // armour: paint rubbed off at the edges and corners, stains running down
  float n1 = yrNoise(vRest * 7.0), n2 = yrNoise(vRest * 34.0), n3 = yrNoise(vec3(vRest.x * 26.0, vRest.y * 2.2, vRest.z * 26.0)), edge = clamp(length(fwidth(vUpOwn)) / max(length(fwidth(vRest)), 1e-5) / 90.0, 0.0, 1.0);
  float wear = smoothstep(0.55, 0.85, edge * 0.9 + n2 * 0.55 + n1 * 0.18 - 0.12) * 0.85; diffuseColor.rgb *= 0.56 + 0.24 * n1 + 0.08 * n2; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.42, 0.32), smoothstep(0.62, 0.9, n3) * 0.45 * step(abs(upOwn.y), 0.7));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.21, 0.205, 0.19), wear); yrMetal = -wear;
} else if (yrKind < 8.5) diffuseColor.rgb *= 0.55;
else if (yrKind < 9.5) { float fade = 1.0 - smoothstep(0.3, 1.0, length(fwidth(vRest)) * 420.0); diffuseColor.rgb *= 1.0 + 0.22 * (yrNoise(vRest * 420.0) - 0.5) * fade; }
else if (yrKind > 11.5) { float d = fract((abs(upOwn.x) > 0.5 ? vRest.z : vRest.z + vRest.y) / 0.016), fade = 1.0 - smoothstep(0.003, 0.009, length(fwidth(vRest))); diffuseColor.rgb *= mix(0.7, mix(0.25, 1.25, smoothstep(0.12, 0.3, abs(d - 0.5))), fade); }
#ifdef YR_SOIL
vec3 yrClean = diffuseColor.rgb;
YR_SOIL_PAINT
yrDull = clamp(length(diffuseColor.rgb - yrClean) * 5.0, 0.0, 1.0);
#endif
`;
// (the pieces of soilPaint read these names)
const SOIL_AT = '#define vSoilAt vRest\n#define vSoilUp vUpOwn\n';

export class VehiclePaint extends THREE.MeshPhysicalMaterial {
  // air: an aircraft's: no second layer of lacquer (they fill the screen), gloss is a smoother skin; any: copies of all kinds
  constructor({ air = false, any = false, ...options } = {}) { super({ roughness: 1, metalness: 1, clearcoat: air ? 0 : 1, clearcoatRoughness: .045, ...options }); this.air = air; if (air) this.defines.YR_AIR = ''; if (any) this.defines.YR_ANY = ''; this.yrPaint = true; this.uSeams = NONE; this.uSoil = CLEAN; this.round = false; }
  copy(from) { super.copy(from); this.uSeams = from.uSeams; this.uSoil = from.uSoil; this.round = from.round; this.yrPaint = true; this.air = from.air; if (from.air) this.defines.YR_AIR = ''; return this; }
  takeSoil(u, round) { this.uSoil = u; this.round = round; }
  customProgramCacheKey() { return `yr-vehicle-${this.round ? 'wheel' : 'body'}${this.transparent ? '-see' : ''}`; }
  onBeforeCompile(shader) { shader.uniforms.uSeams = this.uSeams; shader.uniforms.uSoil = this.uSoil; dress(shader, this.round, this.transparent); }
}
// everything that is not under lacquer at all: tyres with their tread, brakes, chains
export class VehicleRubber extends THREE.MeshStandardMaterial {
  constructor(options) { super({ roughness: 1, metalness: 1, bumpMap: treadPicture(), bumpScale: 2.6, vertexColors: true, ...options }); this.yrPaint = true; this.uSoil = CLEAN; }
  copy(from) { super.copy(from); this.uSoil = from.uSoil; this.yrPaint = true; return this; }
  takeSoil(u) { this.uSoil = u; }
  customProgramCacheKey() { return 'yr-vehicle-rubber'; }
  onBeforeCompile(shader) { shader.uniforms.uSeams = NONE; shader.uniforms.uSoil = this.uSoil; dress(shader, true); }
}
function dress(shader, round, see = false) {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish, rest; varying vec4 vFinish; varying vec3 vRest, vEyeTo, vUpOwn;')
    .replace('#include <project_vertex>', `#include <project_vertex>\nvFinish = finish; vRest = rest.w > 0.5 ? rest.xyz * ${REST}.0 : position; vUpOwn = normal;
#if defined(YR_AIR) || defined(YR_ANY)
if (finish.w > 0.97) { vFinish = vec4(0.55, 0.0, 0.0, 0.0); vRest = position; }
else gl_Position.z -= step(3.0, mod(finish.w * 255.0 + 0.5, 16.0)) * 2.4e-7 * gl_Position.w;
#endif
 vEyeTo = -mvPosition.xyz * mat3(modelViewMatrix);`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n#define YR_SOIL\n${SOIL_HEAD}\n${SOIL_AT}${HEAD}`).replace('#include <color_fragment>', `#include <color_fragment>${COLOUR.replace('YR_SOIL_PAINT', soilPaint(round))}`)
    .replace('#include <roughnessmap_fragment>', `float yrRough = vFinish.x;
#ifdef YR_AIR
yrRough = mix(yrRough, 0.16, vFinish.z * step(yrKind, 14.5));
#endif
float roughnessFactor = mix(mix(yrRough, 0.92, max(yrGap, yrDull)), 0.38, max(0.0, -yrMetal));`)
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = max(vFinish.y * (1.0 - max(yrGap, max(yrDull, yrMetal))), max(0.0, -yrMetal) * 0.85);')
    // lacquer only where there is some; the sky in it is held back so that the paint's own colour wins
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= vFinish.z * (1.0 - max(yrGap, yrDull));\n#endif')
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#ifdef YR_AIR
{ float under = mix(0.62, 1.0, smoothstep(-0.9, 0.35, vUpOwn.y)); radiance *= mix(yrKind > 7.5 && yrKind < 8.5 ? 1.0 : 0.62, 1.0, vFinish.y) * mix(0.75, 1.0, under); iblIrradiance *= 0.62 * under; }
#else
{ float under = mix(0.30, 1.0, smoothstep(-0.9, 0.35, vUpOwn.y)) * mix(0.62, 1.0, smoothstep(-0.30, 0.25, vRest.y));      // less light reaches the parts near the road
radiance *= mix(yrKind > 0.5 && yrKind < 1.5 ? 0.16 : 0.42, 1.0, vFinish.y) * mix(0.55, 1.0, under); iblIrradiance *= (yrKind > 0.5 && yrKind < 1.5 ? 0.46 : 0.62) * under;
#ifdef USE_CLEARCOAT
clearcoatRadiance *= (yrKind > 7.5 && yrKind < 8.5 ? 1.0 : yrKind > 1.5 && yrKind < 2.5 ? 0.35 : 0.40) * mix(0.45, 1.0, under);
if (yrKind > 0.5 && yrKind < 1.5) clearcoatRadiance *= mix(vec3(0.95), diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 0.05), 0.55);      // (a red car stays red under a blue sky)
#endif
}
#endif`);
  if (see) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `if (yrKind > 7.5 && yrKind < 8.5) { float g = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); diffuseColor.a = clamp(0.30 + 0.5 * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0) + 0.8 * g, 0.0, 0.96); } else diffuseColor.a = 1.0;\n#include <opaque_fragment>`);
}
// a car's windows: see-through, with the sky in them
export function windowGlass(old) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#070b0e', roughness: .04, metalness: 0, transparent: true, opacity: Math.max(.38, old.opacity * .9), depthWrite: false, side: old.side }); m.name = old.name; m.specularIntensity = 1; m.ior = 1.6; return m;
}

// the tyres' patterns as one height picture (white = high): v 0…1 across the tyre, four patterns side by side in u are not
// needed: road, block and knob tyres take a third of the height each
let tread = null;
export const TREADS = { plain: [.005, .005], road: [.02, .32], block: [.345, .655], bike: [.68, .98] };
function treadPicture() {
  if (tread || typeof document === 'undefined') return tread;
  const c = document.createElement('canvas'); if (!c.getContext) return null; const W = c.width = 128, H = c.height = 768, g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = g.strokeStyle = '#000';
  const band = (k, draw) => { g.save(); g.beginPath(); g.rect(0, k * 256, W, 256); g.clip(); g.translate(0, k * 256); draw(); g.restore(); };
  const cut = (a, b, slant, step, wide) => { g.lineWidth = wide; for (let x = -W * 2; x < W * 3; x += step) { g.beginPath(); g.moveTo(x, a * 256); g.lineTo(x + slant, b * 256); g.stroke(); } };
  band(2, () => { for (const y of [.27, .41, .59, .73]) g.fillRect(0, y * 256 - 4, W, 8); cut(.14, .27, 22, 32, 5); cut(.27, .41, -18, 32, 4); cut(.59, .73, 18, 32, 4); cut(.73, .86, -22, 32, 5); });
  band(1, () => { cut(.10, .36, 10, 42.667, 15); cut(.64, .90, -10, 42.667, 15); cut(.36, .50, 24, 42.667, 11); cut(.50, .64, -24, 42.667, 11); for (const y of [.36, .64]) g.fillRect(0, y * 256 - 6, W, 12); });
  band(0, () => { cut(.12, .44, 46, 64, 7); cut(.56, .88, -46, 64, 7); cut(.30, .47, 20, 64, 4); });
  tread = new THREE.CanvasTexture(c); tread.wrapS = THREE.RepeatWrapping; tread.wrapT = THREE.ClampToEdgeWrapping; tread.anisotropy = 8; return tread;
}

// position, light, colour (or none), finish → a geometry the materials above can draw
// Corners that are the same in everything are kept once (about a quarter is left: the graphics card works that much less).
const words = new Float32Array(1), bits = new Uint32Array(words.buffer), bitsOf = v => { words[0] = v; return bits[0]; };
function weld({ p, n, c, f, uv }) {
  const count = p.length / 3; let size = 1; while (size < count * 2) size *= 2; const table = new Int32Array(size).fill(-1), pick = new Uint32Array(count), index = new Uint32Array(count), q = new Int16Array(count * 3); let kept = 0, used = 0;
  // triangles without a surface go; a corner without a direction gets its face's
  const skip = new Uint8Array(count / 3);
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-9) { skip[i / 9] = 1; continue; }
    for (let k = i; k < i + 9; k += 3) { const m = Math.sqrt(n[k] * n[k] + n[k + 1] * n[k + 1] + n[k + 2] * n[k + 2]); if (m < .1) { n[k] = x / l; n[k + 1] = y / l; n[k + 2] = z / l; } else if (Math.abs(m - 1) > .01) { n[k] /= m; n[k + 1] /= m; n[k + 2] /= m; } }
  }
  for (let i = 0; i < q.length; i++) q[i] = Math.round(n[i] * 600);
  for (let i = 0; i < count; i++) {
    if (skip[i / 3 | 0]) continue; const a = i * 3; let h = Math.imul(bitsOf(p[a] + 0), 73856093) ^ Math.imul(bitsOf(p[a + 1] + 0), 19349663) ^ Math.imul(bitsOf(p[a + 2] + 0), 83492791) ^ Math.imul(q[a] * 1201 + q[a + 1], 2654435761) ^ Math.imul(q[a + 2], 40503); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    let s = (h ^ (h >>> 16)) & (size - 1), j;
    for (; (j = table[s]) >= 0; s = (s + 1) & (size - 1)) { const k = pick[j], b = k * 3; if (p[a] === p[b] && p[a + 1] === p[b + 1] && p[a + 2] === p[b + 2] && q[a] === q[b] && q[a + 1] === q[b + 1] && q[a + 2] === q[b + 2] && (!c || c[a] === c[b] && c[a + 1] === c[b + 1] && c[a + 2] === c[b + 2]) && f[i * 4] === f[k * 4] && f[i * 4 + 1] === f[k * 4 + 1] && f[i * 4 + 2] === f[k * 4 + 2] && f[i * 4 + 3] === f[k * 4 + 3] && (!uv || uv[i * 2] === uv[k * 2] && uv[i * 2 + 1] === uv[k * 2 + 1])) break; }
    if (j < 0) { table[s] = j = kept; pick[kept++] = i; } index[used++] = j;
  }
  const take = (a, w, T = a.constructor) => { const o = new T(kept * w); for (let i = 0; i < kept; i++) for (let k = 0; k < w; k++) o[i * w + k] = a[pick[i] * w + k]; return o; };
  return { index: kept < 65536 ? Uint16Array.from(index.subarray(0, used)) : index.slice(0, used), p: take(p, 3, Float32Array), n: take(n, 3, Float32Array), c: c && take(c, 3, Float32Array), f: take(f, 4), uv: uv && take(uv, 2, Float32Array) };
}
export function geometryOf(soup) {
  const { p, n, c, f, uv, index } = weld(soup);
  const g = new THREE.BufferGeometry(), count = p.length / 3, rest = new Int16Array(count * 4), own = soup.own; g.setIndex(new THREE.BufferAttribute(index, 1)); const set = (name, a, k, norm = false) => g.setAttribute(name, new THREE.BufferAttribute(a, k, norm));
  if (!own) for (let i = 0; i < count; i++) { for (let k = 0; k < 3; k++) rest[i * 4 + k] = Math.round(p[i * 3 + k] / REST * 32767); rest[i * 4 + 3] = 32767; }
  set('position', p, 3); set('normal', n, 3); if (c) set('color', c, 3);
  set('finish', f, 4, true); set('rest', rest, 4, true); if (uv) set('uv', uv, 2); return g;
}
