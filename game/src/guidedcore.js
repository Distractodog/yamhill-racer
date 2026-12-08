// Guided missiles, lock-on, flares and practice drones: pure rules (no rendering), shared by weapons.js and tests.
// Every function is deterministic from its inputs so remote clients replay a guided shot the same way.
export const LOCK_CONE = 20 * Math.PI / 180, LOCK_RANGE = 4000, LOCK_TIME = 1.2;
export const GUIDED_SPEED = 900, GUIDED_BOOST = 450, GUIDED_TURN = 25 * Math.PI / 180, GUIDED_LIFE = 8, GUIDED_FUSE = 8, GUIDED_NAV = 4;
export const GUIDED_LOAD = 4, FLARE_LOAD = 6, FLARE_COUNT = 6, FLARE_LIFE = 4, FLARE_ACTIVE = 2.5;
export const SEEKER_CONE = 30 * Math.PI / 180, DECOY_CHANCE = .7, DECOY_RANGE = 3000;
export const guidedAircraft = v => v?.kind === 'jet' && (v.type === 'fighter' || v.type === 'stealth');

// Lock box: the nearest target (by angle) inside the cone and range; held LOCK_TIME seconds it is LOCKED.
export function createLock() {
  let px, py, pz, fx, fy, fz, bestId, bestCos, bestPos;
  const state = { id: '', pos: null, progress: 0, locked: false, update, reset };
  const cosCone = Math.cos(LOCK_CONE);
  function consider(id, p) {
    const x = p.x - px, y = p.y - py, z = p.z - pz, d = Math.hypot(x, y, z);
    if (d < 1 || d > LOCK_RANGE) return;
    const c = (x * fx + y * fy + z * fz) / d;
    if (c >= cosCone && c > bestCos) { bestCos = c; bestId = id; bestPos = p; }
  }
  function reset() { state.id = ''; state.pos = null; state.progress = 0; state.locked = false; }
  // forEach(fn) calls fn(id, position) for each candidate; forward must be a unit vector. Returns true on the frame LOCKED begins.
  function update(dt, pos, forward, forEach) {
    px = pos.x; py = pos.y; pz = pos.z; fx = forward.x; fy = forward.y; fz = forward.z; bestId = ''; bestCos = -2; bestPos = null;
    forEach(consider);
    if (!bestId) { reset(); return false; }
    if (bestId !== state.id) { state.id = bestId; state.progress = 0; state.locked = false; }
    state.pos = bestPos; state.progress += dt;
    const was = state.locked; state.locked = state.progress >= LOCK_TIME - 1e-9;
    return state.locked && !was;
  }
  return state;
}

// Pure proportional navigation (a = N·Ω×Vm) with a turn-rate limit; rotates and boosts m.v in place.
// m: {p, v}; t: target position, tv: target velocity (or null for a straight flight).
export function steerGuided(m, t, tv, dt) {
  const v = m.v, speed = Math.hypot(v.x, v.y, v.z) || 1;
  if (t) {
    const rx = t.x - m.p.x, ry = t.y - m.p.y, rz = t.z - m.p.z, r2 = rx * rx + ry * ry + rz * rz || 1;
    const wx = (tv?.x || 0) - v.x, wy = (tv?.y || 0) - v.y, wz = (tv?.z || 0) - v.z;
    // Line-of-sight rate Ω = (r × Vr) / |r|².
    const ox = (ry * wz - rz * wy) / r2, oy = (rz * wx - rx * wz) / r2, oz = (rx * wy - ry * wx) / r2;
    let ax = GUIDED_NAV * (oy * v.z - oz * v.y), ay = GUIDED_NAV * (oz * v.x - ox * v.z), az = GUIDED_NAV * (ox * v.y - oy * v.x);
    // A target behind the seeker gets a pure-pursuit pull instead of PN's (near-zero) command.
    const r = Math.sqrt(r2), along = (rx * v.x + ry * v.y + rz * v.z) / (r * speed);
    if (along < .2) { const k = speed * GUIDED_TURN; ax += (rx / r - v.x / speed * along) * k; ay += (ry / r - v.y / speed * along) * k; az += (rz / r - v.z / speed * along) * k; }
    const a = Math.hypot(ax, ay, az);
    if (a > 1e-9) {
      // Rotate the velocity towards the commanded side by at most GUIDED_TURN·dt.
      const angle = Math.min(a / speed * dt, GUIDED_TURN * dt), c = Math.cos(angle), s = Math.sin(angle);
      const ux = v.x / speed, uy = v.y / speed, uz = v.z / speed;
      let nx = ax / a, ny = ay / a, nz = az / a; const dot = nx * ux + ny * uy + nz * uz;
      nx -= dot * ux; ny -= dot * uy; nz -= dot * uz; const nl = Math.hypot(nx, ny, nz);
      if (nl > 1e-9) { nx /= nl; ny /= nl; nz /= nl; v.x = (ux * c + nx * s) * speed; v.y = (uy * c + ny * s) * speed; v.z = (uz * c + nz * s) * speed; }
    }
  }
  const next = Math.min(GUIDED_SPEED, speed + GUIDED_BOOST * dt), k = next / speed;
  v.x *= k; v.y *= k; v.z *= k;
}

