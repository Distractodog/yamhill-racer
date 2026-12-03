// Earth coordinates for a generated area (pure, no three.js/DOM: the build worker and Node tests import it).
// Local frame: metres on a flat equirectangular patch centred on (lat0, lon0); x = east, z = south, y = up.
// Good to well under 0.1% over ±20 km, which is all Stage 1 needs.

export const R_EARTH = 6378137;                       // web-mercator sphere, so tile maths and the frame agree
const DEG = Math.PI / 180;
export const CELL = 2048;                             // streamed cell edge (m); cell (0,0) is centred on the origin
export const REACH = 10 * CELL;                       // the playable square is ±REACH m (≈ ±20 km)

export function makeFrame(lat0, lon0) {
  if (!Number.isFinite(lat0) || !Number.isFinite(lon0) || Math.abs(lat0) > 85) throw new RangeError('lat/lon out of range');
  const kz = R_EARTH * DEG, kx = kz * Math.cos(lat0 * DEG);
  return {
    lat0, lon0,
    toLocal: (lat, lon) => [(lon - lon0) * kx, (lat0 - lat) * kz],
    toLatLon: (x, z) => [lat0 - z / kz, lon0 + x / kx],
  };
}

// fractional web-mercator tile coordinates of a point at zoom z (multiply the fraction by the tile size for pixels)
export function lonToTileX(lon, z) { return (lon + 180) / 360 * 2 ** z; }
export function latToTileY(lat, z) {
  const s = Math.sin(lat * DEG);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z;
}
export function tileXToLon(x, z) { return x / 2 ** z * 360 - 180; }
export function tileYToLat(y, z) { return Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) / DEG; }

// cell (ci, cj) covers x in [x0, x0 + CELL), z in [z0, z0 + CELL)
export const cellOrigin = (ci, cj) => [ci * CELL - CELL / 2, cj * CELL - CELL / 2];
export const cellOf = (x, z) => [Math.floor((x + CELL / 2) / CELL), Math.floor((z + CELL / 2) / CELL)];

// the zoom-z tiles [x, y] covering a local rectangle [x0, z0, x1, z1]
export function tilesForRect(frame, rect, z) {
  const [x0, z0, x1, z1] = rect;
  const [latN, lonW] = frame.toLatLon(x0, z0), [latS, lonE] = frame.toLatLon(x1, z1);
  const n = 2 ** z, out = [];
  const tx0 = Math.floor(lonToTileX(lonW, z)), tx1 = Math.floor(lonToTileX(lonE, z));
  const ty0 = Math.max(0, Math.floor(latToTileY(latN, z))), ty1 = Math.min(n - 1, Math.floor(latToTileY(latS, z)));
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) out.push([tx, ty]);
  return out;
}
// tile x as the servers number it (x stays unwrapped in our maths so the antimeridian is continuous)
export const wrapTileX = (tx, z) => ((tx % 2 ** z) + 2 ** z) % 2 ** z;
