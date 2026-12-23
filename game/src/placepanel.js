// The search panel on the full map: type a street, town or landmark, choose with the arrows or the mouse, then set the
// pin or go there. Loaded, with its place list, when search is first opened (main.js). The order of results: placeindex.js.
import { createPlaceIndex } from './placeindex.js';
import { fmtDist } from './units.js';

const CSS = `
#fullmap .fp { width: min(360px, calc(94vw - 90px)); display: flex; flex-direction: column; gap: 8px; box-sizing: border-box; padding: 10px;
  max-height: calc(94vh / var(--text, 1) - 130px); background: #122b26f7; border: 1px solid #f8efdc45; border-radius: 12px; color: #f8efdc; box-shadow: 0 8px 28px #0007; font: 14px/1.35 system-ui, sans-serif; }
#fullmap .fp-top { display: flex; gap: 6px; }
#fullmap .fp input { flex: 1; min-width: 0; box-sizing: border-box; padding: 10px 12px; border: 1px solid #f8efdc60; border-radius: 8px; background: #0b1d19; color: #fff; font: 16px system-ui, sans-serif; }
#fullmap .fp button { border: 1px solid #f8efdc40; border-radius: 8px; background: #ffffff10; color: #f8efdc; padding: 9px 12px; font: 650 14px system-ui, sans-serif; cursor: pointer; }
#fullmap .fp button:hover { background: #ffffff20; } #fullmap .fp button:disabled { opacity: .45; cursor: default; }
#fullmap .fp .fp-go { background: #eac17c; border-color: #eac17c; color: #122b26; }
#fullmap .fp ul { list-style: none; margin: 0; padding: 0; overflow-y: auto; min-height: 0; }
#fullmap .fp li { padding: 8px 10px; border-radius: 8px; cursor: pointer; }
#fullmap .fp li span { display: block; font-size: 12px; color: #b8c8bd; }
#fullmap .fp li:hover { background: #ffffff12; }
#fullmap .fp li[aria-selected="true"] { background: #36705b; box-shadow: inset 3px 0 #eac17c; } #fullmap .fp li[aria-selected="true"] span { color: #e4eee7; }
.fp-trip { position: fixed; z-index: 40; top: 30%; left: 50%; transform: translateX(-50%); zoom: var(--text, 1); width: min(340px, 80vw); box-sizing: border-box; padding: 18px 20px; border-radius: 12px; background: #122b26f7; border: 1px solid #f8efdc45; color: #f8efdc; font: 650 16px/1.4 system-ui, sans-serif; }
.fp-trip .load-bar { margin-top: 12px; width: 100%; }
#fullmap .fp p { margin: 0; color: #d6e0d7; font-size: 13px; } #fullmap .fp-act { display: flex; gap: 6px; } #fullmap .fp-act button { flex: 1; }`;

