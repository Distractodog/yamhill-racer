export const EARTH_KEY = 'yr-wider-earth-1';

export function widerEarthEnabled() {
  try { return localStorage.getItem(EARTH_KEY) === '1'; } catch { return false; }
}

export function bindWiderEarth(input, enabled, change) {
  input.checked = enabled;
  input.addEventListener('change', () => {
    try { localStorage.setItem(EARTH_KEY, input.checked ? '1' : '0'); } catch {}
    change(input.checked);
  });
}
