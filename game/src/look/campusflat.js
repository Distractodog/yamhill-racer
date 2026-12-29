// What lies flat on the campus in the detailed look: mown lawn and the soccer field, concrete walks, the brick plaza, bark,
// the running track's rubber, courts, painted lines. Colours are the map's; `wall` says what it is (FLAT), `laid` where a
// place is in its own pattern (metres; the plaza's own directions, across and along a walk).
import * as THREE from '../../vendor/three/three.module.js';
import { onlyLit, shadeStill } from './film.js';
import { NATURAL } from './materials.js';
import { PLAIN_FINISH, PLAIN_PARS } from './plain.js';
import { FINISH, LIGHT, PARS, U, quality } from './surfaces.js';

export const FLAT = { other: 0, turf: 1, walk: 2, paver: 3, bark: 4, rubber: 5, paint: 6, concrete: 7, court: 8, gravel: 9 };
const BODY = plain => `varying float vWall; varying vec2 vLaid;
${NATURAL}
float lkFlatJoint(vec2 q, out float id) {      // bricks laid in a herringbone; how far (in bricks' widths) to the next joint
  vec2 cell = floor(q), f = q - cell; float m = mod(cell.x - cell.y, 4.0); vec2 at = m < 0.5 ? f : m < 1.5 ? f + vec2(1.0, 0.0) : m < 2.5 ? f + vec2(0.0, 1.0) : f, size = m < 1.5 ? vec2(2.0, 1.0) : vec2(1.0, 2.0);
  vec2 o = cell - (m > 0.5 && m < 1.5 ? vec2(1.0, 0.0) : m > 1.5 && m < 2.5 ? vec2(0.0, 1.0) : vec2(0.0)); id = fract(sin(dot(o, vec2(12.9898, 78.233))) * 437.585); vec2 r = min(at, size - at); return min(r.x, r.y);
}
void lkFlats(inout vec3 c, float dist, float snow, inout vec3 bump) {
  dist *= lkNear; vec2 p = vLk.xz, dx = dFdx(p), dy = dFdy(p), wide = fwidth(vLaid); lkSpan(dx, dy); float kind = floor(vWall + 0.5), near = 1.0 - smoothstep(${plain ? '20.0, 80.0' : '45.0, 140.0'}, dist), slow = lkMark(p / 64.0, 6.0).g, spots = lkMark(p / 16.0, 4.0).b;
  ${plain ? 'vec3 t = vec3(1.0);' : 'Surf s = Surf(vec3(1.0), vec2(0.0), 0.5); lkShine = 0.35;'} float wet = lkWet * (1.0 - snow), layer = 8.0, size = 2.0, rough = 0.9, soak = 0.34; vec2 bend = vec2(0.0);
  if (kind < 1.5 && kind > 0.5) {                       // mown grass: its two greens stay, the colour is a lawn's
    layer = 0.0; c = mix(lkNatural(c, p) * 1.22, c * 0.55, 0.42); c *= 0.88 + 0.24 * spots; soak = 0.2;
  } else if (kind < 3.5 && kind > 2.5) {                // brick pavers
    layer = 10.0; float id, w = max(wide.x, wide.y) / 0.105, joint = lkFlatJoint(vLaid / 0.105, id), clear = near * (1.0 - smoothstep(0.25, 0.8, w));
    c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.70) * (0.84 + 0.14 * slow); c *= mix(1.0, (0.86 + 0.28 * id) * mix(0.62, 1.0, smoothstep(0.03, 0.09 + w, joint)), clear); rough = 0.82;
  } else if (kind < 4.5 && kind > 3.5) { layer = 3.0; c *= 0.62; }
  else if (kind < 5.5 && kind > 4.5) { layer = 6.0; size = 1.0; c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.86) * (0.70 + 0.16 * slow + 0.10 * spots); rough = 0.88; }
  else if (kind < 6.5 && kind > 5.5) { layer = 6.0; c = min(c, vec3(0.80)) * vec3(0.80, 0.785, 0.75) * (0.86 + 0.16 * spots); rough = 0.7; }
  else if (kind < 8.5 && kind > 7.5) { layer = 10.0; c *= 0.78 + 0.18 * slow; rough = 0.75; }
  else if (kind > 8.5) { layer = 4.0; c *= 0.9; }
  else {                                                // concrete, on a walk in slabs of a metre and a half
    c = vec3(1.02, 1.0, 0.95) * dot(c, vec3(0.333)) * (0.60 + 0.16 * slow + 0.20 * spots); rough = 0.85;
    if (kind > 1.5 && kind < 2.5) { float f = wide.y + 0.004, j = abs(fract(vLaid.y / 1.5 + 0.5) - 0.5) * 1.5; c *= 1.0 - 0.5 * (1.0 - smoothstep(0.010, 0.010 + f, j)) * clamp(0.02 / f, 0.0, 1.0); vec2 id = vec2(floor(vLaid.y / 1.5), 3.0); c *= 0.95 + 0.10 * fract(sin(dot(id, vec2(12.9, 78.2))) * 437.5); }
  }
  if (near > 0.0) {
    ${plain ? 'c *= lkGrain(layer, p / size, 1.0, near);' : `s = lkFree(layer, p / size, dx / size, dy / size, slow); float strength = kind > 5.5 && kind < 6.5 ? 0.45 : kind > 7.5 && kind < 8.5 ? 0.5 : 0.9; c *= mix(vec3(1.0), s.tint, strength * near); bend = s.n * near * (kind > 0.5 && kind < 1.5 ? 1.0 : 0.5);
    lkAO = mix(1.0, 0.62 + 0.5 * s.h, near * step(0.5, kind) * step(kind, 1.5));`}
  }
  c *= 1.0 - soak * wet;
  ${plain ? '' : 'bump = vec3(bend.x, 0.0, bend.y) * (1.0 - snow) * (1.0 - 0.4 * wet); lkRough = mix(rough, kind > 0.5 && kind < 1.5 ? 0.7 : 0.38, wet); lkF0 = 0.035; lkShine = mix(0.3, 0.9, wet) * (1.0 - snow);'}
}`;
const OUT = /vec3 outgoingLight = [^;]+;/;
export function flat(shader, { snow, snowColor }) {
  const plain = quality.tier === 'plain'; Object.assign(shader.uniforms, U);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLk; uniform vec2 lkAnchor; attribute float wall; attribute vec2 laid; varying float vWall; varying vec2 vLaid;')
    .replace('#include <project_vertex>', '#include <project_vertex>\n\t{ vec4 at = modelMatrix * vec4(transformed, 1.0); vLk = vec3(at.x - lkAnchor.x, at.y, at.z - lkAnchor.y); vWall = wall; vLaid = laid; }');
  shader.fragmentShader = shadeStill(onlyLit(shader.fragmentShader)).replace('#include <lights_lambert_pars_fragment>', plain ? `${PLAIN_PARS}\n${THREE.ShaderChunk.lights_lambert_pars_fragment}\n${BODY(true)}` : `${quality.tier === 'fine' ? '#define LK_FINE\n' : ''}${PARS}\n${LIGHT}\n${BODY(false)}`).replace(OUT, plain ? PLAIN_FINISH : FINISH)
    .replace('#include <normal_fragment_maps>', `
	vec3 lkUp = inverseTransformDirection(normal, viewMatrix), bump = vec3(0.0); float up = lkUp.y, lies = 0.0; if (snowCover > 0.0) lies = ${snow};
	lkFlats(diffuseColor.rgb, length(vViewPosition), lies, bump);
	if (lies > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, ${snowColor} * vec3(0.84, 0.875, 0.92), lies);
	normal = normalize((viewMatrix * vec4(normalize(lkUp + bump), 0.0)).xyz);`);
}
// a geometry from flat triangles (points, linear colours, kinds): all turned upward, lit by the slope of the ground under them
export function flats(P, C, kinds, laidAt, ground) {
  const n = P.length / 3, p = Float32Array.from(P), c = new Uint8Array(n * 3), N = new Int8Array(n * 3), slope = new Map(); for (let i = 0; i < n * 3; i++) c[i] = Math.round(C[i] * 255);
  for (let i = 0; i < n * 3; i += 9) if ((p[i + 5] - p[i + 2]) * (p[i + 6] - p[i]) - (p[i + 3] - p[i]) * (p[i + 8] - p[i + 2]) < 0) for (const a of [p, c]) for (let k = 3; k < 6; k++) { const t = a[i + k]; a[i + k] = a[i + k + 3]; a[i + k + 3] = t; }
  for (let i = 0; i < n * 3; i += 3) { const x = p[i], z = p[i + 2], id = Math.round(x * 4) + ',' + Math.round(z * 4); let s = slope.get(id); if (!s) { const a = ground(x - 1.5, z) - ground(x + 1.5, z), b = ground(x, z - 1.5) - ground(x, z + 1.5), l = Math.hypot(a, 3, b); slope.set(id, s = [a / l * 127, 3 / l * 127, b / l * 127]); } N[i] = s[0]; N[i + 1] = s[1]; N[i + 2] = s[2]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); g.setAttribute('color', new THREE.BufferAttribute(c, 3, true)); return lay(g, kinds, laidAt);
}
// the attributes for a list of flat triangles: kinds as recorded, places from `laidAt(x, z)`
export function lay(geometry, kinds, laidAt) {
  const P = geometry.attributes.position.array, n = P.length / 3, L = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const [a, b] = laidAt(P[i * 3], P[i * 3 + 2], kinds[i]); L[i * 2] = a; L[i * 2 + 1] = b; }
  geometry.setAttribute('wall', new THREE.BufferAttribute(Uint8Array.from(kinds), 1)); geometry.setAttribute('laid', new THREE.BufferAttribute(L, 2)); return geometry;
}
