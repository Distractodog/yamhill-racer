// Clouds: low-poly flat-shaded clusters on a tile grid around the camera (~8 km), drifting with the wind.
// Two looks to pick from: 'puffy' (cumulus clusters, 1.2–2.5 km up) and 'layer' (a broken stratocumulus deck ~2 km
// up); ?clouds=layer in main.js picks the second. Geometry is built once (a few cluster shapes, one InstancedMesh
// each); every frame only rewrites instance matrices in place. Clusters within NEAR m sit at their true positions (fly
// through / around them; fragments closer than ~80 m dither away). Further ones are moved along the camera ray into a
// shell of NEAR–SHELL m and shrunk by the same factor: the same size and place on screen, but inside camera far
// (1600–2200 m), nearer than the stars (1200 m) and sun / moon (1500 m), so those hide behind them. No fog: they are sky.
// Lit by the scene's sun and hemisphere light (sun colour, golden hour, night) plus a sky-tinted glow; greyer and more
// of them in rain. tools/clouds_test.mjs.
import * as THREE from 'three';

export const CLOUD_STYLES = ['puffy', 'layer'];
export const CLOUD_RADIUS = 8000;    // recycle radius around the camera (horizontal)
export const CLOUD_CEILING = 20000;  // hidden above this camera height (space)
const NEAR = 650, SHELL = 1150, SOFT = 2500;
const FADE_IN = 30, FADE_OUT = 85;   // near fade: gone within 30 m, solid beyond 85 m
const VARIANTS = 3;
// cell: grid size (m); cover / rainCover: share of cells with a cluster; size: width (m); tall: height / width
// (puffy) or height in m (layer); alt: base height range (m above sea level)
const STYLES = {
  puffy: { cell: 1100, cover: .4, rainCover: .8, size: [150, 600], tall: [.5, .8], alt: [1200, 2500], under: '#a3acb9' },
  layer: { cell: 950, cover: .55, rainCover: .9, size: [550, 1100], height: [70, 120], alt: [1950, 2100], under: '#8d97a5' },
};

