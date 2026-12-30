// The race menu (J): the chosen race's route drawn large over the map picture, its name, facts, medal times, your best time
// and the vehicle you will drive on the left, and every race as a card in a strip that scrolls sideways along the bottom;
// tabs Car / Bike / Aircraft / All, and in a multiplayer game with other players "Invite players" (mp/races.js).
// challenges.js owns it and passes keys in while it's open. Keys: ←/→/↑/↓ choose · 1–4 filter · Enter start · Esc (or J,
// in challenges.js) close. Mouse: click a card to select it, click it again (or Start) to race.
import { fmtDist } from './units.js';
import { CLOSE, sideways } from './vehiclepicker.js';
import { signal } from './comfort.js';
import { MEDALS, MEDAL_ICON, MEDAL_NAME } from './medals.js';

export const FILTERS = [{ id: 'car', label: 'Car' }, { id: 'bike', label: 'Bike' }, { id: 'jet', label: 'Aircraft' }, { id: 'all', label: 'All' }];
const VEHICLE = { car: { label: 'Car' }, bike: { label: 'Bike' }, jet: { label: 'Aircraft' } };
const PREVIEW_W = 352, PREVIEW_H = 198;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const raceKind = c => (VEHICLE[c.vehicle] ? c.vehicle : 'car');
// what a card says about a race: distance · vehicle · ramps (or rings in the air)
export function raceFacts(c) {
  const kind = raceKind(c);
  const n = kind === 'jet' ? c.gates.length - 1 : (c.ramps || []).length;
  const extra = kind === 'jet' ? `${n} ring${n === 1 ? '' : 's'}` : n ? `${n} ramp${n === 1 ? '' : 's'}` : '';
  return { dist: fmtDist(c.length), vehicle: VEHICLE[kind].label, extra };
}
// list indices shown under a filter, in menu order
export const filterRaces = (list, filter) => list.map((c, i) => i).filter(i => filter === 'all' || raceKind(list[i]) === filter);

// ---------------------------------------------------------------- route pictures
// The map picture as minimap.js preloaded it (shared, already decoded) and mapimage.js's level-aware drawing.
// No picture (Node tests, a failed load): the cards keep their plain background and the route alone.
let picture = null;
export function mapPicture(base) {
  if (!picture) picture = (async () => {
    if (typeof Image === 'undefined') return null;
    const [mm, mi] = await Promise.all([import('./minimap.js'), import('./mapimage.js')]);
    const { meta, img } = await mm.preloadMinimap(base);
    return { meta, img, revision: () => mi.mapImageRevision(img), sharpen: () => mi.upgradeMapImage(img), cut: rects => mi.cutMapImage(img, rects),
      draw: (...args) => mi.drawMapImage(...args, { upgrade: false, patches: false }) };
  })().catch(() => null);
  return picture;
}

// where a picture's route sits: fitted into `area` (x, y, width, height as parts of the canvas), at least ~800 m across
const WHOLE = [0, 0, 1, 1];
function routeView(W, H, c, [ax, ay, aw, ah] = WHOLE) {
  const pts = c.route?.length > 1 ? c.route : c.gates.map(g => [g.x, g.z]);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const mpc = Math.max((x1 - x0) / (W * aw * 0.82), (z1 - z0) / (H * ah * 0.76), 800 / W);          // metres per canvas px
  return { pts, mpc, cx: (x0 + x1) / 2 - W * (ax + aw / 2 - .5) * mpc, cz: (z0 + z1) / 2 - H * (ay + ah / 2 - .5) * mpc };
}
// the part of the full map picture under it, or null for a long route: the picture's ½ level is sharp enough there
export function routeCut(c, meta, W = PREVIEW_W, H = PREVIEW_H, area = WHOLE) {
  const { cx, cz, mpc } = routeView(W, H, c, area), px = mpc / meta.mpp, u = (cx - meta.extent[0]) / meta.mpp, v = (cz - meta.extent[1]) / meta.mpp;
  if (px > 2) return null;
  const sx = Math.floor(u - W / 2 * px) - 2, sy = Math.floor(v - H / 2 * px) - 2;         // 2 px around for filtering at the edge
  return { sx, sy, sw: Math.ceil(u + W / 2 * px) + 2 - sx, sh: Math.ceil(v + H / 2 * px) + 2 - sy };
}

