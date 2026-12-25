// Every loading state on phones and tablets: each visible part must be inside the screen, readable, and 44 px where it is pressed.
//   YR_URL=http://127.0.0.1:<port>/ node tools/phone_loading_test.mjs [--sizes 844x390,390x750] [--out <directory for pictures>] [--only race,start] [--lock]
// --lock: the page stays upright, as with a phone's rotation lock on, and the game turns its own picture; sizes stay the game's.
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { launch, openPhone, enterGame, wait } from './lib/touchpage.mjs';
import { GAME_URL } from './lib/startgame.mjs';
const { values: o } = parseArgs({ options: { out: { type: 'string', default: '' }, only: { type: 'string', default: 'race,start' }, lock: { type: 'boolean', default: false },
  sizes: { type: 'string', default: '844x390,750x330,667x331,568x320,932x430,390x750,1180x820,820x1180' } } });
if (o.out) await mkdir(o.out, { recursive: true });
const errors = [], bad = [], browser = await launch();
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 240000);
const seen = { 'yr-first-drive-1': '1' };

// Holds back the requests that match until release(), so a loading screen stays up. fail: they fail instead.
async function gate(page) {
  const kept = []; let match = null, fail = false;
  await page.setRequestInterception(true);
  page.on('request', r => { if (!match?.test(r.url())) r.continue().catch(() => {}); else if (fail) r.abort().catch(() => {}); else kept.push(r); });
  return { hold(re) { match = re; fail = false; }, fail(re) { match = re; fail = true; for (const r of kept.splice(0)) r.abort().catch(() => {}); },
    async release() { match = null; await Promise.all(kept.splice(0).map(r => r.continue().catch(() => {}))); } };
}
// every visible part (elements with their own text, buttons, bars, pictures) inside the screen, inside its scroll box, none on top of another
const measure = (page, root) => page.evaluate(root => {
  const box = document.querySelector(root), out = [], parts = [];
  if (!box?.getClientRects().length) return [`${root} is not shown`];
  for (const e of box.querySelectorAll('*')) {
    const css = getComputedStyle(e); if (!e.getClientRects().length || css.visibility === 'hidden' || e.closest('[aria-hidden="true"]:not(.rl-percent)')) continue;
    const own = [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim());
    if (!own && !e.matches('button, canvas, progress, .load-bar')) continue;
    const name = e.id || e.className || e.tagName, r = e.getBoundingClientRect();
    if (r.left < -.5 || r.top < -.5 || r.right > innerWidth + .5 || r.bottom > innerHeight + .5) out.push(`${name} is outside the screen (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
    else if (r.left < 6 || r.top < 6 || r.right > innerWidth - 6 || r.bottom > innerHeight - 6) out.push(`${name} touches the edge of the screen (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
    for (let up = e.parentElement; up && box.contains(up); up = up.parentElement) { const u = up.getBoundingClientRect();
      if (getComputedStyle(up).overflowY !== 'visible' && (r.bottom > u.bottom + .5 || r.top < u.top - .5)) { out.push(`${name} is cut off by ${up.id || up.className}`); break; } }
    if (e.tagName === 'BUTTON' && Math.min(r.width, r.height) < 43.5) out.push(`${name} is small: ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (e.tagName === 'CANVAS' && r.height < 70) out.push(`${name} is only ${Math.round(r.height)} high`);
    parts.push([name, r, e]);
  }
  for (const [i, [a, r, e]] of parts.entries()) for (const [b, s, f] of parts.slice(i + 1))
    if (!e.contains(f) && Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1) out.push(`${a} and ${b} overlap`);
  return out;
}, root);

const sizes = o.sizes.split(',').map(s => s.split('x').map(Number)), [first] = sizes;
// The game turns itself once driving has begun. Here the size decides: a tablet has no such page and stays as it is.
const turn = (page, on) => page.outer?.evaluate(on => { const v = window.yrView; if (!v) return; window.realTurn ??= Object.getOwnPropertyDescriptor(v, 'sideways').set;
  Object.defineProperty(v, 'sideways', { configurable: true, set() {} }); realTurn.call(v, on); }, on);
const view = async (page, [width, height]) => {
  const swap = o.lock && width > height && height < 600, [w, h] = swap ? [height, width] : [width, height];
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: w > h }); await turn(page, swap); await wait(250);
  if (page.game) { const got = await page.evaluate(() => [innerWidth, innerHeight]); if (got[0] !== width || got[1] !== height) throw Error(`the game is ${got.join('x')}, not ${width}x${height}`); }
};
const check = async (page, size, name, root) => {
  const found = root ? await measure(page, root) : [], label = size.join('x');
  if (o.out) await page.screenshot({ path: `${o.out}/${label}-${name}.jpg`, type: 'jpeg', quality: 88 });
  console.log(found.length ? 'BAD ' : 'ok  ', label, name, found.join(' | ')); bad.push(...found);
};
const text = async (page, t) => { await page.evaluate(t => { document.body.classList.toggle('big-text', t > 1); document.body.style.setProperty('--text', t); }, t); await wait(60); };
// one state on every size, with normal and the biggest text
const everywhere = async (page, name, root) => { for (const size of sizes) { await view(page, size); await check(page, size, name, root); await text(page, 1.5); await check(page, size, name + '-big', root); await text(page, 1); } };
const open = async () => { let net; const page = await openPhone(browser, { width: first[0], height: first[1], scale: 2, errors, storage: seen, before: async p => { net = await gate(p); } }); return [page, net]; };
const TILES = /\/assets\/tiles\//;

try {
  if (o.only.includes('start')) {
    const boot = await (await browser.createBrowserContext()).newPage(); boot.outer = { evaluate: boot.evaluate.bind(boot) };   // the page before the game itself is there
    await view(boot, first); const bootNet = await gate(boot); bootNet.hold(/\/src\/main\.js/);
    boot.goto(GAME_URL + '?nostats', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await enterGame(boot); await view(boot, first); await boot.waitForSelector('#boot-text'); await boot.evaluate(() => yrBoot(.4)); await everywhere(boot, 'boot', '#loading');
    bootNet.fail(/\/src\/main\.js/); await boot.waitForSelector('#boot-retry:not([hidden])', { timeout: 20000 });
    await boot.$eval('#boot-text', e => { e.textContent = 'The game is taking a long time to load. Check your internet connection.'; }); await everywhere(boot, 'boot-failed', '#loading');
    await boot.browserContext().close();

    const [page, net] = await open();                                                 // the first download: slow, then failing, then tried again
    net.hold(TILES); await page.evaluate(() => document.getElementById('start-drive').click()); await wait(800);
    await everywhere(page, 'start-loading', '#start-screen');
    net.fail(TILES); await page.waitForFunction(() => !document.getElementById('start-error').hidden, { timeout: 60000 });
    await everywhere(page, 'start-error', '#start-screen');
    await net.release(); await page.evaluate(() => document.getElementById('start-retry').click());
    await page.waitForFunction(() => !game.sessionSpawn.blocked && !game.respawnHold.blocked); console.log('ok   Try again starts the game');
    // why the game waits (respawn on ground that is not there yet, the way to Earth): the words clear of the buttons and the small map
    for (const [name, words] of [['hold', 'Still loading the ground here…'], ['earth', 'Loading San Francisco International Airport…']]) {
      await page.evaluate(words => { game.vehicles.current.say(words, 999); }, words);
      for (const size of sizes.filter(([w, h]) => w > h)) { await view(page, size); await page.waitForFunction(w => document.getElementById('veh-msg').textContent === w, { timeout: 5000 }, words); await check(page, size, name, '#hud');
        const hit = await page.evaluate(() => { const r = document.getElementById('veh-msg').getBoundingClientRect(); return ['#minimap', '.tc-top', '.tc-right', '#menu-button'].filter(q => { const b = document.querySelector(q).getBoundingClientRect(); return b.width && b.bottom > r.top && b.top < r.bottom && b.right > r.left && b.left < r.right; }); });
        if (hit.length) { console.log('BAD ', size.join('x'), name, 'the message is on', hit.join(', ')); bad.push(name); } }
    }
    await page.evaluate(() => game.vehicles.current.say('', 0));
    // the words of a request to join, and the vehicle pictures while they are made
    await page.evaluate(() => { document.getElementById('menu-button').click(); document.getElementById('mp-button').click(); }); await wait(500);
    for (const size of sizes) { await view(page, size); await page.evaluate(() => { document.getElementById('mp-status').textContent = 'Waiting for Bartholomew the Third to accept…'; const c = document.getElementById('mp-cancel'); if (c) c.hidden = false; }); await check(page, size, 'joining');
      const ok = await page.evaluate(() => { const e = document.getElementById('mp-status'); const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
      if (!ok) { console.log('BAD ', size.join('x'), 'joining: its words are not in sight'); bad.push('joining'); } }
    await page.evaluate(() => { document.getElementById('mp-close').click(); }); await view(page, first);
    await page.evaluate(() => { document.getElementById('vehicles-button').click(); }); await wait(120); await check(page, first, 'vehicles-early');
    await page.browserContext().close();
  }

  if (o.only.includes('race')) {
    const [page, net] = await open();
    await page.evaluate(() => document.getElementById('start-drive').click());
    await page.waitForFunction(() => !game.sessionSpawn.blocked && !game.respawnHold.blocked && game.world.pendingTiles() === 0);
    // another race on every size, each far from the ones before, so its ground still has to come
    const races = await page.evaluate(n => { const far = [[game.car.pos.x, game.car.pos.z]], out = [];
      game.challenges.list.forEach((r, i) => { if (out.length < n && (r.vehicle || 'car') === 'car' && far.every(([x, z]) => Math.hypot(r.start.x - x, r.start.z - z) > 2500)) { out.push(i); far.push([r.start.x, r.start.z]); } }); return out; }, sizes.length);
    for (const [n, size] of sizes.entries()) {
      const upright = size[0] < size[1], race = races[n % races.length];
      await view(page, size); net.hold(TILES);
      await page.evaluate(i => { game.challenges.start(i); }, race);
      await page.waitForSelector('#race-loading:not([hidden])', { visible: true }); await wait(700);
      await check(page, size, 'race', '#race-loading');
      // the same panel with other words: these need other players or a very slow connection. The game keeps writing its own, so they are put back at once.
      const words = (title, status) => page.evaluate((title, status) => { const h = document.getElementById('rl-title'), s = document.querySelector('.rl-status'), p = document.querySelector('.rl-percent');
        window.wordsStop?.(); window.realTitle ??= h.textContent; h.textContent = title || realTitle; if (!status) return;
        const put = () => { if (s.textContent !== status) s.textContent = status; if (p && p.textContent !== '100%') p.textContent = '100%'; }; put();
        const m = new MutationObserver(put); m.observe(s, { childList: true }); if (p) m.observe(p, { childList: true }); window.wordsStop = () => m.disconnect(); }, title, status);
      const long = 'McMinnville Downtown and River Loop, evening edition · 10 laps';
      await words(long, 'Waiting for others…'); await check(page, size, 'race-long-waiting', '#race-loading');
      await words(long, 'Taking longer than expected — starting with the available scenery.'); await check(page, size, 'race-long-slow', '#race-loading');
      await words('', ''); for (const t of [1.25, 1.5]) { await text(page, t); await check(page, size, `race-text-${t}`, '#race-loading'); }
      await words(long, ''); await check(page, size, 'race-text-1.5-long', '#race-loading'); await text(page, 1); await page.evaluate(() => { delete window.realTitle; delete window.wordsStop; });
      await net.release();
      await page.waitForFunction(() => game.challenges.state === 'countdown', { timeout: 40000 });
      const clear = async label => { const hit = await page.evaluate(() => { const vis = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity;
        const r = document.getElementById('ch-count').getBoundingClientRect(); return ['ch-hud', 'ch-split'].filter(id => { const e = document.getElementById(id), b = e.getBoundingClientRect();
          return vis(e) && b.bottom > r.top && b.top < r.bottom && b.right > r.left && b.left < r.right; }).concat(r.bottom > innerHeight ? ['screen edge'] : []); });
        await check(page, size, label); if (hit.length) { console.log('BAD ', size.join('x'), label, 'the number is on', hit.join(', ')); bad.push(label); } };
      await clear('countdown');
      if (upright) await view(page, [size[1], size[0]]);                               // upright the game waits: turn it
      else {
        await page.$eval('#ch-split', e => { e.textContent = 'Course still loading — starting with available scenery'; e.style.transition = 'none'; e.style.opacity = 1; });
        const inside = async label => { if (await page.$eval('#ch-split', e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight; })) { console.log('BAD ', size.join('x'), label, 'the message is outside the screen'); bad.push(label); } };
        await clear('countdown-message'); await inside('countdown-message'); await text(page, 1.5); await clear('countdown-big'); await inside('countdown-big'); await text(page, 1);
      }
      await page.waitForFunction(() => game.challenges.state === 'running', { timeout: 20000 }); console.log('ok  ', size.join('x'), 'the race runs');
      if (n) continue;
      net.hold(TILES); await page.evaluate(i => { game.challenges.start(i); }, race); await wait(300); await check(page, size, 'restart'); await net.release();      // a restart: its ground is there already
      await page.waitForFunction(() => game.challenges.state === 'running', { timeout: 30000 });
    }
    await page.browserContext().close();
  }
} catch (e) { console.log('FAIL', e.message); bad.push(e.message); } finally { clearTimeout(limit); await browser.close(); }
console.log(`${o.lock ? 'upright page: ' : ''}${bad.length} faults, ${errors.length} page errors`); if (bad.length || errors.length) process.exitCode = 1;
