// Multiplayer races: wires racecore.js to the real relay client (net.js), the J race menu and pop-up panels.
import { mp } from './net.js';
import { createRaceCore, esc } from './racecore.js';

export function createRaces({ challenges, car }) {
  const mk = id => { const e = document.createElement('div'); e.id = id; e.className = 'mp-panel'; document.body.append(e); return e; };
  const inEl = mk('mp-invite-in'), outEl = mk('mp-invite-out');
  let inTimer = null, core;

  const ui = {
    incoming(inv) {
      clearInterval(inTimer);
      if (!inv) { inEl.style.display = 'none'; return; }
      let left = Math.round(inv.ttl / 1000);
      const draw = () => { inEl.innerHTML = `<h3>${esc(inv.fromName)} invites you to ${esc(inv.raceName)}</h3>
        <button data-a="yes" class="go">Accept</button><button data-a="no" class="quiet">Decline (${left})</button>`; };
      draw(); inEl.style.display = 'block';
      inTimer = setInterval(() => { left = Math.max(0, left - 1); draw(); }, 1000);
    },
    notice(text) {                                      // brief message in the invite corner
      clearInterval(inTimer); inEl.innerHTML = `<h3>${esc(text)}</h3>`; inEl.style.display = 'block';
      inTimer = setTimeout(() => { inEl.style.display = 'none'; }, 3000);
    },
    lobby(d) {
      if (!d) { outEl.style.display = 'none'; return; }
      const label = { wait: 'waiting…', accept: 'accepted', decline: 'declined' };
      outEl.innerHTML = `<h3>${esc(d.raceName)}</h3>${d.rows.map(r => `<div class="mp-row ${r.status}">${esc(r.name)}<em>${label[r.status]}</em></div>`).join('')}
        <button data-a="start" class="go"${d.canStart ? '' : ' disabled'}>Start</button><button data-a="cancel" class="quiet">Cancel</button>`;
      outEl.style.display = 'block';
    },
    results() { const e = document.getElementById('ch-mp-results'); if (e) e.innerHTML = core.resultsHtml(); },
    pick(race, i) { challenges.closeMenu(); picker(race, i); },
  };
  function picker(race, i) {
    const others = [...mp.players.values()].filter(p => p.id !== mp.me.id && !p.watching);
    outEl.innerHTML = `<h3>Invite to ${esc(race.name)}</h3>${others.length ? others.map(p => `<label><input type="checkbox" value="${esc(p.id)}" checked> ${esc(p.name)}</label>`).join('') : '<div>No other players yet.</div>'}
      <button data-a="invite" class="go"${others.length ? '' : ' disabled'}>Invite</button><button data-a="solo" class="quiet">Race solo</button><button data-a="cancel" class="quiet">Cancel</button>`;
    outEl.style.display = 'block'; outEl.dataset.race = race.id; outEl.dataset.i = i;
  }
  inEl.addEventListener('click', e => { const a = e.target.dataset?.a; if (a === 'yes') core.accept(); else if (a === 'no') core.decline(); });
  outEl.addEventListener('click', e => {
    const a = e.target.dataset?.a;
    if (a === 'invite') {
      const ids = [...outEl.querySelectorAll('input:checked')].map(i => i.value);
      if (!core.invite(outEl.dataset.race, ids)) outEl.style.display = 'none';
    } else if (a === 'solo') { outEl.style.display = 'none'; challenges.start(+outEl.dataset.i); }
    else if (a === 'start') core.start();
    else if (a === 'cancel') { if (core.outgoing) core.cancelInvite(); else outEl.style.display = 'none'; }
  });

  core = createRaceCore({ mp, challenges, ui, pos: () => ({ x: car.pos.x, z: car.pos.z }) });
  // canInvite: the race menu shows "Invite players" (→ hook.pick → the invite step above) in a game with other players
  challenges.mpHook = { ...core.hook, canInvite: () => mp.inGame && !mp.watching && [...mp.players.values()].some(p => p.id !== mp.me.id && !p.watching) };
  return core;
}
