// The touch controls: steering on the left, pedals and the vehicle's own buttons on the right, camera / reset / more under
// the Menu button. Three ways to steer: a thumb pad (a), arrow buttons (b), tilting the phone (c); ?touch=a|b|c, or
// Settings → Driving. Held buttons go into keys.js touchHeld (read like held keys), the pad and the tilt give readInput
// part-way values like a controller's stick, and a tap is sent as its action. Loaded by touchmode.js on the first touch.
import { setTouchNames, touchHeld } from './keys.js';
import { isTank } from './tankgun.js';
import { createTilt, sideOf } from './touchtilt.js';
import { editingInput } from './chatkeys.js';
import { host, view } from './phoneview.js';
const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./touch.css', import.meta.url).href;
const phone = css.cloneNode(); phone.href = new URL('./phone.css', import.meta.url).href; phone.media = '(max-height: 520px), (max-width: 520px)';
const STORE = 'yr-touch-1', LAYOUTS = { a: 'Thumb pad', b: 'Arrow buttons', c: 'Tilt the phone' };
const REACH = 58, DEAD = 5;               // px from the middle of the pad to full, and to anything at all
const ARMED = { fighter: 'Missile', stealth: 'Missile', heli: 'Rocket' };
const clamp = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v));
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  camera: svg('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.4"/>'),
  reset: svg('<path d="M5 12a7 7 0 1 0 2.2-5.1M4.6 4v4h4"/>'),
  flip: svg('<rect x="8" y="6.5" width="8" height="11" rx="1.6"/><path d="M4 9.5A9 9 0 0 1 19 6M20 14.5A9 9 0 0 1 5 18M19.4 2.6V6.2H15.8M4.6 21.4v-3.6h3.6"/>'),
  more: svg('<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>'),
  left: svg('<path d="M15 5l-7 7 7 7"/>'), right: svg('<path d="M9 5l7 7-7 7"/>'),
  up: svg('<path d="M5 15l7-7 7 7"/>'), down: svg('<path d="M5 9l7 7 7-7"/>'),
  turnLeft: svg('<path d="M18 19v-6a4 4 0 0 0-4-4H5M9 5L5 9l4 4"/>'), turnRight: svg('<path d="M6 19v-6a4 4 0 0 1 4-4h9M15 5l4 4-4 4"/>'),
};
const hold = (actions, label, face = label, look = '') => ({ actions, label, face, look });

