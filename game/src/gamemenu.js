import { shortcut } from './keys.js';
import { releaseFocus } from './gamefocus.js';
// ↑ / ↓ in a list of buttons; true when it moved
export function stepFocus(items, code) {
  const step = { ArrowUp: -1, ArrowDown: 1 }[code], at = items.indexOf(document.activeElement);
  if (!step || !items.length) return false;
  items[at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length].focus();
  return true;
}
// Disclosure navigation: retain native buttons/links and their existing handlers. Photos and sharing is a second page.
export function createGameMenu({ onOpen = () => {}, onChange = () => {} } = {}) {
  const bar = document.getElementById('menu-bar');
  const button = document.getElementById('menu-button');
  const panel = document.getElementById('menu-panel');
  const main = document.getElementById('menu-main'), photos = document.getElementById('menu-photos');
  const photosButton = document.getElementById('photos-button'), photosBack = document.getElementById('photos-back');
  const itemsOf = page => [...page.querySelectorAll('button:not(:disabled), a[href]')];
  function page(sub) { main.hidden = sub; photos.hidden = !sub; photosButton.setAttribute('aria-expanded', String(sub)); }
  photosButton.addEventListener('click', () => { page(true); (itemsOf(photos)[0] || photosBack).focus({ preventScroll: true }); });
  const back = () => { page(false); photosButton.focus({ preventScroll: true }); };
  photosBack.addEventListener('click', back);
  // release: the game gets the keys back (not when a click or a focus elsewhere closed it)
  function close(release = false) {
    if (panel.hidden) return;
    panel.hidden = true; button.setAttribute('aria-expanded', 'false'); document.body.classList.remove('menu-open');
    if (release) releaseFocus();
    onChange();
  }
  button.addEventListener('click', () => {
    if (!panel.hidden) { close(true); return; }
    onOpen(); page(false); panel.hidden = false; document.body.classList.add('menu-open'); button.setAttribute('aria-expanded', 'true'); onChange();
    itemsOf(main)[0]?.focus({ preventScroll: true });
  });
  // Capture before the item's handler so its dialog receives focus after we close.
  panel.addEventListener('click', e => {
    const item = e.target.closest('button:not(:disabled), a[href]');
    if (item && item !== photosButton && item !== photosBack) close(true);
  }, true);
  document.addEventListener('pointerdown', e => { if (!bar.contains(e.target)) close(); }, true);
  panel.addEventListener('click', e => { if (e.target === panel) close(true); });      // beside the rows
  document.addEventListener('focusin', e => { if (!bar.contains(e.target)) close(); });
  addEventListener('keydown', e => {
    if (panel.hidden) return;
    // Dismiss for game actions and let the existing settings/game handlers use the key.
    if (e.code === 'F8' || shortcut(e, 'vehicles races map settings removePin reset upright home camera glider lights units raceRestart photo replay')) { close(true); return; }
    e.gameUI = true;
    if (e.code === 'Escape') {
      e.preventDefault(); e.stopImmediatePropagation(); if (photos.hidden) close(true); else back(); return;
    }
    if (stepFocus(itemsOf(photos.hidden ? main : photos), e.code)) { e.preventDefault(); return; }
    if (e.code === 'Tab') {
      const items = [button, ...itemsOf(photos.hidden ? main : photos)];
      const first = items[0], last = items.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }, true);
  return { get open() { return !panel.hidden; }, close, ready() { button.disabled = photosButton.disabled = false; } };
}
