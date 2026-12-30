import { lazy, ignoreLoadError } from './lazy.js';
let createPlacePicker, createEarthMap, zoomForSpan, createSpaceMap;
export const loadEarth = lazy(async () => {
  const api = await import('./earth/entry.js');
  ({ createPlacePicker, createEarthMap, zoomForSpan } = api);
  return api;
});
export const loadSpaceMap = async () => {
  ({ createSpaceMap } = await import('./space/spacemap.js'));
};
import { comfort, signal } from './comfort.js';
import { drawMapImage, prepareMapImage, mapImageRevision, mapImageReady, warmMapImage } from './mapimage.js';
import { createMapDetail, mapDetailLevel } from './mapdetail.js';
import { createMapDetail as createMapImagery } from './minimapdetail.js';
import { createSettle, placeNames, snapshotPlace, createQuiet, easeZoom, wheelEases, drawRatio } from './mapview.js';
import { isKey, keyText, onKeys, onTouch, tapText } from './keys.js';
// Map: a small north-up corner map that follows the car, and a full map of the whole area (M, or click it).
// The full map zooms (scroll / pinch / + −, around the pointer) and pans (drag). A click drops a pin
// (click it again, 📍 or P to clear); pin.js guides you to it.
// The picture is baked by tools/build_minimap.py (ground colours + roads, trails, buildings, ponds).
export const LABELS = [
  { name: 'Delphian', x: -560, z: 60 },
  { name: 'Willamina', x: -3640, z: 3330 },
  { name: 'Sheridan', x: 3800, z: 1400, beside: true },
  { name: 'Bellevue', x: 11860, z: -2110 },
  { name: 'McMinnville', x: 19100, z: -11000 },
  { name: 'Amity', x: 18620, z: -560 },
  { name: 'Ballston', x: 13430, z: 4790 },
  { name: 'Perrydale', x: 13830, z: 7900 },
  { name: 'Whiteson', x: 19090, z: -4680 },
];

// Which name wins where two would overlap on the full map, most important first; a name not listed here comes last.
// Sheridan, the campus's own town, is always there: with no room on its spot, its name stands beside it (`beside`).
const NAME_ORDER = ['Delphian', 'Sheridan', 'McMinnville', 'Newberg', 'Keizer', 'West Salem', 'Dallas', 'Willamina',
  'Dundee', 'Dayton', 'Lafayette', 'Carlton', 'Yamhill', 'Amity', 'Grand Ronde', 'Saint Paul', 'Brooks', 'Rickreall'];
const nameRank = ({ name }) => { const i = NAME_ORDER.indexOf(name); return i < 0 ? NAME_ORDER.length : i; };

export const PIN_COLOR = '#ff2fd6';      // magenta: apart from the challenge colours (cyan / orange / yellow)
// Earth mode: the corner map is earth/earthmap.js around the player, EARTH_SPAN m across (~500 sq mi), redrawn
// every EARTH_REDRAW_S; M opens the Earth tab on the player at EARTH_FULL_ZOOM, zoomable out to the whole world.
export const EARTH_SPAN = 36000, EARTH_REDRAW_S = .25, EARTH_FULL_ZOOM = 11;

// The map picture and its ½ ¼ ⅛ levels (made in a worker: mapimage.js) are started early (main.js calls this before the
// world loads), so the spawn map, the first thing a player sees, opens with them ready instead of drawing the
// original while the world is still being built.
const preloads = new Map();
export function preloadMinimap(base = './assets/') {
  if (!preloads.has(base)) preloads.set(base, (async () => {
    const meta = await fetch(base + 'minimap.json').then(r => r.json());
    // the small overview (~1 MB) is all the start needs; mapimage.js fetches the full one when a view is zoomed in
    const blob = await fetch(base + meta.preview).then(r => r.blob());
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    await img.decode();
    prepareMapImage(img, blob, { size: meta.size, full: base + meta.full });
    return { meta, img };
  })());
  return preloads.get(base);
}
const LEVELS_WAIT_MS = 10000;      // a worker that never answers does not hold the game up longer than this

