// Screen-space reflection on high and ultra. The road writes wetness into
// alpha. Sample along the projected reflection, allowing more vertical spread
// for lights than for the shapes of houses and vehicles.
export const WET_MIRROR = `
uniform float wetNight;
vec3 wetMirror(vec3 base, float wet, float depth) {
  vec3 p = place(at, depth), ray = turn * p;
  vec2 w = eye.xz + ray.xz;
  vec2 ripple = textureLod(lkMarks, w * vec2(1.6, 2.1), 1.1 + 0.026 * depth).gb - 0.5;
  float grain = textureLod(lkMarks, w * 0.33, 1.0 + depth * 0.02).b - 0.5;
  // The far end of a reflected ray projected into the picture. At fraction
  // f along this segment, a reflecting surface would see depth / (1 - f).
  vec3 refl = vec3(ray.x, -ray.y, ray.z) * turn;
  vec2 end = 0.5 + 0.5 * lens.xy * refl.xy / max(-refl.z, 0.01);
  vec2 path = end - at;
  float spread = mix(1.0, 0.38, wet);
  path += (ripple * 0.044 + grain * 0.025) * spread;
  float jitter = ripple.y + grain * 0.6;
  float count = wetNight > 0.02 ? 13.0 : 6.0;
  vec3 reflected = vec3(0.0), glint = vec3(0.0);
  float found = 0.0;
  for (float i = 0.0; i < count; i++) {
    float f = (i + 0.46 + 0.86 * jitter) / count;
    vec2 uv = at + path * f;
    if (uv.y > 1.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0) break;
    vec4 sampleAt = textureLod(map, uv, 0.0);
    float z = far(uv);
    float err = abs(f - 1.0 + depth / z);
    float hit = (1.0 - smoothstep(0.025, 0.145, err)) * smoothstep(0.94, 1.0, sampleAt.a);
    reflected += sampleAt.rgb * hit;
    found += hit;
    float power = max(sampleAt.r, max(sampleAt.g, sampleAt.b));
    float bright = smoothstep(0.46, 0.91, power);
    glint += sampleAt.rgb * bright * (1.0 - smoothstep(0.055, 0.52, err));
  }
  float shade = mix(0.27, 0.51, wetNight) * (0.74 + 0.72 * grain + ripple.x * 0.36);
  float mirror = clamp(wet * shade, 0.0, 0.8) * smoothstep(0.0, 0.13, length(path));
  vec3 colour = mix(base, reflected / max(1.0, found), mirror * min(1.0, found));
  return colour + glint * mirror * wetNight * 0.44;
}`;
