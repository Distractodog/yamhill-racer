// Trees far away: a flat picture turned to the camera, taken from the detailed tree itself at the start, from eight sides
// and four heights, with the direction of its surface, so sun, night, snow and seasons light it like the tree it stands for.
import * as THREE from 'three';
import { lookUniforms, weathered } from '../groundlook.js';
import { SHAPE_STEP } from '../treeshapes.js';
import { DITHER, SAME, SEASON_ROOT, SNOWY, bare, cutSeason, fades, lit, maps, second } from './foliage.js';
import { WIDTH } from './treemodels.js';

const SIDES = 8, TILTS = [0, 24, 50, 82].map(a => a * Math.PI / 180), W = 96, H = 192, SHAPES = 24, LW = W * SIDES, LH = H * TILTS.length, FINE = 2;
const wideOf = n => WIDTH[(n & 7) > 3 ? 1 : 0];
export const SORTED = 150;                                // m
export function createImpostors(renderer, models) {
  // colour (square root of it: finer in the dark) with cover, and the surface's direction at half the size
  const target = (w, h) => { const t = new THREE.WebGLArrayRenderTarget(w, h, SHAPES, { depthBuffer: false }); t.texture.generateMipmaps = false; t.texture.minFilter = THREE.LinearMipmapLinearFilter; t.texture.magFilter = THREE.LinearFilter; t.texture.colorSpace = THREE.NoColorSpace; t.texture.anisotropy = 2; return t; };
  const colour = target(LW, LH), facing = target(LW / 2, LH / 2), big = new THREE.WebGLRenderTarget(LW * FINE, LH * FINE, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.NoColorSpace });
  // half width of each shape's picture, in drawn widths
  const reach = models.map(g => { const p = g.attributes.position; let r = 0; for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i))); return r * 1.02; });
  const uniforms = { leafMap: maps.leaf, barkMap: maps.bark, bare, pass: { value: 0 }, wide: { value: .28 } };
  const shot = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms, glslVersion: THREE.GLSL3,
    vertexShader: `uniform float bare, wide; attribute vec4 leafAt; out vec2 at; out vec4 part; out vec3 way, seen;
void main() { vec3 p = position; if ((leafAt.w > 0.5 && leafAt.w < 1.5 && bare > 0.5) || (leafAt.w > 1.5 && leafAt.w < 2.5 && bare < 0.5)) p = vec3(0.0);
  at = leafAt.w < 0.5 ? vec2(uv.x * 2.0, uv.y * 11.0) : uv; part = leafAt; way = vec3(normal.x / wide, normal.y, normal.z / wide); p.xz *= wide; seen = (modelViewMatrix * vec4(p, 1.0)).xyz; gl_Position = projectionMatrix * vec4(seen, 1.0); }`,
    fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray leafMap, barkMap; uniform float pass; in vec2 at; in vec4 part; in vec3 way, seen; out vec4 o;
