// Bounded anonymous session analytics. Never retain addresses, paths or raw visitor IDs.
import { cleanReport } from '../game/src/errorreport.js';
import { chatText } from '../game/src/mp/chatwire.js';
export const ORIGIN = 'https://distractodog.github.io';
export const DAY = 86400000;
export const VISITOR_CAP = 10000;
export const RECORD_CAP = 2000;
export const CHAT_CAP = 20000;
export const RETENTION = 60;
const date = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
const empty = () => ({ visits: 0, unique: 0, countries: {} });
export const statsObject = env => env.STATS.get(env.STATS.idFromName('Stats'));
export const authorized = (request, key) => typeof key === 'string' && key.length > 0 && new URL(request.url).searchParams.get('key') === key;
const hashOf = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2, '0')).join('');
const str = (v, n = 80) => typeof v === 'string' ? v.slice(0, n).replace(/[\u0000-\u001f]/g, '') : '';
const num = (v, max = 100000) => Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0;
const idOK = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{16,64}$/.test(v);
const endOf = s => s.end ?? s.last;
function dayStart(day) {
  let lo = Date.parse(`${day}T00:00:00Z`), hi = lo + DAY;
  while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (date(mid) < day) lo = mid; else hi = mid; }
  return hi;
}
function creditPlay(s, delta, now) {
  s.playByDay ||= {};
  // Split reported visible time at Pacific calendar boundaries (also on DST days).
  let from = now - delta;
  while (from < now) {
    const day = date(from);
    const next = new Date(Date.parse(`${day}T12:00:00Z`) + DAY).toISOString().slice(0, 10);
    const until = Math.min(now, dayStart(next));
    s.playByDay[day] = (s.playByDay[day] || 0) + until - from;
    from = until;
  }
}
export class Stats {
  constructor(ctx) { this.ctx = ctx; }
  fetch(request) { return this.ctx.blockConcurrencyWhile(() => this.handle(request)); }
  async records(prefix, cap = RECORD_CAP) { return [...(await this.ctx.storage.list({ prefix, limit: cap + 1 })).values()]; }
  async trimChats(added = 0) {
    const storage = this.ctx.storage;
    let count = (await storage.get('chat-count') ?? 0) + added;
    const end = `chat:${String(Date.now() - RETENTION * DAY).padStart(16, '0')}:`;
    // Timestamp-ordered keys let normal writes prune in small batches without reading every log.
    for (;;) {
      const expired = await storage.list({ prefix: 'chat:', end, limit: 128 });
      if (!expired.size) break;
      await storage.delete([...expired.keys()]); count -= expired.size;
    }
    while (count > CHAT_CAP) {
      const oldest = await storage.list({ prefix: 'chat:', limit: Math.min(128, count - CHAT_CAP) });
      if (!oldest.size) { count = 0; break; }
      await storage.delete([...oldest.keys()]); count -= oldest.size;
    }
    if (count > 0) await storage.put('chat-count', count);
    else await storage.delete('chat-count');
  }
  async trim(prefix, time, cap = RECORD_CAP) {
    const entries = [...await this.ctx.storage.list({ prefix })].sort((a, b) => time(a[1]) - time(b[1]));
    const expired = entries.filter(([, v], i) => time(v) < Date.now() - RETENTION * DAY || i < entries.length - cap);
    for (let i = 0; i < expired.length; i += 128) await this.ctx.storage.delete(expired.slice(i, i + 128).map(([k]) => k));
  }
  async handle(request) {
    const now = Date.now(), today = date(now), storage = this.ctx.storage;
    if (!await storage.getAlarm()) await storage.setAlarm(now + DAY);
    const path = new URL(request.url).pathname;
    if (path === '/stats') {
      const rows = [];
      // Calendar days in Pacific time, including DST transition days.
      let day = today;
      for (let i = 0; i < 60; i++) {
        rows.push({ day, ...((await storage.get(`day:${day}`)) || empty()) });
        day = new Date(Date.parse(`${day}T12:00:00Z`) - DAY).toISOString().slice(0, 10);
      }
      await this.trimChats();
      return new Response(renderStats(rows, await this.records('session:'), await this.records('game:'), now, await this.records('chat:', CHAT_CAP), await this.records('error:', 200)), { headers: {
        'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      } });
    }
    const body = await request.json().catch(() => ({}));
    if (path === '/error') {
      const minute = Math.floor(now / 60000);
      if (this.minute !== minute) { this.minute = minute; this.errors = 0; }
      if (++this.errors > 60) return new Response(null,{status:429});
      // Overwrite the oldest slot without reading the entire error history per report.
      const slot = (await storage.get('error-slot')) ?? 0;
      await storage.put({ ['error:'+slot]: { ...cleanReport(body), at:now }, 'error-slot':(slot+1)%200 });
      return new Response(null,{status:204});
    }
    if (path === '/chat') {
      if (!Array.isArray(body?.lines) || body.lines.length > 128) return new Response(null, { status: 400 });
      const records = {};
      for (const line of body.lines) {
        const text = chatText(line?.text);
        if (!text || !Number.isFinite(line.time) || line.time < now - RETENTION * DAY || line.time > now + 60000 ||
            !str(line.game) || !str(line.session)) continue;
        records[`chat:${String(Math.floor(line.time)).padStart(16, '0')}:${crypto.randomUUID()}`] = {
          time: line.time, game: str(line.game), code: str(line.code, 5), host: str(line.host, 128),
          name: str(line.name, 128), session: str(line.session), text,
        };
      }
      const count = Object.keys(records).length;
      if (count) { await storage.put(records); await this.trimChats(count); }
      return new Response(null, { status: 204 });
    }
    if (path === '/game') {
      // Legacy ID-less reports cannot be reconciled with a game record.
      if (str(body.id)) {
        const gameKey = `game:${body.id}`;
        let game = await storage.get(gameKey);
        if (!game) { await this.trim('game:', s => s.start, RECORD_CAP - 1); game = { id: str(body.id), code: str(body.code, 5), start: now, last: now, maxPlayers: 0, names: [] }; }
        const count = num(body.count, 16);
        // Preserve the only known day for older records before tracking daily presence.
        game.mpDays ||= game.maxPlayers >= 2 ? [date(game.start)] : [];
        if (count >= 2 && !game.mpDays.includes(today)) game.mpDays.push(today);
        game.maxPlayers = Math.max(game.maxPlayers, count);
        game.names = [...new Set([...game.names, ...(body.names || []).map(n => str(n))])].slice(0, 64);
        game.host = str(body.host) || game.host || '';
        game.last = now;
        if (!count) game.end = now;
        await storage.put(gameKey, game);
      }
      return new Response(null, { status: 204 });
    }
    if (path !== '/hit') return new Response(null, { status: 404 });
    const { hash, country } = body;
    const key = `day:${today}`, row = await storage.get(key) || empty();
    if (!body.event || body.event === 'start') {
      // A repeated start beacon for an existing session is idempotent.
      if (!body.sid || !await storage.get(`session:${body.sid}`)) {
        const visitorKey = `visitor:${today}:${hash}`, hits = await storage.get(visitorKey) || 0;
        if (hits >= 30 || (!hits && row.unique >= VISITOR_CAP)) return new Response(null, { status: 204 });
        if (!hits) row.unique++;
        row.visits++; row.countries[country] = (row.countries[country] || 0) + 1;
        await storage.put({ [visitorKey]: hits + 1, [key]: row });
      }
    }
    if (body.sid) {
      const sessionKey = `session:${body.sid}`;
      let s = await storage.get(sessionKey);
      if (!s && body.event !== 'start') return new Response(null, { status: 204 });
      if (!s) {
        await this.trim('session:', s => s.start, RECORD_CAP - 1);
        s = { id: body.sid, visitor: hash, country, start: now, last: now, activeMs: 0, seq: -1, vehicles: [], races: {}, mpGames: [], spans: [{ start: now, last: now }] };
      }
      if (body.seq <= s.seq) return new Response(null, { status: 204 });
      s.seq = body.seq;
      const previousActive = s.activeMs;
      s.activeMs = Math.max(s.activeMs, Math.min(body.activeMs, now - s.start, s.activeMs + Math.max(0, now - s.last)));
      creditPlay(s, s.activeMs - previousActive, now);
      const span = s.spans.at(-1);
      if (s.end != null && body.event !== 'end') {
        if (s.spans.length >= 256) s.spans.shift();
        s.spans.push({ start: now, last: now });
      } else span.last = now;
      s.last = now; s.end = body.event === 'end' ? now : null;
      s.offset = body.offset; s.screen = body.screen; s.browser = body.browser;
      s.vehicles = [...new Set([...s.vehicles, ...body.vehicles])].slice(0, 40);
      s.races = body.races; s.builder ||= body.builder; s.graphics = body.graphics;
      if (body.mp) {
        s.multiplayer = true; s.nickname = body.mp.nickname || s.nickname;
        const prev = s.mpGames.find(g => (g.id === body.mp.id && g.code === body.mp.code) || (!g.id && g.code === body.mp.code));
        if (prev) { prev.maxPlayers = Math.max(prev.maxPlayers, body.mp.maxPlayers); if (body.mp.id) prev.id = body.mp.id; }
        else if (s.mpGames.length < 32) s.mpGames.push(body.mp);
      }
      await storage.put(sessionKey, s);
    }
    return new Response(null, { status: 204 });
  }
  async alarm() {
    await this.trim('session:', s => s.start);
    await this.trim('game:', s => s.start);
    await this.trim('error:', r => r.at, 200);
    await this.trimChats();
    const cutoff = date(Date.now() - (RETENTION - 1) * DAY);
    for (const prefix of ['day:', 'visitor:']) {
      for (;;) {
        const expired = await this.ctx.storage.list({ prefix, end: `${prefix}${cutoff}`, limit: 128 });
        if (!expired.size) break;
        await this.ctx.storage.delete([...expired.keys()]);
      }
    }
    await this.ctx.storage.setAlarm(Date.now() + DAY);
  }
}

export async function hit(request, env) {
  const headers = { 'Access-Control-Allow-Origin': ORIGIN, Vary: 'Origin' };
  if (request.headers.get('Origin') !== ORIGIN) return new Response(null, { status: 403 });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' } });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers });
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400, headers });
  let text = '', bytes = 0;
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 8192) { await reader.cancel(); return new Response(null, { status: 413, headers }); }
    text += decoder.decode(value, { stream: true });
  }
  let b;
  try { b = JSON.parse(text + decoder.decode()); } catch { return new Response(null, { status: 400, headers }); }
  if (new URL(request.url).pathname === '/error') {
    if (typeof b?.message !== 'string') return new Response(null,{status:400,headers});
    const response = await statsObject(env).fetch(new Request('https://stats/error', { method:'POST', body:JSON.stringify(cleanReport(b)) }));
    return new Response(null,{status:response.status,headers});
  }
  if (!b || !idOK(b.v) || (b.event ? !['start', 'heartbeat', 'end'].includes(b.event) || !idOK(b.s) : typeof b.p !== 'string' || !b.p.startsWith('/') || b.p.length > 512)) return new Response(null, { status: 400, headers });
  // Stable keyed hash supports distinct visitors over the retention window; raw IDs are discarded.
  const hash = await hashOf(`${env.STATS_KEY || 'anonymous'}:${b.v}`);
  const country = /^[A-Z]{2}$/.test(request.cf?.country || '') ? request.cf.country : 'XX';
  const medals = b.races?.medals;
  const body = { hash, country, ...(b.event ? {
    sid: await hashOf(`${hash}:${b.s}`), event: b.event, seq: num(b.seq, 1e9), activeMs: num(b.activeMs, RETENTION * DAY),
    offset: Number.isFinite(b.offset) ? Math.max(-840, Math.min(840, b.offset)) : 0,
    screen: ['small', 'medium', 'large'].includes(b.screen) ? b.screen : 'unknown',
    browser: ['Chrome', 'Edge', 'Firefox', 'Safari'].includes(b.browser) ? b.browser : 'Other',
    vehicles: Array.isArray(b.vehicles) ? b.vehicles.filter(v => typeof v === 'string' && /^(car|bike|aircraft):[a-z0-9_-]{1,32}$/.test(v)).slice(0, 40) : [],
    races: { started: num(b.races?.started), finished: num(b.races?.finished), medals: { gold: num(medals?.gold), silver: num(medals?.silver), bronze: num(medals?.bronze) } },
    builder: b.builder === true, graphics: ['auto', 'low', 'medium', 'high', 'ultra'].includes(b.graphics) ? b.graphics : 'unknown',
    mp: b.mp && typeof b.mp === 'object' ? { id: str(b.mp.id), code: str(b.mp.code, 5), nickname: str(b.mp.nickname), maxPlayers: num(b.mp.maxPlayers, 16) } : null,
  } : {}) };
  await statsObject(env).fetch(new Request('https://stats/hit', { method: 'POST', body: JSON.stringify(body) }));
  return new Response(null, { status: 204, headers });
}

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const time = ms => ms == null ? '—' : new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));
const chatClock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'medium' });
// Legacy records have only a lifetime peak; their start day is the best available date.
const mpDays = game => game.mpDays ?? (game.maxPlayers >= 2 ? [date(game.start)] : []);
const duration = ms => `${(Math.max(0, ms || 0) / 60000).toFixed(1)} min`;
export function peakConcurrent(sessions, from, to) {
  const events = sessions.flatMap(s => (s.spans || [{ start: s.start, last: endOf(s) }]).flatMap(span => {
    const start = Math.max(from, span.start), end = Math.min(to, span.last);
    return end > start ? [[start, 1, s.visitor], [end, -1, s.visitor]] : [];
  })).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const visitors = new Map(); let peak = 0;
  for (const [, d, id] of events) {
    const n = (visitors.get(id) || 0) + d;
    if (n) visitors.set(id, n); else visitors.delete(id);
    peak = Math.max(peak, visitors.size);
  }
  return peak;
}
export function renderStats(rows, sessions = [], games = [], now = Date.now(), chats = [], errors = []) {
  sessions = [...sessions].sort((a, b) => b.start - a.start);
  games = [...games].sort((a, b) => b.start - a.start);
  const today = date(now), gameDays = new Map(games.map(g => [g, mpDays(g)]));
  const table = (headers, content) => `<div class="scroll"><table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${content || `<tr><td colspan="${headers.length}">No records yet</td></tr>`}</tbody></table></div>`;
  const tr = values => `<tr>${values.map(v => `<td>${v}</td>`).join('')}</tr>`;
  const logs = new Map(), gameStarts = new Map(games.map(g => [g.id, g.start]));
  for (const line of [...chats].sort((a, b) => a.time - b.time)) {
    if (!logs.has(line.game)) logs.set(line.game, []);
    logs.get(line.game).push(line);
  }
  const chatHTML = [...logs].sort((a, b) => (gameStarts.get(b[0]) ?? b[1][0].time) - (gameStarts.get(a[0]) ?? a[1][0].time)).map(([id, lines]) => {
    const first = lines[0];
    return `<details><summary>${esc(time(gameStarts.get(id) ?? first.time))} · ${esc(first.code)} · Host: ${esc(first.host)} (${lines.length} messages)</summary><p>Game: ${esc(id)}</p>${table(['Time', 'Player', 'Message'], lines.map(line => tr([esc(chatClock.format(line.time)), esc(line.name), esc(line.text)])).join(''))}</details>`;
  }).join('') || '<p>No chats yet</p>';
  const periods = [[1, 'Today'], [7, '7 days'], [30, '30 days']];
  const cards = periods.map(([days, label]) => {
    const first = rows[Math.min(days - 1, rows.length - 1)]?.day || date(now);
    const selected = sessions.filter(s => date(s.start) >= first), selectedGames = games.filter(g => gameDays.get(g).some(day => day >= first && day <= today));
    const play = sessions.reduce((sum, s) => sum + Object.entries(s.playByDay || { [date(s.start)]: s.activeMs }).filter(([day]) => day >= first).reduce((n, [, ms]) => n + ms, 0), 0);
    const from = dayStart(first);
    return `<section class="card"><h2>${label}</h2><dl>${[
      ['Visitors', new Set(selected.map(s => s.visitor)).size], ['Sessions', selected.length], ['Total play time', duration(play)],
      ['Average session length', duration(selected.length ? selected.reduce((sum, s) => sum + endOf(s) - s.start, 0) / selected.length : 0)],
      ['MP games with 2+ players', selectedGames.length], ['Peak concurrent players', peakConcurrent(sessions, from, now)],
    ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></section>`;
  }).join('');
  const daily = rows.slice(0, 30).map(r => ({ ...r, games: games.filter(g => gameDays.get(g).includes(r.day)).length, play: sessions.reduce((sum, s) => sum + (s.playByDay?.[r.day] ?? (date(s.start) === r.day ? s.activeMs : 0)), 0) }));
  const chartRows = [...daily].reverse(), maxVisits = Math.max(1, ...daily.map(r => r.visits)), maxPlay = Math.max(60000, ...daily.map(r => r.play));
  const chart = `<svg viewBox="0 0 960 220" role="img" aria-label="Daily visits (cyan) and play minutes (green), each scaled to its own maximum"><title>Daily visits and play time</title>${chartRows.map((r, i) => {
    const x = 12 + i * 31, vh = r.visits / maxVisits * 155, ph = r.play / maxPlay * 155;
    return `<g><title>${r.day}: ${r.visits} visits, ${duration(r.play)}</title><rect x="${x}" y="${175 - vh}" width="12" height="${vh}" class="visits-bar"/><rect x="${x + 13}" y="${175 - ph}" width="12" height="${ph}" class="play-bar"/>${i % 5 === 0 ? `<text x="${x}" y="200" font-size="12">${r.day.slice(5)}</text>` : ''}</g>`;
  }).join('')}</svg>`;
  const totals = daily.reduce((a, r) => ({ visits: a.visits + r.visits, unique: a.unique + r.unique, games: a.games + r.games, play: a.play + r.play }), { visits: 0, unique: 0, games: 0, play: 0 });
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Yamhill Racer private statistics</title>
<style>
 :root{color-scheme:dark;--bg:#08090b;--panel:#0f1115;--panel2:#141720;--line:#1d212a;--line2:#2a303b;--ink:#dfe4ea;--mute:#8a93a1;--dim:#5b6370;--accent:#4fd1e8;--ok:#3fb968;--bad:#f0574f;--warn:#e3a52c;--codex:#a99bff;--sans:-apple-system,BlinkMacSystemFont,"Inter","Segoe UI",system-ui,sans-serif;--mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,monospace}
*{box-sizing:border-box}html{background:var(--bg)}body{font:13px/1.45 var(--sans);-webkit-font-smoothing:antialiased;margin:0 auto;padding:28px 28px 60px;max-width:1500px;color:var(--ink);background:var(--bg)}h1{font-size:20px;font-weight:650;letter-spacing:.2px;margin:0 0 6px}h2{font-size:16px;font-weight:600;margin:28px 0 10px}.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:20px}.card{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:12px 14px}.card h2{margin:0 0 12px;color:var(--ink)}dl{display:grid;grid-template-columns:1fr auto;gap:7px 12px;margin:0}dt,p,small{color:var(--mute)}dd{margin:0;font:600 12px var(--mono);color:var(--ink);text-align:right}.scroll{overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:8px;max-height:75vh}table{border-collapse:collapse;width:100%;white-space:nowrap;font-size:12px}td,th{text-align:left;padding:6px 9px;border-bottom:1px solid var(--line);vertical-align:top}th{position:sticky;top:0;z-index:1;background:var(--panel2);color:var(--mute);font-weight:500}tbody tr:hover{background:var(--panel2)}tbody tr:last-child td{border-bottom:0}td{font-family:var(--mono);font-size:11.5px}td small{font-family:var(--sans);font-size:11px}p{line-height:1.5;margin:8px 0 12px}svg{display:block;width:100%;max-height:260px;background:var(--panel);border:1px solid var(--line);border-radius:8px}svg text{fill:var(--mute);font-family:var(--mono)}.yellow{color:var(--accent)}.green{color:var(--ok)}.visits-bar{fill:var(--accent)}.play-bar{fill:var(--ok)}@media(max-width:850px){.cards{grid-template-columns:1fr}body{padding:20px 12px 40px}}
</style>
<h1>Yamhill Racer private statistics</h1><p>All times Pacific (America/Los_Angeles). Anonymous estimates · last 60 days, up to ${RECORD_CAP.toLocaleString()} sessions and games.</p>
<div class="cards">${cards}</div>
<h2>Daily visits &amp; play time</h2><p><span class="yellow">● Visits (max ${maxVisits})</span> · <span class="green">● Play time (max ${duration(maxPlay)})</span>. Bars use separate scales.</p>${chart}
<h2>Sessions</h2><p>Newest first. End is the last report when no explicit end arrived. Duration includes hidden intervals; active minutes count visible time. Visitor and session counts use the Pacific start date; play time is credited on the day played. At most 500 sessions shown. All retained game records are shown.</p>
${table(['Start', 'End', 'Duration / active', 'Country', 'Player', 'Vehicles', 'Races started / finished', 'Multiplayer game / peak', 'Settings'], sessions.slice(0, 500).map(s => tr([
  time(s.start), `${time(endOf(s))}${s.end == null ? ' <small>(last report)</small>' : ''}`, `${duration(endOf(s) - s.start)} / ${duration(s.activeMs)}`,
  esc(s.country), esc(s.nickname || `anonymous #${s.visitor.slice(-4)}`), s.vehicles.map(esc).join('<br>') || '—',
  `${s.races.started || 0} / ${s.races.finished || 0}<br><small>${Object.entries(s.races.medals || {}).map(([k, v]) => `${esc(k)}: ${v}`).join(' · ')}</small>`,
  s.mpGames.map(g => `${esc(g.code || g.id)} / ${g.maxPlayers}<br><small>${esc(g.id)}</small>`).join('<br>') || '—',
  `${esc(s.graphics)} graphics${s.builder ? '<br>Builder used' : ''}<br><small>${esc(s.browser)} · ${esc(s.screen)} · TZ offset ${esc(s.offset)} min west of UTC</small>`,
])).join(''))}
<h2>Multiplayer games</h2>${table(['Start', 'End', 'Game', 'Host nickname', 'Max players', '2+ player days (Pacific)', 'Player nicknames', 'Duration'], games.map(g => tr([
  time(g.start), `${time(g.end ?? g.last)}${g.end == null ? ' <small>(last report)</small>' : ''}`, `${esc(g.code)}<br><small>${esc(g.id)}</small>`, esc(g.host || 'anonymous'), g.maxPlayers, gameDays.get(g).map(esc).join('<br>') || '—', (g.names || []).map(esc).join(', '), duration((g.end ?? g.last) - g.start),
])).join(''))}
<h2>Game errors</h2>
${table(['Received','Message','File','Line','Column','Build','Graphics','Vehicle','Browser'], errors.sort((a,b) => b.at-a.at).map(r => tr([time(r.at),r.message,r.file,r.line,r.column ?? '',r.version,r.graphics,r.vehicle,r.browser].map(esc))).join(''))}
<h2>Chats</h2><p>Newest games first. Messages are retained for ${RETENTION} days, up to ${CHAT_CAP.toLocaleString()} messages in total.</p>${chatHTML}
<h2>Per day</h2><p>Visits are page loads; daily unique totals count visitor-days. MP games are counted when at least two players are in the same game: once per game per Pacific day, derived from the retained game records above. Summary cards count distinct games in each period. Older records use the start day when daily presence was unavailable. Only visit counters survive detail-record caps.</p>
${table(['Date (Pacific)', 'Visits', 'Unique visitors', 'MP games', 'Play time'], daily.map(r => tr([r.day, r.visits, r.unique, r.games, duration(r.play)])).join('') + tr(['30-day totals', totals.visits, totals.unique, totals.games, duration(totals.play)]))}
<h2>Top countries (visits)</h2>${table(['Country', 'Visits'], Object.entries(daily.reduce((a, r) => { for (const [k, v] of Object.entries(r.countries)) a[k] = (a[k] || 0) + v; return a; }, {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => tr([esc(k), v])).join(''))}
<p>No IP addresses, exact screen sizes, full user agents, locations, or driving coordinates are stored. Clearing browser storage creates a new visitor.</p></html>`;
}
