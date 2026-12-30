// Every page and the driving screen on phones: controls inside the screen, 44 px, not covered, text 13 px or more, the main
// button in sight without scrolling. Prints how much of the screen each page fills (panel) and how many controls need no scrolling.
//   YR_URL=http://127.0.0.1:<port>/ node tools/phone_pages_test.mjs [--only drive,settings,map,vehicles,mp,rest] [--sizes 750x330,568x320]
//     [--out <directory for pictures>] [--lock] [--notch] [--text 1.5] [--pages menu,more] [--report]
// --lock: the page stays upright and the game turns itself. --notch: 59 px at the sides, 21 px below. --report: list, never fail.
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { launch, openPhone, wait } from './lib/touchpage.mjs';
const GROUPS = 'drive,settings,map,vehicles,mp,rest';
const { values: o } = parseArgs({ options: { only: { type: 'string', default: GROUPS }, pages: { type: 'string', default: '' }, out: { type: 'string', default: '' }, text: { type: 'string', default: '1' },
  sizes: { type: 'string', default: '750x330,844x390,667x331,568x320,932x430' }, lock: { type: 'boolean', default: false }, notch: { type: 'boolean', default: false }, report: { type: 'boolean', default: false } } });
if (o.out) await mkdir(o.out, { recursive: true });
const sizes = o.sizes.split(',').map(s => s.split('x').map(Number)), errors = [], bad = [], only = o.pages.split(',').filter(Boolean);
const browser = await launch(), limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 170000);

// in the game's page: what is wrong on this page, and how full it is. roots: what belongs to it
const look = (roots, main, layers) => {
  const W = innerWidth, H = innerHeight, faults = new Set(), all = roots.flatMap(r => [...document.querySelectorAll(r)]).filter(e => e.getClientRects().length);
  if (!all.length) return { faults: [`${roots} is not shown`] };
  const shown = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > .05 && !e.closest('[inert], .lil-gui');
  const name = e => e.id || [...e.classList].slice(0, 2).join('.') || e.dataset.tap || e.dataset.hold || e.textContent.trim().slice(0, 20) || e.tagName, inside = r => r.left >= -.5 && r.top >= -.5 && r.right <= W + .5 && r.bottom <= H + .5;
  const parts = [...new Set(all.flatMap(r => [r, ...r.querySelectorAll('*')]))].filter(shown), controls = parts.filter(e => e.matches('button, select, a[href], input, textarea') && !e.disabled && !e.closest('#credits'));
  const scroller = e => { for (let up = e.parentElement; up && up !== document.body; up = up.parentElement) { const s = getComputedStyle(up); if (/auto|scroll/.test(s.overflowY) && up.scrollHeight > up.clientHeight + 1 || /auto|scroll/.test(s.overflowX) && up.scrollWidth > up.clientWidth + 1) return up; } return null; };
  const seen = e => { const r = e.getBoundingClientRect(); if (!inside(r)) return false; const s = scroller(e)?.getBoundingClientRect(); return !s || r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && r.left >= s.left - 1 && r.right <= s.right + 1; };
  const cells = new Set(), fill = r => { for (let x = Math.max(0, Math.floor(r.left / W * 60)); x < Math.min(60, r.right / W * 60); x++) for (let y = Math.max(0, Math.floor(r.top / H * 30)); y < Math.min(30, r.bottom / H * 30); y++) cells.add(x * 100 + y); };
  for (const e of all) fill(e.matches('#touch-controls') ? { left: 0, right: 0, top: 0, bottom: 0 } : e.getBoundingClientRect());
  if (all.some(e => e.matches('#touch-controls'))) for (const e of parts) if (e.matches('button, .tc-pad')) fill(e.getBoundingClientRect());
  let inSight = 0; for (const e of controls) if (seen(e)) inSight++;
  if (main) for (const m of main.split(', ')) { const e = document.querySelector(m); if (!e || !shown(e) || !seen(e)) faults.add(`${m} is not in sight`); }
  for (const e of controls) {
    const s = scroller(e), was = s && [s.scrollTop, s.scrollLeft]; if (s && !seen(e)) e.scrollIntoView({ block: 'center', inline: 'nearest' });
    const own = e.getBoundingClientRect(), r = e.closest('label')?.getBoundingClientRect() || own, box = { width: Math.max(own.width, r.width), height: Math.max(own.height, r.height) };
    if (!inside(own) && !(s && own.height > s.clientHeight)) faults.add(`${name(e)} is off the screen (${[own.left, own.top, own.right, own.bottom].map(Math.round)})`);
    else for (const [fx, fy] of [[.5, .5], [.15, .5], [.85, .5]]) { const at = document.elementFromPoint(own.left + own.width * fx, own.top + own.height * fy);
      if (at && !e.contains(at) && !e.closest('label')?.contains(at)) { faults.add(`${name(e)} is covered by ${name(at)}`); break; } }
    if (Math.min(box.width, box.height) < 43.5) faults.add(`${name(e)} is small: ${Math.round(box.width)}x${Math.round(box.height)}`);
    if (s) [s.scrollTop, s.scrollLeft] = was;
  }
  for (const e of parts) {
    if (e.closest('[aria-hidden="true"], #earth-credits, .pp-credits') || ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue;
    const size = parseFloat(getComputedStyle(e).fontSize); if (size && size < 12.95) faults.add(`text ${name(e)} is ${size}px`);
    const s = scroller(e), r = e.getBoundingClientRect(); if (!s && !inside(r)) faults.add(`text ${name(e)} is off the screen`);
    if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'hidden' && !e.matches('input')) faults.add(`text ${name(e)} is cut: ${e.textContent.trim().slice(0, 30)}`);
    // cut by a box that does not scroll
    for (let up = e.parentElement; up && up !== document.body && up !== s; up = up.parentElement) { const c = getComputedStyle(up), u = up.getBoundingClientRect(); if (c.overflowY === 'hidden' && r.bottom > u.bottom + 2 && r.height) { faults.add(`text ${name(e)} is cut by ${name(up)}`); break; } }
  }
  // things over the game must not lie on each other
  if (all.length > 1 && !layers) for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) { if (a.contains(b) || b.contains(a)) continue;
    const list = e => (e.matches('#touch-controls') ? [...e.querySelectorAll('button, .tc-pad, .tc-tray')].filter(shown) : [e]);
    for (const x of list(a)) for (const y of list(b)) { const r = x.getBoundingClientRect(), q = y.getBoundingClientRect(); if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1) faults.add(`${name(x)} and ${name(y)} overlap`); } }
  return { faults: [...faults], fill: Math.round(cells.size / 18), inSight, controls: controls.length };
};