void main() { vec4 c = part.w < 0.5 ? vec4(texture(barkMap, vec3(at, part.x + 0.01)).rgb, 1.0) : texture(leafMap, vec3(at, part.x + 0.01));
  vec2 s = max(abs(dFdx(at)), abs(dFdy(at))) * 512.0; if (part.w > 0.5) c.a *= smoothstep(0.05, 0.30, abs(normalize(cross(dFdx(seen), dFdy(seen))).z)) * (1.0 + (part.w > 1.5 && part.w < 2.5 ? 0.16 : 0.30) * max(0.0, log2(max(s.x, s.y)))); if (c.a < 0.40) discard;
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

  // one quad per tree; the vertex shader takes shape and tint from the instance's colour (treeshapes.js treeCode)
  const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .5, 0), 1);
  // from .. to which distance a material draws its trees: the sorted ones near the camera, the blocks' beyond (realtrees.js)
  const ALL = { value: new THREE.Vector2(0, 1e9) }, HERE = { value: new THREE.Vector2(0, SORTED) }, BEYOND = { value: new THREE.Vector2(SORTED, 1e9) };
  const T = TILTS.map(t => t.toFixed(5)), uniformsOf = (shader, span = ALL) => Object.assign(shader.uniforms, { span, shots: { value: colour.texture }, facing: { value: facing.texture }, reach: { value: reach }, fadeIn: fades.mid, seasonOnF: lookUniforms.seasonOn, bare });
  const vertex = v => v.replace('#include <common>', `#include <common>${SAME}
uniform float reach[${SHAPES}]; uniform vec2 fadeIn, span; varying vec3 vShot; varying vec4 vView; varying vec2 vTurn; varying vec3 vSeason; varying float vIn; varying float vFalls;
vec3 treeTint; vec3 spot;
#ifdef YR_SHADE
uniform vec3 sunWay;
#endif`)
    .replace('#include <color_vertex>', 'vColor = vec3(treeTint);').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
    .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(spot, 1.0); gl_Position = projectionMatrix * mvPosition;')
    .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(spot, 1.0);')
    .replace('void main() {', `void main() {
  float shape = floor(instanceColor.r * ${(1 / SHAPE_STEP).toFixed(4)}); treeTint = vec3(instanceColor.r - shape * ${SHAPE_STEP.toFixed(1)}, instanceColor.gb);
  vec3 root3 = instanceMatrix[3].xyz; vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)), root = root3.xz; vTurn = size.x > 0.0 ? instanceMatrix[0].xz / size.x : vec2(1.0, 0.0);
  vec3 middle = root3 + vec3(0.0, size.y * 0.5, 0.0), to = cameraPosition - middle; float far = length(to); to /= max(far, 1e-3);
  #ifdef YR_SHADE
  to = sunWay; far = 1e6;
  #endif
  vIn = smoothstep(fadeIn.x, fadeIn.y, far);
  #ifndef YR_SHADE
  if (far <= span.x || far > span.y) vIn = 0.0;
  #endif
  vFalls = mod(shape, 8.0) > 3.5 ? 1.0 : 0.0; vSeason = vec3(0.0);
  #ifdef YR_LIT
  ${SEASON_ROOT}
  #endif
  float tilt = clamp(asin(clamp(to.y, -1.0, 1.0)), 0.0, 1.5), wide = reach[int(shape)] * size.x, high = 0.56 * size.y * cos(tilt) + wide * sin(tilt);
  vec3 across = normalize(vec3(to.z, 0.0, -to.x) + vec3(1e-5, 0.0, 0.0)), upward = cross(to, across);
  spot = vIn > 0.0 && size.y > 0.0 ? middle + across * position.x * wide + upward * position.y * high : middle;
  vec2 local = vec2(to.x * vTurn.x + to.z * vTurn.y, -to.x * vTurn.y + to.z * vTurn.x);        // the camera's side, as the tree is turned
  float side = fract(atan(local.x, local.y) / 6.2831853 + 1.0) * ${SIDES}.0;
  float row = tilt < ${T[1]} ? tilt / ${T[1]} : tilt < ${T[2]} ? 1.0 + (tilt - ${T[1]}) / (${T[2]} - ${T[1]}) : 2.0 + min(1.0, (tilt - ${T[2]}) / (${T[3]} - ${T[2]}));
  vShot = vec3(position.xy * 0.5 + 0.5, shape); vView = vec4(side, row, 0.0, 0.0);
  #ifdef YR_SHADE
  spot -= sunWay * (dot(middle - root3, sunWay) - 0.18 * size.y); vShot.xy = (vec2(mod(floor(side + 0.5), ${SIDES}.0), min(floor(row + 0.5), ${TILTS.length - 1}.0)) + mix(vec2(0.012), vec2(0.988), vShot.xy)) / vec2(${SIDES}.0, ${TILTS.length}.0);
  #endif`);
  const PARS = `precision highp sampler2DArray; uniform sampler2DArray shots, facing; uniform float seasonOnF, bare; varying vec3 vShot; varying vec4 vView; varying vec2 vTurn; varying vec3 vSeason; varying float vIn, vFalls; ${DITHER}`;
  // the nearest side and height; close to the middle between two, pixel by pixel one or the other, so nothing jumps
  const FRAME = `float g2 = 0.5 + (ditherAt(gl_FragCoord.yx + 17.0) - 0.5) * 0.25, g3 = 0.5 + (ditherAt(gl_FragCoord.xy + 71.0) - 0.5) * 0.25;
  vec2 cell = vec2(mod(floor(vView.x + g2), ${SIDES}.0), min(floor(vView.y + g3), ${TILTS.length - 1}.0)), in01 = clamp(vShot.xy, vec2(0.012), vec2(0.988));
  frame = vec3((cell + in01) / vec2(${SIDES}.0, ${TILTS.length}.0), vShot.z + 0.01);
  vec2 dx = dFdx(vShot.xy) * vec2(${W}.0, ${H}.0), dy = dFdy(vShot.xy) * vec2(${W}.0, ${H}.0), texels = max(abs(dx), abs(dy)); level = 0.25 * log2(max(dot(dx, dx) * dot(dy, dy), 1e-8));`;
  const COVER = `diffuseColor.a = textureLod(shots, frame, level).a * (1.0 + (bare * vFalls > 0.5 ? 0.02 : 0.22) * max(0.0, log2(max(texels.x, texels.y))));`, GONE = 'if (ditherAt(gl_FragCoord.xy) >= vIn) discard;';
  // once: cover and light in one go, for the woods far off, where hardly a leaf is hidden for long; else only the light
  const litTree = (once, span) => {
  const m = weathered(new THREE.MeshLambertMaterial({ alphaTest: once ? .40 : 0 }), 'tree'), before = m.onBeforeCompile; m.defines = { YR_LIT: '' }; if (once) m.alphaToCoverage = true; else second(m);
  m.onBeforeCompile = (shader, r) => {
    before.call(m, shader, r); uniformsOf(shader, span); shader.vertexShader = vertex(cutSeason(shader.vertexShader)); lit(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}\nvec3 frame; float level;`)
      .replace('#include <map_fragment>', `${once ? GONE : ''}
  ${FRAME} ${once ? COVER : ''}
  vec3 seen = textureLod(shots, frame, level).rgb; seen *= seen; float leaf = smoothstep(0.02, 0.20, (seen.g - seen.r) / max(seen.g, 1e-3)); leafy = max(leaf, vFalls * (1.0 - bare) * step(seen.r, seen.g * 1.02));
  if (vFalls > 0.5 && seasonOnF > 0.0 && bare < 0.5) seen = mix(seen, vSeason * (0.12 + 0.66 * dot(seen, vec3(0.2126, 0.7152, 0.0722)) / 0.13), leaf * 0.88);
  diffuseColor.rgb *= seen;`)
      .replace('#include <normal_fragment_begin>', `float faceDirection = 1.0; vec3 way = textureLod(facing, frame, max(level - 1.0, 0.0)).rgb * 2.0 - 1.0; way = vec3(way.x * vTurn.x - way.z * vTurn.y, way.y, way.x * vTurn.y + way.z * vTurn.x);
  vec3 normal = normalize((viewMatrix * vec4(way, 0.0)).xyz), nonPerturbedNormal = normal;`)
      .replace('#include <normal_fragment_maps>', `vec3 clean = diffuseColor.rgb;\n#include <normal_fragment_maps>`)
      .replace('#include <emissivemap_fragment>', `${SNOWY}\n#include <emissivemap_fragment>`);
  };
  m.customProgramCacheKey = () => 'yr-real-far-tree' + (once ? '-once' : ''); return m;
  };
  const m = litTree(false, BEYOND), once = litTree(true, BEYOND), sorted = litTree(false, HERE);
  // first which tree covers what, without light (foliage.js)
  const firstTree = span => {
  const first = new THREE.MeshBasicMaterial({ alphaTest: .40, colorWrite: false, fog: false }); first.alphaToCoverage = true;
  first.onBeforeCompile = shader => {
    uniformsOf(shader, span); shader.vertexShader = vertex(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}\nvec3 frame; float level;`).replace('#include <map_fragment>', `${GONE}
  ${FRAME} ${COVER}`);
  };
  first.customProgramCacheKey = () => 'yr-real-far-tree-first'; return first;
  };
  const first = firstTree(BEYOND), sortedFirst = firstTree(HERE);
  // The same pictures throw the trees' sharp shadows: one quad a tree, turned to the sun, standing a little before its foot: in
  // front of the ground it shades, behind most of its own crown.
  const sunWay = { value: new THREE.Vector3(0, 1, 0) }, shade = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, alphaTest: .5 }); shade.defines = { YR_SHADE: '' };
  shade.onBeforeCompile = shader => {
    uniformsOf(shader); shader.uniforms.sunWay = sunWay; shader.vertexShader = vertex(shader.vertexShader);
shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray shots; varying vec3 vShot;').replace('#include <map_fragment>', 'if (textureLod(shots, vec3(vShot.xy, vShot.z + 0.01), 0.0).a < 0.5) discard;');
  };
  shade.customProgramCacheKey = () => 'yr-real-far-tree-shade';
  return { material: m, first, once, sorted, sortedFirst, shade, sunWay, geometry: quad, takeAll, textures: [colour.texture, facing.texture],
    // a new season: leafy trees lose or get their leaves, one kind a frame
    retake() { queue = all.filter(n => (n & 7) > 3); },
    work() { if (!queue.length) return; take(queue.shift()); if (!queue.length) shrink(); } };
}
