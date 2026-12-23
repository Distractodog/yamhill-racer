// The start screen beside the map: Drive, Continue where I left off, the loading bar, and Try again when the internet
// drops. spawn.js decides what happens; this only shows it. The map itself (a click starts there) is minimap.js.
import { progressText } from './loadprogress.js';

export function createStartScreen({ welcome = false } = {}) {
  const root = document.getElementById('start-screen');
  const $ = id => root.querySelector('#start-' + id);
  const drive = $('drive'), again = $('continue'), shared = $('shared'), retry = $('retry');
  let onDrive = () => {}, onContinue = () => {}, onShared = () => {}, onRetry = null;
  $('welcome').hidden = !welcome;
  drive.addEventListener('click', () => onDrive());
  again.addEventListener('click', () => onContinue());
  shared.addEventListener('click', () => onShared());
  retry.addEventListener('click', () => onRetry?.());
  $('other').addEventListener('click', () => api.choose());
  addEventListener('online', () => { if (!root.hidden && !$('error').hidden) onRetry?.(); });
  const part = name => { for (const id of ['choose', 'loading', 'error']) $(id).hidden = id !== name; };
  function open() { root.hidden = false; document.body.classList.add('start-open'); }
  const api = {
    get open() { return !root.hidden; },
    // keys on the start screen's own buttons (and the map's) stay with them
    owns: el => !root.hidden && !!el?.closest?.('#start-screen, #fullmap'),
    // car: the car Drive starts in; place: what Continue goes back to, or null
    // shared: what a shared link leads to: its button comes first; badLink: the link made no sense
    set({ car, place, shared: link, badLink, onDrive: d, onContinue: c, onShared: s }) {
      onDrive = d; onContinue = c; onShared = s;
      shared.hidden = $('shared-place').hidden = !link; $('bad-link').hidden = !badLink;
      if (link) { $('shared-place').textContent = link; drive.className = 'start-second'; }
      $('car').textContent = `From the campus, in your ${car}.`;
      again.hidden = $('place').hidden = !place;
      if (place) $('place').textContent = place;
    },
    choose() { open(); part('choose'); (shared.hidden ? drive : shared).focus({ preventScroll: true }); },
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
    close() { root.hidden = true; document.body.classList.remove('start-open'); document.activeElement?.blur?.(); },
  };
  return api;
}
