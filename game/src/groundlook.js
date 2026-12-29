// What season, snow and distant shade do to the world's materials: one set of shared uniforms and one patch for each
// kind of material, so changing any of them never compiles a shader or touches a mesh. In summer without snow the added
// code is skipped and the picture is the one from before; without sun shadows (Low) the shade is not compiled in at all.
// atmosphere.js sets the season and the snow, farshadows.js the shade. Colours are linear.
import * as THREE from '../vendor/three/three.module.js';
import { WOOD_PARS, woodland } from './woodlook.js';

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
  snowCover: { value: 0 }, snowfall: { value: 0 },      // snowfall: seconds of full snow fallen so far (it fills tyre tracks)
  grainMap: { value: null },                            // the ground's grain (grainPixels below), once world.js has drawn it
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
export const setSnowCover = (v, fallen = 0) => { lookUniforms.snowCover.value = v; lookUniforms.snowfall.value += fallen; };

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
// The ground's grain: 256² RGBA pixels, value noise at two scales (r fine, g coarse), tileable. world.js makes its texture.
export const GRAIN = 256;
let _pixels = null;
export function grainPixels() {
  if (_pixels) return _pixels;
  const n = GRAIN, data = new Uint8ClampedArray(n * n * 4);
  let seed = 9; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const grid = (k) => { const g = []; for (let i = 0; i < k * k; i++) g.push(r()); return (x, y) => {
    const fx = x * k / n, fy = y * k / n, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const at = (a, b) => g[((b % k + k) % k) * k + ((a % k + k) % k)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy; }; };
  const a = grid(32), b = grid(8), d = grid(64);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    data[i] = (a(x, y) * 0.6 + d(x, y) * 0.4) * 255; data[i + 1] = b(x, y) * 255; data[i + 2] = 0; data[i + 3] = 255;
  }
  return (_pixels = data);
}
// How much snow lies on a face, by how level it is. Ground: patchy at first (its own grain); roads keep dark tracks.
// snowLies below is the same sum for one point (tyre effects), and the tyre tracks' shader uses these very lines.
const LIES = {
  ground: `smoothstep(0.0, 0.4, snowCover * 1.45 - g2 * 0.75 - g1 * 0.3) * smoothstep(0.5, 0.8, up)`,
  road: `smoothstep(0.0, 0.6, snowCover * 1.15 - g2 * 0.8 - g1 * 0.4) * smoothstep(0.5, 0.8, up)`,
  flat: `snowCover * smoothstep(0.5, 0.8, up)`,
};
const GRAIN_AT = { g1: [3.1, 0], g2: [23, 0.37] };      // metres a tile of the grain covers, and its shift (world.js groundMaterial)
const step01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function grainAt([size, shift], channel, x, z) {
  const u = x / size + shift, v = z / size + shift, n = GRAIN;      // a canvas texture is upside down: v counts from the last row
  return grainPixels()[((n - 1 - Math.floor((v - Math.floor(v)) * n)) * n + Math.floor((u - Math.floor(u)) * n)) * 4 + channel] / 255;
}
// kind: 'ground' | 'road' | 'flat'; up: how level (the y of its normal). 0 = bare .. 1 = as white as it gets
export function snowLies(kind, cover, x, z, up) {
  if (!(cover > 0)) return 0;
  const level = step01(0.5, 0.8, up);
  if (kind === 'flat') return cover * level;
  const g1 = grainAt(GRAIN_AT.g1, 0, x, z), g2 = grainAt(GRAIN_AT.g2, 1, x, z);
  return level * (kind === 'road' ? step01(0, 0.6, cover * 1.15 - g2 * 0.8 - g1 * 0.4) : step01(0, 0.4, cover * 1.45 - g2 * 0.75 - g1 * 0.3));
}
const SNOW = {
  ground: LIES.ground,
  road: `0.55 * ${LIES.road}`,
  flat: LIES.flat,
  far: `snowCover * smoothstep(0.4, 0.75, up)`,
  tree: `snowCover * smoothstep(0.08, 0.5, up)`,
  roof: `snowCover * smoothstep(0.35, 0.7, up)`,
};

const SHADE_CHUNK = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= farShadeAt();');

// A low beam grazing a bank lights every second facet: a saw-tooth edge. On open ground the lamps see the smooth slope
// (terrainmesh.js edgeNormal); sun and moon keep the facets.
const WOOD_CHUNK = c => c.replace('directLight.color *= farShadeAt();', 'woodOpen = farShadeAt(); directLight.color *= woodOpen;');      // (woodlook.js)
const spotAt = SHADE_CHUNK.indexOf('NUM_SPOT_LIGHTS');
const GROUND_CHUNK = spotAt < 0 ? SHADE_CHUNK : SHADE_CHUNK.slice(0, spotAt)
  + SHADE_CHUNK.slice(spotAt).replace('geometryPosition, geometryNormal,', 'geometryPosition, normalize(vEdgeNormal),');

