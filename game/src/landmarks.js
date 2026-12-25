// Hand-made landmarks. Footprints are the OSM outlines already in the tiles, so the
// collision plan does not move. The Sheridan grain elevator is not here: it was
// demolished, and the research says not to put it back as present-day scenery.
// Hotel Oregon and its row on NE 3rd Street, McMinnville, are storefronts now (storefronts.js).
// The Aviation Building roof is the contractor's 39.62 m peak. The Space Museum
// height was not published; 22 m keeps it a hall and shorter than that peak.
import { partPts, partTop } from './campus.js';

const GLASS = [0.55, 0.66, 0.74];
export const LANDMARKS = [
{ name: 'Aviation Building', osm: [[23234.3, -10388.63]], floorAt: [23234.3, -10388.63], dy: 0.3,
    parts: [{ pts: [[23143.16, -10407.07], [23168.43, -10406.99], [23168.55, -10443.92], [23282.91, -10443.56], [23282.8, -10406.73], [23296.77, -10406.68], [23307.1, -10406.65], [23307.04, -10386.52], [23306.97, -10365.93], [23297.16, -10365.96], [23282.67, -10366.01], [23282.61, -10346.49], [23168.24, -10346.86], [23168.3, -10365.63], [23143.03, -10365.71], [23143.1, -10387.36]], h: 39.62, wall: [0.76, 0.74, 0.70],
      roof: { type: 'flat', color: [0.62, 0.64, 0.66], parapet: 0.8 },
      win: { rows: 3, sh: 11, sill: 4.0, w: 7, h: 6, every: 18, color: GLASS, margin: 8 } }] },
{ name: 'Space Museum', osm: [[23543.36, -10388.31]], floorAt: [23543.36, -10388.31], dy: 0.3,
    parts: [{ pts: [[23501.63, -10406.49], [23501.7, -10443.21], [23616.33, -10443.0], [23616.26, -10406.38], [23640.46, -10406.34], [23640.39, -10365.37], [23616.19, -10365.42], [23616.15, -10345.85], [23501.52, -10346.06], [23501.56, -10365.61], [23484.69, -10365.63], [23476.34, -10365.65], [23476.38, -10386.5], [23476.41, -10406.55], [23484.43, -10406.53]], h: 22, wall: [0.78, 0.78, 0.76],
      roof: { type: 'flat', color: [0.58, 0.60, 0.62], parapet: 0.6 },
      win: { rows: 2, sh: 8, sill: 3.5, w: 6, h: 4.5, every: 16, color: GLASS, margin: 6 } }] },
{ name: 'Sheridan City Hall', osm: [[3551.42, 1591.87]], floorAt: [3551.42, 1591.87], dy: 0.2,
    parts: [{ pts: [[3540.59, 1583.39], [3562.5, 1583.86], [3562.44, 1586.6], [3565.6, 1586.67], [3565.44, 1594.04], [3562.28, 1593.98], [3562.22, 1596.8], [3553.44, 1596.62], [3553.37, 1600.1], [3548.31, 1599.99], [3548.41, 1595.78], [3527.27, 1595.32], [3527.46, 1586.35], [3540.52, 1586.63]], h: 3.6, wall: [0.78, 0.78, 0.75],
      roof: { type: 'flat', color: [0.42, 0.16, 0.20], parapet: 0.45, trim: [0.38, 0.14, 0.18] },
      win: { rows: 1, sh: 3.2, sill: 1.0, w: 1.2, h: 1.5, every: 3.4, color: GLASS, margin: 1.4 } }] },
];

// Kept for the map's label and the place search: the building itself is a storefront (storefronts.js)
export const STORE_LANDMARKS = [
{ name: 'Hotel Oregon', osm: [[19386.4, -11054.47]], floorAt: [19386.4, -11054.47],
    parts: [{ pts: [[19387.31, -11064.78], [19396.58, -11064.78], [19396.79, -11039.06], [19375.61, -11038.96], [19375.71, -11064.78]] }] },
];

const centroid = pts => { let x = 0, z = 0; for (const p of pts) { x += p[0]; z += p[1]; } return [x / pts.length, z / pts.length]; };

// Replace the OSM block under each landmark, the way applyCampus does, matched by centre.
export function applyLandmarks(td) {
  const inTile = ([x, z]) => x >= td.x0 && x < td.x0 + 2000 && z >= td.z0 && z < td.z0 + 2000;
  const mine = LANDMARKS.filter(b => inTile(b.floorAt));
  if (!mine.length) return td.buildings;
  const out = td.buildings.filter(b => {
    if (!b.pts || b.pts.length < 3) return true;
    const c = centroid(b.pts);
    return !mine.some(m => Math.hypot(c[0] - m.osm[0][0], c[1] - m.osm[0][1]) < 1.5);
  });
  for (const b of mine) {
    b.floor = td.terrainAt(b.floorAt[0], b.floorAt[1]) + (b.dy || 0);
    const top = b.floor + Math.max(...b.parts.map(partTop));
    const polys = b.parts.map(partPts);
    polys.forEach((pts, i) => out.push({ pts, h: top - b.floor, top, roofBuilding: b, landmark: i === 0 ? b : null, landmarkPart: true }));
  }
  return out;
}
