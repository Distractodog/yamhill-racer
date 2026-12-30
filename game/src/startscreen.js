// The start screen: the player's vehicle in the showroom (frontstage.js) with Drive, Continue, a shared spot, Races,
// Garage, Online and the start map around it; then the loading bar, and Try again when the internet drops.
// spawn.js decides what happens; this only shows it and says what was pressed.
import { progressText } from './loadprogress.js';
import { stepFocus } from './gamemenu.js';

export function createStartScreen({ welcome = false } = {}) {
  const root = document.getElementById('start-screen');
  const $ = id => root.querySelector('#start-' + id);
  const drive = $('drive'), again = $('continue'), shared = $('shared'), retry = $('retry');
  let on = {}, onRetry = null, seen = false;
  $('welcome').hidden = !welcome;
  const press = (id, name) => $(id).addEventListener('click', () => on[name]?.());
  for (const [id, name] of [['drive', 'onDrive'], ['continue', 'onContinue'], ['shared', 'onShared'], ['races', 'onRaces'], ['garage', 'onGarage'],
    ['online', 'onOnline'], ['map', 'onMap'], ['settings', 'onSettings'], ['help', 'onHelp']]) press(id, name);
  $('prev').addEventListener('click', () => on.onStep?.(-1)); $('next').addEventListener('click', () => on.onStep?.(1));
  retry.addEventListener('click', () => onRetry?.());
  $('other').addEventListener('click', () => api.choose());
  addEventListener('online', () => { if (!root.hidden && !$('error').hidden) onRetry?.(); });
  const part = name => { for (const id of ['choose', 'loading', 'error']) $(id).hidden = id !== name; root.querySelector('.front-top').hidden = name !== 'choose'; };
  function open() { root.hidden = false; document.body.classList.add('start-open'); }
  root.addEventListener('keydown', e => {
    const step = { ArrowLeft: 'ArrowUp', ArrowRight: 'ArrowDown', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown' }[e.code];
    if (step && stepFocus([...root.querySelectorAll('button')].filter(b => b.getClientRects().length), step)) e.preventDefault();
  });
  const api = {
    root, turn: $('turn'),
    get open() { return !root.hidden; },
    get choosing() { return !root.hidden && !$('choose').hidden; },
    // keys on the start screen's own buttons (and the map's) stay with them
    owns: el => !!el?.closest?.('#start-screen, #fullmap'),
    // place: what Continue goes back to, or null · shared: what a shared link leads to · badLink: the link made no sense
    set({ place, shared: link, badLink, ...handlers }) {
      on = handlers;
      shared.hidden = !link; $('bad-link').hidden = !badLink; again.hidden = !place;
      if (link) $('shared-place').textContent = link;
      if (place) $('place').textContent = place;
    },
    vehicle(name, text) { $('name').textContent = name; $('kind').textContent = text; },
    // what: 'races' … 'map'; text: the line under its name; draw(canvas, width, height)
    tile(what, text, draw) {
      const el = $(what), canvas = el.querySelector('canvas'); if (text) el.querySelector('span').textContent = text;
      if (!draw || !el.clientWidth) return;
      const k = Math.min(2, devicePixelRatio), w = Math.round(el.clientWidth * 1.28 * k), h = Math.round(el.clientHeight * k);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      draw(canvas, w, h);
    },
    choose() { open(); part('choose'); on.onShow?.(); (seen ? drive : shared.hidden ? drive : shared).focus({ preventScroll: true }); seen = true; },
    hide() { root.hidden = true; document.body.classList.remove('start-open'); },
    loading(text) {
      open(); part('loading'); $('what').textContent = text; api.progress({ fraction: 0, done: 0, total: 0, bytes: 0 });
      $('bar').focus({ preventScroll: true });
    },
    progress(p) {
      const percent = Math.floor(p.fraction * 100), bar = $('bar'), detail = p.total ? progressText(p) : '';
      if (bar.getAttribute('aria-valuenow') !== String(percent)) {
        bar.setAttribute('aria-valuenow', percent); bar.firstElementChild.style.width = percent + '%';
      }
      if ($('detail').textContent !== detail) $('detail').textContent = detail;
    },
    error(text, again) { open(); part('error'); $('problem').textContent = text; onRetry = again; retry.focus({ preventScroll: true }); },
    close() { api.hide(); document.activeElement?.blur?.(); },
  };
  return api;
}
