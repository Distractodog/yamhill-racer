import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { startGame, watchErrors } from './lib/startgame.mjs';
import { mkdir } from 'node:fs/promises';
const out = process.argv[2];
await mkdir(out,{recursive:true});
const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,
  args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--host-resolver-rules=MAP *.workers.dev ~NOTFOUND']});
try {
  const page = await browser.newPage(), errors=[];
  await page.setViewport({width:1280,height:800});
  watchErrors(page,'course',errors);
  await startGame(page);
  await page.evaluate(()=>game.earth.go(48.8584,2.2945,'Paris'));
  await page.waitForFunction(()=>game.earth.mode==='earth',{timeout:90000});
  await page.keyboard.press('j');
  await page.waitForSelector('dialog[open]');
  await page.screenshot({path:out+'/picker.png'});
  await page.click('dialog[open] button');
  await page.waitForFunction(()=>game.challenges.state==='running',{timeout:30000});
  await page.screenshot({path:out+'/race.png'});
  console.log(await page.evaluate(()=>game.challenges.runInfo().id));
  await page.evaluate(()=>{game.car.pos.x+=80;});
  await page.waitForFunction(()=>game.challenges.result?.dnf,{timeout:5000});
  await page.screenshot({path:out+'/dnf.png'});
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
