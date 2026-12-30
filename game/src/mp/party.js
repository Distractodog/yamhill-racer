import { createGroupGames } from './groupgames.js';
import { createWatch } from './watch.js';
import { Vector3 } from 'three';
import { isKey } from '../keys.js';
import { editingInput } from '../chatkeys.js';

// Plain chat on the wire. The relay's chat bucket covers both forms of input.
const lines = ['✋ Hello!', '★ Nice one!', '→ Follow me', '⚑ Meet here', '✓ Ready!', '◷ Wait for me'];
const words = text => text.replace(/^\S /, '');       // the mark in front is only for older clients
export function createParty({ mp, settings, canOpen, camera, car, remotes, roaming, onReturn }) {
  const spectator = createWatch({mp,camera,settings,remotes,roaming,onReturn});
  mp.watch = spectator.watch;
  createGroupGames({mp,car,settings,roaming});
  const quick = document.createElement('section');
  quick.id = 'mp-quick'; quick.hidden = true;
  quick.innerHTML = '<h2>Quick chat</h2>';
  document.body.append(quick);
  let last = -Infinity;
  for (const text of lines) {
    const choice = document.createElement('button');
    choice.className = 'menu-button'; choice.textContent = words(text);
    choice.onclick = () => {
      if (performance.now() - last >= 1000) {
        mp.send({ t:'chat', text }); last = performance.now();
      }
      settings.close();
    };
    quick.append(choice);
  }
  function open() {
    settings.openExternal(quick, () => { quick.hidden = true; });
    quick.hidden = false; quick.querySelector('button').focus();
  }
  document.getElementById('mp-say').onclick = open;
  window.addEventListener('keydown', e => {
    if (!mp.inGame || e.gameUI || e.repeat || !isKey(e,'quickChat') || !canOpen() || editingInput(e.target)) return;
    e.gameUI = true; e.stopImmediatePropagation(); e.preventDefault(); open();
  }, true);
  const bubbles = new Map(), point = new Vector3();
  function remove(id) { bubbles.get(id)?.remove(); bubbles.delete(id); }
  mp.on('chat', ({from,text}) => {
    if (!lines.includes(text) || !mp.players.has(from)) return;
    remove(from);
    const el = document.createElement('strong');
    el.className = 'mp-bubble'; el.textContent = words(text);
    document.body.append(el); bubbles.set(from,el);
    setTimeout(() => { if (bubbles.get(from) === el) remove(from); }, 3500);
  });
  mp.on('disconnected', () => {
    if (!quick.hidden) settings.close();
    for (const id of bubbles.keys()) remove(id);
  });
  function draw() {
    spectator.draw();
    if (!bubbles.size) return;
    camera.updateMatrixWorld();
    for (const [id,el] of bubbles) {
      if (id === mp.me.id) point.copy(car.renderPos);
      else {
        const state = remotes.predictedState(id,mp.now());
        if (!state) { el.hidden = true; continue; }
        point.fromArray(state.p);
      }
      point.y += 2.6; point.project(camera);
      el.hidden = Math.abs(point.z) > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1;
      el.style.left = (1+point.x)*50 + '%'; el.style.top = (1-point.y)*50 + '%';
    }
  }
  return { draw, spectator };
}
