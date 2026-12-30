// The detailed look on the world's materials (groundlook.js `weathered` hands them over): ground, far land, roads, buildings
// and small things, water. Everything is decided from what each tile already has: the ground's colour and slope, a road's
// paint colours and width (look/roadkinds.js), a wall's kind (look/wallkinds.js). Nothing here knows a place.
import * as THREE from '../../vendor/three/three.module.js';
import { HAZE, onlyLit, shadeStill } from './film.js';
import { GROUND_PLAIN, PLAIN_FINISH, PLAIN_PARS, ROAD_PLAIN, WALLS_PLAIN } from './plain.js';
import { rear } from './fxlight.js';
import { FINISH, LIGHT, PARS, U, quality } from './surfaces.js';

const OUT = /vec3 outgoingLight = [^;]+;/;
const F = v => v.toFixed(1);

// The map's flat colours as they would be outdoors: less neon, never two places quite alike. Far and near land share it.
export const NATURAL = `
vec3 lkNatural(vec3 c, vec2 p) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), top = max(max(c.r, c.g), max(c.b, 1e-4)), low = min(c.r, min(c.g, c.b));
  float green = smoothstep(0.03, 0.3, (c.g - max(c.r, c.b)) / top), vivid = smoothstep(0.12, 0.45, (top - low) / top);
  float a = lkMark(p / 512.0, 9.0).g, b = lkMark(p / 128.0 + 0.31, 7.0).b, m = (a - 0.5) * 1.1 + (b - 0.5) * 0.7;
  vec3 grass = l * mix(vec3(0.72, 1.05, 0.40), vec3(1.06, 1.0, 0.48), clamp(0.30 + m * 1.7, 0.0, 1.0));
  vec3 earth = mix(vec3(l), c, 0.72);
  vec3 o = mix(earth, grass, green * 0.78);
  return o * mix(1.0, 0.80 + m * 0.34, vivid) * mix(1.0, 0.64, green);
}`;

