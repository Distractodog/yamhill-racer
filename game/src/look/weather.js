// Rain, snowflakes and lightning of the detailed look: drawn by the graphics chip from a few numbers a frame, lit by the sky and
// by the headlights, so they are dim at night and bright in the beam. Used by weatherfx.js and lightning.js.
import * as THREE from '../../vendor/three/three.module.js';
import { LIT, lamp, light } from './fxlight.js';
import { quality } from './surfaces.js';

const BOX = [36, 24, 36], FALL = new THREE.Vector3(1.8, -19, .6), DROPS = { fine: 2500, plain: 780 };
const LAMP = `uniform vec3 fxLamp, fxLampAt, fxLampWay; uniform vec4 fxLampCone;
float lampOn(vec3 at) { vec3 d = at - fxLampAt; float l = max(length(d), 0.001); return fxLampCone.w * smoothstep(fxLampCone.x, fxLampCone.y, dot(d, fxLampWay) / l) * pow(max(0.0, 1.0 - l / fxLampCone.z), 2.0); }`;
const RAIN_VS = `attribute vec3 seed; uniform vec3 eye, blur; uniform float time, amount, shelter; ${LIT} ${LAMP} varying vec2 vAt; varying vec4 vC;
void main() {
  // Use a subset of the same quads for the wet lens in a closed cabin. Place
  // them behind the dash, mirrors and pillars so only the view outside gets wet.
  if (shelter > 0.0 && seed.z < 0.24) {
    float size = fract(seed.y * 37.0), period = 0.07 + 0.22 * seed.z + size * 0.14;
    float age = fract(time * period + seed.x * 17.0);
    float run = smoothstep(0.76, 0.98, size) * smoothstep(0.24, 0.98, age);
    vec2 at = (seed.xy - 0.5) * 2.12;
    at += vec2(0.024 * sin(run * 7.0 + seed.x * 50.0), -0.55) * run;
    float tail = smoothstep(0.0, 0.14, run) * (1.0 - smoothstep(0.72, 1.0, run));
    vec2 uv = vec2(position.x * 2.0, position.y * (2.0 + 10.0 * tail) - 1.0);
    float radius = 0.0024 + size * size * 0.008;
    at += uv * vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.18) * radius;
    vec4 plane = projectionMatrix * vec4(0.0, 0.0, -1.85, 1.0);
    gl_Position = vec4(at * plane.w, plane.zw);
    float fade = smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(0.7, 1.0, age));
    vC = vec4(fxSky + fxSun * 0.15, -fade * amount * (0.42 + size * 0.44));
    vAt = uv; return;
  }
  vec3 box = vec3(${BOX.map(v => v.toFixed(1)).join(', ')});
  vec3 p = mod(seed * box + vec3(${FALL.x}, ${FALL.y.toFixed(1)}, ${FALL.z}) * time * (0.8 + 0.4 * seed.y) - eye, box) - box * 0.5;
  vec3 a = p + eye, view = -normalize(p), side = normalize(cross(blur, view));
  float d = length(p), radius = 0.0024 + seed.y * 0.0035, wide = max(radius, d * 0.0014);
  vec4 mid = viewMatrix * vec4(a, 1.0);
  float on = step(fract(seed.x * 91.7), amount) * (1.0 - smoothstep(11.0, 17.0, d)) * smoothstep(0.95, 3.6, d);
  vec3 trail = blur * (0.64 + seed.y * 0.75);
  if (length(mid.xyz) < shelter + length(trail) * 0.5) on = 0.0;
  gl_Position = on <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(a + trail * (position.y - 0.5) + side * (position.x * wide * 2.2), 1.0);
  vAt = vec2(position.x * 2.0, position.y);
  // A drop reflects the sky and brightens in the headlights. Broad, soft
  // distant streaks carry less light than a sharply focused drop.
  vec3 c = fxSky * 1.15 + fxLand * 0.25 + fxSun * (0.10 + 1.1 * pow(max(dot(-view, fxSunDir), 0.0), 8.0)) + fxLamp * lampOn(a) * 3.1;
  // A little reflected sky keeps even unlit drops visible on a dark street.
  c += vec3(0.06, 0.08, 0.11) * (1.0 - smoothstep(0.04, 0.42, fxSky.g));
  vC = vec4(c, on * (0.30 + 0.54 * radius / wide) * (0.74 + 0.26 * seed.y));
}`;
const RAIN_FS = `varying vec2 vAt; varying vec4 vC;
void main() {
  if (vC.a < 0.0) {
    float r = length(vAt), rim = smoothstep(0.56, 0.9, r);
    float lens = (1.0 - smoothstep(0.7, 1.0, r)) * (0.34 + rim);
    float trail = (1.0 - smoothstep(0.04, 0.34, abs(vAt.x))) * smoothstep(0.4, 1.1, vAt.y) * (1.0 - smoothstep(1.2, 11.0, vAt.y));
    float glint = 1.0 - smoothstep(0.0, 0.42, distance(vAt, vec2(-0.22, 0.54)));
    float sky = 1.0 - smoothstep(-0.64, 0.05, vAt.y);
    gl_FragColor = vec4(vC.rgb * (0.035 + 1.7 * sky + 2.5 * glint + 0.23 * trail), -vC.a * (lens + glint * 0.5 + 0.23 * trail));
  } else {
    float a = vC.a * (1.0 - vAt.x * vAt.x) * smoothstep(0.0, 0.18, vAt.y) * (1.0 - smoothstep(0.55, 1.0, vAt.y));
    gl_FragColor = vec4(vC.rgb, a);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function rain({ scene, count, shelter }) {
  const n = quality.tier === 'plain' ? DROPS.plain : DROPS.fine, geometry = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(n * 3); let s = 419, time = 0, on = false, gone = false;
  for (let i = 0; i < seeds.length; i++) seeds[i] = (s = (s * 16807) % 2147483647) / 2147483647;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); geometry.setIndex([0, 1, 2, 0, 2, 3]); geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 3)); geometry.instanceCount = n;
  const u = { eye: { value: new THREE.Vector3() }, blur: { value: new THREE.Vector3(0, -1, 0) }, time: { value: 0 }, amount: { value: 0 }, shelter };
  const material = new THREE.ShaderMaterial({ uniforms: { ...u, ...light, ...lamp }, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geometry, material); mesh.name = 'nearby-rain'; mesh.frustumCulled = mesh.visible = false; mesh.renderOrder = 4; scene.add(mesh);
  const was = new THREE.Vector3(), way = new THREE.Vector3(), setAmount = v => { if (gone) return; const a = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0; on = a > .01; mesh.visible = on; u.amount.value = a; };
  return {
    get active() { return on; }, get count() { return count; }, setEnabled(v) { setAmount(v ? 1 : 0); }, setAmount,
    update(dt, camera) {
      if (!on || gone || !camera) return; const at = camera.position || camera; if (!Number.isFinite(at.x + at.y + at.z)) return;
      const step = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) : 0; time = (time + step) % 3600; u.time.value = time; u.eye.value.copy(at);
      // streaks as an eye sees them: along the way the drop goes past it, longer the faster it drives
      if (step > 0) { way.copy(at).sub(was).divideScalar(step); if (way.length() > 400) way.set(0, 0, 0); way.clampLength(0, 85); way.subVectors(FALL, way).multiplyScalar(.031); u.blur.value.lerp(way, Math.min(1, step * 8)); } was.copy(at);
    },
    dispose() { if (gone) return; gone = true; on = false; scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
// the flakes of weatherfx.js, each a soft tuft that turns, now lit like the land
export const flakes = (uniforms, box) => new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...light, ...lamp }, transparent: true, depthWrite: false,
  vertexShader: `uniform vec3 eye; uniform float time, amount, shelter; ${LIT} ${LAMP} varying vec4 vC; varying vec3 vTurn;
