// Earth map: a canvas slippy map of OpenFreeMap vector tiles (OpenMapTiles schema) in the Yamhill map's minimal style,
// from the whole world (zoom ~1) down to streets and buildings (data to zoom 14, drawn larger up to MAX_ZOOM).
// Tiles for the view only: fetched and decoded in earthmapworker.js (or here when there is no Worker), nearest first,
// at most CONCURRENCY at once; requests for tiles that left the view are cancelled. Decoded tiles are kept (LRU,
// shared by every map) and turned into one Path2D per style, so a redraw is a few dozen fill/stroke calls per tile.
// Missing tiles show a loaded parent, scaled. Nothing runs per frame: the map redraws when its view or data changes
// (interactive maps on the next animation frame, the corner map when minimap.js calls redraw()).
//   const map = createEarthMap({ canvas });  map.setView(lat, lon, zoom); map.onClick((lat, lon, label) => …);
//   map.setMarker(lat, lon, name) / setMarker(null); map.setPlayer(lat, lon, headingRad) (0 = north, clockwise)
import { URLS } from './earthsource.js';
import { wheelEases } from '../mapview.js';
import { TILE, DATA_MAX_Z, STYLES, COLORS, PLACE, lineWidth, lonToMx, latToMy, mxToLon, myToLat, metresPerPx, loadTile } from './earthmapdata.js';

export const MAX_ZOOM = 16;
export const CREDITS = '© OpenStreetMap contributors, OpenFreeMap';
export { zoomForSpan } from './earthmapdata.js';
const CACHE_TILES = 160, CONCURRENCY = 6, RETRY_MS = 30000, MAX_LABELS = 160;
const PIN_COLOR = '#ff2fd6';            // minimap.js PIN_COLOR
const FONT = {};
for (const k in PLACE) FONT[k] = `${PLACE[k].dot ? 700 : 600} ${PLACE[k].px}px Archivo, system-ui, sans-serif`;
const LABEL_FILL = { continent: '#ffffffc0', country: '#ffffffe0', state: '#ffffffb0' };

