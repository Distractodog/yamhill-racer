// Director: serve game/ at YR_URL (default 8173), then run through the heavy gate:
// node tools/menu_shots.mjs --out /tmp/yr-menu [keys pictures big guest]
// ☰ Menu and Settings in both layouts (?menu=a tabs, ?menu=b list): one look at every page at 1440x900 and 1280x720,
// two clicks to every group, keyboard, focus, Esc one level back, no scrolling in the first four groups, largest text,
// and a sheet per layout (a.png, b.png). Parts can be named (default: all but guest); the two layouts run side by side.
// guest: a guest's view, with a relay (server/local.mjs) at YR_MP_RELAY.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, RELAY_URL, startGame, openMenu, openItem, openSettings, openControls, watchErrors } from './lib/startgame.mjs';

const { values, positionals } = parseArgs({ options: { out: { type: 'string' } }, allowPositionals: true });
const parts = positionals.length ? positionals : ['keys', 'pictures', 'big'];
const out = values.out || '/tmp/yr-menu', GROUPS = ['world', 'sound', 'graphics', 'driving', 'more'];
await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
const SIZES = [[1440, 900], [1280, 720]];
const address = layout => { const u = new URL(GAME_URL); u.searchParams.set('menu', layout); return u.href; };
async function player(layout, storage = {}, relay = null) {
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, layout, errors);
  await startGame(page, { url: address(layout), storage: { 'yr-first-drive-1': '1', ...storage }, relay });
  return page;
}
const focus = page => page.evaluate(() => document.activeElement.id);
const shown = (page, sel) => page.$eval(sel, el => el.getClientRects().length > 0);
const press = async (page, ...keys) => { for (const k of keys) await page.keyboard.press(k); };
const counted = {};
const shoot = page => (name, clip) => page.screenshot({ path: `${out}/${name}.png`, clip });
let hosting = null;
const limit = setTimeout(async () => { console.log('Too slow: stopped'); await browser.close(); process.exit(1); }, 300000);     // about a minute on a quiet computer
const run = {
  async keys(layout) {
    const page = await player(layout), shot = shoot(page);
    // ---- keyboard and focus
    await page.focus('#menu-button'); await press(page, 'Space'); assert(await shown(page, '#menu-main'));
    assert.equal(await focus(page), 'mp-button'); assert.deepEqual(await page.$$eval('#menu-main button', l => l.map(b => b.id)), ['mp-button', 'vehicles-button', 'races-button', 'photos-button', 'settings-button', 'help-button']);
    assert(await page.$$eval('#menu-panel .menu-button:not(#photos-back), #settings-groups button', l => l.every(b => b.querySelector('svg[aria-hidden=true]') && b.textContent.trim())), 'an icon and a word each');
    await press(page, 'KeyW'); assert.equal(await page.evaluate(() => game.keys.size), 0);
    await press(page, 'ArrowDown', 'ArrowDown', 'ArrowDown'); assert.equal(await focus(page), 'photos-button');
    await press(page, 'Enter'); assert.equal(await focus(page), 'photo-button'); await press(page, 'Escape'); assert.equal(await focus(page), 'photos-button');
    await press(page, 'Tab', 'Tab', 'Tab'); assert.equal(await focus(page), 'menu-button', 'Tab stays in the menu');
    await press(page, 'Escape'); assert(!await shown(page, '#menu-panel')); assert.equal(await focus(page), 'menu-button');
    // Garage from Vehicles by keyboard, for the vehicle picked; Esc one level at a time
    await openMenu(page); await page.click('#vehicles-button'); await press(page, 'ArrowRight', 'ArrowDown', 'ArrowDown'); assert.equal(await focus(page), 'garage-button');
    await press(page, 'Enter'); assert.deepEqual(await page.evaluate(() => [game.garage.open, game.garage.selectedKind, game.vehicles.current.kind]), [true, 'bike', 'car']);
    await press(page, 'Escape'); assert(await page.evaluate(() => game.vehicles.open && !game.garage.open)); assert.equal(await focus(page), 'garage-button');
    await press(page, 'Escape'); assert.equal(await focus(page), 'menu-button');
    for (const [item, panel, close] of [['mp-button', '#mp-panel', '#mp-close'], ['vehicles-button', '#veh-menu', '#veh-menu .vp-close'], ['races-button', '#ch-menu', '#ch-menu .rm-close'],
      ['garage-button', '#cosmetic-garage', '.garage-close'], ['share-button', '#share-panel', '#share-panel header button'], ['settings-button', '#tuning-content', '#settings-close'], ['help-button', '#help-content', '#settings-close']]) {
      await openItem(page, item); await page.waitForSelector(panel, { visible: true }); assert(!await shown(page, '#menu-panel'));
      await page.click(close); assert(!await shown(page, panel)); assert.equal(await focus(page), 'menu-button', item);
    }
    await page.keyboard.down('KeyW'); await wait(1500); await page.keyboard.up('KeyW');      // something to replay
    for (const item of ['photo-button', 'replay-button']) { await openItem(page, item); await page.waitForFunction(() => game.stage); await press(page, 'Escape'); await page.waitForFunction(() => !game.stage); }
    // Controls: from Settings and from Help, Esc goes back there
    await openControls(page); await page.waitForSelector('.cp-row', { visible: true }); await press(page, 'Escape'); assert(await shown(page, '#driving-content')); assert.equal(await focus(page), 'settings-controls');
    await page.click('#settings-controls'); await page.click('#settings-back'); assert(await shown(page, '#driving-content')); await page.click('#settings-close');
    await openItem(page, 'help-button'); await page.click('#help-controls'); await press(page, 'Escape'); assert.equal(await focus(page), 'help-controls'); await press(page, 'Escape'); assert(!await shown(page, '#settings-panel'));
    // T opens the group used last; tabs take the arrow keys, the list goes back with Esc
    await press(page, 'KeyT'); assert(await shown(page, '#driving-content'), 'the group used last');
    if (layout === 'a') { assert.equal(await focus(page), 'group-driving'); await press(page, 'ArrowRight'); assert(await shown(page, '#more-content')); await press(page, 'Home'); assert(await shown(page, '#atmosphere-content')); await press(page, 'Escape'); }
    else { assert.equal(await focus(page), 'settings-back'); await press(page, 'Escape'); assert.equal(await focus(page), 'group-driving'); await press(page, 'ArrowDown', 'Enter'); assert(await shown(page, '#more-content')); assert.equal(await page.$eval('#settings-title', el => el.textContent), 'More'); await press(page, 'Escape', 'Escape'); }
    assert(!await shown(page, '#settings-panel'), 'Esc closes'); await press(page, 'KeyT', 'KeyT'); assert(!await shown(page, '#settings-panel'), 'T closes');
    // the form opens in a new tab
    await openItem(page, 'help-button'); const popup = browser.waitForTarget(t => t.opener() === page.target()); await page.click('#suggest-button'); await (await (await popup).page())?.close(); await page.bringToFront(); await page.click('#settings-close');
    await page.browserContext().close();
  },
  async pictures(layout) {
    const page = await player(layout), shot = shoot(page), sheet = [];
    for (const [width, height] of SIZES) {
      await page.setViewport({ width, height }); await wait(300); const name = n => `${layout}-${width}-${n}`, keep = width === 1440;
      const view = async (n, panel) => { await page.mouse.move(width - 300, height - 200); await page.evaluate(() => document.activeElement.blur()); await wait(250); await shot(name(n));
        if (keep) { const box = await page.$eval(panel, el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }); await shot(name(n) + '-close', box); sheet.push(name(n) + '-close'); } };
      await openMenu(page); await view('menu', '#menu-panel'); await openMenu(page); await page.click('#photos-button'); await view('menu-photos', '#menu-panel'); await press(page, 'Escape', 'Escape');
      if (layout === 'b') { await openSettings(page, 'world'); await page.click('#settings-back'); await view('list', '#settings-panel'); await page.click('#settings-close'); }
      for (const group of GROUPS) {
        await openSettings(page, group); await page.waitForSelector('#score-settings input'); await view('set-' + group, '#settings-panel');
        const now = await page.evaluate(() => { const p = document.getElementById('settings-panel'); return { height: p.offsetHeight, over: p.scrollHeight - p.clientHeight,
          controls: [...document.querySelectorAll('#tuning-content section:not([hidden]) :is(button, input, select)')].filter(e => e.getClientRects().length).length }; });
        counted[`${layout} ${width} ${group}`] = now; if (keep && group !== 'more') assert(now.over <= 0, `${group} scrolls by ${now.over}`); await page.click('#settings-close');
      }
      await openSettings(page, 'world'); await page.click('#atmo-cycle'); await view('set-world-fixed', '#settings-panel'); if (keep) sheet.pop(); await page.click('#atmo-cycle'); await page.click('#settings-close');
      await openItem(page, 'help-button'); await view('help', '#settings-panel'); if (keep) sheet.pop(); await page.click('#settings-close');
      await openItem(page, 'vehicles-button'); await wait(600); await shot(name('vehicles')); await page.click('#garage-button'); await wait(500); await shot(name('garage')); await page.click('.garage-close');
    }
    // ---- the sheet
    const pics = await Promise.all(sheet.map(async n => (await readFile(`${out}/${n}.png`)).toString('base64')));
    const board = await browser.newPage(); await board.setViewport({ width: 1900, height: 900 });
    await board.setContent(`<body style="margin:0;background:#cfdcd4"><div id="s" style="display:grid;grid-template-columns:repeat(${layout === 'a' ? 3 : 4},480px);gap:28px;padding:28px;width:max-content;align-items:start">${pics.map((p, i) => `${i === 0 ? '<div style="display:grid;gap:14px">' : ''}<img src="data:image/png;base64,${p}">${i === 1 ? '</div>' : ''}`).join('')}</div>`);
    await (await board.$('#s')).screenshot({ path: `${out}/${layout}.png` }); await board.close(); await page.browserContext().close();
  },
  async big(layout) {
    const big = await player(layout, { 'yr-comfort-1': '{"text":1.5}' });
    for (const [width, height] of SIZES) {
      await big.setViewport({ width, height }); await openMenu(big); await wait(250); await big.screenshot({ path: `${out}/${layout}-${width}-big-menu.png` }); await press(big, 'Escape');
      for (const group of ['world', 'more']) { await openSettings(big, group); await wait(250); await big.screenshot({ path: `${out}/${layout}-${width}-big-${group}.png` });
        assert(await big.$eval('#settings-panel', el => { const r = el.getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth && el.scrollWidth <= el.clientWidth; }), 'largest text stays inside'); await big.click('#settings-close'); }
    }
    await big.browserContext().close();
  },
  async guest(layout) {
    hosting ||= (async () => {                          // one host for both, one guest at a time
      const host = await player('a', { 'yr-mp-name-1': 'Host' }, RELAY_URL); await openItem(host, 'mp-button'); await host.click('#mp-host');
      await host.waitForFunction(() => game.multiplayer?.mp.inGame); await host.click('#mp-anyone'); return host.evaluate(() => game.multiplayer.mp.roomCode);
    })();
    const room = await hosting, page = await player(layout, { 'yr-mp-name-1': 'Guest' }, RELAY_URL);
    await openItem(page, 'mp-button'); await page.waitForSelector(`#mp-games button[data-game="${room}"]:not([disabled])`); await page.click(`#mp-games button[data-game="${room}"]`);
    await page.waitForFunction(() => game.multiplayer.mp.inGame); await page.click('#mp-close');
    for (const [width, height] of SIZES) {
      const shot = name => page.screenshot({ path: `${out}/${layout}-${width}-guest-${name}.png` });
      await page.setViewport({ width, height }); await openSettings(page, 'world'); assert(await page.$eval('#atmosphere-controls', el => el.inert)); assert(await shown(page, '#atmosphere-content .mp-settings-note')); await wait(250); await shot('world'); await page.click('#settings-close');
      await openSettings(page, 'driving'); await page.click('#tuning-toggle'); assert(await page.$eval('#tuning-controls', el => el.inert)); await wait(250); await shot('tuning'); await page.click('#settings-close');
      await openMenu(page); assert(await page.$('#mp-button svg')); await wait(200); await shot('menu'); await press(page, 'Escape');
    }
    await page.browserContext().close();
  },
};
try {
  for (const part of parts) { const t = Date.now(); if (part === 'guest') for (const layout of ['a', 'b']) await run.guest(layout); else await Promise.all(['a', 'b'].map(layout => run[part](layout))); console.log(`ok ${part} (${((Date.now() - t) / 1000).toFixed(0)} s)`); }
  if (parts.includes('pictures')) console.table(counted); assert.deepEqual(errors, []);
  console.log(`PASS: ${parts.join(', ')}, no page errors`);
} finally { clearTimeout(limit); await browser.close(); }