// one card's picture: the route over the map, start and finish marked. cut: { image, sx, sy } from routeCut, if ready
export function drawRoutePreview(canvas, c, pic, cut = null, area = WHOLE) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, { pts, cx, cz, mpc } = routeView(W, H, c, area);
  const at = (x, z) => [W / 2 + (x - cx) / mpc, H / 2 + (z - cz) / mpc], k = Math.max(1.6, H / 110);       // k: how thick the lines are
  ctx.fillStyle = '#2b323c'; ctx.fillRect(0, 0, W, H);
  if (pic) {
    const [ex0, ez0] = pic.meta.extent;
    const ox = W / 2 - (cx - ex0) / mpc, oy = H / 2 - (cz - ez0) / mpc, s = pic.meta.mpp / mpc;
    if (cut) ctx.drawImage(cut.image, ox + cut.sx * s, oy + cut.sy * s, cut.image.width * s, cut.image.height * s);
    else try { pic.draw(ctx, pic.img, ox, oy, s); } catch {}
    ctx.fillStyle = '#12151a59'; ctx.fillRect(0, 0, W, H);                                 // a little darker: the line stands out
  }
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.beginPath(); pts.forEach(([x, z], i) => { const [u, v] = at(x, z); i ? ctx.lineTo(u, v) : ctx.moveTo(u, v); });
  ctx.strokeStyle = '#12151ad0'; ctx.lineWidth = 3.4 * k; ctx.stroke();
  ctx.strokeStyle = '#ffc914'; ctx.lineWidth = 1.7 * k; ctx.stroke();
  const dot = (x, z, r, fill, ring = '#12151a') => {
    const [u, v] = at(x, z); ctx.beginPath(); ctx.arc(u, v, r * k / 2, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = k; ctx.strokeStyle = ring; ctx.stroke();
  };
  for (const r of c.ramps || []) dot(r.x, r.z, 3.2, '#ff4716');
  if (raceKind(c) === 'jet') for (const g of c.gates.slice(1, -1)) dot(g.x, g.z, 3.2, '#ffffff00', '#ffffffcc');
  const [ex, ez] = pts[pts.length - 1], [sx, sz] = pts[0];
  dot(ex, ez, 6, '#ffffff'); { const [u, v] = at(ex, ez); const q = 1.5 * k; ctx.fillStyle = '#12151a'; ctx.fillRect(u - q, v - q, q, q); ctx.fillRect(u, v, q, q); }
  dot(sx, sz, 6, signal('start'), '#ffffff');
}

// a race's route over the whole window (the race menu, the loading screen): at once, then sharp when the full picture is there
export const ROUTE_AREA = [.4, .1, .58, .62];
export function bigRoute(canvas, base) {
  let token = 0, timer = 0;
  return async (c, now = false) => {
    const mine = ++token; clearTimeout(timer);
    await new Promise(r => { timer = setTimeout(r, now ? 0 : 60); });
    const W = canvas.clientWidth, H = canvas.clientHeight; if (mine !== token || !W) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const pic = await mapPicture(base); if (mine !== token) return;
    drawRoutePreview(canvas, c, pic, null, ROUTE_AREA); if (!pic) return;
    const cut = routeCut(c, pic.meta, W, H, ROUTE_AREA); if (!cut || cut.sw * cut.sh > 9e6) return;
    try { const [image] = await pic.cut([cut]) || []; if (image) { if (mine === token) drawRoutePreview(canvas, c, pic, { image, sx: cut.sx, sy: cut.sy }, ROUTE_AREA); image.close(); } } catch {}
  };
}

