// Controller: YR_URL=http://127.0.0.1:8173/ node tools/space_browser_test.mjs (through the heavy gate).
// Uses an existing server only; owns/closes its Chrome instance and writes /tmp/yr-space-*.png.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { startGame, GAME_URL } from './lib/startgame.mjs';

const errors = [], shots = [];
let browser;
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  const ignored = (text, url = '') => /cloudflareinsights|\/cdn-cgi\/rum(?:[/?\s]|$)/i.test(`${url} ${text}`) ||
    (/favicon\.ico/i.test(url) && /404/.test(text));
  page.on('pageerror', error => { if (!ignored(error.stack || error.message)) errors.push(error.message); });
  page.on('console', msg => {
    if (msg.type() === 'error' && !ignored(msg.text(), msg.location().url)) errors.push(msg.text());
  });
  // Fresh session: choose a Moon start through the real spawn tabs and canvas.
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('yr-space', '1'); localStorage.removeItem('yr-welcome-hidden-1');
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...rest) {
      if (text === 'Earth' && this.canvas.closest('.fm-space')) {
        // At the default zoom the Moon is the schematic dot 20 CSS px above Earth.
        const rect = this.canvas.getBoundingClientRect();
        window.moonSpawnClick = [rect.left + x - 12, rect.top + y - 10];
      }
      return fillText.call(this, text, x, y, ...rest);
    };
  });
  await page.goto(process.env.YR_URL || GAME_URL, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.game?.sessionSpawn?.blocked);
  await page.evaluate(() => [...document.querySelectorAll('#fullmap .fm-tabs button')].find(b => /solar/i.test(b.textContent)).click());
  await page.waitForFunction(() => window.moonSpawnClick);
  await page.mouse.click(...await page.evaluate(() => window.moonSpawnClick));
  await page.waitForFunction(() => !game.sessionSpawn.blocked && game.space.ship.inSpace);
  assert(await page.evaluate(() => game.vehicles.current === game.space.ship && game.space.targetId === 'moon'));
  assert.deepEqual(await page.evaluate(() => game.sessionSpawn.point), await page.evaluate(() => game.world.spawn));
  await page.waitForSelector('#welcome', { visible: true });
  await page.click('#welcome-start');
  await page.screenshot({ path: '/tmp/yr-space-spawn-moon.png' }); shots.push('/tmp/yr-space-spawn-moon.png');
  await startGame(page, { url: process.env.YR_URL || GAME_URL, storage: { 'yr-space': '1' } });
  await page.waitForFunction(() => game.warmup.done, { timeout: 120000 });
  const shot = async stage => {
    const path = `/tmp/yr-space-${stage}.png`;
    await page.screenshot({ path }); shots.push(path);
  };
  assert(await page.evaluate(() => game.vehicles.choose('jet', 'ship')), 'select ship on ground');
  await page.waitForFunction(() => game.vehicles.current === game.space.ship && game.space.ship.grounded);
  await shot('ground');
  assert(await page.evaluate(() => game.space.setTarget('moon')), 'set ground navigation target');
  await page.waitForFunction(() => game.scene.getObjectByName('space-climb-guide')?.visible);
  await shot('ground-guide');
  const settle = () => page.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); });
  for (const altitude of [40000, 80000]) {
    await page.evaluate(height => {
      const p = game.sessionSpawn.point || game.world.spawn;
      game.space.restoreWorld(); game.space.ship.placeInAir(p[0], height, p[1], 0, 0);
      // Nose view toward Earth, so these frames actually exercise the sky fade against the globe.
      game.space.ship.quat.set(Math.SQRT1_2, 0, 0, Math.SQRT1_2); game.space.ship.afterReset(); game.setCam(2);
    }, altitude);
    await settle(); await shot(`home-${altitude / 1000}km`);
  }
  await page.evaluate(() => game.setCam(0));
  for (const [body, altitude] of [['jupiter', 3e8], ['saturn', 4e8], ['earth', 2e7]]) {
    await page.evaluate((id, height) => game.space.goTo(id, height), body, altitude);
    await settle(); await shot(body);
  }
  // Night-side views: camera on the far side of the body from the Sun.
  for (const [body, altitude] of [['jupiter', 3e8], ['moon', 2e6]]) {
    await page.evaluate((id, height) => {
      const sp = game.space, ship = sp.ship, list = ship._bodies(), b = list.find(x => x.id === id), sun = list.find(x => x.id === 'sun');
      sp.goTo(id, height);
      const V = ship.spacePos.constructor, away = new V().subVectors(b.pos, sun.pos).normalize();
      const was = new V().subVectors(ship.spacePos, b.pos).normalize();
      ship.quat.premultiply(new ship.quat.constructor().setFromUnitVectors(was, away)); // keep the nose-to-planet view
      ship.spacePos.copy(b.pos).addScaledVector(away, b.radius + height);
      ship.afterReset();
    }, body, altitude);
    await settle(); await shot(`${body}-nightside`);
  }
  await page.evaluate(() => {
    window.spaceFrames = { count: 0, start: performance.now(), last: performance.now(), worst: 0 };
    const frame = now => {
      const f = window.spaceFrames; if (!f) return;
      f.count++; f.worst = Math.max(f.worst, now - f.last); f.last = now; requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    game.space.goTo('moon', 2000);
  });
  await page.waitForFunction(() => game.space.ship.inSpace && !game.world.group.visible);
  assert(await page.evaluate(() => game.space.setTarget('moon')), 'set space navigation target');
  await page.waitForFunction(() => game.space.view.scene.getObjectByName('space-guide')?.visible);
  await shot('space-guide');
  await page.waitForSelector('#space-navigation', { visible: true });
  await shot('approach');
  for (const height of [200000, 20000, 2000]) {
    await page.evaluate(h => game.space.goTo('moon', h), height);
    await new Promise(resolve => setTimeout(resolve, 500));
    await shot(`moon-${height / 1000}km`);
  }
  // Hold the real S input through touchdown; releasing it now hovers.
  const landing = await page.evaluate(async () => {
    const ship = game.space.ship, deadline = performance.now() + 150000;
    while (!ship.landedOn && !ship.burning && performance.now() < deadline) {
      game.keys.add('KeyS');
      await new Promise(requestAnimationFrame);
    }
    game.keys.delete('KeyS');
    return { body: ship.landedOn, mode: ship.mode, speed: ship.spaceVel.length() };
  });
  assert.equal(landing.body, 'moon', JSON.stringify(landing));
  await shot('moon-landed');
  assert(await page.evaluate(() => game.vehicles.choose('car')), 'switch to car on Moon');
  await page.waitForFunction(() => game.space.planet?.id === 'moon' && game.vehicles.current.kind === 'car');
  await shot('car');
  const driven = await page.evaluate(async () => {
    const v = game.vehicles.current, start = v.pos.clone(), until = performance.now() + 5000;
    game.keys.add('KeyW');
    try { while (performance.now() < until) await new Promise(requestAnimationFrame); }
    finally { game.keys.delete('KeyW'); }
    return { distance: v.pos.distanceTo(start), finite: v.pos.toArray().every(Number.isFinite), gravity: v.t.gravity, worldHidden: !game.world.group.visible };
  });
  assert(driven.finite && driven.distance > 5 && driven.worldHidden, JSON.stringify(driven));
  await shot('driving');
  assert(await page.evaluate(() => game.vehicles.choose('jet', 'ship')), 'return to landed ship');
  await page.waitForFunction(() => game.space.ship.landedOn === 'moon' && !game.space.planet);
  await shot('ship-return');
  const timing = await page.evaluate(() => {
    const f = window.spaceFrames; window.spaceFrames = null;
    return { fps: +(1000 * f.count / (performance.now() - f.start)).toFixed(1), worstFrameMs: +f.worst.toFixed(1) };
  });
  console.log(JSON.stringify({ landing, driven, ...timing, shots, pageErrors: errors }, null, 2));
  assert.equal(errors.length, 0, 'page/console errors');
} finally { await browser?.close(); }