const VARY = (extra = '') => shader => {
  Object.assign(shader.uniforms, U);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vLk; uniform vec2 lkAnchor;\n${extra}`)
    .replace('#include <project_vertex>', `#include <project_vertex>
	{ vec4 at = vec4(transformed, 1.0);
	#ifdef USE_INSTANCING
	  at = instanceMatrix * at;
	#endif
	  at = modelMatrix * at; vLk = vec3(at.x - lkAnchor.x, at.y, at.z - lkAnchor.y); }`);
};
// the old grain (world.js) only says where snow lies first: looked up only while there is some
const grain = shader => {
  shader.fragmentShader = shader.fragmentShader.replace(/float g1 = texture2D\(detailMap, ([^)]*)\)\.r;\s*float g2 = texture2D\(detailMap, ([^)]*)\)\.g;/, (_, a, b) => `float g1 = 0.5, g2 = 0.5;
	{ vec2 a = ${a}, b = ${b}, ax = dFdx(a), ay = dFdy(a), bx = dFdx(b), by = dFdy(b); if (snowCover > 0.0) { g1 = textureGrad(detailMap, a, ax, ay).r; g2 = textureGrad(detailMap, b, bx, by).g; } }`)
    .replace('#include <common>', '#include <common>\nuniform float snowCover;').replace('uniform float snowCover;\n#if defined( USE_SHADOWMAP )', '#if defined( USE_SHADOWMAP )');
};
// plain: the small version (plain.js), if this surface has one; always: it is enough on every level
const light = (shader, pars, plain, always = false) => {
  const small = plain && (always || quality.tier === 'plain');
  shader.fragmentShader = shadeStill(onlyLit(shader.fragmentShader)).replace('#include <lights_lambert_pars_fragment>', small ? `${PLAIN_PARS}\n${THREE.ShaderChunk.lights_lambert_pars_fragment}\n${plain}` : `${quality.tier === 'fine' ? '#define LK_FINE\n' : ''}${PARS}\n${LIGHT}\n${pars}`).replace(OUT, small ? PLAIN_FINISH : FINISH);
};

// Limit reflected headlight brightness on walls and kerbs. Keep lit
// windows independent of this roll-off so their reflections retain colour.
function softenLamps(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('vec3 outgoingLight = reflectedLight.directDiffuse', `
    float beam = max(max(reflectedLight.directDiffuse.r, reflectedLight.directDiffuse.g), reflectedLight.directDiffuse.b);
    reflectedLight.directDiffuse /= 1.0 + lkWet * max(0.0, beam - 0.095) * 4.0;
    reflectedLight.directSpecular /= 1.0 + lkWet * max(0.0, reflectedLight.directSpecular.g - 0.28) * 1.6;
    vec3 outgoingLight = reflectedLight.directDiffuse`);
}

// ---- ground. base: the map's colour here (season included); up: the smooth slope in the world
const GROUND = `${NATURAL}
float lkGlint = 0.0;
vec3 lkBig(float layer, vec2 uv, vec2 dx, vec2 dy) {
  #ifdef LK_FINE
  return 4.0 * textureGrad(lkColor, vec3(uv, layer), dx, dy).rgb;
  #else
  return 4.0 * textureLod(lkColor, vec3(uv, layer), lkLod(dx, dy) + 10.35).rgb;
  #endif
}
void lkGround(inout vec3 c, vec3 up, float snow, float dist, inout vec3 bump) {
  dist *= lkNear;
  vec2 p = vLk.xz, dx = dFdx(p), dy = dFdy(p); lkSpan(dx, dy);
  if (wood > 0.995) { lkShine = 0.0; return; }        // all of it is a wood's picture (woodlook.js): nothing of the ground shows
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), top = max(max(c.r, c.g), max(c.b, 1e-4)), low = min(c.r, min(c.g, c.b));
  float green = smoothstep(-0.02, 0.2, (c.g - max(c.r, c.b)) / top), grey = 1.0 - smoothstep(0.16, 0.34, (top - low) / top);
  float dark = 1.0 - smoothstep(0.075, 0.15, c.g), straw = smoothstep(0.24, 0.36, c.r) * (1.0 - green);
  float slow = lkMark(p / 64.0, 6.0).g, spots = lkMark(p / 32.0 + 0.7, 5.0).b, steep = smoothstep(0.86, 0.70, up.y + (spots - 0.5) * 0.14);
  vec3 base = lkNatural(c, p);
  // grass, dry grass, soil, forest floor, gravel, rock
  float w[6]; float live = (1.0 - grey) * (1.0 - steep);
  w[0] = green * (1.0 - dark) * live * smoothstep(0.30, 0.62, 1.12 - spots); w[1] = (straw + green * (1.0 - dark) * 0.75 * smoothstep(0.42, 0.72, spots)) * live;
  w[2] = (1.0 - green) * (1.0 - straw) * live + steep * 0.35; w[3] = green * dark * live; w[4] = grey * (1.0 - steep); w[5] = steep;
  int a = 0, b = 1; if (w[1] > w[0]) { a = 1; b = 0; }
  for (int i = 2; i < 6; i++) { if (w[i] > w[a]) { b = a; a = i; } else if (w[i] > w[b]) b = i; }
  float wa = w[a], wb = w[b], sum = max(wa + wb, 1e-3); wa /= sum; wb /= sum;
  // near: the surface itself; from some tens of metres on the same surface much larger, faintly, and no relief
  float near = 1.0 - smoothstep(35.0, 120.0, dist), wide = 1.0 - smoothstep(250.0, 900.0, dist);
  vec3 tint = vec3(1.0); vec2 n = vec2(0.0); float h = 0.5;
  if (near > 0.0 && snow < 0.97) {
    const float size[6] = float[6](2.0, 2.0, 2.0, 2.0, 1.0, 8.0);
    Surf s = lkFree(float(a), p / size[a], dx / size[a], dy / size[a], slow);
    if (wb > 0.14) {
      Surf t = lkFree(float(b), p / size[b], dx / size[b], dy / size[b], slow);
      float m = smoothstep(-0.16, 0.16, (wb + t.h * 0.42) - (wa + s.h * 0.42)); s = Surf(mix(s.tint, t.tint, m), mix(s.n, t.n, m), mix(s.h, t.h, m));
    }
    tint = mix(vec3(1.0), s.tint * mix(vec3(1.0), s.tint, 0.45), near * 0.95); n = s.n * near; h = mix(0.5, s.h, near);
  }
  if (wide > 0.0) { vec2 q = vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8); vec3 big = lkBig(float(a), q / 40.0, dx / 40.0, dy / 40.0); tint *= mix(vec3(1.0), big, wide * (0.42 - 0.2 * near)); }
  // the surface's own colours show through the map's: twigs in grass, stones in soil
  float tl = dot(tint, vec3(0.2126, 0.7152, 0.0722)); tint = mix(vec3(tl), tint, 0.62);
  base = mix(base, vec3(0.17, 0.145, 0.115) * (0.75 + 0.5 * slow), steep * 0.75);
  float wet = lkWet * (1.0 - snow);
  c = base * tint * (1.0 - 0.30 * wet);
  lkAO = mix(1.0, 0.55 + 0.6 * h, near); lkRough = mix(0.93, 0.66, wet); lkF0 = 0.03; lkShine = near * (0.25 + 0.75 * wet) * (1.0 - snow);
  bump = vec3(n.x, 0.0, n.y) * (1.0 - snow) * 1.15;
}
// new snow: soft drifts, a fine grain, single crystals that flash in the sun
vec2 lkDrift(vec2 p, float s) { float e = s / 96.0, z = log2(s), m = lkMark(p / s, z).g; return vec2(lkMark((p + vec2(e, 0.0)) / s, z).g - m, lkMark((p + vec2(0.0, e)) / s, z).g - m); }
void lkSnow(float snow, float dist, inout vec3 bump) {
  dist *= lkNear; vec2 p = vLk.xz, dx = dFdx(p), dy = dFdy(p);
  if (snow < 0.02) return;
  float near = 1.0 - smoothstep(30.0, 110.0, dist);
  if (near > 0.0) {
    vec2 drift = lkDrift(p, 8.0) * 2.0 + lkDrift(p, 2.0) * 1.1;
    vec2 fine = lkTap(10.0, p / 2.0, dx / 2.0, dy / 2.0).n; bump -= vec3(drift.x, 0.0, drift.y) * snow * near; bump += vec3(fine.x, 0.0, fine.y) * 0.3 * snow * near;
    lkRough = mix(lkRough, 0.62, snow); lkShine = max(lkShine, snow * near * 0.5); lkAO = mix(lkAO, 1.0, snow);
    if (dist < 28.0 && lkGlowPower > 0.01) { vec2 cell = floor(p * 90.0); vec3 r = fract(sin(vec3(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)), dot(cell, vec2(73.16, 52.24)))) * 43758.5) * 2.0 - 1.0;
      vec3 eye = normalize(inverseTransformDirection(normalize(vViewPosition), viewMatrix) + lkGlowDir);
      lkGlint = pow(max(dot(normalize(vec3(0.0, 1.0, 0.0) + r * 0.8), eye), 0.0), 260.0) * 5.0 * min(1.0, 2.0 * lkGlowPower) * snow * (1.0 - smoothstep(12.0, 28.0, dist)); }
  }
}`;
const GLINT = FINISH.replace('+ totalEmissiveRadiance;', '+ totalEmissiveRadiance + reflectedLight.directDiffuse * lkGlint;');

// Bends a world normal by the relief and hands it back to the lights
const BEND = 'normal = normalize((viewMatrix * vec4(normalize(lkUp + bump), 0.0)).xyz);';

export function ground(shader, { season, snow, snowColor }) {
  VARY()(shader); grain(shader);
  // it no longer colours the ground
  shader.fragmentShader = shader.fragmentShader.replace('diffuseColor.rgb *= mix(1.0, 0.82 + g1 * 0.32, fade) * (0.9 + g2 * 0.2);', '');
  light(shader, GROUND, `${NATURAL}\n${GROUND_PLAIN}`); shader.fragmentShader = shader.fragmentShader.replace(FINISH, GLINT)
    .replace('#include <normal_fragment_maps>', `
	vec3 lkEdge0 = dot(vEdgeNormal, vEdgeNormal) > 1e-6 ? vEdgeNormal : (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz; normal = normalize(lkEdge0);
	vec3 lkUp = inverseTransformDirection(normal, viewMatrix), bump = vec3(0.0); float up = lkUp.y, lkLies = 0.0;
	if (seasonOn > 0.0) diffuseColor.rgb = seasonGround(diffuseColor.rgb);
	if (snowCover > 0.0) lkLies = ${snow};
	lkGround(diffuseColor.rgb, lkUp, lkLies, camD, bump);
	if (lkLies > 0.0) {
    float drift = lkMark(vLk.xz / vec2(32.0, 16.0), 4.5).g;
    vec3 powder = ${snowColor} * vec3(0.89, 0.91, 0.95) * (0.83 + 0.27 * drift);
    diffuseColor.rgb = mix(diffuseColor.rgb, powder, lkLies); lkSnow(lkLies, camD, bump);
  }
	${BEND}`);
}
export function far(shader, { season, snow, snowColor }) {
  VARY('attribute vec3 farNormal; varying vec3 vFarNormal;')(shader);
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFarNormal = farNormal;');
  shader.fragmentShader = shader.fragmentShader.replace(/smoothstep\(fogNear, fogFar, (\w+)\)/, (all, far) => HAZE(all, far));
  light(shader, '', `varying vec3 vFarNormal;\n${NATURAL}`, true);
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
	lkSpan(dFdx(vLk.xz), dFdy(vLk.xz));
	vec3 lkUp = dot(vFarNormal, vFarNormal) > 1e-4 ? normalize(vFarNormal) : vec3(0.0, 1.0, 0.0); normal = normalize((viewMatrix * vec4(lkUp, 0.0)).xyz);
	if (seasonOn > 0.0) diffuseColor.rgb = seasonGround(diffuseColor.rgb);
	if (wood < 0.995) diffuseColor.rgb = lkNatural(diffuseColor.rgb, vLk.xz) * (1.0 - 0.30 * lkWet);
	if (snowCover > 0.0) { float up = lkUp.y; diffuseColor.rgb = mix(diffuseColor.rgb, ${snowColor} * vec3(0.84, 0.875, 0.92), ${snow}); }`);
}

