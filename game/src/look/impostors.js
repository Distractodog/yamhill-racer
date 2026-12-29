// Trees far away: a flat picture turned to the camera, taken from the detailed tree itself at the start, from eight sides
// and four heights, with the direction of its surface, so sun, night, snow and seasons light it like the tree it stands for.
import * as THREE from 'three';
import { SHAPE_STEP } from '../treeshapes.js';
import { CARDS, CORE, DITHER, SWAPPED, bare, cut, fade, maps, swapTime } from './foliage.js';
import { FRAGMENT, VERTEX, leafUniforms } from './leaflight.js';
import { WIDTH } from './treemodels.js';

const FULL = .53;                                         // how much of a picture's pixel must be tree: as full as the tree itself (tools/look/levels.mjs)
const SIDES = 8, TILTS = [0, 24, 50, 82].map(a => a * Math.PI / 180), W = 96, H = 192, SHAPES = 24, LW = W * SIDES, LH = H * TILTS.length, FINE = 2;
// How wide a crown's picture is at each height, whichever way the tree is turned: the narrowest strip of three pieces round it
function outline(p, reach, k) {
  const N = 48, most = new Float64Array(N + 1);
  for (const tilt of TILTS.slice(0, 2)) { const h = .56 * Math.cos(tilt) + reach * k * Math.sin(tilt); for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)), y = (p.getY(i) - .5) * Math.cos(tilt), s = r * k * Math.sin(tilt), w = Math.min(1, r / reach + .02); for (const q of [y - s, y, y + s]) { const j = (Math.max(-1, Math.min(1, q / h)) + 1) / 2 * N; for (const e of [Math.floor(j), Math.ceil(j)]) most[e] = Math.max(most[e], w); } } }
  for (let j = 1; j < N; j++) if (!most[j]) most[j] = Math.max(most[j - 1], .04);        // between two rings of points: at least as below
  let best = null;
  for (let a = 2; a < N - 2; a++) for (let b = a + 2; b < N - 1; b++) {
    const at = [0, a, b, N], w = at.map(j => most[j]);
    for (let turn = 0; turn < 3; turn++) for (let i = 0; i < 3; i++) for (let j = at[i]; j <= at[i + 1]; j++) { const t = (j - at[i]) / (at[i + 1] - at[i]), miss = most[j] - w[i] * (1 - t) - w[i + 1] * t; if (miss > 0) { const l = (1 - t) ** 2 + t * t; w[i] = Math.min(1, w[i] + miss * (1 - t) / l); w[i + 1] = Math.min(1, w[i + 1] + miss * t / l); } }
    const area = [0, 1, 2].reduce((s, i) => s + (w[i] + w[i + 1]) * (at[i + 1] - at[i]), 0); if (!best || area < best.area) best = { area, rows: [a, b].map(j => j / N * 2 - 1), widths: w };
  }
  return best;
}
const wideOf = n => WIDTH[(n & 7) > 3 ? 1 : 0];
export const SORTED = 150;                                // m
export function createImpostors(renderer, models) {
  // colour (square root of it: finer in the dark) with cover, and the surface's direction at half the size
  const target = (w, h) => { const t = new THREE.WebGLArrayRenderTarget(w, h, SHAPES, { depthBuffer: false }); t.texture.generateMipmaps = false; t.texture.minFilter = THREE.LinearMipmapLinearFilter; t.texture.magFilter = THREE.LinearFilter; t.texture.colorSpace = THREE.NoColorSpace; t.texture.anisotropy = 2; return t; };
  const colour = target(LW, LH), facing = target(LW / 2, LH / 2), big = new THREE.WebGLRenderTarget(LW * FINE, LH * FINE, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.NoColorSpace });
  // half width of each shape's picture, in drawn widths
  const reach = models.map(g => { const p = g.attributes.position; let r = 0; for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i))); return r * 1.02; });
  const uniforms = { leafMap: maps.leaf, leafMean: maps.leafMean, bare, pass: { value: 0 }, wide: { value: .28 } };
  const shot = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms, glslVersion: THREE.GLSL3,
    vertexShader: `uniform float bare, wide; attribute vec4 leafAt; out vec2 at; out vec4 part; out vec3 way, seen;
void main() { vec3 p = position; if ((((leafAt.w > 0.5 && leafAt.w < 1.5) || leafAt.w > 4.5) && bare > 0.5) || (leafAt.w > 1.5 && leafAt.w < 2.5 && bare < 0.5)) p = vec3(0.0);
  at = leafAt.w < 0.5 ? vec2(uv.x * 2.0, uv.y * 11.0) : uv; part = leafAt; way = vec3(normal.x / wide, normal.y, normal.z / wide); p.xz *= wide; seen = (modelViewMatrix * vec4(p, 1.0)).xyz; gl_Position = projectionMatrix * vec4(seen, 1.0); }`,
    fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray leafMap; uniform float pass; ${CORE} in vec2 at; in vec4 part; in vec3 way, seen; out vec4 o;
