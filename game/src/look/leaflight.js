// Light on trees, short: a wood is many layers of leaves over each other, and every layer pays for each word of its shader
// (one long shader for everything is also run slowly as a whole). So sun, shade and haze are worked out at the corners of
// the cards, where a wood has far fewer points than pixels, and a pixel only looks up its leaf and adds up. Used by the
// near trees (foliage.js) and their pictures (impostors.js), so both agree. Same sums as three.js's Lambert material with
// groundlook.js's far shade and film.js's curve; the lamps of a vehicle are still worked out pixel by pixel, while they are on.
import { lookUniforms, shadeUniforms, SNOW_COLOR } from '../groundlook.js';
import { HAZE } from './film.js';
import { U } from './surfaces.js';

export const leafUniforms = shader => Object.assign(shader.uniforms, lookUniforms, shadeUniforms, { lkAbove: U.lkAbove, lkBelow: U.lkBelow });

// lfSun: the sun on the surface (cosine), its glow through the leaves, how much of it gets here, how level the surface is
export const VERTEX = `
#include <common>
#include <lights_pars_begin>
uniform float seasonSome; uniform vec3 seasonTreeA, seasonTreeB, seasonOther;
varying vec4 lfSun; varying vec3 lfView, lfNormal; varying float lfFog;
#ifdef USE_FOG
uniform float fogNear, fogFar;
#endif
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
#include <packing>
struct DirectionalLightShadow { float shadowIntensity; float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; };
uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ]; uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
uniform float farShade; uniform highp sampler2DShadow farShadeMap; uniform mat4 farShadeMatrix;
float leafTap(vec3 at, vec2 off, float lift) { return step(at.z - lift, unpackRGBAToDepth(textureLod(directionalShadowMap[0], at.xy + off, 0.0))); }
// top: over the tree. The far shade is one value for a tree. Trees throw their sharp shadow from one flat picture each: a crown
// must not catch its own, nor another's with a straight edge, so the six looks go 3 to 9 m towards the sun.
float leafShade(vec3 world, vec3 top) {
  float open = 1.0; vec3 p = (farShadeMatrix * vec4(top, 1.0)).xyz; vec2 rim = abs(p.xy - 0.5);
  float w = farShade > 0.0 ? farShade * (1.0 - smoothstep(0.40, 0.5, max(rim.x, rim.y))) : 0.0; if (w > 0.0) open = mix(1.0, texture(farShadeMap, p), w);
  vec4 q = directionalShadowMatrix[0] * vec4(world, 1.0); q.xyz /= q.w; q.z += directionalLightShadows[0].shadowBias;
  if (receiveShadow && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 && q.z <= 1.0) {
    vec2 e = 4.0 / directionalLightShadows[0].shadowMapSize;
    float s = leafTap(q.xyz, vec2(-e.x, 0.0), 0.015) + leafTap(q.xyz, vec2(0.0, 2.0 * e.y), 0.021) + leafTap(q.xyz, vec2(e.x, -e.y), 0.027) + leafTap(q.xyz, vec2(2.0 * e.x, e.y), 0.033) + leafTap(q.xyz, vec2(0.0), 0.039) + leafTap(q.xyz, e, 0.045);
    open *= mix(1.0, s / 6.0, directionalLightShadows[0].shadowIntensity);
  }
  return open;
}
#else
float leafShade(vec3 world, vec3 top) { return 1.0; }
#endif
vec3 leafSunWay() { return inverseTransformDirection(directionalLights[0].direction, viewMatrix); }
// everything at a corner; n: its direction, in the world. The place on the screen comes from here too.
void leafAtCorner(vec3 world, vec3 lit, vec3 n, vec3 top) {
  vec4 seen = viewMatrix * vec4(world, 1.0); gl_Position = projectionMatrix * seen; lfView = seen.xyz; lfNormal = (viewMatrix * vec4(n, 0.0)).xyz;
  vec3 sun = leafSunWay(); lfSun = vec4(dot(n, sun), 0.42 * pow(saturate(dot(normalize(world - cameraPosition), sun)), 5.0), leafShade(lit, top), n.y);
  lfFog = 0.0;
  #ifdef USE_FOG
    lfFog = smoothstep(fogNear, fogFar, -seen.z); lfFog = ${HAZE('lfFog', '-seen.z')};
  #endif
}`;
export const FRAGMENT = `
#include <common>
#include <lights_pars_begin>
uniform vec3 lkAbove, lkBelow; uniform float snowCover;
varying vec4 lfSun; varying vec3 lfView, lfNormal; varying float lfFog;
#ifdef USE_FOG
uniform vec3 fogColor;
#endif
// light: softer round the crown than on a wall, and a warm glow through the leaves when the sun stands behind
vec3 leafFront(float d, float glow, float leafy) { return vec3(mix(saturate(d), saturate((d + 0.30) / 1.30), leafy)) + leafy * (0.16 * saturate(0.5 - d * 0.5) + glow) * vec3(1.15, 1.25, 0.55); }
vec3 leafLamps(float leafy) {
  vec3 sum = vec3(0.0);
  #if NUM_SPOT_LIGHTS > 0
    if (spotLights[0].color.r + spotLights[0].color.g + spotLights[0].color.b > 0.0) {
      IncidentLight l; getSpotLightInfo(spotLights[0], lfView, l);
      sum = l.color * leafFront(dot(normalize(lfNormal), l.direction), 0.42 * pow(saturate(dot(normalize(lfView), l.direction)), 5.0), leafy);
    }
  #endif
  return sum;
}
// the scanned leaves are paler than a wood is: deeper and a little less yellow, the light ones most; not under snow
vec3 leafDeep(vec3 c, float leafy) { return c * mix(vec3(0.70, 0.76, 0.80) * (1.0 - 0.9 * min(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.3)), vec3(1.0), max(snowCover, 1.0 - smoothstep(0.0, 0.25, leafy))); }
vec3 treeSnow(vec3 c, float leafy, float up) { return snowCover > 0.0 ? mix(c, ${SNOW_COLOR}, snowCover * smoothstep(0.04, 0.64, up) * (leafy > 0.5 ? 0.16 + 0.81 * smoothstep(0.014, 0.083, dot(c, vec3(0.3, 0.6, 0.1))) : 0.54)) : c; }
// c: its own colour; d: the sun on it (cosine); up: how level it is; a: how much of the pixel it covers
vec4 leafColour(vec3 c, float leafy, float d, float up, float a) {
  vec3 sky = lkAbove, land = lkBelow, sun = directionalLights[0].color * lfSun.z * leafFront(d, lfSun.y, leafy) + ambientLightColor + leafLamps(leafy);
  #if NUM_HEMI_LIGHTS > 0
    sky += hemisphereLights[0].skyColor * RECIPROCAL_PI; land += hemisphereLights[0].groundColor * RECIPROCAL_PI;
  #endif
  vec4 o = vec4(c * (sun * RECIPROCAL_PI + mix(land, sky, 0.5 + 0.5 * up)), a);
  #ifdef TONE_MAPPING
    o.rgb = toneMapping(o.rgb);
  #endif
  o = linearToOutputTexel(o);
  #ifdef USE_FOG
    o.rgb = mix(o.rgb, fogColor, lfFog);
  #endif
  return o;
}`;