// ---- a wood seen as a picture (woodlook.js): coloured and lit like the look's own trees (leaflight.js), as measured on them
export const woodNumbers = { woodNeedle: [0.316, 0.277, 0.245], woodLeafy: [0.469, 0.386, 0.509], woodSun: [1.48, 0.893, 0.57, -0.357], woodSunLeafy: [1.24, 0.623, 0.161, -0.356], woodSunFar: [0.593, 0.339, 0.251, -0.197], woodFarNeedle: [1.91, 1.643, 1.343], woodMore: [1.3, 0.36, 1, 0], woodAuto: [0.256, 0.313, 0.291], woodTwig: [0.071, 0.07, 0.081] };
export const wood = `uniform vec3 lkAbove, lkBelow, woodTwig;
vec3 woodColour() {
  vec3 leaf = woodRawLeafy * woodLeafy;
  if (seasonOn > 0.0) leaf = seasonTreeA.x > seasonTreeA.y && seasonTreeB.x < 0.3 ? woodTwig : mix(leaf, woodSeason() * woodAuto, 0.88);      // (bare in winter)
  vec3 c = mix(woodRaw * woodNeedle, leaf, woodLeaf); if (woodFarOff > 0.0) c *= mix(1.0, 0.5 + lkMark(vLk.xz / 128.0 + 0.31, 7.0).b, woodFarOff);
  if (snowCover > 0.0) {
    float flakes = lkMark(vLk.xz / 16.0, 4.0).g;
    c = mix(c, SNOW_COLOR, snowCover * min(1.0, mix(woodMore.x, woodMore.y, woodLeaf) * (0.45 + 0.74 * flakes)));
  }
  return c;
}
vec3 woodSky() { return mix(lkBelow, lkAbove, 0.7); }`;

