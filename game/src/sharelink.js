// "Share my spot": a place on the map, the heading and the vehicle as the end of a link, #spot=x,z,heading,vehicle-type.
// After the # so the web server never sees it. x east and z south in metres, heading in compass degrees. No DOM here
// (tools/sharelink_test.mjs). Loaded for a shared link, or when Share my spot is opened.
const LINK = /^#spot=(-?\d{1,5}(?:\.\d)?),(-?\d{1,5}(?:\.\d)?),(\d{1,3}),(car|bike|jet)-([a-z]{1,16})$/;
import { typeNow } from './oldtypes.js';

export const isSpot = hash => typeof hash === 'string' && hash.startsWith('#spot=');

export function spotHash({ x, z, yaw, kind, type }) {
  const degrees = Math.round(180 - yaw * 180 / Math.PI), short = n => String(Math.round(n * 10) / 10 || 0);
  return `#spot=${short(x)},${short(z)},${((degrees % 360) + 360) % 360},${kind}-${type}`;
}
// → { x, z, yaw, kind, type }, or null for anything that isn't a whole, sensible link. types(kind): the vehicle types
// there are ({ id }). Whether the ground there is safe (water, a building) is checked once it has loaded: lastplace.js.
export function readSpot(hash, { world, rim = null, types }) {
  const m = LINK.exec(hash); if (!m) return null;
  const x = +m[1], z = +m[2], degrees = +m[3], kind = m[4], type = typeNow(m[4], m[5]);
  if (degrees >= 360 || !world.mapContains(x, z, 10) || (rim && !rim.contains(x, z)) || !types(kind)?.some(t => t.id === type)) return null;
  const yaw = (180 - degrees) * Math.PI / 180;
  return { x, z, yaw, kind, type, time: null };
}
