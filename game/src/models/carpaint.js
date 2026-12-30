// The skin of a car whose look is one picture (picturecar.js). The picture's green is the paint: it takes the Garage's body
// colour, stripes in the trim colour and the race number. Windows and lamps are found by their colour and place.
// PICTURE is shared by the two materials: PictureLambert here, and the detailed look's own (look/carskin.js).
// `his` coordinates: the car's own space (metres, the road at 0), as the picture was made; dents do not move them.
import * as THREE from 'three';
import { SOIL_HEAD, soilPaint } from './dirt.js';
import { mirrorFace } from './mirrorshapes.js';

export const PICTURE = {
  vertexHead: 'attribute vec4 rest; uniform mat4 uHis; varying vec3 vHis, vRest, vUpOwn; varying vec2 vPic;',
  vertex: 'vRest = rest.xyz * 8.0; vHis = (uHis * vec4(vRest, 1.0)).xyz; vUpOwn = normal; vPic = uv;',
  head: /* glsl */`
varying vec3 vHis; varying vec2 vPic; uniform sampler2D tCar, tMark; uniform vec3 uTrim, uDoor, uGlass, uBonnet; uniform vec2 uEnds; uniform vec4 uLamp, uChrome, uMirror; uniform vec3 uMirrorAt[2]; uniform mat4 uHis; uniform mat3 normalMatrix; uniform float uStyle, uStripes, uMark, uScuff;
float cPaint = 0.0, cGlass = 0.0, cLamp = 0.0, cChrome = 0.0, cBlack = 0.0, cMirror = 0.0; vec3 cGlow = vec3(0.0);
float yrBand(float d) { float w = max(fwidth(d), 0.0008); return smoothstep(w, -w, d); }`,
  // a door mirror's glass is flat, whatever the light directions of its corners say
  flat: '#include <normal_fragment_maps>\nif (cMirror > 0.0) { vec3 at = vHis.x > 0.0 ? uMirrorAt[0] : uMirrorAt[1]; normal = normalize(normalMatrix * (vec3(at.x * sign(vHis.x), at.y, -1.0) * mat3(uHis))); }',
  // diffuseColor.rgb is the body colour when this begins
  colour: /* glsl */`{
  vec4 c4 = texture2D(tCar, vPic); vec3 c = c4.rgb, p = vHis, n = normalize(vUpOwn); float mx = max(c.r, c.b), mn = min(c.g, min(c.r, c.b)), ax = abs(p.x), side = step(0.62, abs(n.x));
  float shut = c4.a; cPaint = smoothstep(0.22, 0.50, (c.g - mx) / max(c.g, 0.01)) * smoothstep(0.003, 0.015, c.g) * step(0.5, shut);
  float red = smoothstep(0.50, 0.75, (c.r - max(c.g, c.b)) / max(c.r, 0.02)) * smoothstep(0.03, 0.10, c.r) * step(p.z, uEnds.x + 0.75), white = (1.0 - cPaint) * smoothstep(0.22, 0.60, mn) * step(uEnds.y - 1.25, p.z);
  cGlass = (1.0 - cPaint) * (1.0 - red) * step(uGlass.x, p.y) * step(uGlass.y, p.z) * step(p.z, uGlass.z) * smoothstep(0.012, 0.028, mx); cGlass = max(cGlass, step(shut, 0.5)); white *= 1.0 - cGlass;
  if (uChrome.w > 0.0) { white *= step(length(vec2(min(abs(ax - uChrome.x), abs(ax - uChrome.y)), p.y - uChrome.z)), uChrome.w); cChrome = (1.0 - cPaint) * (1.0 - cGlass) * (1.0 - red) * (1.0 - smoothstep(0.0, 0.2, white)) * smoothstep(0.16, 0.42, mn); }
  // the glass of the door mirrors: the flat back wall of their housings
  if (ax > uMirror.x && ax < uMirror.y && p.y > uMirror.z && p.y < uMirror.w && n.z < -0.1) { vec3 at = p.x > 0.0 ? uMirrorAt[0] : uMirrorAt[1]; float g = step(abs(p.z - at.x * ax - at.y * p.y - at.z), 0.0028); c = mix(c, vec3(0.60, 0.65, 0.69), g); cPaint *= 1.0 - g; cGlass *= 1.0 - g; cChrome = max(cChrome, cMirror = g); }
  float bar = 0.0; if (uStyle > 3.5) bar = step(p.z, uEnds.x + 0.75) * step(n.z, -0.05) * (1.0 - cPaint) * yrBand(abs(ax - 0.72) - 0.20) * yrBand(abs(p.y - 0.47) - 0.018);
  else if (uStyle > 0.5 && uStyle < 1.5) bar = (1.0 - cPaint) * step(p.z, uEnds.x + 0.4) * step(n.z, -0.2) * yrBand(max(abs(ax - 0.40) - 0.18, abs(p.y - 0.685) - 0.055)) * step(0.35, fract(p.y * 36.0));
  red = max(red, bar);
  float s = 0.0;                                                              // stripes
  if (uStripes > 1.5) s = yrBand(abs(ax - 0.21) - 0.10) * (1.0 - side);
  else if (uStripes > 0.5 && uStyle > -0.5) {
    if (uStyle < 0.5) s = (yrBand(abs(p.y - 0.60 - 0.096 * p.z - 0.05 * sin(p.z * 1.6)) - 0.055) * side + yrBand(abs(ax - 0.52) - 0.045) * (1.0 - side) * step(0.35, n.y)) * step(-1.42, p.z);
    else if (uStyle < 1.5) s = (yrBand(abs(ax - 0.21) - 0.12) + yrBand(abs(ax - 0.375) - 0.012)) * (1.0 - side);
    else if (uStyle < 2.5) s = (yrBand(abs(p.x - 0.28) - 0.10) + yrBand(abs(p.x - 0.43) - 0.018)) * (1.0 - side) + yrBand(abs(p.y - 0.34 - p.z * 0.02) - 0.022) * side;
    else if (uStyle < 3.5) s = (yrBand(abs(p.z * 0.62 + p.y - 0.55) - 0.10) + yrBand(abs(p.z * 0.62 + p.y - 0.33) - 0.035)) * side + yrBand(abs(ax - 0.50) - 0.05) * (1.0 - side) * step(0.0, p.z);
    else s = yrBand(abs(p.z * 0.5 + p.y - 0.36) - 0.07) * side + yrBand(abs(ax - 0.10) - 0.055) * (1.0 - side) + yrBand(abs(p.z + 1.25 + ax * 0.6) - 0.09) * (1.0 - side);
  }
  vec3 col = mix(diffuseColor.rgb, uTrim, clamp(s, 0.0, 1.0));
  // the race number: on the doors, and on the bonnet with the liveries that are about it
  vec2 q = vec2((p.z - uDoor.x) * (p.x > 0.0 ? -1.0 : 1.0), p.y - uDoor.y) / uDoor.z; float on = step(0.5, abs(n.x)) * (uStyle > 3.5 ? step(0.5, ax) : 1.0);
  if (uMark > 0.5 && n.y > 0.5 && p.z > 0.0) { q = vec2(p.x, uBonnet.x - p.z) / uBonnet.y; on = 1.0; }
  if (abs(q.x) < 0.5 && abs(q.y) < 0.5) { vec4 m = texture2D(tMark, q + 0.5); col = mix(col, m.rgb, m.a * on); }
  float shade = clamp(c.g / 0.62, 0.0, 1.12);
  diffuseColor.rgb = mix(vec3(c.r, min(c.g, mx * 1.04), c.b) * mix(1.2, 0.1, cGlass) + 0.002, col * mix(0.30, 1.0, shade), cPaint); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.008, 0.011, 0.014), cGlass * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, clamp(c, 0.0, 1.0) * 0.86, cChrome);
  if (uScuff > 0.01) { float k = soilNoise(vec3(p.x * 9.0, p.y * 42.0, p.z * 7.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.44, 0.44), smoothstep(0.80 - 0.18 * uScuff, 0.86, k) * uScuff * 0.75 * cPaint); }
  cBlack = (1.0 - cPaint) * (1.0 - cGlass); cLamp = max(red, white);
  cGlow = vec3(1.0, 0.03, 0.012) * red * max(smoothstep(0.02, 0.35, c.r), step(0.01, bar)) * (0.05 + uLamp.y * 0.55 + uLamp.z * 3.2) + vec3(1.0, 0.95, 0.86) * white * white * (0.10 + uLamp.x * 1.3);
}`,
};

