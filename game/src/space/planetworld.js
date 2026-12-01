import * as THREE from 'three';

const GRID = 60, REACH = 3000, CELLS = 2 * REACH / GRID;
const EMPTY = Object.freeze([]), nothing = () => {}, absent = () => -Infinity;
const zero = () => 0, yes = () => true, no = () => false;
// data.js PATH_KINDS.gravel.cls = 4: loose, dirt-like grip already understood by both vehicles.
const SURFACE = 4;

function seedNumber(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
function noise(x, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// A local tangent patch in metres, NOT solar-system coordinates. Integration owns the landing origin,
// scene attachment and vehicle placement. radius is body metadata; this patch deliberately stays flat.
export function createPlanetWorld({ id, radius, gravity, color, seed = id }) {
  if (!(radius > 0) || !Number.isFinite(radius) || !(gravity >= 0) || !Number.isFinite(gravity)) {
    throw new RangeError('Planet radius must be positive and gravity nonnegative, both finite');
  }
  const gravityScale = gravity / 9.81;
  const s = seedNumber(seed), phase = noise(0, 0, s) * Math.PI * 2;
  function elevation(x, z) {
    let h = 1.8 * Math.sin(x / 1100 + phase) * Math.cos(z / 1300 - phase) +
      1.2 * Math.sin((x + z) / 1800 + phase);
    // One shallow crater in some 3 km cells. Every footprint stays inside its cell, so seams are smooth.
    const cx = Math.floor(x / 3000), cz = Math.floor(z / 3000);
    if (noise(cx, cz, s) < 0.55) {
      const dx = x - (cx * 3000 + 900 + 1200 * noise(cx, cz, s + 1));
      const dz = z - (cz * 3000 + 900 + 1200 * noise(cx, cz, s + 2));
      const r = 350 + 300 * noise(cx, cz, s + 3), q = (dx * dx + dz * dz) / (r * r);
      if (q < 1) h -= 2.5 * (1 - q) ** 2;
    }
    return h; // [-5.5, 3] m, including craters
  }
  // Interpolate the very same triangles drawn below, including outside the current visible patch.
  function heightAt(x, z) {
    const ix = Math.floor(x / GRID) * GRID, iz = Math.floor(z / GRID) * GRID;
    const u = (x - ix) / GRID, v = (z - iz) / GRID;
    const b = elevation(ix + GRID, iz), c = elevation(ix, iz + GRID);
    if (u + v <= 1) return elevation(ix, iz) * (1 - u - v) + b * u + c * v;
    return elevation(ix + GRID, iz + GRID) * (u + v - 1) + b * (1 - v) + c * (1 - u);
  }
  function normalAt(x, z, out) {
    const ix = Math.floor(x / GRID) * GRID, iz = Math.floor(z / GRID) * GRID;
    const b = elevation(ix + GRID, iz), c = elevation(ix, iz + GRID);
    if (x - ix + z - iz <= GRID) {
      const a = elevation(ix, iz);
      return out.set((a - b) / GRID, 1, (a - c) / GRID).normalize();
    }
    const d = elevation(ix + GRID, iz + GRID);
    return out.set((c - d) / GRID, 1, (b - d) / GRID).normalize();
  }

  const geometry = new THREE.BufferGeometry(), count = (CELLS + 1) ** 2;
  const positions = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  const colors = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  positions.setUsage(THREE.DynamicDrawUsage); colors.setUsage(THREE.DynamicDrawUsage);
  const indices = [];
  for (let z = 0; z < CELLS; z++) for (let x = 0; x < CELLS; x++) {
    const a = z * (CELLS + 1) + x, b = a + 1, c = a + CELLS + 1, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  geometry.setIndex(indices); geometry.setAttribute('position', positions); geometry.setAttribute('color', colors);
  // THREE.Color converts sRGB hex/CSS inputs to linear RGB; never write raw sRGB vertex colours.
  const tint = new THREE.Color(color);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.name = `planet-ground-${id}`; mesh.receiveShadow = true;
  let centerX = NaN, centerZ = NaN;
  function follow(x, z) {
    const nx = Math.round(x / GRID) * GRID, nz = Math.round(z / GRID) * GRID;
    if (nx === centerX && nz === centerZ) return;
    centerX = nx; centerZ = nz;
    // GPU coordinates stay within 3 km of the mesh origin. Reuse buffers and leave steady frames untouched.
    mesh.position.set(nx, 0, nz);
    for (let j = 0, i = 0; j <= CELLS; j++) for (let k = 0; k <= CELLS; k++, i++) {
      const lx = k * GRID - REACH, lz = j * GRID - REACH, wx = nx + lx, wz = nz + lz;
      const shade = 0.92 + 0.08 * noise(Math.round(wx / GRID), Math.round(wz / GRID), s + 4);
      positions.setXYZ(i, lx, elevation(wx, wz), lz);
      colors.setXYZ(i, tint.r * shade, tint.g * shade, tint.b * shade);
    }
    positions.needsUpdate = colors.needsUpdate = true;
    geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  }
  follow(0, 0);
  return {
    id, radius, gravity, color, seed, gravityScale, gameGravity: 24 * gravityScale,
    mesh, follow, dispose() { geometry.dispose(); mesh.material.dispose(); },
    heightAt, terrainAt: heightAt, groundAt: heightAt, baseHeightAt: heightAt,
    normalAt, terrainNormalAt: normalAt, surfaceAt: () => SURFACE,
    waterLevelAt: absent, overlayAt: absent, roofAt: absent, roofUnder: absent,
    onRoof: no, recentRoof: no, roofGrip: () => 1, rampAt: zero, ramps: EMPTY,
    treesNear: nothing, buildingsNear: () => EMPTY, breakTree: no, collideRaceBarriers: zero,
    loadedAt: yes, has: yes, mapContains: yes, extent: [-Infinity, -Infinity, Infinity, Infinity], spawn: [0, 0],
    tiles: new Map(), knownRoadTiles: new Map(), placedPiecesRevision: 0, wetness: 0,
    placeOn: (x, z) => [x, z, 0],
  };
}

const visits = new WeakMap();
// Call on entry/exit (and again after adding an aircraft or selecting a new type). The caller places/resets
// the active vehicle in the new local frame; garage placement still belongs to the Yamhill integration.
export function usePlanetWorld(vehicles, planetWorld) {
  let saved = visits.get(vehicles);
  if (!planetWorld) {
    if (!saved) return;
    for (const [v, state] of saved) {
      v.world.setWorld(state.world); v.t = state.tuning;
      v.safe = state.safe; v._lastLoaded = state.lastLoaded;
    }
    visits.delete(vehicles);
    return;
  }
  if (!saved) { saved = new Map(); visits.set(vehicles, saved); }
  const all = new Set([vehicles.car, vehicles.bike, vehicles.jet, vehicles.heli,
    ...Object.values(vehicles.all || {}), ...(vehicles.aircraft || [])]);
  for (const v of all) {
    if (!v) continue;
    let state = saved.get(v);
    if (!state) {
      state = { world: v.world.setWorld(planetWorld), tuning: v.t, safe: v.safe, lastLoaded: v._lastLoaded };
      saved.set(v, state); v.safe = []; v._lastLoaded = null;
    } else v.world.setWorld(planetWorld);
    // Type tuning may have read-only gravity getters. Shadow on a new object, preserving the original
    // tuning object and its descriptors exactly, without changing shared defaults or saved garage settings.
    if (v.t !== state.planetTuning) {
      state.planetTuning = Object.create(v.t);
      Object.defineProperty(state.planetTuning, 'gravity', { value: planetWorld.gameGravity, writable: true, enumerable: true });
      v.t = state.planetTuning;
    } else v.t.gravity = planetWorld.gameGravity;
  }
}
