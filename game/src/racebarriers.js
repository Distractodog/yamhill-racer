// Race-only low walls with invisible 45-degree outward slopes above them. No heightfield changes.
// The renderer uses these same edge segments and sampled ground heights. Both ends of the course stay open.
import { raceEdges } from './raceedges.js';

export const BARRIER_HEIGHT = 0.65;
export const BARRIER_WIDTH = 0.32;
const CELL = 16;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function makeRaceBarriers(points, world) {
  const segments = [], grid = new Map();
  for (const edge of raceEdges(points)) {
    const { ax, az, bx, bz, index } = edge, dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz); if (len < 0.01) continue;
    const s = { ax, az, bx, bz, dx, dz, len, nx: dz / len, nz: -dx / len, index, ready: false };
    // raceEdges preserves the source strip index; point the slope into that strip.
    const a = points[index], b = points[index + 1];
    const inward = Math.sign(((a[0] + b[0] - ax - bx) * s.nx
      + (a[1] + b[1] - az - bz) * s.nz)) || 1;
    s.inx = s.nx * inward; s.inz = s.nz * inward;
    segments.push(s);
    // Vehicle-sized swept queries below find these wall cells, including fast crossings.
    for (let x = Math.floor((Math.min(ax, bx) - BARRIER_WIDTH / 2) / CELL); x <= Math.floor((Math.max(ax, bx) + BARRIER_WIDTH / 2) / CELL); x++)
      for (let z = Math.floor((Math.min(az, bz) - BARRIER_WIDTH / 2) / CELL); z <= Math.floor((Math.max(az, bz) + BARRIER_WIDTH / 2) / CELL); z++) {
        const key = `${x},${z}`; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(s);
      }
  }
  function prepare(s) {
    if (s.ready) return true;
    if (world.loadedAt && (!world.loadedAt(s.ax, s.az) || !world.loadedAt(s.bx, s.bz))) return false;
    s.ay = world.groundAt(s.ax, s.az); s.by = world.groundAt(s.bx, s.bz); s.ready = true;
    return true;
  }
  const near = new Set();
  function collide(car, dt) {
    const p = car.pos, v = car.vel, q = car.quat;
    const yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
    // The default race car's rear tyres extend to 1.2 m; the old .8 m discs missed them and the box corners.
    const h = car.half || { x: 1.2, front: 1.95, back: -1.95 };
    const middle = (h.front + h.back) / 2, halfLength = (h.front - h.back) / 2;
    const oldX = p.x - v.x * dt, oldZ = p.z - v.z * dt;
    // A 45-degree funnel extends one metre out for each metre above the local wall top.
    // Include the swept height when descending, while bounding airborne grid work.
    const height = car.grounded ? 0 : clamp(Math.max(p.y, p.y - v.y * dt)
      - world.groundAt(p.x, p.z) - BARRIER_HEIGHT, 0, 400);
    const radius = height + Math.hypot(h.x, Math.max(h.front, -h.back)) + BARRIER_WIDTH / 2;
    near.clear();
    for (let x = Math.floor((Math.min(p.x, oldX) - radius) / CELL); x <= Math.floor((Math.max(p.x, oldX) + radius) / CELL); x++)
      for (let z = Math.floor((Math.min(p.z, oldZ) - radius) / CELL); z <= Math.floor((Math.max(p.z, oldZ) + radius) / CELL); z++)
        for (const s of grid.get(`${x},${z}`) || []) near.add(s);
    const reach = car.wheelReach?.() ?? 0.7;
    // Pitch/roll can leave a low wheel at the wall even when the centre is above its top.
    const rightY = 2 * (q.x * q.y + q.w * q.z), forwardY = 2 * (q.y * q.z - q.w * q.x);
    const bottom = Math.min(p.y, p.y - v.y * dt) - reach - Math.abs(rightY) * h.x
      + Math.min(forwardY * h.back, forwardY * h.front);
    const startY = p.y;
    let hit = 0;
    for (const s of near) {
      if (!prepare(s)) continue;
      const cx = p.x + fx * middle, cz = p.z + fz * middle;
      const t = clamp(((cx - s.ax) * s.dx + (cz - s.az) * s.dz) / (s.len * s.len), 0, 1);
      const y = s.ay + (s.by - s.ay) * t;
      if (!car.grounded && bottom > y + BARRIER_HEIGHT) {
        // Clip the footprint against the finite segment in its tangent direction: no end caps.
        const tx = s.dx / s.len, tz = s.dz / s.len;
        const along = (cx - s.ax) * tx + (cz - s.az) * tz;
        const span = h.x * Math.abs(rx * tx + rz * tz) + halfLength * Math.abs(fx * tx + fz * tz);
        if (along + span < 0 || along - span > s.len) continue;
        // Clip each footprint edge to the segment ends, then test its corners against the slope.
        // This also tests the clipped corners when only part of the box overlaps an end.
        const low = bottom + p.y - startY;
        const support = h.x * Math.abs(rx * s.inx + rz * s.inz)
          + halfLength * Math.abs(fx * s.inx + fz * s.inz);
        const inside = (cx - s.ax) * s.inx + (cz - s.az) * s.inz + support
          + low - y - BARRIER_HEIGHT - BARRIER_WIDTH / 2;
        const previousInside = inside - (v.x * s.inx + v.z * s.inz + v.y) * dt;
        // Sweep a solid surface, not every segment's entire outside half-space. This prevents
        // a different leg of a hairpin from pulling vehicles across the space between the legs.
        if (inside < 0 && previousInside < 0) continue;
        let depth = 0, contactT = t;
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          const x1 = (i === 0 || i === 3) ? -h.x : h.x, z1 = i < 2 ? h.back : h.front;
          const x2 = (j === 0 || j === 3) ? -h.x : h.x, z2 = j < 2 ? h.back : h.front;
          const px = p.x + rx * x1 + fx * z1 - s.ax, pz = p.z + rz * x1 + fz * z1 - s.az;
          const ex = rx * (x2 - x1) + fx * (z2 - z1), ez = rz * (x2 - x1) + fz * (z2 - z1);
          const u = px * tx + pz * tz, du = ex * tx + ez * tz;
          let lo = 0, hi = 1;
          if (Math.abs(du) < 1e-9) { if (u < 0 || u > s.len) continue; }
          else {
            const a = -u / du, b = (s.len - u) / du;
            lo = Math.max(0, Math.min(a, b)); hi = Math.min(1, Math.max(a, b));
            if (lo > hi) continue;
          }
          for (let k = 0; k < 2; k++) {
            const f = k ? hi : lo, at = clamp((u + du * f) / s.len, 0, 1);
            const ground = s.ay + (s.by - s.ay) * at;
            const d = BARRIER_WIDTH / 2 - ((px + ex * f) * s.inx + (pz + ez * f) * s.inz)
              - (low - ground - BARRIER_HEIGHT);
            if (d > depth) { depth = d; contactT = at; }
          }
        }
        if (depth <= 0) continue;
        const nx = s.inx * Math.SQRT1_2, ny = Math.SQRT1_2, nz = s.inz * Math.SQRT1_2;
        const vn = v.x * nx + v.y * ny + v.z * nz;
        car.recordImpact?.(s.ax + s.dx * contactT - s.inx * (low - y - BARRIER_HEIGHT), low,
          s.az + s.dz * contactT - s.inz * (low - y - BARRIER_HEIGHT), nx, ny, nz, -vn, 'barrier');
        p.x += s.inx * depth / 2; p.y += depth / 2; p.z += s.inz * depth / 2;
        if (vn < 0) {
          hit = Math.max(hit, -vn);
          v.x = (v.x - nx * vn) * 0.98; v.y = (v.y - ny * vn) * 0.98; v.z = (v.z - nz * vn) * 0.98;
        }
        continue;
      }
      if (p.y + 0.4 < y) continue;
      const dx = cx - (s.ax + s.bx) / 2, dz = cz - (s.az + s.bz) / 2;
      const mx = p.x - oldX, mz = p.z - oldZ, tx = s.dx / s.len, tz = s.dz / s.len;
      // Swept separating axes for the entire oriented rectangle and the finite wall rectangle.
      // Segment ends only limit overlap: always push along the wall normal, never around a joint like a wheel/ramp.
      let enter = 0, exit = 1;
      for (const [ax, az] of [[s.nx, s.nz], [tx, tz], [rx, rz], [fx, fz]]) {
        const extent = h.x * Math.abs(rx * ax + rz * az) + halfLength * Math.abs(fx * ax + fz * az)
          + s.len / 2 * Math.abs(tx * ax + tz * az) + BARRIER_WIDTH / 2 * Math.abs(s.nx * ax + s.nz * az);
        const start = (dx - mx) * ax + (dz - mz) * az, movement = mx * ax + mz * az;
        if (Math.abs(movement) < 1e-9) {
          if (Math.abs(start) > extent) { exit = -1; break; }
        } else {
          const a = (-extent - start) / movement, b = (extent - start) / movement;
          enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b));
        }
      }
      if (enter > exit) continue;
      const signed = dx * s.nx + dz * s.nz;
      const side = Math.sign(signed - mx * s.nx - mz * s.nz) || Math.sign(signed) || 1;
      const support = h.x * Math.abs(rx * s.nx + rz * s.nz) + halfLength * Math.abs(fx * s.nx + fz * s.nz);
      const depth = support + BARRIER_WIDTH / 2 - side * signed;
      if (depth <= 0) continue;
      const nx = s.nx * side, nz = s.nz * side;
      if (car.recordImpact) {
        // The contacting support corner (or face centre when parallel), projected onto the
        // finite wall. Using the vehicle centre here would put oblique nose hits in a door.
        const right = rx * nx + rz * nz, forward = fx * nx + fz * nz;
        const sx = Math.abs(right) < 1e-6 ? 0 : -Math.sign(right) * h.x;
        const sz = Math.abs(forward) < 1e-6 ? 0 : -Math.sign(forward) * halfLength;
        const px = cx + rx * sx + fx * sz, pz = cz + rz * sx + fz * sz;
        const u = clamp(((px - s.ax) * s.dx + (pz - s.az) * s.dz) / (s.len * s.len), 0, 1);
        car.recordImpact(s.ax + s.dx * u + nx * BARRIER_WIDTH / 2,
          Math.min(p.y, s.ay + (s.by - s.ay) * u + BARRIER_HEIGHT),
          s.az + s.dz * u + nz * BARRIER_WIDTH / 2, nx, 0, nz, -(v.x * nx + v.z * nz), 'barrier');
      }
      p.x += nx * depth; p.z += nz * depth;
      const vn = v.x * nx + v.z * nz;
      if (vn < 0) {
        hit = Math.max(hit, -vn);
        v.x -= nx * vn * 1.15; v.z -= nz * vn * 1.15;
        // Lose a little tangential speed while scraping; no vertical or angular impulse.
        v.x *= 0.985; v.z *= 0.985;
      }
    }
    car.hit = Math.max(car.hit || 0, hit * 0.5);
    return hit;
  }
  const canLoad = s => !world.mapContains || (world.mapContains(s.ax, s.az, 0) && world.mapContains(s.bx, s.bz, 0));
  return { segments, prepare, collide, canLoad };
}

// Entire footprint must leave the corridor. A landing is final; allow funnel recovery in the air, with a safety timeout.
export function raceBounds(track) {
  let outsideTime = 0;
  return {
    reset() { outsideTime = 0; },
    update(car, dt) {
      track.update(car.pos.x, car.pos.z);
      if (!track.outside(car)) { outsideTime = 0; return false; }
      outsideTime += dt;
      return !!car.grounded || outsideTime > 4;
    },
  };
}
