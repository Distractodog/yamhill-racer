// Solid bridge rails, truss members and piers, for every vehicle: the same pieces bridges.js draws (bridgeplan.js).
// Contact is horizontal only, like the race barriers: a scrape slides along and slows a little, a straight hit stops,
// and nothing is ever lifted onto a rail. The vehicle is a rectangle swept over the whole step, so it cannot pass
// through at any speed. A vehicle that ends up over a rail (coming down on it) is eased off to the side of its centre.
// Costs one lookup per step away from bridges and allocates nothing while driving. Pure data: no three.js.
import { bridgePlan, DEPTH, RAIL_TOP, RAIL_WIDTH, PIER } from './bridgeplan.js';
import { BRIDGE_CLIMB } from './data.js';

const CELL = 16, SPAN = 4096, HEAD = 1;            // HEAD: how far a vehicle reaches above its centre (m)
const EASE = .1, BOUNCE = 3, GLANCE = .6;          // m per step out of an overlap; top bounce speed (m/s); a clipped rail end (m)
const RAIL = 0, BEAM = 1, POST = 2, HIGH = 3, UNDER = 4, N = 11;   // HIGH: a rail with a lane close below; UNDER: a pier. Numbers per solid: a (3), b (3), half width, half depth, kind, free ends
const CAR_HALF = { x: 1.2, front: 1.95, back: -1.95 };
const cellOf = v => Math.floor(v / CELL) + SPAN / 2;

function build(td) {
  const plans = bridgePlan(td); if (!plans) return null;
  const S = [], add = (a, b, w, d, kind, e0 = 0, e1 = 0) => S.push(a[0], a[1], a[2], b[0], b[1], b[2], w / 2, d / 2, kind, e0 ? 1 : 0, e1 ? 1 : 0);
  for (const p of plans.extra ? [...plans, plans.extra] : plans) {
    for (const r of p.rails) add(r.a, r.b, RAIL_WIDTH, 0, r.low ? HIGH : RAIL, r.end0, r.end1);
    for (const q of p.piers) add(q.bottom, q.top, PIER[0], PIER[1], UNDER);
    for (const [a, b, w, d] of p.frame) add(a, b, w, d, Math.hypot(b[0] - a[0], b[2] - a[2]) < .01 ? POST : BEAM);
  }
  const s = Float64Array.from(S), lists = new Map();
  for (let i = 0; i < s.length; i += N) {
    const m = Math.max(s[i + 6], s[i + 7]);
    for (let x = cellOf(Math.min(s[i], s[i + 3]) - m); x <= cellOf(Math.max(s[i], s[i + 3]) + m); x++)
      for (let z = cellOf(Math.min(s[i + 2], s[i + 5]) - m); z <= cellOf(Math.max(s[i + 2], s[i + 5]) + m); z++) {
        const k = x * SPAN + z; let l = lists.get(k); if (!l) lists.set(k, l = []); l.push(i);
      }
  }
  return { s, cells: lists };
}
export const bridgeSolids = td => td.bridgeSolids === undefined ? (td.bridgeSolids = build(td)) : td.bridgeSolids;

// The part of solid i between heights lo and hi, as a rectangle on the map. False: none of it is there.
// y: the vehicle's centre. A rail counts for whoever the deck holds up (data.js BRIDGE_CLIMB), never from underneath.
const box = { x: 0, z: 0, tx: 1, tz: 0, len: 0, w: 0, e0: 0, e1: 0, post: false, top: 0 };
function part(s, i, lo, hi, y, near, nx, nz) {
  const ax = s[i], ay = s[i + 1], az = s[i + 2], bx = s[i + 3], by = s[i + 4], bz = s[i + 5], kind = s[i + 8];
  if (kind === POST || kind === UNDER) {
    if (kind === UNDER && y > by + DEPTH) return false;       // it stands on the deck, however far it leans
    if (hi < Math.min(ay, by) || lo > Math.max(ay, by)) return false;
    box.x = ax; box.z = az; box.tx = 1; box.tz = 0; box.len = s[i + 7]; box.w = s[i + 6]; box.e0 = box.e1 = 1; box.post = true; box.top = Math.max(ay, by);
    return true;
  }
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1;
  if (kind === RAIL || kind === HIGH) {
    const u = Math.max(0, Math.min(1, ((nx - ax) * dx + (nz - az) * dz) / (L * L))), deck = ay + (by - ay) * u;
    if (lo > deck + RAIL_TOP || y < deck - (kind === HIGH ? .2 : BRIDGE_CLIMB) || hi < deck - DEPTH && !near) return false;
    box.top = deck + RAIL_TOP;
  } else {
    const d = s[i + 7], dy = by - ay;
    if (Math.abs(dy) < 1e-6) { if (hi < ay - d || lo > ay + d) return false; }
    else {
      const a = (lo - d - ay) / dy, b = (hi + d - ay) / dy;
      t0 = Math.max(0, Math.min(a, b)); t1 = Math.min(1, Math.max(a, b)); if (t0 >= t1) return false;
    }
    box.top = Math.max(ay, by);
  }
  const t = (t0 + t1) / 2;
  box.x = ax + dx * t; box.z = az + dz * t; box.tx = dx / L; box.tz = dz / L; box.len = L * (t1 - t0) / 2; box.w = s[i + 6];
  box.e0 = s[i + 9]; box.e1 = s[i + 10]; box.post = false;
  return true;
}

