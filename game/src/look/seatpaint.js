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
  grain = new THREE.DataTexture(out, N, N); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.magFilter = THREE.LinearFilter; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.generateMipmaps = true; grain.anisotropy = 2; grain.needsUpdate = true; return grain;
}

// uSeat: view → cabin directions, uEye: the eye in the cabin. One picture is read once per pixel, whatever the surface:
// reads or slopes inside the branches below would all be paid by every pixel.
const PARS = `
varying vec4 vFin; varying vec3 vOwn, vOwnUp, vCab; uniform sampler2D uGrain; uniform vec2 uShiny; uniform mat3 normalMatrix, uSeat; uniform vec4 uRoom, uRoof; uniform vec3 uLamp, uEye; uniform float uGlow, uBounce;
float sKind, sHard, sGloss, sShade; vec3 sF0, sShine;
// is the way from here to the light free? room: half width, sill, roof, 1 / soft edge; roof: half width, back, front, how closed
float sOpen(vec3 view) {
  vec3 d = uSeat * view, p = vCab; vec2 q = p.xz + d.xz * ((uRoom.z - p.y) / max(d.y, 0.02));
  float lid = saturate(min(uRoof.x - abs(q.x), min(q.y - uRoof.y, uRoof.z - q.y)) * uRoom.w + 0.5) * uRoof.w;
  float s = (uRoom.x - p.x * sign(d.x)) / max(abs(d.x), 0.02);
  return (1.0 - lid) * saturate((p.y + d.y * s - uRoom.y) * uRoom.w + 0.5) * saturate(d.y * 14.0 + 0.2);
}`;
const LIGHT = `
void RE_Direct_Seat( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 light = saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color; reflectedLight.directDiffuse += light * BRDF_Lambert( material.diffuseColor );
  sShine += light * sF0 * (pow( saturate( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ) ), sHard ) * (sHard + 8.0) * 0.0398);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Seat
`;
const COLOUR = `#include <color_fragment>
float sCode = vFin.w * 15.9375 + 0.001; sKind = floor(sCode); sShade = min((sCode - sKind) * 1.0667, 1.0); vec3 sUp = abs(vOwnUp), sSlope = vec3(0.0); float sFlat = step(max(sUp.x, sUp.z), sUp.y), sSide = step(sUp.z, sUp.x) * (1.0 - sFlat);
vec2 sAt = mix(mix(vOwn.xy, vOwn.zy, sSide), vOwn.xz, sFlat), sWide = sKind > 9.5 ? vec2(8.0) : sKind > 8.5 ? vec2(1.6) : sKind > 5.5 && sKind < 6.5 ? vec2(2.0, 60.0) : sKind > 2.5 ? vec2(26.0) : vec2(34.0);
vec4 sPic = texture2D(uGrain, sAt * sWide); float sRough = vFin.x, sMetal = vFin.y; sGloss = vFin.z;
#ifdef USE_MAP
{ float hi = max(sampledDiffuseColor.r, max(sampledDiffuseColor.g, sampledDiffuseColor.b)), lo = min(sampledDiffuseColor.r, min(sampledDiffuseColor.g, sampledDiffuseColor.b)), bare = uShiny.y * smoothstep(uShiny.x * 0.75, uShiny.x * 1.15, hi) * smoothstep(0.62, 0.78, lo / max(hi, 0.001)); sMetal = max(sMetal, bare); sRough = mix(sRough, 0.26, bare); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62) + 0.3 * diffuseColor.rgb, bare * 0.7); }
#endif
if (sKind < 2.5) { vec2 g = (sPic.rg - 0.502) * (sKind < 0.5 ? 0.0 : 0.46); sSlope = mix(mix(vec3(g, 0.0), vec3(0.0, g.y, g.x), sSide), vec3(g.x, 0.0, g.y), sFlat); }
else if (sKind < 3.5) diffuseColor.rgb *= 0.55 + 0.62 * sPic.b;
else if (sKind > 4.5 && sKind < 5.5) { vec2 q = floor(sAt * 330.0); float f = saturate(1.35 - 0.55 * vViewPosition.z), a = step(0.5, fract((q.x + q.y) * 0.25)); diffuseColor.rgb *= mix(1.0, 0.62 + 0.80 * a, f); sGloss *= mix(1.0, 0.75 + 0.5 * a, f); }
else { vec2 k = sKind < 4.5 ? vec2(0.80, 0.40) : sKind < 6.5 ? vec2(0.90, 0.20) : sKind < 7.5 ? vec2(0.92, 0.16) : sKind > 9.5 ? vec2(0.62, 0.70) : sKind > 8.5 ? vec2(0.86, 0.26) : vec2(1.0, 0.0); diffuseColor.rgb *= k.x + k.y * sPic.a; }
vec3 sBase = diffuseColor.rgb; sF0 = mix(vec3(0.02 + 0.06 * sGloss), sBase, sMetal); diffuseColor.rgb *= 1.0 - sMetal * 0.92; sHard = exp2(9.5 - 8.0 * min(sRough, 0.97)); sShine = vec3(0.0);`;
const END = `{
  vec3 n = uSeat * normal, e = normalize(uEye - vCab); float ne = dot(n, e), up = 2.0 * ne * n.y - e.y, soft = 0.10 + 0.55 * sRough;
  float bright = saturate((up + 0.10 + soft) / (0.16 + 2.0 * soft)) * (1.0 - 0.9 * uRoof.w * saturate((up - 0.34 + soft * 0.4) / (0.16 + 1.4 * soft)));
  vec3 around = vec3(mix(0.42, 0.20, uRoof.w) * (0.4 + 0.6 * saturate(up + 0.6)) + bright);
  #if NUM_HEMI_LIGHTS > 0
  around *= hemisphereLights[0].skyColor * 0.36;
  #endif
  float shiny = max(sGloss, sMetal), w = 1.0 - saturate(ne), w2 = w * w; vec3 f = sF0 + max(vec3(1.0 - sRough) - sF0, 0.0) * (w2 * w2 * w * (0.25 + 0.75 * shiny));
  outgoingLight += (sShine + f * around * mix(0.55, 1.0, shiny)) * sShade;
  if (emissive.r + emissive.g + emissive.b > 0.0) { vec3 l = uLamp - vCab; float far = dot(l, l); outgoingLight += sBase * emissive * (uGlow * 2.6 * exp(-far * 5.0) * (0.35 + 0.65 * saturate(dot(n, l) * inversesqrt(far + 1e-4)))) - emissive * min(uGlow, 0.7); }
}
#include <opaque_fragment>`;

