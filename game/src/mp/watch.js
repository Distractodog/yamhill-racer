import { Vector3 } from 'three';

export function createWatch({ mp, camera, settings, remotes, roaming, onReturn }) {
  const bar = document.createElement('div');
  bar.id = 'mp-watch'; bar.hidden = true;
  bar.innerHTML = '<strong></strong><button>Next player</button><button>Stop watching</button>';
  document.body.append(bar);
  const [next, stop] = bar.querySelectorAll('button');
  const focus = new Vector3(), behind = new Vector3();
  const targets = () => [...mp.players.values()].filter(p => p.id !== mp.me.id && !p.watching);
  function watch(id) {
    if (!roaming() || !mp.players.has(id)) return;
    settings.close();
    if (!mp.watching && !mp.send({ t:'watch', on:true })) return;
    mp.watching = id; bar.hidden = false;
    document.body.classList.add('mp-watching');
    bar.firstChild.textContent = 'Watching ' + mp.players.get(id).name;
    return true;
  }
  function end() {
    if (!mp.watching) return;
    mp.watching = null; bar.hidden = true;
    document.body.classList.remove('mp-watching');
    mp.send({ t:'watch', on:false });
    onReturn();
  }
  function cycle() {
    const players = targets();
    if (!players.length) return end();
    watch(players[(players.findIndex(p => p.id === mp.watching)+1) % players.length].id);
  }
  next.onclick = cycle; stop.onclick = end;
  mp.on('disconnected', end);
  mp.on('watch-refused', end);
  mp.on('roster', () => {
    if (mp.watching && !mp.players.get(mp.me.id)?.watching) return end();
    if (mp.watching && !targets().some(p => p.id === mp.watching)) cycle();
  });
  function draw() {
    if (!mp.watching) return;
    if (!roaming()) return end();
    const pose = remotes.pose(mp.watching);
    if (!pose?.visible) return;
    focus.copy(pose.position); focus.y += 1.2;
    behind.set(0,0,-1).applyQuaternion(pose.quaternion);
    behind.y = 0; behind.normalize();
    camera.position.copy(focus).addScaledVector(behind, pose.userData.air ? 24 : 10);
    camera.position.y += pose.userData.air ? 8 : 4;
    camera.lookAt(focus);
  }
  return { watch, draw, get focus() { return mp.watching ? focus : null; } };
}
