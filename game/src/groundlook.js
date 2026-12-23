// What season, snow and distant shade do to the world's materials: one set of shared uniforms and one patch for each
// kind of material, so changing any of them never compiles a shader or touches a mesh. In summer without snow the added
// code is skipped and the picture is the one from before; without sun shadows (Low) the shade is not compiled in at all.
// atmosphere.js sets the season and the snow, farshadows.js the shade. Colours are linear.
import * as THREE from '../vendor/three/three.module.js';

export const SEASONS = [
  { id: 'spring', name: 'Spring' }, { id: 'summer', name: 'Summer' }, { id: 'autumn', name: 'Autumn' }, { id: 'winter', name: 'Winter' },
];
// grass, leaf, crop: the colour (at brightness 1) that open grass, woodland and ripe fields take, by `amount`.
// treeA–treeB: the range of broadleaf crowns; some: share of them in the colour `other` (spring blossom, last leaves).
const TINT = {
  spring: { grass: [.47, 1.25, .28], leaf: [.75, 1.13, .22], crop: [.50, 1.18, .24], amount: [.7, .8], treeA: [.15, .36, .06], treeB: [.26, .44, .08], other: [.80, .52, .60], some: .13 },
  autumn: { grass: [.98, 1.04, .30], leaf: [2.05, .74, .14], crop: [1.3, .96, .50], amount: [.72, .7], treeA: [.56, .10, .022], treeB: [.72, .38, .04], other: [.17, .22, .05], some: .2 },
  winter: { grass: [.98, .94, .56], leaf: [1.12, .92, .70], crop: [1.0, .78, .54], amount: [.74, .8], treeA: [.125, .098, .078], treeB: [.19, .150, .118], other: [.10, .12, .06], some: .12 },
};
const v3 = () => ({ value: new THREE.Vector3() });
export const lookUniforms = {
  seasonOn: { value: 0 }, seasonGrass: v3(), seasonLeaf: v3(), seasonCrop: v3(), seasonAmount: { value: new THREE.Vector2() },
  seasonTreeA: v3(), seasonTreeB: v3(), seasonOther: v3(), seasonSome: { value: 0 },
  snowCover: { value: 0 },
};
// x: strength (0 = none); map and matrix of the finished picture (farshadows.js)
// Stands in while there is no picture: a shadow sampler without a depth texture makes the browser drop the whole draw.
export const NO_SHADE = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
NO_SHADE.compareFunction = THREE.LessEqualCompare; NO_SHADE.needsUpdate = true;
export const shadeUniforms = { farShade: { value: 0 }, farShadeMap: { value: NO_SHADE }, farShadeMatrix: { value: new THREE.Matrix4() } };

export function setSeason(id) {
  const t = TINT[id], u = lookUniforms;
  u.seasonOn.value = t ? 1 : 0;
  if (!t) return;
  for (const [name, key] of [['seasonGrass', 'grass'], ['seasonLeaf', 'leaf'], ['seasonCrop', 'crop'], ['seasonTreeA', 'treeA'], ['seasonTreeB', 'treeB'], ['seasonOther', 'other']]) u[name].value.fromArray(t[key]);
  u.seasonAmount.value.fromArray(t.amount); u.seasonSome.value = t.some;
}
export const setSnowCover = v => { lookUniforms.snowCover.value = v; };

// Only plants change: greens that are not the blue-green of firs, and the gold of ripe fields. Roads, soil and roofs keep
// their colours. Also used on the pictures of the land from the air and far away, so all of them agree.
export const SEASON_GLSL = `
uniform float seasonOn; uniform vec3 seasonGrass, seasonLeaf, seasonCrop; uniform vec2 seasonAmount;
vec3 seasonGround(vec3 c) {
  float top = max(max(c.r, c.g), 1e-4), red = max(c.r, 1e-4), l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float green = smoothstep(0.02, 0.22, (c.g - max(c.r, c.b)) / top) * (1.0 - smoothstep(0.62, 0.95, c.b / red));
  float crop = step(c.g, c.r) * smoothstep(0.62, 0.72, c.g / red) * (1.0 - smoothstep(0.32, 0.45, c.b / red));
  c = mix(c, mix(seasonLeaf, seasonGrass, smoothstep(0.13, 0.28, c.g)) * l, green * seasonAmount.x);
  return mix(c, seasonCrop * l, crop * seasonAmount.y);
}`;
export const SNOW_COLOR = 'vec3(0.80, 0.85, 0.93)';
const UP = '(viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz';
// how much snow lies on a face, by how level it is. Ground: patchy at first (its own grain); roads keep dark tracks.
const SNOW = {
  ground: `smoothstep(0.0, 0.4, snowCover * 1.45 - g2 * 0.75 - g1 * 0.3) * smoothstep(0.5, 0.8, up)`,
  road: `0.55 * smoothstep(0.0, 0.6, snowCover * 1.15 - g2 * 0.8 - g1 * 0.4) * smoothstep(0.5, 0.8, up)`,
  far: `snowCover * smoothstep(0.4, 0.75, up)`,
  tree: `snowCover * smoothstep(0.08, 0.5, up)`,
  grass: `0.6 * snowCover`,
  roof: `snowCover * smoothstep(0.35, 0.7, up)`,
};

