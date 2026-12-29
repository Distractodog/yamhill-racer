import { realism } from './realism.js';
// Dirt bike. Fixed 120 Hz step like the car. Local axes: +z forward, +y up, +x = left.
//
// The physics body has a heading (yaw) and a pitch, held up by two suspension rays (fork + shock), so it pitches
// over bumps, wheelies, stoppies and soaks up landings through the springs. Lean is auto-balanced until a hard
// impact, bad landing or sustained grip overload drops it onto its side. Only reset (F) rights a fallen bike.
//   * Lean: the bars ask for a lean (more the faster you go, none at walking pace); the bike tips in and out
//     smoothly, and the lean is what turns it (yaw rate = g·tan(lean) / speed), so a turn tightens as you lean in.
//     At walking pace the bars steer directly.
//   * Grip: past the tyres' grip a loose surface (dirt, gravel, grass, forest) lets the rear step out; on throttle
//     while leaned it steps out on purpose (power slide: hold it with the gas, catch it by letting off or steering
//     into it). Asphalt grips harder, but asked for too much the front washes wide (scrubs speed, no crash).
//     Space = rear-brake slide.
//   * Bumps: grass, forest floor, gravel and trails have small bumps the suspension rides over (asphalt is smooth).
//   * Shift = wheelie: W lifts the front, let off and it drops, so you balance it with taps of the throttle. Braking
//     hard from speed lifts the rear a little (stoppie). Both are capped so it never loops or flips.
//   * Air: W / S (or Shift) lean forward / back (keys held from the take-off don't count), A / D turn the bike in the
//     air (scrub); hands off it slowly lines up with its flight path. Landing far off line is a bail.
import * as THREE from 'three';
import { buildDirtBikeModel } from './models/dirtbike.js';
import { dressed } from './models/vehiclelook.js';
import { wetGrip, wetBraking } from './wetgrip.js';
import { beginTerrainStep, endTerrainStep, terrainWheel, terrainGrip, terrainHold, terrainSlide, terrainLift } from './steepterrain.js';
import { Vehicle } from './vehicle.js';
import { drawnWheelY, primeWheelArch } from './wheeltravel.js';
import { keepBodyAboveGround, bodyLiftCap } from './bodyclearance.js';
import { planeHold, planeGrip, planeDamp, skimRelief, floodRate, bedGrip, nearestBank, UNDER_SECS, BOG_SECS } from './water.js';

export const BIKE = {
  accel: 20,            // m/s² from standstill
  topSpeed: 230,        // km/h flat out on trail / asphalt
  brakeDecel: 26,
  steerLock: 0.6,       // rad of bar at walking pace
  steerRate: 5,
  maxLean: 1.0,         // rad (~57°) at speed: full lock asks a bit more than asphalt's grip (front washes)
  leanSpring: 40, leanDamp: 11,   // how quickly it tips in / out
  cornerGrip: 24,       // m/s² sideways grip on trail (× GRIP per surface)
  turnResponse: 10,
  gripAlign: 12,        // how quickly the slide straightens when you're not asking for one
  powerSlide: 1.6,      // rad/s of extra rotation from throttle in a leaned turn on loose ground
  slideAlign: 2.0,      // rear-brake slide: how fast it straightens up again
  springK: 15000, damping: 1250, travel: 0.32,       // fork; the shock is 25% stiffer
  gravity: 17,          // lighter than the car's 24: floatier jumps
  wheelie: 0.6,         // rad: the front's balance point in a wheelie
  airPitch: 2.6,        // rad/s lean rate in the air
  airYaw: 1.6,          // rad/s turn in the air
  skimSpeed: 70,        // km/h – faster skims across water
};
// per surface class: grass, forest floor, trail, asphalt, gravel, water, concrete, running track
const GRIP = [0.9, 0.8, 1.0, 1.05, 0.95, 0.45, 1.05, 1.05];     // asphalt grips most…
const LOOSE = [1, 1, 1, 0, 1, 1, 0, 0.3];                      // …but only loose ground lets the rear step out
const DRAG = [1.4, 3.0, 0, 0, 0.3, 5, 0, 0];                   // extra rolling drag, m/s² (grass / forest are slower)
const BUMP = [0.04, 0.06, 0.02, 0, 0.03, 0, 0, 0.01];        // bump height, m
const CRASH_IMPACT = 40 / 3.6, LOW_SIDE_SPEED = 100 / 3.6, LOW_SIDE_TIME = 0.45;
const TREE_OFFSETS = [-0.6, 0, 0.6];
const MASS = 180, IPITCH = 80, LF = 0.72, LR = -0.73, WB = LF - LR, RADIUS = 0.34;
// water (water.js): bike + rider float on two columns (under the engine, front and back) and fill nose-first
const FLOAT = 1.3, FLOAT_H = 1.0, FLOAT_Z = 0.6, FLOAT_Y = -0.2;   // buoyancy × weight fully in; column height, m
const FLOAT_DAMP = 10, FLOOD_RATE = 0.3, ROOF = 1.1;               // 1/s; 1/s; m above the centre: rider's head under
const WADE = 3.7, SKIM_DRAG = 0.4, BODY_L = 1.2, BODY_Q = 0.04;    // drag, as the car's (skim drag as before)

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3(),
  _F = new THREE.Vector3(), _up = new THREE.Vector3(), _fw = new THREE.Vector3(), _lt = new THREE.Vector3(),
  _nAvg = new THREE.Vector3(), _vp = new THREE.Vector3(), _hp = new THREE.Vector3(), _qy = new THREE.Quaternion(),
  _qp = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _Z = new THREE.Vector3(0, 0, 1), _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// small bumps in the ground the tyres ride over (-1..1, ~1–3 m apart); same everywhere for every ride
