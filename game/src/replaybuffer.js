// The last 20 seconds of the vehicle as drawn: place, turn and size of every part of its model, 30 times a second, in one
// block of memory made once (about 4 MB, never more). It only reads the model; replay.js plays it back.
import * as THREE from 'three';
export const SECONDS = 20, RATE = 30, PARTS = 160;
const F = 10, ABSENT = 0, HIDDEN = 1, SHOWN = 2, UNKNOWN = 3;
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();

export function createReplayBuffer({ seconds = SECONDS, rate = RATE, parts = PARTS } = {}) {
  const N = Math.ceil(seconds * rate) + 1;
  const data = new Float32Array(N * parts * F), seen = new Uint8Array(N * parts), root = new Float64Array(N * 3), at = new Float64Array(N), cut = new Uint8Array(N), wreck = new Uint16Array(N);
  const nodes = [], slot = new Map();
  let mesh = null, first = 0, count = 0, clock = 0, row = 0, unsure = false, full = false, event = null;
  const index = k => (first + k) % N;
  function clear() { nodes.length = 0; slot.clear(); first = count = 0; event = null; full = false; seen.fill(0); }
  const visit = o => { note(o); if (!o.userData.whole) for (const c of o.children) visit(c); };      // (whole: what hangs under it never moves by itself)
  const note = o => {
    let i = slot.get(o);
    if (i === undefined) { if (nodes.length >= parts) { full = true; return; } slot.set(o, i = nodes.length); nodes.push(o); }
    const k = (row * parts + i) * F, p = o.position, q = o.quaternion, s = o.scale;
    data[k] = p.x; data[k + 1] = p.y; data[k + 2] = p.z; data[k + 3] = q.x; data[k + 4] = q.y; data[k + 5] = q.z; data[k + 6] = q.w; data[k + 7] = s.x; data[k + 8] = s.y; data[k + 9] = s.z;
    seen[row * parts + i] = o.visible ? SHOWN : unsure ? UNKNOWN : HIDDEN;
  };
  // the last sample at or before t, counted from the oldest
  function find(t) { let a = 0, b = count - 1; while (a < b) { const m = (a + b + 1) >> 1; if (at[index(m)] <= t) a = m; else b = m - 1; } return a; }
  // sample a and how far to b; no blending over a jump to another place
  const pair = { a: 0, b: 0, f: 0 };
  function between(t) {
    const k = find(t), a = pair.a = index(k), b = pair.b = k + 1 < count && !cut[index(k + 1)] ? index(k + 1) : a;
    pair.f = a === b ? 0 : Math.min(1, Math.max(0, (t - at[a]) / (at[b] - at[a]))); return pair;
  }
  const api = {
    bytes: data.byteLength + seen.byteLength + root.byteLength + at.byteLength + cut.byteLength + wreck.byteLength, clear, nodes,
    get mesh() { return mesh; }, get count() { return count; }, get clock() { return clock; }, get event() { return event; },
    mark(kind) { event = { kind, t: clock }; },
    // once per drawn frame of real play. inside: the view hides parts of the model now, so what is hidden is not known
    record(v, dt, inside = false) {
      clock += dt;
      if (v.mesh !== mesh) { mesh = v.mesh; clear(); }
      if (count && clock - at[index(count - 1)] < 1 / rate - .002) return;
      if (full) clear();                                                 // parts were swapped (Garage) until no room was left: start again
      const p = mesh.position, before = count ? index(count - 1) : -1;
      if (count === N) { first = (first + 1) % N; count--; }
      row = index(count++); unsure = inside; seen.fill(ABSENT, row * parts, (row + 1) * parts);
      at[row] = clock; wreck[row] = v.mode === 'crashed' ? 1 | (mesh.userData.breakup?.burnt || 0) << 1 : 0;      // and which of its parts are burnt (wrecklook.js)
      root[row * 3] = p.x; root[row * 3 + 1] = p.y; root[row * 3 + 2] = p.z;
      cut[row] = before < 0 || Math.hypot(p.x - root[before * 3], p.y - root[before * 3 + 1], p.z - root[before * 3 + 2]) > 8 + 2 * v.vel.length() * (clock - at[before]) ? 1 : 0;
      visit(mesh);
      while (count > 1 && clock - at[first] > seconds + 1 / rate) { first = (first + 1) % N; count--; }
    },
    // the part to show, [from, to]: driven without a jump to another place, with the last crash or jump in it if there was one
    span() {
      if (!count) return null;
      let k = event && event.t >= at[first] ? find(event.t) : count - 1, a = k, b = k;
      while (a > 0 && !cut[index(a)]) a--;
      while (b + 1 < count && !cut[index(b + 1)]) b++;
      return [at[index(a)], at[index(b)]];
    },
    place(t, out) {
      const { a, b, f } = between(t);
      return out.set(root[a * 3] + (root[b * 3] - root[a * 3]) * f, root[a * 3 + 1] + (root[b * 3 + 1] - root[a * 3 + 1]) * f, root[a * 3 + 2] + (root[b * 3 + 2] - root[a * 3 + 2]) * f);
    },
    turn(t, out) { const { a, b, f } = between(t); out.fromArray(data, a * parts * F + 3); return out.slerp(qb.fromArray(data, b * parts * F + 3), f); },
    wrecked(t) { return wreck[between(t).a] > 0; }, burnt(t) { return wreck[between(t).a] >> 1; },
    // puts the model as it was at t. usual(i): is part i shown normally, for what was not known
    pose(t, usual) {
      const { a, b, f } = between(t);
      for (let i = 0; i < nodes.length; i++) {
        const o = nodes[i], was = seen[a * parts + i], A = (a * parts + i) * F, B = seen[b * parts + i] ? (b * parts + i) * F : A;
        o.visible = was === UNKNOWN ? usual(i) : was === SHOWN;
        if (was === ABSENT) continue;
        o.position.set(data[A] + (data[B] - data[A]) * f, data[A + 1] + (data[B + 1] - data[A + 1]) * f, data[A + 2] + (data[B + 2] - data[A + 2]) * f);
        o.scale.set(data[A + 7] + (data[B + 7] - data[A + 7]) * f, data[A + 8] + (data[B + 8] - data[A + 8]) * f, data[A + 9] + (data[B + 9] - data[A + 9]) * f);
        o.quaternion.copy(qa.fromArray(data, A + 3).slerp(qb.fromArray(data, B + 3), f));
      }
      api.place(t, nodes[0].position);
    },
  };
  return api;
}

