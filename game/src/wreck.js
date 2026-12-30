// A crashed aircraft as rigid bodies (jet.js, heli.js; mp/remotes.js for the others' broken parts). Pure physics: no
// drawing, world queries only, runs in Node (tools/wreck_test.mjs). Weight, places of contact and parts: wreckspecs.js.
//   * Every force acts where it arises (wing tip, nose, belly, a strip of wing in the water), so digging in, flipping,
//     cartwheels and pole-vaults follow by themselves.
//   * A contact only takes energy: it stops the point (no rebound) and rubs, never more than would stop the slide.
//   * A part breaks off when a contact would have to stop it faster than it holds; the body keeps the rest of its speed
//     and the part flies on as a body of its own. A very hard stop of the body tears off what is still on it.
//   * Water: buoyancy, drag by depth and speed, and on a flat surface pressure square to it, which is the lift that makes
//     a flat belly skip and the wall a steep one hits. The hull floods and goes down, the damaged end first.
import * as THREE from 'three';
import { wreckSpec } from './wreckspecs.js';
import { solidTopAt } from './roofs.js';

export const WRECK_TIME = 7;                      // s from the crash to the respawn (R: at once)
const WATER = 500, AIR = .6;                      // half the density
const TAU = .05;                                  // s over which a steady force counts like a knock
const RUB = [.55, .8, .55, .46, .6, .5, .46, .5], SOFT = [1, 1, .8, 0, .6, 1, 0, .2], PLOUGH = [1, 1, .9, .45, .8, 1, .45, .6];   // per surface: rubbing, digging in, more of it with speed
const V3 = THREE.Vector3, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const _r = new V3(), _v = new V3(), _w = new V3(), _j = new V3(), _n = new V3(), _t = new V3(), _a = new V3(), _b = new V3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const AXES = [new V3(1, 0, 0), new V3(0, 1, 0), new V3(0, 0, 1)];

class Body {
  constructor(mass, box) {
    this.pos = new V3(); this.quat = new THREE.Quaternion(); this.vel = new V3(); this.ang = new V3();
    this.prevPos = new V3(); this.prevQuat = new THREE.Quaternion(); this.renderPos = new V3(); this.renderQuat = new THREE.Quaternion();
    const [w, h, l] = box, k = mass / 12;
    this.mass = mass; this.I = new V3(k * (h * h + l * l), k * (w * w + l * l), k * (w * w + h * h));
    this.pts = []; this.floats = []; this.grounded = false; this.wet = 0; this.under = false; this.burning = false; this.burnt = false; this.rest = 0; this.asleep = false;
    this.part = 0; this.size = Math.max(w, h, l); this.floorY = -Infinity;
  }
  save() { this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); }
  interpolate(a) { this.renderPos.lerpVectors(this.prevPos, this.pos, a); this.renderQuat.slerpQuaternions(this.prevQuat, this.quat, a); }
  // I⁻¹·v (world)
  unspin(v) { _qi.copy(this.quat).conjugate(); v.applyQuaternion(_qi); v.x /= this.I.x; v.y /= this.I.y; v.z /= this.I.z; return v.applyQuaternion(this.quat); }
  at(r, out) { return out.crossVectors(this.ang, r).add(this.vel); }
  // how easily the point r moves along n (1 / effective mass)
  give(r, n) { _a.crossVectors(r, n); _b.copy(_a); this.unspin(_b); return 1 / this.mass + _a.dot(_b); }
  push(r, n, j) { this.vel.addScaledVector(n, j / this.mass); _a.crossVectors(r, n).multiplyScalar(j); this.ang.add(this.unspin(_a)); }
  energy(g) {
    _qi.copy(this.quat).conjugate(); _a.copy(this.ang).applyQuaternion(_qi);
    return .5 * this.mass * this.vel.lengthSq() + .5 * (this.I.x * _a.x ** 2 + this.I.y * _a.y ** 2 + this.I.z * _a.z ** 2) + this.mass * g * this.pos.y;
  }
  kinetic() { return this.energy(0); }
  // the same turning momentum in the new attitude, never with more energy
  turn(dt) {
    const w = this.ang.length(); if (w < 1e-7) return;
    _qi.copy(this.quat).conjugate(); _a.copy(this.ang).applyQuaternion(_qi); const I = this.I, before = I.x * _a.x ** 2 + I.y * _a.y ** 2 + I.z * _a.z ** 2;
    _a.x *= I.x; _a.y *= I.y; _a.z *= I.z; _a.applyQuaternion(this.quat);
    _q.setFromAxisAngle(_b.copy(this.ang).divideScalar(w), w * dt); this.quat.premultiply(_q).normalize();
    this.ang.copy(this.unspin(_a));
    _qi.copy(this.quat).conjugate(); _a.copy(this.ang).applyQuaternion(_qi); const after = I.x * _a.x ** 2 + I.y * _a.y ** 2 + I.z * _a.z ** 2;
    if (after > before) this.ang.multiplyScalar(Math.sqrt(before / after));
  }
}