const bumps = (x, z) => 0.55 * Math.sin(x * 2.3 + z * 1.1) * Math.sin(z * 2.9 - x * 0.7) + 0.45 * Math.sin(x * 4.7 - z * 3.9 + 1.3);

export class Bike extends Vehicle {
  constructor(world, tuning = BIKE) {
    super(world, 'bike');
    this.name = 'Dirt bike'; this.t = tuning;
    this.yaw = 0; this.pitch = 0; this.pitchRate = 0; this.yawRate = 0; this.lean = 0; this.leanRate = 0;
    this.washout = false; this.stoppie = false;
    this.fallen = false; this.fallSide = 1; this.gripOverload = 0;
    this.wheelie = false; this.wasGrounded = false; this.groundPitch = 0;
    this.flood = 0; this.underT = 0; this.bogT = 0; this.waterSub = 0; this.sunk = false; this.skimming = false;
    this.wheels = [LF, LR].map(z => ({ z, front: z > 0, comp: 0, prevComp: 0, contact: false, surf: 0,
      contactPoint: new THREE.Vector3(), spin: 0 }));
    this.mesh = primeWheelArch(buildBikeModel());
    this.cam = { dist: 3.9, high: 1.45, distPerSpeed: 0.02, nose: [0, 1.25, -0.05], roll: 0.18 };   // roll: camera leans with the bike
    this.half = { x: 0.45, front: 1.0, back: -1.05 };             // footprint for the challenge walls
  }

  setQuat() {
    _qy.setFromAxisAngle(_Y, this.yaw); _qp.setFromAxisAngle(_X, -this.pitch);
    this.quat.copy(_qy).multiply(_qp);
    if (this.fallen) this.quat.multiply(_qr.setFromAxisAngle(_Z, this.lean));
  }

  reset(x, z, yaw) {
    this.glide?.cancel();
    this.fallen = false; this.gripOverload = 0;
    this.wheelie = false; this.stoppie = false; this.washout = false; this.wasGrounded = false; this.airTime = 0;
    const h = this.world.heightAt(x, z);
    this.pos.set(x, h + 0.6, z); this.yaw = yaw; this.pitch = 0; this.pitchRate = 0; this.yawRate = 0;
    const W = this.world, hf = W.heightAt(x + Math.sin(yaw) * LF, z + Math.cos(yaw) * LF), hr = W.heightAt(x + Math.sin(yaw) * LR, z + Math.cos(yaw) * LR);
    this.pitch = Math.atan2(hf - hr, WB); this.pos.y = Math.max(hf, hr) + 0.58;
    this.setQuat(); this.vel.set(0, 0, 0); this.ang.set(0, 0, 0); this.steer = 0; this.drifting = false; this.lean = 0; this.leanRate = 0;
    for (const w of this.wheels) { w.comp = w.prevComp = 0; w.terrainHeight = undefined; w.contact = false; }
    this.flood = 0; this.underT = 0; this.bogT = 0; this.waterSub = 0; this.sunk = false; this.skimming = false;
    this.afterReset();
  }

