// Settings → Driving → Change the controls: every key the game uses (keys.js), with a button to change it. Loaded when first opened.
import { PAD_ACTIONS, padButton, buttonName, setPadButton, resetPad, padChanged, padTakenBy, rumbleStrength, setRumble, onPad } from './gamepad.js';
import { createTabs } from './help.js';
import { ACTIONS, slots, changeable, assignable, setKey, resetKeys, isChanged, takenBy, onKeys } from './keys.js';

const GROUPS = [['driving', 'Driving and general'], ['flying', 'Flying'], ['view', 'Camera, photos and replay'], ['races', 'Races'], ['multiplayer', 'Multiplayer'], ['building', 'Building']];
const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./controlspage.css', import.meta.url).href;

// capture(fn): settings.js sends every key press to fn until capture(null)
// pad.ask(fn): the next controller button goes to fn
export function createControlsPage(root, { capture, pad, look }) {
  document.head.append(css);
  root.innerHTML = `<div class="help-tabs" role="tablist" aria-label="Controls"><button id="controls-tab-keys" type="button" role="tab" aria-controls="controls-keys" aria-selected="true">Keyboard</button><button id="controls-tab-pad" type="button" role="tab" aria-controls="controls-pad" aria-selected="false" tabindex="-1">Controller</button><button id="controls-tab-mouse" type="button" role="tab" aria-controls="controls-mouse" aria-selected="false" tabindex="-1">Mouse</button></div>
    <p class="cp-status" role="status"></p>
    <div id="controls-keys" role="tabpanel" aria-labelledby="controls-tab-keys"><p class="cp-intro">Click a key, then press the one you want. Each action can have two.</p><div class="cp-rows"></div>
      <button type="button" class="menu-button cp-reset-all">Reset all keys</button></div>
    <div id="controls-pad" role="tabpanel" aria-labelledby="controls-tab-pad" hidden><p class="cp-intro">Press any button on the controller to wake it up. The left stick steers. The right stick pitches and rolls a plane and aims the tank's gun. In menus the D-pad moves, the bottom button chooses and the right one goes back.</p>
      <h3>Vibration</h3>
      <div class="sound-row"><label for="pad-rumble">Strength</label><input id="pad-rumble" type="range" min="0" max="100" step="5"><output for="pad-rumble"></output></div>
      <h3>Buttons</h3><p class="cp-intro">Click a button, then press the one you want.</p><div class="cp-rows"></div>
      <button type="button" class="menu-button cp-reset-all">Reset all buttons</button></div>
    <div id="controls-mouse" role="tabpanel" aria-labelledby="controls-tab-mouse" hidden><h3>Looking around</h3>
      <label class="cp-choice"><input type="radio" name="look-mode" value="hold"> <span>Hold the right button and move the mouse<small>The middle button in vehicles whose right button fires</small></span></label>
      <label class="cp-choice"><input type="radio" name="look-mode" value="lock"> <span>Always, after a click on the view<small>Esc gives the mouse back</small></span></label>
      <label class="cp-choice"><input type="radio" name="look-mode" value="off"> <span>Off</span></label>
      <div class="sound-row"><label for="look-speed">Speed</label><input id="look-speed" type="range" min="20" max="300" step="10"><output for="look-speed"></output></div></div>`;
  createTabs(root);
  const rows = root.querySelector('#controls-keys .cp-rows'), status = root.querySelector('.cp-status'), resetAll = root.querySelector('#controls-keys .cp-reset-all');
  let waiting = null;                                     // { id, slot, button } while a key is asked for
  const say = (...nodes) => status.replaceChildren(...nodes);
  const make = (tag, props, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };
  const label = id => `“${ACTIONS[id].label}”`;
  const list = new Map();
  for (const [group, title] of GROUPS) {
    rows.append(make('h3', { textContent: title }));
    for (const id of Object.keys(ACTIONS)) if (ACTIONS[id].group === group && changeable(id)) {
      const keys = [0, 1].map(slot => make('button', { type: 'button', className: 'cp-key', onclick: () => ask(id, slot) }));
      const reset = make('button', { type: 'button', className: 'cp-reset', innerHTML: '<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 8a7 7 0 1 1 0 5M4 2v6h6"/></svg>', title: 'Back to the usual key', onclick: () => { stop(); resetKeys(id); say(`${label(id)} has its usual keys back.`); keys[0].focus(); } });
      reset.setAttribute('aria-label', `Reset ${ACTIONS[id].label}`);
      const row = make('div', { className: 'cp-row' }, make('span', { textContent: ACTIONS[id].label }), ...keys, reset);
      row.dataset.action = id; rows.append(row); list.set(id, { keys, reset });
    }
  }
  function draw() {
    for (const [id, { keys, reset }] of list) {
      const now = slots(id);
      keys.forEach((button, i) => {
        const asked = waiting?.button === button;
        button.textContent = asked ? 'Press a key' : now[i]?.[1] || (i ? '+' : 'none');
        button.classList.toggle('waiting', asked); button.classList.toggle('empty', !now[i] && !asked); button.classList.toggle('missing', !i && !now[0] && !now[1]);
        button.setAttribute('aria-label', `${ACTIONS[id].label}, ${i ? 'second key' : 'key'}: ${asked ? 'press a key' : now[i]?.[1] || 'none'}`);
      });
      reset.style.visibility = isChanged(id) ? '' : 'hidden';
    }
    resetAll.disabled = !isChanged();
  }
  function stop() { waiting = null; capture(null); pad?.ask(null); draw(); drawPad(); }
  function ask(id, slot) {
    const button = list.get(id).keys[slot];
    if (waiting?.button === button) { stop(); say(); return; }
    waiting = { id, slot, button }; capture(pressed); draw();
    const remove = slots(id)[slot] && make('button', { type: 'button', textContent: 'No key', onclick: () => { stop(); setKey(id, slot, null); say(`${label(id)}: key removed.`); button.focus(); } });
    say(`Press the new key for ${label(id)}. Esc cancels. `, ...(remove ? [remove] : []));
  }
  function pressed(e) {
    const { id, slot, button } = waiting, code = e.code;
    if (code === 'Escape') { stop(); say('Nothing changed.'); button.focus(); return; }
    if (!assignable(code)) { say('That key belongs to the browser or the menus. Press another one, or Esc to cancel.'); return; }
    stop(); button.focus();
    if (slots(id).some(s => s?.[0] === code)) { say(`That is already a key for ${label(id)}.`); return; }
    const others = takenBy(id, slot, code), give = () => {
      setKey(id, slot, code, e.key);
      const lost = others.filter(o => !slots(o).some(Boolean));
      say(`${label(id)} is now ${slots(id)[slot][1]}.${lost.length ? ` No key left for ${lost.map(label).join(' and ')}.` : ''}`);
    };
    if (!others.length) { give(); return; }
    const use = make('button', { type: 'button', textContent: 'Use it here', onclick: () => { give(); button.focus(); } });
    say(`That key is already used for ${others.map(label).join(' and ')}. `, use, ' ', make('button', { type: 'button', textContent: 'Keep it there', onclick: () => { say('Nothing changed.'); button.focus(); } }));
    use.focus();
  }
  resetAll.addEventListener('click', () => { stop(); resetKeys(); say('All keys are back to the usual ones.'); });
  onKeys(draw); draw();

  // ---- controller
  const padRows = root.querySelector('#controls-pad .cp-rows'), padReset = root.querySelector('#controls-pad .cp-reset-all'), buttons = new Map();
  const rumble = root.querySelector('#pad-rumble'), padLabel = id => `“${PAD_ACTIONS[id].label}”`;
  for (const id of Object.keys(PAD_ACTIONS)) {
    const button = make('button', { type: 'button', className: 'cp-key', onclick: () => askPad(id) });
    const reset = make('button', { type: 'button', className: 'cp-reset', innerHTML: '<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 8a7 7 0 1 1 0 5M4 2v6h6"/></svg>', title: 'Back to the usual button', onclick: () => { stop(); resetPad(id); say(`${padLabel(id)} has its usual button back.`); button.focus(); } });
    reset.setAttribute('aria-label', `Reset ${PAD_ACTIONS[id].label}`);
    const row = make('div', { className: 'cp-row cp-pad' }, make('span', { textContent: PAD_ACTIONS[id].label }), button, reset);
    row.dataset.pad = id; padRows.append(row); buttons.set(id, { button, reset });
  }
  function drawPad() {
    for (const [id, { button, reset }] of buttons) {
      const asked = waiting?.button === button, none = padButton(id) === null;
      button.textContent = asked ? 'Press a button' : buttonName(padButton(id));
      button.classList.toggle('waiting', asked); button.classList.toggle('empty', none && !asked);
      button.setAttribute('aria-label', `${PAD_ACTIONS[id].label}: ${button.textContent}`);
      reset.style.visibility = padChanged(id) ? '' : 'hidden';
    }
    padReset.disabled = !padChanged(); rumble.value = Math.round(rumbleStrength() * 100);
    rumble.nextElementSibling.textContent = +rumble.value ? `${rumble.value}%` : 'Off';
  }
  function askPad(id) {
    const { button } = buttons.get(id);
    if (waiting?.button === button) { stop(); say(); return; }
    waiting = { id, button }; drawPad(); draw();
    capture(e => { if (e.code === 'Escape') { stop(); say('Nothing changed.'); button.focus(); } });
    const remove = padButton(id) !== null && make('button', { type: 'button', textContent: 'No button', onclick: () => { stop(); setPadButton(id, null); say(`${padLabel(id)}: button removed.`); button.focus(); } });
    say(`Press the new button for ${padLabel(id)}. Esc cancels. `, ...(remove ? [remove] : []));
    pad.ask(i => {
      stop(); button.focus();
      const others = padTakenBy(id, i), give = () => { setPadButton(id, i); say(`${padLabel(id)} is now ${buttonName(i)}.${others.length ? ` No button left for ${others.map(padLabel).join(' and ')}.` : ''}`); };
      if (padButton(id) === i) { say(`That is already the button for ${padLabel(id)}.`); return; }
      if (!others.length) { give(); return; }
      const use = make('button', { type: 'button', textContent: 'Use it here', onclick: () => { give(); button.focus(); } });
      say(`${buttonName(i)} is already used for ${others.map(padLabel).join(' and ')}. `, use, ' ', make('button', { type: 'button', textContent: 'Keep it there', onclick: () => { say('Nothing changed.'); button.focus(); } }));
      use.focus();
    });
  }
  rumble.addEventListener('input', () => setRumble(rumble.value / 100)); rumble.addEventListener('change', () => pad.test());
  padReset.addEventListener('click', () => { stop(); resetPad(); say('All buttons are back to the usual ones.'); });
  onPad(drawPad); drawPad();

  // ---- mouse
  const speed = root.querySelector('#look-speed'), showSpeed = () => { speed.nextElementSibling.textContent = `${speed.value}%`; };
  for (const radio of root.querySelectorAll('[name="look-mode"]')) { radio.checked = radio.value === look.settings.mode; radio.addEventListener('change', () => look.set({ mode: radio.value })); }
  speed.value = Math.round(look.settings.speed * 100); showSpeed(); speed.addEventListener('input', () => { look.set({ speed: speed.value / 100 }); showSpeed(); });
  return { leave() { if (waiting) stop(); say(); } };
}