const blank = () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; };
let none = null; const marks = new Map();
// what a skin needs to know; `row`: the car's line in picturecar.js. picture: the shared { value: texture }
export function skinUniforms(row, picture, his, type) {
  none ||= blank(); const mirror = mirrorFace(type);
  return { tCar: picture, tMark: { value: none }, uHis: { value: his }, uTrim: { value: new THREE.Color('#ffffff') }, uDoor: { value: new THREE.Vector3(...row.door) }, uGlass: { value: row.clear ? new THREE.Vector3(9, 0, 0) : new THREE.Vector3(...row.glass) }, uBonnet: { value: new THREE.Vector3(...row.bonnet, 0) },
    uEnds: { value: new THREE.Vector2(...row.ends) }, uLamp: { value: new THREE.Vector4() }, uChrome: { value: new THREE.Vector4(...(row.chrome || [0, 0, 0, 0])) }, uMirror: { value: new THREE.Vector4(...mirror.box) }, uMirrorAt: { value: mirror.planes.map(q => new THREE.Vector3(...q)) }, uStyle: { value: row.style }, uStripes: { value: 1 }, uMark: { value: 0 }, uScuff: { value: 0 }, uSoil: { value: new THREE.Vector3() } };
}
// the Garage's choice, on the skin. trim: a colour already dimmed by dirt and rain
export function paintSkin(u, { livery, number, trim }) {
  u.uTrim.value.copy(trim); u.uStripes.value = livery === 'classic' ? 1 : livery === 'stripes' ? 2 : 0; u.uMark.value = livery === 'classic' || livery === 'stripes' ? 0 : 1;
  u.tMark.value = livery === 'classic' && u.uStyle.value < 0 ? none : mark(livery, number) || none;
}
const BADGE = { campus: ['#164a39', 'DELPHIAN'], trail: ['#b97027', 'TRAIL'], jet: ['#244f8c', 'SKY CAPTAIN'] };
function mark(livery, number) {
  if (typeof document === 'undefined') return null; const badge = BADGE[livery], key = `${badge ? livery : ''}/${number}`; let t = marks.get(key); if (t) return t;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.beginPath(); if (g.roundRect) g.roundRect(34, 44, 188, 168, 26); else g.rect(34, 44, 188, 168); g.fillStyle = badge ? badge[0] : '#f6f6f2'; g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = badge ? '#ffffff' : '#101216'; g.font = `900 ${badge ? 112 : 140}px system-ui, sans-serif`; g.fillText(number, 128, badge ? 116 : 136, 172); if (badge) { g.font = '700 24px system-ui, sans-serif'; g.fillText(badge[1], 128, 188, 172); }
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; marks.set(key, t); return t;
}