const SHADE_CHUNK = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= farShadeAt();');

// A low beam grazing a bank lights every second facet: a saw-tooth edge. On open ground the lamps see the smooth slope
// (terrainmesh.js edgeNormal); sun and moon keep the facets.
const spotAt = SHADE_CHUNK.indexOf('NUM_SPOT_LIGHTS');
const GROUND_CHUNK = spotAt < 0 ? SHADE_CHUNK : SHADE_CHUNK.slice(0, spotAt)
  + SHADE_CHUNK.slice(spotAt).replace('geometryPosition, geometryNormal,', 'geometryPosition, normalize(vEdgeNormal),');

// kind: 'ground' | 'road' (the ground's grain g1, g2 must exist) | 'far' | 'tree' | 'roof' | 'grass'
export function weathered(material, kind) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, lookUniforms, shadeUniforms);
    const plants = kind === 'ground' || kind === 'far' || kind === 'grass', tree = kind === 'tree';
    // a tree is in the shade as a whole, by what stands over its top: no speckles between its own faces
    // a building is not shaded by what is within 4 m (its own eaves: too fine for this picture; 1.0 is 8 km deep)
    const at = tree ? 'vec4(0.0, 1.12, 0.0, 1.0)' : 'vec4(transformed, 1.0)';
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
#if defined( USE_SHADOWMAP )
uniform mat4 farShadeMatrix; varying vec3 vFarShade;
#endif
${tree ? 'uniform float seasonOn, seasonSome; uniform vec3 seasonTreeA, seasonTreeB, seasonOther;' : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
#if defined( USE_SHADOWMAP )
{ vec4 shadeAt = ${at};
#ifdef USE_INSTANCING
  shadeAt = instanceMatrix * shadeAt;
#endif
  vFarShade = (farShadeMatrix * modelMatrix * shadeAt).xyz;${kind === 'roof' ? ' vFarShade.z -= 0.0005;' : ''} }
#endif`);
    if (tree) shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
if (seasonOn > 0.0 && color.r > color.b * 1.05 && color.g > color.r) {
#ifdef USE_INSTANCING
  vec2 root = instanceMatrix[3].xz;
#else
  vec2 root = modelMatrix[3].xz;
#endif
  float pick = fract(sin(dot(floor(root * 4.0), vec2(0.1299, 0.7823))) * 4375.85), tone = fract(pick * 7.31);
  vColor.rgb = (pick < seasonSome ? seasonOther : mix(seasonTreeA, seasonTreeB, tone)) * (0.72 + 1.3 * color.g);
}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
uniform float snowCover;
#if defined( USE_SHADOWMAP )
uniform float farShade; uniform highp sampler2DShadow farShadeMap; varying vec3 vFarShade;
#endif
float farShadeAt() {
#if defined( USE_SHADOWMAP )
  if (farShade <= 0.0) return 1.0;
  vec2 rim = abs(vFarShade.xy - 0.5);
  // gives way to the sharp shadow around the vehicle, and fades out towards its own edge
  float w = farShade * (1.0 - smoothstep(0.40, 0.5, max(rim.x, rim.y)))${tree ? '' : ' * smoothstep(18.0, 58.0, length(vViewPosition))'};
  if (w > 0.0) return mix(1.0, texture(farShadeMap, vFarShade), w);
#endif
  return 1.0;
}
${plants ? SEASON_GLSL : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${plants ? 'if (seasonOn > 0.0) diffuseColor.rgb = seasonGround(diffuseColor.rgb);' : ''}
${SNOW[kind] ? `if (snowCover > 0.0) { float up = dot(normal, ${UP}); diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR}, ${SNOW[kind]}); }` : ''}`)
      .replace('#include <lights_fragment_begin>', kind === 'ground' ? GROUND_CHUNK : SHADE_CHUNK);
  };
  material.customProgramCacheKey = () => `yr-look-${kind}|${key}`;
  return material;
}
