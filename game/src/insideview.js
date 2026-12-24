// The view from the seat: how wide it is (one fixed width per vehicle, plus the player's slider) and how the head moves.
// A finished cabin (AGENTS.md "Fitting a vehicle") carries its own numbers: `fov` (degrees, top to bottom) and
//   head: { yaw, up, down: rad it can turn; lean, forward: metres it moves toward the side window when looking there }
// Saved as `yr-inside-1`: whole degrees on the slider, only when it differs from the usual.
const KEY = 'yr-inside-1';
export const WIDTH = { min: 45, max: 90, usual: 60 };
const PLAIN = { car: 66, bike: 76, jet: 68 };            // vehicles without a finished cabin: their instruments are laid out for these
const FREE = { yaw: 2.6, up: .96, down: .96, lean: 0, forward: 0 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let store = null; try { store = globalThis.localStorage; } catch {}

export function readInside(storage) {
  let n = NaN; try { n = parseInt(storage?.getItem(KEY), 10); } catch {}
  return Number.isFinite(n) ? clamp(n, WIDTH.min, WIDTH.max) : WIDTH.usual;
}
export const inside = { width: readInside(store) };
export function setInside(width, storage = store) {
  inside.width = clamp(Math.round(width) || WIDTH.usual, WIDTH.min, WIDTH.max);
  try { if (inside.width === WIDTH.usual) storage?.removeItem(KEY); else storage?.setItem(KEY, String(inside.width)); } catch {}
}
// never changes with speed; the slider moves every vehicle's own width by the same amount
export const insideFov = (kind, cabin) => clamp((cabin?.fov ?? PLAIN[kind] ?? 66) + inside.width - WIDTH.usual, 40, 95);
export function setInsideFov(camera, kind, cabin) {
  const fov = insideFov(kind, cabin); if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

// Where the head is and looks for an asked turn (yaw + = left, pitch + = up): writes { yaw, pitch, side, forward }, metres
// to the left and ahead of the resting eye.
export function headPose(yaw, pitch, head, out) {
  const h = head || FREE; out.yaw = clamp(yaw, -h.yaw, h.yaw); out.pitch = clamp(pitch, -h.down, h.up);
  const t = clamp((Math.abs(out.yaw) - .5) / 1.2, 0, 1), k = t * t * (3 - 2 * t);
  out.side = Math.sign(out.yaw) * k * h.lean; out.forward = k * h.forward; return out;
}

// one row for Settings
export function createInsideSetting(row) {
  if (!row) return;
  row.innerHTML = `<label for="inside-width">View from inside</label><input id="inside-width" type="range" min="${WIDTH.min}" max="${WIDTH.max}" step="1" list="inside-usual"><output for="inside-width"></output><datalist id="inside-usual"><option value="${WIDTH.usual}"></option></datalist>`;
  const input = row.querySelector('input'), out = row.querySelector('output');
  const show = () => { input.value = inside.width; out.textContent = inside.width === WIDTH.usual ? 'Normal' : `${inside.width}°`; };
  input.title = 'How wide you see from the seat'; input.addEventListener('input', () => { setInside(+input.value); show(); }); show();
}