const js = (p, code) => p.evaluate(code), click = id => `document.querySelector('${id}').click()`;
const HUD = ['#touch-controls', '#menu-button', '#hud', '#minimap', '#veh-msg:not(:empty)', '#first-drive', '#pin-hud', '#ch-hud', '#ch-count', '#touch-hint', '#replay-offer', '.weapons-corner', '#mp-requests', '#mp-chat-lines', '#earth-label'];
const type = (kind, t, air) => async p => { await js(p, `game.vehicles.setType('${kind}','${t}'); game.vehicles.switchTo('${kind}', { place: false })`); await wait(1100);
  if (air) { await js(p, `{ const v = game.vehicles.current; v.placeInAir(v.pos.x, v.pos.y + 260, v.pos.z, 1.2, 420) }`); await wait(300); } };
const menu = (...ids) => async p => { await js(p, [`document.getElementById('menu-button').click()`, ...ids.map(i => click('#' + i))].join(';')); await wait(250); };
const closeSettings = p => js(p, click('#settings-close'));
const tab = id => [`settings-${id}`, 'settings', { root: ['#settings-panel'], main: '#settings-close, #group-world, #group-more', open: async p => { await menu('settings-button')(p); await js(p, click('#group-' + id)); await wait(150); }, close: closeSettings }];
const help = id => [`help-${id}`, 'settings', { root: ['#settings-panel'], main: '#settings-close', open: async p => { await menu('help-button')(p); await js(p, click('#help-tab-' + id)); }, close: closeSettings }];
const PAGES = [
  ['car', 'drive', { root: HUD }],
  ['more', 'drive', { root: ['.tc-tray', '.tc-pad', '#menu-button', '#hud', '.tc-top'], open: async p => { await p.tapOn('[data-tap="more"]'); }, close: p => p.tapOn('[data-tap="more"]') }],
  ['tip', 'drive', { root: HUD, open: p => js(p, `game.firstDrive.start()`), close: p => js(p, `game.firstDrive.stop()`) }],
  ['pin', 'drive', { root: HUD, open: p => js(p, `game.vehicles.current.say?.('Still loading the ground here…', 999); game.minimap.setPin({ x: game.car.pos.x + 900, z: game.car.pos.z + 300 })`), close: p => js(p, `game.vehicles.current.say?.('', 0); game.minimap.setPin?.(null)`) }],
  ['menu', 'drive', { root: ['#menu-panel'], main: '#menu-button, #mp-button, #vehicles-button, #races-button, #photos-button, #settings-button, #help-button', open: menu(), close: p => js(p, click('#menu-button')) }],
  ['menu-photos', 'drive', { root: ['#menu-panel'], main: '#menu-button, #photos-back, #photo-button, #replay-button, #share-button', open: menu('photos-button'), close: p => js(p, click('#menu-button')) }],
  ['dirt', 'drive', { root: HUD, open: type('bike', 'dirt') }], ['tank', 'drive', { root: HUD, open: type('car', 'tank') }],
  ['fighter', 'drive', { root: HUD, open: type('jet', 'fighter', true) }], ['heli', 'drive', { root: HUD, open: type('jet', 'heli', true) }],
  ['more-plane', 'drive', { root: ['.tc-tray', '.tc-pad', '#hud'], open: async p => { await type('jet', 'fighter', true)(p); await p.tapOn('[data-tap="more"]'); }, close: p => p.tapOn('[data-tap="more"]') }],
  ['arrows-plane', 'drive', { root: ['#touch-controls', '#menu-button', '#hud', '#minimap'], open: p => js(p, `game.touch.part.setLayout('b', false)`), close: p => js(p, `game.touch.part.setLayout('a', false)`) }],
  ['arrows-car', 'drive', { root: HUD, open: async p => { await type('car', 'race')(p); await js(p, `game.touch.part.setLayout('b', false)`); }, close: p => js(p, `game.touch.part.setLayout('a', false)`) }],
  ...['world', 'sound', 'graphics', 'driving', 'more'].map(tab), ...['driving', 'flying', 'races', 'multiplayer'].map(help),
  ['controls', 'settings', { root: ['#settings-panel'], main: '#settings-close, #settings-back', open: async p => { await menu('settings-button')(p); await js(p, click('#group-driving') + ';' + click('#settings-controls')); await wait(900); }, close: closeSettings }],
  ['map', 'map', { root: ['#fullmap'], main: '[data-z="close"], .fm-find-open', open: p => js(p, `game.minimap.toggle(true)`), wait: 500, close: p => js(p, `game.minimap.toggle(false)`) }],
  ['map-find', 'map', { root: ['#fullmap .fp'], main: '.fp-go, .fp-close', open: async p => { await js(p, `game.minimap.toggle(true); document.querySelector('.fm-find-open').click()`); await wait(800); }, close: p => js(p, `game.minimap.toggle(false)`) }],
  ['map-earth', 'map', { root: ['#fullmap'], open: async p => { await js(p, `document.querySelector('#wider-earth:not(:checked)')?.click(); game.minimap.toggle(true); [...document.querySelectorAll('.fm-tabs button')].find(b => b.textContent === 'Earth').click()`); await wait(1500); }, close: p => js(p, `game.minimap.toggle(false); document.querySelector('#wider-earth:checked')?.click()`) }],
  ['vehicles', 'vehicles', { root: ['#veh-menu'], main: '.vp-close, .vp-garage', open: async p => { await menu('vehicles-button')(p); await wait(1500); }, close: p => js(p, `game.vehicles.close()`) }],
  ['vehicles-planes', 'vehicles', { root: ['#veh-menu'], main: '.vp-close, .vp-garage', open: async p => { await js(p, `game.vehicles.setType('jet', 'prop'); game.vehicles.switchTo('jet', { place: false })`); await wait(500); await menu('vehicles-button')(p); await wait(1200); }, close: p => js(p, `game.vehicles.close(); game.vehicles.switchTo('car', { place: false })`) }],
  ['garage', 'vehicles', { root: ['#cosmetic-garage'], main: '.garage-close', open: async p => { await js(p, `game.garage.show()`); await wait(1200); }, close: p => js(p, `game.garage.close()`) }],
  ['races', 'vehicles', { root: ['#ch-menu'], main: '.rm-start, .rm-close', open: async p => { await menu('races-button')(p); await wait(700); }, close: p => js(p, `game.challenges.closeMenu()`) }],
  ['times', 'vehicles', { root: ['dialog[open]'], open: async p => { await menu('races-button')(p); await js(p, click('.rm-times')); await wait(900); }, close: p => js(p, `document.querySelector('dialog[open]')?.close(); game.challenges.closeMenu()`) }],
  ['race', 'vehicles', { root: HUD, open: async p => { await js(p, `game.challenges.start(0)`); await p.waitForFunction(() => game.challenges.state === 'running', { timeout: 60000 }); } }],
  ['race-more', 'vehicles', { root: ['.tc-tray', '.tc-pad', '#hud'], open: p => p.tapOn('[data-tap="more"]'), close: p => p.tapOn('[data-tap="more"]') }],
  ['result', 'vehicles', { root: ['#ch-done'], main: '#ch-done .ch-actions button', open: async p => { await finish(p); await wait(900); }, close: p => js(p, `document.querySelector('#ch-done [data-action="roam"]').click()`) }],
  ['mp', 'mp', { root: ['#mp-panel'], main: '#mp-close, #mp-name, #mp-host', open: async p => { await menu('mp-button')(p); await wait(1200); await js(p, `document.getElementById('mp-games').innerHTML = ['Ann', 'Bartholomew the 3', 'Cas'].map(n => '<li><span>' + n + ' · 2 / 8</span><button class="menu-button">Ask to join</button></li>').join('')`); }, close: p => js(p, click('#mp-close')) }],
  ['mp-game', 'mp', { root: ['#mp-panel'], main: '#mp-close', open: async p => { await menu('mp-button')(p); await wait(500); await js(p, `{ const s = (i, h) => { document.getElementById(i).hidden = h; }; s('mp-connect', true); s('mp-game', false); s('mp-name-hint', true); document.getElementById('mp-players').innerHTML = ['Ann (host)', 'Bartholomew the 3', 'Cas'].map(n => '<li><span>' + n + '</span><button class="menu-button">Travel</button></li>').join('') }`); }, close: p => js(p, `document.getElementById('mp-connect').hidden = false; document.getElementById('mp-game').hidden = true; document.getElementById('mp-close').click()`) }],
  ['request', 'mp', { root: HUD, open: p => js(p, `{ const r = document.getElementById('mp-requests'); document.body.append(r); r.hidden = false; r.innerHTML = '<div><p>Bartholomew the 3 wants to join</p><button class="menu-button">Accept</button><button class="menu-button">Decline</button></div>'; const c = document.getElementById('mp-chat'); if (c) { c.hidden = false; document.getElementById('mp-chat-lines').innerHTML = '<div><span class="mp-chat-name">Ann</span> hello there</div><div><span class="mp-chat-name">Cas</span> race to the bridge?</div>'; } }`), close: p => js(p, `document.getElementById('mp-requests').replaceChildren(); document.getElementById('mp-requests').hidden = true; { const c = document.getElementById('mp-chat'); if (c) c.hidden = true; }`) }],
  ['quick-chat', 'mp', { root: ['#mp-quick'], open: p => js(p, `{ const q = document.getElementById('mp-quick'); if (q) q.hidden = false; }`), close: p => js(p, `{ const q = document.getElementById('mp-quick'); if (q) q.hidden = true; }`) }],
  ['photo', 'rest', { root: ['#photo-mode', '#touch-controls'], main: '.photo-save, .photo-done', open: async p => { await menu('photos-button', 'photo-button')(p); await wait(1200); }, close: async p => { await js(p, `game.closeStage(true)`); await wait(1500); } }],
  ['replay', 'rest', { root: ['#replay-view'], main: '.replay-play, .replay-done', open: async p => { await menu('photos-button', 'replay-button')(p); await wait(1200); }, close: async p => { await js(p, `game.closeStage(true)`); await wait(600); } }],
  ['share', 'rest', { root: ['#share-panel'], open: async p => { await menu('photos-button', 'share-button')(p); await wait(700); }, close: p => js(p, click('#share-panel header button')) }],
  ['backup', 'rest', { root: ['#backup-panel'], open: openBackup, close: p => js(p, `document.querySelector('#backup-panel .backup-cancel')?.click()`) }],
  ['radio', 'rest', { root: [...HUD, '[role="status"][style*="top: 14%"]'], open: async p => { await p.tapOn('[data-tap="more"]'); await p.tapOn('[data-tap="radio"]'); await wait(300); } }],
  ['card', 'rest', { root: ['#touch-card'], main: '#touch-card button', open: p => js(p, `{ const c = document.getElementById('touch-card'); c.innerHTML = '<p>The phone needed the memory. Start again from where you were.</p><button>Start again</button>'; c.hidden = false; }`), close: p => js(p, `document.getElementById('touch-card').hidden = true`) }],
];
// a race run through its gates without driving
async function finish(p) {
  await p.evaluate(async () => { const c = game.challenges, v = game.car, frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    for (let i = 0; i < 300 && c.state === 'running'; i++) { const { gates, next } = c.runInfo(), g = gates[next], a = gates[next - 1] || c.list[0].start, l = Math.hypot(g.x - a.x, g.z - a.z) || 1;
      const yaw = g.yaw ?? Math.atan2(g.x - a.x, g.z - a.z); for (const d of [-6, 6]) { v.pos.set(g.x + Math.sin(yaw) * d, game.world.heightAt(g.x, g.z) + 1, g.z + Math.cos(yaw) * d); v.vel.set(0, 0, 0); v.savePrev?.(); await frame(); } void l; } });
}
// a backup of this very browser, chosen as a file
async function openBackup(p) {
  await p.evaluate(async () => { const [{ createBackupPanel }, { makeBackup }] = await Promise.all([import('./src/backuppanel.js'), import('./src/backup.js')]);
    const settings = { openExternal(panel) { window.testBackup = panel; }, close() { window.testBackup.hidden = true; } };
    await createBackupPanel({ settings, ranges: {} }).load(new File([makeBackup(localStorage).text], 'backup.json')); });
}

