// Host clock and host observations decide every score. Distances are in metres.
export const games = {
  tag: ['Tag', 'Stay untagged for 1 point per second. Get within 5 m to pass the tag.'],
  cops: ['Cops and robbers', 'Cops get 5 points per catch within 6 m. Robbers earn 1 per second and sit out 5 seconds if caught.'],
  convoy: ['Convoy', 'Drive above 10 km/h within 60 m of the moving leader. Everyone together earns 1 point per second.'],
  hill: ['King of the hill', 'The closest driver within 30 m of the centre earns 1 point per second.'],
};
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y);
export function startRound(mode, seconds, radius, centre, now) {
  return { mode, radius, x:centre.x, z:centre.z, end:now+seconds*1000, scoreAt:now+1000,
    nextTag:now+2000, scores:new Map(), leader:null, cops:new Set(), jailed:new Map() };
}
export function updateRound(r, drivers, now) {
  const left = Math.max(0,Math.ceil((r.end-now)/1000));
  const inside = drivers.filter(d => Math.hypot(d.x-r.x,d.z-r.z) <= r.radius);
  const active = new Set(inside.map(d=>d.id));
  for (const d of drivers) if (!r.scores.has(d.id)) r.scores.set(d.id,0);
  const score = (id,n) => r.scores.set(id,r.scores.get(id)+n);
  const tick = now >= r.scoreAt && now < r.end+1000;
  if (tick) r.scoreAt = now+1000;
  const roles = new Map();
  if (!active.has(r.leader)) r.leader = inside[0]?.id;
  const leader = inside.find(d=>d.id===r.leader);
  const playing = inside.length >= 2 && now <= r.end;
  if (r.mode === 'tag') {
    if (playing && now >= r.nextTag) {
      const caught = inside.find(d => d !== leader && distance(d,leader) <= 5);
      if (caught) { r.leader = caught.id; r.nextTag = now+2000; }
    }
    roles.set(r.leader,'It');
    if (playing && tick) for (const d of inside) if (d.id !== r.leader) score(d.id,1);
  } else if (r.mode === 'cops') {
    const count = Math.max(1,Math.floor(inside.length/3));
    const cops = inside.filter(d=>r.cops.has(d.id)).slice(0,count);
    for (const d of inside) if (cops.length < count && !cops.includes(d)) cops.push(d);
    r.cops = new Set(cops.map(d=>d.id));
    for (const d of inside) {
      if (r.cops.has(d.id)) { roles.set(d.id,'Cop'); continue; }
      const free = !(now < r.jailed.get(d.id));
      const cop = playing && free && now >= r.nextTag && cops.find(c=>distance(c,d)<=6);
      if (cop) { score(cop.id,5); r.jailed.set(d.id,now+5000); }
      if (free && !cop && playing && tick) score(d.id,1);
      roles.set(d.id,free && !cop ? 'Robber' : 'Caught');
    }
  } else if (r.mode === 'convoy') {
    roles.set(r.leader,'Leader');
    const together = inside.filter(d=>d.speed > 10/3.6 && distance(d,leader) <= 60);
    if (playing && tick && together.includes(leader) && together.length >= 2)
      for (const d of together) score(d.id,1);
  } else {
    let best = 30, king;
    for (const d of inside) {
      const metres = Math.hypot(d.x-r.x,d.z-r.z);
      if (metres <= best) { best = metres; king = d; }
    }
    if (king) { roles.set(king.id,'King'); if (playing && tick) score(king.id,1); }
  }
  const rows = drivers.map(d=>({id:d.id, score:r.scores.get(d.id), role:active.has(d.id) ? roles.get(d.id)||'' : 'Outside'}));
  rows.sort((a,b)=>b.score-a.score);
  return {mode:r.mode, x:r.x, z:r.z, radius:r.radius, left, rows, waiting:inside.length < 2};
}

export function validRound(r) {
  return r === null || (!!r && typeof r.mode === 'string' && Object.hasOwn(games,r.mode) &&
    [r.x,r.z].every(Number.isFinite) && [250,500,1500].includes(r.radius) &&
    Number.isInteger(r.left) && r.left >= 0 && r.left <= 300 &&
    Array.isArray(r.rows) && r.rows.length <= 16 && r.rows.every(row =>
      typeof row?.id === 'string' && row.id.length === 12 && Number.isInteger(row.score) &&
      typeof row.role === 'string' && row.role.length < 16));
}
