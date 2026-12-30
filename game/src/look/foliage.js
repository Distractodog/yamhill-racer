// What leaves, needles, grass and bark of the detailed look are made of: the shared pictures (one stack for cards, one
// for bark) and the material that draws them: light through leaves, seasons, snow, wind, soft cut-out edges.
import * as THREE from 'three';
import { lookUniforms } from '../groundlook.js';
import { FRAGMENT, VERTEX, leafUniforms } from './leaflight.js';

import { picture, replaceTexture } from './pictures.js';

const N = 512, BARKS = 5, DIR = 'assets/look/';
export const CARDS = 14;                                 // pictures of leaves in the stack; the bark's follow
export const windTime = { value: 0 };
export const fade = { value: new THREE.Vector2(52, 62) };      // m from the camera, from .. to: where a real tree gives way to its picture
// 1 while leafy trees are bare: groundlook.js gives them the grey-brown of twigs in winter
export const bare = { value: 0 };
export const followSeason = () => { const a = lookUniforms.seasonTreeA.value, b = lookUniforms.seasonTreeB.value; return bare.value = lookUniforms.seasonOn.value > 0 && a.x > a.y && b.x < .3 ? 1 : 0; };

export const maps = { leaf: { value: null }, leafBend: { value: null }, leafMean: { value: [] } };
async function pixels(name, layers) {
  const image = await picture(DIR + name + '.webp', N, N * layers);
  if (image) return image.data;
  const data = new Uint8Array(N * N * layers * 4);
  if (name === 'leaves-a') data.fill(255);
  else if (name.endsWith('-n')) data.fill(128);
  else {
    const rgb = name === 'bark' ? [103,82,59,255] : [100,131,65,255];
    for (let i = 0; i < data.length; i += 4) data.set(rgb, i);
  }
  return data;
}
function stack(data, layers, srgb, format = THREE.RGBAFormat, size = N) {
  const t = new THREE.DataArrayTexture(data, size, size, layers); t.format = format; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export function neutralMaps(renderer) {
  const count = CARDS + BARKS, rgba = new Uint8Array(4 * count);
  for (let i = 0; i < count; i++) rgba.set(i < CARDS ? [100,131,65,255] : [103,82,59,255], i * 4);
  maps.leafMean.value = Array.from({ length: CARDS }, () => new THREE.Vector3(.13, .23, .053));
  replaceTexture(renderer, maps.leaf, stack(rgba, count, true, THREE.RGBAFormat, 1));
  replaceTexture(renderer, maps.leafBend, stack(new Uint8Array(2 * count).fill(128), count, false, THREE.RGFormat, 1));
}
export async function loadMaps(renderer) {
  const [leaf, cover, bend, bark, rough] = await Promise.all([pixels('leaves', CARDS), pixels('leaves-a', CARDS), pixels('leaves-n', CARDS), pixels('bark', BARKS), pixels('bark-n', BARKS)]);
  const two = d => { const o = new Uint8Array(d.length / 2); for (let i = 0, k = 0; i < d.length; i += 4) { o[k++] = d[i]; o[k++] = d[i + 1]; } return o; };
  for (let i = 0; i < leaf.length; i += 4) leaf[i + 3] = cover[i];
  // the mean colour of each picture's leaves: the picture itself is brown where it is see-through
  maps.leafMean.value = Array.from({ length: CARDS }, (_, l) => { const sum = [0, 0, 0, 1e-6], c = new THREE.Color(); for (let i = l * N * N * 4; i < (l + 1) * N * N * 4; i += 28) { const a = leaf[i + 3]; if (a < 128) continue; c.setRGB(leaf[i] / 255, leaf[i + 1] / 255, leaf[i + 2] / 255, THREE.SRGBColorSpace); sum[0] += c.r; sum[1] += c.g; sum[2] += c.b; sum[3]++; } return new THREE.Vector3(...sum.slice(0, 3)).divideScalar(sum[3]); });
  // leaves and bark in one stack: a tree's pixel then takes one look-up without asking which it is. Bark: whole everywhere
  for (let i = 3; i < bark.length; i += 4) bark[i] = 255;
  const both = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  replaceTexture(renderer, maps.leaf, stack(both(leaf, bark), CARDS + BARKS, true));
  replaceTexture(renderer, maps.leafBend, stack(both(two(bend), two(rough)), CARDS + BARKS, false, THREE.RGFormat));
}

// a fine noise without a pattern, per pixel: which pixels change first when one level gives way to the next
export const DITHER = 'float ditherAt(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }';
// A tree may also give way to its picture out of turn, over SWAP seconds: `swap` of its instance is 0 for a tree that goes by
// its distance, else the time (swapTime) at which it began to become its picture, or minus the time it began to be itself again.
export const swapTime = { value: 0 }, SWAP = .6;
export const SWAPPED = `attribute float swap; uniform float swapTime; float swapped() { return swap == 0.0 ? 0.0 : swap > 0.0 ? saturate((swapTime - swap) / ${SWAP}) : 1.0 - saturate((swapTime + swap) / ${SWAP}); }`;
export const CUT = .40;
// a: how much of the pixel is covered, with a soft edge one pixel wide. (three.js's own has no width at all where the cover does
// not change, as on bark: GLSL leaves that sum open.) Before any discard: slopes are not certain after one.
export const cut = at => `diffuseColor.a = smoothstep(${at.toFixed(2)}, ${at.toFixed(2)} + max(fwidth(diffuseColor.a), 1e-4), diffuseColor.a);`;
// own: one tree by itself (a falling top). body: only what has no holes: bark and the cores; those of a tree that is giving way
// to its picture are drawn with its leaves, for that has to go pixel by pixel
const PLACE = (own, body) => `
${own ? '' : SWAPPED}
attribute vec4 leafAt; attribute vec3 alongU, alongV; uniform float windTime, bare; uniform vec2 fadeOut; uniform vec3 diffuse;
varying vec4 lfAt, lfTint, lfMore, lfSeason;      // lfAt: place in the picture, which one, how much its thin parts count far off; lfMore: relief, edge, gone
void main() {
  #ifdef USE_INSTANCING
    mat4 way = instanceMatrix; vec3 tint = instanceColor;
  #else
    mat4 way = modelMatrix; vec3 tint = diffuse;
  #endif
  vec3 size = vec3(length(way[0].xyz), length(way[1].xyz), length(way[2].xyz)), root = way[3].xyz, p = position, middle = root + vec3(0.0, size.y * 0.5, 0.0);
  float role = leafAt.w, away = distance(middle, cameraPosition), gone = ${own ? '0.0' : 'max(smoothstep(fadeOut.x, fadeOut.y, away), swapped())'};
  // wholly gone, or not of this season: not one pixel of it is tried
  bool closed = role < 0.5 || role > 3.5; if (${own ? 'false' : body ? '!closed || gone > 0.0' : 'closed && gone <= 0.0'}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (gone >= 1.0 || size.y <= 0.0 || (((role > 0.5 && role < 1.5) || role > 4.5) && bare > 0.5) || (role > 1.5 && role < 2.5 && bare < 0.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // near by, the half of a needle tree's core on this side gives way: the trunk stands before the rest and is seen between the boughs
  if (role > 3.5 && role < 4.5) { vec2 here = normalize((transpose(mat3(way)) * vec3(cameraPosition.x - root.x, 0.0, cameraPosition.z - root.z)).xz); p.xz -= here * max(dot(p.xz, here), 0.0) * (1.0 - smoothstep(40.0, 58.0, away)); }
  // wind: the crown leans as in the old look (world.js), the leaves flutter on top of that
  float leans = root.x * 0.013 + root.z * 0.017, canopy = smoothstep(0.22, 1.1, p.y), flap = dot(p, vec3(31.0, 17.0, 23.0)) + leans * 9.0;
  p.x += sin(windTime * 1.15 + leans) * 0.012 * canopy; p.z += cos(windTime * 0.85 + leans) * 0.008 * canopy;
  p += vec3(sin(windTime * 2.3 + flap), 0.6 * sin(windTime * 3.1 + flap * 1.3), cos(windTime * 1.9 + flap)) * leafAt.z * 0.045 / size;
  mat3 turn = mat3(way[0].xyz / (size.x * size.x), way[1].xyz / (size.y * size.y), way[2].xyz / (size.z * size.z));      // for directions of surfaces
  vec3 world = (way * vec4(p, 1.0)).xyz, n = normalize(turn * normal), u = normalize(turn * alongU), v = normalize(turn * alongV), eye = normalize(cameraPosition - world), sun = leafSunWay();
  leafAtCorner(world, world, n, root + vec3(0.0, size.y * 1.12, 0.0));
  bool bark = role < 0.5; lfAt = bark ? vec4(uv.x * max(1.0, floor(size.y * 0.09 + 0.5)), uv.y * size.y * 0.55, leafAt.x + ${CARDS}.0, 0.0) : vec4(uv, leafAt.x, role > 3.5 ? -1.0 : role > 1.5 && role < 2.5 ? 0.12 : 0.30);
  lfTint = vec4(tint * leafAt.y, bark || (role > 1.5 && role < 2.5) ? 0.0 : 1.0);
  // relief: how much the picture's slopes turn the surface towards the sun. A card seen on edge would be a hard spike: it fades out instead
  lfMore = vec4(vec2(dot(u, sun), -dot(v, sun)) * (bark ? 1.1 : 0.8) * (1.0 - smoothstep(18.0, 40.0, distance(world, cameraPosition))), closed ? 1.0 : smoothstep(0.05, 0.30, abs(dot(normalize(cross(u, v)), eye))), gone);
  float pick = fract(sin(dot(floor(root.xz * 4.0), vec2(0.1299, 0.7823))) * 4375.85); lfSeason = vec4(pick < seasonSome ? seasonOther : mix(seasonTreeA, seasonTreeB, fract(pick * 7.31)), (role > 0.5 && role < 1.5) || role > 4.5 ? 0.88 : 0.0);
}`;
// The closed core of a crown: the picture's leaves, and between them the same green, darker.
export const CORE = `uniform vec3 leafMean[${CARDS}]; vec3 coreColour(vec4 card, float layer) { return mix(leafMean[int(layer + 0.5)] * 0.72, card.rgb * 0.95, card.a); }`;
// How much of a card's pixel is leaf: far off a picture's thin parts average out to nothing, so what is left counts for more
// and a crown keeps its fullness (lfAt.w; below 0: the core).
const LEAF = body => `
precision highp sampler2DArray; uniform sampler2DArray leafMap, leafBend; uniform float seasonOn, opacity;
varying vec4 lfAt, lfTint, lfMore, lfSeason; ${DITHER}
${CORE}
void main() {
  vec4 card = texture(leafMap, lfAt.xyz); float share = 1.0; if (lfAt.w < 0.0) card.rgb = coreColour(card, lfAt.z); vec2 slope = texture(leafBend, lfAt.xyz).rg * 2.0 - 1.0;
  ${body ? '' : `vec2 span = max(abs(dFdx(lfAt.xy)), abs(dFdy(lfAt.xy))) * ${N}.0;
  share = lfAt.w < 0.0 ? 1.0 : card.a * lfMore.z * (1.0 + lfAt.w * log2(max(max(span.x, span.y), 1.0))); float grain = ditherAt(gl_FragCoord.xy);
  share = smoothstep(${CUT.toFixed(2)}, ${CUT.toFixed(2)} + max(fwidth(share), 1e-4), share); if (share <= 0.0 || grain < lfMore.w || grain >= opacity) discard;`}
  if (seasonOn > 0.0) card.rgb = mix(card.rgb, lfSeason.rgb * (0.18 + 0.66 * dot(card.rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.13), lfSeason.a);
  gl_FragColor = leafColour(leafDeep(treeSnow(card.rgb * lfTint.rgb, lfTint.w, lfSun.w), lfTint.w), lfTint.w, lfSun.x + dot(slope, lfMore.xy), lfSun.w, share);
}`;

export function treeMaterial({ alone = false, body = false } = {}) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.alphaToCoverage = !body;
  m.onBeforeCompile = shader => {
    leafUniforms(shader); Object.assign(shader.uniforms, { windTime, bare, swapTime, leafMap: maps.leaf, leafBend: maps.leafBend, leafMean: maps.leafMean, fadeOut: fade });
    shader.vertexShader = VERTEX + PLACE(alone, body); shader.fragmentShader = FRAGMENT + LEAF(body);
  };
  const key = `yr-real-tree|${alone}|${body}`; m.customProgramCacheKey = () => key; return m;
}