const swap = ([w, h]) => o.lock && w > h && h < 600;
async function view(p, size) {
  const s = swap(size), [w, h] = s ? [size[1], size[0]] : size;
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true, isLandscape: w > h });
  await p.outer.evaluate(on => { if (window.yrView) yrView.sideways = on; }, s); await wait(140);
  if (o.notch) await js(p, `for (const [k, v] of [['--sl', '59px'], ['--sr', '59px'], ['--sb', '21px']]) document.documentElement.style.setProperty(k, innerWidth > innerHeight ? v : k === '--sb' ? '34px' : '0px'); document.documentElement.style.setProperty('--st', innerWidth > innerHeight ? '0px' : '59px')`);
}
async function judge(p, name, spec) {
  for (const size of sizes) {
    await view(p, size); await wait(spec.wait || 60);
    const r = await p.evaluate(look, spec.root, spec.main, !!spec.layers), label = `${size.join('x')} ${name}`;
    if (o.out) await p.screenshot({ path: `${o.out}/${size.join('x')}-${name}.jpg`, type: 'jpeg', quality: 85 });
    console.log(r.faults.length ? 'BAD ' : 'ok  ', label, `fills ${r.fill}%`, `${r.inSight}/${r.controls} in sight`, r.faults.join(' | ')); bad.push(...r.faults);
  }
}
try {
  const storage = { 'yr-first-drive-1': '1', 'yr-units': 'metric' }, [first] = sizes;
  const p = await openPhone(browser, { width: first[0], height: first[1], scale: 1, errors, storage });
  if (+o.text > 1) await js(p, `document.body.classList.add('big-text'); document.body.style.setProperty('--text', ${+o.text})`);
  const wanted = (name, group) => o.only.split(',').includes(group) && (!only.length || only.includes(name));
  if (wanted('start', 'map')) { await judge(p, 'start', { layers: true, root: ['#start-screen', '#fullmap'], main: '#start-drive, .start-map, .fm-find-open', wait: 300 });
    await js(p, click('.fm-find-open')); await wait(900); await judge(p, 'start-find', { root: ['#fullmap .fp'], main: '.fp-go, .fp-close', wait: 200 }); await js(p, click('.fp-close')); }
  await js(p, click('#start-drive')); await p.waitForFunction(() => !game.sessionSpawn.blocked && !game.respawnHold.blocked && game.world.pendingTiles() === 0, { timeout: 60000 }); await wait(400);
  await js(p, `game.atmosphere.set({ cycle: false, weather: 'clear' }, false); game.atmosphere.setPreset('midday', false)`);
  for (const [name, group, spec] of PAGES) {
    if (!wanted(name, group)) continue;
    try { await view(p, first); await spec.open?.(p); await judge(p, name, spec); await view(p, first); await spec.close?.(p); await wait(120); } catch (e) { console.log('FAIL', name, e.message.slice(0, 300)); bad.push(name); }
  }
} catch (e) { console.log('FAIL', e.message); bad.push(e.message); } finally { clearTimeout(limit); await Promise.race([browser.close().catch(() => {}), wait(5000)]); browser.process()?.kill('SIGKILL'); }
console.log(`${o.lock ? 'upright page: ' : ''}${bad.length} faults, ${errors.length} page errors`, errors.slice(0, 3).join(' | ')); process.exit(!o.report && (bad.length || errors.length) ? 1 : 0);