// ---- roads. lane: metres left of the middle, half the road's width (0 = unknown), kind + 8 × sidewalks, metres along
const ROAD = `varying vec4 vLane; varying float vKind;
uniform vec2 lkAnchor;
uniform vec3 rearA, rearB;
uniform float rearPower;
float lkPuddle = 0.0, lkSplash = 0.0;
// A lens mirrored in a plane tangent to the road. Ripples and coarse aggregate
// spread the highlight along the reflected ray, especially at a grazing angle.
float lkLens(vec3 lamp, vec3 point, vec3 ray, vec3 up) {
  vec3 delta = lamp - point;
  float d = dot(delta, ray), height = dot(delta, up);
  vec3 miss = delta - ray * d;
  float r = 0.11 + d * mix(0.13, 0.078, lkPuddle);
  miss -= up * dot(miss, up) * 0.62;
  return smoothstep(0.0, 0.24, height) * (1.0 - smoothstep(2.0, 7.0, d)) * step(0.0, d)
    * exp(-dot(miss, miss) / max(r * r, 0.001)) / (1.0 + d * d * 0.27);
}
float lkCrack(vec2 uv, vec2 dx, vec2 dy) {
  #ifdef LK_FINE
  return textureGrad(lkMarks, uv, dx, dy).r;
  #else
  return textureLod(lkMarks, uv, lkLod(dx, dy) + 9.0).r;
  #endif
}
vec3 lkBigStone(float layer, vec2 uv, vec2 dx, vec2 dy) { return 4.0 * textureLod(lkColor, vec3(uv, layer), lkLod(dx, dy) + 10.2).rgb; }
void lkRoad(inout vec3 c, float snow, float dist, inout vec3 bump, vec3 up) {
  dist *= lkNear;
  vec2 p = up.y < 0.6 ? vec2(dot(vLk.xz, vec2(-up.z, up.x) / max(length(up.xz), 1e-3)), vLk.y) : vLk.xz, dx = dFdx(p), dy = dFdy(p); lkSpan(dx, dy); float packed_ = floor(vKind + 0.5), kind = mod(packed_, 8.0), walks = floor(packed_ / 8.0);
  float o = vLane.x, hw = vLane.y, along = vLane.z, side = o > 0.0 ? mod(walks, 2.0) : floor(walks / 2.0);
  float slow = lkMark(p / 64.0, 6.0).g, age = lkMark(p / 256.0 + 0.4, 8.0).g, spots = lkMark(p / 16.0, 4.0).b, alongW = fwidth(along);
  float near = 1.0 - smoothstep(60.0, 170.0, dist), known = step(0.5, hw), wet = lkWet * (1.0 - snow);
  // where wheels run: two bands in every lane
  float lanes = max(1.0, floor(hw / 3.3 + 0.35)), wide = max(hw / lanes, 1.0), x = mod(abs(o), wide) - wide * 0.5;
  float rut = (abs(x) - min(0.78, wide * 0.27)) / 0.34, ruts = known * exp(-rut * rut), mid = known * exp(-x * x / 0.16);
  float rim = hw - abs(o), ragged = known * (1.0 - side);
  Surf s = Surf(vec3(1.0), vec2(0.0), 0.5); vec3 loose = vec3(0.205, 0.185, 0.155) * (0.8 + 0.4 * slow);
  if (kind < 1.5 || kind > 5.5) {                       // asphalt (0), its paint (1), its sloping side (6)
    if (near > 0.0) s = lkFree(6.0, p / 2.0, dx / 2.0, dy / 2.0, slow);
    float tone = clamp(dot(c, vec3(0.333)) / 0.0914, 0.7, 1.35);
    vec3 road = vec3(0.071, 0.077, 0.084) * (0.93 + 0.22 * age) * (0.95 + 0.10 * spots) * (kind < 0.5 ? mix(1.0, tone, 0.75) : 1.0);
    road *= 1.0 + 0.13 * ruts - 0.13 * mid * (0.4 + slow);
    vec2 cr = vec2(0.0), open = near > 0.0 ? vec2(smoothstep(0.42, 0.72, age + (spots - 0.5) * 0.7), smoothstep(0.35, 0.6, slow)) : vec2(0.0);
    if (open.x > 0.0) cr.x = lkCrack(p / 4.0, dx / 4.0, dy / 4.0); if (open.y > 0.0) cr.y = lkCrack(vec2(p.y, -p.x) / 8.0 + 0.37, vec2(dx.y, -dx.x) / 8.0, vec2(dy.y, -dy.x) / 8.0);
    cr *= cr * open; float crack = max(cr.x, cr.y) * (0.3 + 0.7 * near);
    road *= mix(vec3(1.0), s.tint, 0.85) * (1.0 - 0.6 * crack);
    lkRough = 0.86 - 0.10 * ruts; lkF0 = 0.04; bump = vec3(s.n.x, 0.0, s.n.y) * 0.75 * near;
    if (kind > 0.5 && kind < 1.5) {
      float worn = smoothstep(0.18, 0.5, s.h * 0.45 + 0.49 - 0.35 * crack + (lkMark(p / 4.0, 2.0).b - 0.5) * 0.62 - 0.14 * ruts - (age - 0.5) * 0.5);
      road = mix(road, min(c, vec3(0.80)) * vec3(0.60, 0.575, 0.53) * (0.88 + 0.2 * s.tint.g), worn * 0.93); lkRough = mix(lkRough, 0.62, worn);
    }
    // the edge crumbles into gravel, dust lies along it
    float gone = step(5.5, kind);
    if (gone < 1.0 && ragged > 0.0 && rim < 0.62) { float bite = rim - 0.30 * smoothstep(0.35, 0.75, lkMark(p / 4.0, 2.0).b) - 0.22 * smoothstep(0.4, 0.7, spots); gone = ragged * (1.0 - smoothstep(-0.05, 0.05, bite - 0.04 * s.h)); }
    float dust = ragged * (1.0 - smoothstep(0.0, 0.9, rim)) * (kind > 0.5 && kind < 1.5 ? 0.08 : 0.35);
    if (gone > 0.0 && near > 0.0) { Surf g = lkFree(4.0, p, dx, dy, slow); vec3 verge = loose * mix(vec3(1.0), g.tint, near); road = mix(road, verge, gone); bump = mix(bump, vec3(g.n.x, 0.0, g.n.y) * near, gone); lkRough = mix(lkRough, 0.95, gone); s.h = mix(s.h, g.h, gone); } else road = mix(road, loose, gone);
    road = mix(road, loose, dust * (1.0 - gone)); road *= 1.0 - 0.35 * side * known * (1.0 - smoothstep(0.0, 0.5, rim));
    c = road;
  } else if (kind < 3.5) {                              // concrete: sidewalks and kerbs (2), flat paving (3)
    if (near > 0.0) s = lkFree(8.0, p / 2.0, dx / 2.0, dy / 2.0, slow);
    float l = dot(c, vec3(0.333)); c = vec3(1.02, 1.0, 0.95) * l * (0.50 + 0.22 * slow + 0.24 * spots) * mix(vec3(1.0), s.tint, 0.9);
    float f = alongW + 0.004, j = abs(fract(along / 1.5 + 0.5) - 0.5) * 1.5, joint = kind < 2.5 ? (1.0 - smoothstep(0.012, 0.012 + f, j)) * clamp(0.02 / f, 0.0, 1.0) : 0.0;
    c *= (1.0 - 0.55 * joint) * (1.0 - 0.45 * lkMark(p / 8.0, 3.0).r * near * smoothstep(0.4, 0.7, age)); lkRough = 0.85; bump = vec3(s.n.x, 0.0, s.n.y) * 0.5 * near;
  } else {                                              // gravel (4), dirt (5)
    float stone = kind < 4.5 ? 4.0 : 7.0, size = 2.0;
    if (near > 0.0) s = lkFree(stone, p / size, dx / size, dy / size, slow);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, kind < 4.5 ? 0.42 : 0.62) * (0.52 + 0.20 * slow + 0.16 * spots); float worn = near * (1.0 - 0.6 * ruts); if (worn > 0.0) { vec3 big = lkBigStone(stone, p / 8.0, dx / 8.0, dy / 8.0); c *= mix(vec3(1.0), big, (kind < 4.5 ? 0.75 : 0.25) * worn); }
    c *= mix(vec3(1.0), kind < 4.5 ? s.tint * s.tint : s.tint, 0.9 - 0.45 * ruts) * (1.0 + 0.12 * ruts - 0.10 * mid);
    bump = vec3(s.n.x, 0.0, s.n.y) * (1.0 - 0.6 * ruts) * near; lkRough = 0.95; lkAO = mix(1.0, 0.6 + 0.5 * s.h, near);
    float gone = ragged * (1.0 - smoothstep(0.0, 0.7, rim - 0.9 * lkMark(p / 4.0, 2.0).b + 0.25)); c = mix(c, loose * vec3(0.8, 0.86, 0.62) * mix(vec3(1.0), s.tint, 0.8), gone * 0.6);
  }
  lkShine = mix(0.35, 1.0, lkWet) * (1.0 - snow);
  if (wet > 0.0) {                                      // darker and smooth when wet; water stands in the low places
    float low = lkMark(p / 32.0 + 0.11, 5.0).g * 0.61 + spots * 0.39 - 0.095 * s.h;
    low += 0.095 * ruts + 0.115 * (1.0 - smoothstep(0.1, 1.25, rim)) * known;
    float pool = smoothstep(0.545, 0.625, low - (1.0 - wet) * 0.39);
    lkPuddle = pool * smoothstep(0.989, 0.999, up.y) * step(kind, 5.5) * smoothstep(0.0, 0.48, wet);
    c *= mix(1.0, 0.32, wet) * mix(1.0, 0.65, lkPuddle);
    lkRough = mix(mix(lkRough, 0.28 + 0.26 * s.h, wet), 0.065, lkPuddle);
    bump *= mix(1.0, 0.36, wet) * (1.0 - lkPuddle);
    lkF0 = mix(0.04, 0.022, lkPuddle);
    if (lkRain > 0.0 && dist < 30.0) {
      vec2 ring = vec2(0.0);
      for (int i = 0; i < 2; i++) {
        vec2 q = p * (i == 0 ? 3.0 : 4.5) + float(i) * 0.37;
        // Repeat at the 1024 m precision anchor, including across a change of anchor.
        vec2 cell = mod(floor(q), i == 0 ? 3072.0 : 4608.0);
        float r = fract(sin(dot(cell, vec2(41.3, 289.1))) * 43758.5), t = fract(lkTime * 1.6 + r);
        vec2 v = fract(q) - 0.5 - (vec2(fract(r * 7.1), fract(r * 13.7)) - 0.5) * 0.44;
        float len = length(v), crest = (len - t * 0.42) * 54.0;
        ring += v / max(len, 0.01) * sin(clamp(crest, -3.14, 3.14)) * (1.0 - t);
        lkSplash += (1.0 - smoothstep(0.0, 0.12, len)) * (1.0 - smoothstep(0.0, 0.15, t));
      }
      float drops = lkRain * wet * (1.0 - smoothstep(9.0, 30.0, dist));
      bump += vec3(ring.x, 0.0, ring.y) * drops * (0.028 + 0.065 * lkPuddle);
      lkSplash *= drops * (0.34 + lkPuddle);
    }
  }
}`;
// the scene's alpha tells the finished picture (pipeline.js) how much the things around are mirrored here
const share = (shader, sum) => { if (quality.tier === 'fine') shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n\tgl_FragColor.a = ${sum};`); };
export function road(shader, { snow, snowColor }) {
  VARY('attribute vec4 lane; varying vec4 vLane; varying float vKind;')(shader);
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vLane = vec4(lane.x * 0.01, lane.y * 0.01, lane.w * 0.05, floor(lane.z / 32.0) * 0.1);
    vKind = mod(lane.z, 32.0);`);
  grain(shader); light(shader, ROAD, ROAD_PLAIN);
  Object.assign(shader.uniforms, rear);
  shader.fragmentShader = shader.fragmentShader.replace(FINISH, FINISH + `
    if (lkWet > 0.0 && camD < 35.0) {
      outgoingLight += lkHaze * lkSplash * 0.34;
      if (rearPower > 0.0 && lkUp.y > 0.7) {
        vec3 point = vLk + vec3(lkAnchor.x, 0.0, lkAnchor.y);
        vec3 ray = reflect(normalize(point - cameraPosition), normalize(lkUp + bump * 0.65));
        float tail = lkLens(rearA, point, ray, lkUp) + lkLens(rearB, point, ray, lkUp);
        outgoingLight += vec3(1.0, 0.022, 0.009) * rearPower * tail * lkWet * (0.29 + lkPuddle) * (1.0 - lkLies) * (1.0 - smoothstep(22.0, 35.0, camD));
      }
    }`);
  softenLamps(shader);
  // faces thinner than a pixel have no direction of their own: up
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 lkFace = cross(dFdx(vViewPosition), dFdy(vViewPosition)); float lkLong = length(lkFace), faceDirection = 1.0; vec3 normal = lkLong > 1e-9 ? lkFace / lkLong : (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, nonPerturbedNormal = normal;');
  if (quality.tier !== 'plain') shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
    float wetRoad = lkWet * (1.0 - lkLies) * smoothstep(0.91, 0.99, lkUp.y);
    gl_FragColor.a = lkWet > 0.0 ? 1.0 - 0.49 * wetRoad * (0.66 + 0.34 * lkPuddle)
      : 1.0 - 0.5 * lkShare * (1.0 - smoothstep(0.08, 0.5, lkRough));`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
	vec3 lkUp = inverseTransformDirection(normal, viewMatrix), bump = vec3(0.0); float up = lkUp.y, lkLies = 0.0;
	if (snowCover > 0.0) lkLies = ${snow};
	diffuseColor.rgb = vColor.rgb; vec2 lkDx = dFdx(vLk.xz), lkDy = dFdy(vLk.xz);
	lkRoad(diffuseColor.rgb, lkLies, camD, bump, lkUp);
	if (lkLies > 0.0) {                               // pressed and dirty where wheels run, loose between and at the sides
		float packedK = mod(floor(vKind + 0.5), 8.0), lanes = max(1.0, floor(vLane.y / 3.3 + 0.35)), wide = max(vLane.y / lanes, 1.0), x = mod(abs(vLane.x), wide) - wide * 0.5, a = (abs(x) - min(0.78, wide * 0.27)) / 0.42;
		vec2 p = vLk.xz; float road = step(0.5, vLane.y) * (packedK < 1.5 ? 1.0 : packedK > 3.5 ? 0.65 : 0.0);
    float near = 1.0 - smoothstep(30.0, 110.0, camD);
    float grain = lkMark(p / 8.0, 3.0).g, ridges = lkMark(p / 2.0, 1.0).b;
    // Break up the last metres of packed snow with the same grain as the
    // junction. The running lanes and kerb slush both disappear at the join.
    road *= 1.0 - smoothstep(0.5 + 2.6 * grain, 7.9 - 1.8 * ridges, vLane.w);
    float run = road * exp(-a * a * 1.38) * (0.72 + 0.40 * grain);
    float edge = vLane.y - abs(vLane.x) + 0.38 * (ridges - 0.5);
    float slush = road * (1.0 - smoothstep(0.16, 0.94, abs(edge - 0.56))) * smoothstep(0.19, 0.76, grain * 0.56 + ridges * 0.44);
    vec3 white = ${snowColor} * vec3(0.86, 0.89, 0.93) * (0.87 + 0.25 * grain);
    white = mix(white, vec3(0.115, 0.132, 0.144) * (0.64 + 0.83 * ridges), clamp(run, 0.0, 1.0));
    white = mix(white, vec3(0.16, 0.155, 0.143) * (0.55 + ridges), slush);
    diffuseColor.rgb = mix(diffuseColor.rgb, white, lkLies * (1.0 - 0.42 * run)); ${quality.tier === 'plain' ? '' : 'vec2 fine = lkTap(10.0, p, lkDx, lkDy).n * near; bump = mix(bump, vec3(fine.x, 0.0, fine.y) * (0.35 + 0.5 * run), lkLies);'}
	}
	${BEND}`);
}

