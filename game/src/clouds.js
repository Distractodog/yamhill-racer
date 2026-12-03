// Clouds: low-poly flat-shaded cloud layers on tile grids around the camera, drifting with the wind (higher = faster).
// Five layers, each with its own height band, shape and cover, blended by the weather (LAYERS below): high cirrus
// streaks, fair-weather cumulus, a low stratus deck that builds as rain approaches, a few cumulonimbus towers in rain and
// mist banks over the valley on a misty morning. Cover follows the weather at most 1/40 per second (no popping).
// Geometry is built once (a few shapes per layer, one InstancedMesh each); every frame only rewrites instance matrices
// in place. Clouds within NEAR m sit at their true positions (fly through / around them; close fragments dither away).
// Further ones are moved along the camera ray into a shell of NEAR–SHELL m and shrunk by the same factor: the same size
// and place on screen, but inside camera far (1600–2200 m), nearer than the stars (1200 m) and sun / moon (1500 m), so
// those hide behind them; anything that would still reach past REACH m is pulled in further. No fog: they are sky.
// Lit by the scene's sun and hemisphere light (sun colour, golden hour, night) plus a sky-tinted glow; greyer in rain.
// tools/clouds_test.mjs.
import * as THREE from 'three';

export const CLOUD_RADIUS = 8000;    // cumulus recycle radius around the camera (horizontal)
export const CLOUD_CEILING = 20000;  // hidden above this camera height (space)
const NEAR = 650, SHELL = 1150, SOFT = 2500, REACH = 1500;
const FADE_IN = 30, FADE_OUT = 85;   // near fade: gone within 30 m, solid beyond 85 m
const EASE = 40;                     // seconds for a full change of weather in the clouds
// cell: grid size (m); radius: recycle radius (m); size: width (m); tall: height / width, or height: height (m);
// alt: base height range (m above sea level); drift: × the wind; cover(w): share of cells with a cloud for the eased
// weather w = { rain, overcast, night, mist } (0..1 each); opacity / fade: see though, and its near fade (m)
export const LAYERS = [
  { id: 'cirrus', shape: 'streak', variants: 2, cell: 2600, radius: 16000, size: [800, 1500], height: [40, 90], alt: [7000, 8900], drift: 2.2,
    top: '#ffffff', under: '#d9e2ec', glow: .45, opacity: .7, cover: w => .5 * (1 - .8 * w.overcast) * (1 - .3 * w.night) },
  { id: 'cumulus', shape: 'puff', variants: 3, cell: 1100, radius: CLOUD_RADIUS, size: [150, 600], tall: [.5, .8], alt: [1200, 2500], drift: 1,
    top: '#ffffff', under: '#a3acb9', glow: .3, cover: w => (.4 + .12 * w.overcast) * (1 - .45 * w.night) },
  { id: 'stratus', shape: 'deck', variants: 2, cell: 1400, radius: 9000, size: [800, 1250], height: [90, 200], alt: [500, 1000], drift: .7,
    top: '#e4e8ec', under: '#78838e', glow: .25, grow: w => .75 + .35 * w.overcast, cover: w => .95 * w.overcast },
  { id: 'towers', shape: 'tower', variants: 2, cell: 5200, radius: 16000, size: [4400, 5600], height: [4400, 5200], alt: [700, 900], drift: .8,
    downwind: true, top: '#dde2e7', under: '#535b66', glow: .2, cover: w => .35 * w.rain },
  // mist: small soft patches lying on the terrain (lift: base above the lowest ground under it, m), only where that is
  // below alt[1] and fairly flat (steep: m of rise across the patch); true positions within radius (3D), fogged, no shell
  { id: 'mist', shape: 'patch', variants: 3, cell: 220, radius: 1300, size: [100, 320], height: [18, 40], alt: [-20, 380], drift: .3,
    lift: [-8, 6], steep: 35, top: '#f3f5f3', under: '#d6dcdb', glow: .5, opacity: .55, fade: [40, 250], far: [850, 1250],
    cover: w => .6 * w.mist * (1 - w.rain) },
];