// kind: 'ground' | 'road' (the ground's grain g1, g2 must exist) | 'far' | 'tree' | 'roof' | 'track' (snowTrackMaterial)
// The detailed look (look/materials.js) takes over whole kinds of material here; null = the game as it was
let look = null;
export const useLook = l => { look = l; };
export const waterLook = shader => look?.water(shader);
export function weathered(material, kind) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, lookUniforms, shadeUniforms);
    const plants = kind === 'ground' || kind === 'far', tree = kind === 'tree';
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
${plants ? SEASON_GLSL + WOOD_PARS : ''}`)
      .replace('#include <normal_fragment_maps>', look?.[kind] ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
${plants ? 'if (seasonOn > 0.0) diffuseColor.rgb = seasonGround(diffuseColor.rgb);' : ''}
${SNOW[kind] ? `if (snowCover > 0.0) { float up = dot(normal, ${UP}); diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR}, ${SNOW[kind]}); }` : ''}`)
      .replace('#include <lights_fragment_begin>', kind === 'ground' ? WOOD_CHUNK(GROUND_CHUNK) : plants ? WOOD_CHUNK(SHADE_CHUNK) : SHADE_CHUNK);
    look?.[kind]?.(shader, { snow: SNOW[kind], snowColor: SNOW_COLOR });
    if (plants) woodland(shader, SNOW_COLOR, look?.wood);
  };
  material.customProgramCacheKey = () => `yr-look-${kind}|${key}${look?.[kind] ? `|real${look.tag()}` : ''}`;
  return material;
}

// Sports ground and paving drawn as a layer of its own on the land (track, courts, plaza): just the snow, nothing else changes.
export function snowed(material) {
  material.onBeforeCompile = shader => {
    shader.uniforms.snowCover = lookUniforms.snowCover;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float snowCover;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (snowCover > 0.0) { float up = abs(dot(normal, ${UP})); diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR}, ${SNOW.flat}); }`);
  };
  material.customProgramCacheKey = () => 'yr-snowed';
  return material;
}

// Tyre tracks pressed into the snow (effects.js lays them): lit and shaded like the ground, so they are right at night,
// in headlights and in shadow, and drawn only where the ground's own snow is drawn at this moment.
// mcol: what shows in the middle; info: strength, across 0..1, snowfall when laid, 2 × TRACK_KINDS index + roughness 0..1
export const TRACK_KINDS = ['ground', 'road', 'flat'];
const TRACK_FILLS = [120, 900];           // seconds of full snowfall: a track starts to fill in, is gone
export function snowTrackMaterial() {
  const material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, flatShading: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  material.onBeforeCompile = shader => {
    // no normals: up is close enough for the shadow lookup (see world.js). Far off, coarser ground may rise through a
    // track: it is tested as if a little closer, like the roads (world.js towardsCamera).
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 mcol; attribute vec4 info; varying vec3 vMiddle; varying vec4 vTrack; varying vec2 vAt;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <project_vertex>', `#include <project_vertex>
vMiddle = mcol; vTrack = info; vAt = position.xz;
gl_Position.z += projectionMatrix[3][2] * 0.008 * smoothstep(30.0, 400.0, length(mvPosition.xyz));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMiddle; varying vec4 vTrack; varying vec2 vAt; uniform sampler2D grainMap; uniform float snowfall;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float g1 = texture2D(grainMap, vAt / ${GRAIN_AT.g1[0].toFixed(1)}).r, g2 = texture2D(grainMap, vAt / ${GRAIN_AT.g2[0].toFixed(1)} + ${GRAIN_AT.g2[1]}).g;
  float up = dot(normal, ${UP}), kind = floor(vTrack.w * 0.5 + 0.02), rough = clamp(vTrack.w - 2.0 * kind, 0.0, 1.0), lies;
  if (kind < 0.5) lies = ${LIES.ground}; else if (kind < 1.5) lies = ${LIES.road}; else lies = ${LIES.flat};
  float off = abs(vTrack.y * 2.0 - 1.0) + (texture2D(grainMap, vAt / 1.3).r - 0.5) * (0.12 + 0.5 * rough);   // 0 middle .. 1 rim
  float rim = smoothstep(0.60, 0.72, off), wall = smoothstep(0.46, 0.60, off) * (1.0 - rim);
  vec3 middle = vMiddle * (kind > 0.5 && kind < 1.5 ? 0.76 * (0.82 + g1 * 0.32) * (0.9 + g2 * 0.2) :   // the wet road
     0.94 + g1 * 0.12) * (1.0 - 0.18 * wall);
  diffuseColor.rgb = mix(middle, vec3(0.93, 0.96, 1.0), rim);
  float shape = mix(0.9, 0.75, rim) * (1.0 - smoothstep(0.86, 1.0, off));
  // far off a track is thinner than a pixel: its average, or it would break up into dashes
  float thin = smoothstep(0.25, 0.8, fwidth(vTrack.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, middle, thin); shape = mix(shape, 0.7, thin);
  diffuseColor.a = vTrack.x * lies * (1.0 - smoothstep(${TRACK_FILLS[0].toFixed(1)}, ${TRACK_FILLS[1].toFixed(1)}, snowfall - vTrack.z)) * shape;
  if (diffuseColor.a < 0.004) discard;
}`);
  };
  return weathered(material, 'track');
}
