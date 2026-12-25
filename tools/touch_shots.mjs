// Pictures of the game on a phone or tablet: the touch layouts, the panels and the maps.
//   YR_URL=http://127.0.0.1:<port>/ node tools/touch_shots.mjs <directory> [--sizes 844x390] [--layouts a,b,c] [--only layouts,panels,race]
// An upright phone (--sizes 390x844) is one with its rotation lock on: the game turns its own picture when driving begins.
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { launch, openPhone, drive, wait } from './lib/touchpage.mjs';
const { positionals: [out = 'touch-shots'], values: o } = parseArgs({ allowPositionals: true, options: { sizes: { type: 'string', default: '844x390' }, layouts: { type: 'string', default: 'a,b,c' }, only: { type: 'string', default: 'layouts,panels,race' } } });
await mkdir(out, { recursive: true });
const errors = [], browser = await launch(), limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 540000);
// what a finger can press must be 44 px, on the screen and not under something else
const small = page => page.evaluate(() => [...document.querySelectorAll('button, select, a[href], input')].filter(e => !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert], .lil-gui')).flatMap(e => {
  const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) {
    // off the screen is fine only for what a finger can scroll into view
    let up = e.parentElement; while (up && !(/auto|scroll/.test(getComputedStyle(up).overflow) && (up.scrollHeight > up.clientHeight + 4 || up.scrollWidth > up.clientWidth + 4))) up = up.parentElement;
    return up ? [] : [`off the screen ${e.id || e.className}`];
  }
  const box = e.closest('label')?.getBoundingClientRect() || r, at = document.elementFromPoint(x, y), name = e.id || e.className || e.textContent.slice(0, 20);
  return [...(Math.min(box.width, box.height) < 43.5 ? [`small ${name} ${Math.round(box.width)}x${Math.round(box.height)}`] : []), ...(at && !e.contains(at) && !at.contains(e) && e.id !== 'menu-button' && !e.closest('label')?.contains(at) ? [`covered ${name} by ${at.id || at.className}`] : [])];
}));
try {
  for (const size of o.sizes.split(',')) {
    const [width, height] = size.split('x').map(Number);
    const shot = async (page, name) => { await page.screenshot({ path: `${out}/${size}-${name}.jpg`, type: 'jpeg', quality: 88 }); const s = await small(page); console.log(size, name, s.length ? s.join(' | ') : 'ok'); };
    if (o.only.includes('layouts')) for (const layout of o.layouts.split(',')) {
      const page = await openPhone(browser, { width, height, query: '&touch=' + layout, errors, storage: { 'yr-first-drive-1': '1', 'yr-welcome-hidden-1': '1' },
        before: layout === 'c' ? async p => { const c = await p.createCDPSession(); await c.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 0, gamma: -50 }); } : null });
      await drive(page); if (layout === 'c') { await page.tapOn('#touch-card button:nth-child(2)'); await wait(600); } await page.evaluate(() => { game.atmosphere.set({ cycle: false, weather: 'clear' }, false); game.atmosphere.setPreset('midday', false); });
      if (layout === 'a') await shot(page, 'drive');
      for (const [kind, type] of [['car', null], ['jet', 'fighter'], ['bike', 'dirt'], ...(layout === 'a' ? [['jet', 'heli'], ['car', 'tank']] : [])]) {
        await page.evaluate((kind, type) => { if (type) game.vehicles.setType(kind, type); game.vehicles.switchTo(kind, { place: false }); }, kind, type);
        await wait(1800);
        if (kind === 'jet') { await page.evaluate(() => { const v = game.vehicles.current; v.placeInAir(v.pos.x, v.pos.y + 260, v.pos.z, 1.2, 420); }); await wait(900); }
        await shot(page, `${layout}-${type || kind}`);
      }
      await page.browserContext().close();
    }
    if (o.only.includes('race')) {
      const page = await openPhone(browser, { width, height, errors, storage: { 'yr-first-drive-1': '1', 'yr-welcome-hidden-1': '1' } }); await drive(page);
      await page.tapOn('#menu-button'); await page.tapOn('#races-button'); await wait(900); await page.tapOn('.rm-start'); await wait(600); await shot(page, 'race-loading'); await page.waitForFunction(() => game.challenges.state === 'running', { timeout: 90000 });
      await page.hold(1, '[data-hold="throttle"]'); await wait(1500); await shot(page, 'race'); await page.finger.allUp(); await page.browserContext().close();
    }
    if (o.only.includes('panels')) {
      const page = await openPhone(browser, { width, height, errors });
      await shot(page, 'start'); await drive(page); await wait(700); await shot(page, 'first-drive');
      const menu = async (...ids) => { await page.tapOn('#menu-button'); for (const id of ids) await page.tapOn('#' + id); await wait(900); };
      { await page.tapOn('[data-tap="more"]'); await shot(page, 'more'); await page.tapOn('[data-tap="more"]'); }
      await menu(); await shot(page, 'menu'); await page.tapOn('#menu-button');
      await menu('settings-button'); await shot(page, 'settings'); await page.tapOn('#group-driving'); await shot(page, 'settings-driving'); await page.tapOn('#group-graphics'); await shot(page, 'settings-graphics'); await page.tapOn('#settings-close');
      await menu('help-button'); await shot(page, 'help'); await page.tapOn('#settings-close');
      await menu('vehicles-button'); await wait(1500); await shot(page, 'vehicles'); await page.evaluate(() => game.vehicles.close());
      await page.evaluate(() => game.garage.show()); await wait(1500); await shot(page, 'garage'); await page.evaluate(() => game.garage.close());
      await menu('races-button'); await wait(1500); await shot(page, 'races'); await page.evaluate(() => game.challenges.closeMenu());
      await page.tapOn('#minimap'); await wait(1500); await shot(page, 'map'); await page.tapOn('.fm-find-open'); await wait(1500); await shot(page, 'map-find'); await page.evaluate(() => game.minimap.toggle(false));
      await menu('mp-button'); await wait(2500); await shot(page, 'multiplayer'); await page.tapOn('#mp-close');
      await menu('photos-button', 'photo-button'); await wait(1200); await shot(page, 'photo'); await page.evaluate(() => game.closeStage(true));
      await wait(1500); await menu('photos-button', 'replay-button'); await wait(1200); await shot(page, 'replay');
      await page.browserContext().close();
    }
  }
} finally { await Promise.race([browser.close().catch(() => {}), wait(5000)]); browser.process()?.kill('SIGKILL'); clearTimeout(limit); }
console.log(errors.length ? `FAIL ${errors.length} page errors` : 'page errors 0'); process.exit(errors.length ? 1 : 0);
