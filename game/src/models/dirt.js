// Dirt that builds up on a vehicle: dust from dry dirt, mud from wet dirt, snow in winter; rain, water, a wash or a reset
// takes it off. stepSoil is pure and only for looks (grip never reads it). soilModel paints it in the shader of the
// model's own paint, from one uniform per model: no pictures, no extra drawing. A clean model looks exactly as before.
import * as THREE from 'three';

export const newSoil = () => ({ dust: 0, mud: 0, snow: 0 });
export const clearSoil = s => { s.dust = s.mud = s.snow = 0; return s; };
// how fast each surface dirties a car: grass, forest floor, trail, asphalt, gravel, water, concrete, running track
const LOOSE = [.35, .6, 1, 0, .8, 0, 0, .15];
const FULL_KM = { dust: 2.4, mud: .9, snow: 1.2 };                 // km on a trail until it is as dirty as it gets
const clamp = x => Math.max(0, Math.min(1, x));
// where: { surface (class), speed (m/s), grounded, wetness 0..1 (the ground), rain 0..1 (falling now), snow 0..1 (lying),
// snowing: what falls is snow (in winter rain falls on lying snow too) }
export function stepSoil(s, where, dt) {
  const { surface, speed = 0, grounded = false, wetness = 0, rain = 0, snow = 0, snowing = snow > .05 } = where;
  if (surface === 5 && grounded) {                                   // a ford or a skim over a pond
    const k = Math.exp(-dt * (.25 + speed * .05)); s.dust *= k; s.mud *= k; s.snow *= k; return s;
  }
  const km = grounded ? Math.min(speed, 60) * dt / 1000 : 0, loose = LOOSE[surface] || 0, wet = clamp(wetness * 1.6), lying = clamp(snow * 1.4);
  s.dust = clamp(s.dust + km * loose * (1 - wet) * (1 - lying) / FULL_KM.dust);
  s.mud = clamp(s.mud + km * loose * wet * (1 - lying * .7) / FULL_KM.mud);
  s.snow = clamp(s.snow + km * lying * (.4 + .6 * Math.min(1, loose + .2)) / FULL_KM.snow + (rain > .1 && snowing ? rain * dt / 90 : 0));
  if (snow < .05) s.snow = clamp(s.snow - dt / 25);                  // melts
  if (rain > .1 && !snowing) {                                     // washed by the rain: dust quickly, mud slowly
    s.dust = clamp(s.dust - rain * dt / 25); s.mud = clamp(s.mud - rain * dt / (loose ? 240 : 70));
  }
  return s;
}

const lin = hex => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
const NOISE = /* glsl */`
float soilHash(vec3 p) { p = fract(p * .3183099 + vec3(.1, .2, .3)); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float soilNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(soilHash(i), soilHash(i + vec3(1,0,0)), f.x), mix(soilHash(i + vec3(0,1,0)), soilHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(soilHash(i + vec3(0,0,1)), soilHash(i + vec3(1,0,1)), f.x), mix(soilHash(i + vec3(0,1,1)), soilHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;
const HEAD = `\nuniform vec3 uSoil; varying vec3 vSoilAt; varying vec3 vSoilUp;${NOISE}`;
// the wheel version of PAINT below for wheels drawn as a blur (wheelblur.js): the same amounts from ready-made noise;
// \`soft\` widens the edges, as smeared patches have none
export const soilGLSL = { noise: NOISE, wheel: (soil, n1, n2, soft) => `
  float n1 = ${n1}, n2 = ${n2}, soft = ${soft};
  diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#b39a72')} * (.86 + .28 * n2), ${soil}.x * clamp(.767 + (n1 - .5) * .35, 0., .88));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#4a3522')} * (.75 + .5 * n2), .94 * smoothstep(1.02 - ${soil}.y * .72 - soft, 1.1 - ${soil}.y * .72 + soft, .8925 + (n1 - .5) * .7 + (n2 - .5) * .45) * smoothstep(0., .15, ${soil}.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#eef3f8')}, .95 * smoothstep(.86 - ${soil}.z * .62 - soft, 1.02 - ${soil}.z * .62 + soft, .25 + n1 * .5 + n2 * .16) * smoothstep(0., .1, ${soil}.z));` };
// low and to the back is dirtiest; a wheel (uv-less, spinning) is dirty all over
const PAINT = wheel => /* glsl */`
if (uSoil.x + uSoil.y + uSoil.z > .004) {
  float n1 = soilNoise(vSoilAt * 5.), n2 = soilNoise(vSoilAt * 19.), up = clamp(vSoilUp.y, 0., 1.);
  float low = ${wheel ? '.85' : '1. - smoothstep(-.22, .62, vSoilAt.y)'}, tail = ${wheel ? '0.' : 'smoothstep(-1.2, -2.2, vSoilAt.z)'};
  float dust = uSoil.x * clamp(.24 + .62 * low + .3 * tail + .2 * up + (n1 - .5) * .35, 0., .88);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#b39a72')} * (.86 + .28 * n2), dust);
  float cover = low * 1.05 + tail * .35 + (n1 - .5) * .7 + (n2 - .5) * .45;
  float mud = smoothstep(1.02 - uSoil.y * .72, 1.1 - uSoil.y * .72, cover) * smoothstep(0., .15, uSoil.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#4a3522')} * (.75 + .5 * n2), mud * .94);
  float lie = ${wheel ? '.25 + n1 * .5' : 'max(smoothstep(.45, .85, up) * (.55 + .5 * n1), (low * .75 + tail * .5) * (.35 + n1 * .8))'};
  diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#eef3f8')}, smoothstep(.86 - uSoil.z * .62, 1.02 - uSoil.z * .62, lie + n2 * .16) * smoothstep(0., .1, uSoil.z) * .95);
}`;
// for materials with a shader of their own (look/vehiclepaint.js): they carry the same dirt and are told of it by takeSoil
export const SOIL_HEAD = `uniform vec3 uSoil;${NOISE}`, soilPaint = PAINT;
function patch(material, uSoil, wheel) {
  if (material.takeSoil) { material.takeSoil(uSoil, wheel); return; }
  if (material.userData.soil) return; material.userData.soil = true;
  material.onBeforeCompile = shader => {
    shader.uniforms.uSoil = uSoil;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSoilAt; varying vec3 vSoilUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSoilAt = position; vSoilUp = normal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>${HEAD}`).replace('#include <color_fragment>', `#include <color_fragment>${PAINT(wheel)}`);
  };
  material.customProgramCacheKey = () => wheel ? 'soil-wheel' : 'soil-body';
}
// Let a type model get dirty: its painted and fixed parts under the body, and its wheels. Materials, so call it once when
// the model is built (cosmetics.js replaces tyre materials with copies: it calls this again for those).
export function soilModel(model) {
  const u = model.userData.soil ||= { value: new THREE.Vector3() };
  const wheels = new Set(); for (const w of model.userData.wheels || []) w.spin.traverse(o => { if (o.isMesh) { wheels.add(o); patch(o.material, u, true); } });
  model.userData.bodyPivot?.traverse(o => { if (o.isMesh && !wheels.has(o) && (o.material.isMeshLambertMaterial || o.material.takeSoil) && !o.material.transparent && !o.userData.noSoil && !/^vehicle-|^cosmetic-/.test(o.name)) patch(o.material, u, false); });
  return u;
}
export const showSoil = (model, s) => model.userData.soil?.value.set(s.dust, s.mud, s.snow);