// Every part exactly as it is now, and back: angles are kept as numbers too, because some parts' angles are the game's own
// state (a turret) and would come back slightly different through the quaternion.
export function keepPose(nodes) {
  const kept = nodes.map(o => ({ o, p: o.position.toArray(), q: o.quaternion.toArray(), s: o.scale.toArray(), r: [o.rotation._x, o.rotation._y, o.rotation._z, o.rotation._order], visible: o.visible }));
  return {
    shown: i => kept[i].visible,
    restore() {
      for (const { o, p, q, s, r, visible } of kept) {
        o.position.fromArray(p); o.quaternion.fromArray(q); o.scale.fromArray(s); o.visible = visible;
        [o.rotation._x, o.rotation._y, o.rotation._z, o.rotation._order] = r;
      }
    },
  };
}

// Was there just a crash, or a landing after a real jump? Asked once per frame; dt = played time
export function createMoments() {
  let vehicle = null, air = 0, wrecked = false, quiet = 0, vx = 0, vz = 0;
  const last = new THREE.Vector3();
  return (v, dt) => {
    const flying = v.kind === 'jet', down = v.mode === 'crashed' || !!v.fallen, moved = last.distanceTo(v.pos) > 8 + 2 * v.vel.length() * dt;
    let found = null; quiet -= dt;
    if (vehicle === v && !moved && dt > 0) {
      const lost = Math.hypot(v.vel.x, v.vel.z) < Math.hypot(vx, vz) ? Math.hypot(v.vel.x - vx, v.vel.z - vz) : 0;
      if (down && !wrecked) found = 'crash';
      else if (!flying && (lost > 7 + 60 * dt || v.hit > 12)) found = 'crash';
      else if (!flying && air > 1 && !v.airTime) found = 'jump';
    }
    air = moved || vehicle !== v || v.glide?.active ? 0 : v.airTime || 0;
    vehicle = v; wrecked = down; vx = v.vel.x; vz = v.vel.z; last.copy(v.pos);
    if (!found || (found === 'crash' && quiet > 0)) return null;
    if (found === 'crash') quiet = 2;
    return found;
  };
}