// minimap: minimap.js · races: the race list · here(): { x, z } or null · go(place), optional: travel there, and
// blocked(): why not now, or null · starting(): the start screen is up, a place is where to begin
export async function createPlacePanel({ minimap, races, here = () => null, go = null, blocked = () => null, starting = () => false, base = './assets/' }) {
  const response = await fetch(base + 'places.json');
  if (!response.ok) throw Error('The place list could not be loaded');
  const index = createPlaceIndex(await response.json(), races);
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const root = document.createElement('div'); root.className = 'fp'; root.hidden = true; root.setAttribute('role', 'search');
  root.innerHTML = `<div class="fp-top"><input type="text" role="combobox" aria-label="Street, town or place" aria-expanded="true" aria-autocomplete="list" aria-controls="fp-list" placeholder="Street, town or place" autocomplete="off" spellcheck="false" maxlength="80"><button type="button" class="fp-close" aria-label="Close search">✕</button></div>
    <ul id="fp-list" role="listbox" aria-label="Places"></ul><p class="fp-note" role="status"></p>
    <div class="fp-act"><button type="button" class="fp-go"></button><button type="button" class="fp-pin">Set a pin</button></div><p class="fp-keys"></p>`;
  minimap.searchHost.append(root);
  const $ = s => root.querySelector(s), input = $('input'), list = $('ul'), note = $('.fp-note'), goButton = $('.fp-go'), pinButton = $('.fp-pin');
  let results = [], chosen = 0, lookTimer = 0;
  const distance = p => { const at = !starting() && here(); return at ? fmtDist(Math.hypot(p.x - at.x, p.z - at.z), { round: 10 }) : ''; };

  // nothing typed: the pin, the towns (nearest first), then the landmarks
  function usual() {
    const at = here(), pin = minimap.pin && !starting() ? [{ name: 'Your pin', type: 'pin', kind: 'On the map', where: '', ...minimap.pin }] : [];
    const towns = at && !starting() ? [...index.towns].sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z)) : index.towns;
    return [...pin, ...towns, ...index.list.filter(p => p.kind === 'Landmark')];
  }
  function search() {
    results = input.value.trim() ? index.find(input.value, { from: starting() ? null : here(), limit: 12 }) : usual();
    list.replaceChildren(...results.map((p, i) => {
      const row = document.createElement('li'), more = document.createElement('span');
      row.id = 'fp-' + i; row.setAttribute('role', 'option'); row.textContent = p.name;
      more.textContent = [p.kind, p.where, distance(p)].filter(Boolean).join(' · '); row.append(more);
      row.addEventListener('click', () => { choose(i); input.focus({ preventScroll: true }); });
      row.addEventListener('dblclick', () => act());
      return row;
    }));
    choose(0, !!input.value.trim()); list.scrollTop = 0;
  }
  function choose(i, look = true) {
    chosen = Math.max(0, Math.min(results.length - 1, i));
    [...list.children].forEach((row, k) => row.setAttribute('aria-selected', String(k === chosen)));
    const row = list.children[chosen], place = results[chosen];
    if (row) { input.setAttribute('aria-activedescendant', row.id); row.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
    // the map follows once the choice rests, so holding an arrow key does not redraw it for every row
    clearTimeout(lookTimer);
    if (look && place) lookTimer = setTimeout(() => minimap.showPlace(place, place.type === 'town' ? 5000 : 1600), 180);
    else if (!place) minimap.showPlace(null);
    refresh();
  }
  function refresh(text = '') {
    const place = results[chosen], why = go && blocked();
    goButton.hidden = !go; goButton.disabled = !place || !!why; goButton.textContent = starting() ? 'Start here' : 'Go there';
    pinButton.hidden = starting(); pinButton.disabled = !place || place.type === 'pin';
    note.textContent = text || (!results.length ? 'Nothing found. Try fewer letters, or add the town.' : why || ''); note.hidden = !note.textContent;
    $('.fp-keys').textContent = starting() ? '↑ ↓ choose · Enter starts there' : go ? '↑ ↓ choose · Enter goes there · Shift Enter sets a pin' : '↑ ↓ choose · Enter sets a pin';
  }
  function pin() {
    const place = results[chosen]; if (!place || starting() || place.type === 'pin') return;
    clearTimeout(lookTimer); minimap.setPin({ x: place.x, z: place.z }); minimap.showPlace(place, 1600); close();
  }
  function act() {
    const place = results[chosen]; if (!place) return;
    if (!go) { pin(); return; }
    const why = blocked(); if (why) { refresh(why); return; }
    close(); go(place);
  }
  // straight to the pin, without the list; when it can't be now the list opens and says why
  function goToPin() {
    if (!minimap.pin) return;
    if (!go || blocked()) { open(); refresh(blocked() || ''); return; }
    close(); go({ name: 'Your pin', type: 'pin', ...minimap.pin });
  }
  // the card while the ground at the other end loads; shown(null) takes it away
  const trip = document.createElement('div'); trip.className = 'fp-trip'; trip.hidden = true;
  trip.innerHTML = '<div role="status"></div><div class="load-bar" role="progressbar" aria-label="Loading the map there" aria-valuemin="0" aria-valuemax="100"><i></i></div>';
  document.body.append(trip);
  function travelling(place, state) {
    trip.hidden = !place; if (!place) return;
    const text = `Going to ${place.type === 'pin' ? 'your pin' : place.name}${place.where ? ', ' + place.where : ''}`, percent = Math.floor((state?.fraction || 0) * 100);
    if (trip.firstChild.textContent !== text) trip.firstChild.textContent = text;
    trip.lastChild.setAttribute('aria-valuenow', percent); trip.querySelector('i').style.width = percent + '%';
  }
  function open() { root.hidden = false; minimap.searchHost.classList.add('open'); input.value = ''; search(); input.focus({ preventScroll: true }); }
  function close() {
    if (root.hidden) return;
    clearTimeout(lookTimer); root.hidden = true; minimap.searchHost.classList.remove('open');
    if (root.contains(document.activeElement)) document.activeElement.blur();
  }
  input.addEventListener('input', search);
  goButton.addEventListener('click', act); pinButton.addEventListener('click', pin); $('.fp-close').addEventListener('click', close);
  root.addEventListener('keydown', e => {
    e.stopPropagation();                                   // typing never reaches the map or the vehicle
    if (e.isComposing) return;
    if (e.code === 'Escape') { e.preventDefault(); close(); return; }
    if (e.target !== input) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); choose(chosen + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); e.shiftKey ? pin() : act(); }
  });
  minimap.onClose(() => { close(); minimap.showPlace(null); });
  return { open, close, goToPin, travelling, refresh: () => { if (!root.hidden) refresh(); }, get isOpen() { return !root.hidden; }, index };
}
