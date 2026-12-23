// Menu → Controls: every key the game uses (keys.js), with a button to change it. Loaded when first opened.
import { ACTIONS, slots, changeable, assignable, setKey, resetKeys, isChanged, takenBy, onKeys } from './keys.js';

const GROUPS = [['driving', 'Driving and general'], ['flying', 'Flying'], ['races', 'Races'], ['multiplayer', 'Multiplayer'], ['building', 'Building']];
const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./controlspage.css', import.meta.url).href;

// capture(fn): settings.js sends every key press to fn until capture(null)
export function createControlsPage(root, { capture }) {
  document.head.append(css);
  root.innerHTML = `<p class="cp-status" role="status"></p>
    <div id="controls-keys"><p class="cp-intro">Click a key, then press the one you want. Each action can have two.</p><div class="cp-rows"></div>
      <button type="button" class="menu-button cp-reset-all">Reset all keys</button></div>`;
  const rows = root.querySelector('.cp-rows'), status = root.querySelector('.cp-status'), resetAll = root.querySelector('.cp-reset-all');
  let waiting = null;                                     // { id, slot, button } while a key is asked for
  const say = (...nodes) => status.replaceChildren(...nodes);
  const make = (tag, props, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };
  const label = id => `“${ACTIONS[id].label}”`;
  const list = new Map();
  for (const [group, title] of GROUPS) {
    rows.append(make('h3', { textContent: title }));
    for (const id of Object.keys(ACTIONS)) if (ACTIONS[id].group === group && changeable(id)) {
      const keys = [0, 1].map(slot => make('button', { type: 'button', className: 'cp-key', onclick: () => ask(id, slot) }));
      const reset = make('button', { type: 'button', className: 'cp-reset', textContent: '↺', title: 'Back to the usual key', onclick: () => { stop(); resetKeys(id); say(`${label(id)} has its usual keys back.`); keys[0].focus(); } });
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
  function stop() { waiting = null; capture(null); draw(); }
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
  return { leave() { if (waiting) stop(); say(); } };
}
