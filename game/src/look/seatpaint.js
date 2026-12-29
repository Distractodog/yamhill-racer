// The detailed look's surface for everything seen from the seat: one cheap shader for a whole cabin. It is put on the
// plain Lambert material that the old builders made (paintSeat below), so whoever holds that material (night light, glow of
// the roof) goes on working. Per corner it knows what it is made of (attribute `finish`: roughness, metal, gloss, kind)
// and how much shade lies there (baked into the colours by seats.js). It reads one small picture (grain) once.
//   Sun: no shadow picture. The way to the sun is followed out of the cabin: through the roof or a wall = shade, through
//   a window = light, so patches of sun move over the seats when you turn. The cabin is a row of numbers, see `room`.
//   Shine: one highlight per lamp and a guessed surrounding (bright windows, dark roof and floor) instead of a sky picture.
import * as THREE from 'three';

export const KIND = { plain: 0, grain: 1, leather: 2, cloth: 3, suede: 4, carbon: 5, brushed: 6, rubber: 7, stitch: 8, armour: 9, carpet: 10 };
// name → roughness, metal, gloss of a layer on top, kind
export const FINISH = {
  dash: [.70, 0, .10, KIND.grain], plastic: [.55, 0, .16, KIND.grain], gloss: [.16, 0, .60, 0], matt: [.95, 0, 0, 0], leather: [.48, 0, .24, KIND.leather], skin: [.62, 0, .10, KIND.plain], wood: [.40, 0, .40, KIND.brushed], gold: [.30, 1, 0, 0], cloth: [.95, 0, 0, KIND.cloth], felt: [.95, 0, 0, KIND.suede],
  suede: [.92, 0, 0, KIND.suede], carbon: [.28, 0, .55, KIND.carbon], steel: [.36, 1, 0, KIND.brushed], chrome: [.12, 1, 0, 0], alloy: [.42, .9, 0, 0], rubber: [.80, 0, .06, KIND.rubber], stitch: [.8, 0, 0, KIND.stitch], painted: [.42, 0, .30, 0], armour: [.60, .05, .10, KIND.armour], carpet: [1, 0, 0, KIND.carpet],
};
// the last byte holds the kind and, in its lower half, how open the place is (15 = no shade)
export const bytes = f => [f[0] * 255, f[1] * 255, f[2] * 255, f[3] * 16 + 15];

// 128² picture, made once: rg = slope of a leather's grain, b = weave, a = fine noise
let grain = null;
function grainPicture() {
  if (grain) return grain; const N = 128, out = new Uint8Array(N * N * 4), h = new Float32Array(N * N); let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, cells = [], G = 12;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) cells.push([(x + .15 + rnd() * .7) / G, (y + .15 + rnd() * .7) / G]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, cx = Math.floor(u * G), cy = Math.floor(v * G); let a = 9, b = 9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = (cx + i + G) % G, Y = (cy + j + G) % G, c = cells[Y * G + X]; let dx = Math.abs(c[0] - u), dy = Math.abs(c[1] - v); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const d = Math.hypot(dx, dy) * G; if (d < a) { b = a; a = d; } else if (d < b) b = d; } h[y * N + x] = Math.min(1, (b - a) * 2.2); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, at = (X, Y) => h[((Y + N) % N) * N + (X + N) % N], px = Math.floor(x / 4), py = Math.floor(y / 4), over = (px + py) & 1, q = over ? (y % 4 + .5) / 4 : (x % 4 + .5) / 4, r = over ? (x % 4 + .5) / 4 : (y % 4 + .5) / 4;
    out[i] = 128 + (at(x - 1, y) - at(x + 1, y)) * 110; out[i + 1] = 128 + (at(x, y - 1) - at(x, y + 1)) * 110; out[i + 2] = 255 * (.35 + .65 * Math.sin(q * Math.PI)) * (.8 + .2 * Math.sin(r * Math.PI)); out[i + 3] = rnd() * 255; }
  grain = new THREE.DataTexture(out, N, N); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.magFilter = THREE.LinearFilter; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.generateMipmaps = true; grain.anisotropy = 4; grain.needsUpdate = true; return grain;
}

