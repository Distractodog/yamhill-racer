// The detailed look's clouds: every cloud of clouds.js is one soft picture turned to the camera, made of noise and lit
// from the sun's side (it is flat: nothing inside it is computed in depth). Same places, sizes and drift as before.
import * as THREE from '../../vendor/three/three.module.js';
import { U } from './surfaces.js';
import { UNFILM } from './film.js';

const VERT = `varying vec2 at; varying vec2 seed; varying float away; varying vec2 toSun;
uniform vec3 lkGlowDir;
void main() {
  vec4 mid = modelMatrix * instanceMatrix * vec4(0.0, 0.42, 0.0, 1.0);
  float wide = length(instanceMatrix[0].xyz), high = length(instanceMatrix[1].xyz), turn = atan(instanceMatrix[0].z, instanceMatrix[0].x);
  vec3 f = mid.xyz - cameraPosition; away = length(f); f /= max(away, 1e-3);
  vec3 side = normalize(cross(f, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0)), rise = cross(side, f);
  float tall = mix(high * 0.95, wide * 0.8, f.y * f.y);         // from below its breadth shows, not its height
  at = position.xy; seed = fract(vec2(turn * 0.731, turn * 1.973 + wide / max(high, 1e-3) * 0.317));
  toSun = vec2(dot(lkGlowDir, side), dot(lkGlowDir, rise));
  gl_Position = projectionMatrix * viewMatrix * vec4(mid.xyz + side * position.x * wide * 1.5 + rise * position.y * tall * 1.5, 1.0);
}`;
const FRAG = `varying vec2 at; varying vec2 seed; varying float away; varying vec2 toSun;
uniform sampler2D lkMarks; uniform vec3 color, emissive, top, under, lkSun; uniform float opacity, thin, lkGlowPower; uniform vec2 near;
${UNFILM}
float thick(vec2 p) {
  float big = texture2D(lkMarks, seed + p * vec2(0.13, 0.11)).g, small = texture2D(lkMarks, seed.yx + p * 0.31).b, fine = texture2D(lkMarks, seed + p * 0.62).g;
  float d; if (thin > 0.5) { vec2 q = seed + vec2(p.x * 0.05, p.y * 0.22 + p.x * p.x * 0.03); float s = texture2D(lkMarks, q).g; d = (1.0 - dot(p, p)) * 0.9 * smoothstep(0.42, 0.75, s * 0.7 + fine * 0.3); }
  else { float low = p.y < -0.12 ? 2.3 : 1.05;                         // heaped above, nearly level below
  d = 0.86 - length(vec2(p.x, (p.y + 0.12) * low)) + (big - 0.5) * 1.25 + (small - 0.5) * 0.55 + (fine - 0.5) * 0.26; }
  return d;
}
void main() {
  float edge = 1.0 - smoothstep(0.72, 1.0, length(at)); if (edge <= 0.0) discard;
  float d = thick(at), a = smoothstep(0.04, thin > 0.5 ? 1.1 : 0.60, d) * edge; if (a < 0.004) discard;
  // how much cloud lies towards the sun
  vec2 go = toSun * 0.16; float front = max(thick(at + go), 0.0) + 0.8 * max(thick(at + go * 2.2), 0.0);
  float light = exp(-1.25 * front) * 0.75 + 0.25 * (at.y * 0.5 + 0.5), lining = (1.0 - smoothstep(0.1, 0.6, d)) * lkGlowPower * smoothstep(0.55, 1.0, 1.0 - length(toSun));
  vec3 c = mix(under, top, clamp(light * 1.15 + 0.12, 0.0, 1.0)) * (emissive * 1.15 + color * lkSun * (0.30 + 0.62 * light)) + lkSun * lining * 0.35;
  gl_FragColor = vec4(unfilm(min(c, vec3(0.93))), a * opacity * smoothstep(near.x, near.y, away));
}`;
const quad = new THREE.BufferGeometry();
quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);

// for one layer of clouds.js: its material (tinted there through color, emissive and opacity) and shape; null: as before
export function clouds(layer) {
  if (layer.shape === 'patch') return null;
  const uniforms = { lkMarks: U.lkMarks, lkSun: U.lkSun, lkGlowDir: U.lkGlowDir, lkGlowPower: U.lkGlowPower, color: { value: new THREE.Color() }, emissive: { value: new THREE.Color() },
    opacity: { value: layer.opacity ?? 1 }, top: { value: new THREE.Color(layer.top) }, under: { value: new THREE.Color(layer.under).multiplyScalar(.82) }, thin: { value: layer.shape === 'streak' ? 1 : 0 }, near: { value: new THREE.Vector2(40, 260) } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.color = uniforms.color.value; material.emissive = uniforms.emissive.value;
  Object.defineProperty(material, 'opacity', { get: () => uniforms.opacity.value, set: v => { if (material.uniforms) uniforms.opacity.value = v; } });
  return { material, geometry: () => quad.clone() };
}
