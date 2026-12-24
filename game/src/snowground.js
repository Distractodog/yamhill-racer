// Where snow is drawn under a tyre, and what it covers: the same choice of material world.js makes when it draws the
// place. Only read by the tyre effects (effects.js); physics never asks.
import { TRACK_KINDS, snowLies } from './groundlook.js';
import { drawnLift } from './drawnlayers.js';
import { campusRoad, ROAD_COLOURS } from './roads.js';
import { Color, Vector3 } from '../vendor/three/three.module.js';

const lin = hex => { const c = new Color(hex); return [c.r, c.g, c.b]; };
const { TOP, PAVE } = ROAD_COLOURS, PRESSED = [0.50, 0.60, 0.76];           // snow under a tyre: darker, bluer
const UNDER = { 1: lin(TOP.trail), 2: lin(TOP.trail), 3: lin(TOP.asphalt), 4: lin(TOP.gravel), 6: lin(PAVE), campus: lin(TOP.campus) };
export const bare = () => ({ kind: -1, lies: 0, gx: 0, gz: 0, colour: PRESSED });
const _n = new Vector3(0, 1, 0);

// surf: surface class under the tyre. kind: TRACK_KINDS index, -1 = no snow is drawn here; lies 0..1: how white it is
export function snowUnder(W, x, y, z, surf, out) {
  const cover = W?.snowCover || 0;
  out.kind = -1; out.lies = 0;
  if (!(cover > 0) || surf === 5) return out;
  const ground = W.groundAt ? W.groundAt(x, z, y + 0.5) : y, roof = W.roofAt ? W.roofAt(x, z) : -Infinity;
  const tile = W.tileAt?.(x, z);
  // a roof takes snow like paving; a ramp or a builder piece (above the ground, no roof) has none
  if (roof > ground + 0.02) out.kind = 2;
  else if (y > ground + 0.15) return out;
  else if (drawnLift(x, z, y) > 0) out.kind = 2;     // a field, court or plaza drawn over the ground
  else out.kind = surf === 7 ? 2 : tile?.overlayAt ? tile.overlayAt(x, z, y + 0.5) >= tile.terrainAt(x, z) - 0.02 ? 1 : 0 : [3, 6].includes(surf) ? 1 : 0;
  W.normalAt?.(x, z, _n, y + 0.5);
  out.gx = -_n.x / _n.y; out.gz = -_n.z / _n.y;
  out.lies = snowLies(TRACK_KINDS[out.kind], cover, x, z, _n.y);
  out.colour = out.kind !== 1 ? PRESSED : surf === 3 && campusRoad(x, z, 'service') ? UNDER.campus : UNDER[surf] || PRESSED;
  return out;
}
