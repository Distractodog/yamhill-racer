// The Garage's first page (V, Menu → Garage, the start screen): the chosen vehicle large in the showroom (frontstage.js),
// Car · Bike · Aircraft along the top, that kind's types in a strip that scrolls sideways, and on the left the type's
// name, what it is and 1–5 stat bars (vehiclestats.js). Choosing goes through vehicles.choose (vehicles.js).
// Keys (read by vehicles.js's listener): V / Esc close · J / M / T / B close it and open their panel · 1–3 switch at once ·
// ←/→ or A/D move · ↓/S into the types, ↑/W back · Enter chooses · Tab cycles inside. Mouse and touch: a click on a type
// shows it, a click on the type already shown (or Drive) takes it. Game keys are held off while it's open (main.js
// readInput; single player also pauses physics there). During a race the types are locked, as the paint page is.
import { vehicleTypes, typeInfo } from './vehicletypes.js';
import { VEHICLES } from './vehicles.js';
import { typeStats } from './vehiclestats.js';
import { isKey, shortcut, actionKeys, keyText } from './keys.js';

const KINDS = VEHICLES.map(v => v.kind);
const LABEL = { car: 'Car', bike: 'Bike', jet: 'Aircraft' };
const CHIP_W = 360, CHIP_H = 225;
export const CLOSE = '<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16"/></svg>';
// a strip that scrolls sideways: the wheel moves it too
export const sideways = el => el.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) { el.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// First paint while the personalised 3D thumbnails are compiling. Each row of grid.webp
// is the corresponding factory model, independent of picker order or unlocked types.
const portraits = 'airliner blackbird classic dirt fighter formula heli muscle prop race rally sport sports stealth stunt tank truck'.split(' ');
export function factoryPicture(canvas, id, ready) {
  const row = portraits.indexOf(id);
  canvas.style.background = ready || row < 0 ? '' : `url(./assets/ui/grid.webp) center ${100 * row / (portraits.length - 1)}% / 100% ${100 * portraits.length}% no-repeat`;
}

function statsHTML(kind, id) {
  const s = typeStats(kind, id);
  return `<span class="vp-stats" aria-hidden="true">${[s.top, s.handling, s.offroad].map((n, i) =>
    `<span class="vp-stat"><span class="vp-stat-l">${s.labels[i]}</span><span class="vp-bars">${'<i class="on"></i>'.repeat(n)}${'<i></i>'.repeat(5 - n)}</span></span>`).join('')}</span>`;
}
const statsText = (kind, id) => { const s = typeStats(kind, id); return [s.top, s.handling, s.offroad].map((n, i) => `${s.labels[i]} ${n} of 5`).join(', '); };

// vehicles (vehicles.js), thumbs (vehiclethumbs.js); onOpen: close other panels and drop held keys;
// racing(): a race is on (types locked, a switch ends it); canOpen(): false while it may not open (the spawn map);
// onGarage(kind, back): the Garage button, for the vehicle picked here; back() returns here
export const RACE_LOCKED = 'Finish or leave your race to change type';      // (the Garage's race message, main.js)
export function createVehiclePicker({ vehicles, thumbs, onOpen = () => {}, onClose = () => {}, racing = () => false, canOpen = () => true, onGarage = null, canGarage = () => true, starting = () => false, stage = null }) {
  const types = kind => vehicleTypes(kind, { race: racing() });
  const chipsHTML = kind => types(kind).map(t => `
    <button type="button" class="vp-chip" data-kind="${kind}" data-type="${t.id}" data-row="types" aria-describedby="vp-desc">
      <canvas width="${CHIP_W}" height="${CHIP_H}" aria-hidden="true"></canvas><span class="vp-name" aria-hidden="true">${esc(t.name)}</span>
    </button>`).join('');
  const root = document.createElement('section');
  root.id = 'veh-menu'; root.hidden = true;
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'vp-title');
  root.innerHTML = `<div class="room-turn" aria-hidden="true"></div>
    <header class="room-head"><h2 id="vp-title">Garage</h2>
      <div class="vp-cards room-tabs" role="group" aria-label="Vehicle">${KINDS.map((kind, i) => `
        <button type="button" class="vp-card" data-kind="${kind}" data-row="cards" aria-describedby="vp-desc"><span class="room-key" aria-hidden="true">${i + 1}</span>${LABEL[kind]}</button>`).join('')}</div>
      <button type="button" class="vp-close room-close" aria-label="Close vehicles">${CLOSE}</button></header>
    <div class="vp-info"><h3 class="vp-now"></h3><p class="vp-desc" id="vp-desc"></p><div class="vp-now-stats"></div></div>
    <div class="vp-side"><p class="vp-lock" id="vp-lock" role="status" hidden>${RACE_LOCKED}</p>
      <button type="button" id="garage-button" class="vp-garage" data-row="garage" aria-haspopup="dialog">Paint</button><button type="button" class="vp-go go">Drive</button></div>
    <div class="vp-types strip">${KINDS.map(kind => `
      <div class="vp-row" data-kind="${kind}" role="group" aria-label="${LABEL[kind]} types" hidden>${chipsHTML(kind)}</div>`).join('')}</div>
    <p class="vp-help"></p>`;
  document.body.append(root);
  const cards = [...root.querySelectorAll('.vp-card')], rows = [...root.querySelectorAll('.vp-row')];
  const chipsOf = kind => [...root.querySelectorAll(`.vp-chip[data-kind="${kind}"]`)];
  const garage = root.querySelector('.vp-garage'), go = root.querySelector('.vp-go'); garage.hidden = !onGarage;
  stage?.handle(root.querySelector('.room-turn')); sideways(root.querySelector('.vp-types'));
  const lockNote = root.querySelector('.vp-lock');
  let open = false, sel = 0, row = 'cards', tsel = 0, downSel = '';

  const kindAt = i => KINDS[i];
  const typeIndex = kind => Math.max(0, types(kind).findIndex(t => t.id === vehicles.getType(kind)));
  function helpFor(kind, id) {
    const v = vehicles.vehicleFor(kind, id), base = VEHICLES.find(x => x.kind === kind).help;
    if (id === 'heli') return '{powerUp}/{powerDown} up/down · {rudderLeft}/{rudderRight} turn · {noseDown} {noseUp} {rollLeft} {rollRight} tilt to fly that way (let go to hover) · land gently on flat ground';
    if (v?.help) return v.help;
    return typeInfo(kind, id)?.physics?.noWheelie ? base.replace('{lean} wheelie · ', '') : base;
  }

  function paint(canvas, kind, id) {
    const img = thumbs?.get(kind, id);
    factoryPicture(canvas, id, img);
    if (!img) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  function paintAll(kind = null, id = null) {
    root.querySelectorAll('.vp-chip').forEach(c => { if (!kind || (c.dataset.kind === kind && c.dataset.type === id)) paint(c.querySelector('canvas'), c.dataset.kind, c.dataset.type); });
  }
  thumbs?.onUpdate((kind, id) => { if (open) paintAll(kind, id); });

  // everything that depends on the current vehicle / types / selection
  function refresh() {
    const curKind = vehicles.current.kind, kind = kindAt(sel), race = racing();
    cards.forEach((c, i) => {
      const k = c.dataset.kind, id = vehicles.getType(k), t = typeInfo(k, id), now = k === curKind;
      c.classList.toggle('cur', now); c.classList.toggle('sel', i === sel);
      if (now) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current');
      c.setAttribute('aria-label', `${LABEL[k]}: ${t.name}. Key ${i + 1}. ${statsText(k, id)}.${now ? ' Driving now.' : ''}`);
    });
    rows.forEach(r => { r.hidden = r.dataset.kind !== kind; });
    chipsOf(kind).forEach((c, i) => {
      const id = c.dataset.type, mine = id === vehicles.getType(kind), now = mine && kind === curKind;
      c.classList.toggle('cur', mine); c.classList.toggle('sel', i === tsel);
      if (mine) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current');
      // locked in a race: still focusable (so the reason is read out), but choosing it only shows the message
      c.setAttribute('aria-disabled', String(race));
      c.setAttribute('aria-label', `${typeInfo(kind, id).name}. ${statsText(kind, id)}.${now ? ' Driving now.' : mine ? ' Your ' + LABEL[kind].toLowerCase() + '.' : ''}${race ? ' ' + RACE_LOCKED + '.' : ''}`);
    });
    root.querySelector('.vp-types').classList.toggle('locked', race);
    if (!race) lockNote.classList.remove('flash');
    lockNote.hidden = !race;
    const shown = types(kind)[tsel] || typeInfo(kind, vehicles.getType(kind)), mine = shown.id === vehicles.getType(kind);
    root.querySelector('.vp-now').textContent = shown.name; root.querySelector('.vp-desc').textContent = shown.description;
    root.querySelector('.vp-now-stats').innerHTML = statsHTML(kind, shown.id);
    go.textContent = starting() ? 'Choose' : 'Drive'; go.disabled = race && !mine;
    root.querySelector('.vp-help').textContent = keyText(helpFor(kind, shown.id));
    garage.disabled = !canGarage(); garage.title = garage.disabled ? 'Finish or leave your race first' : '';
    thumbs?.want([...KINDS.map(k => [k, vehicles.getType(k)]), ...types(kind).map(t => [kind, t.id])]);
  }
  function focusSel() {
    const b = row === 'garage' ? garage : row === 'types' ? chipsOf(kindAt(sel))[tsel] : cards[sel];
    b?.focus({ preventScroll: true }); (row === 'garage' ? null : chipsOf(kindAt(sel))[tsel])?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'instant' });
  }
  function select(i, { r = row, t = null, focus = true } = {}) {
    const changed = i !== sel;
    sel = (i + KINDS.length) % KINDS.length; row = r;
    if (t !== null) tsel = t; else if (changed || r === 'cards') tsel = typeIndex(kindAt(sel));
    refresh(); if (focus) focusSel();
  }

  // a type chip in a race: no change, the message flashes (the picker stays open)
  function chooseType(kind, id) {
    if (!racing()) { choose(kind, id); return; }
    lockNote.classList.remove('flash'); void lockNote.offsetWidth; lockNote.classList.add('flash');
  }
  function choose(kind, id = null) {
    if (starting()) { vehicles.setType(kind, id || vehicles.getType(kind)); vehicles.switchTo(kind, { place: false }); }
    close();                // back to driving: focus leaves the page's buttons (Space = handbrake)
    if (!starting()) vehicles.choose(kind, id);
  }
  function openGarage() {
    if (garage.disabled) return;
    const kind = kindAt(sel), id = types(kind)[tsel]?.id;
    if (id && id !== vehicles.getType(kind)) vehicles.setType(kind, id, { activate: !starting() && kind === vehicles.current.kind });
    onGarage(kind, () => { show(); if (open) select(KINDS.indexOf(kind), { r: 'garage' }); });
  }
  // Closed, it leaves focus on nothing, however it was opened: the next Space is the handbrake.
  function show() {
    if (open || !canOpen()) return;
    onOpen();
    rows.forEach(r => { r.innerHTML = chipsHTML(r.dataset.kind); });
    open = true; root.hidden = false; document.body.classList.add('room-open');
    sel = Math.max(0, KINDS.indexOf(vehicles.current.kind)); row = 'cards'; tsel = typeIndex(kindAt(sel));
    refresh(); paintAll(); focusSel();
  }
  function close() {
    if (!open) return;
    open = false; root.hidden = true; document.body.classList.remove('room-open');
    if (root.contains(document.activeElement)) document.activeElement.blur();
    onClose();
  }

  // ---- mouse / touch
  // (pointerdown focuses a type, which selects it, so the click below looks at the selection from before)
  const at = () => `${kindAt(sel)}/${types(kindAt(sel))[tsel]?.id}`;
  root.addEventListener('pointerdown', () => { downSel = at(); }, true);
  root.querySelector('.vp-close').addEventListener('click', () => close());
  garage.addEventListener('click', openGarage);
  go.addEventListener('click', () => { const kind = kindAt(sel), id = types(kind)[tsel]?.id; if (id === vehicles.getType(kind)) choose(kind); else chooseType(kind, id); });
  cards.forEach((c, i) => c.addEventListener('click', () => { select(i, { r: 'cards' }); }));
  root.addEventListener('click', e => {
    const c = e.target.closest?.('.vp-chip'); if (!c) return;
    if (e.detail && downSel !== `${c.dataset.kind}/${c.dataset.type}`) { select(KINDS.indexOf(c.dataset.kind), { r: 'types', t: chipsOf(c.dataset.kind).indexOf(c) }); return; }
    chooseType(c.dataset.kind, c.dataset.type);
  });
  // Tab / click focus moves the selection with it
  root.addEventListener('focusin', e => {
    const b = e.target.closest?.('[data-row]'); if (!b) return;
    if (b === garage) { row = 'garage'; refresh(); return; }
    const i = KINDS.indexOf(b.dataset.kind), t = b.dataset.type ? chipsOf(b.dataset.kind).indexOf(b) : null;
    if (i !== sel || b.dataset.row !== row || (t !== null && t !== tsel)) select(i, { r: b.dataset.row, t, focus: false });
  });

  // ---- keys (vehicles.js calls this from its capture listener)
  function keydown(e) {
    if (e.gameUI) return;
    if (open ? shortcut(e, 'vehicles') : isKey(e, 'vehicles')) { if (!e.repeat) open ? close() : show(); e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!open) return;
    // another panel's key (J races, M map, T settings, B builder): close the picker and hand the key on, so that panel
    // opens (vehicles.js's listener runs before theirs)
    if (shortcut(e, 'races map settings build')) { if (!e.repeat) close(); return; }
    const letter = e.key?.length === 1 ? e.key.toLowerCase() : '';     // (A/D/W/S by the printed letter too)
    e.gameUI = true; e.stopImmediatePropagation();
    const is = (code, l) => e.code === code || letter === l;
    const step = is('ArrowLeft') || is('KeyA', 'a') ? -1 : is('ArrowRight') || is('KeyD', 'd') ? 1 : 0;
    if (e.code === 'Escape') { e.preventDefault(); close(); }
    else if (/^(Digit|Numpad)[1-9]$/.test(e.code)) { const k = KINDS[+e.code.slice(-1) - 1]; if (k) { e.preventDefault(); choose(k); } }
    else if (step) {
      e.preventDefault();
      if (row === 'cards') select(sel + step);
      else if (row === 'types') { const n = types(kindAt(sel)).length; select(sel, { t: (tsel + step + n) % n }); }
    }
    else if (is('ArrowDown') || is('KeyS', 's')) { e.preventDefault(); if (row === 'cards') select(sel, { r: 'types', t: typeIndex(kindAt(sel)) }); else if (row === 'types' && !garage.hidden && !garage.disabled) select(sel, { r: 'garage' }); }
    else if (is('ArrowUp') || is('KeyW', 'w')) { e.preventDefault(); if (row === 'types') select(sel, { r: 'cards' }); else if (row === 'garage') select(sel, { r: 'types', t: typeIndex(kindAt(sel)) }); }
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      if (document.activeElement?.classList.contains('vp-close')) close();
      else if (document.activeElement === go) go.click();
      else if (row === 'garage') openGarage();
      else if (row === 'types') chooseType(kindAt(sel), chipsOf(kindAt(sel))[tsel]?.dataset.type); else choose(kindAt(sel));
    }
    else if (e.code === 'Tab') {
      const items = [...root.querySelectorAll('button')].filter(b => !b.disabled && b.getClientRects().length);
      const first = items[0], last = items.at(-1);
      if (e.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    }
    // Space: the focused button's own click (chooses it); anything else is kept from the game
  }

  vehicles.onSwitch(() => { if (open) refresh(); });
  vehicles.onTypeChange?.(() => { if (open) { refresh(); paintAll(); } });
  const api = { show, close, keydown, get open() { return open; }, get selected() { return { kind: kindAt(sel), row, type: types(kindAt(sel))[tsel]?.id || vehicles.getType(kindAt(sel)) }; } };
  vehicles.setPicker?.(api);
  return api;
}