// Closest approach of the missile's next step to a moving target (relative motion); fraction in [0,1] when within the fuse.
export function fuseAt(m, t, tv, dt, radius = GUIDED_FUSE) {
  const x = m.p.x - t.x, y = m.p.y - t.y, z = m.p.z - t.z;
  const dx = (m.v.x - (tv?.x || 0)) * dt, dy = (m.v.y - (tv?.y || 0)) * dt, dz = (m.v.z - (tv?.z || 0)) * dt;
  const dd = dx * dx + dy * dy + dz * dz, s = dd > 1e-12 ? Math.max(0, Math.min(1, -(x * dx + y * dy + z * dz) / dd)) : 0;
  const cx = x + dx * s, cy = y + dy * s, cz = z + dz * s;
  return cx * cx + cy * cy + cz * cz <= radius * radius ? s : -1;
}

// Stable 32-bit hash → [0, 1); the same shot and salvo give the same decoy roll on every client.
export function roll(...parts) {
  let h = 2166136261;
  for (const part of parts) { const s = String(part); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 124; h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export const inSeeker = (m, p) => {
  const x = p.x - m.p.x, y = p.y - m.p.y, z = p.z - m.p.z, d = Math.hypot(x, y, z), s = Math.hypot(m.v.x, m.v.y, m.v.z);
  return d > 1e-6 && d <= DECOY_RANGE && s > 1e-6 && (x * m.v.x + y * m.v.y + z * m.v.z) / (d * s) >= Math.cos(SEEKER_CONE);
};
// One roll per missile and salvo: true = the missile now chases that salvo.
export const decoyed = (missileFrom, missileN, salvoFrom, salvoN) => roll(missileFrom, missileN, salvoFrom, salvoN) < DECOY_CHANCE;

// Per-sortie stores: refilled when the jet respawns, lands or changes.
export function createStores() {
  return { guided: GUIDED_LOAD, flares: FLARE_LOAD, refill() { this.guided = GUIDED_LOAD; this.flares = FLARE_LOAD; },
    take(kind) { if (this[kind] <= 0) return false; this[kind]--; return true; } };
}

// Single-player practice drones: slow circles 1–2 km up a few km from campus.
export const DRONE_HEALTH = 60, DRONE_RESPAWN = 20, DRONE_RADIUS = 6;
export const DRONE_ORBITS = Object.freeze([
  { id: 'drone0', x: -542 + 2600, z: 440 + 900, r: 700, alt: 1100, speed: 55, phase: 0 },
  { id: 'drone1', x: -542 - 2200, z: 440 + 2000, r: 900, alt: 1500, speed: 65, phase: 2 },
  { id: 'drone2', x: -542 + 300, z: 440 - 3000, r: 600, alt: 1900, speed: 50, phase: 4 },
]);
export function createDrones(groundAt = () => 0) {
  const list = DRONE_ORBITS.map(o => ({ ...o, base: null, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, health: DRONE_HEALTH, down: 0, alive: true }));
  let time = 0;
  function place(d) {
    d.base ??= groundAt(d.x, d.z) || 0;
    const w = d.speed / d.r, a = d.phase + time * w;
    d.pos.x = d.x + Math.sin(a) * d.r; d.pos.z = d.z + Math.cos(a) * d.r; d.pos.y = d.base + d.alt + Math.sin(a * 2) * 40;
    d.vel.x = Math.cos(a) * d.speed; d.vel.z = -Math.sin(a) * d.speed; d.vel.y = Math.cos(a * 2) * 80 * w;
    d.yaw = Math.atan2(d.vel.x, d.vel.z);
  }
  const api = {
    list,
    get time() { return time; },
    update(dt) {
      time += dt;
      for (const d of list) {
        if (!d.alive && (d.down -= dt) <= 0) { d.alive = true; d.health = DRONE_HEALTH; }
        place(d);
      }
    },
    forEach(fn) { for (const d of list) if (d.alive) fn(d.id, d.pos); },
    get(id) { for (const d of list) if (d.id === id && d.alive) return d; return null; },
    // Returns true when this damage destroyed the drone.
    damage(id, amount) {
      const d = api.get(id);
      if (!d || amount <= 0) return false;
      d.health -= amount;
      if (d.health > 0) return false;
      d.alive = false; d.down = DRONE_RESPAWN; return true;
    },
  };
  for (const d of list) place(d);
  return api;
}
