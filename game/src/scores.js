import { validGhost, ghostCourse } from './ghostformat.js';
import { defaultRelay, DEPLOYED_RELAY } from './mp/net.js';

import { choice, read, valid, consent } from './sharing.js';
const CLOSE = '<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16"/></svg>';
const secret = 'yr-score-key-1';
function key() {
  const value = read(secret) || crypto.randomUUID().replaceAll('-', '');
  localStorage.setItem(secret, value);
  return value;
}
async function request(course, body, id) {
  // Never send a deletion key to a relay chosen by an invitation link.
  const relay = defaultRelay();
  const local = ['localhost','127.0.0.1'].includes(location.hostname);
  if (local ? !/^ws:\/\/(127\.0\.0\.1|localhost):\d+$/.test(relay) : relay !== DEPLOYED_RELAY) throw Error();
  const url = new URL('/scores',relay.replace(/^ws/,'http'));
  url.searchParams.set('course',course);
  if (id) url.searchParams.set('ghost',id);
  const r = await fetch(url,{ credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
    signal:AbortSignal.timeout(8000), ...(body && {method:'POST',body:JSON.stringify(body)}) });
  if (!r.ok) throw Error(String(r.status));
  return r.json();
}
const unavailable = 'The times list is not available.';
export async function board(c, race, fmt) {
  const course = ghostCourse(c), dialog = document.createElement('dialog');
  dialog.id = 'scores';
  dialog.innerHTML = '<button class="room-close" aria-label="Close">' + CLOSE + '</button><h2></h2><p role="status">Loading times…</p><div></div>';
  dialog.querySelector('h2').textContent = c.name;
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog); dialog.showModal();
  const status = dialog.querySelector('p'), list = dialog.querySelector('div');
  try {
    const rows = await request(course);
    if (!Array.isArray(rows)) throw Error();
    status.textContent = rows.length ? 'Fastest times' : 'No times yet.';
    rows.forEach(({name,time,date,id},i) => {
      const row = document.createElement('article');
      row.innerHTML = '<b></b><div><strong></strong><small></small></div><b></b><button>Race this ghost</button>';
      row.firstChild.textContent = i+1;
      row.querySelector('strong').textContent = name;
      row.querySelector('small').textContent = date;
      row.children[2].textContent = fmt(time);
      row.lastChild.onclick = async () => {
        if (dialog.busy) return;
        dialog.busy = true; status.textContent = 'Loading ghost…';
        try {
          const run = await request(course,null,id);
          if (!validGhost(run,course) || run.kind !== c.vehicle || run.time !== time) throw Error();
          if (dialog.open) { dialog.close(); race(run); }
        } catch { status.textContent = 'This ghost is not available.'; dialog.busy = false; }
      };
      list.append(row);
    });
    if (read(secret)) {
      const remove = document.createElement('button');
      remove.textContent = 'Remove my time for this race';
      remove.onclick = async () => {
        try {
          await request(course,{key:key(),remove:true});
          if (dialog.open) { dialog.close(); board(c,race,fmt); }
        } catch { status.textContent = unavailable; }
      };
      dialog.append(remove);
    }
  } catch { status.textContent = unavailable; }
}

// Keep the samples around each gate. Quantize only the public recording.
export function compact(run, splits) {
  const gates = new Set([...splits, run.time]);
  let last = -1;
  const samples = run.samples.filter(([t],i,a) => {
    if (t-last < .14 && !gates.has(t) && !gates.has(a[i+1]?.[0]) && a[i+1]?.[0]-last <= .24) return false;
    last = t; return true;
  }).map(s => s.map((n,i) => i ? +n.toFixed(i<4 ? 3 : 4) : n));
  return { ...run, samples };
}

export function finishTools(root,c,run,splits,race,fmt) {
  root.innerHTML = '<button>Fastest times</button><span role="status"></span>';
  root.firstChild.onclick = () => board(c,race,fmt);
  if (!run) { root.lastChild.textContent = 'No replay for this run.'; return; }
  const status = root.lastChild;
  async function save(name) {
    status.textContent = 'Saving…';
    try {
      const result = await request(run.course,{key:key(),name,run:compact(run,splits),splits});
      status.textContent = result === 'saved' ? 'Time listed.' : 'Only faster top 20 times are saved.';
    } catch (e) {
      status.textContent = ['422','413'].includes(e.message) ? 'This replay did not qualify.' : unavailable;
    }
  }
  const name = read(choice);
  if (name === null) consent(root,save,false);
  else if (valid(name)) save(name);
}
