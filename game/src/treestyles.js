// Draws the trees of treeshapes.js. All trees of a kind in a 250 m block stay one draw call, as before: every tree
// carries its shape's number in its colour, and the vertex shader takes the points of that shape from a small table.
// Three levels: near, middle, far; before a block changes level its trees grow into the outline of the next one.
import * as THREE from 'three';
import { SHAPE_STEP, TREE_SHAPES, treeTable } from './treeshapes.js';

const BLOCK = '250.0';                       // m, tilemeshes.js CH
const FADE = .72;                            // the change begins at this share of a level's range
// own (phones): a tree changes by its own distance, not its block's: near detail can end close by and the tree beside the
// car still has its trunk. A block then changes level where its nearest corner is past the change.
const HEAD = (shadow, own) => `
uniform highp sampler2D treeTable; uniform vec2 treeFade;
vec3 treePosition, treeColor, treeNormal, treeTint;
void pickTree() {
  float shape = floor(instanceColor.r * ${(1 / SHAPE_STEP).toFixed(4)});
  treeTint = vec3(instanceColor.r - shape * ${SHAPE_STEP.toFixed(1)}, instanceColor.gb);
  int row = int(shape) * 2;
  vec4 at = texelFetch(treeTable, ivec2(gl_VertexID, row), 0);
  treePosition = at.xyz;
${shadow ? '' : `  treeColor = vec3(mod(at.w, 256.0), mod(floor(at.w / 256.0), 256.0), floor(at.w / 65536.0)) / 255.0; treeColor *= treeColor;
  float gone = clamp((distance(${own ? 'instanceMatrix[3].xz' : `(floor(instanceMatrix[3].xz / ${BLOCK}) + 0.5) * ${BLOCK}`}, cameraPosition.xz) - treeFade.x) / (treeFade.y - treeFade.x), 0.0, 1.0);
  if (gone > 0.0) {
    at = texelFetch(treeTable, ivec2(gl_VertexID, row + 1), 0);
    vec3 c = vec3(mod(at.w, 256.0), mod(floor(at.w / 256.0), 256.0), floor(at.w / 65536.0)) / 255.0;
    treePosition = mix(treePosition, at.xyz, gone); treeColor = mix(treeColor, c * c, gone);
  }
`}  // only for the shadow lookup, a little off the surface; the light on a face comes from the face itself
  treeNormal = normalize(vec3(treePosition.x, (treePosition.y - 0.5) * 0.3 + 0.01, treePosition.z));
}
#define position treePosition
#define normal treeNormal
#define color treeColor
#define instanceColor treeTint
`;
// shadow: a material that only writes depth
function shaped(material, table, fade, shadow, own = false) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.treeTable = { value: table }; shader.uniforms.treeFade = fade;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>${HEAD(shadow, own)}`).replace('void main() {', 'void main() {\n  pickTree();');
  };
  material.customProgramCacheKey = () => shadow ? 'yr-tree-shade' : 'yr-tree-shapes';
  return material;
}

// sway: adds the wind to a material; finish: seasons, snow and shade (groundlook.js)
export function createTrees({ sway, finish, own = false }) {
  const geometries = new Set(), levels = {};
  const geometry = (faces, points) => {
    const g = new THREE.BufferGeometry();
    g.setIndex(faces); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .5, 0), 1); geometries.add(g); return g;
  };
  const make = (name, next) => {
    const t = treeTable(name, next), table = new THREE.DataTexture(t.data, t.width, t.rows, THREE.RGBAFormat, THREE.FloatType);
    table.needsUpdate = true;
    const fade = { value: new THREE.Vector2(1e8, 2e8) }, material = shaped(sway(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })), table, fade, false, own);
    levels[name] = { material: finish(material), fade, table, data: t, geometry: t.faces.map((f, i) => geometry(f, t.points[i])) };
  };
  make('near', 'middle'); make('plain', 'far'); make('middle', 'far'); make('far');
  const { near, plain, middle, far } = levels;
  // single trees in their own shape, for a falling top (treebreakfx.js)
  const whole = near.data.shapes.map(s => {
    const g = new THREE.BufferGeometry(), points = s.points;
    g.setIndex(s.faces); g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(p => p.slice(0, 3)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(points.flatMap(p => p.slice(3)), 3)); g.computeVertexNormals(); geometries.add(g); return g;
  });
  const depth = shaped(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), near.table, near.fade, true);
  let shade = null;
  return {
    geometries, levels, whole, depth, near: near.geometry, far: far.geometry, material: far.material,
    // colour of one tree → its own geometry; the colour is left as the plain tint
    top(color) { const n = Math.floor(color.r / SHAPE_STEP); color.r -= n * SHAPE_STEP; return whole[n]; },
    // what stands in for a block in the coarse shadow picture (farshadows.js); its material is that picture's own, shaped
    stand(mesh, broad) {
      mesh.userData.stand = material => ({ geometry: far.geometry[broad], material: shade ||= shaped(material.clone(), far.table, far.fade, true) });
    },
    // the level of one block at distance d. `simple`: Low, which has no shadows either: plainer near trees, no middle
    show(lod, d, nearR, farR, simple) {
      const b = lod.broad, isNear = d < nearR, n = simple ? plain : near, f = !simple && d < nearR * 1.9 ? middle : far;
      if (isNear && lod.near.material !== n.material) { lod.near.material = n.material; lod.near.geometry = n.geometry[b]; }
      if (!isNear && lod.far.material !== f.material) { lod.far.material = f.material; lod.far.geometry = f.geometry[b]; }
      lod.near.visible = isNear; lod.far.visible = !isNear && d < farR;
    },
    range(nearR) {
      const r = Math.max(1, nearR);
      near.fade.value.set(r * FADE, r); plain.fade.value.set(r * FADE, r); middle.fade.value.set(r * 1.9 * FADE, r * 1.9);
    },
  };
}

// one tree on its own as an ordinary flat-shaded mesh geometry (the track builder's trees)
export function treeGeometry(name) {
  const s = treeTable('near').shapes[TREE_SHAPES.indexOf(name)], at = k => s.faces.flatMap(f => s.points[f].slice(k, k + 3)), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at(0), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(at(3), 3));
  g.computeVertexNormals(); return g;
}