// a piece of the aircraft in the water or the air: centre, half its box, m³ that can hold it up
const piece = (x, y, z, hx, hy, hz, volume, part, blunt = 1) => ({ x, y, z, h: Math.max(hy, .12), front: 4 * hx * hy * blunt, side: 4 * hy * hz, plan: 4 * hx * hz, volume, part, flood: 0, rate: .1, in: false, wing: false, side0: 0 });

export class Wreck {
  // from: { pos, quat, vel, ang } taken over as they are (the vehicle's own vectors: it moves with the body)
  constructor({ type, world, from, gravity = 12, seed = 1, reason = 'impact', shadow = false }) {
    this.type = type; this.spec = wreckSpec(type); this.world = world; this.g = gravity; this.seed = seed >>> 0 || 1; this.reason = reason; this.shadow = shadow;
    this.time = 0; this.hit = 0; this.pieces = []; this.events = []; this.scrapes = []; this.wakes = []; this.trees = new Set(); this.lost = 0;
    const S = this.spec, H = S.hull, b = this.body = new Body(S.mass, S.box);
    b.pos = from.pos; b.quat = from.quat; b.vel = from.vel; b.ang = from.ang; b.save();
    for (let i = 0; i < 4; i++) {
      const z = H.front + (H.back - H.front) * i / 3;
      for (const s of [1, -1]) b.pts.push({ x: s * H.w * .75, y: H.y - H.h, z, part: 0, hold: Infinity });
      b.pts.push({ x: 0, y: H.y + H.h * 1.15, z, part: 0, hold: Infinity });
      if (i % 3 === 0) b.pts.push({ x: H.w, y: H.y, z, part: 0, hold: Infinity }, { x: -H.w, y: H.y, z, part: 0, hold: Infinity });
    }
    const V = 1.5 * S.mass / 1000, L = (H.front - H.back) / 3;
    for (let i = 0; i < 3; i++) { const e = piece(0, H.y, H.front - L * (i + .5), H.w, H.h, L / 2, V * .68 / 3, 0, i ? .15 : .7); e.rate = [.2, .11, .13][i]; e.plan *= [1.35, 1, .5][i]; b.floats.push(e); }
    S.parts.forEach((p, i) => {
      for (const [x, y, z] of p.pts) b.pts.push({ x, y, z, part: i + 1, hold: p.hold, dig: p.name.startsWith('wing') ? .8 : 0 });
      const [x, y, z] = p.c, [hx, hy, hz] = p.half, wing = p.name.startsWith('wing');
      if (wing) for (const k of [-.5, .5]) { const e = piece(x + k * hx * p.side, y, z, hx / 2, hy, hz, V * .06, i + 1, 1); e.wing = true; e.rate = .16; b.floats.push(e); }
      else { const e = piece(x, y, z, hx, hy, hz, V * p.share * .7, i + 1, p.name === 'nose' ? .25 : p.name === 'tail' ? .3 : .8); e.rate = .22; e.plan *= p.name === 'tail' ? .22 : p.name === 'gear' || p.name === 'skids' ? .12 : p.name === 'rotor' ? .15 : p.name === 'nose' ? 2.2 : 1; if (p.name === 'gear' || p.name === 'skids') e.front *= .5; b.floats.push(e); }
    });
    this.left = S.parts.map(() => true);
    if (reason === 'shot') this.ignite(b, 1);
  }
  random() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  has(i) { return this.left[i - 1]; }
  get bodies() { return [this.body, ...this.pieces]; }
  energy() { let e = this.lost; for (const b of this.bodies) e += b.energy(this.g); return e; }
  get settled() { return this.body.asleep && this.pieces.every(p => p.asleep); }
  save() { for (const p of this.pieces) p.save(); }
  interpolate(a) { for (const p of this.pieces) p.interpolate(a); }
  emit(type, x, y, z, more) { if (this.events.length < 40) this.events.push({ type, x, y, z, ...more }); }

