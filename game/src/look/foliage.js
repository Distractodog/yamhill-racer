// What leaves, needles, grass and bark of the detailed look are made of: the shared pictures (one stack for cards, one
// for bark) and the material that draws them: light through leaves, seasons, snow, wind, soft cut-out edges.
import * as THREE from 'three';
import { lookUniforms, weathered } from '../groundlook.js';
import { onlyLit, shadeStill } from './film.js';
import { U } from './surfaces.js';

const N = 512, CARDS = 14, BARKS = 5, DIR = 'assets/look/';
export const windTime = { value: 0 };
export const fades = { near: { value: new THREE.Vector2(36, 42) }, mid: { value: new THREE.Vector2(112, 128) } };       // m from the camera: from .. to
// 1 while leafy trees are bare: groundlook.js gives them the grey-brown of twigs in winter
export const bare = { value: 0 };
export const followSeason = () => { const a = lookUniforms.seasonTreeA.value, b = lookUniforms.seasonTreeB.value; return bare.value = lookUniforms.seasonOn.value > 0 && a.x > a.y && b.x < .3 ? 1 : 0; };

export const maps = {};
async function pixels(name, layers) {
  const bitmap = await createImageBitmap(await (await fetch(`${DIR}${name}.webp`)).blob(), { colorSpaceConversion: 'none' });
  const c = new OffscreenCanvas(N, N * layers), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bitmap, 0, 0); bitmap.close();
  return g.getImageData(0, 0, N, N * layers).data;
}
function stack(data, layers, srgb, format = THREE.RGBAFormat, wrap = THREE.ClampToEdgeWrapping) {
  const t = new THREE.DataArrayTexture(data, N, N, layers); t.format = format; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = wrap; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export async function loadMaps() {
  const [leaf, cover, bend, bark, rough] = await Promise.all([pixels('leaves', CARDS), pixels('leaves-a', CARDS), pixels('leaves-n', CARDS), pixels('bark', BARKS), pixels('bark-n', BARKS)]);
  const two = d => { const o = new Uint8Array(d.length / 2); for (let i = 0, k = 0; i < d.length; i += 4) { o[k++] = d[i]; o[k++] = d[i + 1]; } return o; };
  for (let i = 0; i < leaf.length; i += 4) leaf[i + 3] = cover[i];
  maps.leaf = { value: stack(leaf, CARDS, true) }; maps.leafBend = { value: stack(two(bend), CARDS, false, THREE.RGFormat) };
  maps.bark = { value: stack(bark, BARKS, true, THREE.RGBAFormat, THREE.RepeatWrapping) }; maps.barkBend = { value: stack(two(rough), BARKS, false, THREE.RGFormat, THREE.RepeatWrapping) };
  maps.bark.value.anisotropy = 8; return maps;
}

// a fine noise without a pattern, per pixel: which pixels change first when one level gives way to the next
export const DITHER = 'float ditherAt(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }';
// Light on leaves: softer round the crown than on a wall, and a warm glow through them when the sun stands behind. No
// gloss, and of the surroundings' light only two soft colours, above and below: cheap enough for a whole wood.
const LIGHT = `
uniform vec3 lkAbove, lkBelow; float leafy = 0.0;
void RE_Direct_Leaf(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) {
  float d = dot(n, l.direction), front = mix(saturate(d), saturate((d + 0.30) / 1.30), leafy);
  float through = leafy * (0.16 * saturate(0.5 - d * 0.5) + 0.42 * pow(saturate(dot(-v, l.direction)), 5.0));
  r.directDiffuse += l.color * RECIPROCAL_PI * m.diffuseColor * (front + through * vec3(1.15, 1.25, 0.55));
}
void RE_IndirectSpecular_Leaf(const in vec3 a, const in vec3 i, const in vec3 c, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) { r.indirectDiffuse += i * RECIPROCAL_PI * m.diffuseColor; }
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
#undef RE_IndirectSpecular
#define RE_IndirectSpecular RE_IndirectSpecular_Leaf
`;
const SOFT_ENV = 'iblIrradiance += PI * mix(lkBelow, lkAbove, 0.5 + 0.5 * dot(geometryNormal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));';
// weathered() colours a flat-shaded crown by its vertex colours; here the leaf pictures decide, pixel by pixel
export const cutSeason = v => { const a = v.indexOf('if (seasonOn > 0.0 && color.r'); if (a < 0) return v; const b = v.indexOf('\n}', a); return v.slice(0, a) + v.slice(b + 2); };
export const SEASON_ROOT = `
  float pick = fract(sin(dot(floor(root * 4.0), vec2(0.1299, 0.7823))) * 4375.85), tone = fract(pick * 7.31);
  vSeason = (pick < seasonSome ? seasonOther : mix(seasonTreeA, seasonTreeB, tone));`;
export const SNOWY = `if (snowCover > 0.0) diffuseColor.rgb = mix(clean, diffuseColor.rgb, leafy > 0.5 ? 0.10 + 0.62 * smoothstep(0.015, 0.085, dot(clean, vec3(0.3, 0.6, 0.1))) : 0.42);`;
export function lit(shader) {
  shader.uniforms.lkAbove = U.lkAbove; shader.uniforms.lkBelow = U.lkBelow;
  shader.fragmentShader = shadeStill(onlyLit(shader.fragmentShader)).replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>${LIGHT}`).replace('#include <lights_fragment_maps>', SOFT_ENV)
    .replace('#include <aomap_fragment>', '').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 1.0;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;');
}

// First only which leaves cover what (first: their depth, no light), then each spot is lit once, where the depth is the
// very same: a wood is ten leaves deep.
export const SAME = 'invariant gl_Position;\n';
export const second = m => { m.alphaToCoverage = false; m.alphaTest = 0; m.depthFunc = THREE.EqualDepth; m.depthWrite = false; return m; };
const PARS = `
uniform float windTime, bare; uniform vec2 fadeIn, fadeOut; attribute vec4 leafAt;
varying vec2 vLeaf; varying vec4 vPart; varying vec3 vSeason, vCrown; varying vec2 vFade;`;
// wind: the crown leans as in the old look (world.js), the leaves flutter on top of that near the camera
const place = own => `
  #ifdef USE_INSTANCING
    vec3 root3 = instanceMatrix[3].xyz; vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  #else
    vec3 root3 = modelMatrix[3].xyz; vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
  #endif
  if ((leafAt.w > 0.5 && leafAt.w < 1.5 && bare > 0.5) || (leafAt.w > 1.5 && leafAt.w < 2.5 && bare < 0.5)) transformed = vec3(0.0);
  float leans = root3.x * 0.013 + root3.z * 0.017, canopy = smoothstep(0.22, 1.1, position.y);
  transformed.x += sin(windTime * 1.15 + leans) * 0.012 * canopy; transformed.z += cos(windTime * 0.85 + leans) * 0.008 * canopy;
  float flap = dot(position, vec3(31.0, 17.0, 23.0)) + leans * 9.0;
  transformed += vec3(sin(windTime * 2.3 + flap), 0.6 * sin(windTime * 3.1 + flap * 1.3), cos(windTime * 1.9 + flap)) * leafAt.z * 0.045 / vec3(size.x, size.y, size.x);
  vec2 uvAt = uv;
  if (leafAt.w < 0.5) uvAt = vec2(uv.x * max(1.0, floor(size.y * 0.09 + 0.5)), uv.y * size.y * 0.55);
  vLeaf = uvAt; vPart = leafAt;
  float away = distance(root3 + vec3(0.0, size.y * 0.5, 0.0), cameraPosition);
  vFade = vec2(${own ? '1.0, 0.0' : `smoothstep(fadeIn.x, fadeIn.y, away), smoothstep(fadeOut.x, fadeOut.y, away)`});`;
// How much of a card's pixel is leaf. Far off a picture's thin parts average out to nothing: what is left counts for more, so
// a crown keeps its fullness. A card seen on edge would be a hard spike: it fades out instead. seen: the place, from the eye.
const SHARE = seen => `vec2 span = max(abs(dFdx(vLeaf)), abs(dFdy(vLeaf))) * ${N}.0;
    share *= 1.0 + (vPart.w > 1.5 && vPart.w < 2.5 ? 0.12 : 0.30) * max(0.0, log2(max(span.x, span.y)));
    share *= smoothstep(0.05, 0.30, abs(dot(normalize(cross(dFdx(${seen}), dFdy(${seen}))), normalize(${seen}))));`;
const FADED = 'float grain = ditherAt(gl_FragCoord.xy); if (grain >= vFade.x || grain < vFade.y || grain >= opacity) discard;';
// whole: in one pass, with cover and fading; else only the colour, cover was settled by the depth
const sample = whole => `
  if (vPart.w < 0.5) { vec3 at = vec3(vLeaf, vPart.x + 0.01); diffuseColor.rgb *= texture(barkMap, at).rgb * vPart.y; }
  else {
    vec4 card = texture(leafMap, vec3(vLeaf, vPart.x + 0.01));
    if (vPart.w < 1.5 && seasonOnF > 0.0) card.rgb = mix(card.rgb, vSeason * (0.18 + 0.66 * dot(card.rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.13), 0.88);
    ${whole ? `float share = card.a; ${SHARE('vViewPosition')} diffuseColor.a = share;` : ''}
    diffuseColor.rgb *= card.rgb * vPart.y; leafy = vPart.w < 1.5 || vPart.w > 2.5 ? 1.0 : 0.0;
  }
  ${whole ? FADED : ''}`;

// detail: with the cards' and the bark's own relief (near trees). alone: one tree that is not part of a wood (a falling top)
export function treeMaterial({ detail = false, alone = false, level = 'mid' } = {}) {
  const m = weathered(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, alphaTest: .40, roughness: 1 }), 'tree'), before = m.onBeforeCompile;
  m.alphaToCoverage = true;
  const none = { value: new THREE.Vector2(-2, -1) }, never = { value: new THREE.Vector2(1e8, 2e8) };
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    Object.assign(shader.uniforms, { windTime, bare, leafMap: maps.leaf, barkMap: maps.bark, leafBend: maps.leafBend, barkBend: maps.barkBend, seasonOnF: lookUniforms.seasonOn, fadeIn: level === 'near' ? none : fades.near, fadeOut: level === 'near' ? fades.near : level === 'mid' ? fades.mid : never });
    shader.vertexShader = cutSeason(shader.vertexShader).replace('#include <common>', `#include <common>${alone ? '' : SAME}${PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${place(alone)}\n vec2 root = root3.xz;${SEASON_ROOT}
  vCrown = normalize(transformedNormal);`);
    lit(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray leafMap, barkMap, leafBend, barkBend; uniform float seasonOnF;
varying vec2 vLeaf; varying vec4 vPart; varying vec3 vSeason, vCrown; varying vec2 vFade; ${DITHER}`)
      .replace('#include <map_fragment>', sample(alone))
      .replace('#include <normal_fragment_begin>', `vec3 normal = normalize(vCrown), nonPerturbedNormal = normal; float faceDirection = 1.0;
${detail ? `{ vec3 at = vec3(vLeaf, vPart.x + 0.01); vec2 b = (vPart.w < 0.5 ? texture(barkBend, at).rg * 2.2 - 1.1 : (texture(leafBend, at).rg * 2.0 - 1.0) * 0.8);
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec2 ux = dFdx(vLeaf), uy = dFdy(vLeaf); vec3 c1 = cross(dy, normal), c0 = cross(normal, dx);
  vec3 T = c1 * ux.x + c0 * uy.x, B = -(c1 * ux.y + c0 * uy.y); float k = max(dot(T, T), dot(B, B)); k = k > 0.0 ? inversesqrt(k) : 0.0;
  normal = normalize(normal + (T * b.x + B * b.y) * k * (1.0 - smoothstep(18.0, 40.0, length(vViewPosition)))); }` : ''}`)
      .replace('#include <normal_fragment_maps>', `vec3 clean = diffuseColor.rgb;\n#include <normal_fragment_maps>`)
      .replace('#include <emissivemap_fragment>', `${SNOWY}\n#include <emissivemap_fragment>`);
  };
  const key = `yr-real-tree|${detail}|${alone}|${level}`; m.customProgramCacheKey = () => key; return alone ? m : second(m);
}
// the same trees, only their depth
export function treeFirst(level) {
  const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, alphaTest: .40, colorWrite: false, fog: false }), never = { value: new THREE.Vector2(1e8, 2e8) }, none = { value: new THREE.Vector2(-2, -1) }; m.alphaToCoverage = true;
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { windTime, bare, leafMap: maps.leaf, fadeIn: level === 'near' ? none : fades.near, fadeOut: level === 'near' ? fades.near : level === 'mid' ? fades.mid : never });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>${SAME}${PARS} varying vec3 vSeen;`).replace('#include <begin_vertex>', `#include <begin_vertex>${place(false)}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSeen = -mvPosition.xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray leafMap; varying vec2 vLeaf; varying vec4 vPart; varying vec2 vFade; varying vec3 vSeen; ${DITHER}`)
      .replace('#include <map_fragment>', `if (vPart.w > 0.5) { float share = texture(leafMap, vec3(vLeaf, vPart.x + 0.01)).a; ${SHARE('vSeen')} diffuseColor.a = share; }
  ${FADED}`);
  };
  m.customProgramCacheKey = () => 'yr-real-tree-first|' + level; return m;
}
// the same trees as shadow casters
export function treeDepth() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, alphaTest: .35 });
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { windTime, bare, leafMap: maps.leaf });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float windTime, bare; attribute vec4 leafAt; varying vec2 vLeaf; varying vec4 vPart; varying vec2 vFade;').replace('#include <begin_vertex>', `#include <begin_vertex>${place(true)}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray leafMap; varying vec2 vLeaf; varying vec4 vPart;')
      .replace('#include <map_fragment>', 'if (vPart.w > 0.5) diffuseColor.a = texture(leafMap, vec3(vLeaf, vPart.x + 0.01)).a * 1.25;');
  };
  m.customProgramCacheKey = () => 'yr-real-tree-shade'; return m;
}