function hash(x, z, seed) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ seed;
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// One cluster shape in unit space (x/z within ±1, base near y = 0): merged, jittered icosahedron blobs, non-indexed,
// with per-face vertex colours (white tops, grey undersides; linear).
function clusterGeometry(style, variant) {
  let s = 7919 * (variant + 1) + (style === 'layer' ? 104729 : 0);
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const blobs = [];
  if (style === 'layer') {
    // broad, thin lumps; the bottoms bulge a little further than the tops
    const n = 6 + Math.floor(random() * 2);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + random() * .6, d = i ? .3 + random() * .42 : 0, r = .3 + random() * .16;
      blobs.push({ x: Math.cos(a) * d, y: (random() - .5) * .1, z: Math.sin(a) * d, r, top: .26, bottom: .42 });
    }
  } else {
    blobs.push({ x: (random() - .5) * .2, y: .32, z: (random() - .5) * .2, r: .52, top: 1, bottom: .35 });
    const n = 3 + Math.floor(random() * 3);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + random() * .9, d = .38 + random() * .22, r = .26 + random() * .18;
      blobs.push({ x: Math.cos(a) * d, y: r * .55 + random() * .06, z: Math.sin(a) * d * .8, r, top: 1, bottom: .35 });
    }
    if (random() < .7) blobs.push({ x: (random() - .5) * .3, y: .72, z: (random() - .5) * .25, r: .3, top: 1, bottom: .5 });
  }
  const base = new THREE.IcosahedronGeometry(1, 1), src = base.attributes.position;
  const position = new Float32Array(blobs.length * src.count * 3), color = new Float32Array(position.length);
  const top = new THREE.Color('#ffffff'), under = new THREE.Color(STYLES[style].under), c = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3();
  let o = 0;
  blobs.forEach((blob, bi) => {
    for (let i = 0; i < src.count; i++) {
      const x = src.getX(i), y = src.getY(i), z = src.getZ(i);
      // the same corner gets the same bump in every face that shares it (no cracks)
      const bump = 1 + .16 * (hash(Math.round(x * 997), Math.round(y * 991) * 7 + Math.round(z * 983), 31 * bi + variant) - .5);
      const r = blob.r * bump;
      position[o++] = blob.x + x * r; position[o++] = blob.y + y * r * (y < 0 ? blob.bottom : blob.top); position[o++] = blob.z + z * r;
    }
  });
  for (let f = 0; f < position.length; f += 9) {
    a.fromArray(position, f); b.fromArray(position, f + 3); d.fromArray(position, f + 6);
    n.subVectors(d, b).cross(b.clone().sub(a)).normalize();
    const cy = (a.y + b.y + d.y) / 3;
    const t = clamp(.55 * clamp((cy + .05) / (style === 'layer' ? .2 : .7), 0, 1) + .45 * (n.y * .5 + .5), 0, 1);
    c.copy(under).lerp(top, t);                         // Color('#…') is already linear
    for (let k = 0; k < 3; k++) color.set([c.r, c.g, c.b], f + k * 3);
  }
  base.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function cloudMaterial() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float vCloudDist;\n' + shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vCloudDist = length( mvPosition.xyz );');
    shader.fragmentShader = 'varying float vCloudDist;\n' + shader.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  float cloudFade = smoothstep( ${FADE_IN.toFixed(1)}, ${FADE_OUT.toFixed(1)}, vCloudDist );
  if ( cloudFade < 1.0 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) >= cloudFade ) discard;`)
      // the sky glow is shaded by the vertex colours too, so undersides stay grey
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
  };
  material.customProgramCacheKey = () => 'yr-clouds';
  return material;
}

export function createClouds({ scene, style = 'puffy', wind = null, atmosphere = null, quality = () => 'high', seed = 1 } = {}) {
  if (!CLOUD_STYLES.includes(style)) style = 'puffy';
  const S = STYLES[style];
  const span = Math.ceil(2 * CLOUD_RADIUS / S.cell) + 1;
  const capacity = Math.ceil(Math.PI * (CLOUD_RADIUS / S.cell + 1.5) ** 2);   // cells whose cluster can be in range
  const group = new THREE.Group(); group.name = 'clouds';
  const material = cloudMaterial();
  const geometries = [], meshes = [], used = new Int32Array(VARIANTS);
  for (let v = 0; v < VARIANTS; v++) {
    const geometry = clusterGeometry(style, v);
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = `clouds-${style}-${v}`; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false;
    mesh.count = 0; mesh.raycast = () => {};          // sky decoration: never a hit for weapons / camera probes
    geometries.push(geometry); meshes.push(mesh); group.add(mesh);
  }
  scene?.add(group);
  // true centres of the clusters placed last update (x, y, z), for tests and debugging
  const centres = new Float64Array(capacity * 3);
  let count = 0, driftX = 0, driftZ = 0, windX = 0, windZ = 0, disposed = false;
  const wind3 = { x: 0, y: 0, z: 0, speed: 0 }, lit = new THREE.Color();

  function tint() {
    const o = atmosphere?.cycle?.out, L = o?.look;
    const rain = clamp(o?.rain ?? 0, 0, 1), night = clamp(L?.night ?? 0, 0, 1);
    const grey = 1 - .4 * rain, dark = 1 - .45 * night;
    material.color.setRGB(grey * dark, grey * dark, grey * dark);
    // a soft glow from the sky light: undersides grey, not black, in its colour (warm at golden hour, blue at night)
    if (L?.hemi) lit.setRGB(...L.hemi); else lit.setRGB(.75, .85, 1);
    material.emissive.copy(lit).multiplyScalar(.3 * (L?.ambient ?? 1.4) * (1 - .3 * rain) * dark);
    return rain;
  }

  function update(dt, camera, hidden = false) {
    if (disposed) return;
    const at = camera?.position || camera;
    const x = at?.x, y = at?.y, z = at?.z;
    if (hidden || !(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) || y > CLOUD_CEILING) {
      group.visible = false; count = 0; return;
    }
    group.visible = true;
    const step = Number.isFinite(dt) ? clamp(dt, 0, 1) : 0;
    // drift with the high-altitude wind (eased, so a race pausing the wind doesn't stop them dead)
    if (wind?.sample) {
      wind.sample(x, Math.max(y, 0) + 3000, z, wind3);
      const k = 1 - Math.exp(-step / 8);
      windX += ((Number.isFinite(wind3.x) ? wind3.x : 0) - windX) * k;
      windZ += ((Number.isFinite(wind3.z) ? wind3.z : 0) - windZ) * k;
    }
    driftX += windX * step; driftZ += windZ * step;
    const rain = tint();
    const cover = S.cover + (S.rainCover - S.cover) * rain;
    const low = quality?.() === 'low';
    used.fill(0); count = 0;
    // cells in the drifting frame of the clouds
    const lx = x - driftX, lz = z - driftZ;
    const ix0 = Math.floor((lx - CLOUD_RADIUS) / S.cell), iz0 = Math.floor((lz - CLOUD_RADIUS) / S.cell);
    for (let ix = ix0; ix <= ix0 + span; ix++) for (let iz = iz0; iz <= iz0 + span; iz++) {
      const h0 = hash(ix, iz, seed);
      if (h0 >= cover) continue;
      if (low && hash(ix, iz, seed ^ 0x5bd1e995) < .5) continue;   // Low: half of them
      const cx = (ix + .15 + .7 * hash(ix, iz, seed ^ 71)) * S.cell + driftX;
      const cz = (iz + .15 + .7 * hash(ix, iz, seed ^ 113)) * S.cell + driftZ;
      const flat = Math.hypot(cx - x, cz - z);
      if (flat > CLOUD_RADIUS) continue;
      // grow in as rain raises the cover and shrink away at the rim instead of popping
      const grow = clamp((cover - h0) / .06, 0, 1) * clamp((CLOUD_RADIUS - flat) / 900, 0, 1);
      if (grow <= .02) continue;
      const h2 = hash(ix, iz, seed ^ 211), h3 = hash(ix, iz, seed ^ 307);
      const width = (S.size[0] + (S.size[1] - S.size[0]) * h2 ** 1.3) * (.4 + .6 * grow);
      const sx = width / 2, sz = sx * (.75 + .25 * h3);
      const sy = (S.height ? S.height[0] + (S.height[1] - S.height[0]) * h3 : width / 2 * (S.tall[0] + (S.tall[1] - S.tall[0]) * h3)) * grow;
      const cy = S.alt[0] + (S.alt[1] - S.alt[0]) * hash(ix, iz, seed ^ 401);
      const turn = hash(ix, iz, seed ^ 503) * Math.PI * 2, cos = Math.cos(turn), sin = Math.sin(turn);
      const v = Math.min(VARIANTS - 1, Math.floor(hash(ix, iz, seed ^ 601) * VARIANTS));
      // far ones: same direction and angular size, pulled into the sky shell
      const dx = cx - x, dy = cy - y, dz = cz - z, d = Math.hypot(dx, dy, dz);
      const k = d > NEAR ? (NEAR + (SHELL - NEAR) * (d - NEAR) / (d - NEAR + SOFT)) / d : 1;
      const mesh = meshes[v], e = mesh.instanceMatrix.array, j = used[v]++ * 16;
      e[j] = cos * sx * k; e[j + 1] = 0; e[j + 2] = -sin * sx * k; e[j + 3] = 0;
      e[j + 4] = 0; e[j + 5] = sy * k; e[j + 6] = 0; e[j + 7] = 0;
      e[j + 8] = sin * sz * k; e[j + 9] = 0; e[j + 10] = cos * sz * k; e[j + 11] = 0;
      e[j + 12] = x + dx * k; e[j + 13] = y + dy * k; e[j + 14] = z + dz * k; e[j + 15] = 1;
      centres[count * 3] = cx; centres[count * 3 + 1] = cy; centres[count * 3 + 2] = cz; count++;
    }
    for (let v = 0; v < VARIANTS; v++) {
      const mesh = meshes[v];
      mesh.count = used[v];
      mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, used[v] * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    style, group, meshes, centres, capacity, radius: CLOUD_RADIUS,
    get count() { return count; }, get visible() { return group.visible; },
    get drift() { return { x: driftX, z: driftZ }; },
    update,
    dispose() {
      if (disposed) return; disposed = true;
      scene?.remove(group); geometries.forEach(g => g.dispose()); material.dispose();
      meshes.forEach(m => m.dispose());
    },
  };
}