  step(dt, input) {
    if (this.fallen && !realism.on) this.reset(this.pos.x, this.pos.z, this.yaw);
    if (this.fallen) { this.stepFallen(dt); return; }
    if (this.glide?.active) { this.glide.step(dt, input); return; }     // flying under the glider (glider.js)
    const t = this.t, W = this.world, g = t.gravity;
    beginTerrainStep(this, t.travel + RADIUS);
    this._prevVel.copy(this.vel);
    this.setQuat();
    _up.set(0, 1, 0).applyQuaternion(this.quat);
    _fw.set(0, 0, 1).applyQuaternion(this.quat);
    _lt.set(1, 0, 0).applyQuaternion(this.quat);
    const speed = this.vel.length();
    const hSpeed = Math.hypot(this.vel.x, this.vel.z), skimV = t.skimSpeed / 3.6, share = g * MASS / 2;
    const reach = t.travel + RADIUS;

    // ------------------------------------------------ suspension: two rays along the body's down axis (+ bumps)
    _F.set(0, -g * MASS, 0); _nAvg.set(0, 0, 0);
    let torque = 0, contacts = 0, near = 0, wet = 0, bottom = 0, bed = 0, wTorque = 0, wade = 0, skim = 0, skimming = 0;
    const pitchV = Math.cos(this.pitch) * this.pitchRate;      // × z = a point's vertical speed from pitching
    for (const wh of this.wheels) {
      _w.copy(_fw).multiplyScalar(wh.z).add(this.pos);
      let gh = W.heightAt(_w.x, _w.z, _w.y);                    // the tyres always ride on the bed, even under water
      const wl = W.waterLevelAt(_w.x, _w.z), onW = wl > gh;
      const sc = W.surfaceAt(_w.x, _w.z, _w.y);
      if (!onW) gh += bumps(_w.x, _w.z) * BUMP[sc];
      W.normalAt(_w.x, _w.z, _n, _w.y);
      const blocked = terrainWheel(W, wh, _w, _n, gh, t.travel);
      const denom = blocked ? 0 : _up.dot(_n);
      const dist = denom > 0.25 ? ((_w.y - gh) * _n.y) / denom : 99;
      wh.prevComp = wh.comp; wh.bed = false; wh.plane = 0;
      if (dist < reach + 0.6) near++;
      if (dist < reach) {
        wh.contact = true; contacts++; bed++; wh.bed = true;
        wh.comp = Math.min(reach - dist, t.travel);
        bottom = Math.max(bottom, RADIUS - dist);                 // springs bottomed out: push the bike up
        wh.surf = onW ? 5 : (sc === 5 ? 0 : sc); if (onW) wet++;
        const stiff = wh.front ? 1 : 1.25;
        const Fz = Math.max(0, t.springK * stiff * wh.comp + t.damping * stiff * (wh.comp - wh.prevComp) / dt);
        _F.addScaledVector(_up, Fz);
        torque += Fz * wh.z;                                      // + = nose up
        wh.contactPoint.copy(_w).addScaledVector(_up, -dist);
        _nAvg.add(_n);
      } else { wh.contact = false; wh.comp = 0; }
      if (onW) {
        // tyre in the water (water.js): planing lift that stiffens with speed², and wading drag (below)
        const ty = wh.bed ? wh.contactPoint.y : _w.y - _up.y * reach;
        const depth = Math.min(wl - ty, 2 * RADIUS);
        if (depth > 0) {
          const hold = planeHold(depth, hSpeed, skimV);
          const Fz = Math.max(0, share * (hold - planeDamp(hSpeed, skimV, g) * (this.vel.y + wh.z * pitchV) / g));
          _F.y += Fz; wTorque += Fz * wh.z;
          wh.plane = planeGrip(hold);
          wade += depth / (2 * RADIUS) / 2; skim += 0.5;
          if (!wh.contact && wh.plane > 0) {                          // skimming on this tyre
            wh.contact = true; contacts++; wet++; wh.surf = 5; skimming++;
            wh.contactPoint.copy(_w).addScaledVector(_up, -reach); wh.contactPoint.y = wl;
            _nAvg.add(_Y);
          }
        }
      }
    }
    this.contacts = contacts; this.grounded = contacts > 0;
    const rear = this.wheels[1].contact, front = this.wheels[0].contact;
    if (contacts) {
      _nAvg.normalize();
      const s = W.surfaceAt(this.pos.x, this.pos.z, this.pos.y); this.surface = wet ? 5 : (s === 5 ? 0 : s);
    } else _nAvg.set(0, 1, 0);
    let terrainY = 1;
    for (const wh of this.wheels) if (wh.bed) terrainY = Math.min(terrainY, wh.terrainY);
    const slopeGrip = terrainGrip(terrainY, this.surface);
    this.onWater = wet > 0;
    const hx = Math.sin(this.yaw), hz = Math.cos(this.yaw);
    // the slope under the bike; skimming (tyres planing, none on the bed) it rides the flat water, not the bed below
    const skimOnly = !bed && wet > 0;
    const under = (x, z, y) => { const h = W.heightAt(x, z, y); return skimOnly ? Math.max(h, W.waterLevelAt(x, z)) : h; };
    this.groundPitch = Math.atan2(under(this.pos.x + hx * LF, this.pos.z + hz * LF, this.pos.y + _fw.y * LF) - under(this.pos.x + hx * LR, this.pos.z + hz * LR, this.pos.y + _fw.y * LR), WB);

    // ------------------------------------------------ water: bike + rider float, fill nose-first, sink
    const wlC = W.waterLevelAt(this.pos.x, this.pos.z);
    this.waterDepth = Math.max(0, wlC - (this.pos.y - 0.45));
    let sub = 0;                                               // how much of the bike is under water, 0..1
    for (const z of [FLOAT_Z, -FLOAT_Z]) {
      _w.copy(_fw).multiplyScalar(z).addScaledVector(_up, FLOAT_Y).add(this.pos);
      const f = Math.min(1, (W.waterLevelAt(_w.x, _w.z) - _w.y) / FLOAT_H);
      if (!(f > 0)) continue;
      sub += f / 2;
      const Fz = share * f * (FLOAT * (1 - this.flood * (z > 0 ? 0.62 : 0.4)) - FLOAT_DAMP * (this.vel.y + z * pitchV) / g);
      _F.y += Fz; wTorque += Fz * z;
    }
    const inWater = sub > 0 || wade > 0;
    if (inWater) {
      const c = MASS * (WADE * wade * skimRelief(hSpeed, skimV) + SKIM_DRAG * skim + (BODY_L + BODY_Q * hSpeed) * sub);
      _F.x -= this.vel.x * c; _F.z -= this.vel.z * c;
    }
    this.flood = Math.min(1, Math.max(0, this.flood + dt * floodRate(sub, FLOOD_RATE)));
    this.waterSub = sub; this.skimming = skimming >= 1;
    const sinking = sub > 0.3 && this.flood > 0.5;
    this.sunk = sinking;
    // how much the tyres drive: on the bed (less as the bike floats), or planing on the water
    let drive = 0;
    const bg = bedGrip(sub);
    for (const wh of this.wheels) if (wh.contact) drive += Math.max(wh.bed ? bg : 0, wh.plane);

    // ------------------------------------------------ bars
    const rate = (Math.sign(input.steer) !== Math.sign(this.steer) || !input.steer ? 1.8 : 1) * t.steerRate;
    this.steer += Math.sign(input.steer - this.steer) * Math.min(Math.abs(input.steer - this.steer), rate * dt);
    const vfNow = this.vel.dot(_fw);

    // ------------------------------------------------ pitch: springs + wheelie / stoppie + air lean + auto-balance
    const rel = this.pitch - this.groundPitch;
    this.wheelie = false; this.stoppie = false;
    if (contacts) {
      if (!this.typePhysics?.noWheelie && input.lean && rear && vfNow > -1) {
        // wheelie: gas lifts the front (more the further down it is), off the gas it falls back; balance point = t.wheelie
        const lift = input.throttle ? Math.max(0, 2500 + 7000 * (t.wheelie - rel)) : 0;
        torque += lift - 900 * this.pitchRate * (input.throttle ? 0.6 : 1);
        this.wheelie = !front;
      }
      // stoppie: hard on the brakes from speed, the rear comes up a little
      if (input.brake && !input.lean && front && vfNow > 8) {
        const want = -Math.min(0.32, 0.25 * input.brake * Math.min(1, (vfNow - 8) / 15));
        torque += 9000 * (want - rel) - 800 * this.pitchRate;
        this.stoppie = !rear;
      }
      if (rel > 1.0) torque -= 20000 * (rel - 1.0) + 2500 * Math.max(0, this.pitchRate);    // never loops over
      if (rel < -0.4) torque += 20000 * (-0.4 - rel) - 2500 * Math.min(0, this.pitchRate);  // never goes over the bars
      this.pitchRate += torque / IPITCH * dt;
      this.pitchRate *= 1 - Math.min(1, 1.5 * dt);
    } else if (!inWater) {
      // keys already held at take-off don't lean you (you're still on the gas from the run-up); press them again
      if (!input.throttle) this.heldGas = false; else if (this.airTime < 0.3) this.heldGas = true;
      if (!input.brake) this.heldBrake = false; else if (this.airTime < 0.3) this.heldBrake = true;
      const fwd = this.heldGas ? 0 : input.throttle, back = Math.max(this.heldBrake ? 0 : input.brake, input.lean ? 1 : 0);
      const want = (back - fwd) * t.airPitch;
      // hands off: slowly line up with the flight path (so jumps land on both wheels)
      const path = Math.atan2(this.vel.y, Math.max(hSpeed, 1));
      const assist = (fwd || back) ? 0 : clamp((path * 0.8 - this.pitch) * 2.2, -1.5, 1.5);
      this.pitchRate += (want + assist - this.pitchRate) * Math.min(1, 5 * dt);
    }
    if (inWater) this.pitchRate += wTorque / IPITCH * dt;      // the water tips it (nose-down as it fills)

    this.vel.addScaledVector(_F, dt / MASS);

    // ------------------------------------------------ riding on the ground: lean → turn, grip, slides
    let leanWant;
    if (drive > 0) {
      const rainGrip = wetGrip(W, this.surface), brakeGrip = wetBraking(W, this.surface);
      const n = _nAvg, k = drive / 2, grip = slopeGrip * rainGrip * GRIP[this.surface] * (this.typePhysics?.grip?.[this.surface] ?? 1) * (W.roofGrip?.() ?? 1), loose = LOOSE[this.surface];
      _hp.copy(_fw).addScaledVector(n, -_fw.dot(n)).normalize();
      _vp.copy(this.vel).addScaledVector(n, -this.vel.dot(n));
      const vPlane = _vp.length(), vf = _vp.dot(_hp), reversing = vf < -0.5, av = Math.abs(vf);
      let beta = 0;                                                // slip: + = nose rotated left of where it's going
      if (vPlane > 2) { _v.copy(_vp).multiplyScalar((reversing ? -1 : 1) / vPlane); beta = Math.atan2(_c.crossVectors(_v, _hp).dot(n), _v.dot(_hp)); }
      // the lean the bars ask for: none at walking pace, up to maxLean from ~60 km/h
      const leanMax = t.maxLean * clamp((av - 2) / 14, 0, 1);
      leanWant = this.steer * leanMax;
      // turn rate: from the lean at speed, straight from the bars at walking pace
      const wLean = -Math.sign(vf) * g * Math.tan(this.lean) / Math.max(av, 3);
      const wBars = -vf * Math.tan(this.steer * t.steerLock) / WB;
      const b = clamp((av - 3) / 6, 0, 1);
      // Wet tyres widen the commanded arc too: high-grip sport tyres can stay below
      // the lateral limit even at full lean, but should still feel a little slippery.
      let wT = (wBars * (1 - b) + wLean * b) * rainGrip;
      // grip limit: sideways acceleration the tyres can hold
      const gripA = t.cornerGrip * grip, latA = Math.abs(vf * wT);
      // Leave normal cornering and controlled slides alone. A sustained near-full lean beyond the
      // tyre limit at high speed can low-side; the body must be level with the ground (never a wheelie/stoppie).
      const overloaded = realism.on && !input.lean && !input.brake && Math.abs(rel) < 0.2 && vPlane > LOW_SIDE_SPEED
        && Math.abs(this.steer) > 0.9 && latA > gripA * (loose > 0.5 ? 1.08 : 1.5);
      this.gripOverload = overloaded ? this.gripOverload + dt : Math.max(0, this.gripOverload - dt * 2);
      if (realism.on && this.gripOverload > LOW_SIDE_TIME) { this.bail(); this.stepFallen(dt); return; }
      this.washout = false;
      if (latA > gripA && av > 4) {
        if (loose < 0.5) {                                         // asphalt: the front washes wide, speed scrubs off
          wT *= gripA / latA; this.washout = true;
        } else wT *= 1 - 0.35 * (1 - gripA / latA);               // dirt: it turns, but the rear lets go (below)
      }
      // power slide: gas in a leaned turn on loose ground rotates the bike further into the turn
      const slideIn = loose * input.throttle * clamp((Math.abs(this.lean) - 0.15) / 0.35, 0, 1) * clamp((av - 5) / 8, 0, 1)
        * Math.max(0, 1 - (vf / (t.topSpeed / 3.6)) ** 2);        // only while the engine still has push (not flat out)
      wT += -Math.sign(this.lean) * t.powerSlide * slideIn;
      this.drifting = !!input.handbrake && vf > 5 && rear;
      if (this.drifting) wT += -this.steer * 1.2;                  // rear brake: swing it round with the bars
      if (!front) wT *= 0.3;                                       // front in the air steers little
      // a slide never goes past ~45°: past that the rear is pulled back in
      if (Math.abs(beta) > 0.75) wT -= Math.sign(beta) * (Math.abs(beta) - 0.75) * 6;
      this.yawRate += (wT - this.yawRate) * Math.min(1, t.turnResponse * dt) * k;
      // the velocity follows the nose: fast with grip, slowly while sliding
      if (vPlane > 0.3) {
        let align = t.gripAlign * grip;
        if (this.drifting) align = t.slideAlign * slopeGrip;
        else if (loose > 0.5 && latA > gripA) align *= 0.35;       // past the grip on dirt: it slides
        if (slideIn > 0.05) align *= 0.35 / (0.35 + slideIn);      // on the gas: the slide holds
        if (this.steer * beta > 0.05 && !this.drifting) align *= 2; // steering into the slide catches it
        if (!input.throttle && !this.drifting) align *= 1.4;       // off the gas: it hooks up
        const turn = beta * (1 - Math.exp(-align * dt));
        _vp.applyAxisAngle(n, turn * k);
        _vp.multiplyScalar(1 - Math.min(0.5, (0.35 * Math.abs(Math.sin(beta)) + (this.washout ? 0.25 : 0)) * dt * k));
      }
      this.slipSigned = beta; this.slip = Math.abs(beta);
      if (terrainHold(terrainY) && !this.drifting && this.slip < 0.15) {                    // tyres resist sliding down a side slope
        _c.crossVectors(n, _hp);
        const lat = _vp.dot(_c), lim = gripA * 1.2 * dt;
        _vp.addScaledVector(_c, -clamp(lat, -lim, lim) * k);
      }
      // engine (rear wheel), brakes, drag
      const vmax = t.topSpeed / 3.6 * 1.02;
      let a = 0;
      if (input.throttle > 0 && rear) a = reversing ? t.brakeDecel * brakeGrip * input.throttle : input.throttle * t.accel * (this.typePhysics?.drive?.[this.surface] ?? 1) * Math.max(0, 1 - (vf / vmax) ** 2) * (1 - 0.3 * this.slip);
      if (input.brake > 0) { if (vf > 1) a -= t.brakeDecel * brakeGrip * input.brake * (front ? 1 : 0.4); else if (vf > -6) a -= input.brake * 6; }
      if (this.drifting) a -= Math.sign(vf) * Math.min(av / dt, 5 * brakeGrip);
      if (terrainHold(terrainY) && !input.throttle && !input.brake && av < 1.5) a -= Math.sign(vf) * Math.min(av / dt, 8);
      a -= (DRAG[this.surface] + (input.throttle || input.brake ? 0 : 1.0)) * Math.sign(vf) * Math.min(1, av);
      a *= slopeGrip;
      if (slopeGrip < 1) a = clamp(a, -g * 0.8 * slopeGrip, g * 0.8 * slopeGrip);
      _vp.addScaledVector(_hp, a * dt * k);
      const vN = this.vel.dot(n);
      this.vel.copy(_vp).addScaledVector(n, vN);
    } else if (inWater) {
      this.gripOverload = Math.max(0, this.gripOverload - dt * 2);
      // floating: no grip, the bars do nothing; sinking, it goes over on its side (the bail look)
      this.slip = 0; this.drifting = false; this.washout = false;
      this.yawRate *= 1 - Math.min(1, 3 * dt);
      leanWant = this.sunk ? (this.lean < 0 ? -1 : 1) : 0;
    } else {
      this.gripOverload = Math.max(0, this.gripOverload - dt * 2);
      this.slip = 0; this.drifting = false; this.washout = false;
      // in the air A / D turn the bike (and lay it over a little: a scrub); the bars centre
      this.yawRate += (-input.steer * t.airYaw - this.yawRate) * Math.min(1, 3 * dt);
      leanWant = input.steer * 0.5;
    }
    // lean: a damped spring toward what's asked (tips in and out smoothly)
    this.leanRate += ((leanWant - this.lean) * t.leanSpring - this.leanRate * t.leanDamp) * dt;
    this.lean = clamp(this.lean + this.leanRate * dt, -1.05, 1.05);

    if (bed) terrainSlide(this, _nAvg, terrainY, dt);

    // ground snap over small crests; landing check
    const firm = contacts === 2;
    if (!contacts && this.wasGrounded && near >= 1 && this.vel.y < 4 && !inWater) this.vel.y -= 40 * dt;
    if (contacts && this.airTime > 0.25 && !inWater) {
      const sink = -this._prevVel.y, rel2 = this.pitch - this.groundPitch;
      let yawOff = 0;
      if (hSpeed > 8) { yawOff = Math.atan2(this.vel.x, this.vel.z) - this.yaw; yawOff = Math.abs(Math.atan2(Math.sin(yawOff), Math.cos(yawOff))); }
      if (Math.abs(rel2) > 1.0 || sink > 30 || yawOff > 0.8) { this.bail(); if (realism.on) { this.stepFallen(dt); return; } }
      else {
        this.landing = Math.min(1, sink / 16);
        if (yawOff > 0.15) this.vel.multiplyScalar(1 - 0.4 * (yawOff - 0.15));   // landing a bit sideways scrubs speed
      }
    }
    if (contacts) { this.heldGas = input.throttle > 0; this.heldBrake = input.brake > 0; }
    this.wasGrounded = contacts > 0;
    this.airTime = contacts || inWater ? 0 : this.airTime + dt;

    // air drag (light; top speed is mostly the engine limit)
    this.vel.addScaledVector(this.vel, -0.00012 * speed * dt);

    // ------------------------------------------------ integrate
    this.pos.addScaledVector(this.vel, dt);
    this.yaw += this.yawRate * dt;
    this.pitch = clamp(this.pitch + this.pitchRate * dt, -1.2, 1.2);
    this.setQuat();
    this.ang.set(0, this.yawRate, 0);

    this.hit = 0;
    const railHit = W.collideBridges?.(this, dt) || 0;
    endTerrainStep(this);
    bottom = terrainLift(W, this.pos, bottom, t.travel);
    // bottomed-out springs / body in the ground: push up, kill the speed into the ground
    if (bottom > 0) {
      this.pos.addScaledVector(_nAvg, bottom);
      const vn = this.vel.dot(_nAvg); if (vn < 0) { this.vel.addScaledVector(_nAvg, -vn); this.hit = Math.max(this.hit, -vn * 0.4); }
    }
    const gC = W.heightAt(this.pos.x, this.pos.z, this.pos.y);
    if (this.pos.y < gC + 0.25) {                                // the body itself hit the ground
      this.pos.y += terrainLift(W, this.pos, gC + 0.25 - this.pos.y, t.travel); if (this.vel.y < 0) this.vel.y = 0;
      // on a roof, a "slope" steeper than ~55° is its edge under the wheels: tip over it rather than bail onto it
      const edge = Math.abs(this.groundPitch) >= 0.95 && W.onRoof?.();
      if (Math.abs(this.pitch - this.groundPitch) > 0.6 && !edge && (!realism.on || !inWater)) this.bail(); else this.pitchRate += (this.groundPitch - this.pitch) * 8 * dt;
    }

    // sunk (3 s fully under), or bogged (wheels on the bed, deep in the water, not moving): back to the nearest bank
    this.underT = wlC > this.pos.y + ROOF ? this.underT + dt : 0;
    this.bogT = sub > 0.3 && bed >= 1 && hSpeed < 3 ? this.bogT + dt : 0;
    if (this.underT > UNDER_SECS || this.bogT > BOG_SECS) {
      const b = nearestBank(W, this.pos.x, this.pos.z);
      if (b) this.reset(b[0], b[1], b[2]); else this.resetToSafe();
      return;
    }

    const tr = this.collideTrees(0.45, TREE_OFFSETS);
    if (tr > 0) { this.drifting = false; this.yawRate *= 0.5; }
    const buildingHit = this.collideBuildings(0.7);
    const wallHit = Math.max(W.collideRaceBarriers?.(this, dt) || 0, railHit);
    if (realism.on && Math.max(tr, buildingHit, wallHit) > CRASH_IMPACT) this.bail();
    this.keepInBounds();

    this.trackAccel(dt);
    for (const wh of this.wheels) wh.spin += this.vel.dot(_fw) * dt / RADIUS;
    if (!this.fallen && firm && speed > 3 && !this.drifting && this.slip < 0.2 && !this.onWater && !this.waterDepth && !inWater && Math.abs(this.pitch - this.groundPitch) < 0.2) this.rememberSafe();
  }

