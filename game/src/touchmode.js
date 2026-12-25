// Touch or keyboard: whichever was used last. This small part is always loaded; the controls themselves (touch.js) are
// fetched the first time a finger touches the screen, or at the start on a device that has only a touch screen.
import { touchHeld } from './keys.js';
import { editingInput } from './chatkeys.js';

let part = null, on = false;
export const letGoTouch = () => { touchHeld.clear(); part?.letGo(); };
// env: what touch.js needs of the game (see its createTouch)
export function createTouchMode(env) {
  let loading = null;
  function set(value) {
    if (value === on) return;
    on = value; document.body.classList.toggle('touch', on);
    if (part) part.show(on);
    else if (on) loading ??= import('./touch.js').then(m => { part = m.createTouch(env); part.show(on); }).catch(e => { loading = null; on = false; console.warn('Touch controls', e); });
  }
  const pointer = e => { if (e.pointerType === 'touch') set(true); else if (e.pointerType === 'mouse') set(false); };
  addEventListener('pointerdown', pointer, true); addEventListener('pointermove', pointer, { capture: true, passive: true });
  // not the on-screen keyboard, nor the presses the game makes itself for a button
  addEventListener('keydown', e => { if (e.isTrusted && e.code && !editingInput(e.target)) set(false); }, true);
  // iPhones let sound start when a finger lifts, not when it lands
  addEventListener('pointerup', e => { if (e.pointerType === 'touch') env.audio(); }, true);
  if (matchMedia('(hover: none) and (pointer: coarse)').matches) set(true);
  return {
    get on() { return on; }, get part() { return part; },
    get turned() { return on && !!part?.turned; },       // held upright: the game waits (not in multiplayer)
    pad() { if (on) set(false); },                       // a controller was used
    read(input) { if (on) part?.read(input); },
    frame(dt) { if (on) part?.frame(dt); },
  };
}
