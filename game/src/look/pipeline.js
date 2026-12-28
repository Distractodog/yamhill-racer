// The detailed look's picture: the scene is drawn into a picture with real light values, then soft shade is added in
// corners, haze over the distance, and the whole is brought to screen colours with a film-like curve and a gentle grade.
import * as THREE from '../../vendor/three/three.module.js';
import { ANCHOR, SKY, U } from './surfaces.js';

const VERT = 'varying vec2 at; void main() { at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `uniform sampler2D depthMap; uniform vec4 lens;       // lens: projection's x, y, and its two depth terms
float far(vec2 uv) { float z = texture2D(depthMap, uv).r; return z >= 1.0 ? 1e6 : lens.w / (z * 2.0 - 1.0 + lens.z); }
vec3 place(vec2 uv, float d) { return vec3((uv * 2.0 - 1.0) / lens.xy * d, -d); }`;

const AO = `varying vec2 at; uniform vec2 step1; uniform float dirs, taps; ${DEPTH}
void main() {
  float d = far(at); if (d > 220.0) { gl_FragColor = vec4(1.0, min(d, 6e4), 0.0, 1.0); return; }
  vec3 p = place(at, d);
  float l = far(at - vec2(step1.x, 0.0)), r = far(at + vec2(step1.x, 0.0)), b = far(at - vec2(0.0, step1.y)), t = far(at + vec2(0.0, step1.y));
  vec3 dx = abs(l - d) < abs(r - d) ? p - place(at - vec2(step1.x, 0.0), l) : place(at + vec2(step1.x, 0.0), r) - p;
  vec3 dy = abs(b - d) < abs(t - d) ? p - place(at - vec2(0.0, step1.y), b) : place(at + vec2(0.0, step1.y), t) - p;
  vec3 n = normalize(cross(dx, dy));
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float reach = 0.9 + d * 0.03, wide = min(reach * lens.y * 0.5 / d, 0.16), open = 0.0;
  for (float i = 0.0; i < dirs; i++) {
    float a = (i + noise) * 6.2831853 / dirs; vec2 dir = vec2(cos(a) * step1.x / step1.y, sin(a)); float most = 0.0;
    for (float k = 0.0; k < taps; k++) {
      float s = (k + 0.35 + 0.65 * fract(noise * 7.31 + i * 0.37)) / taps; vec2 uv = at + dir * wide * s * s;
      vec3 v = place(uv, far(uv)) - p; float q = length(v);
      float up = dot(v, n) / max(q, 1e-3) - 0.07; most = max(most, up * (1.0 - smoothstep(reach * 0.35, reach, q)));
    }
    open += most;
  }
  gl_FragColor = vec4(clamp(1.0 - open / dirs * 1.25, 0.0, 1.0), d, 0.0, 1.0);
}`;
const BLUR = `varying vec2 at; uniform sampler2D map; uniform vec2 step1;
void main() {
  vec2 c = texture2D(map, at).rg; float sum = c.r, w = 1.0;
  for (float i = -2.0; i <= 1.0; i++) for (float j = -2.0; j <= 1.0; j++) {
    vec2 q = texture2D(map, at + (vec2(i, j) + 0.5) * step1).rg; float k = exp(-abs(q.g - c.g) / (0.03 * c.g + 0.02)); sum += q.r * k; w += k;
  }
  gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);
}`;
const FINAL = `varying vec2 at; uniform sampler2D map, shade; uniform vec2 step2; uniform float useShade, exposure, thick, night; uniform mat3 turn;
${DEPTH} ${SKY}
// a film's curve: straight in the middle, a soft shoulder, a short toe; on brightness and on each colour, half and half
float film1(float x) { x = max(x, 0.0); return (x * (2.35 * x + 0.10)) / (x * (2.15 * x + 0.86) + 0.13); }
vec3 film(vec3 c) {
  float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5), m = film1(l); vec3 each = vec3(film1(c.r), film1(c.g), film1(c.b)), keep = c * (m / l);
  vec3 o = mix(each, keep, 0.35 * (1.0 - smoothstep(0.6, 1.0, m))); return clamp(mix(o, vec3(m), 0.45 * smoothstep(0.62, 0.98, m)), 0.0, 1.0);
}
void main() {
  vec3 c = texture2D(map, at).rgb; float d = far(at);
  if (useShade > 0.0 && d < 200.0) {
    float sum = 0.0, w = 1e-4;
    for (int i = 0; i < 4; i++) { vec2 q = texture2D(shade, at + (vec2(i & 1, i >> 1) - 0.5) * step2).rg; float k = 1.0 / (0.02 + abs(q.g - d) / d); sum += q.r * k; w += k; }
    // light from the sun reaches into corners: bright places lose less
    float ao = mix(1.0, sum / w, useShade * (1.0 - smoothstep(120.0, 200.0, d)));
    c *= mix(vec3(ao), vec3(1.0), 0.45 * smoothstep(0.25, 1.1, dot(c, vec3(0.333))));
  }
  if (d < 1e5) {
    vec3 ray = turn * normalize(place(at, 1.0)); float haze = (1.0 - exp(-d / thick)) * 0.85;
    c = mix(c, lkAir(vec3(ray.x, max(ray.y, 0.0), ray.z)), haze);
  }
  c = film(c * exposure);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // cool in the dark, warm in the light, very little of each
  c *= mix(vec3(0.965, 0.995, 1.05), vec3(1.022, 1.0, 0.965), smoothstep(0.02, 0.55, l));
  c = mix(vec3(l), c, 1.06 - 0.12 * night);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}`;

// how much stronger the sun and how much weaker the sky's light is than in the old look, whose picture had no curve
const SUN = 1.75, SKYLIGHT = 0.92;

export function createPipeline({ renderer, scene, camera, sun, atmosphere, graphics }) {
  const size = new THREE.Vector2(), hemi = scene.children.find(o => o.isHemisphereLight);
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  const half = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  const lens = { value: new THREE.Vector4() }, depthMap = { value: target.depthTexture };
  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const ao = pass(AO, { depthMap, lens, step1: { value: new THREE.Vector2() }, dirs: { value: 5 }, taps: { value: 3 } });
  const blur = pass(BLUR, { map: { value: half[0].texture }, step1: ao.uniforms.step1 });
  const final = pass(FINAL, { map: { value: target.texture }, shade: { value: half[1].texture }, depthMap, lens, step2: ao.uniforms.step1, useShade: { value: 1 }, exposure: { value: 1 }, thick: { value: 9000 }, night: { value: 0 }, turn: { value: new THREE.Matrix3() }, ...U });
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), final);
  quad.frustumCulled = false;
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), stage = new THREE.Scene(); stage.add(quad);
  const show = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(stage, flat); };
  let w = 0, h = 0;
  function fit() {
    renderer.getDrawingBufferSize(size); if (size.x === w && size.y === h) return;
    w = size.x; h = size.y; target.setSize(w, h);
    const a = Math.max(1, w >> 1), b = Math.max(1, h >> 1); for (const t of half) t.setSize(a, b);
    ao.uniforms.step1.value.set(1 / a, 1 / b);
  }

  // Materials compiled ahead must be the ones for this picture, not for the screen, or each would compile again when seen.
  const compile = renderer.compile;
  renderer.compile = function (...args) {
    const was = renderer.getRenderTarget(); if (!was) renderer.setRenderTarget(target);
    try { return compile.apply(this, args); } finally { if (!was) renderer.setRenderTarget(null); }
  };
  // the lens as it is while drawing: the far land shifts it (farterrain.js)
  scene.onBeforeRender = (_, __, view) => { const p = view.projectionMatrix.elements; if (drawing) lens.value.set(p[0], p[5], p[10], p[14]); };
  let drawing = false;

  // ---- the sky as light for shiny things (cars, glass): scene.environment, made again when the sky has changed
  const maker = new THREE.PMREMGenerator(renderer), dome = new THREE.Scene();
  dome.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...U },
    vertexShader: 'varying vec3 ray; void main() { ray = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 ray; uniform sampler2D lkMarks; ${SKY}
void main() { vec3 to = normalize(ray), c = lkAir(vec3(to.x, abs(to.y), to.z));
  float cloud = smoothstep(0.5, 0.75, texture2D(lkMarks, to.xz / (abs(to.y) + 0.25) * 0.11).g);
  c = mix(c, vec3(dot(lkHaze, vec3(0.42))), cloud * 0.35 * smoothstep(0.02, 0.3, to.y));
  gl_FragColor = vec4(mix(lkLand, c, smoothstep(0.0, 0.05, to.y)), 1.0); }` })));
  let env = null, made = null, age = 0;
  const colours = [U.lkZenith, U.lkSkyMid, U.lkHaze, U.lkLand, U.lkGlow], sky = () => [...colours.flatMap(u => u.value.toArray()), ...U.lkGlowDir.value.toArray(), U.lkGlowPower.value];
  function environment(dt) {
    age += dt; if (env && age < 1.5) return; age = 0;
    const now = sky(); if (made && now.every((v, i) => Math.abs(v - made[i]) < .025)) return;
    made = now; const old = env; env = maker.fromScene(dome, 0, 1, 20); scene.environment = env.texture; scene.environmentIntensity = 1; old?.dispose();
  }

  let last = performance.now();
  function values() {
    const now = performance.now(), dt = Math.min(.1, (now - last) / 1000); last = now;
    const o = atmosphere.cycle.out, L = o.look;
    U.lkZenith.value.setRGB(...L.zenith); U.lkSkyMid.value.copy(scene.background?.isColor ? scene.background : U.lkSkyMid.value); U.lkHaze.value.copy(scene.fog.color);
    U.lkGlow.value.setRGB(...L.glow); U.lkGlowDir.value.fromArray(o.glow); U.lkGlowPower.value = L.shine * o.glowUp;
    U.lkLand.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity * .3).lerp(U.lkHaze.value, .12);
    const eye = camera.position; U.lkAnchor.value.set(Math.round(eye.x / ANCHOR) * ANCHOR, Math.round(eye.z / ANCHOR) * ANCHOR);
    U.lkTime.value = now / 1000 % 3600; U.lkWet.value = atmosphere.wetness; U.lkRain.value = o.kind === 'snow' ? 0 : o.rain;
    const night = final.uniforms.night.value = L.night;
    final.uniforms.exposure.value = .92 + .35 * night;
    final.uniforms.thick.value = 15000 - 7000 * Math.min(1, o.rain + o.mist);
    environment(dt);
  }
  return {
    target, uniforms: U,
    render(draw) {
      const ratio = graphics.level === 'low' ? 0 : 1; fit();
      const power = [sun.intensity, hemi.intensity], day = 1 - atmosphere.night;
      values();
      sun.intensity *= 1 + (SUN - 1) * (.35 + .65 * day); hemi.intensity *= SKYLIGHT;
      drawing = true; renderer.setRenderTarget(target);
      try { draw(); } finally { drawing = false; [sun.intensity, hemi.intensity] = power; renderer.setRenderTarget(null); }
      const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      final.uniforms.useShade.value = ratio;
      if (ratio) { const ultra = graphics.level === 'ultra'; ao.uniforms.dirs.value = ultra ? 8 : 5; ao.uniforms.taps.value = ultra ? 5 : 3; show(ao, half[0]); show(blur, half[1]); }
      show(final, null); renderer.shadowMap.autoUpdate = auto;
    },
  };
}