function hash(x, z, seed) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ seed;
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The blobs of one cloud shape in unit space (x/z within about ±1, y about 0..1): { x, y, z, rx, ry, rz, bottom }
function shapeBlobs(shape, variant) {
  let s = 7919 * (variant + 1) + (shape === 'puff' ? 0 : shape.length * 131);
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const blobs = [], ball = (x, y, z, r, bottom, ry = r) => blobs.push({ x, y, z, rx: r, ry, rz: r, bottom });
  if (shape === 'puff') {                    // fair-weather cumulus: a round heap
    ball((random() - .5) * .2, .32, (random() - .5) * .2, .52, .35);
    const count = 3 + Math.floor(random() * 3);
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2 + random() * .9, d = .38 + random() * .22, r = .26 + random() * .18;
      ball(Math.cos(a) * d, r * .55 + random() * .06, Math.sin(a) * d * .8, r, .35);
    }
    if (random() < .7) ball((random() - .5) * .3, .72, (random() - .5) * .25, .3, .5);
  } else if (shape === 'streak') {           // cirrus: a thin curved line of stretched wisps
    const count = 4 + Math.floor(random() * 3), bend = random() * 2;
    for (let i = 0; i < count; i++) {
      const t = -.72 + 1.44 * i / (count - 1) + (random() - .5) * .08;
      blobs.push({ x: t, y: .5, z: .22 * Math.sin(t * 2.4 + bend) + (random() - .5) * .08, rx: .2 + random() * .1, ry: .5, rz: .07 + random() * .07, bottom: .6 });
    }
  } else if (shape === 'deck') {             // stratus: a broad flat slab
    blobs.push({ x: 0, y: .45, z: 0, rx: .6, ry: .45, rz: .55, bottom: .4 });
    const count = 4 + Math.floor(random() * 3);
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2 + random() * .7, d = .35 + random() * .2, r = .35 + random() * .15;
      blobs.push({ x: Math.cos(a) * d, y: .35 + random() * .1, z: Math.sin(a) * d * .85, rx: r, ry: .35 + random() * .15, rz: r * .9, bottom: .4 });
    }
  } else if (shape === 'tower') {            // cumulonimbus (unit +x = downwind): a broad dark flat base, a billowing body
    blobs.push({ x: -.12, y: .06, z: 0, rx: .5, ry: .06, rz: .48, bottom: .3 });
    for (let i = 0; i < 5; i++) {            // a lumpy skirt round the base
      const a = i / 5 * Math.PI * 2 + random() * .6;
      blobs.push({ x: -.12 + Math.cos(a) * .32, y: .13, z: Math.sin(a) * .3, rx: .22, ry: .09, rz: .21, bottom: .5 });
    }
    blobs.push({ x: -.1, y: .42, z: 0, rx: .32, ry: .36, rz: .3, bottom: .8 });     // core: no gaps between the lobes
    for (let k = 0; k < 4; k++) {            // overlapping lobes of mixed sizes, four a level, leaning downwind
      const turn = k * 1.3 + random();
      for (let i = 0; i < 4; i++) {
        const a = turn + i / 4 * Math.PI * 2, d = .17 + random() * .15, r = .2 + .015 * k + random() * .12;
        blobs.push({ x: -.12 + .045 * k + Math.cos(a) * d, y: .2 + .15 * k + (random() - .5) * .08, z: Math.sin(a) * d * .9, rx: r, ry: .12 + random() * .06, rz: r * .9, bottom: .8 });
      }
    }
    // a thin flat anvil spreading downwind; its underside slopes down into the body (in shadow)
    blobs.push({ x: .04, y: .74, z: 0, rx: .4, ry: .08, rz: .38, bottom: .7 });
    blobs.push({ x: .26, y: .87, z: 0, rx: .76, ry: .035, rz: .6, bottom: 3.2 });
    blobs.push({ x: .72, y: .885, z: (random() - .5) * .15, rx: .3, ry: .025, rz: .36, bottom: 2 });
    blobs.push({ x: -.02, y: .89, z: 0, rx: .26, ry: .07, rz: .24, bottom: .6 });   // overshooting dome
  }
  return blobs;
}

