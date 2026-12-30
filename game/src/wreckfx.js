// What a wreck (wreck.js) throws up: spray, foam, sparks, dust, fire and smoke, all from the pools the game already has
// (effects.js puffs / chips / marks, drivingfx.js sparks). Everything is sized by what hit and how hard. No physics.
import * as THREE from 'three';
import { SURF, SPRAY, FOAM, SOOT, FIRE } from './effects.js';
import { PUFF_A, DROP } from './fxpool.js';

const SPARK = new THREE.Color('#ffb657'), STEAM = [.82, .86, .9], TAU = Math.PI * 2, rnd = Math.random, spread = k => (rnd() - .5) * 2 * k;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), _p = new THREE.Vector3(), _v = new THREE.Vector3();
const O = {}, C = {};

export function createWreckFx({ effects, driving, boom = null }) {
  const owed = { foam: 0, dust: 0, spark: 0, bubble: 0 }; let scar = { has: false }, wreck = null, wet = 0;
  const share = () => clamp(effects.caps.puffs / 900, .35, 1) * (1 - .8 * clamp((effects.puffs.n / effects.puffs.cap - .75) * 4, 0, 1));
  function puff(x, y, z, vx, vy, vz, size, grow, life, alpha, c, { ground = y - 1, drag = 1.2, lift = .3, kind = rnd() < .5 ? PUFF_A : PUFF_A + 1, wait = 0, tone = 1 } = {}) {
    Object.assign(O, { x, y, z, vx, vy, vz, size, grow, life, alpha, r: c[0] * tone, g: c[1] * tone, b: c[2] * tone, ground, drag, lift, kind, rot: rnd() * TAU, spin: spread(.35), birth: wait ? effects.time + wait : undefined });
    effects.puffs.spawn(O, effects.time);
  }
  // water: a crown thrown out, a column straight up behind it, mist that hangs, rings that run out
  function splash(e, k, heavy) {
    const wide = Math.sqrt(e.area), hard = e.down + e.speed * .12, up = clamp(hard * .6, 4, 13 + 7 * Math.sqrt(wide)) * (.75 + .25 * heavy), y = e.y, n = Math.round(clamp(14 + wide * hard * .9, 18, 130) * k), big = Math.min(.8, .22 + .13 * wide * clamp(hard / 20, .5, 1.6));
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, tall = i % 3 === 0, out = (tall ? .12 : .5) * up * (.5 + rnd()), rise = up * (tall ? .75 + rnd() * .5 : .35 + rnd() * .5);
      puff(e.x + Math.cos(a) * wide * .4 * rnd(), y + .1, e.z + Math.sin(a) * wide * .4 * rnd(), e.vx * .18 + Math.cos(a) * out, rise, e.vz * .18 + Math.sin(a) * out, big * (.5 + rnd()), .5 + big, 1 + rise / 7, .85, SPRAY, { ground: y, drag: .35, lift: -13, kind: DROP, tone: .9 + rnd() * .12 });
    }
    for (let i = 0; i < n * .5; i++) {
      const a = rnd() * TAU, s = (.9 + .8 * wide) * (.6 + rnd() * .7) * (.7 + .3 * heavy), rise = up * (.25 + .5 * rnd());
      puff(e.x + Math.cos(a) * wide * .5, y + .3, e.z + Math.sin(a) * wide * .5, e.vx * .12 + Math.cos(a) * up * .18, rise, e.vz * .12 + Math.sin(a) * up * .18, s, s * 1.2, 1.5 + rnd() * 1.6, .72, FOAM, { ground: y, drag: 1.3, lift: -2.2 });
    }
    for (let i = 0; i < 3; i++) effects.ring(e.x, y, e.z, wide * (.8 + i * .5), wide * 1.6 + hard * .12 + i, 1.6 + i * .5, .55);
  }
  const colourOf = surf => SURF[surf]?.dust || SURF[surf]?.smoke || SURF[0].dust;
  function chips(x, y, z, vx, vz, surf, n, size, up) {
    const S = SURF[surf], cols = (surf === 0 ? SURF[1] : S)?.chips || SURF[1].chips; if (S?.smoke) n *= .3;
    for (let i = 0; i < n; i++) { const c = cols[rnd() * cols.length | 0], a = rnd() * TAU, o = up * .5 * rnd(); Object.assign(C, { x: x + spread(.5), y: y + .1, z: z + spread(.5), ground: y, vx: vx * .3 * rnd() + Math.cos(a) * o, vy: up * (.3 + rnd()), vz: vz * .3 * rnd() + Math.sin(a) * o, size: size * (.25 + .5 * rnd()), flat: .6, life: 1.4 + rnd(), ax: rnd() * TAU, ay: rnd() * TAU, wx: spread(14), wy: spread(14), drag: .5, r: c[0], g: c[1], b: c[2] }); effects.chips.spawn(C, effects.time); }
  }
  function dust(x, y, z, vx, vz, surf, size, alpha) {
    const c = colourOf(surf); puff(x + spread(size * .3), y + size * .2, z + spread(size * .3), vx * .3 + spread(1.5), .5 + rnd() * 1.6, vz * .3 + spread(1.5), size, size * .9, 1.8 + rnd() * 1.6, alpha, c, { ground: y, drag: 1, lift: .12, tone: .85 + rnd() * .2 });
  }
  function sparks(x, y, z, vx, vz, n) { if (!driving) return; _p.set(x, y + .08, z); _v.set(vx * 2.5, 6, vz * 2.5); for (let i = 0; i < n; i++) driving.emit(_p, _v, SPARK, .05 + rnd() * .05, .2 + rnd() * .4, 12, 6 + Math.hypot(vx, vz) * .06); }
  function event(e, w, k) {
    const heavy = Math.cbrt(w.spec.mass / 9000);
    if (e.type === 'splash') splash(e, k, heavy);
    else if (e.type === 'thud') {
      const s = clamp(e.down / 25, .15, 1.6) * heavy, n = Math.round(9 * s * k) + 1; for (let i = 0; i < n; i++) dust(e.x, e.y, e.z, e.vx + spread(12 * s), e.vz + spread(12 * s), e.surf, (1 + 1.6 * s) * (.7 + rnd() * .6), .5);
      chips(e.x, e.y, e.z, e.vx, e.vz, e.surf, 12 * s * k, .12 + .12 * s, 5 + 9 * s); if (!e.tree) sparks(e.x, e.y, e.z, e.vx, e.vz, 6 * s);
    } else if (e.type === 'break') {
      const s = clamp(e.knock / 20, .4, 1.6); sparks(e.x, e.y, e.z, e.body.vel.x, e.body.vel.z, 10 * s);
      for (let i = 0; i < 10 * s; i++) { const a = rnd() * TAU, v = e.body.vel, g = .12 + rnd() * .5; Object.assign(C, { x: e.x + spread(.8), y: e.y + spread(.4), z: e.z + spread(.8), ground: Math.max(e.body.floorY, -1e4), vx: v.x * .7 + Math.cos(a) * 5, vy: Math.max(0, v.y) + 3 + rnd() * 7, vz: v.z * .7 + Math.sin(a) * 5, size: (.05 + rnd() * .13) * heavy, flat: .25, life: 2 + rnd(), ax: rnd() * TAU, ay: rnd() * TAU, wx: spread(18), wy: spread(18), drag: .3, r: g, g, b: g * 1.04 }); effects.chips.spawn(C, effects.time); }
    } else if (e.type === 'fire') {
      if (e.body === w.body && e.size > .35) boom?.(_p.set(e.x, Math.max(e.y, e.body.floorY + 1), e.z), e.size * heavy);
      for (let i = 0; i < 14 * k; i++) { const a = rnd() * TAU, s = (1 + 2 * rnd()) * heavy; puff(e.x + Math.cos(a) * s, e.y + rnd() * 1.5, e.z + Math.sin(a) * s, e.body.vel.x * .35 + Math.cos(a) * 4, 3 + rnd() * 7, e.body.vel.z * .35 + Math.sin(a) * 4, s, s * 1.8, .5 + rnd() * .6, .9, FIRE, { ground: e.body.floorY, lift: 2 }); }
    } else if (e.type === 'steam') for (let i = 0; i < 12 * k; i++) puff(e.x + spread(2), e.y + .5, e.z + spread(2), spread(2), 2 + rnd() * 3, spread(2), 1.2, 2.2, 1.6 + rnd(), .55, STEAM, { lift: 1.2 });
  }
  return {
    // once a frame after the physics; near: 0..1, how much of it this far from the camera
    update(dt, w, near = 1) {
      if (w !== wreck) { wreck = w; scar = { has: false }; wet = 0; owed.foam = owed.dust = owed.spark = owed.bubble = 0; }
      if (!w || !(dt > 0)) { if (w) w.events.length = 0; return; }
      const k = share() * near, W = w.world, heavy = Math.cbrt(w.spec.mass / 9000);
      if (k > .02) for (const e of w.events) event(e, w, k); w.events.length = 0; if (k <= .02) return;
      // ploughing through the water: spray off both sides, a trail of foam
      for (const f of w.wakes) {
        const wide = Math.sqrt(f.area), q = clamp(f.speed / 30, .05, 1.6);
        for (owed.foam += dt * 60 * q * Math.min(2.2, wide * .5) * k; owed.foam >= 1; owed.foam--) {
          const s = rnd() < .5 ? 1 : -1, sx = -f.vz / f.speed * s, sz = f.vx / f.speed * s, o = f.speed * (.1 + .16 * rnd()), up = f.speed * (.08 + .19 * rnd()) * (.8 + .2 * heavy);
          puff(f.x + sx * wide * .4, f.y + .1, f.z + sz * wide * .4, f.vx * .35 + sx * o, up, f.vz * .35 + sz * o, Math.min(.8, .2 + .13 * wide * q), .8, .7 + up / 7, .8, SPRAY, { ground: f.y, drag: .5, lift: -13, kind: DROP });
          if (rnd() < .6) puff(f.x + sx * wide * .5, f.y + .2, f.z + sz * wide * .5, f.vx * .25 + sx * o * .6, 1 + up * .7, f.vz * .25 + sz * o * .6, (.7 + .5 * wide * q) * (.6 + .4 * heavy), 1.6, 1.1 + rnd(), .6, FOAM, { ground: f.y, lift: -1 });
          if (rnd() < .3) effects.ring(f.x + spread(wide * .4), f.y, f.z + spread(wide * .4), .5 * wide, .9 * wide, 2.4 + rnd() * 1.2, .4 * clamp(q * 2, .3, 1));
        }
      }
      // sliding: sparks on hard ground, earth and dust elsewhere, and a scar along the way
      for (const s of w.scrapes) {
        const hard = s.surf === 3 || s.surf === 6 || s.surf === 7, q = clamp(s.speed / 40, .05, 1.5) / Math.max(1, w.scrapes.length * .5);
        for (owed.spark += dt * (hard ? 190 : 26) * q; owed.spark >= 1; owed.spark--) sparks(s.x, s.y, s.z, s.vx, s.vz, 1);
        for (owed.dust += dt * (hard ? 14 : 90) * q * k; owed.dust >= 1; owed.dust--) { dust(s.x, s.y, s.z, s.vx, s.vz, s.surf, (.9 + 1.5 * q + .7 * rnd()) * heavy, hard ? .25 : .62); if (!hard && rnd() < .6) chips(s.x, s.y, s.z, s.vx, s.vz, s.surf, 1.6, .16, 3 + s.speed * .09); }
      }
      const b = w.body, main = w.scrapes.find(s => s.body === b);
      if (main && effects.marksBuf) { const hard = main.surf === 3 || main.surf === 6 || main.surf === 7, c = hard ? [.012, .012, .012] : SURF[main.surf]?.rut || SURF[0].rut, y = W.heightAt(b.pos.x, b.pos.z, b.pos.y); effects.marksBuf.add(scar, b.pos.x, y + .05, b.pos.z, w.spec.hull.w * (hard ? .5 : .9), hard ? .5 : .85, c[0], c[1], c[2], effects.time, hard ? 0 : 1, .5, Math.max(4, main.speed * dt * 3 + 1)); } else scar.has = false;
      for (const o of w.bodies) {
        if (o.burning) {
          const size = clamp(o.size * .16, .5, 2.6), age = clamp(w.time / 3, .5, 1); o.owed = (o.owed || 0) + dt * (o === b ? 26 : 11) * k;
          for (; o.owed >= 1; o.owed--) { const x = o.pos.x + spread(size), z = o.pos.z + spread(size), v = o.vel; puff(x, o.pos.y + .3, z, v.x * .35 + spread(.8), 2 + rnd() * 2.5, v.z * .35 + spread(.8), size * (.6 + rnd() * .5), size * .8, .45 + rnd() * .4, .85, FIRE, { ground: o.pos.y - 2, lift: 3 }); if (rnd() < .6) puff(x, o.pos.y + size * 1.4, z, v.x * .25 + spread(.7), 3 + rnd() * 2, v.z * .25 + spread(.7), size * 1.1, size * 1.7, (2.4 + rnd() * 1.6) * age, .6, SOOT, { ground: o.pos.y - 2, lift: 1, drag: .8 }); }
        }
        // gone under: air comes up for a while
        const wl = o.wet > .8 ? W.waterLevelAt(o.pos.x, o.pos.z) : -Infinity;
        if (wl > o.pos.y) { o.down = (o.down || 0) + dt; owed.bubble += dt * 9 * k * clamp(1.4 - o.down / 6, .1, 1) * (o === b ? 1 : .3); for (; owed.bubble >= 1; owed.bubble--) { const r = o.size * .18, x = o.pos.x + spread(r), z = o.pos.z + spread(r); effects.ring(x, wl, z, .3 + rnd() * .5, .8 + rnd(), 1 + rnd() * .8, .5); if (rnd() < .5) puff(x, wl + .05, z, 0, 1 + rnd(), 0, .25, .5, .6, .5, FOAM, { ground: wl, lift: -3 }); } }
      }
    },
  };
}