// The plain look's skin: the usual matt light, and a little of the sky in lacquer, glass and lamps
export class PictureLambert extends THREE.MeshLambertMaterial {
  constructor(uniforms) { super({ color: '#e8402f' }); this.skin = uniforms; this.picture = true; }
  copy(from) { super.copy(from); this.skin = from.skin; this.picture = true; return this; }
  takeSoil(u) { this.skin.uSoil = u; }
  customProgramCacheKey() { return 'yr-picture'; }
  onBeforeCompile(shader) {
    Object.assign(shader.uniforms, this.skin);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${PICTURE.vertexHead} varying vec3 vEyeAt;`).replace('#include <project_vertex>', `#include <project_vertex>\n${PICTURE.vertex} vEyeAt = -mvPosition.xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest, vUpOwn, vEyeAt;\n${SOIL_HEAD}\n#define vSoilAt vRest\n#define vSoilUp vUpOwn\n${PICTURE.head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PICTURE.colour}\nvec3 yrClean = diffuseColor.rgb;${soilPaint(false)}\nfloat yrDirty = clamp(length(diffuseColor.rgb - yrClean) * 5.0, 0.0, 1.0);`)
      .replace('#include <normal_fragment_maps>', PICTURE.flat).replace('#include <opaque_fragment>', `{
  vec3 eye = normalize(vEyeAt), r = inverseTransformDirection(reflect(-eye, normal), viewMatrix); float gloss = max(cPaint * 0.55, max(cGlass, cLamp * 0.7)) * (1.0 - yrDirty), f = 0.05 + 0.75 * pow(1.0 - max(dot(eye, normal), 0.0), 4.0);
  #if NUM_HEMI_LIGHTS > 0
  vec3 up = hemisphereLights[0].skyColor, low = hemisphereLights[0].groundColor; vec3 sky = mix(low * 0.35, mix(up * 0.75, up * 0.42, clamp(r.y, 0.0, 1.0)), smoothstep(-0.06, 0.06, r.y)); outgoingLight += sky * f * gloss; outgoingLight = mix(outgoingLight, outgoingLight * 0.25 + sky * diffuseColor.rgb * 1.25, cChrome * (1.0 - yrDirty));
  #endif
  #if NUM_DIR_LIGHTS > 0
  outgoingLight += directionalLights[0].color * pow(max(dot(reflect(-directionalLights[0].direction, normal), eye), 0.0), 90.0) * 0.22 * gloss;
  #endif
  outgoingLight += cGlow * (1.0 - 0.5 * yrDirty);
}
#include <opaque_fragment>`);
  }
}
