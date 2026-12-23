// Cold desktop start, search at spawn, travel, and a sharp edge-of-map zoom.
// YR_URL=<staged server> node tools/expansion_map_test.mjs <out> [town]
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';
import { watchErrors } from './lib/startgame.mjs';
const [out, town = 'Yamhill'] = process.argv.slice(2), errors = [];
await mkdir(out, {recursive:true});
const browser = await puppeteer.launch({channel:'chrome',headless:true,
  args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=metal']});
try {
  const page = await browser.newPage();
  watchErrors(page,town,errors);
  const bodies = new Map();
  page.on('response', r => {
    if (r.status() >= 400 && r.url().includes('/assets/')) errors.push(r.url());
    if (r.url().startsWith(process.env.YR_URL)) bodies.set(r.url(), r);
  });
  page.on('console', m => { if (/Distant terrain unavailable|GL_INVALID/.test(m.text())) errors.push(m.text()); });
  await page.setViewport({width:1440,height:900});
  await page.evaluateOnNewDocument(() => performance.setResourceTimingBufferSize(3000));
  await page.goto(process.env.YR_URL + '?nostats');
  await page.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden,{timeout:90000});
  const shot = async name => {
    await new Promise(r => setTimeout(r,1500));
    await page.screenshot({path:out+'/'+name+'.png'});
  };
  await shot('spawn');
  const startup = await page.evaluate(() => {
    const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
      .filter(e => e.name.startsWith(location.origin));
    const sum = list => list.reduce((n,e) => n+e.encodedBodySize,0);
    return {files:entries.map(e=>[e.name,e.encodedBodySize]), bytes:sum(entries), assets:sum(entries.filter(e=>e.name.includes('/assets/'))),
      large:entries.filter(e=>e.encodedBodySize>150000).map(e=>[new URL(e.name).pathname,e.encodedBodySize])};
  });
  // The no-cache server sends plain text. Simulate ordinary HTTP gzip per
  // response for a comparable download budget, retaining binary sizes.
  const { files, ...sizes } = startup;
  let gzipped = 0;
  for (const [url,size] of files) {
    const res = bodies.get(url);
    const b = res && /text|javascript|json|svg/.test(res.headers()['content-type'])
      ? await res.buffer().catch(() => null) : null;
    gzipped += b ? Math.min(size, gzipSync(b).length) : size;
  }
  console.log('Startup',sizes,'with text gzip',gzipped);
  assert(gzipped <= 3_000_000, 'start download budget');
  assert(!startup.large.some(([s]) => s.endsWith('/minimap.webp')));
  const target = await page.evaluate(t => game.minimap.towns.find(p => p.name === t),town);
  assert(target,town);
  await page.keyboard.press('Slash');
  await page.waitForSelector('.fp input',{visible:true});
  await page.keyboard.type(town);
  await page.waitForFunction(t => document.querySelector('#fp-list li')?.firstChild.textContent === t,{},town);
  await shot('search-'+town);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !game.sessionSpawn.blocked && !game.minimap.open,{timeout:90000});
  await shot('travel-'+town);
  const arrived = await page.evaluate(() => {
    const {x,z} = game.vehicles.current.pos;
    return {x,z,surface:game.world.surfaceAt(x,z)};
  });
  console.log('Travel',target,arrived);
  assert(Math.hypot(arrived.x-target.x,arrived.z-target.z)<900 && [3,4].includes(arrived.surface));
  await page.evaluate(() => {
    const m = game.minimap, {cx,cz,r} = game.world.W.rim;
    m.toggle(true);
    m.showPlace({x:cx-r+350,z:cz},1200);
  });
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(e=>e.name.endsWith('/minimap.webp')),{timeout:60000});
  await page.waitForFunction(() => game.minimap.detailStats?.cached > 0,{timeout:60000});
  await shot('edge');
  assert.deepEqual(errors,[]);
  console.log('PASS');
} finally { await browser.close(); }
