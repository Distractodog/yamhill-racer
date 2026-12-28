// The detailed look's film curve and its inverse. Every material puts the curve on its own light as the last step before
// screen colours (filmChunks), so the picture is an ordinary one, cheap to smooth and to blend, not one of real light
// values. What is chosen as it should look on the screen (sky, clouds, fog, glows: toneMapped false) stays as it is;
// where a material mirrors it, unfilm() brings it back through the curve.
import * as THREE from '../../vendor/three/three.module.js';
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
// Into three.js's own shader pieces, before any material of the look is compiled. The curve comes with renderer.toneMapping
// = CustomToneMapping (pipeline.js), the night with the exposure. Haze over the distance comes with the fog: thin at first,
// the fog's colour, some of it from 120 m on.
// fog, with a thin haze that begins long before it
export const HAZE = (fog, far) => `1.0 - ( 1.0 - ${fog} ) * ( 0.15 + 0.85 * exp( min( 120.0 - ${far}, 0.0 ) / 8000.0 ) )`;
// The headlight is worked out only while it is on; without it a clear day pays for it in every pixel.
export function onlyLit(src) {
  const a = src.indexOf('spotLight = spotLights[ i ];'), b = src.indexOf('#pragma unroll_loop_end', a), end = src.lastIndexOf('}', b); if (a < 0 || b < 0) return src;
  const from = a + 'spotLight = spotLights[ i ];'.length;
  return src.slice(0, from) + ' if ( spotLight.color.r + spotLight.color.g + spotLight.color.b > 0.0 ) {' + src.slice(from, end) + '}\n\t' + src.slice(end);
}
// the far shade (groundlook.js) without measuring slopes, so its branch is one
export const shadeStill = src => src.replace('texture(farShadeMap, vFarShade)', 'textureLod(farShadeMap, vFarShade, 0.0)');
export function filmChunks() {
  const C = THREE.ShaderChunk; C.lights_fragment_begin = onlyLit(C.lights_fragment_begin);
  // Soft shadow edges are the mean of 16 places on the shadow picture. Six of them, one in every row and column, tell first
  // whether there is an edge here at all: nearly everywhere there is none.
  const soft = C.shadowmap_pars_fragment.indexOf('SHADOWMAP_TYPE_PCF_SOFT'), sum = C.shadowmap_pars_fragment.indexOf('shadow = (', soft), done = C.shadowmap_pars_fragment.indexOf('( 1.0 / 9.0 );', sum) + 14;
  if (soft < 0 || sum < 0 || done < 14) throw Error('three.js has changed');
  const PLACES = [[-1, 0], [0, 2], [1, -1], [2, 1], [0, 0], [1, 1]], at = ([x, y], i) => `texture2DCompare( shadowMap, uv + texelSize * vec2( ${x}.0, ${y}.0 ), shadowCoord.z + yrLift( ${i}.0 ) )`;
  // Trees throw their shadow from one flat picture each (impostors.js). A crown must not catch its own, nor another's with a
  // straight edge: on leaves the six look a different way (3 to 9 m) towards the sun each.
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, sum) + `float some = ${PLACES.map(at).join(' + ')};
			#ifdef YR_LEAF
			shadow = some / 6.0;      // between leaves nobody sees the difference
			#else
			if ( some < 0.5 ) shadow = 0.0; else if ( some < 5.5 ) ${C.shadowmap_pars_fragment.slice(sum, done)}
			#endif
` + C.shadowmap_pars_fragment.slice(done);
  C.shadowmap_pars_fragment = `#ifdef YR_LEAF
#define yrLift( i ) ( - 0.015 - 0.006 * i )
#else
#define yrLift( i ) 0.0
#endif
${C.shadowmap_pars_fragment}`.replace('unpackRGBAToDepth( texture2D( depths, uv ) )', 'unpackRGBAToDepth( textureLod( depths, uv, 0.0 ) )');      // (no slopes needed: they may not stand in a branch)
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
    `${FILM}\nvec3 CustomToneMapping( vec3 color ) {return film( min( color, vec3( 60.0 ) ) * toneMappingExposure, clamp( ( toneMappingExposure - ${EXPOSURE.toFixed(2)} ) / ${NIGHT_EXPOSURE.toFixed(2)}, 0.0, 1.0 ) ); }`);
  C.fog_fragment = C.fog_fragment.replace('gl_FragColor.rgb = mix(', `#ifdef TONE_MAPPING
		fogFactor = ${HAZE('fogFactor', 'vFogDepth')};
	#endif
	gl_FragColor.rgb = mix(`);
  if (!C.tonemapping_pars_fragment.includes('film(') || !C.fog_fragment.includes('TONE_MAPPING')) throw Error('three.js has changed');
}