// mat: a MeshLambertMaterial with corner colours; room: the shared numbers of its cabin (cabinRoom below); glow: how much its night light gathers near the dials
export function paintSeat(mat, room, glow = 26) {
  if (mat.userData.seat) return mat; mat.userData.seat = true; mat.flatShading = false; const was = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  const old = was.toString() === THREE.Material.prototype.onBeforeCompile.toString() ? null : was;
  mat.onBeforeCompile = (s, r) => {
    old?.call(mat, s, r); Object.assign(s.uniforms, room.uniforms); s.uniforms.uGrain = { value: grainPicture() }; s.uniforms.uGlow = { value: glow }; s.uniforms.uShiny = { value: new THREE.Vector2(...(mat.userData.shiny || [1, 0])) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; uniform mat4 uCabin; varying vec4 vFin; varying vec3 vOwn, vOwnUp, vCab;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFin = finish; vOwn = position; vOwnUp = normal; vCab = (uCabin * (modelMatrix * vec4(position, 1.0))).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>${PARS}`).replace('#include <lights_lambert_pars_fragment>', `#include <lights_lambert_pars_fragment>${LIGHT}`).replace('#include <color_fragment>', COLOUR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + normalMatrix * sSlope);')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= mix( uBounce * sShade, 1.0, sOpen( directLight.direction ) );'))
      .replace('#include <opaque_fragment>', END);
  };
  mat.customProgramCacheKey = () => `seat-look ${old ? key : ''}`; mat.needsUpdate = true; return mat;
}
// (a part with a picture of its own: its bright grey dots are bare metal, material.userData.shiny = [how bright, how much], carinside.js)
// room: { x: half width at the sill, sill, roof: height, over: [half width, back, front], open: no roof, lamp: middle of the dials }; group: the cabin
export function cabinRoom(group, { x = .8, sill = .4, roof = .9, over = [.6, -1, .1], open = false, lamp = [0, 0, 0], soft = .035, bounce = .28, mid = 0 } = {}) {
  const uCabin = { value: new THREE.Matrix4() }, uSeat = { value: new THREE.Matrix3() }, uEye = { value: new THREE.Vector3() }, m = new THREE.Matrix4(); let frame = -1;
  const uniforms = { uCabin, uSeat, uEye, uRoom: { value: new THREE.Vector4(x, sill, roof, .5 / soft) }, uRoof: { value: new THREE.Vector4(over[0], over[1], over[2], open ? 0 : 1) }, uLamp: { value: new THREE.Vector3(...lamp) }, uBounce: { value: bounce } };
  return { uniforms, follow(renderer, camera) { const f = renderer.info.render.frame; if (f === frame) return; frame = f; uCabin.value.copy(group.matrixWorld).invert(); uCabin.value.elements[12] -= mid; uSeat.value.setFromMatrix4(m.multiplyMatrices(uCabin.value, camera.matrixWorld)); uEye.value.setFromMatrixPosition(m); } };
}
