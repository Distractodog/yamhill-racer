import { buildFighterModel } from './models/fighter.js';
import { driftAir } from './wind.js';
import { realism } from './realism.js';
import { flapCl, flapCd, flapPitch, flapLimitKmh, FLAP_NAMES } from './flaps.js';
// Jet. Fixed 120 Hz step. Local axes: +z forward (nose), +y up, +x = left wing.
//
// Two modes:
//   * ground: rolls on its three wheels along the ground under them (nose-wheel steering, brakes, rolling drag per
//     surface). ↓ (nose up) past ~230 km/h rotates the nose; once the wings make more lift than the weight it flies.
//     Ground that drops away faster than gravity (a crest, a ramp lip, a bank) also throws it into the air.
//   * air: lift / drag / thrust from airspeed² and angle of attack (stall above ~17°). The stick asks for g's
//     (fly-by-wire, arcade): hands off it trims for steady flight; ↓ asks for up to 8 g. Body rates spool up
//     and coast down; the nose leads the velocity, then lift bends the path (and induced drag bleeds speed).
//     ←/→ roll, A/D rudder; too slow → it can't make the lift it's asked for → STALL, the nose drops.
//     Touch down on the wheels gently (sink < 8 m/s, wings near level, nose not down, < 500 km/h) → ground mode;
//     anything else (or the wing / nose / tail in the ground, trees, buildings, water) is a crash: from there on it is a
//     rigid body that breaks up, slides, floats or sinks (wreck.js), then back to the last safe spot (or the
//     challenge's respawn point) after 7 s, or at once with R.
// World queries only: heightAt / surfaceAt / normalAt / treesNear / buildingsNear / waterLevelAt (+ terrainAt).
import { dressed } from './models/vehiclelook.js';
import * as THREE from 'three';
import { breakTreeClip } from './treebreak.js';
import { speedBrakeDrag } from './speedbrakes.js';
import { Vehicle } from './vehicle.js';
import { wetBraking } from './wetgrip.js';
import { LEDGE, onRoofAt, roofLedge } from './roofs.js';
import { GRACE, findGround, airHeight } from './airrespawn.js';
import { Wreck, WRECK_TIME } from './wreck.js';
import { breakupOf } from './wrecklook.js';

