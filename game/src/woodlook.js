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
  woodNeedle: { value: new THREE.Vector3(.818, .861, .99) }, woodLeafy: { value: new THREE.Vector3(.888, .921, .945) },      // the trees' colour, as a share of the painted one
  // light from the sun, on needle and on leafy trees: by its height, from the side, with it behind the viewer, looking down
  woodSun: { value: new THREE.Vector4(-.318, .311, 2.003, -.835) }, woodSunLeafy: { value: new THREE.Vector4(.666, .514, .608, -.413) },
  // the same for the far picture's needle woods: there is no dark between crowns in it, and it is one even surface
  woodSunFar: { value: new THREE.Vector4(-.199, .69, 1.3, -.757) }, woodFarNeedle: { value: new THREE.Vector3(.522, .681, .721) },
  woodMore: { value: new THREE.Vector4(.3, .44, 1, 0) },     // snow on needle trees, on leafy ones; the sky's light
  woodAuto: { value: new THREE.Vector3(.653, .7, .678) },          // leaves in their season's colour
  woodTwig: { value: new THREE.Vector3(.1, .09, .07) },     // bare leafy trees (the detailed look's winter)
};
// how leafy the far woods are, until (or if ever) the file is there
export const FAR_LEAFY = new THREE.DataTexture(new Uint8Array([72]), 1, 1, THREE.RedFormat); FAR_LEAFY.needsUpdate = true;
export const useWood = v => { for (const k in v) woodUniforms[k].value.fromArray(v[k]); };
// wood: how much of this pixel is wood; woodRaw, woodRawLeafy: its painted colour as a needle and as a leafy tree; woodLeaf: 0 needle .. 1 leafy
const WOOD_PARS = `
uniform vec3 woodNeedle, woodLeafy, woodFarNeedle, woodAuto; varying vec4 vWoodLit; uniform vec4 woodMore; uniform vec3 seasonTreeA, seasonTreeB, seasonOther; uniform float seasonSome;
float wood = 0.0, woodLeaf = 0.0, woodFarOff = 0.0, woodOpen = 1.0; vec3 woodRaw = vec3(0.0), woodRawLeafy = vec3(0.0);
void woodPainted(vec4 c) {
  wood = smoothstep(0.5, 0.9, c.a) * (1.0 - smoothstep(0.915, 0.99, c.a));
  if (wood > 0.0) { woodRaw = woodRawLeafy = c.rgb; woodLeaf = 1.0 - smoothstep(0.21, 0.29, c.b / max(c.g, 1e-4)); }
}
// the far land's picture: dark, blue-green, much greener than a meadow. leafy: how much of the wood there (far-woods.bin.gz)
void woodFar(vec3 c, float share, float leafy) {
  float is = min(1.0 - smoothstep(0.15, 0.27, c.g), min(smoothstep(0.36, 0.52, 1.0 - max(c.r, c.b) / max(c.g, 1e-4)), smoothstep(0.45, 0.65, c.b / max(c.r, 1e-4))));
  float own = clamp(c.g / 0.097, 0.6, 1.5);      // lighter and darker stands
  woodRaw = mix(woodRaw, own * ${vec(NEEDLE)} * woodFarNeedle, share); woodFarOff = share; woodRawLeafy = mix(woodRawLeafy, own * ${vec(LEAFY.map(v => v * .86))}, share); woodLeaf = mix(woodLeaf, min(1.0, leafy * 1.0625), share); wood = mix(wood, is, share);
}
vec3 woodSeason() { return mix(mix(seasonTreeA, seasonTreeB, 0.5), seasonOther, seasonSome); }`;
const COLOUR = `vec3 woodColour() {
  vec3 leaf = woodRawLeafy * woodLeafy; if (seasonOn > 0.0) leaf = woodSeason() * woodAuto * (0.72 + 1.3 * woodRawLeafy.g);
  return mix(mix(woodRaw * woodNeedle, leaf, woodLeaf), SNOW_COLOR, snowCover * mix(woodMore.x, woodMore.y, woodLeaf));
}
vec3 woodSky() { return vec3(0.0); }`;
// own: a look's woodColour and woodSky; with one the sun also glows through the leaves (leaflight.js)
export function woodland(shader, snowColor, own) {
  Object.assign(shader.uniforms, woodUniforms);
  // The light changes slowly over the land, so its sum is made at the ground's corners: needle, far needle, leafy; glow
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
varying vec4 vWoodLit;
#if NUM_DIR_LIGHTS > 0
struct DirectionalLight { vec3 direction; vec3 color; };
uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ]; uniform vec4 woodSun, woodSunLeafy, woodSunFar;
#endif`).replace('#include <project_vertex>', `#include <project_vertex>
vWoodLit = vec4(0.0);
#if NUM_DIR_LIGHTS > 0
{
  vec3 sunAt = directionalLights[0].direction, eyeAt = normalize(-mvPosition.xyz), upAt = viewMatrix[1].xyz; float high = dot(sunAt, upAt);
  vec4 way = vec4(high, sqrt(max(0.0, 1.0 - high * high)), dot(sunAt, eyeAt), dot(upAt, eyeAt)); float d = max(0.0, -way.z);
  vWoodLit = vec4(max(0.0, dot(woodSun, way)), max(0.0, dot(woodSunFar, way)), max(0.0, dot(woodSunLeafy, way)), d * d * d * d * d);
}
#endif`);
  // (declared before everything else: the looks' ground asks for `wood` too)
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${WOOD_PARS}`).replace('void main() {', `${(own || COLOUR).replaceAll('SNOW_COLOR', snowColor)}\nvoid main() {`)
    .replace('#include <emissivemap_fragment>', 'if (wood > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, woodColour(), wood);\n#include <emissivemap_fragment>')
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
#if NUM_DIR_LIGHTS > 0
if (wood > 0.0) {
  vec3 lit = vec3(mix(mix(vWoodLit.x, vWoodLit.y, woodFarOff), vWoodLit.z, woodLeaf)) WOOD_GLOW;
  reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, directionalLights[0].color * lit * woodOpen * diffuseColor.rgb * RECIPROCAL_PI, wood);
  reflectedLight.indirectDiffuse += woodSky() * diffuseColor.rgb * wood;
}
#endif`.replace('WOOD_GLOW', own ? '+ vWoodLit.w * vec3(0.483, 0.525, 0.231)' : ''));
}