void main() {
  // A shared gust passes through the loose flakes. Heavy flakes settle
  // faster and wander less. Each seed keeps its path as the eye moves.
  float own = fract(position.x * 7.0), flutter = time * (1.1 + own) + position.y;
  float gust = sin(time * 0.62 + position.y * 0.12);
  vec3 p = position + vec3(time * 1.3 + gust * 1.35 + sin(flutter) * (0.52 - 0.38 * own),
    -time * (0.92 + own * 1.68) + 0.18 * cos(flutter), time * 0.46 + cos(flutter * 0.7 + position.x) * 0.46);
  p = mod(p - eye, ${box}.0) - ${box / 2}.0; float d = length(p), size = 0.48 + 0.33 * own + 0.92 * pow(fract(position.y * 5.3), 3.0);
  float on = step(fract(position.z * 3.7), amount) * (1.0 - smoothstep(14.0, ${box / 2}.0, d)) * smoothstep(0.8, 2.5, d); vec4 view = viewMatrix * vec4(p + eye, 1.0); if (length(view.xyz) < shelter) on = 0.0;
  gl_Position = projectionMatrix * view; float px = projectionMatrix[1][1] * 39.0 * size / max(0.5, -view.z); gl_PointSize = on > 0.0 ? clamp(px, 1.65, 15.0) : 0.0; if (on <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vC = vec4(vec3(0.98, 1.0, 1.04) * (fxSky * 1.25 + fxLand * 0.35 + fxSun * (0.35 + 0.6 * pow(max(dot(normalize(p), fxSunDir), 0.0), 6.0)) + fxLamp * lampOn(p + eye) * 1.6), on * min(1.0, px / 1.9)); vTurn = vec3(position.y * 9.0 + time * (own - 0.5) * 3.0, 0.5 + 0.5 * own, smoothstep(5.0, 10.0, px));
}`,
  fragmentShader: `varying vec4 vC; varying vec3 vTurn;
void main() { vec2 q = (gl_PointCoord - 0.5) * 2.0; float r = length(q), a = atan(q.y, q.x) + vTurn.x, arms = mix(1.0, 0.62 + 0.38 * cos(a * 6.0) * (0.6 + 0.4 * vTurn.y), vTurn.z), k = vC.a * (1.0 - smoothstep(0.15, 1.0, r / max(arms, 0.2))); if (k < 0.01) discard; gl_FragColor = vec4(vC.rgb, min(1.0, k * 1.35));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });

// lightning.js draws its bolt from a few straight pieces; here each is broken again and again, with a hot core, a glow
// and thin twigs
const FINE = 8, TWIGS = 14, LONG = 6;
export function bolt(scene, pieces) {
  const most = pieces * FINE + TWIGS * LONG, at = new THREE.BufferAttribute(new Float32Array(most * 18), 3).setUsage(THREE.DynamicDrawUsage), across = new Float32Array(most * 12), geometry = new THREE.BufferGeometry(), uniforms = { power: { value: 0 } };
  for (let i = 0; i < most; i++) across.set([-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1], i * 12);
  geometry.setAttribute('position', at); geometry.setAttribute('uv', new THREE.BufferAttribute(across, 2));
  const material = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, vertexShader: 'varying float x; void main() { x = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float power; varying float x; void main() { float d = abs(x), core = 1.0 - smoothstep(0.04, 0.13, d), glow = pow(1.0 - d, 3.0); gl_FragColor = vec4(vec3(0.94, 0.96, 1.0) * core + vec3(0.36, 0.42, 0.85) * glow * 0.55, 1.0) * power; }' });
  const mesh = new THREE.Mesh(geometry, material); mesh.name = 'lightning-glow'; mesh.frustumCulled = mesh.visible = false; scene.add(mesh); const r = () => Math.random() - .5;
  function path(k, n, a, b, wa, wb, side, loose) {
    let px = a[0], py = a[1], pz = a[2], pw = wa;
    for (let i = 1; i <= n; i++) { const f = i / n, j = i < n ? loose : 0, off = r() * j, x = a[0] + (b[0] - a[0]) * f + side.x * off, y = a[1] + (b[1] - a[1]) * f + r() * j * .4, z = a[2] + (b[2] - a[2]) * f + side.z * off, w = wa + (wb - wa) * f; at.array.set([px - side.x * pw, py, pz - side.z * pw, px + side.x * pw, py, pz + side.z * pw, x + side.x * w, y, z + side.z * w, px - side.x * pw, py, pz - side.z * pw, x + side.x * w, y, z + side.z * w, x - side.x * w, y, z - side.z * w], (k + i - 1) * 18); px = x; py = y; pz = z; pw = w; }
    return k + n;
  }
  return {
    mesh,
    // from: the old bolt's corners, six for each piece
    strike(from, side) {
      let k = 0; const mid = (i, a, b) => [(from[i + a] + from[i + b]) / 2, (from[i + a + 1] + from[i + b + 1]) / 2, (from[i + a + 2] + from[i + b + 2]) / 2], half = (i, a, b) => Math.hypot(from[i + a] - from[i + b], from[i + a + 2] - from[i + b + 2]) / 2;
      for (let p = 0; p < pieces; p++) { const i = p * 18, a = mid(i, 0, 3), b = mid(i, 6, 15), l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); k = path(k, FINE, a, b, half(i, 0, 3) * 4.5, half(i, 6, 15) * 4.5, side, l * .22); }
      for (let t = 0; t < TWIGS; t++) { const i = Math.floor(Math.random() * pieces) * 18, a = mid(i, 6, 15), w = half(i, 6, 15) * 2, out = (Math.random() < .5 ? -1 : 1) * (20 + 80 * Math.random()); k = path(k, LONG, a, [a[0] + side.x * out, a[1] - 25 - 90 * Math.random(), a[2] + side.z * out], w, w * .2, side, 14); }
      at.needsUpdate = true;
    },
    show(power) { mesh.visible = power > .01; uniforms.power.value = Math.min(1, power * 1.6); },
    dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