  // glider hooks: how far the tyres reach below the axles, and picking the bike's yaw / pitch back up from the
  // orientation the wing left it in (the wing can bank it; the bike body can't roll, so the bank becomes the lean)
  wheelReach() { return this.t.travel + RADIUS; }
  afterGlide() {
    _fw.set(0, 0, 1).applyQuaternion(this.quat); _lt.set(1, 0, 0).applyQuaternion(this.quat); _up.set(0, 1, 0).applyQuaternion(this.quat);
    this.yaw = Math.atan2(_fw.x, _fw.z); this.pitch = clamp(Math.asin(clamp(_fw.y, -1, 1)), -1.2, 1.2);
    this.lean = clamp(Math.atan2(_lt.y, _up.y), -0.85, 0.85);
    this.pitchRate = 0; this.yawRate = 0; this.leanRate = 0; this.ang.set(0, 0, 0);
    this.heldGas = true; this.heldBrake = true;                     // keys held for the glide don't lean you on landing
    this.setQuat();
  }

  // The same hook is used by bad landings and the glider. No timer or input can right a wreck.
  bail() {
    if (!realism.on) {
      // Original forgiving landing: scrub speed and put the rider's foot down.
      this.vel.multiplyScalar(0.35); this.pitch = this.groundPitch; this.pitchRate = 0;
      this.hit = Math.max(this.hit, 20); this.landing = 1;
      return;
    }
    if (this.fallen) return;
    this.glide?.cancel();
    this.fallen = true; this.fallSide = Math.sign(this.lean) || Math.sign(this.steer) || 1;
    this.pitchRate = 0; this.yawRate = 0; this.leanRate = 0; this.ang.set(0, 0, 0);
    this.wheelie = false; this.stoppie = false; this.drifting = false; this.washout = false;
    this.hit = Math.max(this.hit, 20); this.landing = 1;
    this.setQuat();
  }