// A mist patch: a low lens with an irregular outline (rim, inner ring, top; a shallow cone underneath), opaque in the
// middle and clear at the rim (vertex alpha), so it has no hard edges. Light top, grey underside; linear colours.
function patchGeometry(layer, variant) {
  let s = 104729 * (variant + 1);
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const N = 10, rim = [], inner = [], top = new THREE.Color(layer.top), under = new THREE.Color(layer.under);
  for (let i = 0; i < N; i++) {
    const a = (i + (random() - .5) * .5) / N * Math.PI * 2, b = (i + .5 + (random() - .5) * .4) / N * Math.PI * 2;
    const r = .7 + .3 * random(), q = .45 + .15 * random();
    rim.push([Math.cos(a) * r, .15 + .1 * random(), Math.sin(a) * r, 0]);
    inner.push([Math.cos(b) * q, .7 + .15 * random(), Math.sin(b) * q, .55]);
  }
  const peak = [(random() - .5) * .2, 1, (random() - .5) * .2, 1], low = [0, 0, 0, .6], tris = [];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    tris.push([peak, inner[j], inner[i]], [rim[i], inner[i], rim[j]], [rim[j], inner[i], inner[j]], [low, rim[i], rim[j]]);
  }
  const position = new Float32Array(tris.length * 9), color = new Float32Array(tris.length * 12), c = new THREE.Color();
  tris.forEach((t, f) => {
    c.copy(under).lerp(top, clamp((t[0][1] + t[1][1] + t[2][1]) / 3 * 1.4 - .2, 0, 1));
    t.forEach((v, k) => { position.set(v.slice(0, 3), f * 9 + k * 3); color.set([c.r, c.g, c.b, v[3]], f * 12 + k * 4); });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 4));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// One cloud shape: merged, jittered icosahedron blobs (the flat layers coarser), non-indexed, with per-face vertex colours (light tops, grey
