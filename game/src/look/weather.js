// Rain, snowflakes and lightning of the detailed look: drawn by the graphics chip from a few numbers a frame, lit by the sky and
// by the headlights, so they are dim at night and bright in the beam. Used by weatherfx.js and lightning.js.
import * as THREE from '../../vendor/three/three.module.js';
import { LIT, lamp, light, fxHost } from './fxlight.js';
import { quality } from './surfaces.js';

const BOX = [36, 24, 36], FALL = new THREE.Vector3(1.8, -13, .6), DROPS = { fine: 8300, plain: 1400 };
const LAMP = `uniform vec3 fxLamp, fxLampAt, fxLampWay; uniform vec4 fxLampCone;
float lampOn(vec3 at) { vec3 d = at - fxLampAt; float l = max(length(d), 0.001); return fxLampCone.w * smoothstep(fxLampCone.x, fxLampCone.y, dot(d, fxLampWay) / l) * pow(max(0.0, 1.0 - l / fxLampCone.z), 2.0); }`;
const RAIN_VS = `attribute vec3 seed; uniform vec3 eye, blur, forward; uniform float time, amount, shelter, wipers; ${LIT} ${LAMP} varying vec2 vAt, vBead; varying vec4 vC;
void main() {
  // Use a subset of the same quads for the wet lens in a closed cabin. Place
  // them behind the dash, mirrors and pillars so only the view outside gets wet.
  vBead = vec2(0.0);
  if (shelter > 0.0 && seed.z < 0.21) {
    float size = fract(seed.y * 37.0), period = 0.08 + 0.31 * seed.z + size * 0.14;
    float age = fract(time * period + seed.x * 17.0);
    float run = smoothstep(0.79, 0.97, size) * smoothstep(0.19, 0.98, age);
    float phase = seed.x * 65.0;
    vec2 at = (seed.xy - 0.5) * 2.12;
    at += vec2(0.011 * sin(run * 7.0 + phase) + at.x * 0.035, -0.62) * run;
    float tail = smoothstep(0.0, 0.27, run) * (1.0 - smoothstep(0.72, 1.0, run));
    vec2 uv = vec2(position.x * 2.0, position.y * (2.0 + 18.0 * tail) - 1.0);
    float radius = 0.0037 + size * size * 0.012;
    float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
    float fade = smoothstep(0.0, 0.055, age) * (1.0 - smoothstep(0.79, 1.0, age));
    if (wipers > 0.0) {
      // One central blade on the race car, two overlapping arcs on the rally
      // car. Leave a few fine beads inside the swept area between passes.
      vec3 facing = mat3(viewMatrix) * forward;
      vec2 pos = vec2(at.x * aspect, at.y) - facing.xy * projectionMatrix[1][1];
      float x = wipers < 1.5 ? pos.x : abs(pos.x) - 0.39;
      float r = length(vec2(x, pos.y + 0.25));
      float arc = smoothstep(0.03, 0.10, pos.y + 0.25) * (1.0 - smoothstep(0.56, 0.61, r));
      float clean = arc * smoothstep(0.64, 0.97, -facing.z);
      fade *= 1.0 - clean * (0.64 + 0.36 * smoothstep(0.3, 0.8, size));
    }
    at += uv * vec2(1.0 / aspect, 1.14) * radius;
    vec4 plane = projectionMatrix * vec4(0.0, 0.0, -1.85, 1.0);
    gl_Position = vec4(at * plane.w, plane.zw);
    vC = vec4(fxSky + fxSun * 0.15, -fade * amount * (0.56 + size * 0.43));
    vBead = vec2(phase, 1.0 + 18.0 * tail);
    vAt = uv; return;
  }
  vec3 box = vec3(${BOX.map(v => v.toFixed(1)).join(', ')});
  float distant = step(0.68, fract(seed.x * 39.7));
  box *= 1.0 + 0.76 * distant;
  // Speed must be independent of initial height, or the whole shower
  // converges on one horizontal plane a few seconds after it starts.
  float speed = fract(seed.x * 37.7 + seed.z * 13.13);
  vec3 p = mod(seed * box + vec3(${FALL.x}, ${FALL.y.toFixed(1)}, ${FALL.z}) * time * (0.76 + 0.48 * speed) - eye, box) - box * 0.5;
  vec3 a = p + eye, view = -normalize(p), side = normalize(cross(blur, view));
  float d = length(p), soft = 1.0 - smoothstep(1.4, 6.0, d);
  float wide = d * (0.00135 + 0.0005 * seed.y + 0.003 * soft);
  vec4 mid = viewMatrix * vec4(a, 1.0);
  float edge = max(d / box.x, abs(p.y) / box.y);
  float on = step(fract(seed.x * 91.7), amount) * (1.0 - smoothstep(0.34, 0.49, edge)) * smoothstep(0.9, 2.9, d);
  vec3 trail = blur * (0.48 + seed.y * 0.78) * (1.0 - soft * 0.47);
  // Cap angular length for the closest drops at the sides of the view.
  vec3 dv = mat3(viewMatrix) * trail;
  float depth = max(-mid.z, 0.1);
  float span = length(dv.xy + dv.z * mid.xy / depth) * projectionMatrix[1][1];
  trail *= min(1.0, 0.094 * depth / max(span, 0.0001));
  if (length(mid.xyz) < shelter + length(trail) * 0.5) on = 0.0;
  gl_Position = on <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(a + trail * (position.y - 0.5) + side * (position.x * wide * 2.2), 1.0);
  vAt = vec2(position.x * 2.0, position.y);
  // In darkness a drop catches light mainly inside a beam. The angular width
  // broadens nearby, spreading the same light over the blurred footprint.
  float beam = lampOn(a), day = smoothstep(0.09, 0.39, fxSky.g);
  vec3 c = fxSky * 1.48 + fxLand * 0.22 + fxSun * 0.18 + fxLamp * beam * 3.4;
  float alpha = (0.22 + 0.32 * seed.y) * (1.0 - 0.55 * soft) * mix(1.0, 0.59, distant);
  vC = vec4(c, on * alpha * (0.22 + day * 0.78 + min(1.0, beam * 3.0)));
}`;
const RAIN_FS = `varying vec2 vAt, vBead; varying vec4 vC;
void main() {
  if (vBead.y > 0.0) {
    float y = vAt.y, path = vBead.x - 0.64 * y;
    float x = vAt.x - (sin(path) - sin(vBead.x)) * 0.19 * smoothstep(0.0, 2.0, y);
    float r = length(vec2(x * (1.0 + y * 0.17), y));
    float rim = smoothstep(0.48, 0.88, r);
    float lens = (1.0 - smoothstep(0.69, 1.0, r)) * (0.33 + 0.55 * rim);
    float width = 0.34 + 0.08 * sin(2.2 * path);
    float trail = (1.0 - smoothstep(0.06, width, abs(x))) * smoothstep(0.46, 1.0, y)
      * (1.0 - smoothstep(0.16, 1.0, y / vBead.y));
    float glint = 1.0 - smoothstep(0.0, 0.39, distance(vAt, vec2(-0.28, 0.48)));
    float sky = 1.0 - smoothstep(-0.54, -0.08, y);
    vec3 water = vC.rgb * (0.015 + 1.94 * sky + 3.6 * glint + trail * smoothstep(-0.08, 0.13, x));
    gl_FragColor = vec4(water, -vC.a * (lens + glint * 0.42 + 0.48 * trail));
  } else {
    float a = vC.a * exp(-2.75 * vAt.x * vAt.x) * smoothstep(0.0, 0.32, vAt.y) * (1.0 - smoothstep(0.38, 1.0, vAt.y));
    gl_FragColor = vec4(vC.rgb, a);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function rain({ scene, count, shelter }) {
  const n = quality.tier === 'plain' ? DROPS.plain : DROPS.fine, geometry = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(n * 3); let s = 419, time = 0, on = false, gone = false;
  for (let i = 0; i < seeds.length; i++) seeds[i] = (s = (s * 16807) % 2147483647) / 2147483647;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); geometry.setIndex([0, 1, 2, 0, 2, 3]); geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 3)); geometry.instanceCount = n;
  const u = { forward: { value: new THREE.Vector3() }, wipers: { value: 0 }, eye: { value: new THREE.Vector3() }, blur: { value: new THREE.Vector3(0, -1, 0) }, time: { value: 0 }, amount: { value: 0 }, shelter };
  const material = new THREE.ShaderMaterial({ uniforms: { ...u, ...light, ...lamp }, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geometry, material); mesh.name = 'nearby-rain'; mesh.frustumCulled = mesh.visible = false; mesh.renderOrder = 4; scene.add(mesh);
  const was = new THREE.Vector3(), way = new THREE.Vector3(), setAmount = v => { if (gone) return; const a = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0; on = a > .01; mesh.visible = on; u.amount.value = a; };
  return {
    get active() { return on; }, get count() { return count; }, setEnabled(v) { setAmount(v ? 1 : 0); }, setAmount,
    update(dt, camera) {
      if (!on || gone || !camera) return; const at = camera.position || camera; if (!Number.isFinite(at.x + at.y + at.z)) return;
      const step = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) : 0; time = (time + step) % 3600; u.time.value = time; u.eye.value.copy(at);
      const model = fxHost.effects?.model, type = model?.userData?.cabinType;
      u.wipers.value = type === 'race' ? 1 : type === 'rally' ? 2 : 0;
      if (u.wipers.value) u.forward.value.setFromMatrixColumn(model.matrixWorld, 2).normalize();
      // streaks as an eye sees them: along the way the drop goes past it, longer the faster it drives
      if (step > 0) { way.copy(at).sub(was).divideScalar(step); if (way.length() > 400) way.set(0, 0, 0); way.clampLength(0, 85); way.subVectors(FALL, way).multiplyScalar(.016); u.blur.value.lerp(way, Math.min(1, step * 8)); } was.copy(at);
    },
    dispose() { if (gone) return; gone = true; on = false; scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
// A nearby flake is out of focus. Farther out, many small flakes soften the
// view. Project a short exposure of the relative motion into each point sprite.
export const flakes = (uniforms, box) => new THREE.ShaderMaterial({
  uniforms: { ...uniforms, ...light, ...lamp }, transparent: true, depthWrite: false,
  vertexShader: `
    uniform vec3 eye, velocity;
    uniform float time, amount, shelter;
    ${LIT} ${LAMP}
    varying vec4 vC, vPath;
    varying vec2 vShape;
    void main() {
      float own = fract(position.x * 7.0), seed = fract(position.y * 5.3);
      float broad = step(0.60, fract(position.x * 3.39));
      float span = ${box}.0 * (1.0 + broad * 0.68);
      float spin = time * (1.1 + own) + position.y, gust = sin(time * 0.62 + position.y * 0.12);
      vec3 fall = vec3(1.32 + 0.42 * own, -0.88 - own * 1.54, 0.46);
      vec3 drift = vec3(gust * 1.35 + sin(spin) * (0.55 - 0.38 * own),
        0.23 * cos(spin), cos(spin * 0.7 + position.x) * 0.56);
      vec3 p = mod(position * (span / ${box}.0) + time * fall + drift - eye, span) - span * 0.5;
      float d = length(p);
      vec3 v = (viewMatrix * vec4(eye + p, 1.0)).xyz;
      float fade = smoothstep(0.36, 1.45, d) * (1.0 - smoothstep(0.36, 0.5, d / span));
      if (fade <= 0.0 || v.z > -0.2 || length(v) < shelter || fract(position.z * 3.7) > amount) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return;
      }
      gl_Position = projectionMatrix * vec4(v, 1.0);
      float scale = projectionMatrix[1][1] / -v.z;
      float blur = 1.0 - smoothstep(0.85, 5.0, d);
      float diam = clamp(scale * (11.0 + 43.0 * seed * seed * seed) + 9.0 * blur, 1.96, 37.0);
      vec3 dv = mat3(viewMatrix) * (fall - velocity);
      vec2 movement = (dv.xy - dv.z * v.xy / v.z) * vec2(1.0, -1.0) * scale * 2.6;
      float trail = min(length(movement), 18.0);
      gl_PointSize = diam + trail;
      vPath = vec4(movement / max(length(movement), 0.0001), trail / diam, gl_PointSize / diam);
      vShape = vec2(spin, blur);
      float beam = lampOn(eye + p);
      vec3 c = fxSky * 1.43 + fxLand * 0.4 + fxSun * 0.4 + fxLamp * beam * 2.0;
      float opacity = (0.59 + 0.40 * own) * (1.0 - 0.52 * blur) / (1.0 + 0.28 * trail / diam);
      vC = vec4(c, fade * opacity);
    }`,
  fragmentShader: `
    varying vec4 vC, vPath;
    varying vec2 vShape;
    void main() {
      vec2 p = (gl_PointCoord - 0.5) * (2.0 * vPath.w);
      float along = dot(p, vPath.xy);
      p -= vPath.xy * clamp(along, -vPath.z, vPath.z);
      vec2 axis = vec2(sin(vShape.x), cos(vShape.x));
      float lobe = dot(p, axis);
      // Outside the flake an elongated sprite can reach many radii.
      // Bound the distortion so the squared distance cannot turn negative.
      float r2 = dot(p, p) + (0.65 + 0.43 * clamp(lobe, -1.0, 1.0)) * lobe * lobe;
      float soft = mix(2.9, 4.5, vShape.y);
      float alpha = exp(-soft * r2) * (1.0 - smoothstep(0.52, 1.0, r2));
      gl_FragColor = vec4(vC.rgb, alpha * vC.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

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
