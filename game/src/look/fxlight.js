// What every effect of the detailed look shares: the light it stands in, the headlight, and the way marks darken a road.
import * as THREE from '../../vendor/three/three.module.js';
import { U } from './surfaces.js';

// The light all of it stands in, worked out once a frame: sun, sky from above and from below, as the materials see them.
export const light = { fxSun: { value: new THREE.Color() }, fxSky: { value: new THREE.Color() }, fxLand: { value: new THREE.Color() }, fxSunDir: { value: new THREE.Vector3(0, 1, 0) } };
const SUN = 2.15, SKYLIGHT = .78, tint = new THREE.Color();                  // as in pipeline.js
// one headlight cone, as effects.js finds it, for rain and snow; fxHost: the player's own pools, for what others throw in
export const lamp = { fxLamp: { value: new THREE.Vector3() }, fxLampAt: { value: new THREE.Vector3() }, fxLampWay: { value: new THREE.Vector3(0, 0, 1) }, fxLampCone: { value: new THREE.Vector4(.5, .9, 60, 0) } };
export const fxHost = { effects: null, driving: null };
// Lens positions for short reflections on wet pavement, in world space.
export const rear = { rearA: { value: new THREE.Vector3() }, rearB: { value: new THREE.Vector3() }, rearPower: { value: 0 } };
function tailLights(effects) {
  const model = effects.model, tail = model?.userData?.lights?.tail;
  rear.rearPower.value = 0;
  if (!tail?.length || !model.visible || !U.lkWet.value) return;
  const power = (effects.uSpot.value.w > 0 ? 0.52 : 0) + (effects.brakeT > 0 ? 1.0 : 0);
  if (!power) return;
  const matrix = (model.userData.lightMount || model).matrixWorld;
  rear.rearA.value.copy(tail[0]).applyMatrix4(matrix);
  rear.rearB.value.copy(tail[tail.length - 1]).applyMatrix4(matrix);
  rear.rearPower.value = tail.length === 1 ? 0.5 * power : power;
}
export function lightUp(effects) {
  if (effects.bodyBlob) tailLights(effects);
  if (effects.bodyBlob) { fxHost.effects = effects; lamp.fxLamp.value.copy(effects.uLamp.value); lamp.fxLampAt.value.copy(effects.uSpotPos.value); lamp.fxLampWay.value.copy(effects.uSpotDir.value); lamp.fxLampCone.value.copy(effects.uSpot.value); }
  const { hemi, sun } = effects; light.fxSunDir.value.copy(effects.uSunDir.value);
  if (sun) light.fxSun.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI * (1 + (SUN - 1) * (.35 + .65 * Math.min(1, sun.intensity / 2)))); else light.fxSun.value.setRGB(0, 0, 0);
  light.fxSky.value.copy(U.lkAbove.value); light.fxLand.value.copy(U.lkBelow.value);
  if (hemi) { const k = hemi.intensity * SKYLIGHT / Math.PI; light.fxSky.value.add(tint.copy(hemi.color).multiplyScalar(k)); light.fxLand.value.add(tint.copy(hemi.groundColor).multiplyScalar(k)); }
}
export const LIT = 'uniform vec3 fxSun, fxSky, fxLand, fxSunDir;';
// a mark on the ground: the picture below times twice this, so half changes nothing
export const times2 = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 };