export async function createMinimap(base = './assets/', { lazyTabs = false, earthEnabled = false } = {}) {
  if (!lazyTabs) await Promise.all([earthEnabled && loadEarth(), loadSpaceMap()]);
  const { meta, img } = await preloadMinimap(base);
  await Promise.race([mapImageReady(img), new Promise(r => setTimeout(r, LEVELS_WAIT_MS))]);
  const imagery = createMapImagery(meta, base);
  const [ex0, ez0] = meta.extent, mpp = meta.mpp, [mapW, mapH] = meta.size;    // map units: pixels of the full overview
  // While the full map is zoomed / dragged (and QUIET_MS after) it is "busy": it draws at pixel ratio 1, and the game
  // holds its world building and warm-up (main.js) and the street detail's parsing (hold) until it is quiet again.
  const quiet = createQuiet(), waiters = [];
  let goal = null;                 // eased zoom under way (wheel notch, + −): { z, fx, fy } (anchor as canvas fraction)
  const busyNow = () => open && (moving || !!goal || pointers.size > 0 || quiet.busy(performance.now()));
  const detail = createMapDetail(base, { hold: () => busyNow() ? new Promise(r => waiters.push(r)) : null });
  // the still full map is cached in two layers: the picture (mapBase: overview + street imagery) and over it the
  // roads, buildings and names (mapVec, transparent; drawing them is the slow part). While the view moves only the
  // picture is drawn, and mapVec as it was, moved and scaled (mapview.js); both are redrawn once it is still.
  const mapBase = document.createElement('canvas'), mapCtx = mapBase.getContext('2d');
  const mapVec = document.createElement('canvas'), vecCtx = mapVec.getContext('2d');
  let mapBaseKey = '', mapVecKey = '', vecView = null, moving = false;
  const settle = createSettle();
  const toPx = (x, z) => [(x - ex0) / mpp, (z - ez0) / mpp];   // world metres → map image pixels
  const towns = LABELS.concat(meta.towns || []).sort((a, b) => nameRank(a) - nameRank(b));
  // The names that fit at this scale (CSS px per metre). The view's position plays no part, so dragging never changes
  // them; kept until the scale does. Widths are measured once per text size.
  const nameWidths = new Map();
  let shownNames = [], shownScale = 0, shownSize = 0;
  function namesAt(scale, size) {
    if (scale === shownScale && size === shownSize) return shownNames;
    let widths = nameWidths.get(size);
    if (!widths) {
      vecCtx.save(); vecCtx.font = nameFont(size);
      nameWidths.set(size, widths = towns.map(t => vecCtx.measureText(t.name).width)); vecCtx.restore();
    }
    shownScale = scale; shownSize = size;
    return shownNames = placeNames(towns, widths, scale, size);
  }
  const rim = meta.rim || null;
  // canvas position of the scenery circle, given the image's top-left and px-per-image-pixel
  const rimAt = (ox, oy, s) => {
    const [ix, iy] = toPx(rim.cx, rim.cz);
    return [ox + ix * s, oy + iy * s, rim.r / mpp * s];
  };
  function strokeRim(ctx, ox, oy, s, d) {
    if (!rim) return;
    const [x, y, r] = rimAt(ox, oy, s);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = '#c2f3ff'; ctx.lineWidth = Math.max(1.5 * d, Math.min(3.5 * d, 24 / mpp * s)); ctx.stroke();
  }

  const corner = document.createElement('div');
  corner.id = 'minimap';
  corner.title = 'Full map ({map})';
  corner.innerHTML = '<canvas></canvas><button aria-label="Open full map">⤢</button><span class="mm-n">N</span>';
  const full = document.createElement('div');
  full.id = 'fullmap';
  full.innerHTML = '<canvas></canvas><div class="fm-hint">↱ for road directions · click to drop a pin · scroll or + − to zoom · drag to move · {map} or Esc to close</div>' +
    '<div class="fm-status" aria-live="polite"></div><div class="fm-scale"></div><div class="fm-zoom"><button data-z="in" title="Zoom in ({zoomIn})">+</button><button data-z="out" title="Zoom out ({zoomOut})">−</button>' +
    '<button data-z="fit" title="Whole map ({zoomFit})">⤢</button><button data-z="car" title="Centre on car">◎</button>' +
    '<button data-z="directions" title="Road directions" aria-label="Road directions">↱</button><button data-z="unpin" title="Remove the pin ({removePin})">📍</button><button data-z="close" title="Close ({map})">✕</button></div>';
  const routeBadge = '<div class="mm-route" hidden><span></span><button type="button" aria-label="Clear directions" title="Clear directions">✕</button></div>';
  corner.insertAdjacentHTML('beforeend', routeBadge);
  full.insertAdjacentHTML('beforeend', routeBadge);
  // Find a place: the button here, the panel (placepanel.js) joins it when first opened
  full.insertAdjacentHTML('beforeend', '<div class="fm-find"><button type="button" class="fm-find-open" title="Find a place ({search})">Find a place</button> <button type="button" class="fm-find-open" data-pin hidden>Go to the pin</button></div>');
  const css = document.createElement('style');
  css.textContent = `#minimap .mm-route, #fullmap .mm-route { position:absolute; bottom:8px; left:8px; right:8px; display:flex; align-items:center; justify-content:space-between; gap:6px; padding:5px 7px; border-radius:7px; background:#10251fee; color:#fff; font:600 12px/1.3 system-ui; }
    #fullmap .mm-route { left:calc(3vw + 12px); right:auto; bottom:calc(3vh + 12px); max-width:min(420px,70vw); font-size:14px; }
    #minimap .mm-route[hidden], #fullmap .mm-route[hidden] { display:none; }
    #minimap .mm-route button, #fullmap .mm-route button { position:static; flex:0 0 20px; width:20px; height:20px; border:0; border-radius:4px; background:transparent; color:#fff; font:16px/1 system-ui; cursor:pointer; padding:0; }
    #minimap .corner-space { position:absolute; inset:0; pointer-events:none; }
    #minimap .corner-space[hidden], #minimap.space-view .mm-n { display:none; }
    #minimap.space-view button { z-index:1; }
    #minimap .corner-earth { position:absolute; inset:0; pointer-events:none; }
    #minimap .corner-earth[hidden] { display:none; }
    #minimap.earth-view .mm-route, #minimap.earth-view button, #minimap.earth-view .mm-n { z-index:1; }
    #fullmap { cursor: default; } #fullmap canvas { cursor: grab; touch-action: none; }
    #fullmap canvas.drag { cursor: grabbing; }
    #fullmap .fm-tabs { position:absolute; left:calc(3vw + 12px); top:calc(3vh + 12px); display:flex; gap:4px; z-index:2; }
    #fullmap .fm-tabs button { border:1px solid #ffffff30; border-radius:8px; background:#10251fee; color:#fff; padding:8px 12px; font:600 13px system-ui; cursor:pointer; }
    #fullmap .fm-tabs button[aria-selected="true"] { background:#36705b; border-color:#83ffcf; }
    #fullmap .fm-find { position:absolute; left:calc(3vw + 12px); top:calc(3vh + 56px); z-index:2; }
    #fullmap .fm-find-open { border:0; border-radius:8px; background:#eac17c; color:#122b26; padding:9px 14px; font:700 14px system-ui; cursor:pointer; box-shadow:0 2px 8px #0005; }
    #fullmap .fm-find.open .fm-find-open, #fullmap.space-view .fm-find { display:none; }
    #fullmap .fm-space, #fullmap .fm-earth { position:absolute; inset:3vh 3vw; }
    #fullmap .place-picker { position:absolute; inset:0; display:flex; flex-direction:column; gap:8px; padding:50px 0 8px; }
    #fullmap .place-picker[hidden], #fullmap .fm-earth[hidden], #fullmap.earth-view .fm-zoom { display:none; }
    #fullmap .pp-search { margin:0 8px; padding:9px 12px; border:1px solid #ffffff30; border-radius:8px; background:#10251fee; color:#fff; font:14px system-ui; }
    #fullmap .pp-results { position:absolute; left:8px; top:96px; width:min(520px,60%); z-index:3; display:flex; flex-direction:column; border-radius:8px; overflow:hidden; background:#10251ffa; }
    #fullmap .pp-results[hidden] { display:none; }
    #fullmap .pp-result { border:0; border-bottom:1px solid #ffffff18; background:none; color:#fff; padding:9px 12px; font:13px system-ui; text-align:left; cursor:pointer; }
    #fullmap .pp-result:hover { background:#36705b; }
    #fullmap .pp-none { color:#fffb; padding:9px 12px; font:13px system-ui; }
    #fullmap .pp-map { flex:1; min-height:0; width:calc(100% - 16px); margin:0 8px; border-radius:8px; cursor:crosshair; touch-action:none; }
    #fullmap .pp-go { display:flex; align-items:center; gap:12px; margin:0 8px; color:#fff; font:600 13px system-ui; }
    #fullmap .pp-go[hidden] { display:none; }
    #fullmap .pp-go button { border:1px solid #83ffcf; border-radius:8px; background:#36705b; color:#fff; padding:8px 14px; font:600 13px system-ui; cursor:pointer; }
    #fullmap .pp-credits { color:#fff9; font:11px system-ui; margin:0 12px; padding-right:150px; }
    #fullmap .fm-tabs[hidden], #fullmap .fm-space[hidden], #fullmap.space-view > canvas, #fullmap.space-view:not(.spawn-picker) .fm-hint,
    #fullmap.space-view .fm-status, #fullmap.space-view .fm-scale, #fullmap.space-view .mm-route,
    #fullmap.space-view [data-z="car"], #fullmap.space-view [data-z="directions"], #fullmap.space-view [data-z="unpin"] { display:none; }
    #fullmap.space-view .fm-zoom { z-index:2; }
    #fullmap.space-view .space-map { border-radius:8px; }
    #fullmap .fm-space canvas { width:100%; height:100%; }
    #fullmap .fm-space, #fullmap .fm-earth { padding-top:50px; box-sizing:border-box; background:#14201e; border-radius:8px; }
    #fullmap .fm-status { position:absolute; left:calc(3vw + 12px); bottom:calc(3vh + 12px); color:#f2f5e9; background:#14291ed9; border-radius:8px; padding:6px 10px; font:12px system-ui,sans-serif; pointer-events:none; }
    #fullmap .fm-scale { position:absolute; right:calc(3vw + 16px); bottom:calc(3vh + 16px); border:solid #fff; border-width:0 2px 2px; height:18px; color:white; font:11px system-ui,sans-serif; text-align:center; text-shadow:0 1px 3px #000; pointer-events:none; }
    #fullmap.spawn-picker .fm-hint { top: 20px; padding: 12px 20px; border-radius: 12px; background: #10251fee; font-size: 18px; font-weight: 700; text-align: center; width: min(700px, 75vw); }
    #fullmap.spawn-picker:has(.fm-tabs) .fm-hint { top:auto; bottom:20px; z-index:2; pointer-events:none; box-sizing:border-box; width:max-content; max-width:calc(100% - 40px); }
    #fullmap.spawn-picker:has(.fm-tabs) .fm-status { bottom:calc(3vh + 64px); } #fullmap.spawn-picker:has(.fm-tabs) .fm-scale { bottom:calc(3vh + 68px); }
    #fullmap .fm-zoom { position: absolute; right: calc(3vw + 12px); top: calc(3vh + 12px); display: flex; flex-direction: column; gap: 6px; }
    #fullmap .fm-zoom button { width: 36px; height: 36px; border: 0; border-radius: 9px; background: #000b; color: #fff;
      font: 700 20px/1 system-ui, sans-serif; cursor: pointer; box-shadow: 0 2px 8px #0005; }
    #fullmap .fm-zoom button:hover { background: #000e; }
    #fullmap .fm-zoom button:disabled { opacity: .35; cursor: default; }
    #fullmap .fm-zoom button[data-z="close"] { font-size: 16px; }
    #fullmap .fm-zoom button[data-z="unpin"] { margin-top: 8px; font-size: 16px; position: relative; }
    #fullmap .fm-zoom button[data-z="unpin"]::after { content: ''; position: absolute; left: 7px; right: 7px; top: 17px;
      height: 2px; background: #fff; transform: rotate(-45deg); }`;
  document.head.append(css);
  document.body.append(corner, full);
  const cc = corner.querySelector('canvas'), fc = full.querySelector('canvas');
  const cctx = cc.getContext('2d'), fctx = fc.getContext('2d');
  const zoomIn = full.querySelector('[data-z="in"]'), zoomOut = full.querySelector('[data-z="out"]');
  const unpinButton = full.querySelector('[data-z="unpin"]'), statusEl = full.querySelector('.fm-status'), scaleEl = full.querySelector('.fm-scale');

  let directionMode = false, directionBegin = null, directionChoose = null, directionClear = null, directions = null;
  let searchBegin = null, found = null;                  // found: the place the search shows, ringed on the map
  const closeListeners = [];
  const searchHost = full.querySelector('.fm-find');
  const goPin = searchHost.querySelector('[data-pin]');
  searchHost.querySelector('button').addEventListener('click', () => searchBegin?.());
  goPin.addEventListener('click', () => searchBegin?.(true));
  let open = false, viewM = 600, spawnPicker = null, spawnSpacePicker = null, spawnHint = null;
  // key names in the hint and the button titles
  const named = [corner, ...full.querySelectorAll('[title*="{"]')].map(el => [el, el.title]), hintText = full.querySelector('.fm-hint').textContent;
  let normalHint = '';
  function nameKeys() {
    for (const [el, title] of named) el.title = keyText(title);
    const hint = full.querySelector('.fm-hint'), plain = hint.textContent === normalHint || !normalHint;
    normalHint = onTouch() ? 'Tap to drop a pin · pinch to zoom · drag to move' : keyText(hintText); if (plain) hint.textContent = normalHint;
  }
  nameKeys(); onKeys(nameKeys);
  let cornerSpaceMap = null;
  let spaceMap = null, spacePanel = null, spaceTabs = null, spaceView = false, spaceAway = false, spaceState = {}, earthAway = false;
  let earthRoute;
  let earthPanel = null, earthPicker = null, earthView = false;
  let cornerEarth = null, cornerEarthCanvas = null, earthFrame = null, earthAt = null, earthT = 0;   // earthAt: player { lat, lon, heading }
  function syncCornerEarth() {
    const show = earthAway && !spaceAway;
    corner.classList.toggle('earth-view', show);
    if (cornerEarthCanvas) cornerEarthCanvas.hidden = !show;
  }
  const spaceListeners = [], earthListeners = [];
  function syncTabs() {
    const names = ['Yamhill', ...(earthEnabled ? ['Earth'] : []), ...(spaceMap ? ['Solar system'] : [])];
    spaceTabs?.remove(); spaceTabs = null;
    if (names.length < 2) return;
    spaceTabs = document.createElement('div'); spaceTabs.className = 'fm-tabs'; spaceTabs.setAttribute('role', 'tablist');
    for (const name of names) {
      const button = document.createElement('button'); button.textContent = name; button.type = 'button';
      button.setAttribute('role', 'tab'); button.addEventListener('click', () => selectView(name)); spaceTabs.append(button);
    }
    full.append(spaceTabs);
  }
  function selectSpace(value) { selectView(value ? 'Solar system' : 'Yamhill'); }
  let requested;
  function selectView(name) {
    if (name === 'Earth' && !earthEnabled) return;
    requested = name;
    if (name === 'Earth' && !createPlacePicker) {
      loadEarth().then(() => { if (open && requested === name) selectView(name); }).catch(ignoreLoadError);
      return;
    }
    spaceView = name === 'Solar system' && !!spaceMap;
    earthView = name === 'Earth';
    if (earthView && !earthPanel) {
      earthPanel = document.createElement('div'); earthPanel.className = 'fm-earth';
      full.append(earthPanel);
      earthPicker = createPlacePicker({ container: earthPanel, route: () => earthRoute, onPick: place => { for (const fn of earthListeners) fn(place); } });
    }
    const hint = spaceView ? 'Click a planet or moon to start in space' : earthView ? 'Search for a place, or zoom in and click a city on the map, then Go here' : spawnHint;
    full.querySelector(".fm-hint").textContent = tapText(spawnPicker || earthView ? hint : normalHint);
    full.classList.toggle('space-view', spaceView || earthView);
    full.classList.toggle('earth-view', earthView);
    if (spacePanel) spacePanel.hidden = !spaceView;
    if (earthPanel) { earthPanel.hidden = !earthView; earthView ? earthPicker.open() : earthPicker.close(); }
    if (spaceTabs) {
      spaceTabs.hidden = false;
      const current = earthView ? 'Earth' : spaceView ? 'Solar system' : 'Yamhill';
      spaceTabs.querySelectorAll('button').forEach(button => button.setAttribute('aria-selected', String(button.textContent === current)));
    }
    moving = false; goal = null; quiet.reset();
    if (spaceView) { zoomIn.disabled = zoomOut.disabled = false; spaceMap.draw(spaceState); }
  }
  function refreshSpace() {
    let unlocked = false;
    try { unlocked = localStorage.getItem('yr-space') === '1'; } catch {}
    if (unlocked && createSpaceMap && !spaceMap) {
      spacePanel = document.createElement('div'); spacePanel.className = 'fm-space'; spacePanel.hidden = true;
      full.append(spacePanel);
      cornerSpaceMap = createSpaceMap({ container: corner, compact: true });
      cornerSpaceMap.canvas.className = 'corner-space';
      cornerSpaceMap.canvas.hidden = true;
      spaceMap = createSpaceMap({ container: spacePanel, onPick: id => { if (spawnPicker) { spawnSpacePicker?.(id); return; } for (const fn of spaceListeners) fn(id); } });
    }
    if (!unlocked && spaceMap) {
      cornerSpaceMap.canvas.remove(); cornerSpaceMap = null;
      spacePanel.remove(); spaceMap = spacePanel = null;
    }
    syncTabs();
    corner.classList.toggle('space-view', unlocked && spaceAway);
    if (cornerSpaceMap) cornerSpaceMap.canvas.hidden = !spaceAway;
    if (earthAway && !spaceAway) selectView('Earth'); else selectSpace(unlocked && spaceAway);
  }

  // full map view: zoom 1 = whole map fits; (vx, vy) = image pixel at the centre of the canvas
  const MAX_ZOOM = 1024;         // vector detail remains crisp down to individual metres
  let zoom = 1, vx = mapW / 2, vy = mapH / 2, carPx = [vx, vy];
  // a phone's screen is low and wide: the map opens large enough to fill it, until the player moves it. ⤢ shows all of it
  let framed = null;             // [canvas width, height, zoom, vx, vy] as this set them
  function frameView() {
    const w = fc.clientWidth, h = fc.clientHeight;
    if (!framed || !w || !h || framed[0] === w && framed[1] === h) return;
    if (framed[0] && (framed[2] !== zoom || framed[3] !== vx || framed[4] !== vy)) { framed = null; return; }
    zoom = 1; vx = mapW / 2; vy = mapH / 2;
    if (onTouch() && Math.min(innerWidth, innerHeight) <= 520) {
      const fitted = Math.min(w / mapW, h / mapH), across = 2 * (rim ? rim.r / mpp : Math.min(mapW, mapH) / 2);
      zoom = Math.max(1, Math.hypot(w, h) / (across * fitted)); if (rim) [vx, vy] = toPx(rim.cx, rim.cz);
      const s = fitted * zoom; if (Math.abs(carPx[0] - vx) * s > w / 2 - 40 || Math.abs(carPx[1] - vy) * s > h / 2 - 40) [vx, vy] = carPx;
    }
    fc.width = w; fc.height = h; clampView(); framed = [w, h, zoom, vx, vy];
  }
  const toggle = v => {
    if (spawnPicker && v !== true) return;
    open = v ?? !open; full.classList.toggle('open', open); corner.classList.toggle('hidden', open);
    if (!open) { detail.update([0,0,0,0],0); moving = false; for (const fn of closeListeners) fn(); }
    if (open) { refreshSpace(); zoom = 1; vx = mapW / 2; vy = mapH / 2; framed = [0, 0]; settle.reset(); }       // always opens on the whole map
    if (open && earthAway && earthAt && earthPicker) {         // Earth mode: on the player, ready to zoom out
      earthPicker.focus(earthAt.lat, earthAt.lon, EARTH_FULL_ZOOM); earthPicker.setPlayer(earthAt.lat, earthAt.lon, earthAt.heading);
    }
    goal = null; quiet.reset();
  };
  for (const panel of [corner, full]) panel.querySelector('.mm-route button').addEventListener('click', e => { e.stopPropagation(); directionClear?.(); });
  corner.addEventListener('click', () => toggle(true));
  full.addEventListener('click', e => { if (e.target === full) toggle(false); });   // the dark border closes it

  const fitScale = () => Math.min(fc.width / mapW, fc.height / mapH);
  function clampView() {          // never scroll past the edge of the map picture
    const s = fitScale() * zoom, hw = fc.width / s / 2, hh = fc.height / s / 2;
    vx = hw * 2 >= mapW ? mapW / 2 : Math.min(mapW - hw, Math.max(hw, vx));
    vy = hh * 2 >= mapH ? mapH / 2 : Math.min(mapH - hh, Math.max(hh, vy));
    if (rim && zoom > 1) {
      const [rx, ry] = toPx(rim.cx, rim.cz), dx = vx - rx, dy = vy - ry;
      const limit = Math.max(0, rim.r / mpp - Math.min(hw, hh) * .35), length = Math.hypot(dx, dy);
      if (length > limit + 1e-7) { vx = rx + dx / length * limit; vy = ry + dy / length * limit; }
    }
  }
  // zoom by factor f keeping the image point under canvas pixel (cx, cy) where it is
  function zoomAt(f, cx = fc.width / 2, cy = fc.height / 2) {
    const s0 = fitScale() * zoom, ix = vx + (cx - fc.width / 2) / s0, iy = vy + (cy - fc.height / 2) / s0;
    zoom = Math.min(MAX_ZOOM, Math.max(1, zoom * f));
    const s1 = fitScale() * zoom; vx = ix - (cx - fc.width / 2) / s1; vy = iy - (cy - fc.height / 2) / s1;
    clampView();
  }
  const canvasPt = e => { const r = fc.getBoundingClientRect(); return [(e.clientX - r.left) * fc.width / r.width, (e.clientY - r.top) * fc.height / r.height]; };
  // pointers are followed in CSS px: the canvas's pixel ratio changes when a drag starts and when it settles
  const cssPt = e => { const r = fc.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const perCss = () => fc.width / (fc.getBoundingClientRect().width || 1);     // canvas px per CSS px now
  // ease toward zoom × f around canvas point (cx, cy) (update() steps it each frame); more notches add up
  function easeTo(f, cx = fc.width / 2, cy = fc.height / 2) {
    goal = { z: Math.min(MAX_ZOOM, Math.max(1, (goal?.z ?? zoom) * f)), fx: cx / fc.width, fy: cy / fc.height };
  }
  fc.addEventListener('wheel', e => {
    e.preventDefault(); quiet.touch(performance.now());
    const k = e.ctrlKey ? 0.012 : 0.0018;             // ctrlKey = trackpad pinch (small deltas)
    const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : 1) * k), [cx, cy] = canvasPt(e);
    if (wheelEases(e)) { easeTo(f, cx, cy); return; }
    zoomAt(f, cx, cy);                                 // trackpad: at once (a notch still easing keeps its remainder)
    if (goal) goal = { z: Math.min(MAX_ZOOM, Math.max(1, goal.z * f)), fx: cx / fc.width, fy: cy / fc.height };
  }, { passive: false });
  // pin: { x, z } in world metres, or null. A click (press + release without dragging) drops it; clicking on it removes it
  let pin = null; const pinListeners = [];
  try { const p = JSON.parse(localStorage.getItem('yr-pin-1') || 'null'); if (p && isFinite(p.x) && isFinite(p.z)) pin = p; } catch {}
  function setPin(p) {
    pin = p ? { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 } : null;
    try { localStorage.setItem('yr-pin-1', JSON.stringify(pin)); } catch {}
    for (const f of pinListeners) f(pin);
  }
  const onMap = (x, z) => { const [a, b] = toPx(x, z); return a >= 0 && b >= 0 && a < mapW && b < mapH && (!rim || Math.hypot(x-rim.cx,z-rim.cz)<=rim.r); };
  let drag = null, pinch = null;
  const pointers = new Map();
  const pinchState = () => { const [a,b] = [...pointers.values()]; return { x:(a[0]+b[0])/2, y:(a[1]+b[1])/2, distance:Math.hypot(a[0]-b[0],a[1]-b[1]) }; };
  fc.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    quiet.touch(performance.now());
    const p=cssPt(e); pointers.set(e.pointerId,p);fc.setPointerCapture(e.pointerId);fc.classList.add('drag');
    if (pointers.size === 1) drag = { id:e.pointerId,p,p0:p,moved:0 };
    else if (pointers.size === 2) { pinch=pinchState(); if(drag)drag.moved=Infinity; }
  });
  fc.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    quiet.touch(performance.now());
    const p=cssPt(e);pointers.set(e.pointerId,p);
    if (pointers.size === 2 && pinch) {
      const next=pinchState(),k=perCss(),s=fitScale()*zoom/k;
      vx-=(next.x-pinch.x)/s;vy-=(next.y-pinch.y)/s;
      if(pinch.distance>1)zoomAt(next.distance/pinch.distance,next.x*k,next.y*k);pinch=next;clampView();return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    const s = fitScale() * zoom / perCss();          // CSS px per picture px
    drag.moved = Math.max(drag.moved, Math.hypot(p[0] - drag.p0[0], p[1] - drag.p0[1]));
    vx -= (p[0] - drag.p[0]) / s; vy -= (p[1] - drag.p[1]) / s; drag.p = p; clampView();
  });
  function endPointer(e) {
    pointers.delete(e.pointerId);pinch=null;
    if(pointers.size===1){const[id,p]=[...pointers][0];drag={id,p,p0:p,moved:Infinity};}
    else {drag=null;fc.classList.remove('drag');}
  }
  fc.addEventListener('pointerup', e => {
    const click = pointers.size === 1 && drag && drag.id === e.pointerId && drag.moved < 6;
    endPointer(e);
    if (!click) return;
    const [cx, cy] = canvasPt(e), s = fitScale() * zoom, d = perCss();
    const ix = vx + (cx - fc.width / 2) / s, iy = vy + (cy - fc.height / 2) / s;
    if (spawnPicker) {
      spawnPicker(ex0 + ix * mpp, ez0 + iy * mpp);
      return;
    }
    if (directionMode) { directionChoose?.(ex0 + ix * mpp, ez0 + iy * mpp, 6 * d * mpp / s); return; }
    if (pin) {                                     // clicked on the pin (its head sits ~19 px above the point): remove it
      const [qx, qy] = toPx(pin.x, pin.z);
      if (Math.hypot((qx - ix) * s, (qy - iy) * s - 13 * d) < 16 * d) { setPin(null); return; }
    }
    const x = ex0 + ix * mpp, z = ez0 + iy * mpp;
    if (onMap(x, z)) setPin({ x, z });
  });
  fc.addEventListener('pointercancel', endPointer);
  fc.addEventListener('lostpointercapture', e => { if (pointers.has(e.pointerId)) endPointer(e); });
  const ZOOM_STEP = 1.6;
  function zoomCmd(z) {
    if (spaceView) {
      if (z === 'close') toggle(false);
      else if (z === 'in' || z === 'out') spaceMap.zoomBy(z === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP);
      else if (z === 'fit') spaceMap.reset();
      return;
    }
    if (earthView) {                               // + − on the Earth map (its buttons are hidden; keys still work)
      if (z === 'close') toggle(false);
      else if (z === 'in' || z === 'out') earthPicker.zoomBy(z === 'in' ? 2 : .5);
      return;
    }
    if (['in', 'out', 'fit', 'car'].includes(z)) quiet.touch(performance.now());
    if (z === 'directions' && !spawnPicker) directionBegin?.();
    else if (z === 'in') easeTo(ZOOM_STEP);
    else if (z === 'out') easeTo(1 / ZOOM_STEP);
    else if (z === 'fit') { goal = null; zoom = 1; clampView(); }
    else if (z === 'car') { goal = null; zoom = Math.max(zoom, 40); [vx, vy] = carPx; clampView(); }
    else if (z === 'close') toggle(false);
    else if (z === 'unpin' && !spawnPicker) setPin(null);
  }
  full.querySelectorAll('.fm-zoom button').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); zoomCmd(b.dataset.z); }));

  function fit(canvas, d = Math.min(devicePixelRatio, 2)) {   // keep the canvas backing store at its CSS size × pixel ratio
    const r = canvas.getBoundingClientRect();
    const w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return d;
  }

  function arrow(ctx, x, y, angle, size) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, -size); ctx.lineTo(size * 0.72, size * 0.8); ctx.lineTo(0, size * 0.38); ctx.lineTo(-size * 0.72, size * 0.8);
    ctx.closePath();
    ctx.fillStyle = signal('you'); ctx.strokeStyle = '#fff'; ctx.lineWidth = size * 0.28; ctx.lineJoin = 'round';
    ctx.stroke(); ctx.fill();
    ctx.restore();
  }

  // map pin: a teardrop whose point sits on (x, y)
  function drawPin(ctx, x, y, size) {
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-size * 0.25, -size * 0.7, -size * 0.75, -size * 1.0, -size * 0.75, -size * 1.45);
    ctx.arc(0, -size * 1.45, size * 0.75, Math.PI, 0);
    ctx.bezierCurveTo(size * 0.75, -size * 1.0, size * 0.25, -size * 0.7, 0, 0); ctx.closePath();
    ctx.fillStyle = PIN_COLOR; ctx.strokeStyle = '#fff'; ctx.lineWidth = size * 0.22; ctx.lineJoin = 'round';
    ctx.stroke(); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -size * 1.45, size * 0.28, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
  }
  // car → pin as a faint dashed line (map(x, z) → canvas px)
  function drawPinLine(ctx, map, cx, cy, d) {
    if (!pin || directions) return;
    const [a, b] = map(pin.x, pin.z);
    ctx.save(); ctx.setLineDash([6 * d, 6 * d]); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(a, b);
    ctx.strokeStyle = PIN_COLOR + '99'; ctx.lineWidth = 2.5 * d; ctx.stroke(); ctx.restore();
  }

  const nameFont = px => `700 ${px}px system-ui, sans-serif`;
  function label(ctx, text, x, y, px) {
    ctx.font = nameFont(px); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = px * 0.3; ctx.strokeStyle = '#000a'; ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y); ctx.fillStyle = '#fff'; ctx.fillText(text, x, y);
  }

  function townDot(ctx, x, y, d) {          // the town's own spot, when its name stands beside it
    ctx.beginPath(); ctx.arc(x, y, 3 * d, 0, 7); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000a'; ctx.lineWidth = 2 * d; ctx.stroke(); ctx.fill();
  }

  // challenge route + checkpoints drawn over the map: { route: [[x, z]…], gates: [{x, z}…], next } or null
  let overlay = null;
  let extraMarkers = null;   // (ctx, map, d, 'corner' | 'full') → draws more dots (multiplayer: mp/remotes.js)
  function drawOverlay(ctx, map, d) {      // map(x, z) → canvas px
    if (!overlay) return;
    const { route, gates, next } = overlay;
    ctx.save(); ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath(); route.forEach(([x, z], i) => { const [a, b] = map(x, z); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); });
    ctx.strokeStyle = '#0008'; ctx.lineWidth = 6 * d; ctx.stroke();
    ctx.strokeStyle = signal('next'); ctx.lineWidth = 3 * d; ctx.stroke();
    for (let i = gates.length - 1; i >= next; i--) {
      const [a, b] = map(gates[i].x, gates[i].z), fin = i === gates.length - 1, cur = i === next;
      ctx.beginPath();
      // clear colours: the next one is a square, the finish a chequered square, the others dots
      if (comfort.clear && (cur || fin)) ctx.rect(a - 6 * d, b - 6 * d, 12 * d, 12 * d); else ctx.arc(a, b, (cur || fin ? 6 : 3.5) * d, 0, Math.PI * 2);
      ctx.fillStyle = signal(fin ? 'finish' : cur ? 'next' : 'later'); ctx.fill();
      if (comfort.clear && fin) { ctx.fillStyle = '#111'; ctx.fillRect(a - 6 * d, b - 6 * d, 6 * d, 6 * d); ctx.fillRect(a, b, 6 * d, 6 * d); }
      ctx.strokeStyle = '#fff'; ctx.lineWidth = (cur || fin ? 2 : 1.2) * d; ctx.stroke();
    }
    ctx.restore();
  }

  function drawDirections(ctx, map, d) {
    if (!directions?.length) return;
    ctx.save(); ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath();
    directions.forEach(([x,z],i) => { const p=map(x,z); i ? ctx.lineTo(...p) : ctx.moveTo(...p); });
    ctx.strokeStyle='#10251f'; ctx.lineWidth=7*d; ctx.stroke();
    ctx.strokeStyle=signal('way'); ctx.lineWidth=4*d; ctx.stroke();
    const end=map(...directions[directions.length-1]);
    ctx.beginPath(); ctx.arc(...end,7*d,0,Math.PI*2); ctx.fillStyle=signal('way'); ctx.fill();
    ctx.strokeStyle='#fff'; ctx.lineWidth=2*d; ctx.stroke(); ctx.restore();
  }

  // x, z: car position (m); heading: radians on the map, 0 = north (up), clockwise; speed in m/s
  function update(x, z, heading, speed, dt) {
    if (spaceAway && cornerSpaceMap && !open) { cornerSpaceMap.draw(spaceState); return; }
    if (open && spaceView) { spaceMap.draw(spaceState); return; }
    if (earthAway && earthFrame && !spaceAway && (earthT += dt) >= EARTH_REDRAW_S) {   // Earth mode: ≤ 4 redraws a second
      earthT = 0;
      const [lat, lon] = earthFrame.toLatLon(x, z);
      earthAt = { lat, lon, heading };
      if (open) earthPicker?.setPlayer(lat, lon, heading);
      else if (cornerEarth) {
        cornerEarth.setPlayer(lat, lon, heading);
        cornerEarth.setView(lat, lon, zoomForSpan(lat, directions || overlay ? 1800 : EARTH_SPAN, cornerEarth.view.width));
        cornerEarth.redraw();
      }
    }
    if (open ? earthView : earthAway && earthFrame && !spaceAway) return;     // the Earth map stands in for the Yamhill one
    const [px, py] = toPx(x, z);
    if (waiters.length && !busyNow()) while (waiters.length) waiters.shift()();   // street detail parsing held meanwhile
    if (!open) {
      const d = fit(cc), W = cc.width, H = cc.height;
      viewM += (450 + Math.min(speed, 80) * 7 - viewM) * Math.min(1, dt * 1.5);   // zooms out a little at speed
      const s = W / (viewM / mpp);               // canvas px per image px
      cctx.fillStyle = '#222824'; cctx.fillRect(0, 0, W, H);   // off the map (same as the baked picture)
      cctx.imageSmoothingQuality = 'high';
      const cox = W / 2 - px * s, coy = H / 2 - py * s;
      drawMapImage(cctx, img, cox, coy, s, { upgrade: false });      // the street pictures cover it
      cctx.save();
      if (rim) { const [rx, ry, rr] = rimAt(cox, coy, s); cctx.beginPath(); cctx.arc(rx, ry, rr, 0, Math.PI * 2); cctx.clip(); }
      imagery.draw(cctx, cox, coy, s, { minScale: .1 });
      cctx.restore();
      strokeRim(cctx, cox, coy, s, d);
      const cmap = (gx, gz) => { const [a, b] = toPx(gx, gz); return [W / 2 + (a - px) * s, H / 2 + (b - py) * s]; };
      drawOverlay(cctx, cmap, d);
      drawDirections(cctx, cmap, d);
      if (pin) {                                   // pin on the corner map; held at the edge when it's further away
        let [a, b] = cmap(pin.x, pin.z); const m = 12 * d, inside = a > m && a < W - m && b > m * 2 && b < H - m;
        if (!inside) {
          const dx = a - W / 2, dy = b - H / 2, k = Math.min((W / 2 - m) / Math.abs(dx || 1e-9), (H / 2 - m) / Math.abs(dy || 1e-9));
          a = W / 2 + dx * k; b = H / 2 + dy * k;
          cctx.beginPath(); cctx.arc(a, b, 5 * d, 0, Math.PI * 2); cctx.fillStyle = PIN_COLOR; cctx.fill();
          cctx.strokeStyle = '#fff'; cctx.lineWidth = 1.6 * d; cctx.stroke();
        } else { drawPinLine(cctx, cmap, W / 2, H / 2, d); drawPin(cctx, a, b, 9 * d); }
      }
      extraMarkers?.(cctx, cmap, d, 'corner');
      arrow(cctx, W / 2, H / 2, heading, 9 * d);
    } else if (fc.clientWidth && fc.clientHeight) {      // (no size yet while the page is being built or turned)
      const now = performance.now();
      if (goal) {                              // eased zoom: this frame's share, around its anchor
        const step = easeZoom(zoom, goal.z, dt * 1000);
        zoomAt(step.zoom / zoom, goal.fx * fc.width, goal.fy * fc.height);
        if (step.done) goal = null;
      }
      carPx = [px, py]; frameView(); clampView();
      // still or moving by the view alone (not the canvas size, which follows it): moving frames draw at ratio 1
      moving=!settle.step([fc.clientWidth,fc.clientHeight,vx,vy,zoom].join(':'),now);
      const d = fit(fc, drawRatio(Math.min(devicePixelRatio, 2), moving)), W = fc.width, H = fc.height;
      const s = fitScale() * zoom, ox = W / 2 - vx * s, oy = H / 2 - vy * s;
      if (zoomIn.disabled !== (zoom >= MAX_ZOOM)) zoomIn.disabled = zoom >= MAX_ZOOM;
      if (zoomOut.disabled !== (zoom <= 1)) zoomOut.disabled = zoom <= 1;
      const fmap = (gx, gz) => { const [a, b] = toPx(gx, gz); return [ox + a * s, oy + b * s]; };
      const ppm=s/mpp,bounds=[ex0+(vx-W/2/s)*mpp,ez0+(vy-H/2/s)*mpp,ex0+(vx+W/2/s)*mpp,ez0+(vy+H/2/s)*mpp];
      const clipRim=ctx=>{if(rim){const[rx,ry,rr]=rimAt(ox,oy,s);ctx.beginPath();ctx.arc(rx,ry,rr,0,Math.PI*2);ctx.clip();}};
      const labels=ctx=>{
        if(mapDetailLevel(ppm/d)>=3)return;
        const size=zoom>25?12:15,cssScale=Math.min(fc.clientWidth/mapW,fc.clientHeight/mapH)*zoom/mpp;   // same moving or still
        for(const l of namesAt(cssScale,size)){const[lx,ly]=fmap(l.x,l.z);if(lx>-120&&ly>-30&&lx<W+120&&ly<H+30){if(l.dx)townDot(ctx,lx,ly,d);label(ctx,l.name,lx+(l.dx||0)*d,ly,size*d);}}
      };
      if(!moving){
        detail.update(bounds,ppm/d);
        const baseKey=[W,H,vx,vy,zoom,d,imagery.revision,mapImageRevision(img)].join(':');
        if(baseKey!==mapBaseKey){
          mapBase.width=W;mapBase.height=H;mapBaseKey=baseKey;
          mapCtx.fillStyle='#141816';mapCtx.fillRect(0,0,W,H);mapCtx.save();clipRim(mapCtx);
          mapCtx.imageSmoothingQuality='high';drawMapImage(mapCtx,img,ox,oy,s);
          imagery.draw(mapCtx,ox,oy,s);
          mapCtx.restore();
        }
        const vecKey=[W,H,vx,vy,zoom,d,detail.revision,imagery.revision].join(':');
        if(vecKey!==mapVecKey){
          mapVec.width=W;mapVec.height=H;mapVecKey=vecKey;vecView={ox,oy,s,w:W,h:H};
          vecCtx.save();clipRim(vecCtx);
          detail.draw(vecCtx,{bounds,ppm,d,map:fmap,water:c=>imagery.drawWater(c,ox,oy,s)});
          vecCtx.restore();strokeRim(vecCtx,ox,oy,s,d);labels(vecCtx);   // names lie over the rim, never cut by it
        }
        if(!busyNow())warmMapImage(fctx,img);   // a level tile's first upload now, under the picture, not mid-gesture
        fctx.drawImage(mapBase,0,0);fctx.drawImage(mapVec,0,0);
      }else{                                   // moving: nothing slow, nothing new requested
        fctx.fillStyle='#141816';fctx.fillRect(0,0,W,H);fctx.save();clipRim(fctx);
        fctx.imageSmoothingQuality='high';drawMapImage(fctx,img,ox,oy,s,{load:false});
        imagery.draw(fctx,ox,oy,s,{load:false});
        fctx.restore();strokeRim(fctx,ox,oy,s,d);
        const at=snapshotPlace(vecView,ox,oy,s);
        if(at)fctx.drawImage(mapVec,...at);else labels(fctx);
      }
      const stats=detail.stats,level=mapDetailLevel(ppm/d),status=statusEl;
      const statusText=level===0?'County overview':stats.pending?'Loading street detail…':stats.failed||stats.manifestError?'Some detail unavailable · overview remains visible':level===1?'Neighborhood map':level===2?'Streets & buildings':'Street-level detail';
      if(status.textContent!==statusText)status.textContent=statusText;
      const target=100*d/ppm,power=10**Math.floor(Math.log10(target)),step=[1,2,5,10].find(n=>n*power>=target)||10,metres=step*power;
      const scaleWidth=(metres*ppm/d)+'px', scaleText=metres>=1000?(metres/1000)+' km':metres+' m';
      if(scaleEl.style.width!==scaleWidth)scaleEl.style.width=scaleWidth;
      if(scaleEl.textContent!==scaleText)scaleEl.textContent=scaleText;
      fctx.save();
      if (rim) { const [rx, ry, rr] = rimAt(ox, oy, s); fctx.beginPath(); fctx.arc(rx, ry, rr, 0, Math.PI * 2); fctx.clip(); }
      drawOverlay(fctx, fmap, d);
      drawDirections(fctx, fmap, d);
      drawPinLine(fctx, fmap, ox + px * s, oy + py * s, d);
      if(unpinButton.disabled!==!pin)unpinButton.disabled=!pin;
      if(goPin.hidden!==(!pin||!!spawnPicker))goPin.hidden=!pin||!!spawnPicker;
      // pulsing ring so you can spot yourself on the big map
      const t = performance.now() / 1000, r = (10 + 8 * ((t * 1.2) % 1)) * d;
      fctx.beginPath(); fctx.arc(ox + px * s, oy + py * s, r, 0, Math.PI * 2);
      fctx.strokeStyle = `rgba(255,59,48,${1 - ((t * 1.2) % 1)})`; fctx.lineWidth = 2.5 * d; fctx.stroke();
      extraMarkers?.(fctx, fmap, d, 'full');
      arrow(fctx, ox + px * s, oy + py * s, heading, 11 * d);
      if (pin) drawPin(fctx, ...fmap(pin.x, pin.z), 13 * d);
      if (found) {
        const [a, b] = fmap(found.x, found.z);
        fctx.beginPath(); fctx.arc(a, b, 15 * d, 0, Math.PI * 2);
        fctx.strokeStyle = '#122b26'; fctx.lineWidth = 7 * d; fctx.stroke(); fctx.strokeStyle = '#eac17c'; fctx.lineWidth = 4 * d; fctx.stroke();
      }
      fctx.restore();
    }
  }

  addEventListener('keydown', e => {
    if (e.gameUI) return;
    if (isKey(e, 'map')) toggle();
    if (isKey(e, 'search') && !e.repeat && searchBegin) {
      e.preventDefault();                                  // the key itself is not typed into the search
      if (!open) toggle(true);
      if (spaceView || earthView) selectView('Yamhill');
      searchBegin();
    }
    if (e.code === 'Escape' && open) toggle(false);
    if (isKey(e, 'removePin') && pin && !spawnPicker && !spaceView) setPin(null);
    if (!open) return;
    if (isKey(e, 'zoomIn')) zoomCmd('in');
    if (isKey(e, 'zoomOut')) zoomCmd('out');
    if (isKey(e, 'zoomFit')) zoomCmd('fit');
  });
  // moving: the full map is open and its view changed in the last 150 ms (main.js leaves the 3D view behind it alone)
  // busy: moving, or input in the last QUIET_MS (main.js holds world building, warm-up and the 3D view meanwhile)
  // targetZoom: where an eased zoom is going (tools/lib/maplag.mjs)
  function earthLine(points) {
    if (!earthFrame) return;
    const line = points?.map(([x,z]) => earthFrame.toLatLon(x,z));
    cornerEarth?.setRoute(line); earthPicker?.map.setRoute(line);
  }
  return { update, toggle, towns, get detailStats() { return detail.stats; }, get zoom() { return zoom; }, get targetZoom() { return goal?.z ?? zoom; },
    get moving() { return open && moving; }, get busy() { return busyNow(); },
    setDirectionHandlers(begin, choose, clear) { directionBegin=begin; directionChoose=choose; directionClear=clear; },
    setDirectionsStatus(text) {
      for (const panel of [corner, full]) {
        const badge=panel.querySelector('.mm-route'); badge.hidden=!text;
        if (panel === full) statusEl.hidden=!!text;
        badge.querySelector('span').textContent=text || '';
      }
    },
    setEarthRoute(fn) { earthRoute=fn; },
    setDirections(points) {
      directions=points;
      earthLine(overlay?.route || points);
    },
    searchHost, setSearchHandler(begin) { searchBegin = begin; }, onClose(fn) { closeListeners.push(fn); },
    // ring a place and bring it to the middle, `across` metres of map around it; null: no ring
    showPlace(place, across = 1600) {
      found = place && { x: place.x, z: place.z };
      if (!place) return;
      goal = null; quiet.touch(performance.now());
      zoom = Math.min(MAX_ZOOM, Math.max(1, mapW * mpp / across)); [vx, vy] = toPx(place.x, place.z); clampView();
    },
    setDirectionMode(value) {
      directionMode=value;
      full.querySelector('[data-z="directions"]').setAttribute('aria-pressed', String(value));
      if (!spawnPicker) full.querySelector('.fm-hint').textContent=value ? tapText('Click a road to get directions · scroll to zoom · drag to move') : normalHint;
    },
    pickSpawn(callback, message = 'Where do you want to start? Click a point on the map · scroll to zoom · drag to move', spaceCallback = null) {
      spawnPicker = callback; spawnSpacePicker = spaceCallback; spawnHint = message;
      refreshSpace(); selectSpace(false);
      full.classList.toggle('spawn-picker', !!callback);
      full.querySelector('.fm-hint').textContent = callback ? tapText(message) : normalHint;
      for (const command of ['close', 'unpin', 'car', 'directions']) full.querySelector(`[data-z="${command}"]`).hidden = !!callback;
      if (callback && !open) toggle(true);
    }, setOverlay: o => { overlay = o; earthLine(o?.route || directions); }, get open() { return open; },
    setExtraMarkers: f => { extraMarkers = f; },
    onEarthPick: fn => { earthListeners.push(fn); },
    setEarthEnabled(enabled) {
      earthEnabled = enabled;
      if (!enabled) {
        if (earthView || requested === 'Earth') selectView('Yamhill');
        earthPicker?.destroy();
        earthPanel?.remove(); earthPanel = earthPicker = null;
        cornerEarth?.destroy();
        cornerEarthCanvas?.remove(); cornerEarthCanvas = cornerEarth = null;
      }
      refreshSpace();
    },
    setEarthAway: away => {                                // Earth mode: M opens on the Earth tab
      earthAway = !!away;
      if (!earthAway) { earthFrame = earthAt = null; earthPicker?.setPlayer(null); }
      if (earthAway && !cornerEarth) {
        cornerEarthCanvas = document.createElement('canvas'); cornerEarthCanvas.className = 'corner-earth'; corner.append(cornerEarthCanvas);
        cornerEarth = createEarthMap({ canvas: cornerEarthCanvas, interactive: false, autoRedraw: false });
      }
      syncCornerEarth(); earthT = Infinity;
    },
    // the Earth world's frame (earth/geo.js makeFrame: toLatLon(x, z)) so the corner map can follow the player
    setEarthFrame: frame => { earthFrame = frame || null; earthT = Infinity; },
    get earthCornerMap() { return cornerEarth; }, get earthPicker() { return earthPicker; },    // tests, shots
    onSpaceTarget: fn => { spaceListeners.push(fn); },
    setSpaceState: state => { spaceState = state || {}; },
    setSpaceAway: away => {
      const changed = spaceAway !== !!away;
      spaceAway = !!away;
      if (changed) refreshSpace();
      corner.classList.toggle('space-view', spaceAway && !!cornerSpaceMap);
      if (cornerSpaceMap) cornerSpaceMap.canvas.hidden = !spaceAway;
      syncCornerEarth();
    },
    get pin() { return pin; }, setPin, onPin: f => pinListeners.push(f) };
}
