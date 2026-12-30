// Desktop pages choose the look once at startup. A tile worker follows its
// own URL so its meshes always match the page that created it.
import { handheld } from '../device.js';

function detailedLook() {
  if (typeof location === 'undefined') return false;
  const look = new URLSearchParams(location.search).get('look');
  if (typeof document === 'undefined') return look === 'real';
  if (handheld || look === 'plain') return false;
  if (look === 'real') return true;
  try { return localStorage.getItem('yr-detailed-look') !== '0'; }
  catch { return true; }
}
export const REAL = detailedLook();

// Keep worker URLs literal for build_site. WorkerOptions.name carries the page's
// house choice to both the tile and close workers before they import the palettes.
const houses = typeof document === 'undefined' && globalThis.name?.startsWith('houses-')
  ? globalThis.name.slice(7) : new URLSearchParams(globalThis.location?.search).get('houses');
export const HOUSE_STYLE = houses === 'a' || houses === 'c' ? houses : 'b';
