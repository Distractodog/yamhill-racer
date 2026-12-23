import races from '../game/assets/challenges.json' with { type: 'json' };
import { ghostCourse, validGhost } from '../game/src/ghostformat.js';
import { makeTrack } from '../game/src/track.js';
import { raceTrack, crossedRaceGate } from '../game/src/racecourse.js';

const courses = new Map(races.map(c => [ghostCourse(c), c]));
const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const reply = (data, status = 200) => Response.json(data, { status, headers });
const point = ([, x, y, z]) => ({ x, y, z });
export const MAX_BYTES = 420000;

// A replay is evidence of a plausible path, not proof of the vehicle's physics.
export function plausible(c, run, splits) {
  if (!validGhost(run, ghostCourse(c)) || run.kind !== c.vehicle ||
      !Array.isArray(splits) || splits.length !== c.gates.length - 2 ||
      splits.some((t,i) => !Number.isFinite(t) || t <= (splits[i-1] ?? 0) || t >= run.time)) return false;
  // Allow the Blackbird, race car and sport bike a margin for descents.
  const speed = { jet: 1100, car: 330, bike: 175 }[c.vehicle];
  let prev = point(run.samples[0]), at = 0, next = 1;
  if (prev.y < -50 || prev.y > 1500 || Math.hypot(prev.x-c.start.x, prev.z-c.start.z) > 6 || run.time < c.length / speed * .9) return false;
  const track = c.track && makeTrack(raceTrack(c.track, c.gates.at(-1)));
  for (let i = 1; i < run.samples.length; i++) {
    const sample = run.samples[i], p = point(sample), dt = sample[0]-at;
    const distance = Math.hypot(p.x-prev.x,p.y-prev.y,p.z-prev.z);
    if (dt > .26 || distance > speed*dt+.15 || p.y < -50 || p.y > 6000) return false;
    // The renderer interpolates between poses. A fast plane can cover more
    // than the gate detector's teleport cutoff in a compressed sample.
    const last = next === c.gates.length-1;
    const steps = Math.max(1, Math.ceil(distance / (track ? 5 : 35)));
    let from = prev, crossed = false;
    for (let k = 1; k <= steps; k++) {
      const f = k / steps;
      const to = k === steps ? p : { x:prev.x+(p.x-prev.x)*f, y:prev.y+(p.y-prev.y)*f, z:prev.z+(p.z-prev.z)*f };
      if (track) {
        track.update(to.x,to.z);
        if (track.outside({ pos:to })) return false;
      }
      crossed ||= crossedRaceGate(c.gates[next],from,to,last ? track : null);
      from = to;
    }
    if (crossed) {
      if (last) return i === run.samples.length-1;
      if (Math.abs(splits[next-1]-sample[0]) > .001) return false;
      next++;
    }
    prev = p; at = sample[0];
  }
  return false;
}

export function routeScores(request, env) {
  const course = new URL(request.url).searchParams.get('course');
  if (!courses.has(course)) return reply(null, 404);
  return env.SCORES.get(env.SCORES.idFromName(course)).fetch(request);
}

export class Scores {
  constructor(ctx) { this.ctx = ctx; this.budgets = new Map(); }
  allow(key, limit) {
    const minute = Math.floor(Date.now()/60000);
    if (this.minute !== minute) { this.minute = minute; this.budgets.clear(); }
    const n = (this.budgets.get(key) || 0)+1;
    this.budgets.set(key,n);
    return n <= limit;
  }
  async fetch(request) {
    const params = new URL(request.url).searchParams, course = params.get('course'), c = courses.get(course);
    if (!c) return reply(null,404);
    const db = this.ctx.storage;
    if (request.method === 'GET') {
      if (!this.allow('read',600)) return reply(null,429);
      const id = params.get('ghost');
      if (!id) return reply((await db.get('top') || []).map(({ owner, ...row }) => row));
      const ghost = /^[a-f0-9-]{36}$/.test(id) && await db.get('run:'+id);
      return ghost ? reply(ghost) : reply(null,404);
    }
    if (request.method !== 'POST' || !request.body) return reply(null,405);
    if (!this.allow('write',60)) return reply(null,429);
    const reader = request.body.getReader(), decoder = new TextDecoder();
    let text = '', size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if ((size += value.length) > MAX_BYTES) { await reader.cancel(); return reply(null,413); }
      text += decoder.decode(value,{stream:true});
    }
    let body;
    try { body = JSON.parse(text+decoder.decode()); } catch { return reply(null,400); }
    if (typeof body?.key !== 'string' || !/^[a-f0-9]{32}$/.test(body.key)) return reply(null,400);
    const owner = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.key)))).join('.');
    if (!this.allow(owner,6)) return reply(null,429);
    const { name, run, splits, remove } = body;
    if (!remove && (typeof name !== 'string' || name !== name.trim() || !/^[a-zA-Z0-9 _.-]{2,16}$/.test(name) ||
        !plausible(c,run,splits))) return reply(null,422);
    return db.transaction(async tx => {
      const top = await tx.get('top') || [], old = top.find(r => r.owner === owner);
      if (!remove && run.time >= (old?.time ?? (top.length >= 20 ? top.at(-1).time : Infinity))) return reply('slower');
      const rows = top.filter(r => r !== old);
      if (old) await tx.delete('run:'+old.id);
      if (!remove) {
        const id = crypto.randomUUID();
        rows.push({ id, name, owner, time: run.time, date: new Date().toISOString().slice(0,10) });
        rows.sort((a,b) => a.time-b.time);
        if (rows.length > 20) await tx.delete('run:'+rows.pop().id);
        await tx.put('run:'+id,{ course, kind:c.vehicle, time:run.time, samples:run.samples });
      }
      await tx.put('top',rows);
      return reply(remove ? 'removed' : 'saved');
    });
  }
}