  step(dt) {
    this.time += dt; this.hit = 0; this.scrapes.length = this.wakes.length = 0;
    this.one(this.body, dt);
    for (const p of [...this.pieces]) this.one(p, dt);
  }
  one(b, dt) {
    if (b.asleep) return;
    const n = clamp(Math.ceil(Math.max(b.vel.length(), b.ang.length() * b.size * .5) * dt / .6), 1, 7), h = dt / n;
    b.grounded = false; b.wet = 0;
    for (let i = 0; i < n; i++) this.sub(b, h);
    b.under = b.floats.length > 0 && b.wet > .9;
    if (b.burning && b.wet > .35) { b.burning = false; this.emit('steam', b.pos.x, b.pos.y, b.pos.z, { body: b }); }
    if (b.burning) b.burnt = true;
    // lying still
    if (b.grounded && b.wet < .05 && b.vel.lengthSq() < .09 && b.ang.lengthSq() < .02) { if ((b.rest += dt) > .3) { b.vel.set(0, 0, 0); b.ang.set(0, 0, 0); b.asleep = true; } } else b.rest = 0;
  }
  sub(b, dt) {
    b.vel.y -= this.g * dt;
    this.fluids(b, dt);
    b.pos.addScaledVector(b.vel, dt); b.turn(dt);
    if (b === this.body) this.trunks(b);
    this.contacts(b, dt);
    if (b.grounded) b.ang.multiplyScalar(Math.exp(-1.6 * dt));               // torn metal does not roll like a barrel
  }