// undersides; linear).
function cloudGeometry(layer, variant) {
  const blobs = shapeBlobs(layer.shape, variant);
  const base = new THREE.IcosahedronGeometry(1, layer.shape === 'puff' || layer.shape === 'tower' ? 1 : 0), src = base.attributes.position;
  const position = new Float32Array(blobs.length * src.count * 3), color = new Float32Array(position.length);
  const top = new THREE.Color(layer.top), under = new THREE.Color(layer.under), c = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3();
  let o = 0;
  blobs.forEach((blob, bi) => {
    for (let i = 0; i < src.count; i++) {
      const x = src.getX(i), y = src.getY(i), z = src.getZ(i);
      // the same corner gets the same bump in every face that shares it (no cracks)
      const bump = 1 + .16 * (hash(Math.round(x * 997), Math.round(y * 991) * 7 + Math.round(z * 983), 31 * bi + variant) - .5);
      position[o++] = blob.x + x * blob.rx * bump; position[o++] = blob.y + y * blob.ry * bump * (y < 0 ? blob.bottom : 1);
      position[o++] = blob.z + z * blob.rz * bump;
    }
  });
  for (let f = 0; f < position.length; f += 9) {
    a.fromArray(position, f); b.fromArray(position, f + 3); d.fromArray(position, f + 6);
    n.subVectors(d, b).cross(b.clone().sub(a)).normalize();
    const cy = (a.y + b.y + d.y) / 3;
    const t = clamp(.55 * clamp((cy + .05) / .7, 0, 1) + .45 * (n.y * .5 + .5), 0, 1);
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

// Solid layers dither away near the camera; see-through ones (cirrus, mist) fade their alpha instead (mist also far out).
function cloudMaterial(layer) {
  const see = layer.opacity < 1, [fadeIn, fadeOut] = layer.fade || [FADE_IN, FADE_OUT], mist = layer.id === 'mist';
  const far = layer.far ? ` * ( 1.0 - smoothstep( ${layer.far[0].toFixed(1)}, ${layer.far[1].toFixed(1)}, vCloudDist ) )` : '';
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: mist,
    transparent: see, opacity: layer.opacity ?? 1, depthWrite: !mist });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float vCloudDist;\n' + shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vCloudDist = length( mvPosition.xyz );');
    const fade = `float cloudFade = smoothstep( ${fadeIn.toFixed(1)}, ${fadeOut.toFixed(1)}, vCloudDist );`;
    shader.fragmentShader = 'varying float vCloudDist;\n' + shader.fragmentShader
      .replace('#include <clipping_planes_fragment>', see ? `#include <clipping_planes_fragment>\n  ${fade}\n  diffuseColor.a *= cloudFade${far};` : `#include <clipping_planes_fragment>
  ${fade}
  if ( cloudFade < 1.0 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) >= cloudFade ) discard;`)
      // the sky glow is shaded by the vertex colours too, so undersides stay grey
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
  };
  material.customProgramCacheKey = () => see ? `yr-clouds-see-${fadeIn}-${fadeOut}-${layer.far || ''}` : 'yr-clouds';
  return material;
}