// ---- buildings and small things. wall: the kind of surface (look/wallkinds.js)
const WALLS = `varying float vWall; varying vec3 vWorldRay; varying float vWallY;
void lkWalls(inout vec3 c, vec3 n, float dist, inout vec3 bump) {
  dist *= lkNear;
  float kind = floor(vWall + 0.5), near = 1.0 - smoothstep(70.0, 200.0, dist);
  // Ordinary masonry uses broad weathering without the running paint.
  bool masonry = kind > 12.5;
  if (masonry) kind -= 11.0;
  // u runs level along the face, v up it
  vec2 flat_ = length(n.xz) > 0.02 ? normalize(n.xz) : vec2(0.0, 1.0); vec3 side = vec3(flat_.y, 0.0, -flat_.x), rise = cross(n, side); if (rise.y < 0.0) rise = -rise;
  float u = dot(vLk.xz, side.xz), v = abs(n.y) > 0.9 ? dot(vLk.xz, rise.xz) : vLk.y / max(rise.y, 0.05);
  if (abs(n.y) > 0.995) { u = vLk.x; v = vLk.z; side = vec3(1.0, 0.0, 0.0); rise = vec3(0.0, 0.0, 1.0); }
  vec2 leaf = vLk.xz + vec2(0.45, 0.82) * vLk.y;
  vec2 q = kind > 11.5 ? leaf : vec2(u, v), dx = dFdx(q), dy = dFdy(q), fw = abs(dx) + abs(dy); lkSpan(dx, dy); float pick = 0.0; if (kind > 2.5) pick = lkMark(vLk.xz / 32.0 + vLk.y / 64.0, 5.0).g;
  float streak = mix(lkMark(vec2(u / 8.0, v / 64.0), 4.0).b, lkMark(vec2(u / 32.0 + 0.3, v / 128.0), 6.0).b, 0.5), stain = lkMark(q / 16.0, 4.0).g; vec2 b = vec2(0.0); vec3 tint = vec3(1.0);
  if (masonry) streak = stain;
  lkRough = 0.72; lkF0 = 0.04; lkShine = 0.6;
  float dirt = 0.84 + 0.18 * streak + 0.16 * (stain - 0.5);
  if (kind < 0.5) { lkShine = 0.4; float grain = lkMark(vec2(u * 1.7, v / 9.0), 0.6).b; dirt = mix(1.0, dirt, 0.5) * mix(1.0, 0.78 + 0.44 * grain, near * step(abs(n.y), 0.5)); }
  else if (kind < 1.5) {                                // boards lying over each other, 14 cm each
    float t = v / 0.142, w = fw.y / 0.142, clear = near * (1.0 - smoothstep(0.45, 1.0, w)), under = lkBand(t, w, 0.13);
    b.y = -0.14 * clear; tint *= mix(0.95, 1.0 - 0.5 * under + 0.10 * lkBand(t + 0.88, w, 0.08), near);
    Surf s = lkTap(10.0, q * vec2(0.125, 1.0), dx * vec2(0.125, 1.0), dy * vec2(0.125, 1.0)); tint *= mix(vec3(1.0), s.tint, 0.35 * near); b += s.n * 0.10 * near;
  } else if (kind < 2.5) {                              // brick: 8 courses in 60 cm
    float close = 1.0 - smoothstep(25.0, 90.0, dist); c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.66) * vec3(0.90, 0.92, 0.95);
    if (near > 0.0) { Surf s = lkTap(9.0, q / vec2(1.0, 1.0), dx, dy); tint = mix(vec3(1.0), s.tint, (0.35 + 0.45 * close) * near); b = s.n * 0.8 * near; lkAO = mix(1.0, 0.6 + 0.45 * s.h, near); }
    lkRough = 0.88; dirt = 0.92 + 0.10 * streak + 0.12 * (stain - 0.5);
  } else if (kind < 3.5) {                              // render
    if (near > 0.0) { Surf s = lkFree(10.0, q / 2.0, dx / 2.0, dy / 2.0, pick); tint = mix(vec3(1.0), s.tint, near); b = s.n * 0.55 * near; }
    lkRough = 0.92; dirt = 0.78 + 0.26 * streak + 0.2 * (stain - 0.5);
  } else if (kind < 4.5) {                              // concrete blocks, 40 × 20 cm
    vec2 t = q / vec2(0.40, 0.20); t.x += 0.5 * mod(floor(t.y), 2.0); vec2 w = fw / vec2(0.40, 0.20); float clear = near * (1.0 - smoothstep(0.35, 0.9, max(w.x, w.y)));
    float joint = max(lkBand(t.x, w.x, 0.03), lkBand(t.y, w.y, 0.06)); vec2 id = floor(t);
    Surf s = lkFree(8.0, q, dx, dy, pick); tint = mix(vec3(1.0), s.tint, near) * (1.0 - 0.30 * joint * clear) * (0.95 + 0.1 * fract(sin(dot(id, vec2(12.9, 78.2))) * 437.5) * clear); b = s.n * 0.4 * near; lkRough = 0.92;
  } else if (kind < 5.5) {                              // ribbed metal, a rib every 23 cm
    float t = u / 0.23, w = fw.x / 0.23, clear = near * (1.0 - smoothstep(0.3, 0.8, w)), f = fract(t) - 0.5; float rib = smoothstep(0.10, 0.17, abs(f)) - smoothstep(0.30, 0.37, abs(f));
    b.x = sign(f) * rib * 0.75 * clear; tint *= 1.0 - 0.12 * smoothstep(0.30, 0.42, abs(f)) * clear; lkRough = 0.42; lkF0 = 0.16; lkShine = 0.8; dirt = 0.80 + 0.22 * streak + 0.2 * (stain - 0.5);
    float rust = smoothstep(0.62, 0.8, streak * 0.6 + stain * 0.5); c = mix(c, vec3(0.20, 0.095, 0.045), rust * 0.35); lkRough = mix(lkRough, 0.9, rust);
  } else if (kind < 6.5) {                              // shingles
    if (near > 0.0) { Surf s = lkTap(11.0, q / 2.0, dx / 2.0, dy / 2.0); tint = mix(vec3(1.0), s.tint, 0.9 * near); b = s.n * 0.8 * near; lkAO = mix(1.0, 0.65 + 0.4 * s.h, near); }
    c *= 0.86; lkRough = 0.9; dirt = 0.80 + 0.3 * stain + 0.12 * (streak - 0.5); c = mix(c, c * vec3(0.82, 0.95, 0.66), smoothstep(0.58, 0.8, stain) * smoothstep(0.5, 0.95, abs(n.z)) * 0.6);
  } else if (kind < 7.5) {                              // felt and gravel on flat roofs
    if (near > 0.0) { Surf s = lkFree(4.0, q, dx, dy, pick); tint = mix(vec3(1.0), s.tint, 0.55 * near); b = s.n * 0.35 * near; } c *= 0.85; dirt = 0.72 + 0.5 * stain; lkRough = 0.95;
  } else if (kind < 8.5) {                              // glass: a dark room, curtains or blinds in some, the sky in all
    float r = fract(abs(vNightStart) * 97.31 + 0.13), blind = step(0.62, r) * (1.0 - step(0.82, r)), curtain = step(0.82, r);
    float slat = 0.72 + 0.28 * smoothstep(0.2, 0.5, abs(fract(v / 0.05) - 0.5) + fw.y / 0.05);
    vec3 look_ = normalize(vWorldRay); float du = dot(look_, side), dv = dot(look_, rise), dn = max(-dot(look_, n), 0.05); vec2 cell = vec2(3.3, 2.7), in_ = fract(q / cell + r) * cell;
    vec2 wallAt = (step(0.0, vec2(du, dv)) * cell - in_) / (vec2(du, dv) + 1e-4 * (step(0.0, vec2(du, dv)) - 0.5)); float back = 3.2 / dn, hit = min(back, min(wallAt.x, wallAt.y));
    vec3 room = back <= hit + 1e-3 ? vec3(0.052, 0.047, 0.041) * (0.6 + 0.8 * lkMark((q + vec2(du, dv) * back) / 9.0 + r, 3.2).b) : wallAt.x < wallAt.y ? vec3(0.066, 0.061, 0.054) : dv > 0.0 ? vec3(0.085, 0.082, 0.076) : vec3(0.038, 0.029, 0.021);
    room *= 1.25 - 0.8 * clamp(hit * dn / 3.2, 0.0, 1.0); room = mix(vec3(0.045), room, near) + 0.008 * stain; room = mix(room, vec3(0.34, 0.33, 0.30) * slat, blind * 0.7); room = mix(room, vec3(0.36, 0.33, 0.29) * (0.7 + 0.3 * sin(u * 42.0) * near), curtain * 0.55);
    c = mix(c * 0.10, room, 0.85); dirt = 1.0; lkRough = 0.05; lkF0 = 0.13; lkShine = 1.0; lkLine = 0.07; b = (vec2(lkMark(q / 8.0, 3.0).g, lkMark(q.yx / 8.0 + 0.3, 3.0).g) - 0.5) * 0.02;
  } else if (kind < 9.5) {                              // bare and stained boards, upright
    float t = u / 0.19, w = fw.x / 0.19, clear = near * (1.0 - smoothstep(0.35, 0.9, w)), id = floor(t); tint *= (1.0 - 0.7 * lkBand(t, w, 0.07) * near) * (0.86 + 0.28 * fract(sin(id * 78.23) * 437.5) * clear + 0.14 * (1.0 - clear));
    Surf s = lkTap(10.0, q * vec2(2.0, 0.125), dx * vec2(2.0, 0.125), dy * vec2(2.0, 0.125)); tint *= mix(vec3(1.0), s.tint, 0.8 * near); b = s.n * vec2(0.4, 0.0) * near; lkRough = 0.9; dirt = 0.78 + 0.3 * streak;
  } else if (kind < 10.5) { lkRough = 0.5; lkShine = 0.8; dirt = 0.93 + 0.08 * streak; }                                   // painted trim
  else if (kind > 11.5) {                              // leafy shrubs around porches
    // Blend all three planes so a rounded crown has no stretched edge.
    vec3 p = vLk * 0.46, weight = n * n;
    vec3 leafTint = textureLod(lkColor, vec3(p.zy, 3.0), lkPx).rgb * weight.x
                  + textureLod(lkColor, vec3(p.xz, 3.0), lkPx).rgb * weight.y
                  + textureLod(lkColor, vec3(p.xy, 3.0), lkPx).rgb * weight.z;
    tint = mix(vec3(1.0), clamp(leafTint * 4.0, 0.42, 1.65), near);
    lkRough = 0.9; dirt = 0.98;
  }
  else { if (near > 0.0) { Surf s = lkFree(8.0, q, dx, dy, pick); tint = mix(vec3(1.0), s.tint, near); b = s.n * 0.5 * near; } lkRough = 0.9; dirt = 0.76 + 0.3 * stain; }    // concrete
  float wet = lkWet * smoothstep(-0.2, 0.7, n.y); if (kind < 7.6 || kind > 8.6) { c *= 1.0 - 0.34 * wet; lkRough = mix(lkRough, 0.30, wet * 0.8); lkShine = mix(lkShine, 1.0, wet); }
  c *= tint * dirt; bump = side * b.x + rise * b.y;
}`;
export function walls(shader, { snow, snowColor }) {
  VARY('attribute float wall; varying float vWall; varying vec3 vWorldRay;')(shader);
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = wall;').replace('at = modelMatrix * at; vLk', 'at = modelMatrix * at; vWorldRay = at.xyz - cameraPosition; vLk');
  const night = shader.fragmentShader.includes('vNightStart');
  const rest = night ? '' : 'const float vNightStart = 0.3;\n'; light(shader, rest + WALLS, rest + WALLS_PLAIN); softenLamps(shader);
  shader.fragmentShader = shader.fragmentShader.replace('varying float vWallY;', '').replace('#include <normal_fragment_maps>', `
	vec3 lkUp = inverseTransformDirection(normal, viewMatrix), bump = vec3(0.0); float up = lkUp.y;
	lkWalls(diffuseColor.rgb, lkUp, length(vViewPosition), bump);
	if (snowCover > 0.0 && up > 0.35) {
    vec2 roof = vLk.xz / vec2(16.0, 8.0);
    float drift = lkMark(roof, 3.5).g, lies = ${snow} * smoothstep(0.2, 0.72, up + (drift - 0.5) * 0.45);
    vec3 frost = ${snowColor} * (0.79 + 0.32 * drift);
    diffuseColor.rgb = mix(diffuseColor.rgb, frost, lies); bump *= 1.0 - lies;
    lkRough = mix(lkRough, 0.7, lies); lkShine *= 1.0 - 0.7 * lies;
  }
	${BEND}`);
}

