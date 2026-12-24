// Only the published, versioned module tree registers this worker.
const root = self.registration.scope;
const prefix = 'yr:' + root;
const shell = prefix + 'shell', data = prefix + 'assets:';
const index = root + 'index.html', config = root + 'sw.json';
// Leave room for the HTML, the current and previous module trees and metadata.
const cap = 590_000_000;
let disabled = false;
let revision;
let writes = Promise.resolve();

async function latest() {
  const r = await fetch(config, { cache: 'no-store' });
  if (!r.ok) throw Error('Release unavailable');
  return r.json();
}
async function stop() {
  disabled = true;
  await self.registration.unregister();
  await writes;
  await Promise.all((await caches.keys()).filter(k => k.startsWith(prefix)).map(k => caches.delete(k)));
}
async function page() {
  const cache = await caches.open(shell);
  const saved = await cache.match(index);
  try {
    const release = await latest();
    if (!release.enabled) {
      await stop();
      return fetch(index, { cache: 'no-store' });
    }
    if (saved && saved.headers.get('X-Release') === release.id) return saved;
    const response = await fetch(index, { cache: 'no-store' });
    if (!response.ok) throw Error('Page unavailable');
    const bytes = await response.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    // During rollout the flag and the HTML may reach an edge at different times.
    if (Array.from(hash, x => x.toString(16).padStart(2, '0')).join('') !== release.id)
      throw Error('Release still propagating');
    const code = new TextDecoder().decode(bytes).match(/code\/[a-f0-9]{16}\//)?.[0];
    if (!code) throw Error('Unversioned release');
    const fresh = new Response(bytes, { headers: {
      'X-Code': code,
      'Content-Type': 'text/html; charset=utf-8', 'X-Release': release.id, 'X-Assets': release.assets,
    } });
    await cache.put(index, fresh.clone());
    // Keep one previous tree for tabs already playing during a deployment.
    const previous = saved?.headers.get('X-Code');
    for (const req of await cache.keys()) {
      const path = req.url.slice(root.length);
      if (path.startsWith('code/') && !path.startsWith(code) && !(previous && path.startsWith(previous)))
        await cache.delete(req);
    }
    revision = release.assets;
    for (const k of await caches.keys())
      if (k.startsWith(data) && k !== data + revision) await caches.delete(k);
    return fresh;
  } catch (err) {
    if (saved && !disabled) return saved;
    throw err;
  }
}
self.addEventListener('install', e => e.waitUntil((async () => {
  await page();
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// Tile eviction is by place (all its files together). Keep the order across
// worker restarts. Cache keys are authoritative after interrupted writes.
const ledger = root + '.sizes';
let inventory;
async function readInventory(cache, version) {
  const saved = await cache.match(ledger);
  const sizes = new Map(saved ? await saved.json() : []);
  const found = new Set((await cache.keys()).map(r => r.url));
  found.delete(ledger);
  for (const url of sizes.keys()) if (!found.has(url)) sizes.delete(url);
  for (const url of found) if (!sizes.has(url)) sizes.set(url, (await (await cache.match(url)).blob()).size);
  inventory = { version, sizes };
}
function place(url) { return url.match(/\/tiles\/[^/]+\//)?.[0]; }
function touch(url) {
  const sizes = inventory?.sizes;
  if (!sizes?.has(url) || !place(url)) return;
  const size = sizes.get(url);
  sizes.delete(url);
  sizes.set(url, size);
}
async function store(cache, version, url, response) {
  if (disabled || version !== revision) return;
  if (inventory?.version !== version) await readInventory(cache, version);
  const { sizes } = inventory;
  if (sizes.has(url)) return;
  const size = (await response.clone().blob()).size;
  const { quota, usage } = await navigator.storage?.estimate?.().catch(() => ({})) ?? {};
  const free = quota ? quota - usage - Math.min(quota * .1, 64_000_000) : Infinity;
  let excess = Math.max(size - free, size + [...sizes.values()].reduce((a, b) => a + b, 0) - cap);
  while (excess > 0) {
    const visits = new Set();
    for (const key of sizes.keys()) {
      const tile = place(key);
      if (tile && tile !== place(url)) { visits.delete(tile); visits.add(tile); }
    }
    const oldest = visits.values().next().value;
    if (!oldest) return;
    for (const [key, bytes] of sizes) if (place(key) === oldest) {
      await cache.delete(key);
      sizes.delete(key);
      excess -= bytes;
    }
  }
  await cache.put(url, response);
  sizes.set(url, size);
  await cache.put(ledger, new Response(JSON.stringify([...sizes])));
}

async function cached(event, code, request = event.request) {
  const url = request.url;
  if (!revision) revision = (await (await caches.open(shell)).match(index))?.headers.get('X-Assets');
  if (!revision || disabled) return fetch(request);
  const version = revision;
  const cache = await caches.open(code ? shell : data + version);
  const hit = await cache.match(request);
  if (hit) {
    if (!code) touch(url);
    return hit;
  }
  const response = await fetch(request);
  if (response.ok && response.status === 200 && !response.redirected && !disabled) {
    const copy = response.clone();
    // Never hold the render path up for disk writes or let quota errors break play.
    writes = writes.then(() => code ? cache.put(request, copy) : store(cache, version, url, copy))
      .catch(() => { inventory = null; });
    event.waitUntil(writes);
  }
  return response;
}
// Tabs still running the previous module tree expect uncompressed JSON.
async function legacyNavigation(event) {
  const packed = await cached(event, false, new Request(root + 'assets/navigation.json.gz'));
  if (packed.status === 404) return cached(event, false);
  if (!packed.ok) return packed;
  const bytes = await packed.arrayBuffer();
  const header = new Uint8Array(bytes, 0, 2);
  const body = header[0] === 0x1f && header[1] === 0x8b
    ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')) : bytes;
  return new Response(body, { headers: { 'Content-Type': 'application/json' } });
}
self.addEventListener('fetch', event => {
  const r = event.request;
  if (disabled || r.method !== 'GET' || !r.url.startsWith(root) || r.headers.has('Range')) return;
  const path = r.url.slice(root.length).split('?')[0];
  if (r.mode === 'navigate' && (!path || path === 'index.html')) {
    const url = new URL(r.url);
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.searchParams.get('sw') !== '1') {
      event.respondWith(stop().then(() => fetch(r)));
      return;
    }
    event.respondWith(page());
  }
  else if (/^code\/[a-f0-9]{16}\//.test(path)) event.respondWith(cached(event, true));
  else if (path === 'assets/navigation.json') event.respondWith(legacyNavigation(event));
  else if (path.startsWith('assets/')) event.respondWith(cached(event, false));
});
