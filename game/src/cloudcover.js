// The closed cloud cover of rain, snow, thunderstorms and cloudy days: one layer at a true height that can be flown
// through. Two camera-following sheets, its underside and its top, share one grid that is fine near the camera and
// coarse far out. The graphics card shapes them from a small noise picture; the same sums here (shapeAt) tell how deep in
// cloud the camera is. `cover` 0..1: none, broken clouds (both sheets meet along their edges), closed from CLOSED up.
// Each corner glides into the place it has on the coarser grid before that takes over, so nothing pops or tears.
// Weather, light and fog around the camera: daycycle.js view(). tools/cloudcover_test.mjs.
import * as THREE from 'three';
import { cloudTexture } from './cloudtexture.js';
import { fxLook } from './fxlook.js';
import { GLOW, MELT, airClear, hazeTop } from './skyglow.js';

// Heights in m above sea level. The highest ground is 941 m (Trask country), 1,095 m on the bigger map: with trees and a
// hill's worth of air to spare the lowest cloud stays clear of all of it.
export const MIDDLE = 1380, BELOW = [50, 50], ABOVE = [95, 105];      // m from the middle: at least, and up to this much more
export const LOWEST = MIDDLE - BELOW[0] - BELOW[1], HIGHEST = MIDDLE + ABOVE[0] + ABOVE[1];
const TOWER = 440;                 // m of extra headroom in a thunderstorm
const MIST = 80, DEEP = 20;          // m: the white closes in over MIST outside the layer, complete DEEP before it
export const CLOSED = .8;            // from this cover up there are no holes
const N = 128;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const smooth = (v, a, b) => { const f = clamp((v - a) / (b - a)); return f * f * (3 - 2 * f); };

const NOISE = new Uint8Array(N * N * 4);
{ let s = 20231; for (let i = 0; i < NOISE.length; i++) NOISE[i] = (s = s * 16807 % 2147483647) >> 8; }
function noise(x, z, channel) {
  const a = Math.floor(x), b = Math.floor(z), f = x - a, g = z - b, at = (i, j) => NOISE[((j & N - 1) * N + (i & N - 1)) * 4 + channel];
  return ((at(a, b) * (1 - f) + at(a + 1, b) * f) * (1 - g) + (at(a, b + 1) * (1 - f) + at(a + 1, b + 1) * f) * g) / 255;
}
// The layer over one spot (x, z in the drifting frame of the clouds): solid 0..1, and its bottom and top. As in SHAPE.
export function shapeAt(x, z, cover, bumps = 1, storm = 0) {
  const u = .8 * x + .6 * z, v = -.6 * x + .8 * z, wide = noise(x / 2100, z / 2100, 2), small = noise(u / 620, v / 620, 3);
  const solid = smooth(.45 * wide + .55 * small - (1 - 1.3 * cover), 0, .28), heap = Math.abs(2 * noise(u / 480, v / 480, 0) - 1), dome = heap * (2 - heap);
  const head = storm * TOWER * smooth(.68 * wide + .32 * small, .42, .8) * (.76 + .24 * dome);
  return { solid, bottom: MIDDLE - solid * (BELOW[0] + BELOW[1] * small), top: MIDDLE + solid * (ABOVE[0] + ABOVE[1] * bumps * (.6 * dome + .4 * wide) + head) };
}
// How the camera stands to the layer: above 0..1 (0 under it, 1 over it: changes only inside), white 0..1 (in cloud)
export function standing(y, shape, out = {}) {
  out.above = smooth(y, LOWEST + 50, HIGHEST - 60);
  out.white = shape.solid * smooth(y, shape.bottom - MIST - DEEP, shape.bottom - DEEP) * (1 - smooth(y, shape.top + DEEP, shape.top + DEEP + MIST));
  return out;
}
// Rain, snow and lightning wait for enough cloud to fall from.
export const falling = cover => smooth(cover, .45, .8);