// list: challenges.json; best(): { raceId: { time, splits } }; medals: medals.js createMedals(); rewards: rewards.js;
// fmtTime: challenges.js's; onStart(i) / onInvite(i): race i; canInvite(): show "Invite players"; racing(): a run is on;
// refuses(race): why the player's vehicle type cannot drive it (or nothing); others(race): the types that can { id, name };
// onStart(i, run, type): with that type; garage: { type(kind), set(kind, id), thumb(kind, id), want(list) } for the vehicle's row; onClose(): the menu closed by itself (Esc, ✕, a click outside, Start)
export function createRaceMenu({ list, best, medals, rewards = null, fmtTime, base = './assets/', onStart = () => {}, onInvite = () => false,
  canInvite = () => false, racing = () => false, refuses = () => '', others = () => [], garage = null, onClose = () => {} }) {
  const root = document.createElement('section');
  root.id = 'ch-menu'; root.className = 'rm'; root.hidden = true;
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'rm-title');
  root.innerHTML = `<canvas class="rm-map" aria-hidden="true"></canvas>
    <header class="room-head"><h2 id="rm-title">Races</h2>
      <div class="rm-tabs room-tabs" role="tablist" aria-label="Vehicle">${FILTERS.map((f, k) => `<button type="button" class="rm-tab" role="tab" data-f="${f.id}"><span class="room-key" aria-hidden="true">${k + 1}</span>${f.label}</button>`).join('')}</div>
      <span class="rm-tally" aria-label="Your medals"></span><button type="button" class="rm-close room-close" aria-label="Close races">${CLOSE}</button></header>
    <div class="rm-info"><div class="rm-detail" id="rm-detail" aria-live="polite"></div>
      <div class="rm-car" hidden><button type="button" class="rm-prev" aria-label="Previous vehicle"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M13 3 6 10l7 7"/></svg></button><canvas width="360" height="225" aria-hidden="true"></canvas><b></b><button type="button" class="rm-next" aria-label="Next vehicle"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="m7 3 7 7-7 7"/></svg></button></div>
      <div class="rm-actions"><button type="button" class="rm-start go">Start</button><button type="button" class="rm-times">Fastest times</button><button type="button" class="rm-invite" hidden>Invite players</button></div></div>
    <div class="reward-collection"></div>
    <div class="rm-cards strip" role="listbox" aria-labelledby="rm-title"><div class="rm-row">${list.map((c, i) => `
      <button type="button" class="ch-item rm-card" role="option" data-i="${i}" data-kind="${raceKind(c)}" aria-describedby="rm-detail">
        <canvas width="${PREVIEW_W}" height="${PREVIEW_H}" aria-hidden="true"></canvas><span class="rm-won" aria-hidden="true"></span>
        <span class="rm-text"><b class="rm-name">${esc(c.name)}</b><span class="rm-best"></span></span>
      </button>`).join('')}<p class="rm-empty" hidden>No races here yet.</p></div></div>`;
  document.body.append(root);
  const cards = [...root.querySelectorAll('.rm-card')], tabs = [...root.querySelectorAll('.rm-tab')];
  const detail = root.querySelector('.rm-detail'), inviteBtn = root.querySelector('.rm-invite');
  const paintBig = bigRoute(root.querySelector('.rm-map'), base), carRow = root.querySelector('.rm-car'); sideways(root.querySelector('.rm-cards'));
  let open = false, sel = 0, filter = 'all', drawnRev = -1, shownRace = -1;

  const visible = () => filterRaces(list, filter);
  const timeOf = id => best()?.[id]?.time;
  function medalChips(c, have) {
    if (!c.medals) return '';
    return `<div class="rm-targets">${MEDALS.map(m => `<span class="rm-target${have && MEDALS.indexOf(m) >= MEDALS.indexOf(have) ? ' got' : ''}" title="${MEDAL_NAME[m]}: ${fmtTime(c.medals[m])} or faster">${MEDAL_ICON[m]}${fmtTime(c.medals[m])}</span>`).join('')}</div>`;
  }

  // everything that depends on the selection, the filter, best times, medals, units or multiplayer
  function refresh() {
    const shown = new Set(visible());
    if (!shown.has(sel) && shown.size) sel = [...shown][0];
    tabs.forEach(t => t.setAttribute('aria-selected', String(t.dataset.f === filter)));
    cards.forEach((card, i) => {
      const c = list[i], f = raceFacts(c), won = medals.get(c.id), t = timeOf(c.id);
      card.hidden = !shown.has(i);
      card.classList.toggle('sel', i === sel); card.setAttribute('aria-selected', String(i === sel));
      card.querySelector('.rm-won').innerHTML = won ? MEDAL_ICON[won] : '';
      const no = refuses(c);
      card.querySelector('.rm-best').textContent = t != null ? `${f.dist} · ${fmtTime(t)}` : f.dist;
      card.setAttribute('aria-label', `${c.name}. ${[f.vehicle, f.dist, f.extra].filter(Boolean).join(', ')}. ${t != null ? `Best ${fmtTime(t)}` : 'No time yet'}${won ? `, ${MEDAL_NAME[won]} medal` : ''}.${no ? ` ${no}.` : ''}`);
    });
    root.querySelector('.rm-empty').hidden = shown.size > 0;
    const c = list[sel], won = medals.get(c?.id), t = c && timeOf(c.id), no = c && refuses(c);
    const f = c && raceFacts(c);
    detail.innerHTML = c ? `<h3>${esc(c.name)}</h3><p class="rm-facts">${[f.vehicle, f.dist, f.extra].filter(Boolean).join(' · ')}</p><p class="rm-desc">${esc(c.desc || '')}${c.pace === 'top' ? ' Medal times are for the race car flat out.' : ''}</p>${medalChips(c, won)}
      <p class="rm-you">${t != null ? `Your best <b>${fmtTime(t)}</b>` : 'No time yet'}</p>
      ${no ? `<div class="rm-refused"><b class="rm-no">${esc(no)}.</b> <span>Drive another one:</span> <div>${others(c).map(o => `<button type="button" class="rm-other" data-type="${esc(o.id)}">${esc(o.name)}</button>`).join('')}</div></div>` : ''}` : '';
    showCar(c, no);
    if (open && sel !== shownRace && c) { shownRace = sel; paintBig(c); }
    const tally = medals.tally();
    root.querySelector('.rm-tally').innerHTML = MEDALS.map(m => `<span title="${MEDAL_NAME[m]} medals">${MEDAL_ICON[m]}${tally[m]}</span>`).join('');
    if (rewards) root.querySelector('.reward-collection').innerHTML = `<h3>Paint to win</h3>${rewards.list().map(r => `<p class="reward-chip${r.unlocked ? ' unlocked' : ''}" title="${esc(r.description)}">${esc(r.name)} <b>${r.unlocked ? 'Won' : `${r.completed} of ${r.total}`}</b></p>`).join('')}`;
    inviteBtn.hidden = !canInvite();
    root.querySelector('.rm-start').disabled = !c || !!no;
  }
  // the vehicle you will drive: ◂ ▸ through the types this race allows
  const allowed = c => others(c);
  function showCar(c, no) {
    const kind = c && raceKind(c), id = garage?.type(kind); carRow.hidden = !garage || !c || !!no || allowed(c).length < 2; if (carRow.hidden) return;
    carRow.querySelector('b').textContent = allowed(c).find(t => t.id === id)?.name || '';
    const canvas = carRow.querySelector('canvas'), ctx = canvas.getContext('2d'), img = garage.thumb(kind, id);
    ctx?.clearRect(0, 0, canvas.width, canvas.height); if (img) ctx.drawImage(img, 0, 0, canvas.width, canvas.height); else garage.want([[kind, id]]);
  }
  function stepCar(step) {
    const c = list[sel], all = allowed(c), kind = raceKind(c), at = all.findIndex(t => t.id === garage.type(kind));
    garage.set(kind, all[(at + step + all.length) % all.length].id); refresh();
  }
  carRow.querySelector('.rm-prev').addEventListener('click', () => stepCar(-1)); carRow.querySelector('.rm-next').addEventListener('click', () => stepCar(1));

  // Short routes are closer than the ½ level is sharp: once the full picture is here their squares are cut from it, all
  // in one go, and each card is painted for the last time (sharp).
  let repaint = 0, cutting = false, cutTries = 3;
  const sharp = new Set();
  async function sharpenCards(pic) {
    if (cutting || cutTries <= 0 || sharp.size) return;
    const wanted = list.map((c, i) => ({ i, ...routeCut(c, pic.meta) })).filter(r => r.sw);
    if (!wanted.length) return;
    cutting = true;
    try {
      const images = await pic.cut(wanted.map(({ sx, sy, sw, sh }) => ({ sx, sy, sw, sh })));
      images?.forEach((image, k) => {
        const { i, sx, sy } = wanted[k];
        drawRoutePreview(cards[i].querySelector('canvas'), list[i], pic, { image, sx, sy }); image.close(); sharp.add(i);
      });
    } catch { cutTries--; } finally { cutting = false; }
  }
  async function paintPreviews() {
    const pic = await mapPicture(base);
    if (!open) return;
    const rev = pic ? pic.revision() : 0;
    if (rev !== drawnRev) {
      drawnRev = rev;
      cards.forEach((card, i) => { if (!sharp.has(i)) try { drawRoutePreview(card.querySelector('canvas'), list[i], pic); } catch {} });
    }
    if (pic) { pic.sharpen(); sharpenCards(pic); }                   // the full picture, for short routes' close views
    clearTimeout(repaint); repaint = setTimeout(() => { if (open) paintPreviews(); }, 900);    // redraw when it is there
  }

  const focusSel = () => cards[sel]?.focus?.({ preventScroll: true });
  function select(i, { focus = true } = {}) {
    if (i == null || !list[i]) return;
    sel = i; refresh();
    cards[sel]?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'instant' });
    if (focus) focusSel();
  }
  function setFilter(f) { filter = f; refresh(); cards[sel]?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'instant' }); focusSel(); }
  function move(step) {
    const v = visible(); if (!v.length) return;
    const k = v.indexOf(sel), n = v.length;
    select(v[Math.abs(step) === 1 ? (k + step + n) % n : Math.min(n - 1, Math.max(0, k + step))]);
  }

  // opts.from: the button that opened it (☰ Menu → Races); dismissing the menu (Esc, ✕, a click outside) gives focus
  // back to the button it came from (the finish screen's), if that is still there. From the ☰ Menu, J or a start ring:
  // the game, focus on nothing.
  let returnFocus = null;
  function show(i = sel, opts = {}) {
    if (opts.filter) filter = opts.filter;
    if (i != null && list[i]) sel = i;
    if (!filterRaces(list, filter).includes(sel)) filter = 'all';
    if (!open) returnFocus = opts.from ? (opts.from.closest?.('#menu-panel') ? null : opts.from) : null;
    open = true; root.hidden = false; shownRace = -1; document.body.classList.add('room-open');
    refresh(); focusSel(); cards[sel]?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'instant' });
    paintPreviews();
  }
  // restore: the player dismissed it. Otherwise (a race starting, another panel opening) focus just leaves the menu, so
  // the next Space is the handbrake, not a button press.
  function close({ restore = false } = {}) {
    if (!open) return;
    open = false; root.hidden = true; document.body.classList.remove('room-open');
    const back = restore ? returnFocus : null; returnFocus = null;
    if (back?.isConnected && !back.closest?.('[hidden]')) back.focus({ preventScroll: true });
    else if (root.contains?.(document.activeElement)) document.activeElement.blur();
    onClose();
  }
  const dismiss = () => close({ restore: true });
  const startSel = () => {
    if (!list[sel]) return;
    if (refuses(list[sel])) detail.querySelector('.rm-other')?.focus(); else onStart(sel);      // refused: on to the ones that can
  };
  detail.addEventListener('click', e => { const b = e.target.closest?.('.rm-other'); if (b) onStart(sel, undefined, b.dataset.type); });

  // ---- mouse
  addEventListener('resize', () => { if (open && list[sel]) paintBig(list[sel]); });
  root.querySelector('.rm-close').addEventListener('click', dismiss);
  root.querySelector('.rm-start').addEventListener('click', startSel);
  root.querySelector('.rm-times').addEventListener('click', async e => {
    const i = sel, button = e.currentTarget;
    try {
      const { board } = await import('./scores.js');
      if (open && sel === i) board(list[i], run => onStart(i,run), fmtTime);
    } catch { button.textContent = 'Times unavailable'; }
  });
  inviteBtn.addEventListener('click', () => { if (!onInvite(sel)) refresh(); });       // (nobody to invite any more: hide it)
  tabs.forEach(t => t.addEventListener('click', () => setFilter(t.dataset.f)));
  // (pressing a card focuses it, which selects it, so a click looks at the selection from before the press)
  let downSel = 0;
  root.addEventListener('pointerdown', () => { downSel = sel; }, true);
  cards.forEach((card, i) => {
    card.addEventListener('click', e => {
      const was = e.detail === 0 ? sel : downSel;           // detail 0: Space / Enter on the focused card
      if (i === was && e.detail <= 1) startSel(); else if (i !== sel) select(i, { focus: false });
    });
    card.addEventListener('dblclick', () => { if (i === sel && !root.hidden) startSel(); });
  });
  // Tab focus moves the selection with it
  root.addEventListener('focusin', e => { const card = e.target.closest?.('.rm-card'); if (card && +card.dataset.i !== sel) select(+card.dataset.i, { focus: false }); });

  // ---- keys (challenges.js calls this from its capture listener while the menu is open); true = handled here
  function keydown(e) {
    const code = e.code, focused = document.activeElement?.closest?.('#ch-menu button');
    // Space on any focused button, Enter on one that isn't a card: its own (native) click; gameUI keeps main.js from
    // cancelling it as a driving key
    if (focused && (code === 'Space' || (/Enter$/.test(code) && !focused.classList.contains('rm-card')))) { e.gameUI = true; return false; }
    let handled = true;
    if (code === 'ArrowLeft') move(-1);
    else if (code === 'ArrowRight') move(1);
    else if (code === 'ArrowUp') move(-1);
    else if (code === 'ArrowDown') move(1);
    else if (/^(Digit|Numpad)[1-4]$/.test(code)) setFilter(FILTERS[+code.slice(-1) - 1].id);
    else if (code === 'Enter' || code === 'NumpadEnter') startSel();
    else if (code === 'Escape') dismiss();
    else handled = false;
    if (handled) { e.preventDefault(); e.gameUI = true; e.stopImmediatePropagation(); }
    return handled;
  }

  // the race after `i` in the menu's current filter (wraps), for the finish screen's "Next race"
  function nextAfter(i) {
    const v = filterRaces(list, filter).includes(i) ? filterRaces(list, filter) : list.map((c, k) => k);
    return v[(v.indexOf(i) + 1) % v.length];
  }

  return { root, show, close, keydown, refresh, thumbs: () => { if (open && list[sel]) showCar(list[sel], refuses(list[sel])); }, select, nextAfter, setFilter,
    get open() { return open; }, get selected() { return sel; }, get filter() { return filter; } };
}
