// All levels share the 4 m edge polyline and the river's extra 2 m edge
// samples. The finest level uses the same channel faces as vehicle physics.
import * as THREE from '../vendor/three/three.module.js';

import { REAL } from './look/look.js';
export const TERRAIN_CHUNK = 125;
export const TERRAIN_STEPS = [1, 2, 4, 8];

export function terrainGeometry(td, W, heightFor, i0, j0, i1, j1, st, qi0, qj0) {
  const { H, NN } = td, HS = W.hstep, HM = W.hm, QN = (W.hn - 1) / 2;
  const is = [], js = [];
  for (let i = i0; i < i1; i += st) is.push(i); is.push(i1);
  for (let j = j0; j < j1; j += st) js.push(j); js.push(j1);
  const ni = is.length, nj = js.length;
  const extra = st === 1 ? 0 : 2 * (i1 - i0 + j1 - j0) - 2 * (ni + nj - 2);
  const fans = st === 1 ? 0 : 2 * (ni + nj - 4);
  // Only cells intersecting a channel need 2 m faces near the player.
  // Keep the same 2 m edge samples where a coarser neighbour meets one.
  const ch = td.channel, channelAt = (i,j) => ch?.slot[(i+HM)*NN+j+HM];
  // Much of the two-cell fringe is untouched original terrain. Leave it
  // as two triangles where all midpoints still lie on those exact planes.
  const refine = s => {
    if (!s) return false;
    const h=ch.ground, t=ch.tint;
    return t[s] || t[s+1] || t[s+2] || t[s+3] || t[s+4] || t[s+5] || t[s+6] || t[s+7] || t[s+8]
      || h[s+1]!==Math.fround((h[s]+h[s+2])*.5) || h[s+3]!==Math.fround((h[s]+h[s+6])*.5)
      || h[s+4]!==Math.fround((h[s+2]+h[s+6])*.5) || h[s+5]!==Math.fround((h[s+2]+h[s+8])*.5)
      || h[s+7]!==Math.fround((h[s+6]+h[s+8])*.5);
  };
  let refined = 0;
  if (ch && st===1) for (let i=i0;i<i1;i++) for (let j=j0;j<j1;j++) if (refine(channelAt(i,j))) refined++;
  const border = ch && st>1 ? 2*(i1-i0+j1-j0) : 0;
  const count = ni * nj + extra + fans + refined*5 + border;
  const bank = new Uint8Array(count);
  const P = new Float32Array(count * 3), U = new Float32Array(count * 2), N = new Float32Array(count * 3);
  const Index = count > 65535 ? Uint32Array : Uint16Array;
  const I = new Index((2 * (ni - 1) * (nj - 1) + extra + 2 * fans + refined*6 + border) * 3);
  let vertexCount = 0, indexCount = 0;
  const triangle = (a, b, c) => { I[indexCount++] = a; I[indexCount++] = b; I[indexCount++] = c; };
  const row = j1 - j0 + 1, vertices = new Int32Array((i1 - i0 + 1) * row);
  const boundary = (i, j) => i === i0 || i === i1 || j === j0 || j === j1;
  const vertex = (i, j, y) => {
    const gi = i + HM, gj = j + HM, k = gi * NN + gj;
    const edge = boundary(i, j);
    const v = vertexCount++, p = v * 3, uv = v * 2;
    P[p] = td.x0 + j * HS; P[p + 1] = y ?? (edge ? H[k] : heightFor(gi, gj, st)); P[p + 2] = td.z0 + i * HS;
    if (ch && y===undefined) {
      const s=ch.slot[k];
      if (s) { P[p+1]=st===1 || edge ? ch.ground[s] : Math.min(P[p+1],ch.ground[s]); bank[v]=ch.tint[s]; }
    }
    U[uv] = (j - qj0) / QN; U[uv + 1] = (i - qi0) / QN;
    if (y!==undefined && (i%1 || j%1) && st===1) return v; // half() supplies its slope
    // Padded heights contain the neighbour's samples even before it is loaded.
    // Keep these unnormalised: interpolate the gradient, then normalise in GLSL.
    // Inside a chunk only the headlights use them, so only the finest level has them: averaged over 16 m, a bank's cut rows would show as teeth.
    if (REAL) {                                      // the detailed look is smooth: one slope for a place at every level (the fans' middles lie between two grid points)
      const k = Math.round(gi) * NN + Math.round(gj), u = k - NN, d = k + NN, uu = u - NN, dd = d + NN, over = 2.8 * HS;
      const a = .25 * (H[u - 1] - H[u + 1] + H[d - 1] - H[d + 1]) + .5 * (H[k - 1] - H[k + 1]) + .05 * (H[u - 2] - H[u + 2] + H[d - 2] - H[d + 2]) + .1 * (H[k - 2] - H[k + 2]);
      const b = .25 * (H[u - 1] - H[d - 1] + H[u + 1] - H[d + 1]) + .5 * (H[u] - H[d]) + .05 * (H[uu - 1] - H[dd - 1] + H[uu + 1] - H[dd + 1]) + .1 * (H[uu] - H[dd]);
      N[p] = a / over; N[p + 1] = 1; N[p + 2] = b / over;
    } else if (edge) {
      N[p] = (H[k - 1] - H[k + 1]) / (2 * HS); N[p + 1] = 1;
      N[p + 2] = (H[k - NN] - H[k + NN]) / (2 * HS);
    } else if (st > 1) N[p + 1] = 1;
    else {
      const m = k;
      let a = 0, b = 0;
      for (let q = -2; q <= 2; q++) for (let r = 1; r <= 2; r++) {
        a += H[m + q * NN - r] - H[m + q * NN + r]; b += H[m - r * NN + q] - H[m + r * NN + q];
      }
      N[p] = a / (30 * HS); N[p + 1] = 1; N[p + 2] = b / (30 * HS);
    }
    return v;
  };
  const at = (i, j) => {
    const key = (i - i0) * row + j - j0;
    if (!vertices[key]) vertices[key] = vertex(i, j) + 1;
    return vertices[key] - 1;
  };
  function half(i,j,s) {
    const v=vertex(i,j,ch.ground[s]), k=Math.round(i+HM)*NN+Math.round(j+HM);
    bank[v]=ch.tint[s];
    // Fractional indices have no height-grid normal of their own.
    N[v*3]=(H[k-1]-H[k+1])/(2*HS); N[v*3+1]=1; N[v*3+2]=(H[k-NN]-H[k+NN])/(2*HS);
    return v;
  }
  // Preserve the original grid vertex ordering for the ordinary cells.
  for (const i of is) for (const j of js) vertices[(i - i0) * row + j - j0] = vertex(i, j) + 1;
  for (let a = 0; a < is.length - 1; a++) for (let b = 0; b < js.length - 1; b++) {
    const i = is[a], ie = is[a + 1], j = js[b], je = js[b + 1];
    const v00 = a * nj + b, v01 = v00 + 1, v10 = v00 + nj, v11 = v10 + 1;
    const s = ch && st===1 && channelAt(i,j);
    if (refine(s)) {
      const top=half(i,j+.5,s+1), left=half(i+.5,j,s+3), mid=half(i+.5,j+.5,s+4);
      const right=half(i+.5,j+1,s+5), bottom=half(i+1,j+.5,s+7);
      triangle(v00,left,top); triangle(top,left,mid); triangle(top,mid,v01); triangle(v01,mid,right);
      triangle(left,v10,mid); triangle(mid,v10,bottom); triangle(mid,bottom,right); triangle(right,bottom,v11);
      continue;
    }
    if (st === 1 || (i !== i0 && ie !== i1 && j !== j0 && je !== j1)) {
      triangle(v00, v10, v01); triangle(v01, v10, v11); continue;
    }
    // Fan around the old diagonal midpoint, inserting fine samples only on
    // the chunk boundary. The other three sides still meet the coarse grid.
    const ring = [v00];
    if (j === j0) for (let q=i;q<ie;q++) {
      if (q>i) ring.push(at(q,j));
      const s=channelAt(q,j); if (s) ring.push(half(q+.5,j,s+3));
    }
    ring.push(v10);
    if (ie === i1) for (let q=j;q<je;q++) {
      if (q>j) ring.push(at(ie,q));
      const s=channelAt(ie,q); if (s) ring.push(half(ie,q+.5,s+1));
    }
    ring.push(v11);
    if (je === j1) for (let q=ie-1;q>=i;q--) {
      const s=channelAt(q,je); if (s) ring.push(half(q+.5,je,s+3));
      if (q>i) ring.push(at(q,je));
    }
    ring.push(v01);
    if (i === i0) for (let q=je-1;q>=j;q--) {
      const s=channelAt(i,q); if (s) ring.push(half(i,q+.5,s+1));
      if (q>j) ring.push(at(i,q));
    }
    const center = vertex((i + ie) / 2, (j + je) / 2, (P[v01 * 3 + 1] + P[v10 * 3 + 1]) / 2);
    for (let k = 0; k < ring.length; k++) triangle(center, ring[k], ring[(k + 1) % ring.length]);
  }
  // Matching polylines close the mesh at every LOD; no overlapping skirt
  // walls are needed (or added to the draw count).
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('bank', new THREE.BufferAttribute(bank.subarray(0,vertexCount),1,true));
  geo.setAttribute('position', new THREE.BufferAttribute(P.subarray(0,vertexCount*3), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(U.subarray(0,vertexCount*2), 2));
  geo.setAttribute('edgeNormal', new THREE.BufferAttribute(N.subarray(0,vertexCount*3), 3));
  geo.setIndex(new THREE.BufferAttribute(I.subarray(0,indexCount), 1)); geo.computeBoundingSphere();
  return geo;
}

// Ground retains flat facets except within 4 m of a chunk edge. World-space
// distance makes the band the same width at every LOD, and shared edge samples
// make its lighting independent of which neighbour has streamed in.
// The mesh has no `normal`, and the sun's shadow lookup (normalBias) reads the vertex's: a missing one is NaN there and
// no shadow falls. The smooth slope serves, at every level. The #include stays, for shaders that patch it further.
export function terrainEdgeShader(shader, tileSize, chunkSize) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float bank; varying float vBank; attribute vec3 edgeNormal;\nvarying vec3 vEdgeNormal;')
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(edgeNormal);')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBank = bank; vEdgeNormal = normalMatrix * edgeNormal;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vEdgeNormal; varying float vBank;')
    .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 soil = mix(vec3(.20,.236,.047),vec3(.155,.087,.041),smoothstep(.25,.95,vBank));
      diffuseColor.rgb=mix(diffuseColor.rgb,soil,smoothstep(.0,.86,vBank));`)
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      vec2 edgeCell = mod(vWorld.xz + vec2(${(tileSize / 2).toFixed(1)}), ${chunkSize.toFixed(1)});
      vec2 edgeDist = min(edgeCell, vec2(${chunkSize.toFixed(1)}) - edgeCell);
      float edgeBlend = 1.0 - smoothstep(0.0, 4.0, min(edgeDist.x, edgeDist.y));
      if (edgeBlend > 0.0 && dot(vEdgeNormal, vEdgeNormal) > 0.000001)
        normal = normalize(mix(normal, normalize(vEdgeNormal), edgeBlend));`);
}
