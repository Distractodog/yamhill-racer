// Options that make the game easier to see and read: clear colours (blue and orange, with shapes and letters, for people
// who do not see red and green apart), text size, camera shake. Drawing only. Saved as `yr-comfort-1`
// { clear: bool, text: 1..1.5, shake: 0..1 }, only what differs. Text size: presentation.css, `.big-text`.
const KEY = 'yr-comfort-1', USUAL = { clear: false, text: 1, shake: 1 };
export const TEXT_SIZES = [1, 1.15, 1.3, 1.5];
const COLORS = {
  next: ['#35e0ff', '#1f6bff'], later: ['#ff9a2e', '#ffb000'], start: ['#3cdc68', '#1f6bff'], finish: ['#ffd23f', '#ffffff'],
  you: ['#ff3b30', '#1f6bff'], way: ['#83ff78', '#ffe14d'],
};
const listeners = new Set();
const usable = v => ({
  clear: v?.clear === true,
  text: TEXT_SIZES.includes(v?.text) ? v.text : 1,
  shake: Number.isFinite(v?.shake) ? Math.min(1, Math.max(0, v.shake)) : 1,
});
export function readComfort(storage) { try { return usable(JSON.parse(storage?.getItem(KEY) || 'null')); } catch { return { ...USUAL }; } }
let store = null; try { store = globalThis.localStorage; } catch {}
export const comfort = readComfort(store);
// a colour of the race gates and maps, as '#rrggbb'
export const signal = name => COLORS[name][comfort.clear ? 1 : 0];
export function setComfort(next, storage = store) {
  Object.assign(comfort, usable({ ...comfort, ...next }));
  const saved = Object.fromEntries(Object.entries(comfort).filter(([k, v]) => v !== USUAL[k]));
  try { if (Object.keys(saved).length) storage?.setItem(KEY, JSON.stringify(saved)); else storage?.removeItem(KEY); } catch {}
  for (const f of listeners) f(comfort);
}
export function onComfort(f, now = false) { listeners.add(f); if (now) f(comfort); return () => listeners.delete(f); }

// The page's part: classes for the style sheet, and the controls in Settings
export function createComfortSettings(root, body = document.body) {
  root.innerHTML = `<h3 id="comfort-heading">Seeing and reading</h3>
    <label class="atmo-switch"><input id="comfort-clear" type="checkbox"> Color-blind friendly colours</label>
    <p class="graphics-status">Race gates, map marks and medals in blue, orange and white, with shapes and letters as well.</p>
    <div class="units-row"><label for="comfort-text">Text size:</label><select id="comfort-text">${TEXT_SIZES.map((s, i) => `<option value="${s}">${['Normal', 'Large', 'Larger', 'Largest'][i]}</option>`).join('')}</select></div>
    <div class="sound-row"><label for="comfort-shake">Camera shake</label><input id="comfort-shake" type="range" min="0" max="100" step="5"><output for="comfort-shake"></output></div>`;
  const $ = id => root.querySelector('#comfort-' + id), clear = $('clear'), text = $('text'), shake = $('shake');
  clear.addEventListener('change', () => setComfort({ clear: clear.checked }));
  text.addEventListener('change', () => setComfort({ text: +text.value }));
  shake.addEventListener('input', () => setComfort({ shake: +shake.value / 100 }));
  onComfort(c => {
    clear.checked = c.clear; text.value = String(c.text); shake.value = Math.round(c.shake * 100); shake.nextElementSibling.textContent = c.shake ? `${Math.round(c.shake * 100)}%` : 'Off';
    body.classList.toggle('clear-colours', c.clear); body.classList.toggle('big-text', c.text > 1); body.style.setProperty('--text', c.text);
  }, true);
}
