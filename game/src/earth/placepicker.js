// Place picker: Nominatim search (Enter only) + zoomable equirectangular world map (NASA earth.jpg).
// Map view: (cu, cv) = image fraction (0..1) at the canvas centre; one image width spans W * zoom pixels.
const SEARCH = 'https://nominatim.openstreetmap.org/search?format=json&limit=5&q=';
const CREDITS = 'Search: © OpenStreetMap contributors (Nominatim) · Map: NASA Blue Marble';
const MAP_URL = new URL('../../assets/space/earth.jpg', import.meta.url).href;
const MAX_ZOOM = 64;

export function createPlacePicker({ container, onPick = () => {}, fetchImpl = globalThis.fetch?.bind(globalThis) }) {
  const root = document.createElement('div'); root.className = 'place-picker'; root.hidden = true;
  const input = document.createElement('input');
  input.type = 'search'; input.placeholder = 'Search for a place, then press Enter'; input.className = 'pp-search';
  const list = document.createElement('div'); list.className = 'pp-results';
  const canvas = document.createElement('canvas'); canvas.className = 'pp-map'; canvas.setAttribute('aria-label', 'World map');
  const credits = document.createElement('div'); credits.className = 'pp-credits'; credits.textContent = CREDITS;
  const bar = document.createElement('div'); bar.className = 'pp-go'; bar.hidden = true;
  const barLabel = document.createElement('span'), go = document.createElement('button');
  go.type = 'button'; go.textContent = 'Go here'; bar.append(barLabel, go);
  root.append(input, list, canvas, bar, credits); container.append(root);
  const ctx = canvas.getContext('2d'), image = new Image();
  let cu = .5, cv = .5, zoom = 1, marker = null, pending = null, drag = null, nextSearch = 0, searching = false, isOpen = false;
  image.onload = () => draw();
  image.src = MAP_URL;

  const size = () => { const r = canvas.getBoundingClientRect(); return [Math.max(1, r.width), Math.max(1, r.height)]; };
  const clamp = () => { cu = Math.min(1, Math.max(0, cu)); cv = Math.min(1, Math.max(0, cv)); };
  function toLatLon(px, py) {
    const [w, h] = size(), s = w * zoom;
    const u = cu + (px - w / 2) / s, v = cv + (py - h / 2) / (s / 2);
    return { lat: 90 - 180 * v, lon: 360 * u - 180 };
  }
  function toPixel(lat, lon) {
    const [w, h] = size(), s = w * zoom;
    return [w / 2 + ((lon + 180) / 360 - cu) * s, h / 2 + ((90 - lat) / 180 - cv) * (s / 2)];
  }
  const label = (lat, lon) => `${Math.abs(lat).toFixed(3)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(3)}°${lon < 0 ? 'W' : 'E'}`;

  function draw() {
    if (!isOpen) return;
    const [w, h] = size(), d = Math.min(globalThis.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    ctx.setTransform?.(d, 0, 0, d, 0, 0);
    ctx.fillStyle = '#0b1613'; ctx.fillRect(0, 0, w, h);
    const [x0, y0] = toPixel(90, -180), [x1, y1] = toPixel(-90, 180);
    if (image.naturalWidth) ctx.drawImage(image, x0, y0, x1 - x0, y1 - y0);
    if (marker) {
      const [x, y] = toPixel(marker.lat, marker.lon);
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fillStyle = '#ff2fd6'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '600 13px system-ui'; ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
      ctx.fillText(marker.name, x + 12, y + 4);
    }
  }
  function place(p, commit) {
    marker = p; pending = commit ? null : p; bar.hidden = !pending; barLabel.textContent = pending ? p.name : '';
    if (commit) onPick({ lat: p.lat, lon: p.lon, name: p.name });
  }
  function goHere() { if (pending) place(pending, true); }
  go.addEventListener('click', goHere);
  function choose(place_, commit) {
    zoom = Math.max(zoom, 4);
    cu = (place_.lon + 180) / 360; cv = (90 - place_.lat) / 180; clamp();
    place(place_, commit); draw();
  }
  function note(text) { list.hidden = false; const n = document.createElement('div'); n.className = 'pp-none'; n.textContent = text; list.append(n); }
  function showResults(items) {
    list.innerHTML = ''; list.hidden = !items.length;
    for (const item of items) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'pp-result';
      b.textContent = item.name; b.addEventListener('click', () => choose(item, true)); list.append(b);
    }
  }
  async function search() {
    const q = input.value.trim();
    if (!q || searching || !fetchImpl) return;
    searching = true;
    const wait = nextSearch - Date.now();                       // Nominatim: max 1 request per second
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    nextSearch = Date.now() + 1000;
    try {
      const res = await fetchImpl(SEARCH + encodeURIComponent(q));
      const rows = res.ok ? await res.json() : [];
      showResults(rows.slice(0, 5).map(r => ({ lat: +r.lat, lon: +r.lon, name: r.display_name })).filter(r => isFinite(r.lat) && isFinite(r.lon)));
      if (!list.children.length) note(res.ok ? 'No places found' : 'Search failed');
    } catch { showResults([]); note('Search failed'); }
    searching = false;
  }
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault?.(); search(); } e.stopPropagation?.(); });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target !== input) goHere(); });
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, cu, cv, moved: false }; canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    const s = size()[0] * zoom; cu = drag.cu - dx / s; cv = drag.cv - dy / (s / 2); clamp(); draw();
  });
  canvas.addEventListener('pointerup', e => {
    const d = drag; drag = null;
    if (!d || d.moved) return;
    const r = canvas.getBoundingClientRect(), p = toLatLon(e.clientX - r.left, e.clientY - r.top);
    if (p.lat > 90 || p.lat < -90 || p.lon > 180 || p.lon < -180) return;
    choose({ ...p, name: label(p.lat, p.lon) }, false);
  });
  canvas.addEventListener('wheel', e => {
    e.preventDefault?.();
    const r = canvas.getBoundingClientRect(), before = toLatLon(e.clientX - r.left, e.clientY - r.top);
    zoom = Math.min(MAX_ZOOM, Math.max(1, zoom * Math.exp(-e.deltaY * .002)));
    const after = toLatLon(e.clientX - r.left, e.clientY - r.top);          // keep the point under the cursor fixed
    cu += (before.lon - after.lon) / 360; cv += (after.lat - before.lat) / 180; clamp(); draw();
  }, { passive: false });
  addEventListener('resize', draw);

  return {
    open() { isOpen = true; root.hidden = false; draw(); },
    close() { isOpen = false; root.hidden = true; },
    zoomBy(f) { zoom = Math.min(MAX_ZOOM, Math.max(1, zoom * f)); draw(); },
    toLatLon,                                                              // canvas pixel → { lat, lon }
  };
}
