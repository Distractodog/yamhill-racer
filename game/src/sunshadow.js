// The near sun map in both looks. Apply once, before materials compile.
export function prepareSunShadow(C) {
  // Nine comparisons with quadratic B-spline weights. The outer weight reaches zero as
  // its texel leaves the kernel. Testing six fixed places for an early exit used to drop
  // partial coverage a square at a time, especially along tyres and the truck's cage.
  const src = C.shadowmap_pars_fragment, soft = src.indexOf('SHADOWMAP_TYPE_PCF_SOFT');
  const start = src.indexOf('vec2 texelSize', soft), end = src.indexOf('#elif', start);
  if (soft < 0 || start < 0 || end < 0) throw Error('three.js has changed');
  const row = y => [-1, 0, 1].map(x => `texture2DCompare( shadowMap, uv + vec2( ${x}.0, ${y}.0 ) * texelSize, shadowCoord.z )`).join(', ');
  C.shadowmap_pars_fragment = src.slice(0, start) + `
      vec2 texelSize = 1.0 / shadowMapSize;
      vec2 f = fract( shadowCoord.xy * shadowMapSize );
      vec2 uv = shadowCoord.xy + ( 0.5 - f ) * texelSize;
      vec2 lo = 0.5 * ( 1.0 - f ) * ( 1.0 - f ), hi = 0.5 * f * f;
      vec2 mid = 1.0 - lo - hi;
      vec3 w = vec3( lo.x, mid.x, hi.x );
      shadow = lo.y * dot( w, vec3( ${row(-1)} ) )
             + mid.y * dot( w, vec3( ${row(0)} ) )
             + hi.y * dot( w, vec3( ${row(1)} ) );
      // Fade into the distant land shadows at the sides and as an aircraft climbs.
      // The map extends 60 m sideways and 100 m behind the vehicle along the light.
      vec3 edge = abs( 2.0 * shadowCoord.xyz - 1.0 );
      shadow = mix( shadow, 1.0, smoothstep( 0.75, 1.0, max( max( edge.x, edge.y ), edge.z ) ) );
    ` + src.slice(end);
}
