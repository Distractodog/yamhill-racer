// Nearby rain, one reusable line buffer and one draw call. Cosmetic only.
import * as THREE from 'three';
import { fxLook } from './fxlook.js';
const WIDTH = 44, HEIGHT = 30, COUNT = 360, OPACITY = .35;
// m round the eye that stay dry: more than 0 only in the seat of a closed cabin (main.js). Measured from where the picture is
// really drawn from, which at speed is metres ahead of where the drops were last placed.
export const shelter = { value: 0 };
const wrap = (n, span) => ((n % span) + span) % span - span / 2;
export function createRain({ scene, count = COUNT } = {}) {
  const n = Number.isFinite(count) ? Math.max(1, Math.min(COUNT, Math.floor(count))) : COUNT;
  if (fxLook()) return fxLook().rain({ scene, count: n, shelter });      // the detailed look
  const previous = new THREE.Vector3(), motion = new THREE.Vector3();
  const seeds = new Float32Array(n * 3), positions = new Float32Array(n * 6);
  let seed = 419, time = 0, enabled = false, disposed = false;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) { seeds[i * 3] = random() * WIDTH; seeds[i * 3 + 1] = random() * HEIGHT; seeds[i * 3 + 2] = random() * WIDTH; }
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage); geometry.setAttribute('position', position);
  const material = new THREE.LineBasicMaterial({ color: '#c1d7df', transparent: true, opacity: OPACITY, depthWrite: false, fog: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.shelter = shelter;
    shader.vertexShader = 'varying vec3 vDrop;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vDrop = mvPosition.xyz;');
    shader.fragmentShader = 'uniform float shelter; varying vec3 vDrop;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (length(vDrop) < shelter) discard;');
  };
  const mesh = new THREE.LineSegments(geometry, material); mesh.name = 'nearby-rain'; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 2;
  scene.add(mesh);
  // 0..1: a shower fading in / out thins the streaks; none = no buffer work and no draw
  function setAmount(value) {
    if (disposed) return;
    const a = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    enabled = a > .01; mesh.visible = enabled; material.opacity = OPACITY * a;
  }
  return {
    get active() { return enabled; },
    get count() { return n; },
    setEnabled(value) { setAmount(value ? 1 : 0); },
    setAmount,
    update(dt, camera) {
      if (!enabled || disposed || !camera) return;
      const at = camera.position || camera;
      if (!Number.isFinite(at.x) || !Number.isFinite(at.y) || !Number.isFinite(at.z)) return;
      const step = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) : 0;
      time = (time + step) % 3600;
      motion.subVectors(at, previous); previous.copy(at);
      if (step > 0 && motion.lengthSq() < 160000 * step * step) motion.divideScalar(step).clampLength(0, 65);
      else motion.set(0, 0, 0);
      motion.multiplyScalar(.035);
      mesh.position.copy(at);
      for (let i = 0; i < n; i++) {
        const j = i * 3, k = i * 6;
        // Subtract camera position before wrapping: drops stay in world space as the car moves.
        const x = wrap(seeds[j] + time * 1.8 - at.x, WIDTH), y = wrap(seeds[j + 1] - time * 19 - at.y, HEIGHT) + 5, z = wrap(seeds[j + 2] + time * .6 - at.z, WIDTH);
        positions[k] = x; positions[k + 1] = y; positions[k + 2] = z;
        positions[k + 3] = x - .063 + motion.x; positions[k + 4] = y + .665 + motion.y; positions[k + 5] = z - .021 + motion.z;
      }
      position.needsUpdate = true;
    },
    dispose() { if (disposed) return; disposed = true; enabled = false; scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
// Snowflakes: the same idea, but the graphics card moves them, so a frame only sets a few numbers.
const FLAKES = 1500, BOX = 46;
export function createSnowfall({ scene }) {
  const seeds = new Float32Array((fxLook() ? 24000 : FLAKES) * 3), geometry = new THREE.BufferGeometry();
  let seed = 733, time = 0;
  for (let i = 0; i < seeds.length; i++) seeds[i] = ((seed = (seed * 16807) % 2147483647) / 2147483647) * BOX;
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const velocity = new THREE.Vector3(), delta = new THREE.Vector3();
  const uniforms = { eye: { value: new THREE.Vector3() }, velocity: { value: velocity }, time: { value: 0 }, amount: { value: 0 }, light: { value: new THREE.Color(1, 1, 1) }, shelter };
  const material = fxLook()?.flakes(uniforms, BOX) || new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false,
    vertexShader: `uniform vec3 eye; uniform float time, amount, shelter; varying float vAlpha;
      void main() {
        vec3 p = position + vec3(time * 1.4 + sin(time * 0.9 + position.y) * 0.7, -time * (2.6 + fract(position.x * 7.0) * 1.6), time * 0.5 + cos(time * 0.7 + position.x) * 0.7);
        p = mod(p - eye, ${BOX}.0) - ${BOX / 2}.0;            // stays put in the world while the box moves with the camera
        float d = length(p);
        vAlpha = step(fract(position.z * 3.7), amount) * (1.0 - smoothstep(11.0, ${BOX / 2}.0, d)) * smoothstep(0.8, 2.5, d);
        vec4 view = viewMatrix * vec4(p + eye, 1.0); if (length(view.xyz) < shelter) vAlpha = 0.0;
        gl_Position = projectionMatrix * view; gl_PointSize = clamp(55.0 / max(0.5, -view.z), 1.5, 9.0);
      }`,
    fragmentShader: `uniform vec3 light; varying float vAlpha;
      void main() { float r = length(gl_PointCoord - 0.5); if (r > 0.5 || vAlpha <= 0.0) discard;
        gl_FragColor = vec4(light, vAlpha * 0.9 * (1.0 - smoothstep(0.25, 0.5, r)));
        #include <colorspace_fragment>
      }` });
  const mesh = new THREE.Points(geometry, material); mesh.name = 'nearby-snow'; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 2; scene.add(mesh);
  return {
    get active() { return mesh.visible; },
    setAmount(v) { const a = Math.max(0, Math.min(1, v || 0)); uniforms.amount.value = a; mesh.visible = a > .01; },
    update(dt, camera, light) {
      if (!mesh.visible) return;
      time = (time + Math.max(0, Math.min(.1, dt || 0))) % 3600; uniforms.time.value = time;
      const at = camera.position || camera, step = Math.min(.1, dt);
      if (step > 0) {
        delta.subVectors(at, uniforms.eye.value).divideScalar(step);
        if (delta.lengthSq() > 400 * 400) delta.set(0, 0, 0);
        velocity.lerp(delta.clampLength(0, 92), Math.min(1, step * 13));
      }
      uniforms.eye.value.copy(at); if (light) uniforms.light.value.copy(light);
    },
    dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
