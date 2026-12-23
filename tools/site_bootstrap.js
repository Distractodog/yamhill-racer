// Inserted only by build_site.mjs. On first use, give the worker control
// before starting downloads so the first drive is available offline too.
async function enableOffline() {
  if (!('serviceWorker' in navigator)) return;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (local && new URLSearchParams(location.search).get('sw') !== '1') return;
  if (navigator.serviceWorker.controller) return;
  const config = await (await fetch('./sw.json', { cache: 'no-store' })).json();
  if (!config.enabled) return;
  await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller)
    await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
}
await Promise.race([enableOffline().catch(() => {}), new Promise(resolve => setTimeout(resolve, 3000))]);
import('./CODE/minimap.js').then(m => m.preloadMinimap());
import('./CODE/visits.js');
import('./CODE/main.js');