  stepFallen(dt) {
    this.glide?.cancel(); // opening G while down cannot bypass the crash
    const W = this.world;
    this._prevVel.copy(this.vel); this.hit = 0;
    this.lean += (this.fallSide * Math.PI / 2 - this.lean) * Math.min(1, 6 * dt);
    this.vel.y -= this.t.gravity * dt;
    const floor = W.heightAt(this.pos.x, this.pos.z, this.pos.y) + 0.4;
    if (this.pos.y <= floor + 0.05) {
      W.normalAt(this.pos.x, this.pos.z, _n, this.pos.y);
      const vn = this.vel.dot(_n);
      if (vn < 0) this.vel.addScaledVector(_n, -vn);
      // Sliding body friction, including a static stop on gentle slopes. No tyre drive or steering.
      const speed = this.vel.length();
      this.vel.multiplyScalar(Math.max(0, 1 - 7 * dt / Math.max(speed, 1e-9)));
      const hx = Math.sin(this.yaw), hz = Math.cos(this.yaw);
      this.groundPitch = Math.atan2(W.heightAt(this.pos.x + hx * LF, this.pos.z + hz * LF, this.pos.y)
        - W.heightAt(this.pos.x + hx * LR, this.pos.z + hz * LR, this.pos.y), WB);
      this.pitch += (this.groundPitch - this.pitch) * Math.min(1, 6 * dt);
    }
    this.pos.addScaledVector(this.vel, dt);
    W.collideBridges?.(this, dt);
    const ground = W.heightAt(this.pos.x, this.pos.z, this.pos.y) + 0.4;
    this.grounded = this.pos.y <= ground + 0.05;
    if (this.pos.y < ground) { this.pos.y = ground; this.vel.y = Math.max(0, this.vel.y); }
    this.airTime = this.grounded ? 0 : this.airTime + dt;
    this.contacts = 0;
    for (const wh of this.wheels) { wh.contact = false; wh.comp = 0; }
    this.setQuat();
    this.collideTrees(0.45, TREE_OFFSETS); this.collideBuildings(0.7);
    W.collideRaceBarriers?.(this, dt);
    this.keepInBounds(); this.trackAccel(dt);
  }

