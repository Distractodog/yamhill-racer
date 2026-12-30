// The detailed look's surfaces for Medium and Low: the same colours and marks as materials.js, one fine picture and no relief,
// shine or mirror. Small on purpose (see quality in surfaces.js).
export const PLAIN_PARS = `
uniform highp sampler2DArray lkColor; uniform sampler2D lkMarks; uniform float lkWet, lkNear; varying vec3 vLk;
float lkPx = 0.0, lkGlint = 0.0, lkRough = 1.0, lkShine = 0.0, lkShare = 0.0;
void lkSpan(vec2 dx, vec2 dy) { lkPx = 0.25 * log2(max(dot(dx, dx) * dot(dy, dy), 1e-16)) + 9.0; }
vec4 lkMark(vec2 uv, float size2) { return textureLod(lkMarks, uv, lkPx - size2); }
// a surface's own picture, size m wide: 1 on average, gone far off
vec3 lkGrain(float layer, vec2 uv, float size2, float near) { return mix(vec3(1.0), 4.0 * textureLod(lkColor, vec3(uv, layer), lkPx + 1.35 - size2).rgb, near); }`;
export const PLAIN_FINISH = 'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;';
export const GROUND_PLAIN = `
void lkGround(inout vec3 c, vec3 up, float snow, float dist, inout vec3 bump) {
  vec2 p = vLk.xz; lkSpan(dFdx(p), dFdy(p)); if (wood > 0.995) return; float top = max(max(c.r, c.g), max(c.b, 1e-4)), low = min(c.r, min(c.g, c.b)), near = (1.0 - smoothstep(20.0, 80.0, dist * lkNear)) * (1.0 - snow);
  float green = smoothstep(-0.02, 0.2, (c.g - max(c.r, c.b)) / top), grey = 1.0 - smoothstep(0.16, 0.34, (top - low) / top), steep = smoothstep(0.86, 0.70, up.y);
  float layer = steep > 0.5 ? 5.0 : grey > 0.5 ? 4.0 : green > 0.5 ? (c.g < 0.11 ? 3.0 : 0.0) : c.r > 0.30 ? 1.0 : 2.0;
  vec3 tint = lkGrain(layer, p / 2.0, 1.0, near); tint = mix(vec3(dot(tint, vec3(0.2126, 0.7152, 0.0722))), tint, 0.62);
  c = mix(lkNatural(c, p), vec3(0.17, 0.145, 0.115), steep * 0.75) * tint * (1.0 - 0.30 * lkWet * (1.0 - snow));
}
void lkSnow(float snow, float dist, inout vec3 bump) {}`;
export const ROAD_PLAIN = `varying vec4 vLane; varying float vKind;
void lkRoad(inout vec3 c, float snow, float dist, inout vec3 bump, vec3 up) {
  vec2 p = vLk.xz; lkSpan(dFdx(p), dFdy(p)); float code = floor(vKind + 0.5), kind = mod(code, 8.0), near = 1.0 - smoothstep(20.0, 80.0, dist * lkNear);
  float hw = vLane.y, lanes = max(1.0, floor(hw / 3.3 + 0.35)), wide = max(hw / lanes, 1.0), x = mod(abs(vLane.x), wide) - wide * 0.5, rut = (abs(x) - min(0.78, wide * 0.27)) / 0.34, ruts = step(0.5, hw) * exp(-rut * rut);
  float age = lkMark(p / 256.0 + 0.4, 8.0).g, spots = lkMark(p / 16.0, 4.0).b;
  if (kind < 1.5) {
    vec3 grain = lkGrain(6.0, p / 2.0, 1.0, near), road = vec3(0.071, 0.077, 0.084) * (0.93 + 0.22 * age) * (0.95 + 0.10 * spots) * (kind < 0.5 ? mix(1.0, clamp(dot(c, vec3(0.333)) / 0.0914, 0.7, 1.35), 0.75) : 1.0) * (1.0 + 0.13 * ruts) * grain;
    c = kind > 0.5 ? mix(road, min(c, vec3(0.80)) * vec3(0.52, 0.49, 0.44) * grain, 0.88 - 0.35 * spots * ruts) : road;
  } else if (kind < 3.5) c = vec3(1.02, 1.0, 0.95) * dot(c, vec3(0.333)) * (0.61 + 0.24 * spots) * lkGrain(8.0, p / 2.0, 1.0, near);
  else { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = kind > 5.5 ? vec3(0.205, 0.185, 0.155) : mix(vec3(l), c, kind < 4.5 ? 0.42 : 0.62) * (0.62 + 0.16 * spots) * (1.0 + 0.12 * ruts); c *= lkGrain(kind > 4.5 && kind < 5.5 ? 7.0 : 4.0, p / 2.0, 1.0, near); }
  c *= 1.0 - 0.44 * lkWet * (1.0 - snow);
}`;
export const WALLS_PLAIN = `varying float vWall; varying vec3 vWorldRay; varying float vWallY;
void lkWalls(inout vec3 c, vec3 n, float dist, inout vec3 bump) {
  float kind = floor(vWall + 0.5), near = 1.0 - smoothstep(30.0, 110.0, dist * lkNear);
  if (kind > 12.5) kind -= 11.0;
  vec2 flat_ = length(n.xz) > 0.02 ? normalize(n.xz) : vec2(0.0, 1.0), q = abs(n.y) > 0.9 ? vLk.xz : vec2(dot(vLk.xz, vec2(flat_.y, -flat_.x)), vLk.y); lkSpan(dFdx(q), dFdy(q));
  float stain = lkMark(q / 16.0, 4.0).g, dirt = 0.90 + 0.22 * (stain - 0.5) + 0.06 * near; vec3 tint = vec3(1.0);
  if (kind < 0.5) dirt = 1.0;
  else if (kind < 1.5) { float t = v_(q) / 0.142; tint = vec3(1.0 - 0.42 * near * smoothstep(0.80, 0.95, fract(t)) * clamp(1.6 - exp2(lkPx - 9.0) * 14.0, 0.0, 1.0)); }
  else if (kind < 2.5) { c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.66) * vec3(0.90, 0.92, 0.95); tint = mix(vec3(1.0), lkGrain(9.0, q, 0.0, near), 0.7); }
  else if (kind < 3.5) tint = lkGrain(10.0, q / 2.0, 1.0, near);
  else if (kind > 5.5 && kind < 6.5) { tint = lkGrain(11.0, q / 2.0, 1.0, near); dirt *= 0.86; }
  else if (kind > 6.5 && kind < 7.5) dirt *= 0.82;
  else if (kind > 7.5 && kind < 8.5) { float r = fract(abs(vNightStart) * 97.31 + 0.13), up = 0.5 + 0.5 * normalize(reflect(normalize(vWorldRay), n)).y; c = mix(c * 0.10, r > 0.62 ? vec3(0.27) : vec3(0.05), 0.85) + vec3(0.05, 0.06, 0.075) * up; dirt = 1.0; }
  c *= tint * dirt * (1.0 - 0.3 * lkWet * smoothstep(-0.2, 0.7, n.y));
}`.replace('v_(q)', 'q.y');
