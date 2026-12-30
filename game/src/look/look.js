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
