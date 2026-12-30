// Grass, ferns and brush of the detailed look (?look=real; without them: &grass=0). By rule, the same everywhere: the
// ground's class says what may grow (open land: grass; forest floor: ferns, brush and thin grass; nothing on roads,
// trails, gravel, water and floors), the colour of the land under each tuft says whether it is green, ripe or bare soil
// and gives the tuft its own colour. A carpet of 8 m cells moves along with the camera; each tuft shrinks into the
// ground towards the edge, one after the other, so there is no line where they end.
import * as THREE from 'three';
import { drawnLift } from '../drawnlayers.js';
import { SEASON_GLSL, SNOW_COLOR } from '../groundlook.js';
import { cut, maps, windTime } from './foliage.js';
import { FRAGMENT, VERTEX as LEAF_VERTEX, leafUniforms } from './leaflight.js';
import { NATURAL } from './materials.js';
import { U } from './surfaces.js';
import { LAYER } from './treemodels.js';

const CELL = 8, ROWS = 13, STEP = CELL / ROWS, TUFTS = ROWS * ROWS, SHRUBS = 26, QUARTER = 1000, PRESSED = 4;
// numbers from a place, always the same ones there
const hash = (x, z, n) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(n, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const soft = t => t * t * (3 - 2 * t);
function drift(x, z, size, n) {        // 0..1, slow changes over the land
  const u = x / size, v = z / size, a = Math.floor(u), b = Math.floor(v), s = soft(u - a), t = soft(v - b);
  return (hash(a, b, n) * (1 - s) + hash(a + 1, b, n) * s) * (1 - t) + (hash(a, b + 1, n) * (1 - s) + hash(a + 1, b + 1, n) * s) * t;
}
// The pictures stand on their last row. Leaves of a tuft: x across -.5...5, y up 0..1, z which one
function blades(leaves, steps) {
  const p = [], ix = [];
  for (let l = 0; l < leaves; l++) for (let s = 0; s <= steps; s++) { p.push(-.5, s / steps, l, .5, s / steps, l); if (s < steps) { const a = (l * (steps + 1) + s) * 2; ix.push(a, a + 1, a + 3, a, a + 3, a + 2); } }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}

const VERTEX = `
uniform float windTime, snowCover, wrap, reach, clock; uniform vec2 camIn, camAt, quarterAt; uniform vec4 have, pressed[${PRESSED}], pressedAt[${PRESSED}];
uniform sampler2D land0, land1, land2, land3; attribute vec4 spot, trait, lie; varying vec2 vLeaf; varying vec4 vPart; varying vec3 vLand;
${SEASON_GLSL}
uniform sampler2D lkMarks; vec4 lkMark(vec2 uv, float size2) { return textureLod(lkMarks, uv, 0.0); }
${NATURAL}
vec3 landAt(vec2 world) {
  vec3 c = vec3(0.0);
  vec2 q = floor(world / ${QUARTER}.0), uv = world / ${QUARTER}.0 - q, k = q - quarterAt;
  if (k.x < 0.5) c = k.y < 0.5 ? textureLod(land0, uv, 0.0).rgb * have.x : textureLod(land2, uv, 0.0).rgb * have.z;
  else c = k.y < 0.5 ? textureLod(land1, uv, 0.0).rgb * have.y : textureLod(land3, uv, 0.0).rgb * have.w;
  return c;
}`;
// spot: x, z inside the carpet (it wraps round), height, turn; trait: picture (+ .5: a lawn, only its low part), width,
// height, how far off it may be seen (0..1); lie: slope x, z, when it was planted, shade of its own
const place = shrub => `
void main() {
  vec2 off = mod(spot.xz - camIn + wrap * 0.5, wrap) - wrap * 0.5, world = camAt + off;
  float away = length(vec3(off.x, spot.y - cameraPosition.y, off.y)), layer = floor(trait.x), lawn = step(0.25, fract(trait.x));
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (trait.w < 0.001 || away >= trait.w * reach) return;
  vec4 where = projectionMatrix * (viewMatrix * vec4(world.x, spot.y, world.y, 1.0)); if (abs(where.x) > where.w + 2.0 * projectionMatrix[0][0] + 1.0) return;      // not in view
  float grown = (1.0 - smoothstep(trait.w * reach * 0.72, trait.w * reach, away)) * smoothstep(0.0, 0.5, clock - lie.z);
  vec3 land = vec3(0.0), up = normalize(vec3(-lie.x, 1.0, -lie.y)); vPart = vec4(0.0);
  if (grown > 0.0) {
    land = landAt(world); float gr = land.g / max(land.r, 1e-4), br = land.b / max(land.r, 1e-4);
    ${shrub ? 'grown *= step(1.0, gr);' : `
    float green = smoothstep(1.10, 1.30, gr), ripe = (1.0 - green) * smoothstep(0.66, 0.74, gr) * (1.0 - smoothstep(0.40, 0.50, br));
    grown *= max(green, ripe) * step(0.004, land.g); if (ripe > green) layer = ${LAYER.dry}.0;`}
    if (seasonOn > 0.0) land = seasonGround(land);
    if (grown <= 0.0) return;
    land = lkNatural(land, world);            // as the ground itself is coloured (materials.js)
  }
  float turn = spot.w + position.z * ${shrub ? '(layer == ' + LAYER.fern + '.0 ? 1.2 : 1.05)' : '1.0472'}, high = trait.z * grown * (1.0 - ${shrub ? '0.25' : '1.0'} * snowCover), wide = trait.y * mix(0.6, 1.0, grown);
  vec2 along = vec2(cos(turn), sin(turn)), across = vec2(-along.y, along.x); float t = position.y;
  vec3 local; vec3 facing = up;
  ${shrub ? `if (layer == ${LAYER.fern}.0) {      // fronds: out from the middle in an arch
    float lift = 0.65 + 0.5 * fract(spot.w * 7.0 + position.z * 0.37), out1 = t * (1.15 - 0.25 * lift); wide *= 0.42;
    local = vec3(across.x * position.x * wide + along.x * out1 * high, high * (lift * 1.5 * t - 1.05 * t * t * lift) + 0.03, across.y * position.x * wide + along.y * out1 * high);
    facing = normalize(up + vec3(along.x, 0.0, along.y) * (t - 0.35) * 0.9);
  } else {` : '{'}
    vec2 bend = across * (fract(spot.w * 5.3 + position.z * 0.41) - 0.5) * ${shrub ? '0.7' : '0.5'};
    if (${shrub ? 'position.z > 2.5' : 'false'}) wide = 0.0;
    local = vec3(along.x * position.x * wide + bend.x * t * high, t * high, along.y * position.x * wide + bend.y * t * high);
    ${shrub ? 'facing = normalize(up + vec3(local.x, 0.0, local.z) * 1.1);' : ''}
  }
  float gust = 0.55 + 0.45 * sin(windTime * 0.7 + world.x * 0.045 + world.y * 0.06);
  local.xz += vec2(0.85, 0.5) * (sin(windTime * 2.1 + world.x * 0.35 + world.y * 0.27 + spot.w) * 0.6 + 0.4) * gust * ${shrub ? '0.05' : '0.16'} * high * t * t;
  local.y -= dot(local.xz, up.xz) / max(up.y, 0.3) + 0.02;
  // under a vehicle it lies flat
  for (int i = 0; i < ${PRESSED}; i++) {
    if (pressedAt[i].w <= 0.0) continue;
    vec2 d = off + local.xz - pressedAt[i].xz, f = pressed[i].xy; vec2 b = abs(vec2(dot(d, f), dot(d, vec2(-f.y, f.x)))) - pressed[i].zw;
    float room = max(b.x, b.y); if (room < 0.35 && abs(spot.y - pressedAt[i].y) < 4.0) local.y = min(local.y, mix(0.03, max(local.y, 0.03), smoothstep(-0.10, 0.35, room)));
  }
  vLeaf = vec2(position.x + 0.5, 0.996 - t * mix(0.992, 0.40, lawn)); vPart = vec4(layer, t, lie.w, lawn); vLand = land;
  vec3 stands = vec3(world.x, spot.y, world.y); leafAtCorner(stands + local, stands + local, facing, stands + vec3(0.0, 0.3, 0.0));
}`;

const BODY = shrub => `
precision highp sampler2DArray; uniform sampler2DArray leafMap; varying vec2 vLeaf; varying vec4 vPart; varying vec3 vLand;
void main() {
  vec4 card = texture(leafMap, vec3(vLeaf, vPart.x + 0.01)), diffuseColor; vec2 span = max(abs(dFdx(vLeaf)), abs(dFdy(vLeaf))) * 512.0;
  diffuseColor.a = card.a * (1.0 + 0.32 * log2(max(max(span.x, span.y), 1.0)));
  vec3 flatWay = cross(dFdx(lfView), dFdy(lfView)); diffuseColor.a *= smoothstep(0.02, 0.22, abs(dot(flatWay, normalize(lfView))) * inversesqrt(max(dot(flatWay, flatWay), 1e-30))); ${cut(.38)} if (diffuseColor.a <= 0.0) discard;
  float bright = dot(card.rgb, vec3(0.2126, 0.7152, 0.0722)), up = lfSun.w; vec3 c;
  ${shrub ? 'c = card.rgb * (0.55 + 0.45 * vPart.y) * vPart.z * 1.15;' : `
  // the land's own colour at the foot, more of the blades' towards the tips
  float usual = vPart.x < ${LAYER.grass}.5 ? 0.163 : vPart.x < ${LAYER.tall}.5 ? 0.188 : 0.270;
  vec3 mine = vLand * clamp(bright / usual, 0.25, 1.9), scan = card.rgb * dot(vLand, vec3(0.2126, 0.7152, 0.0722)) / usual;
  c = mix(mine, scan, 0.45 * vPart.y) * mix(0.72, 1.12, sqrt(vPart.y)) * vPart.z;`}
  if (snowCover > 0.0) c = mix(mix(${shrub ? 'card.rgb' : 'vLand * 0.8'}, ${SNOW_COLOR}, snowCover * 0.8), mix(c, ${SNOW_COLOR}, snowCover * smoothstep(0.08, 0.5, up)), ${shrub ? 'smoothstep(0.02, 0.12, bright) * 0.7' : '0.35 + 0.35 * vPart.y'});
  ${shrub ? 'c = leafDeep(c, 0.8);' : ''} gl_FragColor = leafColour(c, ${shrub ? '0.8' : '0.25'}, lfSun.x, up, diffuseColor.a);
}`;
function material(shrub, own) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.alphaToCoverage = true;
  m.onBeforeCompile = shader => {
    leafUniforms(shader); Object.assign(shader.uniforms, own, { windTime, lkMarks: U.lkMarks, leafMap: maps.leaf });
    shader.vertexShader = LEAF_VERTEX + VERTEX + place(shrub); shader.fragmentShader = FRAGMENT + BODY(shrub);
  };
  m.customProgramCacheKey = () => `yr-real-plants|${shrub}`; return m;
}

export function createPlants(world) {
  const group = new THREE.Group(); group.name = 'real-plants';
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  const u = { wrap: { value: 1 }, reach: { value: 40 }, clock: { value: 0 }, camIn: { value: new THREE.Vector2() }, camAt: { value: new THREE.Vector2() }, quarterAt: { value: new THREE.Vector2() }, have: { value: new THREE.Vector4() },
    land0: { value: blank }, land1: { value: blank }, land2: { value: blank }, land3: { value: blank }, pressed: { value: Array.from({ length: PRESSED }, () => new THREE.Vector4()) }, pressedAt: { value: Array.from({ length: PRESSED }, () => new THREE.Vector4()) } };
  const kinds = [{ per: TUFTS, geometry: blades(3, 1), material: material(false, u) }, { per: SHRUBS, geometry: blades(5, 3), material: material(true, u) }];
  for (const k of kinds) { k.draft = Object.fromEntries(['spot', 'trait', 'lie'].map(name => [name, new Float32Array(k.per * 4)])); k.mesh = new THREE.Mesh(k.geometry, k.material); k.mesh.frustumCulled = false; k.mesh.receiveShadow = true; k.mesh.renderOrder = -1; group.add(k.mesh); }
  let side = 0, reach = 0, keys = [], queue = [], center = '', version = -1; const stats = { cells: 0, waiting: 0, ms: 0, worst: 0, tufts: 0 };
  const zero = new THREE.InstancedBufferAttribute(new Float32Array(4), 4);

  function size(r) {
    reach = r; u.reach.value = r; const n = r ? Math.ceil(2 * r / CELL) + 3 : 0; group.visible = !!r; if (n === side) return;
    side = n; u.wrap.value = Math.max(1, n * CELL); keys = Array(n * n).fill(''); queue = []; center = '';
    for (const k of kinds) {
      k.geometry.dispose(); k.live = Array(n * n).fill(0); k.block = Array(n * n).fill(-1); k.taken = Array(n * n).fill(false);
      for (const name of ['spot', 'trait', 'lie']) { const a = n ? new THREE.InstancedBufferAttribute(new Float32Array(n * n * k.per * 4), 4) : zero; a.setUsage(THREE.DynamicDrawUsage); k.geometry.setAttribute(name, a); }
      k.geometry.instanceCount = 0; k.mesh.visible = false;
    }
  }
  // Only cells where something grows take a block of the buffers, always the first free one, and what is drawn ends with the
  // last block taken: a street with three ferns does not pay for a carpet of them.
  const NAMES = ['spot', 'trait', 'lie'], send = (k, b, names) => { for (const name of names) { const a = k.geometry.attributes[name]; a.addUpdateRange(b * k.per * 4, k.per * 4); a.needsUpdate = true; } };
  const fit = k => { k.geometry.instanceCount = (k.taken.lastIndexOf(true) + 1) * k.per; };
  const clear = slot => { for (const k of kinds) { const b = k.block[slot]; k.live[slot] = 0; if (b < 0) continue; k.block[slot] = -1; k.taken[b] = false; k.geometry.attributes.trait.array.fill(0, b * k.per * 4, (b + 1) * k.per * 4); send(k, b, ['trait']); fit(k); } };
  const settle = slot => { for (const k of kinds) { const n = k.live[slot] * 4; if (!n) continue; const b = k.block[slot] = k.taken.indexOf(false); k.taken[b] = true; for (const name of NAMES) k.geometry.attributes[name].array.set(k.draft[name].subarray(0, n), b * k.per * 4); send(k, b, NAMES); fit(k); } };
  const grows = c => c === 0 || c === 1;

  // Only when planting a new 8 m cell. Retain the short list of concrete
  // strips crossing it, so the whole town isn't searched for each blade.
  const strips = [];
  function pavement(views, x, z) {
    strips.length = 0;
    for (const v of views.values()) {
      if (Math.abs(x - v.td.tx * 2000) > 1050 || Math.abs(z - v.td.tz * 2000) > 1050) continue;
      for (const block of v.buildingLods) {
        if (Math.abs(x - block.cx) > 150 || Math.abs(z - block.cz) > 150) continue;
        const p = block.close?.paving;
        if (!p) continue;
        for (let i = 0; i < p.length; i += 6) {
          if (Math.abs(p[i] - x) > p[i + 4] + 9 || Math.abs(p[i+1] - z) > p[i+4] + 9) continue;
          strips.push(p[i], p[i+1], p[i+2], p[i+3], p[i+4], p[i+5]);
        }
      }
    }
  }
  function paved(x, z) {
    for (let i = 0; i < strips.length; i += 6) {
      const dx = x - strips[i], dz = z - strips[i+1], u = strips[i+2], v = strips[i+3];
      if (Math.abs(dx*u + dz*v) < strips[i+4] + .12 && Math.abs(dx*v - dz*u) < strips[i+5] + .14) return true;
    }
    return false;
  }
  function plant(slot, cx, cz, views) {
    clear(slot); keys[slot] = `${cx},${cz}`; const x0 = cx * CELL, z0 = cz * CELL, P = u.wrap.value, bx = ((x0 % P) + P) % P, bz = ((z0 % P) + P) % P;
    // a quick look first: all one kind of open ground needs no search for edges
    let kindsHere = 0, edge = false; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const c = world.surfaceAt(x0 + i * 2, z0 + j * 2, 1e4); kindsHere |= 1 << Math.min(7, c); if (!grows(c)) edge = true; }
    if (!(kindsHere & 3)) return;
    pavement(views, x0 + 4, z0 + 4);
    let lawn = false; for (const b of world.buildingsNear(x0 + 4, z0 + 4, 1)) { const c = b.c || (b.c = b.pts?.length ? [b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length, b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length] : null); if (c && Math.abs(c[0] - x0) < 34 && Math.abs(c[1] - z0) < 34) { lawn = true; break; } }
    const wet = world.waterLevelAt(x0 + 4, z0 + 4) > -1e4 || world.waterLevelAt(x0, z0) > -1e4 || world.waterLevelAt(x0 + 8, z0 + 8) > -1e4 || world.waterLevelAt(x0 + 8, z0) > -1e4 || world.waterLevelAt(x0, z0 + 8) > -1e4;
    const add = (k, x, z, layer, wide, high, seen, shade, turn) => {
      const n = k.live[slot]; if (n >= k.per) return;
      const h = world.terrainAt(x, z), sx = (world.terrainAt(x + .4, z) - h) / .4, sz = (world.terrainAt(x, z + .4) - h) / .4; if (sx * sx + sz * sz > 1.7) return;
      k.live[slot]++; k.draft.spot.set([bx + x - x0, h, bz + z - z0, turn], n * 4); k.draft.trait.set([layer, wide, high, seen], n * 4); k.draft.lie.set([sx, sz, u.clock.value, shade], n * 4);
    };
    const free = (x, z, room) => { const c = world.surfaceAt(x, z, 1e4); if (!grows(c) || paved(x, z)) return -1; if (drawnLift(x, z, world.terrainAt(x, z)) > .03) return -1;      // (paving, walks and mown lawn lie there)
      if (wet && world.waterLevelAt(x, z) > -1e4) return -1; if (edge) for (const [a, b] of [[room, 0], [-room, 0], [0, room], [0, -room]]) if (!grows(world.surfaceAt(x + a, z + b, 1e4))) return -1; return c; };
    for (let i = 0; i < ROWS; i++) for (let j = 0; j < ROWS; j++) {
      const a = cx * ROWS + i, b = cz * ROWS + j, r = n => hash(a, b, n), x = x0 + (i + r(1)) * STEP, z = z0 + (j + r(2)) * STEP, c = free(x, z, .42); if (c < 0) continue;
      const seen = .34 + .66 * r(3) ** 1.35, shade = .84 + .30 * r(4), turn = r(5) * 6.283, high = drift(x, z, 5, 6), wide = drift(x, z, 31, 7);
      if (c === 1) { if (r(8) < .22 + .3 * wide) add(kinds[0], x, z, LAYER.grass, .55 + .3 * r(9), .16 + .2 * r(10), seen, shade * .9, turn); }
      else if (lawn) add(kinds[0], x, z, LAYER.grass + .5, .62 + .22 * r(9), .085 + .06 * r(10) + .05 * high, seen, shade, turn);
      else add(kinds[0], x, z, r(11) < (wide - .45) * .9 ? LAYER.tall : LAYER.grass, .62 + .34 * r(9), (.20 + .20 * high + .16 * wide) * (.75 + .5 * r(10)), seen, shade, turn);
    }
    if (kindsHere & 2) for (let i = 0; i < SHRUBS; i++) {
      const r = n => hash(cx * SHRUBS + i, cz, 20 + n), x = x0 + r(1) * CELL, z = z0 + r(2) * CELL, thick = drift(x, z, 14, 27), fern = r(3) < .74; if (r(4) > (fern ? .12 + .85 * thick : .55 * (1 - thick) + .1)) continue;
      if (free(x, z, 1) !== 1) continue;
      if (fern) add(kinds[1], x, z, LAYER.fern, .8 + .35 * r(5), .5 + .4 * r(6), .55 + .45 * r(7), .8 + .4 * r(8), r(9) * 6.283); else add(kinds[1], x, z, LAYER.bush, .8 + .6 * r(5), .55 + .6 * r(6), .55 + .45 * r(7), .75 + .4 * r(8), r(9) * 6.283);
    }
    settle(slot);
  }

  return { group, stats, kinds, size,
    standing: () => kinds.map(k => k.mesh),
    // the vehicles near the camera: [{ x, y, z, yaw, long, wide }], half sizes in m
    press(list) { this.list = list; },
    update(views, cam, vel, now, tiles) {
      if (!side) return;
      u.clock.value = now; const over = cam.y - world.terrainAt(cam.x, cam.z), fast = vel ? Math.hypot(vel.x, vel.z) : 0;
      group.visible = over < reach && fast < 150; if (!group.visible) return;
      const cx = Math.floor(cam.x / CELL), cz = Math.floor(cam.z / CELL), P = u.wrap.value, half = (side - 1) / 2;
      group.position.set(cam.x, 0, cam.z); group.updateMatrixWorld();
      u.camAt.value.set(cam.x, cam.z); u.camIn.value.set(((cam.x % P) + P) % P, ((cam.z % P) + P) % P);
      const qx = Math.floor(cam.x / QUARTER - .5), qz = Math.floor(cam.z / QUARTER - .5), have = [0, 0, 0, 0]; u.quarterAt.value.set(qx, qz);
      for (let i = 0; i < 4; i++) {
        const x = qx + i % 2, z = qz + (i >> 1), tx = Math.floor((x + 1) / 2), tz = Math.floor((z + 1) / 2), v = views.get(world.key(tx, tz)), q = (x - (tx * 2 - 1)) + 2 * (z - (tz * 2 - 1)), map = v?.materials[q]?.map;
        u['land' + i].value = map || blank; have[i] = map ? 1 : 0;
      }
      u.have.value.fromArray(have);
      const cars = this.list || []; for (let i = 0; i < PRESSED; i++) { const c = cars[i]; u.pressedAt.value[i].set(c ? c.x - cam.x : 0, c ? c.y : 0, c ? c.z - cam.z : 0, c ? 1 : 0); if (c) u.pressed.value[i].set(Math.sin(c.yaw), Math.cos(c.yaw), c.long, c.wide); }
      const here = `${cx},${cz}`;
      if (here !== center || tiles !== version) {
        center = here; version = tiles; queue = [];
        for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
          const x = cx - Math.floor(half) + i, z = cz - Math.floor(half) + j, slot = (((z % side) + side) % side) * side + (((x % side) + side) % side); if (keys[slot] === `${x},${z}`) continue;
          if (keys[slot]) { keys[slot] = ''; clear(slot); }
          const d = Math.hypot(x * CELL + 4 - cam.x, z * CELL + 4 - cam.z); if (d < reach + CELL && views.has(world.key(Math.floor((x * CELL + 1004) / 2000), Math.floor((z * CELL + 1004) / 2000)))) queue.push({ slot, x, z, d: d - (vel ? ((x * CELL + 4 - cam.x) * vel.x + (z * CELL + 4 - cam.z) * vel.z) / (d * (fast + 1)) * 8 : 0) });
        }
        queue.sort((a, b) => b.d - a.d);
      }
      const start = performance.now(); while (queue.length && performance.now() - start < 1.2) { const c = queue.pop(); plant(c.slot, c.x, c.z, views); }
      stats.ms = performance.now() - start; stats.worst = Math.max(stats.worst, stats.ms); stats.waiting = queue.length; for (const k of kinds) k.mesh.visible = k.geometry.instanceCount > 0; stats.tufts = kinds[0].live.reduce((a, b) => a + b, 0);
    },
  };
}