// ground(x, z): terrain height for the mist (optional; sea level without it)
export function createClouds({ scene, wind = null, atmosphere = null, quality = () => 'high', seed = 1, ground = null } = {}) {
  const group = new THREE.Group(); group.name = 'clouds';
  const layers = LAYERS.map((def, li) => {
    const span = Math.ceil(2 * def.radius / def.cell) + 1;
    const capacity = Math.ceil(Math.PI * (def.radius / def.cell + 1.5) ** 2);   // cells whose cloud can be in range
    const material = cloudMaterial(def), meshes = [];
    for (let v = 0; v < def.variants; v++) {
      const mesh = new THREE.InstancedMesh(def.shape === 'patch' ? patchGeometry(def, v) : cloudGeometry(def, v), material, capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.name = `clouds-${def.id}-${v}`; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false;
      mesh.count = 0; mesh.visible = false; mesh.raycast = () => {};   // sky decoration: never a hit for weapons / camera probes
      // see-through layers draw after the sun / moon (-1); cirrus before the stars, mist after the other clouds
      mesh.renderOrder = def.id === 'cirrus' ? -.5 : def.id === 'mist' ? 1 : 0;
      meshes.push(mesh); group.add(mesh);
    }
    return { def, li, span, capacity, material, meshes, used: new Int32Array(def.variants), seed: seed ^ Math.imul(li, 0x27d4eb2f),
      driftX: 0, driftZ: 0, cover: 0, count: 0 };
  });
  scene?.add(group);
  const meshes = layers.flatMap(l => l.meshes), capacity = layers.reduce((s, l) => s + l.capacity, 0);
  // true centres (x, base y, z) and layer index of the clouds placed last update, for tests and debugging
  const centres = new Float64Array(capacity * 3), layerOf = new Uint8Array(capacity);
  const counts = Object.fromEntries(LAYERS.map(l => [l.id, 0]));
  // the weather the clouds show, eased toward the atmosphere's
  const want = { rain: 0, overcast: 0, night: 0, mist: 0 }, eased = { ...want };
  let count = 0, windX = 0, windZ = 0, disposed = false, fresh = true;
  const groundAt = (x, z) => { const h = ground ? ground(x, z) : 0; return Number.isFinite(h) ? h : 0; };
  const wind3 = { x: 0, y: 0, z: 0, speed: 0 }, lit = new THREE.Color();

  function read() {
    const o = atmosphere?.cycle?.out, f = v => clamp(Number.isFinite(v) ? v : 0, 0, 1);
    want.rain = f(o?.rain); want.overcast = Math.max(want.rain, f(o?.overcast)); want.night = f(o?.look?.night); want.mist = f(o?.mist);
  }
  function ease(step) {
    const d = step / EASE;
    for (const k in want) eased[k] = fresh ? want[k] : eased[k] + clamp(want[k] - eased[k], -d, d);
    fresh = false;
  }
  function tint() {
    const L = atmosphere?.cycle?.out?.look, rain = eased.rain, dark = 1 - .45 * want.night;
    if (L?.hemi) lit.setRGB(...L.hemi); else lit.setRGB(.75, .85, 1);
    for (const { def, material } of layers) {
      const grey = def.id === 'stratus' ? .9 - .35 * eased.overcast : def.id === 'towers' ? .75 : 1 - (def.id === 'mist' ? .2 : .4) * rain;
      material.color.setRGB(grey * dark, grey * dark, grey * dark);
      // a soft glow from the sky light: undersides grey, not black, in its colour (warm at golden hour, blue at night)
      material.emissive.copy(lit).multiplyScalar(def.glow * (L?.ambient ?? 1.4) * (1 - .3 * rain) * dark);
      if (def.id === 'cirrus') material.opacity = def.opacity * (1 - .5 * rain);
    }
  }

  function place(layer, x, y, z, low) {
    const { def, span, meshes: ms, used } = layer, cell = def.cell, radius = def.radius, rim = radius * .12;
    const cover = layer.cover, grown = def.grow ? def.grow(eased) : 1, seed = layer.seed;
    used.fill(0); layer.count = 0;
    if (cover > 0) {
      // cells in the drifting frame of this layer
      const lx = x - layer.driftX, lz = z - layer.driftZ;
      const ix0 = Math.floor((lx - radius) / cell), iz0 = Math.floor((lz - radius) / cell);
      for (let ix = ix0; ix <= ix0 + span; ix++) for (let iz = iz0; iz <= iz0 + span; iz++) {
        const h0 = hash(ix, iz, seed);
        if (h0 >= cover) continue;
        if (low && hash(ix, iz, seed ^ 0x5bd1e995) < .5) continue;   // Low: half of them
        const cx = (ix + .15 + .7 * hash(ix, iz, seed ^ 71)) * cell + layer.driftX;
        const cz = (iz + .15 + .7 * hash(ix, iz, seed ^ 113)) * cell + layer.driftZ;
        let dist = Math.hypot(cx - x, cz - z), cy;
        if (def.lift) {
          // mist: on the lowest ground under the patch, only in flat-ish low ground; range is the true 3D distance
          if (dist > radius) continue;
          const r = def.size[1] * .35;
          let lo = groundAt(cx, cz), hi = lo;
          for (let q = 0; q < 4; q++) {
            const g = groundAt(cx + (q < 2 ? (q ? r : -r) : 0), cz + (q < 2 ? 0 : q > 2 ? r : -r));
            lo = Math.min(lo, g); hi = Math.max(hi, g);
          }
          cy = lo + def.lift[0] + (def.lift[1] - def.lift[0]) * hash(ix, iz, seed ^ 401);
          if (!(hi - lo <= def.steep && cy >= def.alt[0] && cy <= def.alt[1])) continue;
          dist = Math.hypot(dist, cy - y);
        }
        if (dist > radius) continue;
        // grow in as the weather raises the cover and shrink away at the rim instead of popping
        const grow = clamp((cover - h0) / .06, 0, 1) * clamp((radius - dist) / rim, 0, 1);
        if (grow <= .02) continue;
        const h2 = hash(ix, iz, seed ^ 211), h3 = hash(ix, iz, seed ^ 307);
        const width = (def.size[0] + (def.size[1] - def.size[0]) * h2 ** 1.3) * (.4 + .6 * grow) * grown;
        const sx = width / 2, sz = sx * (.75 + .25 * h3);
        const sy = (def.height ? def.height[0] + (def.height[1] - def.height[0]) * h3 : sx * (def.tall[0] + (def.tall[1] - def.tall[0]) * h3)) * grow;
        cy ??= def.alt[0] + (def.alt[1] - def.alt[0]) * hash(ix, iz, seed ^ 401);
        // towers: unit +x (the anvil) downwind, give or take 20°
        const turn = def.downwind && windX * windX + windZ * windZ > .25 ? Math.atan2(-windZ, windX) + (hash(ix, iz, seed ^ 503) - .5) * .7
          : hash(ix, iz, seed ^ 503) * Math.PI * 2, cos = Math.cos(turn), sin = Math.sin(turn);
        const v = Math.min(def.variants - 1, Math.floor(hash(ix, iz, seed ^ 601) * def.variants));
        // far ones: same direction and angular size, pulled into the sky shell (big ones further, to stay in REACH)
        const dx = cx - x, dy = cy - y, dz = cz - z, d = Math.hypot(dx, dy, dz);
        const k = def.lift ? 1 : Math.min(d > NEAR ? (NEAR + (SHELL - NEAR) * (d - NEAR) / (d - NEAR + SOFT)) / d : 1, REACH / (d + sx + sy));
        const e = ms[v].instanceMatrix.array, j = used[v]++ * 16;
        e[j] = cos * sx * k; e[j + 1] = 0; e[j + 2] = -sin * sx * k; e[j + 3] = 0;
        e[j + 4] = 0; e[j + 5] = sy * k; e[j + 6] = 0; e[j + 7] = 0;
        e[j + 8] = sin * sz * k; e[j + 9] = 0; e[j + 10] = cos * sz * k; e[j + 11] = 0;
        e[j + 12] = x + dx * k; e[j + 13] = y + dy * k; e[j + 14] = z + dz * k; e[j + 15] = 1;
        centres[count * 3] = cx; centres[count * 3 + 1] = cy; centres[count * 3 + 2] = cz; layerOf[count] = layer.li;
        count++; layer.count++;
      }
    }
    for (let v = 0; v < def.variants; v++) {
      const mesh = ms[v], n = used[v];
      if (!n && !mesh.count) continue;
      mesh.count = n; mesh.visible = n > 0;
      mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
    counts[def.id] = layer.count;
  }

  function update(dt, camera, hidden = false) {
    if (disposed) return;
    const at = camera?.position || camera;
    const x = at?.x, y = at?.y, z = at?.z;
    if (hidden || !(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) || y > CLOUD_CEILING) {
      group.visible = false; count = 0; fresh = true; for (const id in counts) counts[id] = 0; return;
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
    read(); ease(step); tint();
    const low = quality?.() === 'low';
    count = 0;
    for (const layer of layers) {
      layer.driftX += windX * layer.def.drift * step; layer.driftZ += windZ * layer.def.drift * step;
      layer.cover = layer.def.cover(eased);
      place(layer, x, y, z, low);
    }
  }

  return {
    group, meshes, centres, layerOf, capacity, radius: CLOUD_RADIUS, layers: LAYERS, counts, weather: eased,
    get count() { return count; }, get visible() { return group.visible; },
    get drift() { return { x: layers[1].driftX, z: layers[1].driftZ }; },
    update,
    // jump straight to the current weather on the next update (screenshots, tests)
    settle() { fresh = true; },
    dispose() {
      if (disposed) return; disposed = true;
      scene?.remove(group); meshes.forEach(m => { m.geometry.dispose(); m.dispose(); }); layers.forEach(l => l.material.dispose());
    },
  };
}
