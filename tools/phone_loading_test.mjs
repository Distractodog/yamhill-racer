// Every loading state on phones and tablets: each visible part must be inside the screen, readable, and 44 px where it is pressed.
//   YR_URL=http://127.0.0.1:<port>/ node tools/phone_loading_test.mjs [--sizes 844x390,390x750] [--out <directory for pictures>] [--only race,start]
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { launch, openPhone, wait } from './lib/touchpage.mjs';
import { GAME_URL } from './lib/startgame.mjs';
const { values: o } = parseArgs({ options: { out: { type: 'string', default: '' }, only: { type: 'string', default: 'race,start' },
  sizes: { type: 'string', default: '844x390,750x330,667x331,568x320,932x430,390x750,1180x820,820x1180' } } });
if (o.out) await mkdir(o.out, { recursive: true });
const errors = [], bad = [], browser = await launch();
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 1500000);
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

try {
  for (const size of o.sizes.split(',')) {
    const [width, height] = size.split('x').map(Number), upright = width < height;
    const check = async (page, name, root) => {
      const found = root ? await measure(page, root) : [];
      if (o.out) await page.screenshot({ path: `${o.out}/${size}-${name}.jpg`, type: 'jpeg', quality: 88 });
      console.log(found.length ? 'BAD ' : 'ok  ', size, name, found.join(' | ')); bad.push(...found);
    };
    const text = (page, t) => page.evaluate(t => { document.body.classList.toggle('big-text', t > 1); document.body.style.setProperty('--text', t); }, t);

    if (o.only.includes('start')) {
      let net;                                                                        // first download, slow and then failing
      const page = await openPhone(browser, { width, height, errors, storage: { ...seen, 'yr-spawn-1': '' }, before: async p => { net = await gate(p); } });
      await check(page, 'start', '#start-screen');
      net.hold(/\/assets\/tiles\//); await page.evaluate(() => document.getElementById('start-drive').click()); await wait(1200);
      await check(page, 'start-loading', '#start-screen');
      await text(page, 1.5); await wait(100); await check(page, 'start-loading-big', '#start-screen'); await text(page, 1);
      net.fail(/\/assets\/tiles\//);
      await page.waitForFunction(() => !document.getElementById('start-error').hidden, { timeout: 90000 });
      await wait(300); await check(page, 'start-error', '#start-screen');
      await text(page, 1.5); await wait(100); await check(page, 'start-error-big', '#start-screen'); await text(page, 1);
      await net.release(); await page.evaluate(() => document.getElementById('start-retry').click());
      await page.waitForFunction(() => !game.sessionSpawn.blocked && !game.respawnHold.blocked); await wait(500);
      net.hold(/\/assets\/tiles\//);                                                  // a jump to ground that is not there yet
      await page.evaluate(() => { game.respawnHold.hold(game.world.data.tiles ? 0 : 0, 0, 0); }).catch(() => {});
      await page.browserContext().close();

      const boot = await (await browser.createBrowserContext()).newPage();            // the page before the game itself is there
      await boot.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: !upright });
      const bootNet = await gate(boot); bootNet.hold(/\/src\/main\.js/);
      boot.goto(GAME_URL + '?nostats', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await boot.waitForSelector('#boot-text'); await boot.evaluate(() => yrBoot(.4)); await wait(400); await check(boot, 'boot', '#loading');
      bootNet.fail(/\/src\/main\.js/); await boot.waitForSelector('#boot-retry:not([hidden])', { timeout: 20000 }); await check(boot, 'boot-failed', '#loading');
      await boot.browserContext().close();
    }

    if (o.only.includes('race')) {
      let net;
      const page = await openPhone(browser, { width, height, errors, storage: seen, before: async p => { net = await gate(p); } });
      await page.evaluate(() => document.getElementById('start-drive').click());
      await page.waitForFunction(() => !game.sessionSpawn.blocked && !game.respawnHold.blocked && game.world.pendingTiles() === 0);
      net.hold(/\/assets\/tiles\//);
      await page.evaluate(() => { const c = game.challenges, i = c.list.findIndex(r => r.id === 'hwy18-top-speed'); c.start(i); });
      await page.waitForSelector('#race-loading:not([hidden])', { visible: true }); await wait(1500);
      await check(page, 'race', '#race-loading');
      // the same panel with other words: these need other players or a very slow connection. The game keeps writing its own, so put them in and measure at once.
      const status = t => page.evaluate(t => { const s = document.querySelector('.rl-status'), p = document.querySelector('.rl-percent'); window.wordsStop?.();
        const put = () => { if (t && s.textContent !== t) s.textContent = t; if (t && p && p.textContent !== '100%') p.textContent = '100%'; }; put();
        const m = new MutationObserver(put); m.observe(s, { childList: true, characterData: true, subtree: true }); if (p) m.observe(p, { childList: true }); window.wordsStop = () => m.disconnect(); }, t);
      const name = await page.$eval('#rl-title', e => e.textContent), long = 'McMinnville Downtown and River Loop, evening edition · 10 laps';
      const title = t => page.$eval('#rl-title', (e, t) => { e.textContent = t; }, t);
      await title(long); await status('Waiting for others…'); await wait(100); await check(page, 'race-long-waiting', '#race-loading');
      await status('Taking longer than expected — starting with the available scenery.'); await wait(100); await check(page, 'race-long-slow', '#race-loading');
      await title(name); await status(''); for (const t of [1.25, 1.5]) { await text(page, t); await wait(100); await check(page, `race-text-${t}`, '#race-loading'); }
      await title(long); await wait(100); await check(page, 'race-text-1.5-long', '#race-loading'); await text(page, 1); await title(name); await page.evaluate(() => wordsStop());
      await net.release();
      await page.waitForFunction(() => game.challenges.state === 'countdown', { timeout: 40000 });
      const clear = async label => { const hit = await page.evaluate(() => { const vis = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity;
        const c = document.getElementById('ch-count'), r = c.getBoundingClientRect(); return ['ch-hud', 'ch-split'].filter(id => { const e = document.getElementById(id), b = e.getBoundingClientRect();
          return vis(e) && b.bottom > r.top && b.top < r.bottom && b.right > r.left && b.left < r.right; }).concat(r.bottom > innerHeight ? ['screen edge'] : []); });
        await check(page, label); if (hit.length) { console.log('BAD ', size, label, 'the number is on', hit.join(', ')); bad.push(label); } };
      await clear('countdown');
      if (upright) await page.setViewport({ width: height, height: width, deviceScaleFactor: 3, isMobile: true, hasTouch: true, isLandscape: true });      // upright the game waits: turn it
      else { await text(page, 1.5); await clear('countdown-big'); await text(page, 1); }
      await page.waitForFunction(() => game.challenges.state === 'running', { timeout: 20000 });
      console.log('ok  ', size, 'the race runs');
      await page.browserContext().close();
    }
  }
} catch (e) { console.log('FAIL', e.message); bad.push(e.message); } finally { clearTimeout(limit); await browser.close(); }
console.log(`${bad.length} faults, ${errors.length} page errors`); if (bad.length || errors.length) process.exitCode = 1;
