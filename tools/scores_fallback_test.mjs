// YR_MP_RELAY points at an old local relay. The second port must have no listener.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { startGame, RELAY_URL, GAME_URL, openMenu } from './lib/startgame.mjs';
const [out,offline] = process.argv.slice(2);
for (const url of [RELAY_URL,GAME_URL,offline]) assert.equal(new URL(url).hostname,'127.0.0.1');
const browser = await puppeteer.launch({executablePath:process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=metal']});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e=>errors.push(String(e)));
  await page.setViewport({width:1280,height:820});
  await startGame(page,{relay:RELAY_URL});
  assert(!await page.evaluate(()=>performance.getEntriesByType('resource').some(e=>/\/(scores|errorreport)\.js/.test(e.name))));
  await openMenu(page); await page.click('#settings-button');
  await page.waitForSelector('#score-settings input[type=checkbox]');
  await page.click('#score-settings input[type=checkbox]');
  await page.screenshot({path:out+'/settings.png'});
  assert.equal(await page.evaluate(()=>localStorage.getItem('yr-errors-1')),'off');
  await page.click('#settings-close');
  for (const [label,relay] of [['old',RELAY_URL],['offline',offline]]) {
    await page.evaluate(relay=>{window.YR_MP_RELAY=relay;game.challenges.openMenu(0);},relay);
    await page.click('.rm-times');
    await page.waitForFunction(()=>document.querySelector('#scores p')?.textContent.includes('not available'));
    await page.screenshot({path:out+'/'+label+'.png'});
    await page.click('#scores button');
    await page.click('.rm-start');
    await page.waitForFunction(()=>game.challenges.state==='running');
    await page.evaluate(()=>game.challenges.quit());
    console.log(label,'times unavailable, race started and quit');
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
