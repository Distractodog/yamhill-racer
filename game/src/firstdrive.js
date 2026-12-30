// The first drive: six small prompts for a new player, each cleared by doing it. Shown once per browser, skippable,
// and replayed from Help. The step logic is pure (tools/firstdrive_test.mjs); createFirstDrive draws it.
import { actionKeys, fillKeys, onKeys, onTouch } from './keys.js';
const KEY = 'yr-first-drive-1', OLD_WELCOME = 'yr-welcome-hidden-1';   // a player who hid the old welcome card knows the game
const TICK_S = 0.8, END_S = 7;

// input: { throttle, brake, steer, speed (m/s), resets, camera, map }; resets and camera count up / change when used
export const STEPS = [
  { id: 'drive', html: 'Hold <kbd data-key="throttle"></kbd> to drive', done: s => s.throttle > 0 && s.speed > 4 },
  { id: 'steer', html: 'Steer with <kbd data-key="steerLeft steerRight"></kbd>', done: s => Math.abs(s.steer) > 0.3 && s.speed > 2 },
  { id: 'brake', html: 'Hold <kbd data-key="brake"></kbd> to brake, then reverse', done: s => s.brake > 0 },
  { id: 'reset', html: 'Stuck? <kbd data-key="reset"></kbd> puts you back on safe ground', done: (s, from) => s.resets !== from.resets },
  { id: 'camera', html: 'Change the camera with <kbd data-key="camera"></kbd>', done: (s, from) => s.camera !== from.camera },
  { id: 'map', html: 'Open the map with <kbd data-key="map"></kbd>, and close it the same way', touch: 'Tap the small map to open the big one, then close it', done: s => s.map },
];
const END = 'You know the basics. <kbd data-key="vehicles"></kbd> changes vehicle and <kbd data-key="races"></kbd> lists the races. The rest is in Menu → Help.';

export function firstDriveSteps(from) {
  const start = { resets: from.resets, camera: from.camera }, done = new Set();
  let shown = 0, tick = 0, end = 0;      // tick: how much longer the finished step stays, ticked off
  return {
    get index() { return shown; }, get ticked() { return tick > 0; },
    get finished() { return shown === STEPS.length && end <= 0; },
    // something done early counts too, and its step is passed over
    update(dt, input) {
      for (const s of STEPS) if (!done.has(s.id) && s.done(input, start)) done.add(s.id);
      if (shown === STEPS.length) { end -= dt; return; }
      if (tick > 0) {
        if ((tick -= dt) > 0) return;
        do shown++; while (shown < STEPS.length && done.has(STEPS[shown].id));
        if (shown === STEPS.length) end = END_S;
      } else if (done.has(STEPS[shown].id)) tick = TICK_S;
    },
  };
}

export function isNewPlayer(storage) {
  try { return !storage?.getItem(KEY) && storage?.getItem(OLD_WELCOME) !== '1'; } catch { return false; }
}

// input: the object main.js keeps up to date; visible(): false while a menu, the map or a race has the screen
export function createFirstDrive({ storage, input, visible }) {
  let steps = null, drawn = '', noteT = 0;
  const box = document.createElement('section');
  box.id = 'first-drive'; box.hidden = true; box.setAttribute('aria-label', 'First drive');
  box.innerHTML = '<p role="status"></p><span></span><button type="button"></button>';
  const text = box.querySelector('p'), count = box.querySelector('span'), skip = box.querySelector('button');
  skip.textContent = `Skip (${actionKeys('close')})`;
  skip.addEventListener('click', stop);
  document.body.append(box);
  addEventListener('keydown', e => {
    if (box.hidden || e.gameUI) return;
    if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stop(); }
    else if (e.target === skip && /^(Enter|NumpadEnter|Space)$/.test(e.code)) e.gameUI = true;   // presses Skip, not the handbrake
  }, true);
  onKeys(() => { drawn = ''; skip.textContent = onTouch() ? 'Skip' : `Skip (${actionKeys('close')})`; });
  function stop() { steps = null; drawn = ''; noteT = 0; box.hidden = true; if (document.activeElement === skip) skip.blur(); }
  function start() {
    try { storage?.setItem(KEY, '1'); } catch {}
    noteT = 0; steps = firstDriveSteps(input);
  }
  return {
    start, stop, get active() { return !!steps || noteT > 0; }, get step() { return steps ? STEPS[steps.index]?.id || 'end' : null; },
    // a line of text in the same box for a few seconds
    note(line) { stop(); text.textContent = line; count.textContent = ''; skip.hidden = true; box.hidden = false; noteT = END_S; },
    startIfNew() { if (isNewPlayer(storage)) start(); },
    update(dt) {
      if (!steps) { if (noteT > 0 && (noteT -= dt) <= 0) stop(); return; }
      steps.update(dt, input);
      if (steps.finished) { stop(); return; }
      const show = visible();
      if (box.hidden === show) box.hidden = !show;
      const key = steps.index + (steps.ticked ? '+' : '');
      if (key === drawn) return;
      drawn = key;
      const step = STEPS[steps.index];
      box.classList.toggle('done', steps.ticked);
      text.innerHTML = step ? onTouch() && step.touch || step.html : END; fillKeys(text);
      count.textContent = !step ? '' : steps.ticked ? 'Done' : `${steps.index + 1} of ${STEPS.length}`;
      skip.hidden = !step;
    },
  };
}