  // air and water on every strip of the body
  fluids(b, dt) {
    const W = this.world; let wet = 0, all = 0;
    b.ang.multiplyScalar(Math.exp(-(b.part ? .5 : .12) * dt));
    const level = W.waterLevelAt(b.pos.x, b.pos.z), near = Number.isFinite(level) && b.pos.y - b.size < level + 1;
    for (let k = 0; k < b.floats.length; k++) {
      const e = b.floats[k]; _r.set(e.x, e.y, e.z).applyQuaternion(b.quat); const y = b.pos.y + _r.y; all += e.volume;
      let s = 0;
      if (near) {
        const x = b.pos.x + _r.x, z = b.pos.z + _r.z, wl = Math.abs(_r.x) + Math.abs(_r.z) > 4 ? W.waterLevelAt(x, z) : level;
        if (wl > y - e.h - .01 && wl > W.heightAt(x, z, y + 1)) s = clamp((wl - (y - e.h)) / (2 * e.h), 0, 1);
        if (s > 0) {
          b.at(_r, _v); const sp = _v.length();
          if (!e.in && sp > 4 && _v.y < -1) this.emit('splash', x, wl, z, { down: -_v.y, speed: sp, area: Math.max(e.front, e.plan * .5), vx: _v.x, vz: _v.z, body: b });
          if (s < .97 && sp > 3 && this.wakes.length < 8) this.wakes.push({ x, y: wl, z, speed: sp, vx: _v.x, vz: _v.z, area: e.plan });
          e.in = true; e.flood = Math.min(1, e.flood + 1.35 * e.rate * s * dt);
          wet += s * e.volume;
          b.push(_r, AXES[1], 1000 * e.volume * s * (1 - .72 * e.flood) * this.g * dt);
        } else if (e.in && y - e.h > wl + .5) e.in = false;
      }
      this.drag(b, e, s, dt); if (b.asleep) return;
    }
    b.wet = Math.max(b.wet, all ? wet / all : 0);
    if (b.wet > .02) b.ang.multiplyScalar(Math.exp(-.7 * b.wet * dt));
  }
  // A flat belly just touching already carries (it planes), a face counts by how much of it is under.
  // pressure square to each face, against the way it moves there: it can only take energy
  drag(b, e, s, dt) {
    const flat = Math.sqrt(s) * WATER, face = s ** 1.5 * WATER, thin = (1 - s) * AIR;
    for (let axis = 0; axis < 3; axis++) {
      b.at(_r, _v); const sp = _v.length(); if (sp < .05) return;
      _n.copy(AXES[axis]).applyQuaternion(b.quat); const vn = _v.dot(_n); if (Math.abs(vn) < 1e-4) continue;
      // wings carry in the air: pressure from a small angle on, but no more than a stalled wing makes
      const area = axis === 0 ? e.side : axis === 1 ? e.plan : e.front, lift = axis === 1 && e.wing ? (Math.abs(vn) < .28 * sp ? 4.5 : 1.3 * sp / Math.abs(vn)) : axis === 2 && !b.part ? .3 : 1;
      const c = area * sp * ((axis === 1 ? vn < 0 ? flat : face : face) + thin * lift); if (c * dt < 1e-6) continue;
      const give = b.give(_r, _n); let j = -c * vn * dt / (1 + c * dt * give);
      if (s > 0 && e.part && !b.part) {                                   // what the water tears off
        const p = this.spec.parts[e.part - 1]; if (Math.abs(c * vn * give) / (1 + c * TAU * give) * TAU > p.hold * 1.15) { b.push(_r, _n, j * .5); this.breakOff(e.part); return; }
      } else if (s > .15 && !b.part) this.strain(Math.abs(c * vn) / b.mass * TAU / (1 + c * TAU / b.mass), true);
      b.push(_r, _n, j);
      if (!b.part && s > 0) this.hit = Math.max(this.hit, Math.abs(j) / b.mass / dt * TAU);
    }
  }

