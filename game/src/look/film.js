// The detailed look's film curve and its inverse: the sky's colours are chosen as they should look on the screen, so they
// are brought back through the curve before it is put on the whole picture.
const film1 = x => (x = Math.max(x, 0)) * (2.35 * x + .10) / (x * (2.15 * x + .86) + .13);
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, lum = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
export const EXPOSURE = .92, NIGHT_EXPOSURE = .35;
// GLSL: straight in the middle, a soft shoulder, a short toe; on brightness and on each colour, then the gentle grade:
// cool in the dark, warm in the light, very little of each
export const FILM = `float film1(float x) { x = max(x, 0.0); return (x * (2.35 * x + 0.10)) / (x * (2.15 * x + 0.86) + 0.13); }
vec3 film(vec3 c, float night) {
  float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5), m = film1(l); vec3 each = vec3(film1(c.r), film1(c.g), film1(c.b)), keep = c * (m / l);
  vec3 o = mix(each, keep, 0.35 * (1.0 - smoothstep(0.6, 1.0, m))); o = clamp(mix(o, vec3(m), 0.45 * smoothstep(0.62, 0.98, m)), 0.0, 1.0);
  l = dot(o, vec3(0.2126, 0.7152, 0.0722)); o *= mix(vec3(0.955, 0.995, 1.06), vec3(1.022, 1.0, 0.965), smoothstep(0.02, 0.45, l) * (1.0 - 0.75 * smoothstep(0.6, 0.95, l)));
  return mix(vec3(l), o, 1.06 - 0.12 * night);
}`;
// the same sum in numbers
function film(c, night) {
  let l = Math.max(lum(c), 1e-5); const m = film1(l), k = .35 * (1 - step(.6, 1, m)), w = .45 * step(.62, .98, m);
  const o = c.map(v => { const e = film1(v), q = e + (v * m / l - e) * k; return Math.min(1, Math.max(0, q + (m - q) * w)); });
  l = lum(o); const warm = step(.02, .45, l) * (1 - .75 * step(.6, .95, l)), s = 1.06 - .12 * night;
  return [[.955, 1.022], [.995, 1], [1.06, .965]].map(([a, b], i) => { const v = o[i] * (a + (b - a) * warm); return l + (v - l) * s; });
}
// changes a colour (THREE.Color) into the one that comes out of the picture's curve as it is now
export function unfilm(c, night) {
  const want = [c.r, c.g, c.b].map(v => Math.min(Math.max(v, 0), .96)), x = want.map(v => v * .8 + .002);
  for (let i = 0; i < 14; i++) { const got = film(x, night); for (let k = 0; k < 3; k++) x[k] = Math.min(6, x[k] * ((want[k] + 1e-3) / (Math.max(got[k], 0) + 1e-3)) ** .85); }
  const e = 1 / (EXPOSURE + NIGHT_EXPOSURE * night); return c.setRGB(x[0] * e, x[1] * e, x[2] * e);
}
// near enough for pale colours (clouds)
export const UNFILM = `vec3 unfilm(vec3 y) { y = clamp(y, 0.0, 0.985); vec3 a = 2.35 - 2.15 * y, b = 0.1 - 0.86 * y; return (-b + sqrt(b * b + 0.52 * a * y)) / (2.0 * a) / ${EXPOSURE.toFixed(2)}; }`;