// env: canvas · camera(): mouselook · vehicle() · stage(): photo mode or the replay · settings · mp · playing(): nothing open over
// the game · racing() · starting(): a race
// is loading or counts down · act(action, code): a press of that action's key · audio()
export function createTouch(env) {
  document.head.append(css, phone);
  // the home screen's icon and name: only a touch device asks for them
  host.document.head.insertAdjacentHTML('beforeend', '<link rel="manifest" href="./app/manifest.webmanifest"><link rel="apple-touch-icon" href="./app/icon-180.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Yamhill Racer"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="theme-color" content="#122b26">');
  const root = document.createElement('div');
  root.id = 'touch-controls'; root.hidden = true;
  root.innerHTML = `<div class="tc-zone"><div class="tc-pad"><i></i></div></div><div class="tc-left"></div><div class="tc-right"></div>
    <div class="tc-top"><button type="button" data-tap="camera" aria-label="Change camera">${ICON.camera}</button><button type="button" data-tap="reset" aria-label="Back to a safe spot">${ICON.reset}</button><button type="button" data-tap="more" aria-label="More" aria-expanded="false">${ICON.more}</button></div>
    <button type="button" class="tc-flip" data-tap="flip" aria-label="Turn the picture the other way round">${ICON.flip}</button><div class="tc-tray" hidden></div>`;
  const hint = document.createElement('p');
  hint.id = 'touch-hint'; hint.hidden = true; hint.setAttribute('role', 'status');
  hint.innerHTML = `Hold your phone sideways. Upside down? Tap ${ICON.flip}`;
  const card = document.createElement('div');
  card.id = 'touch-card'; card.hidden = true; card.setAttribute('role', 'dialog');
  document.body.append(root, hint, card);
  const $ = c => root.querySelector(c), zone = $('.tc-zone'), pad = $('.tc-pad'), knob = pad.firstElementChild, left = $('.tc-left'), right = $('.tc-right'), tray = $('.tc-tray'), more = $('[data-tap="more"]');

  // ---- which way to steer
  let storage = null; try { storage = localStorage; } catch {}
  let layout = new URLSearchParams(location.search).get('touch');
  if (!Object.hasOwn(LAYOUTS, layout || '')) try { layout = storage?.getItem(STORE); } catch {}
  if (!Object.hasOwn(LAYOUTS, layout || '')) layout = 'a';
  const tilt = createTilt(globalThis, () => (view?.turned ? 90 * view.side : 0));
  let tiltAsked = false;
  function setLayout(next, save = true) {
    layout = next; tiltAsked = false; built = ''; choice.value = next;
    if (save) try { storage?.setItem(STORE, next); } catch {}
    if (shown) setTouchNames(names());
  }
  const row = document.createElement('div'); row.className = 'set-row touch-only';
  row.innerHTML = `<label for="touch-layout">Touch steering</label><select id="touch-layout">${Object.entries(LAYOUTS).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select>`;
  document.getElementById('units-select').closest('.set-row').after(row);
  const choice = row.querySelector('select'); choice.value = layout;
  choice.addEventListener('change', () => setLayout(choice.value));
  // Tilt needs the player's yes on iPhones, and a sensor
  function askTilt() {
    if (layout !== 'c' || tilt.on || tiltAsked) return;
    tiltAsked = true;
    // (a new listener gets the first reading at once, a second one only when the phone moves)
    const begin = () => { removeEventListener('deviceorientation', feel); return tilt.start(); }, started = () => begin().then(ok => { feelSide(); if (!ok) { setLayout('a', false); say('This device does not report how it is tilted. Steer with the thumb pad.', [['OK', () => {}]]); } else built = ''; });
    if (tilt.needsAsking) say('Steer by tilting your phone like a steering wheel.', [['Use tilt', started], ['Use the thumb pad', () => setLayout('a')]]);
    else started();
  }
  function say(text, choices) {
    card.replaceChildren(Object.assign(document.createElement('p'), { textContent: text }), ...choices.map(([label, fn]) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
      b.addEventListener('click', () => { card.hidden = true; fn(); }); return b;
    }));
    card.hidden = false; letGo();
  }

  // ---- what help and the prompts call the controls
  function names() {
    const steer = { a: 'the left thumb pad', b: 'the arrow buttons', c: 'tilting the phone' }[layout];
    const way = { a: ['Pad up', 'Pad down', 'Pad left', 'Pad right'], b: ['Up arrow', 'Down arrow', 'Left arrow', 'Right arrow'], c: ['Tilt away', 'Tilt toward you', 'Tilt left', 'Tilt right'] }[layout];
    return { throttle: 'Gas', brake: 'Brake', steerLeft: steer, steerRight: steer, handbrake: 'Drift', lean: 'Wheelie', glider: 'Glider',
      turretLeft: 'Drag sideways', turretRight: 'Drag sideways', gunUp: 'Drag up or down', gunDown: 'Drag up or down',
      vehicles: 'Menu → Vehicles', reset: '↺', upright: '⋯ → Flip upright', home: '⋯ → Go to start', camera: 'the camera button', lights: '⋯ → Lights', radio: '⋯ → Radio',
      settings: 'Menu → Settings', map: 'Small map', search: 'Find a place',
      powerUp: 'Power up', powerDown: 'Power down', noseDown: way[0], noseUp: way[1], rollLeft: way[2], rollRight: way[3], rudderLeft: 'Turn left', rudderRight: 'Turn right',
      airBrake: 'Brakes', flapsDown: '⋯ → Flaps down', flapsUp: '⋯ → Flaps up', autoland: 'Land', cannon: 'Fire', missile: 'Missile', flares: 'Flares',
      races: 'Menu → Races', raceStart: 'Start', raceRestart: '⋯ → Restart race', raceCheckpoint: '↺', raceLeave: '⋯ → Leave race', raceRetry: 'Race again', raceNext: 'Next race',
      quickChat: '⋯ → Quick chat', chat: '⋯ → Write a message', chatSend: 'Enter', photo: 'Menu → Photos → Photo mode', replay: 'Menu → Photos → Replay',
      photoTake: 'Save photo', flyForward: 'Left pad', flyLeft: 'Left pad', flyBack: 'Left pad', flyRight: 'Left pad', flyUp: 'Up', flyDown: 'Down' };
  }
  const help = document.createElement('div'); help.className = 'touch-only touch-help';
  help.innerHTML = '<h3>Touch</h3><p>Steering is under your left thumb, the pedals under your right. Slide between Gas and Drift, or press both at their edge. Drag on the view to look around. Tap the small map to open the big one; pinch it to zoom.</p><p>Choose a thumb pad, arrow buttons or tilting in <strong>Settings → Driving</strong>.</p>' +
    (host.document.fullscreenEnabled || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches ? '' : '<p>For the whole screen, add the game to your home screen from the browser’s Share menu and open it there.</p>');
  document.querySelector('#help-driving .help-actions').after(help);
  // Sentences that speak of keys and clicks. The words they had come back with the keyboard
  const words = [['.rl-cancel', 'Cancel'], ['.start-map', 'Or tap any place on the map to start there.'], ['#start-welcome p:last-child', 'Go by car, dirt bike or plane. Explore, or pick a race. Short tips help you as you drive.']]
    .map(([where, text]) => { const el = document.querySelector(where); return el && { el, text, before: el.textContent }; }).filter(Boolean);

  // ---- the buttons for the vehicle and moment
  let built = '', kind = '', stick = null, shown = false, live = false;
  const wordFor = v => (isTank(v) ? 'tank' : v.kind === 'jet' ? (v.type === 'heli' || v.mesh?.userData.mainRotor ? 'heli' : 'plane') : v.glide?.active ? 'glide' : v.kind);
  function build(v, photo) {
    letGo(); closeTray();
    const free = !env.racing(), arms = free && (!env.mp.inGame || env.mp.weaponsEnabled), rows = [], L = layout === 'c' && !tilt.on ? 'a' : layout;
    const glider = free && v.glide && !isTank(v) ? [hold('tap:glider', 'Glider')] : [];
    kind = photo ? 'photo' : wordFor(v);
    const flying = kind === 'plane' || kind === 'heli', yaw = [hold('rudderLeft', 'Turn left', ICON.turnLeft), hold('rudderRight', 'Turn right', ICON.turnRight)];
    if (photo) rows.push([hold('flyDown', 'Down', ICON.down, 'big'), hold('flyUp', 'Up', ICON.up, 'big')]);
    else if (flying) {
      rows.push([hold('powerDown', 'Power down', 'Power<br>down', 'big'), hold('powerUp', 'Power up', 'Power<br>up', 'big gas')]);
      rows.push(kind === 'plane' ? [...yaw, hold('airBrake', 'Brakes')] : yaw);
      if (arms && ARMED[v.type]) rows.push([...(v.type === 'heli' ? [] : [hold('flares', 'Flares')]), hold('missile', ARMED[v.type]), hold('cannon', 'Fire', 'Fire', 'fire')]);
    } else if (kind === 'glide') {
      rows.push([hold('brake', 'Nose up', 'Nose<br>up', 'big'), hold('throttle', 'Nose down', 'Nose<br>down', 'big')]); rows.push(glider);
    } else {
      rows.push([hold('brake', 'Brake', 'Brake', 'big'), hold('throttle', 'Gas', 'Gas', 'big gas')]);
      if (kind === 'tank') rows.push(arms ? [hold('cannon', 'Fire', 'Fire', 'fire')] : []);
      else rows.push([...glider, ...(kind === 'bike' && !v.typePhysics?.noWheelie ? [hold('lean', 'Wheelie', 'Wheelie', 'with')] : []), hold('handbrake', kind === 'bike' ? 'Slide' : 'Drift', kind === 'bike' ? 'Slide' : 'Drift', 'with')]);
    }
    const button = b => (b.actions.startsWith('tap:') ? `<button type="button" data-tap="${b.actions.slice(4)}" aria-label="${b.label}">${b.face}</button>`
      : `<button type="button" data-hold="${b.actions}" class="${b.look}" aria-label="${b.label}">${b.face}</button>`);
    // two-way pad: planes, the glider and the photo camera; cars and bikes only steer
    const both = flying || kind === 'glide' || photo;
    let lefts = [];
    if (L === 'c' && !photo) {                                     // the left thumb is free: it gets the brake (or a plane's turning)
      lefts = flying ? rows.splice(1, 1)[0] : [rows[0].shift()];
      lefts = [hold('tap:straight', 'This is straight', 'Set<br>straight'), ...lefts];
    }
    right.innerHTML = rows.filter(r => r.length).map(r => `<div>${r.map(button).join('')}</div>`).reverse().join('');
    left.className = 'tc-left' + (L === 'b' && !photo ? (both ? ' cross' : ' arrows') : '');
    left.innerHTML = L === 'b' && !photo ? [...(both ? [hold('up', 'Up', ICON.up, 'u')] : []), hold('left', 'Left', ICON.left, 'l'), hold('right', 'Right', ICON.right, 'r'), ...(both ? [hold('down', 'Down', ICON.down, 'd')] : [])].map(button).join('') : lefts.map(button).join('');
    zone.hidden = !(L === 'a' || photo); pad.classList.toggle('two', both);
    root.classList.toggle('photo', photo); $('.tc-top').hidden = photo;
    if (layout === 'c') tilt.straight();
    rects = null;
  }
  // the arrow buttons mean what the vehicle does with them
  const WAYS = { left: { car: ['steerLeft'], plane: ['rollLeft'], ground: ['rudderLeft'] }, right: { car: ['steerRight'], plane: ['rollRight'], ground: ['rudderRight'] },
    up: { car: ['throttle'], plane: ['noseDown'], ground: ['noseDown'] }, down: { car: ['brake'], plane: ['noseUp'], ground: ['noseUp'] } };

  // ---- fingers
  const fingers = new Map();               // pointer id → { on: 'pad' | 'hold' | 'tap' | 'look', x0, y0, x, y, el }
  let rects = null;
  const holds = () => rects ??= [...root.querySelectorAll('[data-hold]')].map(el => ({ el, r: el.getBoundingClientRect() }));
  const off = (r, f) => Math.hypot(Math.max(r.left - f.x, 0, f.x - r.right), Math.max(r.top - f.y, 0, f.y - r.bottom));
  const now = new Set();
  function gather() {
    now.clear();
    for (const h of holds()) h.next = false;
    for (const f of fingers.values()) if (f.on === 'hold') {
      let best = null, near = 26;
      for (const h of holds()) { h.d = off(h.r, f); if (h.d < near) { near = h.d; best = h; } }
      if (!best) continue;
      best.next = true;
      // at the edge between the gas and a button used with it, one thumb presses both
      for (const h of holds()) if (h !== best && h.d < 12 && (h.el.matches('.with') && best.el.matches('.gas') || h.el.matches('.gas') && best.el.matches('.with'))) h.next = true;
    }
    const v = env.vehicle(), group = kind === 'plane' && v.mode !== 'air' ? 'ground' : kind === 'plane' || kind === 'heli' ? 'plane' : 'car';
    for (const h of holds()) {
      if (h.next !== !!h.was) { h.was = h.next; h.el.classList.toggle('on', h.next); }
      if (h.next) { const id = h.el.dataset.hold; if (WAYS[id]) for (const a of WAYS[id][group]) now.add(a); else now.add(id); }
    }
    if (kind === 'photo' && stick) { if (stick.x < -.3) now.add('flyLeft'); if (stick.x > .3) now.add('flyRight'); if (stick.y < -.3) now.add('flyForward'); if (stick.y > .3) now.add('flyBack'); }
    // the tank: a finger dragged on the view aims the gun, as long as it is held away from where it landed
    if (kind === 'tank') for (const f of fingers.values()) if (f.on === 'look') {
      const x = f.x - f.x0, y = f.y - f.y0;
      if (Math.abs(x) > 18) now.add(x < 0 ? 'turretLeft' : 'turretRight');
      if (Math.abs(y) > 18) now.add(y < 0 ? 'gunUp' : 'gunDown');
    }
    touchHeld.clear(); for (const a of now) touchHeld.add(a);
  }
  function movePad(f) {
    if (!f) { stick = null; pad.classList.remove('on'); pad.style.transform = knob.style.transform = ''; return; }
    const two = pad.classList.contains('two'), dx = f.x - f.x0, dy = two ? f.y - f.y0 : 0, far = Math.hypot(dx, dy), k = far > REACH ? REACH / far : 1;
    const part = d => (Math.abs(d) < DEAD ? 0 : clamp((d - Math.sign(d) * DEAD) / (REACH - DEAD)));
    stick = { x: part(dx), y: part(dy) };
    pad.classList.add('on'); knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
  }
  root.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    e.preventDefault();
    const tap = e.target.closest('[data-tap]'), f = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, el: tap };
    if (tap) { f.on = 'tap'; tap.classList.add('on'); }
    else if (e.target.closest('[data-hold]')) f.on = 'hold';
    else if (e.target.closest('.tc-zone') && !stick) {
      f.on = 'pad';
      // the pad comes to the thumb, as far as the screen's edge lets it
      pad.style.transform = ''; const r = pad.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      pad.style.transform = `translate(${Math.max(e.clientX, r.width / 2 + 4) - cx}px,${Math.min(e.clientY, innerHeight - r.height / 2 - 4) - cy}px)`;
      movePad(f);
    } else return;
    fingers.set(e.pointerId, f); gather();
  });
  // the view itself: a drag looks around. Nothing else may take that finger (a mouse button there fires the guns)
  env.canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || env.stage()) return;
    e.stopImmediatePropagation(); closeTray();
    if (!live || env.camera().blocked() || [...fingers.values()].some(f => f.on === 'look')) return;
    fingers.set(e.pointerId, { on: 'look', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
    if (kind !== 'tank') env.camera().grab('finger');
  }, true);
  addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId); if (!f) return;
    if (f.on === 'look' && kind !== 'tank') env.camera().turn((e.clientX - f.x) * 1.5, (e.clientY - f.y) * 1.5);
    f.x = e.clientX; f.y = e.clientY;
    if (f.on === 'pad') movePad(f);
    if (f.on !== 'tap') gather();
  }, { passive: true });
  function lift(e) {
    const f = fingers.get(e.pointerId); if (!f) return;
    fingers.delete(e.pointerId);
    if (f.on === 'pad') movePad(null);
    if (f.on === 'look') env.camera().grab(null);
    if (f.on === 'tap') { f.el.classList.remove('on'); if (e.type === 'pointerup' && off(f.el.getBoundingClientRect(), { x: e.clientX, y: e.clientY }) < 14) tapped(f.el.dataset.tap); }
    gather();
  }
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  function letGo() {
    for (const f of fingers.values()) f.el?.classList.remove('on');
    fingers.clear(); movePad(null); env.camera().grab(null); touchHeld.clear();
    if (rects) for (const h of rects) if (h.was) { h.was = false; h.el.classList.remove('on'); }
  }
  // no click after a tap (it could land on what the tap opened), no long-press menu, no page zoom
  root.addEventListener('touchend', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  for (const type of ['contextmenu', 'selectstart']) document.addEventListener(type, e => { if (shown && !e.target.closest?.('input, textarea')) e.preventDefault(); });
  for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, e => { if (shown) e.preventDefault(); }, { passive: false });
  document.addEventListener('dblclick', e => { if (shown) e.preventDefault(); });

  // ---- taps
  const page = host.document, canFull = page.fullscreenEnabled;
  const full = () => (page.fullscreenElement ? page.exitFullscreen() : page.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape'))).catch(() => {});
  const SELF = {
    more: () => (tray.hidden ? openTray() : closeTray()), full, straight: () => tilt.straight(), flip: () => { chosen = true; view.side = -view.side; },
    flapsDown: () => env.vehicle().stepFlaps?.(1), flapsUp: () => env.vehicle().stepFlaps?.(-1), raceLeave: () => env.act(null, 'Escape'),
  };
  function tapped(id) { if (id !== 'more') closeTray(); if (SELF[id]) SELF[id](); else env.act(id); }
  function closeTray() { tray.hidden = true; more.setAttribute('aria-expanded', 'false'); }
  function openTray() {
    const racing = env.racing(), items = [];
    if (racing) items.push(['raceRestart', 'Restart race'], ['raceLeave', 'Leave race']);
    items.push(['upright', kind === 'plane' ? 'Level the plane' : 'Flip upright']);
    if (!racing) items.push(['home', 'Go to start']);
    if (kind === 'plane') items.push(['flapsDown', 'Flaps down'], ['flapsUp', 'Flaps up']);
    items.push(['lights', 'Lights'], ['radio', 'Radio']);
    if (env.mp.inGame) items.push(['quickChat', 'Quick chat'], ['chat', 'Write a message']);
    if (canFull) items.push(['full', page.fullscreenElement ? 'Leave full screen' : 'Full screen']);
    tray.innerHTML = items.map(([id, label]) => `<button type="button" data-tap="${id}">${label}</button>`).join('');
    tray.hidden = false; more.setAttribute('aria-expanded', 'true');
  }

  // ---- the screen stays awake while playing
  let lock = null, locking = false;
  async function awake(want) {
    if (!navigator.wakeLock || locking) return;
    if (want && !lock && !document.hidden) { locking = true; try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { retry = 60; } locking = false; }
    else if (!want && lock) { lock.release().catch(() => {}); lock = null; }
  }
  let retry = 0;
  // the phone may take the picture's memory while the game is in the background. It usually comes back by itself
  env.canvas.addEventListener('webglcontextlost', () => setTimeout(() => {
    if (env.canvas.getContext('webgl2')?.isContextLost()) say('The phone needed the memory. Start again from where you were.', [['Start again', () => location.reload()]]);
  }, 3000));
  addEventListener('resize', () => { rects = null; });
  // some phones report the new size a moment after they were turned
  addEventListener('orientationchange', () => { letGo(); for (const ms of [120, 500, 1200]) setTimeout(() => { home(); dispatchEvent(new Event('resize')); }, ms); });
  // the page itself never stays scrolled (a phone moves it for its keyboard)
  const home = () => { if (shown && (scrollX || scrollY) && !writes(document.activeElement)) scrollTo(0, 0); };
  addEventListener('scroll', home, { passive: true }); addEventListener('focusout', () => setTimeout(home, 60));

  // ---- a phone whose page stays upright (its rotation lock is on): the page around the game turns the picture
  let hintFor = 0, hinted = false, chosen = false;
  const pressed = new Map(), dropped = new Set();         // every finger on the page and what it landed on; those let go for it
  function turned() {
    letGo();
    for (const [id, target] of pressed) { dropped.add(id); target.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id, pointerType: 'touch', bubbles: true })); }
    pressed.clear(); rects = null;
    document.body.classList.toggle('sideways', view.turned);
    if (view.turned && !hinted) { hinted = true; hintFor = 7; }
    if (layout === 'c') tilt.straight();
  }
  // where the phone's readings come without asking (or tilt steering has asked), they choose the side
  let to = 0, since = 0;
  function feel(e) {
    const s = chosen || !view.turned ? 0 : sideOf(e.beta, e.gamma);
    if (s !== to) { to = s; since = e.timeStamp; }
    if (s && s !== view.side && e.timeStamp - since > 600) view.side = s;
  }
  // listening asks nothing: an iPhone just sends nothing until it was allowed
  function feelSide() { if (view) { removeEventListener('deviceorientation', feel); addEventListener('deviceorientation', feel); } }
  if (view) {
    addEventListener('pointerdown', e => { dropped.delete(e.pointerId); if (e.pointerType === 'touch') pressed.set(e.pointerId, e.target); }, true);
    for (const type of ['pointermove', 'pointerup', 'pointercancel']) addEventListener(type, e => {
      if (e.isTrusted && dropped.has(e.pointerId)) e.stopImmediatePropagation();
      if (type !== 'pointermove') pressed.delete(e.pointerId);
    }, true);
    // the phone's keyboard is upright: so is the page, from the first letter until the game goes on
    addEventListener('focusin', e => { if (shown && writes(e.target)) view.typing = true; });
    view.changed = turned; view.layout(); document.body.classList.toggle('sideways', view.turned);
    feelSide();
  }
  const writes = el => editingInput(el) && el.matches('textarea, input:not([type="range"], [type="checkbox"], [type="radio"], [type="color"], [type="file"], [type="button"])');

  let wait = 0;
  return {
    get layout() { return layout; }, setLayout, get turned() { return !!view?.turned; }, get kind() { return kind; }, get stick() { return stick; }, tilt, letGo, get awake() { return !!lock; },
    show(on) {
      shown = on; if (!on) { letGo(); closeTray(); live = false; root.hidden = hint.hidden = card.hidden = true; awake(false); }
      for (const w of words) w.el.textContent = on ? w.text : w.before;
      setTouchNames(on ? names() : null); wait = 0;
    },
    // each frame: ten times a second look at what is going on, and draw other buttons when that changed
    frame(dt) {
      if (fingers.size) gather();
      if ((wait -= dt) > 0) return;
      wait = .1; retry = Math.max(0, retry - .1);
      const photo = env.stage()?.kind === 'photo', play = env.playing(), v = env.vehicle();
      // upright until driving begins, then sideways, menus too: that is how the phone is held by now
      if (view && (play || env.stage())) {
        view.sideways = true;
        if (!writes(document.activeElement) && !document.querySelector('#mp-panel:not([hidden]), #settings-panel:not([hidden])')) view.typing = false;
      }
      // not over a race's 3, 2, 1: it waits until the race runs
      hint.hidden = !(play && view?.turned && hintFor > 0 && !env.starting() && (hintFor -= .1) > 0);
      const show = (play || photo) && card.hidden;
      if (show !== live) { live = show; root.hidden = !show; if (!show) letGo(); rects = null; }
      if (retry <= 0) awake(play);
      if (!show) return;
      const key = `${layout}${tilt.on} ${photo} ${v.kind} ${v.type} ${wordFor(v)} ${env.racing()} ${env.mp.inGame} ${env.mp.weaponsEnabled} ${v.typePhysics?.noWheelie}`;
      if (key !== built) { build(v, photo); built = key; }
      if (!photo) askTilt();
    },
    // main.js readInput, after the keys: the pad or the tilt as a controller's stick
    read(input) {
      if (!live) return;
      const t = layout === 'c' && tilt.on, x = t ? tilt.x : stick?.x || 0, y = t ? tilt.y : stick?.y || 0, J = input.jet;
      if (kind === 'plane' || kind === 'heli') {
        if (x) { J.roll = x; if (kind === 'plane' && env.vehicle().mode !== 'air') J.yaw = x; }
        if (y) J.pitch = y;
        if (x || y) J.manual = true;
        return;
      }
      if (x) input.steer = x;
      if (kind === 'glide') { if (y < 0) input.throttle = -y; if (y > 0) input.brake = y; }
    },
  };
}