void main() { vec4 c = texture(leafMap, vec3(at, part.x + (part.w < 0.5 ? ${CARDS}.0 : 0.0)));
  vec2 s = max(abs(dFdx(at)), abs(dFdy(at))) * 512.0; if (part.w > 3.5) c = vec4(coreColour(c, part.x), 1.0); else if (part.w > 0.5) c.a *= smoothstep(0.05, 0.30, abs(normalize(cross(dFdx(seen), dFdy(seen))).z)) * (1.0 + (part.w > 1.5 && part.w < 2.5 ? 0.16 : 0.30) * max(0.0, log2(max(s.x, s.y)))); if (c.a < 0.40) discard;
  o = vec4(pass < 0.5 ? sqrt(c.rgb * part.y) : normalize(way) * 0.5 + 0.5, 1.0); }` });
  // from the large picture to the kept one: the mean of what is covered; beside the tree its own mean colour
  const copy = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, glslVersion: THREE.GLSL3, uniforms: { from: { value: big.texture }, step: { value: FINE } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D from; uniform int step; out vec4 o; void main() { vec4 s = vec4(0.0); ivec2 p = ivec2(gl_FragCoord.xy) * step; for (int y = 0; y < step; y++) for (int x = 0; x < step; x++) { vec4 c = texelFetch(from, p + ivec2(x, y), 0); s += vec4(c.rgb * c.a, c.a); }
  float a = s.a; for (int k = 1; k < 5 && s.a < 0.5; k++) for (int j = 0; j < 8; j++) { float w = float(j) * 0.785; vec4 c = texelFetch(from, clamp(p + ivec2(vec2(cos(w), sin(w)) * float(k * k * 3)), ivec2(0), ivec2(${LW * FINE - 1}, ${LH * FINE - 1})), 0); s += vec4(c.rgb * c.a, c.a); }
  o = vec4(s.a > 0.0 ? s.rgb / s.a : vec3(0.36, 0.42, 0.28), a / float(step * step)); }` });
  const flat = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copy); flat.frustumCulled = false;
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(models[0], shot), sheet = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 4); mesh.frustumCulled = false; scene.add(mesh); sheet.add(flat);
  const half = (r, a) => .56 * Math.cos(a) + r * Math.sin(a);
  function take(n) {
    const k = wideOf(n), r = reach[n] * k, keep = { target: renderer.getRenderTarget(), auto: renderer.autoClear, shadow: renderer.shadowMap.autoUpdate, colour: new THREE.Color(), alpha: renderer.getClearAlpha() }; renderer.getClearColor(keep.colour);
    renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0, 0); uniforms.wide.value = k; mesh.geometry = models[n];
    for (const pass of [0, 1]) {
      uniforms.pass.value = pass; big.viewport.set(0, 0, big.width, big.height); big.scissorTest = false; renderer.setRenderTarget(big); renderer.clear();
      TILTS.forEach((tilt, row) => { for (let i = 0; i < SIDES; i++) {
        const a = i / SIDES * Math.PI * 2, h = half(r, tilt); eye.left = -r; eye.right = r; eye.top = h; eye.bottom = -h; eye.updateProjectionMatrix();
        eye.position.set(Math.sin(a) * Math.cos(tilt) * 2, .5 + Math.sin(tilt) * 2, Math.cos(a) * Math.cos(tilt) * 2); eye.up.set(-Math.sin(a) * Math.sin(tilt), Math.cos(tilt), -Math.cos(a) * Math.sin(tilt)); eye.lookAt(0, .5, 0); eye.updateMatrixWorld();
        big.viewport.set(i * W * FINE, row * H * FINE, W * FINE, H * FINE); renderer.setRenderTarget(big); renderer.render(scene, eye);
      } });
      copy.uniforms.step.value = pass ? FINE * 2 : FINE; renderer.setRenderTarget(pass ? facing : colour, n); renderer.render(sheet, eye);
    }
    renderer.setRenderTarget(keep.target); renderer.autoClear = keep.auto; renderer.shadowMap.autoUpdate = keep.shadow; renderer.setClearColor(keep.colour, keep.alpha);
  }
  // the smaller copies for far off, after the last picture
  function shrink() {
    const gl = renderer.getContext(), was = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
    for (const t of [colour, facing]) { renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t.texture).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
    if (was) renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, was);
  }
  const all = models.map((_, n) => n); let queue = [];
  function takeAll() { all.forEach(take); shrink(); }

  // One upright strip per tree, in three pieces as wide as the crown is there: half of a fir's square picture is air, and
  // every pixel of air is tried too. Its rows: y at -1, rows[n].xy, 1; half widths: widths[n], shares of the picture's.
  // Right for the lower two heights; seen from higher up it is the whole picture. The vertex shader takes shape and tint
  // from the instance's colour (treeshapes.js treeCode).
  const outlines = models.map((g, n) => outline(g.attributes.position, reach[n], wideOf(n)));
  const rows = outlines.map(o => new THREE.Vector2(...o.rows)), widths = outlines.map(o => new THREE.Vector4(...o.widths));
  const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(r => [-1, r, 0, 1, r, 0]), 3)); quad.setIndex([0, 1, 2].flatMap(r => [0, 1, 3, 0, 3, 2].map(i => i + r * 2))); quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .5, 0), 1);
  // far off a tree is a few pixels and its corners are what costs: the plain picture (z = 1)
  const plain = new THREE.BufferGeometry(); plain.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, -1, 3, 1, 1, 3, 1], 3)); plain.setIndex([0, 1, 3, 0, 3, 2]); plain.boundingSphere = quad.boundingSphere;
  // from .. to which distance a material draws its trees: the sorted ones near the camera, the blocks' beyond (realtrees.js)
  const ALL = { value: new THREE.Vector2(0, 1e9) }, HERE = { value: new THREE.Vector2(0, SORTED) }, BEYOND = { value: new THREE.Vector2(SORTED, 1e9) };
  const T = TILTS.map(t => t.toFixed(5)), uniformsOf = (shader, span = ALL) => Object.assign(shader.uniforms, { span, shots: { value: colour.texture }, facing: { value: facing.texture }, reach: { value: reach }, rows: { value: rows }, widths: { value: widths }, fadeIn: fade, bare, swapTime });
  const PICTURE = `${SWAPPED}
uniform float reach[${SHAPES}]; uniform vec2 fadeIn, span, rows[${SHAPES}]; uniform vec4 widths[${SHAPES}]; varying vec3 vShot; varying vec4 vView;      // vView: side, height, how much of it is there, falls in winter
const vec2 SHOTS = vec2(${SIDES}.0, ${TILTS.length}.0); vec3 treeTint, middle, root3, across, upward; vec2 size, turned, spot; float wide, high;
// where a corner of the picture stands, turned towards \`to\`; false: this tree is not drawn here
bool picture(bool shade, vec3 sunWay) {
  float shape = floor(instanceColor.r * ${(1 / SHAPE_STEP).toFixed(4)}); treeTint = vec3(instanceColor.r - shape * ${SHAPE_STEP.toFixed(1)}, instanceColor.gb);
  root3 = instanceMatrix[3].xyz; size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)); turned = size.x > 0.0 ? instanceMatrix[0].xz / size.x : vec2(1.0, 0.0);
  middle = root3 + vec3(0.0, size.y * 0.5, 0.0); vec3 to = cameraPosition - middle; float far = length(to); to /= max(far, 1e-3); if (shade) { to = sunWay; far = 1e6; }
  float there = smoothstep(fadeIn.x, fadeIn.y, far); if (!shade && (far <= span.x || far > span.y)) there = 0.0; if (!shade) there = max(there, swapped()); if (there <= 0.0 || size.y <= 0.0) return false;
  float tilt = clamp(asin(clamp(to.y, -1.0, 1.0)), 0.0, 1.5); wide = reach[int(shape)] * size.x; high = 0.56 * size.y * cos(tilt) + wide * sin(tilt);
  across = normalize(vec3(to.z, 0.0, -to.x) + vec3(1e-5, 0.0, 0.0)); upward = cross(to, across);
  vec2 local = vec2(to.x * turned.x + to.z * turned.y, -to.x * turned.y + to.z * turned.x);        // the camera's side, as the tree is turned
  float side = fract(atan(local.x, local.y) / 6.2831853 + 1.0) * SHOTS.x;
  float row = tilt < ${T[1]} ? tilt / ${T[1]} : tilt < ${T[2]} ? 1.0 + (tilt - ${T[1]}) / (${T[2]} - ${T[1]}) : 2.0 + min(1.0, (tilt - ${T[2]}) / (${T[3]} - ${T[2]}));
  int n = int(shape), r = int(position.y); vec4 w = row < 1.37 && position.z < 0.5 ? widths[n] : vec4(1.0); spot = vec2(position.x * w[r], r == 0 ? -1.0 : r == 1 ? rows[n].x : r == 2 ? rows[n].y : 1.0);
  vShot = vec3(spot * 0.5 + 0.5, shape); vView = vec4(side, row, there, mod(shape, 8.0) > 3.5 ? 1.0 : 0.0); return true;
}
vec3 corner(float k) { return middle + across * spot.x * wide * k + upward * spot.y * high * k; }`;
  const LIT = `${PICTURE}
varying vec3 lfTint, lfTurn, lfSeason;      // lfTurn: the sun as the picture sees it
void main() {
  if (!picture(false, vec3(0.0))) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  leafAtCorner(corner(1.0), corner(0.5), vec3(0.0, 1.0, 0.0), root3 + vec3(0.0, size.y * 1.12, 0.0)); lfTint = treeTint * (vView.w > 0.5 ? 0.98 : 0.945);      // (as bright as the tree itself: levels.mjs)
  vec3 sun = leafSunWay(); lfTurn = vec3(sun.x * turned.x + sun.z * turned.y, sun.y, sun.z * turned.x - sun.x * turned.y);
  float pick = fract(sin(dot(floor(root3.xz * 4.0), vec2(0.1299, 0.7823))) * 4375.85); lfSeason = pick < seasonSome ? seasonOther : mix(seasonTreeA, seasonTreeB, fract(pick * 7.31));
}`;
  const PARS = `precision highp sampler2DArray; uniform sampler2DArray shots, facing; uniform float seasonOn, bare; varying vec3 vShot, lfTint, lfTurn, lfSeason; varying vec4 vView; ${DITHER}`;
  // the nearest side and height; close to the middle between two, pixel by pixel one or the other, so nothing jumps
  const FRAME = `float g2 = 0.5 + (ditherAt(gl_FragCoord.yx + 17.0) - 0.5) * 0.25, g3 = 0.5 + (ditherAt(gl_FragCoord.xy + 71.0) - 0.5) * 0.25;
  vec2 cell = vec2(mod(floor(vView.x + g2), ${SIDES}.0), min(floor(vView.y + g3), ${TILTS.length - 1}.0)), in01 = clamp(vShot.xy, vec2(0.012), vec2(0.988));
  vec3 frame = vec3((cell + in01) / vec2(${SIDES}.0, ${TILTS.length}.0), vShot.z + 0.01);
  vec2 dx = dFdx(vShot.xy) * vec2(${W}.0, ${H}.0), dy = dFdy(vShot.xy) * vec2(${W}.0, ${H}.0), texels = max(abs(dx), abs(dy)); float level = 0.25 * log2(max(dot(dx, dx) * dot(dy, dy), 1e-8));`;
  const COVER = `vec4 shot = textureLod(shots, frame, level); diffuseColor.a = shot.a * (1.0 + (bare * vView.w > 0.5 ? 0.02 : 0.22) * log2(max(max(texels.x, texels.y), 1.0))); ${cut(FULL)}`, GONE = 'if (diffuseColor.a <= 0.0 || ditherAt(gl_FragCoord.xy) >= vView.z) discard;';
  const BODY = `${PARS}
void main() {
  ${FRAME} vec4 diffuseColor; ${COVER} ${GONE}
  vec3 seen = shot.rgb * shot.rgb; float leaf = smoothstep(0.02, 0.20, (seen.g - seen.r) / max(seen.g, 1e-3)), leafy = max(leaf, vView.w * (1.0 - bare) * step(seen.r, seen.g * 1.02));
  if (vView.w > 0.5 && seasonOn > 0.0 && bare < 0.5) seen = mix(seen, lfSeason * (0.12 + 0.66 * dot(seen, vec3(0.2126, 0.7152, 0.0722)) / 0.13), leaf * 0.88);
  vec3 way = normalize(textureLod(facing, frame, max(level - 1.0, 0.0)).rgb * 2.0 - 1.0);
  gl_FragColor = leafColour(leafDeep(treeSnow(seen * lfTint, leafy, way.y), leafy), leafy, dot(way, lfTurn), way.y, diffuseColor.a);
}`;
  const tree = span => {
    const m = new THREE.MeshLambertMaterial(); m.alphaToCoverage = true;
    m.onBeforeCompile = shader => { leafUniforms(shader); uniformsOf(shader, span); shader.vertexShader = VERTEX + LIT; shader.fragmentShader = FRAGMENT + BODY; };
    m.customProgramCacheKey = () => 'yr-real-far-tree'; return m;
  };
  const once = tree(BEYOND), onceHere = tree(HERE);
  // The same pictures throw the trees' sharp shadows: one quad a tree, turned to the sun, standing a little before its foot: in
  // front of the ground it shades, behind most of its own crown.
  const sunWay = { value: new THREE.Vector3(0, 1, 0) }, shade = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, alphaTest: .5 });
  shade.onBeforeCompile = shader => {
    uniformsOf(shader); shader.uniforms.sunWay = sunWay;
    shader.vertexShader = `#include <common>
${PICTURE}
uniform vec3 sunWay; varying vec2 vHighPrecisionZW;
void main() {
  if (!picture(true, sunWay)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 at = corner(1.0) - sunWay * (dot(middle - root3, sunWay) - 0.18 * size.y);
  vShot.xy = (vec2(mod(floor(vView.x + 0.5), SHOTS.x), min(floor(vView.y + 0.5), SHOTS.y - 1.0)) + mix(vec2(0.012), vec2(0.988), vShot.xy)) / SHOTS;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0); vHighPrecisionZW = gl_Position.zw;
}`;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray shots; varying vec3 vShot;').replace('#include <map_fragment>', 'if (textureLod(shots, vec3(vShot.xy, vShot.z + 0.01), 0.0).a < 0.5) discard;');
  };
  shade.customProgramCacheKey = () => 'yr-real-far-tree-shade';
  return { once, onceHere, outlines, reach, shade, sunWay, geometry: quad, plain, takeAll, textures: [colour.texture, facing.texture],
    // a new season: leafy trees lose or get their leaves, one kind a frame
    retake() { queue = all.filter(n => (n & 7) > 3); },
    work() { if (!queue.length) return; take(queue.shift()); if (!queue.length) shrink(); } };
}
