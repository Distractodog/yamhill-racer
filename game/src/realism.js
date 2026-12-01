// Realistic physics switch (Settings → Physics). On: rollovers, bike falls, jet momentum. Off: the pre-2026-12 arcade
// handling (car self-rights after 1 s, bikes never fall, snappy fly-by-wire jets). Saved per browser.
const KEY = 'yr-realism-1';
let on = true;
try { on = globalThis.localStorage?.getItem(KEY) !== '0'; } catch {}
export const realism = {
  get on() { return on; },
  set(value) { on = !!value; try { globalThis.localStorage?.setItem(KEY, on ? '1' : '0'); } catch {} },
};