export const JET = {
  gravity: 12,
  thrust: 16,          // m/s² at full throttle (≈ 1.3 × weight)
  throttleRate: 0.6,   // lever travel per second
  liftK: 0.0023,       // lift (m/s²) = liftK × speed² × CL
  cl0: 0.1, clA: 3.5,  // CL at 0 angle of attack, per radian
  stallA: 0.30,        // ≈ 17°
  cd0: 0.028, cdK: 0.1,
  maxG: 8, minG: -2.5,
  rollRate: 2.6,       // rad/s at full stick
  yawRate: 0.5,
  rotateKmh: 230,      // nose can come up from this speed on the ground
  brakes: 9,           // m/s²
  landSink: 8, landKmh: 500, landUp: 0.9,
};
const ROLL = [1.6, 3.5, 1.2, 0.25, 0.8, 0, 0.3, 0.6];      // rolling drag per surface, m/s² (water = crash)
const GEAR_H = 1.6;                                         // centre of mass above the ground on the wheels
const GEAR = [[0, 3.6], [1.4, -0.8], [-1.4, -0.8]];         // nose, left main, right main (x, z)
const BODY = [[0, 0, 6.6], [0, 0.2, -6.2], [4.9, 0.05, -1.6], [-4.9, 0.05, -1.6], [0, 2.6, -5.6]];  // nose, tail, tips, fin
// Airframe geometry. Other aircraft types (vehicletypes.js physics) bring their own; missing keys are the jet's.
// gear: [x, z, drop] steering wheel first (a tail wheel when z < 0), then left / right main; drop = centre above the
// wheel's ground (default gearH). tail: sitting angle of a tail-wheel plane at rest (the tail rises with speed).
// fixedGear: never retracts. airKmh: cap for air starts (placeInAir). wing: tree reach of the wings (m).
// authV: airspeed (m/s) for full control authority. coord: the nose follows a turning flight path (slow planes).
export const FIGHTER_AIRFRAME = {
  gear: GEAR, gearH: GEAR_H, body: BODY, half: { x: 4.9, front: 6.6, back: -6.2 }, wb: 4.4, poseK: 0.8 / 4.4,
  rotMax: 0.22, scrapeZ: -5, treeR: 1.3, treeZ: [-4, 0, 4], wing: 4, authV: 70, tail: 0, fixedGear: false, airKmh: Infinity,
  coord: false,
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const _up = new THREE.Vector3(), _fw = new THREE.Vector3(), _lt = new THREE.Vector3(), _v = new THREE.Vector3(),
  _a = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(),
  _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _X = new THREE.Vector3(1, 0, 0);

// The crash of an aircraft (also heli.js): exactly as it flew, from here on moved by wreck.js.
export function startWreck(v, why) {
  v.mode = 'crashed'; v.crashReason = why; v.crashT = 0; v.grounded = false; v.contacts = 0;
  v.hit = Math.max(v.hit, 6); v.landing = 0; v.throttle = 0; v.stall = false; v.pullUp = false;
  for (const w of v.wheels) { w.contact = false; w.comp = 0; }
  const V = v.vel, seed = 1 + Math.floor(Math.abs(Math.sin(v.pos.x * 12.9898 + v.pos.z * 78.233 + V.x * 3.7 + V.y * 9.1) * 1e6));
  if (v.ang.lengthSq() > 16) v.ang.setLength(4);
  // the few numbers another player's game needs to see the same crash (mp/net.js)
  v.crashNote = { s: seed, r: why, p: v.pos.toArray(), q: v.quat.toArray(), v: V.toArray(), w: v.ang.toArray() };
  v.wreck = new Wreck({ type: v.type, world: v.world, from: v, gravity: v.t.gravity, seed, reason: why });
  v.burning = v.wreck.body.burning;
  v.mesh.userData.wreck(true);
}
export function stepWreck(v, dt) {
  v.crashT += dt; v.throttle = 0;
  const w = v.wreck; w.step(dt);
  v.gear = Math.max(0, v.gear - dt * 7);                                     // the legs give way
  v.grounded = w.body.grounded; v.hit = Math.min(40, w.hit); v.burning = w.body.burning; v.waterDepth = 0;
  Jet.prototype.edgeTurn.call(v);
  v.agl = Math.max(0, v.pos.y - v.world.heightAt(v.pos.x, v.pos.z, v.pos.y));
}

export class Jet extends Vehicle {
  constructor(world, tuning = JET) {
    super(world, 'jet');
    this.name = 'Jet'; this.t = tuning;
    this.speedBrake = 0; this.braking = false; this.flaps = 0; this.flapPos = 0;
    this.mode = 'ground'; this.throttle = 0; this.yaw = 0; this.v = 0; this.rot = 0; this.vy = 0;
    this.alpha = 0; this.bank = 0; this.gLoad = 1; this.stall = false; this.stallT = 0; this.agl = 0;
    this._pitchTrim = 0;
    this.pullUp = false; this.crashT = 0; this.crashReason = null; this.gear = 1; this.respawn = null;
    this.grace = 0; this.graceAir = false; this.lastRespawn = null;   // respawn crash grace (airrespawn.js)
    this._acc = new THREE.Vector3();
    this.mesh = buildJetModel();
    this.cam = { jet: true };
    this.wreck = null; this.plainWreck = false;                      // plainWreck: the simple tumble in one piece
    this.setAirframe(null);
  }

  // the airframe of the current type (vehicletypes.js); null = the jet's own
  setAirframe(physics) {
    const A = this.air = { ...FIGHTER_AIRFRAME, ...(physics || {}) };
    this.wheels = A.gear.map(([x, z, h = A.gearH], i) => ({ x, z, h, front: i === 0, contact: false, surf: 0, comp: 0, contactPoint: new THREE.Vector3(), spin: 0 }));
    this.half = { ...A.half };
    this.sit = A.tail;
    this.cam.chaseDistance = A.chaseDistance; this.cam.chaseHeight = A.chaseHeight;
    this.cam.eye = A.eye;            // cockpit view (main.js): [up, forward] of the pilot's eye; none = the jet's
  }

  // ---------------------------------------------------------------- ground pose from the three wheels
  groundPose(x, z, yaw, rot, y) {
    const W = this.world, A = this.air, s = Math.sin(yaw), c = Math.cos(yaw);
    const pt = ([gx, gz]) => { const px = x + c * gx + s * gz, pz = z - s * gx + c * gz; return [px, W.heightAt(px, pz, y), pz]; };
    const N = pt(A.gear[0]), L = pt(A.gear[1]), R = pt(A.gear[2]);
    // a wheel hanging over a roof's edge rests on it, level, while the centre is over the roof (terrain: unchanged)
    const pts = [N, L, R];
    if (roofLedge(W, pts) && W.heightAt(x, z, y) > pts.top - LEDGE) for (const p of pts.off) p[1] = pts.top;
    const mx = (L[0] + R[0]) / 2, my = (L[1] + R[1]) / 2, mz = (L[2] + R[2]) / 2;
    if (A.tail) _fw.set(mx - N[0], my - N[1], mz - N[2]).normalize();      // tail wheel behind: forward is away from it
    else _fw.set(N[0] - mx, N[1] - my, N[2] - mz).normalize();
    _lt.set(L[0] - R[0], L[1] - R[1], L[2] - R[2]).normalize();
    _up.crossVectors(_fw, _lt).normalize(); _lt.crossVectors(_up, _fw).normalize();
    _m.makeBasis(_lt, _up, _fw); this.quat.setFromRotationMatrix(_m);
    if (A.tail) {
      // tail-wheel plane: nose up by the sitting angle (or the rotation), pivoting on the main wheels
      const r = Math.max(rot, this.sit), gz = A.gear[1][1];
      _q.setFromAxisAngle(_X, -r); this.quat.multiply(_q);
      return my + (A.gearH * Math.cos(r) - gz * Math.sin(r)) * _up.y;
    }
    if (rot) { _q.setFromAxisAngle(_X, -rot); this.quat.multiply(_q); }
    // centre: above the point between the mains and the nose wheel
    const gy = my + (N[1] - my) * A.poseK;
    return gy + A.gearH * _up.y;
  }

  // y: the height the spot was recorded at (a respawn's safe spot), so ground above it (a bridge deck) doesn't count
  reset(x, z, yaw, y) {
    this._pitchTrim = 0;
    this.sit = this.air.tail;
    this.speedBrake = 0; this.braking = false; this.flaps = 0; this.flapPos = 0;
    this.mesh.userData.setSpeedBrake?.(0); this.mesh.userData.setFlaps?.(0);
    this.mode = 'ground'; this.yaw = yaw; this.v = 0; this.rot = 0; this.vy = 0; this.throttle = 0;
    this.crashT = 0; this.crashReason = null; this.stall = false; this.gear = 1; this.wreck = null; this.mesh.userData.wreck(false); this.mesh.userData.breakup?.clear();
    // the ground queries (roofs) go by where the aircraft is: reset where it stands (a vehicle switch, F, a type change)
    // poses it from its height, so a roof under it holds; a new spot is posed from ground level there (airrespawn.js)
    if (this.pos.x !== x || this.pos.z !== z) this.pos.set(x, this.world.terrainAt?.(x, z) ?? 0, z);
    this.vel.set(0, 0, 0);
    this.pos.y = this.groundPose(x, z, yaw, 0, y);
    this.vel.set(0, 0, 0); this.ang.set(0, 0, 0); this.steer = 0; this.burning = false; this._acc.set(0, 0, 0); this.stallT = 0; this.airTime = 0;
    this.afterReset();
  }

  // R / crash: a challenge can give an air respawn (last ring passed, flying); else the last safe ground spot
  resetToSafe() {
    if (this.respawn) { const r = this.respawn(); if (r) { this.respawnInAir(...r); return; } }
    const s = this.safe.length > 40 ? this.safe[this.safe.length - 40] : this.safe[0];
    if (s) this.respawnAt(s);
    else if (this.mode === 'crashed') { const [sx, sz] = this.world.spawn; this.respawnAt([sx, sz, 0]); }
  }
  // respawns (airrespawn.js): on the gear on a level, clear stretch by safe spot [x, z, yaw, y], or in the air with
  // the ground ahead cleared; then GRACE s in which a crash only puts it back
  footing(x, z, yaw, y) {
    this.sit = this.air.tail;
    return findGround(this, x, z, yaw, { yRef: y, pose: (px, pz, pyaw, py) => this.groundPose(px, pz, pyaw, 0, py), body: this.air.body, reach: this.air.half.x });
  }
  respawnAt([x, z, yaw, y]) {
    const g = this.footing(x, z, yaw, y);
    this.reset(g.x, g.z, yaw, g.y);
    this.lastRespawn = { ground: [x, z, yaw, y] }; this.grace = GRACE; this.graceAir = false;
  }
  respawnInAir(x, y, z, yaw, kmh = 450) {
    this.placeInAir(x, airHeight(this.world, x, z, yaw, Math.min(kmh, this.air.airKmh), y), z, yaw, kmh);
    this.lastRespawn = { air: [x, y, z, yaw, kmh] }; this.grace = GRACE; this.graceAir = true;
  }
  // a crash within GRACE s of a respawn: no wreck; back on the gear where it is, or back up in the air
  recover() {
    const sp = this.vel.length(), yaw = sp > 5 ? Math.atan2(this.vel.x, this.vel.z) : this.heading();
    if (this.graceAir) {
      const kmh = Math.max(sp * 3.6, 300);
      this.placeInAir(this.pos.x, airHeight(this.world, this.pos.x, this.pos.z, yaw, Math.min(kmh, this.air.airKmh), this.pos.y), this.pos.z, yaw, kmh);
    } else { const g = this.footing(this.pos.x, this.pos.z, yaw); this.reset(g.x, g.z, yaw); }
  }
  placeInAir(x, y, z, yaw, kmh = 450) {
    kmh = Math.min(kmh, this.air.airKmh);
    this.reset(x, z, yaw);
    this.mode = 'air'; this.gear = 0; this.throttle = 0.7;
    this.pos.y = Math.max(y, this.world.heightAt(x, z) + 40);
    this.quat.setFromAxisAngle(_v.set(0, 1, 0), yaw);
    this.vel.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(kmh / 3.6);
    this.afterReset();
  }
  // F: wings level and nose on the horizon (in the air), or back on the wheels where you are
  flipUpright() {
    this._pitchTrim = 0;
    if (this.mode !== 'air') { this.reset(this.pos.x, this.pos.z, this.heading()); return; }
    const yaw = Math.atan2(this.vel.x, this.vel.z), s = this.vel.length();
    this.quat.setFromAxisAngle(_v.set(0, 1, 0), yaw); this.vel.set(Math.sin(yaw) * s, 0, Math.cos(yaw) * s); this.ang.set(0, 0, 0);
  }

  step(dt, input) {
    // Fast airframes opt into shorter collision samples: at Mach 3 a 120 Hz step covers >8 m.
    // Subdivide only their physics; the existing aircraft retain exactly their original steps.
    if (this.air.maxStepDistance && this.mode !== 'crashed') {
      const steps = Math.ceil(this.vel.length() * dt / this.air.maxStepDistance);
      if (steps > 1) {
        for (let i = 0; i < steps; i++) this.step(dt / steps, input);
        return;
      }
    }
    const J = input.jet || { thr: 0, pitch: 0, roll: 0, yaw: 0 };
    this._prevVel.copy(this.vel);
    this.throttle = clamp(this.throttle + J.thr * this.t.throttleRate * dt, 0, 1);
    this.hit = 0;
    this.braking = this.mode !== 'crashed' && !!(input.handbrake || J.brake);
    this.speedBrake += clamp((this.braking ? 1 : 0) - this.speedBrake, -dt * 3, dt * 3);
    if (this.flaps && this.speedKmh() > flapLimitKmh(this.t)) { this.flaps = 0; this.say('Flaps retracted: too fast', 2.5); }
    this.flapPos += clamp(this.flaps - this.flapPos, -dt * 2, dt * 2);       // 0 → 2 in about a second
    if (this.grace > 0 && this.mode !== 'crashed') this.grace -= dt;
    if (this.mode === 'crashed') {
      if (this.wreck) stepWreck(this, dt); else this.stepWreck(dt);
      if (this.crashT > (this.wreck ? WRECK_TIME : 4.5)) this.resetToSafe();
      return;
    }
    if (this.mode === 'ground') this.stepGround(dt, J, input); else this.stepAir(dt, J, input);
    this.trackAccel(dt);
    if (this.air.fixedGear) this.gear = 1;
    else this.gear += ((this.mode === 'ground' || this.agl < 60 ? 1 : 0) - this.gear) * Math.min(1, dt * 1.2);
  }

  stepGround(dt, J, input) {
    const t = this.t, W = this.world, g = t.gravity, A = this.air;
    this.grounded = true; this.airTime = 0; this.contacts = 3; this.agl = 0;
    // surface + water under the wheels
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let worstRoll = 0, wet = false, onRoof = false;
    for (const wh of this.wheels) {
      const px = this.pos.x + c * wh.x + s * wh.z, pz = this.pos.z - s * wh.x + c * wh.z;
      const py = _w.set(wh.x, -wh.h, wh.z).applyQuaternion(this.quat).y + this.pos.y;
      const sc = W.surfaceAt(px, pz, py); wh.surf = sc; wh.contact = true; wh.comp = 0.2;
      if (W.waterLevelAt(px, pz) > W.heightAt(px, pz, py)) wet = true;
      worstRoll = Math.max(worstRoll, ROLL[sc] ?? 1);
      wh.contactPoint.set(px, W.heightAt(px, pz, py), pz);
      if (onRoofAt(W, px, wh.contactPoint.y, pz)) onRoof = true;          // a wheel on a roof (roofs.js)
    }
    this.surface = W.surfaceAt(this.pos.x, this.pos.z, this.pos.y);
    if (wet && Math.abs(this.v) > 2) { this.crash('water'); return; }
    // lift from the wings at the rotation angle (takes weight off the wheels; enough of it = take-off)
    const q = this.v * this.v;
    const cl = t.cl0 + flapCl(t, this.flapPos) + t.clA * (this.rot + 0.035);
    const L = this.v > 0 ? t.liftK * q * cl * (1 - 0.65 * this.speedBrake) : 0;
    const load = Math.max(0, 1 - L / g);
    let a = this.throttle * t.thrust - t.liftK * q * (t.cd0 + t.cdK * cl * cl + 0.012 + flapCd(this.flapPos)) * Math.sign(this.v);
    // Spoilers dump lift, add drag, and let the wheel brakes use more of the aircraft's weight.
    a -= this.speedBrake * speedBrakeDrag(t, Math.abs(this.v), false) * Math.sign(this.v);
    a -= worstRoll * load * Math.sign(this.v) * Math.min(1, Math.abs(this.v));
    if (J.hold) { this.v = 0; a = 0; }                          // race countdown: held on the brakes
    else if (input.handbrake || J.brake) {
      if (Math.abs(this.v) < 1.5 && this.throttle < 0.9) { this.v = 0; a = 0; } else a -= t.brakes * (1 + 0.3 * this.speedBrake) * wetBraking(W, this.surface) * Math.sign(this.v) * Math.min(1, Math.abs(this.v));
    } else if (!this.throttle && Math.abs(this.v) < 0.5) { this.v = 0; a = 0; }
    this.v += a * dt;
    // nose-wheel steering (A/D) + rudder at speed
    this.steer += (J.yaw - this.steer) * Math.min(1, 6 * dt);
    const lock = 0.6 / (1 + Math.abs(this.v) / 12);
    const yawRate = -(this.v * Math.tan(this.steer * lock) / A.wb) * load - this.steer * 0.12 * Math.min(1, Math.abs(this.v) / 60);
    this.yaw += yawRate * dt;
    // rotation: ↓ lifts the nose once fast enough (max ~13°, tail strike)
    const rotKmh = this.v * 3.6;
    if (J.pitch > 0 && rotKmh > t.rotateKmh * (1 - 0.08 * this.flapPos)) this.rot = Math.min(A.rotMax, this.rot + 0.3 * J.pitch * dt);
    else this.rot = Math.max(0, this.rot - 0.25 * dt);
    // tail-wheel plane: the tail comes up between ~30% and ~90% of the rotation speed
    if (A.tail) this.sit = A.tail * clamp(1.5 - Math.abs(rotKmh) / (0.6 * t.rotateKmh), 0, 1);
    // follow the ground
    const nx = this.pos.x + Math.sin(this.yaw) * this.v * dt, nz = this.pos.z + Math.cos(this.yaw) * this.v * dt;
    const ny = this.groundPose(nx, nz, this.yaw, this.rot, this.pos.y);
    const vyNew = (ny - this.pos.y) / dt;
    _fw.set(0, 0, 1).applyQuaternion(this.quat);
    // ground falling away faster than gravity can follow (crest / ramp lip): it's in the air
    // (or a ledge: 2 m down in one step; rolling off a roof's edge, half a metre: falls instead of snapping down)
    if (ny < this.pos.y - (onRoof ? 0.5 : 2) || (vyNew < this.vy - g * dt * 1.2 - 0.05 && this.v > 50)) {
      this.toAir(); this.vel.set(Math.sin(this.yaw) * this.v, this.vy, Math.cos(this.yaw) * this.v); return;
    }
    this.vy = vyNew;
    this.pos.set(nx, ny, nz);
    this.vel.set(Math.sin(this.yaw) * this.v, this.vy, Math.cos(this.yaw) * this.v);
    this.ang.set(0, yawRate, 0);
    for (const wh of this.wheels) wh.spin += this.v * dt / 0.35;
    if (L > g * 1.02 && this.v > 0) { this.toAir(); this.vel.y = Math.max(this.vy, 1); return; }
    // obstacles: trunks along the fuselage, buildings
    const hit = Math.max(this.collideTrees(A.treeR, A.treeZ, 0.2, 0.3), this.collideBuildings(A.buildingR ?? 2.6));
    if (hit > 9) { this.crash('impact'); return; }
    if (hit > 0) { this.v = Math.min(this.v, 2); }
    const rail = W.collideBridges?.(this, dt) || 0;              // scraping along a bridge rail only slows it
    if (rail > 9) { this.crash('impact'); return; }
    if (rail > 0) this.v = this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw);
    this.keepInBounds();
    if (this.v > 3 && this.rot === 0) this.rememberSafe();
    this.slip = 0; this.drifting = false;
  }

  toAir() {
    this._pitchTrim = 0;
    this.mode = 'air'; this.grounded = false; this.contacts = 0; this.airTime = 0; this.stallT = 0;
    this.ang.set(0, 0, 0);
    for (const wh of this.wheels) { wh.contact = false; wh.comp = 0; }
  }

  // the lowest wheel is on a roof and the ground under the centre is far below it (the centre is past the roof's edge):
  // true, and out = the flat way off the edge (from that wheel toward the centre). Terrain ledges: false.
  ledgeAway(out) {
    const W = this.world; let low = Infinity, wx = 0, wz = 0, wy = 0;
    for (const { x, z, h } of this.wheels) {
      _w.set(x, -h, z).applyQuaternion(this.quat).add(this.pos);
      const g = W.heightAt(_w.x, _w.z, _w.y), a = _w.y - g;
      if (a < low) { low = a; wx = _w.x; wz = _w.z; wy = g; }
    }
    const cy = W.heightAt(this.pos.x, this.pos.z, this.pos.y);
    if (cy > wy - LEDGE || !onRoofAt(W, wx, wy, wz) || onRoofAt(W, this.pos.x, cy, this.pos.z)) return false;
    out.set(this.pos.x - wx, 0, this.pos.z - wz);
    const L = Math.hypot(out.x, out.z) || 1; out.x /= L; out.z /= L;
    return true;
  }

  // height of the lowest wheel above ground / water
  wheelsAGL(from = 0) {
    const W = this.world; let low = Infinity;
    for (let i = from; i < this.wheels.length; i++) {
      const { x, z, h } = this.wheels[i];
      _w.set(x, -h, z).applyQuaternion(this.quat).add(this.pos);
      low = Math.min(low, _w.y - Math.max(W.heightAt(_w.x, _w.z, _w.y), W.waterLevelAt(_w.x, _w.z)));
    }
    return low;
  }

  stepAir(dt, J, input) {
    const t = this.t, W = this.world, g = t.gravity, A = this.air;
    this.grounded = false; this.contacts = 0; this.airTime += dt;
    _up.set(0, 1, 0).applyQuaternion(this.quat);
    _fw.set(0, 0, 1).applyQuaternion(this.quat);
    _lt.set(1, 0, 0).applyQuaternion(this.quat);
    const s = this.vel.length(), q = s * s;
    const vF = this.vel.dot(_fw), vU = this.vel.dot(_up), vL = this.vel.dot(_lt);
    const alpha = vF > 1 ? Math.atan2(-vU, vF) : (s > 2 ? 1.2 : 0);
    const beta = Math.atan2(vL, Math.max(Math.abs(vF), 1));
    const bank = Math.atan2(_lt.y, _up.y);
    this.alpha = alpha; this.bank = bank;
    const auth = clamp(s / A.authV, 0.15, 1);

    // ------------------------------------------------ fly-by-wire: stick → g's → wanted angle of attack
    const path = Math.atan2(this.vel.y, Math.hypot(this.vel.x, this.vel.z));
    const base = clamp(Math.cos(path) / Math.max(0.5, Math.abs(Math.cos(bank))), 0, 2) * Math.sign(Math.cos(bank) || 1);
    let nCmd = J.pitch >= 0 ? base + J.pitch * (t.maxG - base) : base + J.pitch * (base - t.minG);
    const clNeed = nCmd * g / (t.liftK * Math.max(q, 100));
    // alpha limiter just below the stall, unless you yank the stick all the way back
    const aMax = J.pitch > 0.9 ? t.stallA + 0.14 : t.stallA - 0.03;
    const brakeDrag = this.speedBrake * speedBrakeDrag(t, s);
    const brakePitch = 0.006 * this.speedBrake * Math.min(1, brakeDrag / 3);
    const cl0 = t.cl0 + flapCl(t, this.flapPos);
    let alphaT = clamp((clNeed - cl0) / t.clA + brakePitch + flapPitch(this.flapPos), -0.3, aMax);
    // stalled: past the stall angle, or too slow to make the lift asked for even at the limit (mushing)
    const clMax0 = cl0 + t.clA * t.stallA;
    this.stall = alpha > t.stallA || (clNeed > clMax0 && nCmd > 0.5 && alpha > aMax - 0.05 && s < Math.sqrt(g / (t.liftK * clMax0)) * 1.05);
    this.stallT = this.stall ? this.stallT + dt : 0;
    if (this.stallT > 0.6) alphaT = Math.min(alphaT, t.stallA - 0.08);           // stalled a while: the nose drops
    _v.copy(this.vel).divideScalar(Math.max(s, 1));
    let pr;
    if (realism.on) {
      // Slow feedback trim supplies the sustained rate needed for a bank/loop, without anticipating the
      // path's acceleration. Otherwise an AoA-only controller perpetually under-pulls in a steady turn.
      // Slow, coordinated airframes bend their path much faster per degree of AoA; use a softer feedback
      // loop to avoid pitch hunting on approach, while leaving their stick rates and g limits intact.
      const alphaError = alphaT - alpha;
      this._pitchTrim = this.stall ? this._pitchTrim * Math.exp(-3 * dt)
        : clamp(this._pitchTrim + alphaError * auth * (A.coord ? 3.5 : 6) * dt, -1.2, 1.2);
      pr = (A.coord ? 3 : 8) * alphaError * auth + this._pitchTrim;
    } else {
      this._pitchTrim = 0;
      _w.crossVectors(_v, _lt); // up square to the flight path: anticipate its pitch rate
      const wPath = s > 5 ? this._acc.dot(_w) / s : 0;
      pr = wPath + 5 * (alphaT - alpha) * auth;
    }
    if (this.stall && this.stallT > 0.3) pr -= 0.3 + Math.max(0, alpha - t.stallA) * 2;
    pr = clamp(pr, -2.5, 2.5);
    let rr = J.roll * t.rollRate * auth;
    if (!J.roll && Math.abs(bank) < 1.2) rr = (realism.on ? clamp(-bank * 0.4, -0.3, 0.3) : clamp(-bank * 0.8, -0.6, 0.6));  // gentle wings-level when you let go
    if (this.stall && this.stallT > 0.4) rr += Math.sin(this.airTime * 7) * 0.4; // wing rock
    let yr = -J.yaw * t.yawRate * auth + (realism.on ? 1 : 3) * beta * Math.min(1, s / 40);
    // slow airframes (coord): the nose also follows the turning flight path itself, so a banked turn doesn't slip
    // (at their turn rates the slip's side force would lift them into a climb)
    if (A.coord && s > 5) yr += _a.crossVectors(_v, this._acc).dot(_up) / s;
    if (realism.on) {
      // Work along body axes, but keep angular momentum in world space. Existing roll-rate tuning also
      // sets response weight: a jumbo/Blackbird spools up more slowly; the stunt plane stays agile.
      // Limit acceleration as well as easing the final approach, including after release or reversal.
      const weight = clamp(Math.sqrt(JET.rollRate / t.rollRate), 0.85, 1.5);
      const rollTime = 0.28 * weight, pitchTime = 0.38 * weight, yawTime = 0.35 * weight;
      const pitchStep = 2.5 / pitchTime * dt, rollStep = t.rollRate / rollTime * dt, yawStep = t.yawRate / yawTime * dt;
      const dp = clamp((-pr - this.ang.dot(_lt)) * (1 - Math.exp(-3 * dt / pitchTime)), -pitchStep, pitchStep);
      const dr = clamp((rr - this.ang.dot(_fw)) * (1 - Math.exp(-3 * dt / rollTime)), -rollStep, rollStep);
      const dy = clamp((yr - this.ang.dot(_up)) * (1 - Math.exp(-3 * dt / yawTime)), -yawStep, yawStep);
      this.ang.addScaledVector(_lt, dp).addScaledVector(_fw, dr).addScaledVector(_up, dy);
    } else {
      _t.set(0, 0, 0).addScaledVector(_lt, -pr).addScaledVector(_fw, rr).addScaledVector(_up, yr);
      this.ang.lerp(_t, Math.min(1, 10 * dt));
    }

    // ------------------------------------------------ forces
    const clMax = cl0 + t.clA * t.stallA;
    let cl = alpha < t.stallA ? Math.max(-0.9, cl0 + t.clA * alpha) : clMax * Math.max(0.35, 1 - (alpha - t.stallA) * 2.5);
    if (vF <= 1) cl = 0;
    let L = clamp(t.liftK * q * cl, t.minG * g * 1.2, t.maxG * g * 1.15);
    const clEff = q > 1 ? L / (t.liftK * q) : cl;
    const cd = t.cd0 + t.cdK * clEff * clEff + this.gear * 0.012 + flapCd(this.flapPos) + (this.stall ? 0.15 : 0) + 0.4 * Math.sin(beta) ** 2;
    const D = t.liftK * q * cd;
    _a.set(0, -g, 0);
    if (s > 0.5) {
      _w.crossVectors(_v, _lt); const wl = _w.length();
      if (wl > 1e-3) _a.addScaledVector(_w, L / wl);
      _a.addScaledVector(_v, -D - brakeDrag);
    }
    _a.addScaledVector(_fw, this.throttle * t.thrust);
    _a.addScaledVector(_lt, -vL * (realism.on ? 0.25 : 0.8));
    this.gLoad = L / g;
    this.vel.addScaledVector(_a, dt);
    this._acc.copy(_a);
    driftAir(this, dt, this.type === 'prop' || this.type === 'stunt' ? 1 : 0.025);
    this.pos.addScaledVector(this.vel, dt);
    this.edgeTurn();
    const am = this.ang.length();
    if (am > 1e-6) { _q.setFromAxisAngle(_v.copy(this.ang).divideScalar(am), am * dt); this.quat.premultiply(_q).normalize(); }
    this.slip = 0; this.drifting = false; this.steer += (J.yaw - this.steer) * Math.min(1, 6 * dt);
    for (const wh of this.wheels) { wh.contact = false; wh.spin *= 1 - dt; }

    // ------------------------------------------------ ground, trees, buildings
    const gh = W.heightAt(this.pos.x, this.pos.z, this.pos.y);
    this.agl = this.pos.y - A.gearH - Math.max(gh, W.waterLevelAt(this.pos.x, this.pos.z));
    const descent = -this.vel.y;
    this.pullUp = this.agl < 200 && descent > 3 && this.agl / descent < 5;
    const low = this.airTime > 0.2 ? this.wheelsAGL() : 1;
    // tail-wheel plane, nose high just off the ground and not sinking: the tail wheel only bumps along
    if (low < 0 && A.tail && this.vel.y > -1 && this.wheelsAGL(1) > 0) { this.pos.y -= low; this.vel.y = Math.max(this.vel.y, 0); }
    else if (low < 0) {
      _up.set(0, 1, 0).applyQuaternion(this.quat); _fw.set(0, 0, 1).applyQuaternion(this.quat);
      const sink = -this.vel.y, kmh = s * 3.6, slide = Math.abs(this.vel.dot(_lt.set(1, 0, 0).applyQuaternion(this.quat)));
      const wet = W.waterLevelAt(this.pos.x, this.pos.z) > W.heightAt(this.pos.x, this.pos.z, this.pos.y);
      const gentle = !wet && _up.y > t.landUp && sink < t.landSink && _fw.y > -0.12 && kmh < t.landKmh && slide < 12 && this.gear > 0.8;
      // a wheel on a roof's edge with the centre past it (roofs.js): a gentle touch that isn't flying into the edge
      // rides the edge and slides off it, no snap down; anything else crashes exactly as on the ground
      if (gentle && this.ledgeAway(_p) && this.vel.x * _p.x + this.vel.z * _p.z > -2) {
        this.pos.y -= low; this.vel.y = Math.max(this.vel.y, 0); this.vel.x += _p.x * 4 * dt; this.vel.z += _p.z * 4 * dt;
      } else {
        if (gentle && !this.ledgeAway(_p)) this.land(sink);
        else this.crash(wet ? 'water' : sink >= t.landSink ? 'hard' : 'impact');
        return;
      }
    }
    let scrape = 0;
    for (const [x, y, z] of A.body) {
      _w.set(x, y, z).applyQuaternion(this.quat).add(this.pos);
      const pen = W.heightAt(_w.x, _w.z, _w.y) - 0.1 - _w.y;
      if (pen > 0) {
        // a tail scrape (nose high on take-off / landing, barely sinking) just bumps; anything else is a crash
        _up.set(0, 1, 0).applyQuaternion(this.quat);
        if (-this.vel.y < 4 && _up.y > 0.8 && z < A.scrapeZ) scrape = Math.max(scrape, pen);
        else { this.crash('impact'); return; }
      }
    }
    if (scrape) { this.pos.y += scrape; if (this.vel.y < 0) this.vel.y = 0; this.hit = Math.max(this.hit, 4); }
    if (this.agl < 45 && this.hitTree()) { this.crash('tree'); return; }
    if (this.agl < 120 && this.collideBuildings(A.buildingR ?? 3.5) > 0) { this.crash('building'); return; }
    if (W.collideBridges?.(this, dt) > 0) { this.crash('building'); return; }
    this.keepInBounds(false);
  }

  // Low flight turns at internal gaps; the outer rectangle uses the sloping boundary.
  // Unloaded tiles still count as map: streaming delays must not cause false turnbacks.
  edgeTurn() {
    const W = this.world, p = this.pos, m = 8;
    this.keepInBounds(false);
    const [ex0, ez0, ex1, ez1] = W.extent;
    const edgeX = clamp(p.x, ex0 + 6, ex1 - 6), edgeZ = clamp(p.z, ez0 + 6, ez1 - 6);
    if (p.x < ex0 || p.x > ex1 || p.z < ez0 || p.z > ez1 || p.y - W.heightAt(edgeX, edgeZ) >= 300) return;
    const mapContains = W.mapContains || ((x, z, r = 0) => {
      const [x0, z0, x1, z1] = W.extent;
      return x >= x0 + r && x <= x1 - r && z >= z0 + r && z <= z1 - r;
    });
    // Low flight still turns at gaps in the tile set; the outer edge uses the cone.
    const contains = (x, z, r) => x < ex0 || x > ex1 || z < ez0 || z > ez1 ||
      mapContains(clamp(x, ex0 + m, ex1 - m), clamp(z, ez0 + m, ez1 - m), r);
    const speed = Math.hypot(this.vel.x, this.vel.z), lead = 30 / (speed || 1);
    if (contains(p.x, p.z, m) && contains(p.x + this.vel.x * lead, p.z + this.vel.z * lead, m)) return;
    let turn = Math.PI;
    if (!contains(p.x, p.z, m)) {
      // Also recover saved/teleported positions already outside the map. Pick the nearest
      // tile interior, then face into it; don't repeatedly flip at a corner.
      const T = W.W?.tile;
      const boxes = T ? W.W.tiles.map(([tx, tz]) => [tx * T - T / 2, tz * T - T / 2, tx * T + T / 2, tz * T + T / 2]) : [W.extent];
      let best = null, d2 = Infinity;
      for (const [x0, z0, x1, z1] of boxes) {
        const x = clamp(p.x, x0 + 40, x1 - 40), z = clamp(p.z, z0 + 40, z1 - 40);
        const d = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (d < d2) { d2 = d; best = [x, z, (x0 + x1) / 2, (z0 + z1) / 2]; }
      }
      if (!best) return;
      p.x = best[0]; p.z = best[1];
      turn = Math.atan2(best[2] - p.x, best[3] - p.z) - Math.atan2(this.vel.x, this.vel.z);
    }
    _q.setFromAxisAngle(_v.set(0, 1, 0), turn);
    this.quat.premultiply(_q); this.vel.applyQuaternion(_q); this._acc.applyQuaternion(_q); this.ang.applyQuaternion(_q);
    this.savePrev(); this.say('Edge of the map: turned back', 2);
  }

  land(sink) {
    _fw.set(0, 0, 1).applyQuaternion(this.quat);
    this.yaw = Math.atan2(_fw.x, _fw.z);
    this.v = Math.max(0, this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw));
    this.mode = 'ground'; this.rot = clamp(Math.asin(clamp(_fw.y, -1, 1)), 0, this.air.rotMax);
    this.pos.y = this.groundPose(this.pos.x, this.pos.z, this.yaw, this.rot, this.pos.y);
    // vertical speed along the ground under the wheels (groundPose leaves its slope in _fw), not 0: a touchdown on a
    // road falling away at speed would otherwise read as a crest and throw it straight back up (stepGround)
    this.vy = this.v * _fw.y / Math.max(0.1, Math.hypot(_fw.x, _fw.z));
    this.landing = Math.min(1, sink / 9); this.stall = false; this.pullUp = false;
  }

  // plainWreck: retains its impact momentum; the rotating body contacts the terrain and rebounds.
  stepWreck(dt) {
    this.crashT += dt; this.throttle = 0;
    this.vel.y -= this.t.gravity * dt;
    this.vel.multiplyScalar(Math.exp(-0.12 * dt));
    this.pos.addScaledVector(this.vel, dt);
    const spin = this.ang.length();
    if (spin > 1e-6) {
      _q.setFromAxisAngle(_v.copy(this.ang).divideScalar(spin), spin * dt);
      this.quat.premultiply(_q).normalize();
    }
    let penetration = -Infinity;
    for (const [x, y, z] of [[0, -0.7, 0], ...this.air.body]) {
      _w.set(x, y, z).applyQuaternion(this.quat).add(this.pos);
      penetration = Math.max(penetration, Math.max(this.world.heightAt(_w.x, _w.z, _w.y), this.world.waterLevelAt(_w.x, _w.z)) - _w.y);
    }
    this.grounded = penetration > 0;
    if (this.grounded) {
      this.pos.y += penetration;
      const impact = Math.max(0, -this.vel.y);
      this.vel.y = impact > 1.5 ? impact * 0.48 : 0;
      this.vel.x *= 0.82; this.vel.z *= 0.82;
      this.ang.multiplyScalar(0.72);
      this.hit = impact;
    }
    this.ang.multiplyScalar(Math.exp(-0.22 * dt));
    this.edgeTurn();
    this.agl = Math.max(0, this.pos.y - this.world.heightAt(this.pos.x, this.pos.z, this.pos.y));
  }

  interpolate(alpha) { super.interpolate(alpha); this.wreck?.interpolate(alpha); }
  savePrev() { super.savePrev(); this.wreck?.save(); }

  crash(why) {
    if (this.mode === 'crashed') return;
    if (this.grace > 0) { this.recover(); return; }      // just respawned: never a wreck (no respawn loop)
    this.speedBrake = 0; this.braking = false;
    if (!this.plainWreck) { startWreck(this, why); return; }
    this.mode = 'crashed'; this.crashReason = why; this.crashT = 0; this.burning = true; this.grounded = false;
    this.hit = Math.max(this.hit, 40); this.landing = 1;
    // Keep position and attitude at impact rather than teleporting to a flat wreck on the ground.
    this.vel.multiplyScalar(0.7);
    this.ang.set(1.8, 0.7, 2.4);
    this.throttle = 0; this.gear = 0;
    this.stall = false; this.pullUp = false;
    this.mesh.userData.wreck(true);
  }

  // tree crowns (like the glider): cones for conifers, a ball-ish crown on broadleaf trees; wings reach 4.9 m
  hitTree() {
    const W = this.world; let hit = false;
    W.treesNear(this.pos.x, this.pos.z, 30, (tx, tz, tr, h, broad, id) => {
      if (hit || h === undefined) return;
      const y = this.pos.y - W.terrainAt(tx, tz);
      if (y > h + 1 || y < 0) return;
      const crown = broad ? (y > h * 0.3 ? h * 0.3 : tr) : h * 0.15 * (1 - y / h) + tr;
      const d = Math.hypot(this.pos.x - tx, this.pos.z - tz);
      if (d < crown + this.air.wing && !breakTreeClip(this, id, d, crown, tr, h, y)) hit = true;
    });
    return hit;
  }

  speedKmh() { return (this.mode === 'ground' ? Math.abs(this.v) : this.vel.length()) * 3.6; }

  // dir +1 = down a notch, -1 = up; true when it changed. Not above the flap speed limit; models without flaps (the ship) ignore it.
  stepFlaps(dir) {
    if (!this.mesh.userData.setFlaps) { this.say('This craft has no flaps', 1.5); return false; }
    const n = clamp(this.flaps + dir, 0, 2);
    if (n === this.flaps) return false;
    if (n > this.flaps && this.speedKmh() > flapLimitKmh(this.t)) { this.say('Too fast for flaps', 2); return false; }
    this.flaps = n; this.say(`Flaps: ${FLAP_NAMES[n]}`, 1.5); return true;
  }

  hudInfo() {
    if (this.mode === 'crashed') return '';
    const thr = `THR ${Math.round(this.throttle * 100)}%${this.braking ? ' · AIR BRAKE' : ''}${this.flaps ? ` · FLAPS ${this.flaps}` : ''}`;
    if (this.mode === 'ground') {
      const hint = this.v * 3.6 > this.t.rotateKmh ? ' · ↓ to lift the nose' : this.throttle < 0.3 && this.v < 3 ? ' · hold W to throttle up' : '';
      return `${thr} · on the ground${hint} · `;
    }
    const vs = this.vel.y;
    const h = `${thr} · ALT ${Math.max(0, Math.round(this.agl))} m · ${vs >= 0 ? '↑' : '↓'}${Math.abs(vs).toFixed(0)} m/s · ${this.gLoad.toFixed(1)} g`;
    return h + ' · ';
  }

  syncMesh(dt) {
    const m = this.mesh, ud = m.userData; m.position.copy(this.renderPos); m.quaternion.copy(this.renderQuat);
    if (this.wreck) breakupOf(this)?.update(this.wreck, dt); else ud.breakup?.rest();
    ud.setGear(this.gear);
    ud.setSpeedBrake?.(this.speedBrake || 0);
    ud.setFlaps?.(this.flapPos || 0);
    if (ud.flame) {
      ud.flame.scale.set(1, 1, 0.3 + this.throttle * 1.4);
      ud.flame.material.opacity = 0.25 + this.throttle * 0.6;
      ud.flame.visible = this.mode !== 'crashed' && this.throttle > 0.02;
    }
    ud.noseWheel.rotation.y = -this.steer * 0.5;
    // control surfaces for show
    const J = this.input?.jet || { pitch: 0, roll: 0, yaw: 0 };
    ud.elevator.rotation.x = -J.pitch * 0.35; ud.rudder.rotation.y = -J.yaw * 0.4;
    ud.aileronL.rotation.x = J.roll * 0.35; ud.aileronR.rotation.x = -J.roll * 0.35;
    ud.animate?.(this, dt);           // propeller types (models/*.js): propeller spin from the throttle, rolling wheels
  }
}

// ---------------------------------------------------------------- model: models/fighter.js
export const buildJetModel = () => dressed('jet', 'fighter', () => buildFighterModel(FIGHTER_AIRFRAME));
