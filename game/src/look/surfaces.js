// The detailed look's shared surfaces: twelve tiling pictures in two array textures and a picture of cracks and noise,
// and the shader functions that read them. Every surface has the same mean colour, so it only adds detail to the colour
// the map already has: near and far keep agreeing. tools/build_look.py makes the files.
import * as THREE from '../../vendor/three/three.module.js';

import { picture, replaceTexture } from './pictures.js';

export const LAYERS = ['grass', 'dry', 'soil', 'forest', 'gravel', 'rock', 'asphalt', 'dirt', 'concrete', 'brick', 'stucco', 'shingle'];
const N = 1024, BASE = new URL('../../assets/look/', import.meta.url).href;

// shared by every material of the look; main values are set once a frame by pipeline.js
export const U = {
  lkColor: { value: null }, lkShape: { value: null }, lkMarks: { value: null },
  lkAnchor: { value: new THREE.Vector2() },       // (m) taken off world positions: short numbers stay exact far from the middle
  // lkNear: how much sooner the pictures give way to the plain surface (1; Low more)
  lkNear: { value: 1 },
  lkWet: { value: 0 }, lkRain: { value: 0 }, lkTime: { value: 0 },
  lkZenith: { value: new THREE.Color() }, lkSkyMid: { value: new THREE.Color() }, lkHaze: { value: new THREE.Color() }, lkLand: { value: new THREE.Color() },
  lkGlow: { value: new THREE.Color() }, lkGlowDir: { value: new THREE.Vector3(0, 1, 0) }, lkGlowPower: { value: 0 }, lkSun: { value: new THREE.Color() }, lkCover: { value: 0 }, lkAbove: { value: new THREE.Color() }, lkBelow: { value: new THREE.Color() },
};
export const ANCHOR = 1024;                        // every surface's tile size divides this

function upload(renderer, uniform, texture, srgb = false) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true; texture.anisotropy = 8;
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
  replaceTexture(renderer, uniform, texture);
}
function layers(renderer, colour, shape, size) {
  const c = new THREE.DataArrayTexture(colour, size, size, LAYERS.length);
  const s = new THREE.DataArrayTexture(shape, size, size, LAYERS.length); s.format = THREE.RGFormat;
  upload(renderer, U.lkColor, c, true); upload(renderer, U.lkShape, s);
}
export function neutralSurfaces(renderer) {
  // 137 sRGB is .25 linear: neutral after the material's 4x multiplier.
  layers(renderer, new Uint8Array(4 * LAYERS.length).fill(137), new Uint8Array(2 * LAYERS.length).fill(128), 1);
  upload(renderer, U.lkMarks, new THREE.DataTexture(new Uint8Array([128,128,128,255]), 1, 1));
}
export async function loadSurfaces(renderer) {
  const n = N * N, count = LAYERS.length, colour = new Uint8Array(n * 4 * count), shape = new Uint8Array(n * 2 * count);
  const marks = picture(BASE + 'marks.webp');
  await Promise.all(LAYERS.map(async (_, layer) => {
    const [c, s] = await Promise.all([picture(BASE + `${layer}c.webp`, N, N), picture(BASE + `${layer}n.webp`, N, 3 * N)]);
    const a = layer * n * 4, b = layer * n * 2;
    if (!c || !s) { colour.fill(137, a, a + n * 4); shape.fill(128, b, b + n * 2); return; }
    const from = c.data, at = s.data;
    for (let i = 0; i < n; i++) {
      const k = i * 4;
      colour[a + k] = from[k]; colour[a + k + 1] = from[k + 1]; colour[a + k + 2] = from[k + 2]; colour[a + k + 3] = at[(i + 2 * n) * 4];
      shape[b + i * 2] = at[k]; shape[b + i * 2 + 1] = 255 - at[(i + n) * 4];      // y along v, which counts downwards
    }
  }));
  layers(renderer, colour, shape, N);
  const m = await marks;
  if (m) upload(renderer, U.lkMarks, new THREE.DataTexture(m.data, m.width, m.height));
}