// The vehicle's rectangle this step (set by collide): middle at the start, movement, axes, half sizes.
let cx = 0, cz = 0, mx = 0, mz = 0, fx = 0, fz = 1, hx = 1, hz = 2;
const axisX = [0, 0, 0, 0], axisZ = [0, 0, 0, 0], ext = [0, 0, 0, 0], from = [0, 0, 0, 0], move = [0, 0, 0, 0];
const touch = { t: 2, nx: 0, nz: 0, want: 0, x: 0, z: 0, top: 0 };
// First touch with `box` during the step, into `out` when it is earlier than what is there.
// want: how far along the normal the middle must stay from the box's.
const EPS = 1e-6;
function sweep(out) {
  const { tx, tz, len, w } = box, dx = cx - box.x, dz = cz - box.z;
  axisX[0] = tz; axisZ[0] = -tx; axisX[1] = tx; axisZ[1] = tz; axisX[2] = fz; axisZ[2] = -fx; axisX[3] = fx; axisZ[3] = fz;
  let enter = -Infinity, exit = Infinity, axis = 0;
  for (let k = 0; k < 4; k++) {
    const ax = axisX[k], az = axisZ[k];
    const e = ext[k] = hx * Math.abs(fz * ax - fx * az) + hz * Math.abs(fx * ax + fz * az) + len * Math.abs(tx * ax + tz * az) + w * Math.abs(tz * ax - tx * az);
    const p = from[k] = dx * ax + dz * az, m = move[k] = mx * ax + mz * az;
    if (Math.abs(m) < 1e-9) { if (Math.abs(p) >= e - EPS) return; continue; }
    const a = (-e - p) / m, b = (e - p) / m, lo = Math.min(a, b), hi = Math.max(a, b);
    if (lo > enter) { enter = lo; axis = k; }
    if (hi < exit) exit = hi;
  }
  if (enter >= exit || enter > 1 || exit <= 1e-9) return;
  const over = enter <= 0;                         // it already overlapped before the step
  if (over) { axis = 0; for (let k = 1; k < 4; k++) if (ext[k] - Math.abs(from[k]) < ext[axis] - Math.abs(from[axis])) axis = k; }
  const at = over ? 0 : enter;
  if (box.post) {
    // clipping its corner: slide off sideways instead of stopping dead
    const side = axis === 2 ? 3 : axis === 3 || Math.abs(axisX[axis] * fx + axisZ[axis] * fz) > .7 ? 2 : axis;
    if (side === 2 && ext[2] - Math.abs(from[2] + move[2] * at) < GLANCE / 2) axis = 2;
  } else {
    // a wall pushes square to itself; only a rail's open end can stop you end on
    const along = from[1] + move[1] * at, beyond = Math.abs(along) > len && (along < 0 ? box.e0 : box.e1);
    axis = beyond && ext[0] - Math.abs(from[0] + move[0] * at) > GLANCE ? 1 : 0;
  }
  const side = (from[axis] || -move[axis]) < 0 ? -1 : 1, start = from[axis] * side;
  // Not in contact on this axis at the start: stop at the surface. Otherwise it is eased out, never snapped.
  const want = start >= ext[axis] - 1e-3 ? ext[axis] : Math.min(ext[axis], start + EASE);
  if (start + move[axis] * side >= want - EPS || at >= out.t) return;
  out.t = at; out.nx = axisX[axis] * side; out.nz = axisZ[axis] * side; out.want = want; out.x = box.x; out.z = box.z; out.top = box.top;
}

const found = new Int32Array(1024), owner = new Array(1024).fill(null);
let count = 0;
function gather(set, x0, x1, z0, z1) {
  const first = count;
  for (let x = cellOf(x0); x <= cellOf(x1); x++) for (let z = cellOf(z0); z <= cellOf(z1); z++) {
    const l = set.cells.get(x * SPAN + z); if (!l) continue;
    next: for (let q = 0; q < l.length && count < found.length; q++) {
      for (let k = first; k < count; k++) if (found[k] === l[q]) continue next;
      found[count] = l[q]; owner[count++] = set.s;
    }
  }
}

