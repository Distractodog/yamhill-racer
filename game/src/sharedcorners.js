// Trees are drawn by the tens of thousands. Their materials are flat shaded (the fragment shader works out each face's
// normal), so faces can share the corners that have the same place and colour: the picture stays the same and the
// graphics chip works out a corner once instead of once per face (a conifer: 39 corners, not 186).
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export function shareCorners(geometry) {
  const g = geometry.clone();
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const shared = mergeVertices(g, 1e-5);
  shared.computeVertexNormals();              // still used by the shadow lookup, which steps a little off the surface
  g.dispose(); geometry.dispose();
  return shared;
}