// ---- the sky as a colour for any direction: what the backdrop draws (farterrain.js), with soft clouds, and land below it
export const SKY = `
uniform vec3 lkZenith, lkSkyMid, lkHaze, lkLand, lkGlow, lkGlowDir; uniform float lkGlowPower, lkCover;
vec3 lkGlowOn(vec3 c, vec3 ray) {
  float d = max(dot(ray, lkGlowDir), 0.0), side = 0.5 + 0.5 * dot(normalize(ray.xz + 1e-5), normalize(lkGlowDir.xz + 1e-5));
  float band = exp(-7.0 * abs(ray.y)) * side * side * (1.0 - smoothstep(0.1, 0.6, lkGlowDir.y));
  return mix(c, lkGlow, min(0.92, lkGlowPower * (0.45 * pow(d, 60.0) + 0.42 * pow(d, 7.0) + 0.62 * band)));
}
vec3 lkAir(vec3 ray) { return lkGlowOn(mix(mix(lkHaze, lkSkyMid, smoothstep(0.02, 0.34, ray.y)), lkZenith, 0.85 * smoothstep(0.14, 1.0, ray.y)), ray); }`;

// fine (Ultra): the pictures at their sharpest at a flat angle, dear; '' (High): one look-up each; plain (Medium, Low): small
// shaders of their own (plain.js). Compiled in, not chosen while drawing: a graphics chip runs a long shader slowly even
// where nearly all of it is skipped. pipeline.js sets it with the level.
export const quality = { tier: '' }, tierOf = level => level === 'ultra' ? 'fine' : level === 'high' ? '' : 'plain';
export const PARS = `
uniform highp sampler2DArray lkColor, lkShape; uniform sampler2D lkMarks;
uniform float lkWet, lkRain, lkTime, lkNear;
varying vec3 vLk;
${SKY}
// What a mirror sees: the sky with soft clouds, down to a low, smooth line of land. Nothing here knows what really stands
// there, so nothing may look like something: no treetops, no hills. (Ultra adds the real things from the picture itself.)
float lkLine = 0.018;                                // the land's height: sine of the angle to its middle
bool lkFlat = false;                                 // lying level (water): it never mirrors what is below the horizon
vec3 lkMirror(vec3 ray, float rough) {
  float up = lkFlat ? abs(ray.y) : ray.y, soft = lkLine + rough * 0.3; vec3 air = lkAir(vec3(ray.x, abs(ray.y), ray.z));
  float cloud = smoothstep(0.5, 0.75, textureLod(lkMarks, ray.xz / (abs(ray.y) + 0.25) * 0.11, 1.0 + rough * 7.0).g);
  air = mix(air, mix(lkHaze, vec3(1.0) * dot(lkHaze, vec3(0.33)) * 1.25, 0.6), cloud * 0.5 * smoothstep(0.02, 0.3, up));
  return mix(lkLand, air, smoothstep(lkLine - soft, lkLine + soft, up));
}
// how much of this pixel (w wide) lies in the last part of a pattern that repeats every 1: never flickers or breaks up
float lkBandUp(float t, float part) { return floor(t) * part + max(fract(t) - 1.0 + part, 0.0); }
float lkBand(float t, float w, float part) { w = max(w, 1e-4); return (lkBandUp(t + 0.5 * w, part) - lkBandUp(t - 0.5 * w, part)) / w; }
// The marks picture where p / size is looked up: its level of detail follows from metres per pixel, measured once
// (lkSpan(p)) at the top. Look-ups that measure for themselves may not stand in a branch: every branch would then be
// worked out for every pixel (Direct3D). size2: the size as a power of two.
float lkPx = 0.0;
void lkSpan(vec2 dx, vec2 dy) { lkPx = 0.25 * log2(max(dot(dx, dx) * dot(dy, dy), 1e-16)) + 9.0; }
vec4 lkMark(vec2 uv, float size2) { return textureLod(lkMarks, uv, lkPx - size2); }
struct Surf { vec3 tint; vec2 n; float h; };        // tint: 1 on average; n: slope in x and y of the picture; h: 0 low .. 1 high
float lkLod(vec2 dx, vec2 dy) { return 0.25 * log2(max(dot(dx, dx) * dot(dy, dy), 1e-16)); }
Surf lkTap(float layer, vec2 uv, vec2 dx, vec2 dy) {
  #ifdef LK_FINE
  vec4 a = textureGrad(lkColor, vec3(uv, layer), dx, dy); vec2 b = textureGrad(lkShape, vec3(uv, layer), dx, dy).xy;
  #else
  // at a flat angle between the sharp and the smooth choice: a grain finer than a pixel is faint in these pictures anyway
  float l = lkLod(dx, dy) + 10.35; vec4 a = textureLod(lkColor, vec3(uv, layer), l); vec2 b = textureLod(lkShape, vec3(uv, layer), l + 0.3).xy;
  #endif
  return Surf(a.rgb * 4.0, b * 2.0 - 1.004, a.a);
}
// the same picture shifted from place to place, so it never repeats; pick: slow noise that says where
Surf lkFree(float layer, vec2 uv, vec2 dx, vec2 dy, float pick) {
  float k = pick * 9.0, i = floor(k), f = k - i;
  vec2 p = fract(sin(vec2(12.7, 78.2) * (i + 1.0)) * 437.58), q = fract(sin(vec2(12.7, 78.2) * (i + 2.0)) * 437.58);
  Surf a = lkTap(layer, uv + (f > 0.7 ? q : p), dx, dy);
  if (f >= 0.3 && f <= 0.7) {
    Surf b = lkTap(layer, uv + q, dx, dy); float w = smoothstep(0.35, 0.65, f + (b.h - a.h) * 0.12);
    a = Surf(mix(a.tint, b.tint, w), mix(a.n, b.n, w), mix(a.h, b.h, w));
  }
  return a;
}
// ---- light: diffuse as before, plus the sun's and the lamps' highlight and what the surface mirrors
float lkRough = 0.9, lkF0 = 0.04, lkShine = 1.0, lkAO = 1.0, lkShare = 0.0;      // lkShare: how much this place mirrors
`;
// after the lights: small shade in the hollows, and the sky mirrored
export const FINISH = `
	reflectedLight.indirectDiffuse *= lkAO; if (lkShine > 0.0) {
		reflectedLight.directDiffuse *= mix(1.0, lkAO, 0.35);
		vec3 lkView = normalize(vViewPosition), lkTo = inverseTransformDirection(reflect(-lkView, normal), viewMatrix);
		float lkEdge = pow(1.0 - clamp(dot(normal, lkView), 0.0, 1.0), 5.0), lkSmooth = 1.0 - lkRough;
		float lkBack = (lkF0 + (max(lkSmooth, lkF0) - lkF0) * lkEdge) * lkShine; lkShare = clamp(lkBack, 0.0, 1.0);
		if (lkBack > 0.004 && lkRough < 0.7) reflectedLight.indirectSpecular += lkMirror(lkTo, lkRough) * lkBack * lkAO * (1.0 - smoothstep(0.5, 0.7, lkRough));
	}
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;`;
export const LIGHT = THREE.ShaderChunk.lights_lambert_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
  `reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
	if (lkShine > 0.0 ) {
		vec3 h = normalize(directLight.direction + geometryViewDir); float a = max(lkRough * lkRough, 0.004), a2 = a * a;
		float nh = saturate(dot(geometryNormal, h)), nv = saturate(dot(geometryNormal, geometryViewDir)) + 1e-4, d = nh * nh * (a2 - 1.0) + 1.0;
		float vis = 0.5 / max(mix(2.0 * dotNL * nv, dotNL + nv, a), 1e-4), f = lkF0 + (1.0 - lkF0) * pow(1.0 - saturate(dot(directLight.direction, h)), 5.0);
		reflectedLight.directSpecular += irradiance * min(a2 / (PI * d * d) * vis * f * lkShine, 40.0);
	}`);