const PARS = `
varying vec4 vFin; varying vec3 vOwn, vOwnUp, vCab, vEyeCab; uniform sampler2D uGrain; uniform mat3 normalMatrix; uniform mat4 uCabin; uniform vec4 uRoom, uRoof; uniform vec3 uLamp; uniform float uGlow, uBounce;
float sKind, sHard, sGloss, sShade; vec3 sF0, sShine;
// is the way from here to the light free? room: half width, sill, roof, soft edge; roof: half width, back, front, how closed
float sOpen(vec3 view) {
  vec3 d = mat3(uCabin) * (view * mat3(viewMatrix)), p = vCab; float up = max(d.y, 0.02), t = (uRoom.z - p.y) / up; vec2 q = p.xz + d.xz * t;
  float lid = smoothstep(uRoof.x + uRoom.w, uRoof.x - uRoom.w, abs(q.x)) * smoothstep(uRoof.y - uRoom.w, uRoof.y + uRoom.w, q.y) * smoothstep(uRoof.z + uRoom.w, uRoof.z - uRoom.w, q.y) * uRoof.w;
  float s = (uRoom.x - p.x * sign(d.x)) / max(abs(d.x), 0.02), wall = smoothstep(uRoom.y - uRoom.w, uRoom.y + uRoom.w, p.y + d.y * s);
  return (1.0 - lid) * wall * smoothstep(-0.02, 0.06, d.y);
}`;
const LIGHT = `
void RE_Direct_Seat( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float nl = saturate( dot( geometryNormal, directLight.direction ) ); vec3 light = nl * directLight.color; reflectedLight.directDiffuse += light * BRDF_Lambert( material.diffuseColor );
  float nh = saturate( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ) ); sShine += light * sF0 * (pow( nh, sHard ) * (sHard + 8.0) * 0.0398);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Seat
`;
const COLOUR = `#include <color_fragment>
sKind = floor(vFin.w * 15.9375 + 0.001); sShade = clamp((vFin.w * 15.9375 - sKind) * 1.0667, 0.0, 1.0); vec3 sUp = abs(vOwnUp), sSlope = vec3(0.0); vec2 sAt = sUp.y > max(sUp.x, sUp.z) ? vOwn.xz : sUp.x > sUp.z ? vOwn.zy : vOwn.xy;
vec4 sPic = texture2D(uGrain, sAt * (sKind > 9.5 ? 8.0 : sKind > 2.5 && sKind < 3.5 ? 26.0 : sKind > 3.5 ? 26.0 : 34.0)); float sRough = vFin.x, sMetal = vFin.y; sGloss = vFin.z;
if (sKind < 0.5) {}
else if (sKind < 2.5) { vec2 g = (sPic.rg - 0.502) * (sKind < 1.5 ? 0.50 : 0.42); sSlope = sUp.y > max(sUp.x, sUp.z) ? vec3(g.x, 0.0, g.y) : sUp.x > sUp.z ? vec3(0.0, g.y, g.x) : vec3(g, 0.0); }
else if (sKind < 3.5) diffuseColor.rgb *= 0.55 + 0.62 * sPic.b;
else if (sKind < 4.5) diffuseColor.rgb *= 0.80 + 0.40 * sPic.a;
else if (sKind < 5.5) { vec2 q = sAt * 330.0; float f = 1.0 - smoothstep(0.25, 0.9, max(fwidth(q.x), fwidth(q.y))), a = step(0.5, fract((floor(q.x) + floor(q.y)) * 0.25)); diffuseColor.rgb *= mix(1.0, 0.62 + 0.80 * a, f); sGloss *= mix(1.0, 0.75 + 0.5 * a, f); }
else if (sKind < 6.5) { float s = texture2D(uGrain, vec2(sAt.x * 2.0, sAt.y * 60.0)).a; diffuseColor.rgb *= 0.90 + 0.20 * s; sRough += 0.10 * (s - 0.5); }
else if (sKind < 7.5) diffuseColor.rgb *= 0.92 + 0.16 * sPic.a;
else if (sKind > 9.5) diffuseColor.rgb *= 0.62 + 0.70 * sPic.a;
else if (sKind > 8.5) { float w = texture2D(uGrain, sAt * 2.3).a * 0.5 + texture2D(uGrain, sAt * 0.7).a * 0.5; diffuseColor.rgb *= 0.86 + 0.26 * w; }
vec3 sBase = diffuseColor.rgb; sF0 = mix(vec3(0.02 + 0.06 * sGloss), sBase, sMetal); diffuseColor.rgb *= 1.0 - sMetal * 0.92; float sSmooth = 1.0 - min(sRough, 0.97); sHard = exp2(1.5 + 8.0 * sSmooth); sShine = vec3(0.0);`;
const END = `{
  vec3 n = normalize(mat3(uCabin) * (normal * mat3(viewMatrix))), e = normalize(vEyeCab - vCab), r = reflect(-e, n); float nv = saturate(dot(n, e)), soft = 0.10 + 0.55 * sRough;
  float bright = smoothstep(-0.10 - soft, 0.06 + soft, r.y) * mix(1.0, 1.0 - smoothstep(0.34 - soft * 0.4, 0.50 + soft, r.y), uRoof.w * 0.9);
  vec3 around = vec3(mix(0.42, 0.20, uRoof.w)) * (0.4 + 0.6 * saturate(r.y + 0.6)) + bright;
  #if NUM_HEMI_LIGHTS > 0
  around *= hemisphereLights[0].skyColor * 0.36;
  #endif
  vec3 f = sF0 + (vec3(max(1.0 - sRough, 0.04)) - min(sF0, vec3(1.0 - sRough))) * pow(1.0 - nv, 5.0) * (0.25 + 0.75 * max(sGloss, sMetal)); sShine *= sShade; sShine += f * around * mix(0.55, 1.0, max(sMetal, sGloss)) * sShade;
  vec3 l = uLamp - vCab; float far = dot(l, l); outgoingLight += sShine - emissive * min(uGlow, 0.7) + sBase * emissive * (uGlow * 2.6 * exp(-far * 5.0) * (0.35 + 0.65 * saturate(dot(n, normalize(l)))));
}
#include <opaque_fragment>`;