  hudInfo() {
    if (this.fallen) return 'CRASHED · press F';
    return `${this.skimming ? 'SKIMMING · ' : ''}${this.wheelie ? 'WHEELIE · ' : ''}${this.stoppie ? 'STOPPIE · ' : ''}${this.drifting || this.slip > 0.25 ? 'SLIDE · ' : ''}${this.washout ? 'FRONT WASHING OUT · ' : ''}`;
  }

  syncMesh(dt) {
    const m = this.mesh, ud = m.userData;
    m.position.copy(this.renderPos); m.quaternion.copy(this.renderQuat);
    ud.lean.rotation.z = this.fallen ? 0 : this.lean;
    ud.bars.rotation.y = -this.steer * 0.45;
    ud.rider.rotation.x = this.sunk ? -0.35 : clamp(-this.pitchRate * 0.05 + (this.wheelie ? -0.15 : 0.12), -0.35, 0.35);
    // the drawn lean stops short of putting a fairing or the rider's knee into the road (bodyclearance.js); a bank beside
    // the road doesn't lift it (only ground near its wheels' plane counts)
    const W = this.world, ref = this.renderPos.y + 1;
    if (this.fallen) {
      // Roll the whole model (including rider and wheels), so the normal lean limiter cannot right it.
      // Suspended tyres no longer get pushed upright against the road; the body rests on its side.
      for (let i = 0; i < ud.wheels.length; i++) {
        ud.wheels[i].holder.position.y = ud.wheels[i].restY ?? -0.2;
        ud.wheels[i].spin.rotation.x = this.wheels[i].spin;
      }
      ud.bodyLift = keepBodyAboveGround(m, ud.lean, W?.heightAt ? (x, z) => W.heightAt(x, z, ref) : null, true, dt, 0);
      m.updateMatrixWorld(true);
      return;
    }
    ud.bodyLift = keepBodyAboveGround(m, ud.lean, W?.heightAt ? (x, z) => W.heightAt(x, z, ref) : null,
      Math.abs(this.vel?.dot(_v.set(0, 1, 0).applyQuaternion(this.renderQuat)) ?? 0) > 4, dt, bodyLiftCap(m));     // exactly while landing
    // Tyres on the road where the bike is drawn: the springs' compression is from the start of the step (landings, crests
    // at speed) and a leaned tyre's edge dips below its contact. The lowest point of each tyre, as drawn, is held on the
    // road under it: the wheel rides up toward its arch, and what the arch can't take lifts the whole bike. Drawing only.
    const ground = W?.heightAt;
    if (ground) m.updateMatrixWorld(true);
    let rise = 0;
    this.wheels.forEach((wh, i) => {
      const w = ud.wheels[i];
      let y = -(this.t.travel - (wh.contact ? wh.comp : 0)), upY = 1;
      if (ground) {
        const B = w.holder.parent.matrixWorld.elements, hx = w.holder.position.x, hz = w.holder.position.z;
        const px = B[0] * hx + B[4] * y + B[8] * hz + B[12], py = B[1] * hx + B[5] * y + B[9] * hz + B[13];
        const pz = B[2] * hx + B[6] * y + B[10] * hz + B[14];
        const axY = B[1] / Math.hypot(B[0], B[1], B[2]);                       // the tyre's axle (holder x) …
        upY = Math.max(0.3, B[5] / Math.hypot(B[4], B[5], B[6]));             // … and its travel (holder y), upward
        const c = Math.sqrt(Math.max(0, 1 - axY * axY)), P = tyreProfile(w);
        let low = Infinity;
        for (let k = 0; k < P.length; k += 2) low = Math.min(low, P[k] * axY - P[k + 1] * c);
        const under = W.heightAt(px, pz, ref) - (py + low);
        if (under > 0) y += under / upY;
      }
      const drawn = drawnWheelY(m, i, y);
      w.holder.position.y = drawn;
      rise = Math.max(rise, (y - drawn) * upY);
      w.spin.rotation.x = wh.spin;
    });
    m.position.y += rise;
  }
}

