// What the far land, the sky behind it and the cloud layer share, so that hazed parts of all three meet without an edge.
export const HILLS = 500, BLEND = '0.32';   // m: height of most hills; sine of the angle the sky takes to clear
// Camera heights (m). From MELT[0] up the land and the horizon haze melt into the flat sky colour, all gone at MELT[1].
export const MELT = [10000, 13500];
// Sine of the angle up to which fogged hills can stand in front of the sky, seen from height y: thick haze hides hills
// close by, which stand higher in the view.
export const hazeTop = (y, fogFar) => Math.max(.025, Math.min(.2, (HILLS - y) / fogFar));
// Thick fog has no glow and no far view: 0 when it starts near, 1 in clear air
export const airClear = near => { const f = Math.max(0, Math.min(1, (near - 80) / 100)); return f * f * (3 - 2 * f); };
// The sun's glow (at night the moon's) on the sky and on hazed land alike, so the two still meet without an edge:
// a small bright core, a wide soft halo, and a band along the horizon on its side of the sky.
export const GLOW = `uniform vec3 glowColor, glowDir; uniform float glowPower;
vec3 withGlow(vec3 c, vec3 ray) {
  float d = max(dot(ray, glowDir), 0.0), side = 0.5 + 0.5 * dot(normalize(ray.xz + 1e-5), normalize(glowDir.xz + 1e-5));
  float band = exp(-7.0 * abs(ray.y)) * side * side * (1.0 - smoothstep(0.1, 0.6, glowDir.y));
  return mix(c, glowColor, min(0.92, glowPower * (0.45 * pow(d, 60.0) + 0.42 * pow(d, 7.0) + 0.62 * band)));
}`;