// Square rings of cells, each ring's twice as big as the last. x, z: corner in m; y: its ring's cell size;
// pair: for a corner the next ring does not have, the way to the two corners of that ring it lies between.
export function gridGeometry(cell, half, rings) {
  const position = [], pair = [], index = [];
  for (let k = 0; k < rings; k++) {
    const c = cell * 2 ** k, row = half * 2 + 1, base = position.length / 3;
    for (let i = -half; i <= half; i++) for (let j = -half; j <= half; j++) {
      position.push(j * c, c, i * c);
      const oddX = j & 1, oddZ = i & 1;
      pair.push(oddX ? c : 0, oddZ ? (oddX ? -c : c) : 0);
    }
    for (let i = 0; i < half * 2; i++) for (let j = 0; j < half * 2; j++) {
      if (k && i >= half / 2 && i < half * 1.5 && j >= half / 2 && j < half * 1.5) continue;
      const a = base + i * row + j, b = a + 1, d = a + row, e = d + 1;
      index.push(a, d, b, b, d, e);        // the diagonal runs from +x to +z, as `pair` does
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('pair', new THREE.Float32BufferAttribute(pair, 2));
  g.setIndex(index);
  return g;
}
export const GRIDS = { full: { cell: 160, half: 32, rings: 4 }, low: { cell: 440, half: 12, rings: 4 } };

const n1 = v => v.toFixed(1), SHAPE = `
uniform sampler2D noise; uniform vec2 origin, shift; uniform vec4 grid; uniform float cover, bumps, eyeY, storm;
attribute vec2 pair; varying vec3 vRel;
#ifdef TOP
varying vec2 vSlope;
#endif
 varying float vSolid, vTone;
vec4 look(vec2 p) { return texture2D(noise, (p + 0.5) / ${n1(N)}); }
// a corner of the grid, pushed off its place so no rows show
vec2 corner(vec2 at, float c) { return at + origin + 0.3 * c * (look(floor((at + origin) / grid.x + 0.5)).rg * 2.0 - 1.0); }
// x: cover left over an edge, y: height, z: tone
vec3 shape(vec2 p) {
  vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * p;
  float wide = look(p / 2100.0).b, small = look(q / 620.0).a, left = 0.45 * wide + 0.55 * small - (1.0 - 1.3 * cover), solid = smoothstep(0.0, 0.28, left);
#ifdef TOP
  float heap = abs(2.0 * look(q / 480.0).r - 1.0), up = 0.6 * heap * (2.0 - heap) + 0.4 * wide;      // round heaps with creases between
  float head = storm * ${n1(TOWER)} * smoothstep(0.42, 0.8, 0.68 * wide + 0.32 * small) * (0.76 + 0.24 * heap * (2.0 - heap));
  return vec3(left, ${n1(MIDDLE)} + solid * (${n1(ABOVE[0])} + ${n1(ABOVE[1])} * bumps * up + head), up);
#else
  return vec3(left, ${n1(MIDDLE)} - solid * (${n1(BELOW[0])} + ${n1(BELOW[1])} * small), 0.35 * wide + 0.4 * small + 0.25 * look(q / 420.0).g);
#endif
}
void main() {
  float c = position.y, far = max(abs(position.x + shift.x), abs(position.z + shift.y)), end = grid.y * c - grid.z;
  float glide = c < grid.w ? smoothstep(0.85 * end, end, far) : 0.0;
  vec2 at = position.xz, p = corner(at, c), a = corner(at + pair, 2.0 * c), b = corner(at - pair, 2.0 * c);
  vec3 s = mix(shape(p), 0.5 * (shape(a) + shape(b)), glide); p = mix(p, 0.5 * (a + b), glide);
#ifdef TOP
  float e = 0.6 * c; vSlope = (vec2(shape(p + vec2(e, 0.0)).y, shape(p + vec2(0.0, e)).y) - s.y) / e;
#endif
  vRel = vec3(p.x - origin.x + shift.x, s.y - eyeY, p.y - origin.y + shift.y); vSolid = s.x; vTone = s.z;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vRel, 1.0);
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999999);      // drawn even beyond a near far plane; behind far hills too, seen from a seat (near plane 6 cm)
}`;
const PAINT = `
uniform sampler2D turbulence;
uniform vec2 origin, shift;
uniform float rain, snow, detailed, wetCloud, storm;
uniform vec3 source;
float puff(vec2 p) { return texture2D(turbulence, p).r - 0.5; }
uniform vec3 sky, haze, bellyLight, bellyDark, sunColor, sunDir, hemiColor; uniform float fogNear, fogFar, low, white, melt, flash, cover;
varying vec3 vRel; varying float vSolid, vTone;
#ifdef TOP
varying vec2 vSlope;
#endif
${GLOW}
void main() {
  if (cover <= 0.005) discard;
  float broken = 1.0 - smoothstep(0.63, ${n1(CLOSED)}, cover), opacity = 1.0;
  // Coordinates stay fixed to the wind even when the grid recentres or the camera turns.
  vec2 anchor = origin - shift, p = anchor + vRel.xz;
  float d = length(vRel); vec3 ray = vRel / d, n = normalize(cross(dFdx(vRel), dFdy(vRel))), c;
  if (n.y < 0.0) n = -n;
#ifdef TOP
  // soft, with the facets just showing; the slopes count for more than they are, and light goes some way into the shaded sides
  vec2 slope = 2.6 * mix(n.xz / n.y, -vSlope, 0.65 + 0.35 * broken); n = normalize(vec3(slope.x, 1.0, slope.y));
  float sun = max(0.0, (dot(n, sunDir) + 0.5) / 1.5);
  c = (sunColor * sun + hemiColor * (0.6 + 0.3 * n.y)) * 0.29 * mix(0.74, 1.08, smoothstep(0.15, 0.8, vTone)) * vec3(0.975, 0.99, 1.035);
  if (wetCloud > 0.0) {
    // The detailed renderer boosts the direct light for scenery. Keep white
    // cloud in range, with blue fill on the side turned away from the sun.
    vec2 uv = p * 0.00044;
    float small = puff(uv.yx * 3.7), lobes = puff(uv + small * 0.04);
    float light = smoothstep(-0.24, 0.3, lobes + small * 0.39 + vTone * 0.3 - 0.15);
    float relief = clamp(0.5 + 0.5 * dot(normalize(vec3(-vSlope.x, 1.0, -vSlope.y)), sunDir), 0.0, 1.0);
    vec3 fill = hemiColor * vec3(0.55, 0.62, 0.73);
    vec3 direct = sunColor * mix(0.21, 0.10, detailed) * (0.17 + 0.83 * relief);
    vec3 whiteTop = (fill + direct) * (0.405 + 0.31 * light + 0.20 * relief);
    c = mix(c, whiteTop, wetCloud);
  }
  c = mix(c, withGlow(haze, ray), max(smoothstep(fogNear, fogFar, d), 0.85 * smoothstep(-0.06, -0.008, ray.y)));
  if (broken > 0.0) {
    float billow = puff(p * 0.00027);
    opacity = mix(1.0, smoothstep(-0.19, 0.24, vSolid + 0.56 * billow), broken);
  }
#else
  float t = smoothstep(0.2, 0.75, vTone) * 1.15 + 1.6 * (n.x * 0.7 + n.z * 0.5);
  c = mix(bellyDark, bellyLight, clamp(t, -0.45, 1.5)) * (1.0 + 0.25 * (1.0 - smoothstep(0.0, 0.3, vSolid)));
  if (rain > 0.0 || broken > 0.0) {
    // A high veil and shreds of lower cloud at different depths. Bend their
    // contours with smaller eddies. Extinction softens both into the horizon.
    vec2 q = p * vec2(0.000083, 0.000115);
    float warp = puff(q.yx * 2.7), veil = puff(q + warp * 0.11);
    vec2 base = (anchor + 0.68 * vRel.xz) * vec2(0.00018, 0.00026);
    float torn = puff(base + vec2(warp, veil) * 0.13);
    float wisps = detailed > 0.5 ? puff(base.yx * 3.1 - torn * 0.055) : 0.0;
    float cloud = smoothstep(-0.18, 0.24, torn + 0.45 * veil + 0.29 * wisps);
    float light = clamp(0.48 + veil * 0.59 + 0.22 * warp - 0.29 * cloud + 0.08 * wisps, 0.0, 1.0);
    vec3 deck = mix(bellyDark * 0.87, bellyLight * 1.06, light);
    deck *= 0.75 + 0.49 * smoothstep(0.15, 0.85, vTone);
    // Let the wind-torn underside define the edge. The coarse grid gives
    // broad banks their position, without cutting silhouettes into the sky.
    if (broken > 0.0) {
      float bank = mix(1.3 * cover - 0.43, vSolid, 0.40);
      float density = bank + 0.75 * torn + 0.36 * veil + 0.33 * wisps;
      opacity = mix(1.0, smoothstep(-0.32, 0.26, density) * smoothstep(0.005, 0.17, cover), broken);
      c = mix(c, deck * (1.18 - 0.18 * cloud), broken);
    }
    // Looking through a band of wind-swept rain, not across the cloud plane.
    // A cylindrical sample avoids a longitude seam or streaks converging overhead.
    if (rain > 0.0) {
      vec2 band = (anchor + 3900.0 * ray.xz) * 0.00026 + vec2(0.09, -0.04) * ray.y;
      float shower = puff(band) + 0.34 * puff(band * 4.2);
      float curtain = smoothstep(-0.07, 0.26, shower) * (1.0 - smoothstep(0.08, 0.42 + shower * 0.4, ray.y));
      deck = mix(deck, haze * 0.37, curtain * 0.65);
      deck = mix(haze * (0.83 - 0.20 * curtain), deck, smoothstep(0.03, 0.46, ray.y));
      c = mix(c, deck, rain);
    }
  }
  if (snow > 0.0) {
    vec2 bank = p * vec2(0.00013, 0.00017);
    float high = puff(bank), scud = puff(bank.yx * 2.7 + high * 0.09);
    vec3 frost = mix(bellyDark, bellyLight, clamp(0.45 + high + 0.48 * scud, 0.0, 1.0));
    c = mix(c, mix(haze, frost, smoothstep(0.03, 0.54, ray.y)), snow);
  }
  if (flash > 0.0) {
    vec3 fire = source - cameraPosition;
    float cone = max(0.0, dot(ray, normalize(fire)));
    float radiance = 0.042 + 0.37 * pow(cone, 8.0) + 1.1 * pow(cone, 55.0);
    c += vec3(0.72, 0.81, 1.0) * flash * radiance * (0.62 + vTone * 0.65);
  }
  c = mix(withGlow(haze, ray), c, smoothstep(min(low, 0.08) * (1.0 - rain), min(low, 0.08) + 0.26 - rain * 0.11, ray.y));
#endif
  gl_FragColor = vec4(mix(c, haze, white), opacity);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(sky, 1.0)).rgb, melt);
}`;

export function createCloudCover({ scene, sun, hemi, sunDirection }) {
  const texture = new THREE.DataTexture(NOISE, N, N); texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;
  const v = value => ({ value });
  const uniforms = { noise: v(texture), turbulence: v(cloudTexture()), detailed: v(fxLook() ? 1 : 0), rain: v(0), snow: v(0), wetCloud: v(0), storm: v(0), source: v(new THREE.Vector3()), origin: v(new THREE.Vector2()), shift: v(new THREE.Vector2()), grid: v(new THREE.Vector4()), cover: v(0), bumps: v(1), eyeY: v(0),
    sky: v(scene.background), haze: v(scene.fog?.color || scene.background), bellyLight: v(new THREE.Color()), bellyDark: v(new THREE.Color()), sunColor: v(new THREE.Color()),
    sunDir: v(new THREE.Vector3(0, 1, 0)), hemiColor: v(new THREE.Color()), fogNear: v(1), fogFar: v(1000), low: v(0), white: v(0), melt: v(0), flash: v(0),
    glowColor: v(new THREE.Color()), glowDir: v(new THREE.Vector3(0, 1, 0)), glowPower: v(0) };
  const grids = {}, geometry = name => grids[name] ||= gridGeometry(GRIDS[name].cell, GRIDS[name].half, GRIDS[name].rings);
  let grid = 'full', driftX = 0, driftZ = 0, cover = 0, primed = 0, look = null, disposed = false;
  const u = uniforms, stand = { above: 0, white: 0 };
  // The camera and the fog are final only when the picture is drawn.
  function place(renderer, _, camera) {
    const at = camera.position, G = GRIDS[grid], step = G.cell * 2 ** (G.rings - 1), x = at.x - driftX, z = at.z - driftZ;
    const ox = Math.round(x / step) * step, oz = Math.round(z / step) * step;
    u.origin.value.set(ox, oz); u.shift.value.set(ox - x, oz - z); u.eyeY.value = at.y;
    u.grid.value.set(G.cell, G.half, step / 2, step);
    if (scene.fog) { u.fogNear.value = scene.fog.near; u.fogFar.value = scene.fog.far; u.low.value = hazeTop(at.y, scene.fog.far); }
    // Low sees 5 km of land, but the tops it flies over further: they cost nothing more
    if (grid === 'low' && at.y > HIGHEST) u.fogFar.value = Math.max(u.fogFar.value, 18000 * smooth(at.y, HIGHEST, HIGHEST + 1500));
    u.melt.value = smooth(at.y, MELT[0], MELT[1]);
    if (sun) u.sunColor.value.copy(sun.color).multiplyScalar(sun.intensity);
    if (hemi) u.hemiColor.value.copy(hemi.color).multiplyScalar(hemi.intensity);
    if (sunDirection) u.sunDir.value.copy(sunDirection);
  }
  const sheet = top => {
    const material = new THREE.ShaderMaterial({ name: top ? 'cloud-top' : 'cloud-underside', uniforms, defines: top ? { TOP: 1 } : {}, vertexShader: SHAPE, fragmentShader: PAINT,
      side: top ? THREE.FrontSide : THREE.BackSide, fog: false, toneMapped: false });
    const mesh = new THREE.Mesh(geometry('full'), material); mesh.name = material.name; mesh.frustumCulled = false; mesh.visible = false; mesh.raycast = () => {};
    // The top first of all, so nothing under it is painted for nothing; the underside after the land and the vehicles.
    mesh.renderOrder = top ? -900 : 900; mesh.onBeforeRender = place; scene.add(mesh); return mesh;
  };
  const top = sheet(true), under = sheet(false);
  return {
    top, under, uniforms,
    get cover() { return cover; },
    // carried along by the wind (clouds.js)
    move(dx, dz) { driftX += dx; driftZ += dz; },
    // where a camera at (x, y, z) stands: { above, white }
    stand(x, y, z, amount) { return standing(y, shapeAt(x - driftX, z - driftZ, amount, u.bumps.value, u.storm.value), stand); },
    // no part of the ground can be seen from height y
    hides: y => !disposed && top.visible && cover >= CLOSED && y > HIGHEST + DEEP && y < MELT[1],
    update(out, y, shown, low, flash, source) {
      if (disposed) return;
      cover = out.cover; look = out.look;
      const on = shown && cover > .005 && y < MELT[1];
      // the first two pictures of the game draw it empty, so its shaders are ready before the first cloud
      const ready = primed < 2 && ++primed;
      top.visible = !!ready || on && y > LOWEST; under.visible = !!ready || on && y < HIGHEST;
      if (!on) { u.cover.value = 0; return; }
      // Blend broken cover over the stars, discs and small clouds. Return
      // closed cover to its original opaque pass, including early depth tests.
      const broken = cover < CLOSED;
      if (under.material.transparent !== broken) {
        top.material.transparent = under.material.transparent = broken;
        top.material.depthWrite = under.material.depthWrite = !broken;
        top.renderOrder = broken ? 0.2 : -900;
        under.renderOrder = broken ? 0.25 : 900;
      }
      const want = low ? 'low' : 'full';
      if (want !== grid) { grid = want; top.geometry = under.geometry = geometry(grid); u.bumps.value = low ? .5 : 1; }
      u.rain.value = out.streaks; u.snow.value = out.flakes; u.wetCloud.value = out.wetCloud; u.storm.value = out.thunder;
      if (source) u.source.value.copy(source);
      u.cover.value = cover; u.white.value = out.white; u.flash.value = flash;
      const lift = 1 + .5 * (1 - cover);          // broken clouds are thinner: lighter
      u.bellyLight.value.setRGB(...out.belly).multiplyScalar(1.08 * lift); u.bellyDark.value.setRGB(...out.bellyDark).multiplyScalar(lift);
      u.glowColor.value.setRGB(...look.glow); u.glowDir.value.fromArray(out.glow); u.glowPower.value = look.shine * out.glowUp * airClear(look.near);
    },
    dispose() {
      if (disposed) return; disposed = true;
      scene.remove(top, under); top.material.dispose(); under.material.dispose(); Object.values(grids).forEach(g => g.dispose()); texture.dispose(); u.turbulence.value.dispose();
    },
  };
}
