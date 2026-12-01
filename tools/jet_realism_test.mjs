// Arcade response matches the pre-momentum 10/s lerp; the realistic controller stays slower.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Jet, JET } from '../game/src/jet.js';
import { Ship } from '../game/src/ship.js';
import { realism } from '../game/src/realism.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { disposeCosmeticPreview } from '../game/src/cosmetics.js';

const world = { spawn: [0, 0], extent: [-1e7, -1e7, 1e7, 1e7],
  heightAt: () => 0, terrainAt: () => 0, surfaceAt: () => 3, waterLevelAt: () => -Infinity,
  loadedAt: () => true, treesNear() {}, buildingsNear: () => [] };
const fw = new THREE.Vector3();
const saved = realism.on;
try {
  for (const type of ['fighter', 'stealth', 'blackbird', 'airliner', 'prop', 'stunt', 'ship']) {
    for (const dt of [1 / 60, 1 / 120, 1 / 240]) {
      const make = () => {
        const j = type === 'ship' ? new Ship(world) : new Jet(world, { ...JET });
        if (type !== 'ship') disposeCosmeticPreview(applyVehicleType(j, type));
        j.placeInAir(0, 3000, 0, 0, 600);
        return j;
      };
      const arcade = make(), realistic = make();
      const input = { jet: { thr: 0, pitch: 0, roll: 1, yaw: 0 } };
      const rate = j => j.ang.dot(fw.set(0, 0, 1).applyQuaternion(j.quat)) / j.t.rollRate;
      for (let i = 0; i < Math.round(0.1 / dt); i++) {
        realism.set(false); arcade.step(dt, input);
        realism.set(true); realistic.step(dt, input);
      }
      // Fast airframes subdivide the outer step, approaching exp(-10t).
      const expected = 1 - (1 - 10 * dt) ** Math.round(0.1 / dt);
      assert(Math.abs(rate(arcade) - expected) < 0.035, `${type}: arcade follows old 10/s lerp at 0.1 s (${rate(arcade)} vs ${expected})`);
      assert(rate(arcade) > rate(realistic) * 1.2, `${type}: arcade roll responds faster`);
      realism.set(false);
      for (let i = Math.round(0.1 / dt); i < Math.round(0.25 / dt); i++) arcade.step(dt, input);
      assert(rate(arcade) > 0.9, `${type}: arcade near full roll by 0.25 s`);
      // A live switch must clear the realistic pitch trim and preserve a finite flight state.
      realism.set(true); arcade.step(dt, { jet: { ...input.jet, pitch: 0.5 } });
      realism.set(false); arcade.step(dt, input);
      assert.equal(arcade._pitchTrim, 0);
      assert([...arcade.pos, ...arcade.vel, ...arcade.quat, ...arcade.ang].every(Number.isFinite));
      disposeCosmeticPreview(arcade.mesh); disposeCosmeticPreview(realistic.mesh);
    }
    console.log(`PASS ${type}: arcade roll, realistic response and live switch`);
  }
} finally { realism.set(saved); }
