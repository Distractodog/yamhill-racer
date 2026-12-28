// The detailed look's picture: the scene is drawn into a picture with real light values, then soft shade is added in
// corners, haze over the distance, and the whole is brought to screen colours with a film-like curve and a gentle grade.
import * as THREE from '../../vendor/three/three.module.js';
import { ANCHOR, SKY, U } from './surfaces.js';
import { EXPOSURE, FILM, NIGHT_EXPOSURE, unfilm } from './film.js';
import { skyTone } from '../farterrain.js';

const VERT = 'varying vec2 at; void main() { at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `uniform sampler2D depthMap; uniform vec4 lens;       // lens: projection's x, y, and its two depth terms
float far(vec2 uv) { float z = textureLod(depthMap, uv, 0.0).r; return z >= 1.0 ? 1e6 : lens.w / (z * 2.0 - 1.0 + lens.z); }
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
  vec2 c = textureLod(map, at, 0.0).rg; float sum = c.r, w = 1.0;
  for (float i = -2.0; i <= 1.0; i++) for (float j = -2.0; j <= 1.0; j++) {
    vec2 q = textureLod(map, at + (vec2(i, j) + 0.5) * step1, 0.0).rg; float k = exp(-abs(q.g - c.g) / (0.03 * c.g + 0.02)); sum += q.r * k; w += k;
  }
  gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);
}`;
const FINAL = `varying vec2 at; uniform sampler2D map, shade; uniform vec2 step2; uniform float useShade, exposure, thick, night; uniform mat3 turn;
${DEPTH} ${SKY}
${FILM}
uniform float marching, mirrors; uniform vec3 eye; uniform sampler2D lkMarks; uniform float lkTime, lkRain;
// what stands around a puddle or on the bank, found in the picture itself: nothing off the screen is mirrored.
// The scene's alpha says how strongly a place mirrors: 1 not at all, 1 to 0.5 wet road, 0.5 to 0 water with waves.
vec3 mirrored(vec3 c, float share, float d) {
  bool water = share > 0.5; share = water ? (share - 0.5) * 2.0 : share * 2.0; vec3 p = place(at, d), ray = turn * normalize(p), n = vec3(0.0, 1.0, 0.0);
  vec2 w = (eye + turn * p).xz; float calm = 1.0 / (1.0 + d * 0.05);
  if (water) { vec2 a = textureLod(lkMarks, w / 7.0 + lkTime * vec2(0.011, -0.008), 2.5 + d * 0.03).gb - 0.5, b = textureLod(lkMarks, w.yx / 2.3 + lkTime * vec2(-0.02, 0.013), 3.0 + d * 0.05).gb - 0.5; n.xz += (a * 0.06 + b * 0.035) * (0.35 + 0.65 * calm); }
  else n.xz += (textureLod(lkMarks, w * 1.7 + lkTime * 0.9, 1.0).gb - 0.5) * 0.02 * lkRain * calm;
  vec3 world = reflect(ray, normalize(n)); if (world.y < 0.004) world.y = 0.004; vec3 dir = normalize(world) * turn;      // (turn is a rotation: times it = back into view space)
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), t = 0.25 + d * 0.02, last = 0.0, grow = 1.0 + 0.9 * 16.0 / marching; vec2 hit = vec2(-1.0);
  t *= water ? 1.0 : 0.85 + 0.3 * noise;
  for (float i = 0.0; i < marching; i++) {
    vec3 q = p + dir * t; if (q.z > -0.2) break; vec2 uv = q.xy * lens.xy / -q.z * 0.5 + 0.5; if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break;
    float gap = -q.z - far(uv);
    if (gap > 0.0 && gap < 0.8 + (t - last) * 1.8) {
      float lo = last, hi = t; for (int k = 0; k < 5; k++) { float m = 0.5 * (lo + hi); vec3 v = p + dir * m; vec2 z = v.xy * lens.xy / -v.z * 0.5 + 0.5; if (-v.z > far(z)) { hi = m; uv = z; } else lo = m; }
      hit = uv; break;
    }
    last = t; t = t * grow * 0.72 + 0.12;
  }
  if (hit.x < 0.0) return c;
  vec2 rim = smoothstep(vec2(0.0), vec2(0.08), hit) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - hit);
  return mix(c, min(textureLod(map, hit, 0.0).rgb, vec3(4.0)), min(1.0, share * 1.5) * mirrors * rim.x * rim.y * (1.0 - smoothstep(60.0, 160.0, t)));
}
void main() {
  vec4 seen = texture2D(map, at); vec3 c = min(seen.rgb, vec3(60.0)); float d = far(at);
  if (seen.a < 0.985 && d < 400.0 && marching > 0.0) c = mirrored(c, 1.0 - seen.a, d);
  if (useShade > 0.0 && d < 200.0) {
    float sum = 0.0, w = 1e-4;
    for (int i = 0; i < 4; i++) { vec2 q = textureLod(shade, at + (vec2(i & 1, i >> 1) - 0.5) * step2, 0.0).rg; float k = 1.0 / (0.02 + abs(q.g - d) / d); sum += q.r * k; w += k; }
    // light from the sun reaches into corners: bright places lose less
    float ao = mix(1.0, sum / w, useShade * (1.0 - smoothstep(120.0, 200.0, d)));
    c *= mix(vec3(ao), vec3(1.0), 0.45 * smoothstep(0.25, 1.1, dot(c, vec3(0.333))));
  }
  if (d > 120.0 && d < 1e5) {                         // (nearer there is nothing to see of it)
    vec3 ray = turn * normalize(place(at, 1.0)); float haze = (1.0 - exp((120.0 - d) / thick)) * 0.85;
    c = mix(c, lkAir(vec3(ray.x, max(ray.y, 0.0), ray.z)), haze);
  }
  c = film(c * exposure, night);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}`;

// how much stronger the sun and how much weaker the sky's light is than in the old look, whose picture had no curve
const SUN = 2.15, SKYLIGHT = 0.78;

export function createPipeline({ renderer, scene, camera, sun, atmosphere, graphics }) {
  const size = new THREE.Vector2(), hemi = scene.children.find(o => o.isHemisphereLight);
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  const half = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  const lens = { value: new THREE.Vector4() }, depthMap = { value: target.depthTexture };
  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const ao = pass(AO, { depthMap, lens, step1: { value: new THREE.Vector2() }, dirs: { value: 5 }, taps: { value: 3 } });
  const blur = pass(BLUR, { map: { value: half[0].texture }, step1: ao.uniforms.step1 });
  const final = pass(FINAL, { map: { value: target.texture }, shade: { value: half[1].texture }, depthMap, lens, step2: ao.uniforms.step1, useShade: { value: 1 }, exposure: { value: 1 }, thick: { value: 9000 }, night: { value: 0 }, marching: { value: 0 }, mirrors: { value: 1 }, eye: { value: new THREE.Vector3() }, turn: { value: new THREE.Matrix3() }, ...U });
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
  scene.onBeforeRender = (_, __, view) => { const p = view.projectionMatrix.elements; if (!drawing) return; lens.value.set(p[0], p[5], p[10], p[14]);
    const at = view.matrixWorld.elements, f = final.uniforms; f.turn.value.setFromMatrix4(view.matrixWorld); f.eye.value.set(at[12] - U.lkAnchor.value.x, at[13], at[14] - U.lkAnchor.value.y); };
  let drawing = false; const kept = [new THREE.Color(), new THREE.Color()];

  // ---- the sky as light for shiny things (cars, glass): scene.environment, made again when the sky has changed
  const maker = new THREE.PMREMGenerator(renderer), dome = new THREE.Scene();
  dome.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...U },
    vertexShader: 'varying vec3 ray; void main() { ray = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 ray; uniform sampler2D lkMarks; ${SKY}
void main() { vec3 to = normalize(ray), c = lkAir(vec3(to.x, abs(to.y), to.z));
  float cloud = smoothstep(0.5, 0.75, texture2D(lkMarks, to.xz / (abs(to.y) + 0.25) * 0.11).g);
  c = mix(c, vec3(dot(lkHaze, vec3(0.42))), cloud * 0.35 * smoothstep(0.02, 0.3, to.y));
  gl_FragColor = vec4(mix(lkLand, c, smoothstep(0.0, 0.05, to.y)), 1.0); }` })));
  const tune = { shade: 1, march: 1 };              // for measuring (tools)
  let env = null, made = null, age = 0;
  const colours = [U.lkZenith, U.lkSkyMid, U.lkHaze, U.lkLand, U.lkGlow], sky = () => [...colours.flatMap(u => u.value.toArray()), ...U.lkGlowDir.value.toArray(), U.lkGlowPower.value];
  function environment(dt) {
    age += dt; if (env && age < 1.5) return; age = 0;
    const now = sky(); if (made && now.every((v, i) => Math.abs(v - made[i]) < .025)) return;
    made = now; const old = env; env = maker.fromScene(dome, 0, 1, 20); scene.environment = env.texture; scene.environmentIntensity = 1; old?.dispose();
  }

  // a colour of the sky as it must be before the film curve to come out as chosen
  const toned = c => unfilm(c, atmosphere.cycle.out.look.night);
  let last = performance.now(), calm = 1; const was = new THREE.Vector3();
  function values() {
    const now = performance.now(), dt = Math.min(.1, (now - last) / 1000); last = now;
    const o = atmosphere.cycle.out, L = o.look;
    // Above 250 km/h corner shade and mirrored houses fade out (gone at 400): nobody sees them then, and building the
    // land ahead needs the time. A jump of the camera is not speed.
    const kmh = was.distanceTo(camera.position) / Math.max(dt, .004) * 3.6; was.copy(camera.position);
    if (kmh < 4000) calm += Math.max(-dt * 2, Math.min(dt * 2, Math.min(1, Math.max(0, (400 - kmh) / 150)) - calm));
    toned(U.lkZenith.value.setRGB(...L.zenith)); U.lkSkyMid.value.copy(scene.background?.isColor ? scene.background : U.lkSkyMid.value); U.lkHaze.value.copy(scene.fog.color);
    toned(U.lkGlow.value.setRGB(...L.glow)); U.lkGlowDir.value.fromArray(o.glow); U.lkGlowPower.value = L.shine * o.glowUp;
    U.lkLand.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity * .3).lerp(U.lkHaze.value, .12);
    const eye = camera.position; U.lkAnchor.value.set(Math.round(eye.x / ANCHOR) * ANCHOR, Math.round(eye.z / ANCHOR) * ANCHOR);
    U.lkTime.value = now / 1000 % 3600; U.lkWet.value = atmosphere.wetness; U.lkRain.value = o.kind === 'snow' ? 0 : o.rain;
    const night = final.uniforms.night.value = L.night;
    final.uniforms.exposure.value = EXPOSURE + NIGHT_EXPOSURE * night;
    final.uniforms.thick.value = 15000 - 7000 * Math.min(1, o.rain + o.mist);
    environment(dt);
  }
  return {
    target, uniforms: U, tune, final,
    render(draw) {
      const ratio = graphics.level === 'low' ? 0 : tune.shade; fit();
      const power = [sun.intensity, hemi.intensity], day = 1 - atmosphere.night, fog = scene.fog.color, back = scene.background?.isColor ? scene.background : null;
      kept[0].copy(fog); toned(fog); if (back) { kept[1].copy(back); toned(back); } skyTone.fn = toned;
      U.lkSun.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
      values();
      sun.intensity *= 1 + (SUN - 1) * (.35 + .65 * day); hemi.intensity *= SKYLIGHT;
      drawing = true; renderer.setRenderTarget(target);
      try { draw(); } finally { drawing = false; fog.copy(kept[0]); back?.copy(kept[1]); skyTone.fn = null; [sun.intensity, hemi.intensity] = power; renderer.setRenderTarget(null); }
      const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      final.uniforms.useShade.value = ratio * calm; final.uniforms.marching.value = graphics.level === 'ultra' && calm > .02 ? 26 : tune.march * (calm > .02 ? 16 : 0); final.uniforms.mirrors.value = calm;
      if (ratio * calm > .02) { const ultra = graphics.level === 'ultra'; ao.uniforms.dirs.value = ultra ? 8 : 5; ao.uniforms.taps.value = ultra ? 5 : 3; show(ao, half[0]); show(blur, half[1]); }
      show(final, null); renderer.shadowMap.autoUpdate = auto;
    },
  };
}