export function createBridgeRails(tileAt) {
  const near = (x0, x1, z0, z1) => {
    count = 0;
    const a = tileAt(x0, z0), b = tileAt(x1, z1);
    if (a && a.hasBridges) { const s = bridgeSolids(a); if (s) gather(s, x0, x1, z0, z1); }
    if (a === b) return count;
    if (b && b.hasBridges) { const s = bridgeSolids(b); if (s) gather(s, x0, x1, z0, z1); }
    const c = tileAt(x1, z0), d = tileAt(x0, z1);
    if (c && c !== a && c !== b && c.hasBridges) { const s = bridgeSolids(c); if (s) gather(s, x0, x1, z0, z1); }
    if (d && d !== a && d !== b && d !== c && d.hasBridges) { const s = bridgeSolids(d); if (s) gather(s, x0, x1, z0, z1); }
    return count;
  };
  // After a vehicle has moved. Returns the speed of the hardest hit (m/s into the rail), 0 for none.
  function collide(v, dt) {
    const p = v.pos, u = v.vel, speed = Math.hypot(u.x, u.z);
    // where it stood after the last step; after a respawn or a switch, where this step began
    let ox = v._railX, oz = v._railZ, oy = v._railY;
    const gone = Math.hypot(p.x - ox, p.z - oz);
    if (!(gone < Math.max(8, speed * dt * 1.5)) || (speed < 5 && gone > 1)) { ox = p.x - u.x * dt; oz = p.z - u.z * dt; oy = p.y - u.y * dt; }
    v._railX = p.x; v._railZ = p.z; v._railY = p.y;
    const h = v.half || CAR_HALF, air = v.air, front = h.front, back = h.back;
    hx = air ? Math.min(h.x, air.buildingR ?? 2.6) : h.x;
    const R = Math.hypot(hx, Math.max(front, -back)) + .3;
    if (!near(Math.min(p.x, ox) - R, Math.max(p.x, ox) + R, Math.min(p.z, oz) - R, Math.max(p.z, oz) + R)) return 0;
    const q = v.quat, yx = 2 * (q.x * q.z + q.w * q.y), yz = 1 - 2 * (q.x * q.x + q.y * q.y), l = Math.hypot(yx, yz) || 1;
    fx = yx / l; fz = yz / l; hz = (front - back) / 2;
    const mid = (front + back) / 2, rightY = 2 * (q.x * q.y + q.w * q.z), forwardY = 2 * (q.y * q.z - q.w * q.x);
    const reach = v.wheelReach?.() ?? air?.gearH ?? 1.6;
    // at rest the springs carry it a hand lower than its wheels can reach
    const lo = Math.min(p.y, oy) - reach + (v.grounded ? .2 : 0) - Math.abs(rightY) * hx + Math.min(forwardY * back, forwardY * front), hi = Math.max(p.y, oy) + HEAD;
    cx = ox + fx * mid; cz = oz + fz * mid;
    let hit = 0, scraped = false;
    for (let pass = 0; ; pass++) {
      mx = p.x - ox; mz = p.z - oz; touch.t = 2;
      for (let k = 0; k < count; k++) if (part(owner[k], found[k], lo, hi, p.y, true, p.x, p.z)) sweep(touch);
      if (touch.t > 1) break;
      if (pass === 5) { p.x = ox; p.z = oz; break; }           // wedged between two solids: stay where it was
      const { nx, nz, want } = touch, short = want - ((cx + mx - touch.x) * nx + (cz + mz - touch.z) * nz), vn = u.x * nx + u.z * nz;
      if (vn < 0) {
        if (v.recordImpact && -vn > hit) impact(v, nx, nz, mid, -vn);
        hit = Math.max(hit, -vn);
        const stop = -vn + Math.min(BOUNCE, -vn * .15);
        u.x += nx * stop; u.z += nz * stop;
        if (!scraped) { u.x *= .985; u.z *= .985; scraped = true; }
      }
      p.x += nx * short; p.z += nz * short;
    }
    for (let k = 0; k < count; k++) owner[k] = null;
    v._railX = p.x; v._railZ = p.z;
    if (hit) v.hit = Math.max(v.hit || 0, hit * .5);
    return hit;
  }
  // the corner (or the face's middle) that touches
  function impact(v, nx, nz, mid, speed) {
    const r = fz * nx - fx * nz, f = fx * nx + fz * nz, sx = Math.abs(r) < 1e-6 ? 0 : -Math.sign(r) * hx, sz = mid + (Math.abs(f) < 1e-6 ? 0 : -Math.sign(f) * hz);
    v.recordImpact(v.pos.x + fz * sx + fx * sz, Math.min(v.pos.y, touch.top), v.pos.z - fx * sx + fz * sz, nx, 0, nz, speed, 'barrier');
  }
  // Does a rail, truss member or pier stand within r of (x, z), for something standing at height y? (places to respawn)
  function solidNear(x, z, r, y) {
    near(x - r, x + r, z - r, z + r);
    let hit = false;
    for (let k = 0; k < count && !hit; k++) if (part(owner[k], found[k], y, y + 2.5, y + .5, false, x, z)) {
      const dx = x - box.x, dz = z - box.z, a = Math.max(0, Math.abs(dx * box.tx + dz * box.tz) - box.len), b = Math.max(0, Math.abs(dx * box.tz - dz * box.tx) - box.w);
      hit = Math.hypot(a, b) < r;
    }
    for (let k = 0; k < count; k++) owner[k] = null;
    return hit;
  }
  return { collide, solidNear };
}
