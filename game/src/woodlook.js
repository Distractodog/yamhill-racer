// A wood seen as a picture: the crowns painted on a tile's ground (aerialpaint.js) and the forest of the far land
// (farterrain.js). Ground takes light as ground does, a crown as a crown does: from the side as well as from above, more of
// it with the sun behind the viewer, its own season, its own snow. Lit as ground a wood was much darker than its trees, and
// jumped from dark to light when they came. Here such a pixel gets what the trees there show on average, so the swap keeps
// its colour. The numbers are measured on the trees themselves; the detailed look has its own (look/materials.js).
// All sums stand behind `wood > 0`: open land pays for one comparison.
import * as THREE from '../vendor/three/three.module.js';

// What is painted for the mean needle and leafy tree (linear), and how a painted pixel tells which of them it is
const NEEDLE = [.0304, .0858, .0351], LEAFY = [.0896, .2023, .0372];
const vec = a => `vec3(${a.map(v => v.toFixed(4)).join()})`;
export const WOOD_ALPHA = 232, WOOD_SHADE = 236;      // in the painted picture: a crown; the shade beside one on open ground
export const woodUniforms = {
  woodNeedle: { value: new THREE.Vector3(.476, .527, 1.117) }, woodLeafy: { value: new THREE.Vector3(.886, .917, .925) },      // the trees' colour, as a share of the painted one
  // light from the sun, on needle and on leafy trees: by its height, from the side, with it behind the viewer, looking down
  woodSun: { value: new THREE.Vector4(-.32, .19, 1.62, -.39) }, woodSunLeafy: { value: new THREE.Vector4(.72, .59, .67, -.46) },
  woodMore: { value: new THREE.Vector4(.5, .5, 1, 0) },     // snow on needle trees, on leafy ones; the sky's light
  woodAuto: { value: new THREE.Vector3(1, 1, 1) },          // leaves in their season's colour
  woodTwig: { value: new THREE.Vector3(.1, .09, .07) },     // bare leafy trees (the detailed look's winter)
};
// wood: how much of this pixel is wood; woodRaw: its painted colour; woodLeaf: 0 needle .. 1 leafy
export const WOOD_PARS = `
uniform vec3 woodNeedle, woodLeafy, woodAuto; uniform vec4 woodSun, woodSunLeafy, woodMore; uniform vec3 seasonTreeA, seasonTreeB, seasonOther; uniform float seasonSome;
float wood = 0.0, woodLeaf = 0.0, woodOpen = 1.0; vec3 woodRaw = vec3(0.0);
void woodPainted(vec4 c) {
  wood = smoothstep(0.5, 0.9, c.a) * (1.0 - smoothstep(0.915, 0.99, c.a));
  if (wood > 0.0) { woodRaw = c.rgb; woodLeaf = 1.0 - smoothstep(0.22, 0.34, c.b / max(c.g, 1e-4)); }
}
// the far land's picture: dark, blue-green, much greener than a meadow
void woodFar(vec3 c, float share) {
  float is = (1.0 - smoothstep(0.13, 0.20, c.g)) * smoothstep(0.42, 0.56, 1.0 - max(c.r, c.b) / max(c.g, 1e-4)) * smoothstep(0.45, 0.65, c.b / max(c.r, 1e-4));
  woodRaw = mix(woodRaw, ${vec(NEEDLE.map((v, i) => v + (LEAFY[i] - v) * .3))}, share); woodLeaf = mix(woodLeaf, 0.3, share); wood = mix(wood, is, share);
}
vec3 woodSeason() { return mix(mix(seasonTreeA, seasonTreeB, 0.5), seasonOther, seasonSome); }`;
const COLOUR = `vec3 woodColour() {
  vec3 leaf = woodRaw * woodLeafy; if (seasonOn > 0.0) leaf = woodSeason() * woodAuto * (0.72 + 1.3 * woodRaw.g);
  return mix(mix(woodRaw * woodNeedle, leaf, woodLeaf), SNOW_COLOR, snowCover * mix(woodMore.x, woodMore.y, woodLeaf));
}
vec3 woodSky() { return vec3(0.0); }
vec3 woodGlow(float d) { return vec3(0.0); }`;
// own: a look's woodColour, woodSky and woodGlow (the sun through the leaves, d: how straight one looks into it)
export function woodland(shader, snowColor, own) {
  Object.assign(shader.uniforms, woodUniforms);
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${(own || COLOUR).replaceAll('SNOW_COLOR', snowColor)}\nvoid main() {`)
    .replace('#include <emissivemap_fragment>', 'if (wood > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, woodColour(), wood);\n#include <emissivemap_fragment>')
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
#if NUM_DIR_LIGHTS > 0
if (wood > 0.0) {
  vec3 sunAt = directionalLights[0].direction, eyeAt = normalize(vViewPosition), upAt = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz; float high = dot(sunAt, upAt);
  float lit = max(0.0, dot(mix(woodSun, woodSunLeafy, woodLeaf), vec4(high, sqrt(max(0.0, 1.0 - high * high)), dot(sunAt, eyeAt), dot(upAt, eyeAt))));
  reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, directionalLights[0].color * (lit + woodGlow(-dot(sunAt, eyeAt))) * woodOpen * diffuseColor.rgb * RECIPROCAL_PI, wood);
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, (reflectedLight.indirectDiffuse + woodSky() * diffuseColor.rgb) * woodMore.z, wood);
}
#endif`);
}