// mat: a MeshLambertMaterial with corner colours; room: the shared numbers of its cabin (cabinRoom below); glow: how much its night light gathers near the dials
export function paintSeat(mat, room, glow = 26) {
  if (mat.userData.seat) return mat; mat.userData.seat = true; mat.flatShading = false; const was = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  const old = was.toString() === THREE.Material.prototype.onBeforeCompile.toString() ? null : was;
  mat.onBeforeCompile = (s, r) => {
    old?.call(mat, s, r); Object.assign(s.uniforms, room.uniforms); s.uniforms.uGrain = { value: grainPicture() }; s.uniforms.uGlow = { value: glow };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; uniform mat4 uCabin; varying vec4 vFin; varying vec3 vOwn, vOwnUp, vCab, vEyeCab;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFin = finish; vOwn = position; vOwnUp = normal; vCab = (uCabin * (modelMatrix * vec4(position, 1.0))).xyz; vEyeCab = (uCabin * vec4(cameraPosition, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>${PARS}`).replace('#include <lights_lambert_pars_fragment>', `#include <lights_lambert_pars_fragment>${LIGHT}`).replace('#include <color_fragment>', COLOUR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + normalMatrix * sSlope);')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= mix( uBounce * sShade, 1.0, sOpen( directLight.direction ) );'))
      .replace('#include <opaque_fragment>', END);
  };
  mat.customProgramCacheKey = () => `seat-look ${old ? key : ''}`; mat.needsUpdate = true; return mat;
}
// room: { x: half width at the sill, sill, roof: height, over: [half width, back, front], open: no roof, lamp: middle of the dials }; group: the cabin
export function cabinRoom(group, { x = .8, sill = .4, roof = .9, over = [.6, -1, .1], open = false, lamp = [0, 0, 0], soft = .035, bounce = .28, mid = 0 } = {}) {
  const uCabin = { value: new THREE.Matrix4() }; let frame = -1;
  const uniforms = { uCabin, uRoom: { value: new THREE.Vector4(x, sill, roof, soft) }, uRoof: { value: new THREE.Vector4(over[0], over[1], over[2], open ? 0 : 1) }, uLamp: { value: new THREE.Vector3(...lamp) }, uBounce: { value: bounce } };
  return { uniforms, follow(renderer) { const f = renderer.info.render.frame; if (f === frame) return; frame = f; uCabin.value.copy(group.matrixWorld).invert(); uCabin.value.elements[12] -= mid; } };
}
