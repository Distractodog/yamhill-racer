// Place picker: Nominatim search (Enter only) + the zoomable Earth map (earthmap.js: world → streets).
// Clicking a place name picks that place; clicking elsewhere picks the point, named after the nearest place name
// within LABEL_PX (else 'lat, lon'). Either way 'Go here' (or Enter) confirms; a search result is picked at once.
import { spotControls } from './spots.js';
import { createEarthMap, CREDITS as MAP_CREDITS } from './earthmap.js';

let nextSearch = 0;
const searches = new Map();
const SEARCH = 'https://nominatim.openstreetmap.org/search?format=json&limit=5&q=';
const CREDITS = `Map: ${MAP_CREDITS} · Search: Nominatim`;
const LABEL_PX = 30;

export function createPlacePicker({ container, route = () => null, onPick = () => {}, fetchImpl = globalThis.fetch?.bind(globalThis), mapOptions = {} }) {
  const root = document.createElement('div'); root.className = 'place-picker'; root.hidden = true;
  const input = document.createElement('input');
  input.type = 'search'; input.placeholder = 'Search for a place, then press Enter'; input.className = 'pp-search';
  const list = document.createElement('div'); list.className = 'pp-results'; list.hidden = true;
  const canvas = document.createElement('canvas'); canvas.className = 'pp-map'; canvas.setAttribute('aria-label', 'World map');
  const credits = document.createElement('div'); credits.className = 'pp-credits'; credits.textContent = CREDITS;
  const bar = document.createElement('div'); bar.className = 'pp-go'; bar.hidden = true;
  const barLabel = document.createElement('span'), go = document.createElement('button');
  go.type = 'button'; go.textContent = 'Go here'; bar.append(barLabel, go);
  const guide = document.createElement('button');
  guide.textContent = 'Directions'; guide.type = 'button';
  guide.addEventListener('click', () => { if (pending) route()?.(pending); });
  bar.append(guide);
  root.append(input, list, canvas, bar, credits); container.append(root);
  const map = createEarthMap({ canvas, ...mapOptions });
  map.setView(30, 0, 0);                                    // the whole world (the lowest zoom that fills the width)
  let pending = null, searching = false, isOpen = false;
  const searchController = new AbortController();

  const resetSave = spotControls(root,bar,list,()=>pending,choose,note);
  function place(p, commit) {
    list.hidden = true; resetSave();
    guide.hidden = !route();
    pending = commit ? null : p; bar.hidden = !pending; barLabel.textContent = pending ? p.name : '';
    map.setMarker(p.lat, p.lon, commit ? p.name : '');
    if (commit) onPick({ lat: p.lat, lon: p.lon, name: p.name });
  }
  function goHere() { if (pending) place(pending, true); }
  go.addEventListener('click', goHere);
  map.onClick((lat, lon, label, x, y) => {
    if (label) { place({ lat: label.lat, lon: label.lon, name: label.name }, false); return; }
    const near = map.nearestLabel(x, y, LABEL_PX);
    place({ lat, lon, name: near ? near.name : `${lat.toFixed(4)}, ${lon.toFixed(4)}` }, false);
  });
  function choose(item, commit) {
    const z = item.box ? map.boundsZoom(...item.box, 40) : 12;
    map.flyTo(item.lat, item.lon, Math.min(14, Math.max(4, z)));
    place(item, commit);
  }
  function note(text) { list.hidden = false; const n = document.createElement('div'); n.className = 'pp-none'; n.textContent = text; list.append(n); }
  function showResults(items) {
    list.innerHTML = ''; list.hidden = !items.length;
    for (const item of items) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'pp-result';
      b.textContent = item.name; b.addEventListener('click', () => choose(item, !route())); list.append(b);
    }
  }
  // Nominatim boundingbox: [south, north, west, east] as strings → [south, west, north, east]
  const box = b => Array.isArray(b) && b.length === 4 && b.every(v => isFinite(+v)) ? [+b[0], +b[2], +b[1], +b[3]] : null;
  async function search() {
    const q = input.value.trim();
    if (!q || searching || !fetchImpl) return;
    searching = true;
    if (searches.has(q)) { showResults(searches.get(q)); searching=false; return; }
    const wait = nextSearch - Date.now();                       // Nominatim: max 1 request per second
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    if (searchController.signal.aborted) return;
    nextSearch = Date.now() + 1000;
    try {
      const res = await fetchImpl(SEARCH + encodeURIComponent(q), { signal: searchController.signal });
      const rows = res.ok ? await res.json() : [];
      const items = rows.slice(0, 5).map(r => ({ lat: +r.lat, lon: +r.lon, name: r.display_name, box: box(r.boundingbox) }))
        .filter(r => isFinite(r.lat) && isFinite(r.lon));
      if (res.ok) searches.set(q,items); else nextSearch=Date.now()+10000;
      showResults(items);
      if (!list.children.length) note(res.ok ? 'No places found' : 'Search failed');
    } catch { if (!searchController.signal.aborted) { nextSearch=Date.now()+10000; showResults([]); note('Search failed'); } }
    searching = false;
  }
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault?.(); search(); } e.stopPropagation?.(); });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target !== input && e.target.tagName !== 'BUTTON') goHere(); });

  return {
    open() { guide.hidden = !route(); isOpen = true; root.hidden = false; map.redraw(); },
    close() { isOpen = false; root.hidden = true; },
    destroy() { searchController.abort(); map.destroy(); root.remove(); },
    get isOpen() { return isOpen; },
    zoomBy(f) { map.zoomBy(Math.log2(f)); },
    toLatLon: (px, py) => map.unproject(px, py),                          // canvas CSS px → { lat, lon }
    focus(lat, lon, zoom) { map.setView(lat, lon, zoom); },               // Earth mode: M opens on the player
    setPlayer(lat, lon, heading) { map.setPlayer(lat, lon, heading); },
    map,
  };
}
