// "Continue where I left off": the last safe place (position, heading, vehicle, time of day), saved every few seconds
// and when the page is left. A place is only taken while standing on open ground in free roam, so an unsafe moment
// (in the air, in water, in a race…) leaves the last safe one saved. Pure apart from the storage passed in
// (tools/lastplace_test.mjs).
export const PLACE_KEY = 'yr-last-place-1';
const EVERY = 3;                 // s between saves
const KINDS = ['car', 'bike', 'jet'];
const RAISED = 1.5;              // m above the terrain: a roof, bridge deck or ramp

const inMap = (world, rim, x, z) => Number.isFinite(x) && Number.isFinite(z) && world.mapContains(x, z, 10) && (!rim || rim.contains(x, z));

// inside the outline, or closer than `gap` to it
function touches(pts, x, z, gap) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, az] = pts[j], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az;
    if ((az > z) !== (bz > z) && x < ax + (z - az) / dz * dx) inside = !inside;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(ax + u * dx - x, az + u * dz - z) < gap) return true;
  }
  return inside;
}

// Why a vehicle must not start at (x, z), or null. The ground there has to be loaded.
export function placeProblem(world, rim, x, z) {
  if (!inMap(world, rim, x, z)) return 'outside the map';
  if (!world.loadedAt(x, z)) return 'not loaded';
  for (const b of world.buildingsNear(x, z, 40)) if (b.pts?.length && touches(b.pts, x, z, 2)) return 'in a building';
  for (const [dx, dz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
    if (world.waterLevelAt(x + dx, z + dz) > world.terrainAt(x + dx, z + dz)) return 'in water';
  }
  if (world.heightAt(x, z) - world.terrainAt(x, z) > RAISED) return 'above the ground';
  if (world.bridgeSolidNear?.(x, z, 2, world.heightAt(x, z))) return 'at a bridge';
  return null;
}

// The place to save now, or null. free: free roam in Yamhill (no race, loading, builder, …); time: seconds into the
// day, or null when it isn't the player's own (a multiplayer host's clock)
export function takePlace({ vehicle: v, free, world, rim, time = null }) {
  if (!free || !v || !KINDS.includes(v.kind)) return null;
  if (v.kind === 'jet' ? v.mode !== 'ground' : !v.grounded || v.glide?.active || v.fallen) return null;
  const { x, z } = v.pos, yaw = v.heading();
  if (!Number.isFinite(yaw) || placeProblem(world, rim, x, z)) return null;
  const r = (n, d) => Math.round(n * d) / d;
  return { x: r(x, 100), z: r(z, 100), yaw: r(yaw, 1000), kind: v.kind, time: Number.isFinite(time) ? r(time, 10) : null };
}

// A saved text back into a place, or null when it's missing, damaged or outside the map
export function readPlace(text, world, rim) {
  let p; try { p = JSON.parse(text); } catch { return null; }
  if (!p || typeof p !== 'object' || !KINDS.includes(p.kind) || !Number.isFinite(p.yaw) || !inMap(world, rim, p.x, p.z)) return null;
  return { x: p.x, z: p.z, yaw: p.yaw, kind: p.kind, time: Number.isFinite(p.time) && p.time >= 0 ? p.time : null };
}

// take(): takePlace for the current moment
export function createLastPlace({ storage, world, rim, take }) {
  let wait = EVERY, text = null;
  try { text = storage?.getItem(PLACE_KEY); } catch {}
  const saved = readPlace(text, world, rim);
  function save() {
    wait = EVERY;
    const place = take();
    if (place) try { storage?.setItem(PLACE_KEY, JSON.stringify(place)); } catch {}
  }
  return { saved, save, problem: (x, z) => placeProblem(world, rim, x, z), update(dt) { if ((wait -= dt) <= 0) save(); } };
}