// ---- water: small waves, the sky and the far bank in it, dark and a little green below
const WATER = `
vec2 lkWave(vec2 p, float s, vec2 go) { vec2 q = p / s + go * lkTime; float e = 0.012; float m = texture2D(lkMarks, q).g; return vec2(texture2D(lkMarks, q + vec2(e, 0.0)).g - m, texture2D(lkMarks, q + vec2(0.0, e)).g - m); }`;
export function water(shader, lakeShade) {
  VARY()(shader); light(shader, WATER); share(shader, '0.5 - 0.5 * lkShare');
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
	{ float dist = length(vViewPosition), calm = 1.0 / (1.0 + dist * 0.03); vec2 p = vLk.xz;
	  vec2 w = lkWave(p, 16.0, vec2(0.0031, 0.0017)) * 1.0 + lkWave(p.yx, 8.0, vec2(-0.0043, 0.0052)) * 0.8 + lkWave(p, 4.0, vec2(0.011, -0.008)) * (0.45 + lkRain);
	  normal = normalize((viewMatrix * vec4(normalize(vec3(-w.x * 0.62 * calm, 1.0, -w.y * 0.62 * calm)), 0.0)).xyz);
	  float mud = texture2D(lkMarks, p / 128.0).g; diffuseColor.rgb = mix(vec3(0.030, 0.045, 0.036), vec3(0.075, 0.072, 0.045), mud);
	  float f = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0); diffuseColor.a = mix(0.86, 0.99, f);
	  lkRough = 0.07 + 0.06 * (1.0 - calm); lkF0 = 0.03; lkShine = 1.0; lkFlat = true; }`);
  if (lakeShade) shader.fragmentShader = lakeShade(shader.fragmentShader);
}
export const tag = () => quality.tier;