  // the ground under every point, and walls
  contacts(b, dt) {
    const W = this.world, look = b.vel.length() * dt + 1, near = b.wet > .01; let lift = 0;
    const houses = W.buildingsNear && b.pos.y - (b.floorY > -Infinity ? b.floorY : W.heightAt(b.pos.x, b.pos.z, b.pos.y)) < 90 ? this.near(b) : null;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < b.pts.length; i++) {
      const p = b.pts[i]; _r.set(p.x, p.y, p.z).applyQuaternion(b.quat); const x = b.pos.x + _r.x, y = b.pos.y + _r.y, z = b.pos.z + _r.z;
      if (houses?.length) this.walls(b, p, x, y, z, houses, pass);
      let g = W.loadedAt && !W.loadedAt(x, z) ? b.floorY : W.heightAt(x, z, y + look); if (!Number.isFinite(g)) g = b.floorY; if (!pass && g > -Infinity) b.floorY = g;
      const deep = g - y; if (!(deep > 0)) continue;
      const surf = W.surfaceAt ? W.surfaceAt(x, z, y + look) ?? 0 : 0, mud = near && W.waterLevelAt(x, z) > g + .3, soft = mud ? .25 : SOFT[surf] ?? 1;
      if (deep < 3) lift = Math.max(lift, deep - .02);
      this.slope(x, z, g, y + look, _n);
      b.grounded = true;
      if (!this.touch(b, p, _n, (mud ? .3 : RUB[surf] ?? .55) + (p.part ? (p.dig || .35) * soft : 0), soft, x, y, z, surf)) i--;       // broke off: the next point has its place
      if (b.asleep) return;
    }
    if (lift > 0) {                                                        // out of the ground; what that lifts, the speed pays
      const pay = b.mass * this.g * lift, have = b.kinetic(); b.pos.y += lift;
      const k = have > pay ? Math.sqrt(1 - pay / have) : 0; b.vel.multiplyScalar(k); b.ang.multiplyScalar(k);
    }
  }
  slope(x, z, g, y, n) {
    const W = this.world, d = .8, a = W.heightAt(x + d, z, y), b = W.heightAt(x - d, z, y), c = W.heightAt(x, z + d, y), e = W.heightAt(x, z - d, y);
    n.set(clamp((b - a) / (2 * d), -2, 2) || 0, 1, clamp((e - c) / (2 * d), -2, 2) || 0).normalize();
  }
  // one point against something solid with the normal n: stop it, rub it. false: the part it belongs to came off
  touch(b, p, n, rub, soft, x, y, z, surf) {
    b.at(_r, _v); const vn = _v.dot(n); if (vn >= 0) return true;
    _t.copy(_v).addScaledVector(n, -vn); const vt = _t.length(), give = b.give(_r, n), part = p.part && !b.part ? this.spec.parts[p.part - 1] : null;
    // ploughing: loose ground piles up in front of what is pushed through it
    const mu = Math.min(1.5, rub * (1 + (PLOUGH[surf] ?? 1) * vt / 55)), knock = -vn * (1 + .3 * Math.min(1, mu * soft));
    let j = -vn / give, off = false;
    if (part && knock > part.hold) { j *= part.hold / knock; off = true; }
    b.push(_r, n, j);
    if (vt > .02) { _t.divideScalar(vt); b.at(_r, _w); const slide = _w.dot(_t); if (slide > 0) b.push(_r, _t, -Math.min(slide / b.give(_r, _t), mu * j)); }
    if (!b.part) this.hit = Math.max(this.hit, j / b.mass * (1 + (p.part ? 1 : 0)));
    if (vt > 3 && !b.wet && this.scrapes.length < 6) this.scrapes.push({ x, y, z, vx: _v.x, vz: _v.z, speed: vt, surf, press: Math.min(1, j / b.mass), body: b });
    if (-vn > 5 && b.wet < .05) this.emit('thud', x, y, z, { down: -vn, speed: vt, surf, body: b, vx: _v.x, vz: _v.z });
    if (off) { this.breakOff(p.part, -vn); return false; }
    if (!b.part) this.strain(j / b.mass * 1.25 + (p.part ? 0 : -vn * .35), false, x, y, z);
    return true;
  }
  // the whole body stopped by dv m/s: what is still on it is torn off, and fuel burns
  strain(dv, water, x, y, z) {
    if (dv < 9) return; let n = 0;
    for (let i = 0; i < this.left.length && n < 3; i++) if (this.left[i] && dv > this.spec.parts[i].shake * (.85 + .3 * this.random())) { this.breakOff(i + 1, dv); n++; }
    if (!water && dv > 24) this.ignite(this.body, Math.min(1, dv / 60));
  }
  ignite(b, size) {
    if (b.burning || b.wet > .3) return;
    const wl = this.world.waterLevelAt(b.pos.x, b.pos.z); if (wl > this.world.heightAt(b.pos.x, b.pos.z, b.pos.y) + .3 && (this.reason !== 'shot' || b.pos.y < wl + 1)) return;      // over water: no fire
    b.burning = b.burnt = true; this.emit('fire', b.pos.x, b.pos.y, b.pos.z, { body: b, size });
  }
  near(b) {
    if (b.near && Math.hypot(b.pos.x - b.nearX, b.pos.z - b.nearZ) < 12) return b.near;
    b.nearX = b.pos.x; b.nearZ = b.pos.z; const reach = 14 + b.size;
    b.near = [...this.world.buildingsNear(b.pos.x, b.pos.z, 60) || []].filter(h => { if (!h.pts?.length) return false; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of h.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return b.pos.x > x0 - reach && b.pos.x < x1 + reach && b.pos.z > z0 - reach && b.pos.z < z1 + reach; });
    return b.near;
  }
  walls(b, p, x, y, z, houses, pass) {
    for (const h of houses) {
      if (y < h.bottom) continue; let inside = false, best = Infinity, nx = 0, nz = 0;
      for (let i = 0, k = h.pts.length - 1; i < h.pts.length; k = i++) {
        const [x1, z1] = h.pts[k], [x2, z2] = h.pts[i];
        if (((z2 > z) !== (z1 > z)) && (x < (x1 - x2) * (z - z2) / (z1 - z2) + x2)) inside = !inside;
        const ex = x2 - x1, ez = z2 - z1, l = ex * ex + ez * ez || 1, u = clamp(((x - x1) * ex + (z - z1) * ez) / l, 0, 1), dx = x1 + ex * u - x, dz = z1 + ez * u - z, d = Math.hypot(dx, dz);
        if (d < best) { best = d; nx = dx / (d || 1); nz = dz / (d || 1); }
      }
      if (!inside) continue; const top = solidTopAt(h, x, z, this.world) - y; if (!(top > 0) || top < best && top < 1.5) continue;       // on its roof: the ground's turn
      _n.set(nx, 0, nz); if (!pass) { const out = Math.min(best, 1.2); b.pos.x += nx * out; b.pos.z += nz * out; }
      b.grounded = true; if (this.touch(b, p, _n, .4, 0, x, y, z, 6)) return; else return;
    }
  }

  // tree trunks against the fuselage and the wings: the weaker one gives way
  trunks(b) {
    const W = this.world; if (!W.treesNear) return; const S = this.spec, H = S.hull, reach = 6 + S.box[0] * .8;
    if (this.treeClock > this.time - .02 && b.vel.lengthSq() < 900) return; this.treeClock = this.time;
    W.treesNear(b.pos.x, b.pos.z, reach, (tx, tz, tr, h, broad, id) => {
      const key = id ?? tx * 7919 + tz; if (this.trees.has(key) || !(h > 0)) return; const foot = W.terrainAt ? W.terrainAt(tx, tz) : W.heightAt(tx, tz);
      let best = Infinity, which = 0, bx = 0, by = 0, bz = 0;
      const line = (part, x1, y1, z1, x2, y2, z2, thick) => {
        _v.set(x1, y1, z1).applyQuaternion(b.quat).add(b.pos); _w.set(x2, y2, z2).applyQuaternion(b.quat).add(b.pos);
        const ex = _w.x - _v.x, ez = _w.z - _v.z, u = clamp(((tx - _v.x) * ex + (tz - _v.z) * ez) / (ex * ex + ez * ez || 1), 0, 1), x = _v.x + ex * u, y = _v.y + (_w.y - _v.y) * u, z = _v.z + ez * u, d = Math.hypot(x - tx, z - tz) - tr - thick;
        if (d < best && y < foot + h * .9 && y > foot - 1) { best = d; which = part; bx = x; by = y; bz = z; }
      };
      const nose = S.parts.findIndex(p => p.name === 'nose'), front = nose >= 0 && this.left[nose] ? S.parts[nose].pts[0][2] : H.front;
      line(0, 0, H.y, H.back, 0, H.y, front, H.w);
      S.parts.forEach((p, i) => { if (p.name.startsWith('wing') && this.left[i]) line(i + 1, p.side * H.w, p.c[1], p.c[2], ...p.pts[0], p.half[2] * .6); });
      if (best > 0) return; this.trees.add(key);
      _r.set(bx - b.pos.x, by - b.pos.y, bz - b.pos.z); b.at(_r, _v); _v.y = 0; const speed = _v.length(); if (speed < 3) return;
      _n.copy(_v).multiplyScalar(-1 / speed); const part = which ? S.parts[which - 1] : nose >= 0 && this.left[nose] ? S.parts[nose] : null;
      const give = b.give(_r, _n), stop = speed / give, trunk = 32000 * (clamp(tr, .12, .8) / .3) ** 2, holds = part ? part.hold / give : Infinity, j = Math.min(stop, trunk, holds);
      b.push(_r, _n, j); this.hit = Math.max(this.hit, j / b.mass + 6); this.emit('thud', bx, by, bz, { down: speed, speed: 0, surf: 1, body: b, vx: 0, vz: 0, tree: true });
      if (trunk <= holds && j < stop && !this.shadow) W.breakTree?.(id, { dx: b.vel.x, dz: b.vel.z });
      if (holds < Math.min(trunk, stop)) this.breakOff(which || nose + 1, speed);
      else if (!which) this.strain(j / b.mass, false);
    });
  }

  breakOff(i, knock = 0) {
    if (!this.left[i - 1]) return; const p = this.spec.parts[i - 1], b = this.body; this.left[i - 1] = false;
    this.spec.parts.forEach((q, k) => { if (q.on === p.name && this.left[k]) this.breakOff(k + 1, knock); });
    const mass = this.spec.mass * p.share, o = new Body(mass, p.half.map(h => Math.max(.3, 2 * h))); o.part = i; o.name = p.name;
    _r.set(...p.c).applyQuaternion(b.quat); o.pos.copy(b.pos).add(_r); o.quat.copy(b.quat); b.at(_r, o.vel); o.ang.copy(b.ang);
    // the wrench as it lets go: a little of its speed becomes tumbling
    const before = o.kinetic(), spin = Math.min(3.5, o.vel.length() * .045) / Math.sqrt(1 + p.half[0] / 4);
    o.ang.x += (this.random() - .5) * 2 * spin; o.ang.y += (this.random() - .5) * 2 * spin; o.ang.z += (this.random() - .5) * 2 * spin;
    const after = o.kinetic(); if (after > before) { const k = Math.sqrt(before / after); o.vel.multiplyScalar(k); o.ang.multiplyScalar(k); }
    const [hx, hy, hz] = p.half; for (const x of [-.92, .92]) for (const y of [-1, 1]) for (const z of [-.92, .92]) o.pts.push({ x: x * hx, y: y * hy, z: z * hz, part: 0, hold: Infinity });
    const n = hx > 1.5 * hz ? [2, 1] : hz > 1.5 * hx ? [1, 2] : [1, 1];
    for (let a = 0; a < n[0]; a++) for (let c = 0; c < n[1]; c++) { const e = piece(((a + .5) / n[0] * 2 - 1) * hx, 0, ((c + .5) / n[1] * 2 - 1) * hz, hx / n[0], hy, hz / n[1], 1.35 * mass / 1000 / (n[0] * n[1]), 0); e.rate = .16 + .14 * this.random(); o.floats.push(e); }
    o.floorY = b.floorY; o.save(); o.renderPos.copy(o.pos); o.renderQuat.copy(o.quat);
    b.pts = b.pts.filter(q => q.part !== i); b.floats = b.floats.filter(e => e.part !== i);
    const k = (b.mass - mass) / b.mass; b.mass -= mass; b.I.multiplyScalar(k); b.asleep = false;
    for (const e of b.floats) if (!e.part && Math.abs(e.z - p.c[2]) < this.spec.box[2] * .3) e.rate += .16;       // water comes in where it tore
    this.pieces.push(o); this.emit('break', o.pos.x, o.pos.y, o.pos.z, { body: o, name: p.name, knock });
    if (p.fuel && knock > 22 || b.burning && p.fuel) this.ignite(o, .5);
  }
}
