// Search, fast travel, shared links and backup in a real browser (server needed: YR_URL; relay for mp: YR_MP_RELAY).
//   node tools/travel_browser_test.mjs <picture directory> [part ...]   parts: search travel race mp link backup text (default: all)
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { GAME_URL, RELAY_URL, startGame, watchErrors, openMenu } from './lib/startgame.mjs';
const [out = '.', ...chosen] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const URL_ = GAME_URL + '?nostats', wait = ms => new Promise(r => setTimeout(r, ms)), errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
async function fresh(name) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, name, errors);
  await page.evaluateOnNewDocument(() => performance.setResourceTimingBufferSize(5000));
  page.shot = file => page.screenshot({ path: `${out}/${file}.png` });
  return page;
}
const play = async (name, options = {}) => startGame(await fresh(name), { url: URL_, ...options });
const visible = (page, sel) => page.$eval(sel, el => el.getClientRects().length > 0).catch(() => false);
const note = page => page.$eval('.fp-note', el => el.textContent);
const BIG = { 'yr-comfort-1': '{"text":1.5}' };
// keyboard only: the search key, the words, and the first result is there
async function type(page, text) {
  await page.keyboard.press('Slash'); await page.waitForSelector('.fp input', { visible: true, timeout: 20000 });
  await page.waitForFunction(() => document.activeElement?.matches('.fp input'), { timeout: 5000 });
  await page.keyboard.type(text);
  return page.$$eval('#fp-list li', rows => rows.map(r => [r.firstChild.textContent, r.querySelector('span').textContent]));
}
const parts = {
  async search() {
    const page = await play('search');
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').filter(r => /places\.json|placepanel|placeindex/.test(r.name)).length), 0, 'nothing of the search is loaded before it is used');
    const t = Date.now(), rows = await type(page, 'v main street sheridan');
    console.log(`search: open and typed in ${Date.now() - t} ms; list ${await page.evaluate(() => { const r = performance.getEntriesByType('resource').find(r => r.name.endsWith('places.json')); return `${r.decodedBodySize} bytes in ${r.duration.toFixed(0)} ms`; })}`);
    assert.equal(rows.length, 0, 'an extra letter that fits nothing'); assert.match(await note(page), /Nothing found/); await page.shot('search-nothing');
    assert(!await page.evaluate(() => game.vehicles.open || game.garage.open), 'typed letters are not game keys');
    await page.keyboard.press('Escape'); assert(!await visible(page, '.fp')); assert(await page.evaluate(() => game.minimap.open), 'Esc closes the search first');
    await type(page, ''); await wait(900); await page.shot('search-empty'); await page.keyboard.press('Escape');
    const found = await type(page, 'main street sheridan'); await wait(1500); await page.shot('search-street');
    assert.match(found[0].join(' '), /Main Street.*Sheridan/);
    await page.keyboard.press('ArrowDown'); assert.equal(await page.$eval('#fp-list [aria-selected=true]', el => el.id), 'fp-1'); await page.keyboard.press('ArrowUp');
    await page.keyboard.down('Shift'); await page.keyboard.press('Enter'); await page.keyboard.up('Shift');
    const pin = await page.evaluate(() => game.minimap.pin), place = await page.evaluate(() => game.placePanel.index.find('main street sheridan', { from: game.car.pos })[0]);
    assert.deepEqual([pin.x, pin.z], [place.x, place.z]); await wait(900); await page.shot('search-pin-set');
    await page.keyboard.press('Escape'); assert(!await page.evaluate(() => game.minimap.open));
    // from the start screen as well, with the keyboard
    const start = await fresh('search at start'); await start.goto(URL_); await start.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden, { timeout: 90000 });
    await type(start, 'amity'); await wait(1200); await start.shot('search-start-screen');
  },
};
const failed = [];
try {
  for (const part of chosen.length ? chosen : Object.keys(parts)) {
    const t = Date.now();
    try { await Promise.race([parts[part](), wait(240000).then(() => { throw Error('took over 4 minutes'); })]); console.log(`PASS ${part} (${((Date.now() - t) / 1000).toFixed(0)} s)`); }
    catch (e) { failed.push(part); console.log(`FAIL ${part}: ${e.stack.split('\n').slice(0, 6).join('\n')}`); }
  }
} finally { await browser.close(); }
if (errors.length) console.log('page errors:', errors);
process.exit(failed.length || errors.length ? 1 : 0);
