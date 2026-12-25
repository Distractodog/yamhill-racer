// A phone or tablet in headless Chrome with real touches (several fingers at once), for touch_test.mjs and touch_shots.mjs.
import puppeteer from 'puppeteer-core';
import { GAME_URL, watchErrors } from './startgame.mjs';
export const wait = ms => new Promise(r => setTimeout(r, ms));
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
export const launch = () => puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 180000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=' + (process.platform === 'win32' ? 'd3d11' : 'metal'), '--enable-precise-memory-info'] });
// On a phone the page only holds a frame with the game: from here on evaluate, waitForSelector and the like are the frame's
export async function enterGame(page) {
  await page.waitForFunction(() => window.yrView || document.getElementById('loading') || window.game);
  if (!await page.evaluate(() => !!window.yrView)) return;
  const game = page.game = await (await page.waitForSelector('iframe')).contentFrame();
  for (const name of ['evaluate', 'evaluateHandle', '$', '$$', '$eval', '$$eval', 'waitForSelector', 'waitForFunction', 'select']) page[name] = (...a) => game[name](...a);
}
export async function openPhone(browser, { width = 844, height = 390, scale = 3, query = '', storage = {}, errors = [], before = null, agent = PHONE } = {}) {
  const page = await (await browser.createBrowserContext()).newPage(); page.setDefaultTimeout(120000);
  await page.setUserAgent(agent); await page.setViewport({ width, height, deviceScaleFactor: scale, isMobile: true, hasTouch: true, isLandscape: width > height });
  watchErrors(page, `${width}x${height}${query}`, errors);
  await page.evaluateOnNewDocument(s => { for (const k in s) if (localStorage.getItem(k) === null) localStorage.setItem(k, s[k]); }, storage);
  if (before) await before(page);
  const cdp = await page.createCDPSession(), down = new Map();
  const send = type => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...down].map(([id, at]) => { const [x, y] = onPage(at); return { id, x, y }; }) });
  page.cdp = cdp;
  // On a phone the game is in a frame of the page (index.html), which may be turned: everything below, and evaluate, $eval
  // and the like, is about the game's own page; page.outer is the page around it. Points are the game's, sent where they show
  let turn = null; const onPage = ([x, y]) => (!turn ? [x, y] : turn.side > 0 ? [turn.w - y, x] : [y, turn.h - x]);
  const outer = page.outer = { evaluate: page.evaluate.bind(page), $eval: page.$eval.bind(page) }; page.onPage = onPage;
  page.look = async () => { turn = await outer.evaluate(() => (window.yrView?.turned ? { side: yrView.side, w: innerWidth, h: innerHeight } : null)); return turn; };
  page.tap = async (x, y) => { await page.look(); down.set(99, [x, y]); await send('touchStart'); down.delete(99); await send('touchEnd'); };
  page.touchscreen.tap = page.tap;
  page.finger = {
    async down(id, x, y) { await page.look(); down.set(id, [x, y]); await send('touchStart'); },
    async move(id, x, y) { down.set(id, [x, y]); await send('touchMove'); },
    async up(id) { down.delete(id); await send(down.size ? 'touchMove' : 'touchEnd'); if (down.size) await send('touchEnd').catch(() => {}); },
    async allUp() { down.clear(); await send('touchEnd'); },
    get count() { return down.size; },
  };
  page.at = sel => page.$eval(sel, el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  page.tapOn = async sel => { await page.waitForSelector(sel, { visible: true, timeout: 20000 }).catch(() => { throw Error('not on the screen: ' + sel); }); await page.touchscreen.tap(...await page.at(sel)); await wait(150); };
  page.hold = async (id, sel) => { await page.waitForSelector(sel, { visible: true, timeout: 20000 }); await page.finger.down(id, ...await page.at(sel)); };
  await page.goto(GAME_URL + '?nostats' + query, { waitUntil: 'load' });
  await enterGame(page);
  await page.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden && game.touch.part);
  await wait(500);
  return page;
}
export async function drive(page) {
  await page.tapOn('#start-drive'); await page.waitForFunction(() => !game.sessionSpawn.blocked && !game.respawnHold.blocked && game.world.pendingTiles() === 0); await wait(300);
}