// shared by every map: tilejson → tile URL template, decoded tiles (LRU), the worker
const templates = new Map();
function tileTemplate(fetchImpl, url) {
  let p = templates.get(url);
  if (!p) {
    p = Promise.resolve().then(() => fetchImpl(url)).then(r => r?.ok ? r.json() : null)
      .then(j => typeof j?.tiles?.[0] === 'string' ? j.tiles[0] : null).catch(() => null);
    p.then(t => { if (!t) setTimeout(() => templates.delete(url), RETRY_MS); });
    templates.set(url, p);
  }
  return p;
}
const cache = new Map();                 // tile URL → { tile, paths }
function cacheSet(url, entry) {
  cache.delete(url); cache.set(url, entry);
  while (cache.size > CACHE_TILES) cache.delete(cache.keys().next().value);
}
let worker = null, workerBroken = false, nextJob = 1;
const jobs = new Map();
function getWorker() {
  if (worker || workerBroken || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('./earthmapworker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { const done = jobs.get(data.id); if (done) { jobs.delete(data.id); done(data); } };
    worker.onerror = () => { workerBroken = true; worker = null; for (const done of jobs.values()) done({ tile: null, status: 0 }); jobs.clear(); };
  } catch { workerBroken = true; }
  return worker;
}
// one tile request → { promise → { tile | null, cancelled? }, cancel() }
function request(url, z, x, y, fetchImpl, useWorker) {
  const w = useWorker ? getWorker() : null;
  if (w) {
    const id = nextJob++;
    const promise = new Promise(r => jobs.set(id, r));
    w.postMessage({ type: 'tile', id, url, z, x, y });
    return { promise, cancel() { const done = jobs.get(id); if (done) { jobs.delete(id); w.postMessage({ type: 'cancel', id }); done({ tile: null, cancelled: true }); } } };
  }
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let cancelled = false;
  const promise = loadTile(fetchImpl, url, z, x, y, ctrl?.signal).catch(() => ({ tile: null, status: 0 })).then(r => cancelled ? { tile: null, cancelled: true } : r);
  return { promise, cancel() { cancelled = true; ctrl?.abort(); } };
}
const P2D = globalThis.Path2D || class { moveTo() {} lineTo() {} closePath() {} };
function pathsOf(entry) {
  return entry.paths ??= entry.tile.groups.map(g => {
    const p = new P2D(), { pts, starts } = g, fill = !!STYLES[g.style].fill;
    for (let r = 0; r + 1 < starts.length; r++) {
      const a = starts[r], b = starts[r + 1];
      p.moveTo(pts[a * 2], pts[a * 2 + 1]);
      for (let i = a + 1; i < b; i++) p.lineTo(pts[i * 2], pts[i * 2 + 1]);
      if (fill) p.closePath();
    }
    return p;
  });
}
const DASH = [0, 0], NO_DASH = [];
function dash(ctx, a, b, k) { DASH[0] = a / k; DASH[1] = b / k; ctx.setLineDash?.(DASH); }

// tiles: a tile URL template instead of the one from tilejson; interactive: false = no input (the corner map);
// autoRedraw: false = draw only on redraw() (new tiles wait for it); fetchImpl given → no worker (tests)
export function createEarthMap(options) {
  const { canvas, fetchImpl = globalThis.fetch?.bind(globalThis), tiles = null, tilejson = URLS.tilejson, interactive = true,
    autoRedraw = true, useWorker = typeof Worker !== 'undefined' && !options.fetchImpl, minZoom = null } = options;
  const ctx = canvas.getContext('2d');
  const raf = globalThis.requestAnimationFrame?.bind(globalThis) || (f => setTimeout(() => f(performance.now()), 16));
  const caf = globalThis.cancelAnimationFrame?.bind(globalThis) || clearTimeout;
  let mx = .5, my = .5, zoom = 2, W = 1, H = 1, d = 1;
  let tpl = typeof tiles === 'string' ? tiles : null, tplFailed = false;
  let route, marker = null, player = null, destroyed = false, frame = 0, last = 0, goal = null, flight = null;
  const pending = new Map(), failed = new Map(), wantSet = new Set(), want = [], wantPool = [];
  const clickFns = [], placed = [], cand = [], drawn = [], fallbacks = new Map(), offs = [];
  let nPlaced = 0, nWant = 0;
  if (!tpl && fetchImpl) tileTemplate(fetchImpl, tilejson).then(t => { tpl = t; tplFailed = !t; if (!destroyed) changed(); });

  const scale = () => TILE * 2 ** zoom;               // CSS px across the world
  const lowest = () => minZoom ?? (interactive ? Math.max(0, Math.log2(W / TILE)) : 0);
  const clampZ = z => Math.min(MAX_ZOOM, Math.max(lowest(), z));
  function measure() {
    const r = canvas.getBoundingClientRect();
    if (r.width && r.height) { W = r.width; H = r.height; }
    return r.width > 0 && r.height > 0;
  }
  function clampView() {
    zoom = clampZ(zoom); mx -= Math.floor(mx);
    const s = scale();
    my = s <= H ? .5 : Math.min(1 - H / 2 / s, Math.max(H / 2 / s, my));
  }
  function project(lat, lon) {
    const s = scale(); let dx = lonToMx(lon) - mx; dx -= Math.round(dx);
    return [W / 2 + dx * s, H / 2 + (latToMy(lat) - my) * s];
  }
  function unproject(x, y) {
    const s = scale(); let u = mx + (x - W / 2) / s; u -= Math.floor(u);
    return { lat: myToLat(my + (y - H / 2) / s), lon: mxToLon(u) };
  }
  function zoomAround(z, x, y) {
    const s0 = scale(), ux = mx + (x - W / 2) / s0, uy = my + (y - H / 2) / s0;
    zoom = clampZ(z);
    const s1 = scale(); mx = ux - (x - W / 2) / s1; my = uy - (y - H / 2) / s1; clampView();
  }

  let rafId = 0;
  function changed() { if (autoRedraw) schedule(); }
  function schedule() { if (!rafId && !destroyed) rafId = raf(tick); }
  function tick(now = performance.now()) {
    rafId = 0;
    const dt = last ? Math.min(100, now - last) : 16; last = now;
    let more = false;
    if (flight) {
      const t = Math.min(1, (now - flight.t0) / flight.ms), e = t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
      mx = flight.x0 + (flight.x1 - flight.x0) * e; my = flight.y0 + (flight.y1 - flight.y0) * e;
      zoom = flight.z0 + (flight.z1 - flight.z0) * e - flight.bump * Math.sin(Math.PI * e);
      clampView(); if (t >= 1) flight = null; else more = true;
    }
    if (goal) {
      const z = zoom + (goal.z - zoom) * (1 - Math.exp(-dt / 60)), done = Math.abs(goal.z - z) < .005;
      zoomAround(done ? goal.z : z, goal.x, goal.y); if (done) goal = null; else more = true;
    }
    if (more) { last = now; schedule(); } else last = 0;
    draw();
  }

  // ---- tiles wanted for the view: requested nearest first, cancelled when they leave it
  function wantTile(url, z, x, y, dist) {
    if (wantSet.has(url)) return;
    wantSet.add(url);
    const w = wantPool[nWant] ||= {}; w.url = url; w.z = z; w.x = x; w.y = y; w.dist = dist; want[nWant++] = w;
  }
  function pump() {
    for (const [url, job] of pending) if (!wantSet.has(url)) { job.cancel(); pending.delete(url); }
    if (pending.size >= CONCURRENCY) return;
    want.length = nWant; want.sort((a, b) => a.dist - b.dist);
    const now = performance.now();
    for (const w of want) {
      if (pending.size >= CONCURRENCY) break;
      if (pending.has(w.url) || cache.has(w.url) || now - (failed.get(w.url) ?? -Infinity) < RETRY_MS) continue;
      const url = w.url, job = request(url, w.z, w.x, w.y, fetchImpl, useWorker);
      pending.set(url, job);
      job.promise.then(res => {
        if (pending.get(url) !== job) return;
        pending.delete(url);
        if (res.cancelled) return;
        if (res.tile) cacheSet(url, { tile: res.tile, paths: null }); else failed.set(url, performance.now());
        if (!destroyed) { if (autoRedraw) schedule(); else pump(); }
      });
    }
  }
  const tileUrl = (z, x, y) => tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);

  function drawTile(entry, px, py, size) {
    const t = entry.tile, k = size / t.extent, paths = pathsOf(entry);
    ctx.save();                                      // ½ px overlap: no hairline seams (tile data runs past its edge)
    ctx.beginPath(); ctx.rect(px - .5, py - .5, size + 1, size + 1); ctx.clip();
    ctx.fillStyle = COLORS.land; ctx.fillRect(px - .5, py - .5, size + 1, size + 1);
    ctx.setTransform(d * k, 0, 0, d * k, d * px, d * py);
    ctx.lineJoin = ctx.lineCap = 'round';
    for (let pass = 0; pass < 3; pass++) {           // 0: areas + lines without casing, 1: road casings, 2: road fills
      for (let i = 0; i < t.groups.length; i++) {
        const g = t.groups[i], st = STYLES[g.style];
        if (zoom < st.z || (pass === 0) === !!st.casing) continue;
        if (st.fill) {
          ctx.fillStyle = st.fill; ctx.fill(paths[i]);
          if (st.stroke) { ctx.strokeStyle = st.stroke; ctx.lineWidth = .7 / k; ctx.stroke(paths[i]); }
          continue;
        }
        const w = lineWidth(st, zoom);
        if (pass === 1) { if (zoom < 9) continue; ctx.strokeStyle = st.casing; ctx.lineWidth = (w + 1.6) / k; }
        else { ctx.strokeStyle = st.line; ctx.lineWidth = w / k; }
        if (g.dashed) dash(ctx, 4, 3, k); else if (st.dash) dash(ctx, st.dash[0], st.dash[1], k);
        ctx.stroke(paths[i]);
        if (g.dashed || st.dash) ctx.setLineDash?.(NO_DASH);
      }
    }
    ctx.restore();
  }

  // ---- labels: most important first (class, then OpenMapTiles rank); one that would overlap a placed one is skipped
  const box = new Float64Array(4);
  function overlaps() {
    for (let i = 0; i < nPlaced; i++) {
      const p = placed[i];
      if (box[0] < p.x1 && box[2] > p.x0 && box[1] < p.y1 && box[3] > p.y0) return true;
    }
    return false;
  }
  function placeLabels() {
    nPlaced = 0;
    cand.sort((a, b) => a.order - b.order || a.rank - b.rank);
    const s = scale();
    for (const lab of cand) {
      if (nPlaced >= MAX_LABELS) break;
      const c = PLACE[lab.cls];
      if (zoom < c.from || zoom >= c.until) continue;
      let dx = lonToMx(lab.lon) - mx; dx -= Math.round(dx);
      const x = W / 2 + dx * s, y = H / 2 + (latToMy(lab.lat) - my) * s;
      if (x < -200 || x > W + 200 || y < -40 || y > H + 40) continue;
      if (lab.tw === undefined) { ctx.font = FONT[lab.cls]; lab.tw = ctx.measureText(lab.name).width; }
      const ty = c.dot ? y - c.px * .9 : y;
      box[0] = x - lab.tw / 2 - 3; box[2] = x + lab.tw / 2 + 3;
      box[1] = ty - c.px / 2 - 2; box[3] = c.dot ? y + 4 : ty + c.px / 2 + 2;
      if (box[0] < 1 || box[2] > W - 1 || box[1] < 1 || box[3] > H - 1 || overlaps()) continue;
      const p = placed[nPlaced++] ||= {};
      p.name = lab.name; p.cls = lab.cls; p.lat = lab.lat; p.lon = lab.lon; p.x = x; p.y = y; p.ty = ty;
      p.x0 = box[0]; p.y0 = box[1]; p.x1 = box[2]; p.y1 = box[3];
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (let i = 0; i < nPlaced; i++) {
      const p = placed[i], c = PLACE[p.cls];
      if (c.dot) {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.cls === 'city' ? 3 : 2.2, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#000a'; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.font = FONT[p.cls]; ctx.lineWidth = c.px * .3; ctx.strokeStyle = '#000a';
      ctx.strokeText(p.name, p.x, p.ty); ctx.fillStyle = LABEL_FILL[p.cls] || '#fff'; ctx.fillText(p.name, p.x, p.ty);
    }
  }
  const labelOf = p => ({ name: p.name, cls: p.cls, lat: p.lat, lon: p.lon, x: p.x, y: p.y, box: [p.x0, p.y0, p.x1, p.y1] });
  // the label drawn at canvas CSS px (x, y), or null
  function labelAt(x, y) {
    for (let i = 0; i < nPlaced; i++) { const p = placed[i]; if (x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1) return labelOf(p); }
    return null;
  }
  // the drawn label whose point is nearest (x, y) within r CSS px, or null
  function nearestLabel(x, y, r = 30) {
    let best = null, bd = r;
    for (let i = 0; i < nPlaced; i++) { const p = placed[i], dd = Math.hypot(p.x - x, p.y - y); if (dd <= bd) { bd = dd; best = p; } }
    return best && labelOf(best);
  }

  function arrow(x, y, angle, size) {         // minimap.js arrow()
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(0, -size); ctx.lineTo(size * .72, size * .8); ctx.lineTo(0, size * .38); ctx.lineTo(-size * .72, size * .8); ctx.closePath();
    ctx.fillStyle = '#ff3b30'; ctx.strokeStyle = '#fff'; ctx.lineWidth = size * .28; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
    ctx.restore();
  }
  function pin(x, y, size) {                  // minimap.js drawPin(): a teardrop whose point sits on (x, y)
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-size * .25, -size * .7, -size * .75, -size, -size * .75, -size * 1.45);
    ctx.arc(0, -size * 1.45, size * .75, Math.PI, 0);
    ctx.bezierCurveTo(size * .75, -size, size * .25, -size * .7, 0, 0); ctx.closePath();
    ctx.fillStyle = PIN_COLOR; ctx.strokeStyle = '#fff'; ctx.lineWidth = size * .22; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -size * 1.45, size * .28, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
  }

  function draw() {
    if (destroyed || !measure()) return;
    frame++;
    d = Math.min(globalThis.devicePixelRatio || 1, 2);
    const bw = Math.round(W * d), bh = Math.round(H * d);
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    clampView();
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = COLORS.outside; ctx.fillRect(0, 0, W, H);
    const s = scale(), left = mx * s - W / 2, top = my * s - H / 2;
    ctx.fillStyle = COLORS.land; ctx.fillRect(0, Math.max(0, -top), W, Math.min(H, s - top) - Math.max(0, -top));
    wantSet.clear(); nWant = 0; cand.length = 0; drawn.length = 0; fallbacks.clear();
    if (tpl) {
      const dz = Math.max(0, Math.min(DATA_MAX_Z, Math.floor(zoom + .3))), n = 2 ** dz, ts = s / n;
      const tx0 = Math.floor(left / ts), tx1 = Math.floor((left + W) / ts);
      const ty0 = Math.max(0, Math.floor(top / ts)), ty1 = Math.min(n - 1, Math.floor((top + H) / ts));
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        const wx = ((tx % n) + n) % n, url = tileUrl(dz, wx, ty), entry = cache.get(url);
        const px = tx * ts - left, py = ty * ts - top;
        if (entry) { cacheSet(url, entry); drawn.push(entry, px, py, ts); continue; }
        wantTile(url, dz, wx, ty, Math.hypot(px + ts / 2 - W / 2, py + ts / 2 - H / 2));
        for (let k = 1; k <= 5 && dz - k >= 0; k++) {          // a loaded parent stands in, scaled up
          const f = 2 ** k, ax = Math.floor(tx / f), ay = ty >> k, aurl = tileUrl(dz - k, ((ax % (n / f)) + n / f) % (n / f), ay);
          const parent = cache.get(aurl);
          if (!parent) continue;
          const key = aurl + '@' + ax;
          if (!fallbacks.has(key)) fallbacks.set(key, [parent, ax * ts * f - left, ay * ts * f - top, ts * f, dz - k]);
          break;
        }
      }
      if (fallbacks.size) {
        const list = [...fallbacks.values()].sort((a, b) => a[4] - b[4]);
        for (const [entry, px, py, size] of list) { drawTile(entry, px, py, size); for (const l of entry.tile.labels) cand.push(l); }
      }
      for (let i = 0; i < drawn.length; i += 4) { const e = drawn[i]; drawTile(e, drawn[i + 1], drawn[i + 2], drawn[i + 3]); for (const l of e.tile.labels) cand.push(l); }
      placeLabels();
    } else {
      nPlaced = 0;
      ctx.font = '600 13px Archivo, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fffc';
      ctx.fillText(tplFailed ? 'Map unavailable (no connection?)' : 'Loading map…', W / 2, H / 2);
    }
    if (route?.length) {
      ctx.save(); ctx.beginPath();
      for (const [lat,lon] of route) ctx.lineTo(...project(lat,lon));
      ctx.lineJoin='round'; ctx.lineCap='round'; ctx.lineWidth=7; ctx.strokeStyle='#172445'; ctx.stroke();
      ctx.lineWidth=4; ctx.strokeStyle='#6affec'; ctx.stroke(); ctx.restore();
    }
    if (marker) {
      const [x, y] = project(marker.lat, marker.lon);
      pin(x, y, 11);
      if (marker.name) {
        ctx.font = '700 13px Archivo, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
        ctx.lineWidth = 4; ctx.strokeStyle = '#000a'; ctx.strokeText(marker.name, x + 12, y - 16); ctx.fillStyle = '#fff'; ctx.fillText(marker.name, x + 12, y - 16);
      }
    }
    if (player) { const [x, y] = project(player.lat, player.lon); arrow(x, y, player.heading, interactive ? 11 : 9); }
    pump();
  }

  // ---- input (interactive maps): drag to pan, wheel / pinch to zoom around the pointer, click → onClick
  if (interactive) {
    const on = (t, f, o) => { canvas.addEventListener(t, f, o); offs.push(() => canvas.removeEventListener?.(t, f, o)); };
    const pt = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const pointers = new Map();
    let drag = null, pinch = null;
    const pinchState = () => { const [a, b] = [...pointers.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, dist: Math.hypot(a[0] - b[0], a[1] - b[1]) }; };
    on('wheel', e => {
      e.preventDefault?.(); measure(); flight = null;
      const [x, y] = pt(e), dz = -e.deltaY * (e.deltaMode === 1 ? 16 : 1) * (e.ctrlKey ? .017 : .004);
      if (wheelEases(e)) goal = { z: clampZ((goal?.z ?? zoom) + dz), x, y };
      else { zoomAround(zoom + dz, x, y); if (goal) goal = { z: clampZ(goal.z + dz), x, y }; }
      schedule();
    }, { passive: false });
    on('pointerdown', e => {
      if (e.button > 0) return;
      measure(); flight = null; goal = null;
      const p = pt(e); pointers.set(e.pointerId, p); canvas.setPointerCapture?.(e.pointerId);
      if (pointers.size === 1) drag = { id: e.pointerId, p, p0: p, moved: 0 };
      else if (pointers.size === 2) { pinch = pinchState(); if (drag) drag.moved = Infinity; }
    });
    on('pointermove', e => {
      if (!pointers.has(e.pointerId)) return;
      const p = pt(e); pointers.set(e.pointerId, p);
      const s = scale();
      if (pointers.size === 2 && pinch) {
        const next = pinchState();
        mx -= (next.x - pinch.x) / s; my -= (next.y - pinch.y) / s;
        if (pinch.dist > 1 && next.dist > 1) zoomAround(zoom + Math.log2(next.dist / pinch.dist), next.x, next.y); else clampView();
        pinch = next; schedule(); return;
      }
      if (!drag || drag.id !== e.pointerId) return;
      drag.moved = Math.max(drag.moved, Math.hypot(p[0] - drag.p0[0], p[1] - drag.p0[1]));
      mx -= (p[0] - drag.p[0]) / s; my -= (p[1] - drag.p[1]) / s; drag.p = p; clampView(); schedule();
    });
    const end = e => {
      pointers.delete(e.pointerId); pinch = null;
      if (pointers.size === 1) { const [id, p] = [...pointers][0]; drag = { id, p, p0: p, moved: Infinity }; } else drag = null;
    };
    on('pointerup', e => {
      const click = pointers.size === 1 && drag && drag.id === e.pointerId && drag.moved < 6;
      end(e);
      if (!click) return;
      const [x, y] = pt(e), at = unproject(x, y), label = labelAt(x, y);
      for (const fn of clickFns) fn(at.lat, at.lon, label, x, y);
    });
    on('pointercancel', end);
    on('lostpointercapture', e => { if (pointers.has(e.pointerId)) end(e); });
    if (globalThis.addEventListener) { globalThis.addEventListener('resize', schedule); offs.push(() => globalThis.removeEventListener?.('resize', schedule)); }
  }

  // the zoom that fits a lat/lon box with pad CSS px around it (at most DATA_MAX_Z)
  function boundsZoom(south, west, north, east, pad = 24) {
    measure();
    let dx = lonToMx(east) - lonToMx(west); if (dx < 0) dx += 1;
    const dy = latToMy(south) - latToMy(north);
    return clampZ(Math.min(DATA_MAX_Z, Math.log2(Math.min((W - 2 * pad) / Math.max(1e-9, dx * TILE), (H - 2 * pad) / Math.max(1e-9, dy * TILE)))));
  }
  function setView(lat, lon, z = zoom) {
    measure(); flight = goal = null;
    mx = lonToMx(lon); my = latToMy(lat); zoom = z; clampView(); changed();
  }
  return {
    setView,
    // glide there (search results); at once where there are no animation frames
    flyTo(lat, lon, z = zoom, ms = 800) {
      measure(); goal = null;
      if (!globalThis.requestAnimationFrame) { setView(lat, lon, z); return; }
      let x1 = lonToMx(lon); x1 -= Math.round(x1 - mx);
      const y1 = latToMy(lat), z1 = clampZ(z), far = Math.log2(1 + Math.hypot(x1 - mx, y1 - my) * scale() / Math.max(W, H));
      flight = { t0: performance.now(), ms, x0: mx, y0: my, z0: zoom, x1, y1, z1, bump: Math.max(0, Math.min(far, zoom - 1, z1 - 1)) };
      schedule();
    },
    fitBounds(south, west, north, east, pad = 24) {
      measure(); flight = goal = null;
      const x0 = lonToMx(west); let x1 = lonToMx(east); if (x1 < x0) x1 += 1;
      zoom = boundsZoom(south, west, north, east, pad); mx = (x0 + x1) / 2; my = (latToMy(north) + latToMy(south)) / 2;
      clampView(); changed();
    },
    boundsZoom,
    get view() {
      measure();
      const lat = myToLat(my);
      return { lat, lon: mxToLon(mx), zoom, width: W, height: H, metresAcross: metresPerPx(lat, zoom) * W };
    },
    onClick(fn) { clickFns.push(fn); },
    setRoute(line) { route=line; changed(); },
    setMarker(lat, lon, name = '') { marker = lat == null ? null : { lat, lon, name }; changed(); },
    setPlayer(lat, lon, heading = 0) { player = lat == null ? null : { lat, lon, heading }; changed(); },
    zoomBy(dz) { measure(); goal = { z: clampZ((goal?.z ?? zoom) + dz), x: W / 2, y: H / 2 }; schedule(); },
    project, unproject, labelAt, nearestLabel,
    get labels() { return placed.slice(0, nPlaced).map(labelOf); },
    get stats() { return { pending: pending.size, wanted: nWant, cached: cache.size, frames: frame }; },
    redraw() { if (rafId) { caf(rafId); rafId = 0; } draw(); },
    destroy() {
      destroyed = true; if (rafId) caf(rafId);
      for (const job of pending.values()) job.cancel();
      pending.clear(); for (const off of offs) off();
    },
  };
}