// a wheel (every mesh that spins: tyre, rim, hub — merged or not, as remote puppets bake them) as [offset along the
// axle, radius] pairs: leaned, its lowest point is the smallest offset·axle.y − radius·√(1 − axle.y²) of them (round
// sport tyres dip less than a flat cylinder's edge)
const _profile = new WeakMap(), _pm = new THREE.Matrix4(), _pp = new THREE.Vector3();
function tyreProfile(w) {
  let P = _profile.get(w);
  if (!P) {
    const seen = new Set();
    P = [];
    w.spin.traverse(o => {
      if (!o.isMesh) return;
      _pm.identity();
      for (let q = o; q && q !== w.spin; q = q.parent) { q.updateMatrix(); _pm.premultiply(q.matrix); }
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        _pp.fromBufferAttribute(pos, i).applyMatrix4(_pm);
        const a = _pp.x, r = Math.hypot(_pp.y, _pp.z), key = `${a.toFixed(3)},${r.toFixed(3)}`;
        if (!seen.has(key)) { seen.add(key); P.push(a, r); }
      }
    });
    if (!P.length) P.push(0, w.r);
    _profile.set(w, P);
  }
  return P;
}

// ---------------------------------------------------------------- model
// low-poly motocross bike + rider. Origin = centre of mass (~0.56 m above the ground at rest); the lean group pivots
// on the ground line so the bike tips over its tyres.
export function buildBikeModel() {
  return dressed('bike', 'dirt', buildDirtBikeModel);
}
