import { games, startRound, updateRound, validRound } from './round.js';

export function createGroupGames({mp,car,settings,roaming}) {
  const controls = document.createElement('fieldset');
  controls.id = 'mp-round-controls'; controls.hidden = true;
  controls.innerHTML = '<legend>Group games</legend><label>Game <select id="mp-mode"></select></label>' +
    '<label>Time <select id="mp-length"><option value="60">1 minute</option><option value="180">3 minutes</option><option value="300">5 minutes</option></select></label>' +
    '<label>Area around you <select id="mp-area"><option>250</option><option selected>500</option><option>1500</option></select> m</label>' +
    '<p></p><button class="menu-button">Start game</button><button class="menu-button" hidden>End game</button><div role="status"></div>';
  document.getElementById('mp-world').before(controls);
  const [mode,length,area] = controls.querySelectorAll('select');
  const [start,stop] = controls.querySelectorAll('button');
  for (const [id,[name]] of Object.entries(games)) mode.add(new Option(name,id));
  mode.onchange = () => { controls.querySelector('p').textContent = games[mode.value][1] + ' Cars and bikes play. Aircraft can watch.'; };
  mode.onchange();
  const hud = document.createElement('aside');
  hud.id = 'mp-round'; hud.hidden = true;
  hud.innerHTML = '<strong></strong><p></p><div></div><ol></ol><button>Play again</button><button>Close</button>';
  document.body.append(hud);
  const [again,close] = hud.querySelectorAll('button');
  const states = new Map();
  let round, timer, last, result;
  mp.on('state', m => {
    if (mp.isHost && mp.players.has(m.from)) states.set(m.from,m);
  });
  mp.on('left', m=>states.delete(m.id));
  function drivers(now) {
    const list = [];
    for (const p of mp.players.values()) {
      if (p.watching) continue;
      if (p.id === mp.me.id) {
        if (roaming() && car.kind !== 'jet' && !car.glide?.active)
          list.push({id:p.id,x:car.pos.x,y:car.pos.y,z:car.pos.z,speed:car.vel.length()});
        continue;
      }
      const m = states.get(p.id);
      if (!m || now-m.srvT > 1800 || m.busy || m.glide || !['car','bike'].includes(m.v) ||
          !Array.isArray(m.p) || m.p.length !== 3 || !m.p.every(Number.isFinite)) continue;
      const [x,y,z] = m.p;
      list.push({id:p.id,x,y,z,speed:Array.isArray(m.vel) && m.vel.length === 3 && m.vel.every(Number.isFinite) ? Math.hypot(...m.vel) : 0});
    }
    return list;
  }
  function render(r) {
    hud.hidden = !r; start.disabled = !!r?.left; stop.hidden = !r?.left;
    if (!r) return;
    const [title,rule,location,board] = hud.children;
    title.textContent = games[r.mode][0] + (r.left ? ' · ' + r.left + ' s' : ' · Results');
    rule.textContent = r.left ? games[r.mode][1] : 'Most points wins.';
    const dx = r.x-car.pos.x, dz = r.z-car.pos.z;
    const compass = ['E','SE','S','SW','W','NW','N','NE'][(Math.round(Math.atan2(dz,dx)*4/Math.PI)+8)%8];
    location.textContent = r.left ? 'Centre ' + Math.round(Math.hypot(dx,dz)) + ' m ' + compass + ' · Radius ' + r.radius + ' m' : '';
    if (r.left && r.waiting) location.textContent += ' · Need two drivers inside';
    if (r.left && !r.rows.some(row=>row.id===mp.me.id)) location.textContent += ' · Use a car or bike in free roam to play';
    const signature = JSON.stringify(r.rows);
    if (signature !== last) {
      last = signature; board.replaceChildren();
      for (const row of r.rows) {
        const item = document.createElement('li');
        item.textContent = (mp.players.get(row.id)?.name || 'Driver') + (row.role ? ' · '+row.role : '') + '   '+row.score;
        if (row.id === mp.me.id) item.className = 'me';
        board.append(item);
      }
    }
    again.hidden = !mp.isHost || !!r.left; close.hidden = !!r.left;
  }
  function publish(value) { mp.send({t:'round', value}); }
  function tick() {
    if (!round) return;
    const now = mp.now(), snapshot = updateRound(round,drivers(now),now);
    publish(snapshot);
    if (!snapshot.left) { result = snapshot; clearInterval(timer); round = null; }
  }
  start.onclick = again.onclick = () => {
    if (!mp.isHost || !mp.party || round) return;
    if (!roaming() || mp.watching || car.kind === 'jet' || car.glide?.active || drivers(mp.now()).length < 2) {
      if (controls.closest('[hidden]')) document.getElementById('mp-button').click();
      controls.lastElementChild.textContent = 'Start with two cars or bikes in free roam.'; return;
    }
    controls.lastElementChild.textContent = '';
    round = startRound(mode.value,+length.value,+area.value,car.pos,mp.now());
    settings.close(); result = null; tick(); timer = setInterval(tick,250);
  };
  stop.onclick = () => { if (round) { round.end = mp.now(); settings.close(); } };
  close.onclick = () => { hud.hidden = true; };
  mp.on('round', m => { if (mp.players.get(m.from)?.host && validRound(m.value)) render(m.value); });
  mp.on('joined', () => { if (result) publish(result); });
  mp.on('roster', () => { controls.hidden = !mp.party || !mp.isHost; });
  mp.on('disconnected', () => {
    clearInterval(timer); round = last = result = null; states.clear(); render(null); controls.hidden = true;
  });
}
