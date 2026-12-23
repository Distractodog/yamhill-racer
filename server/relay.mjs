import { validRound } from '../game/src/mp/round.js';
import { validShot, validHit } from '../game/src/weaponswire.js';
import { chatText } from '../game/src/mp/chatwire.js';
import { LobbyState } from './lobby.mjs';
import { validChunk, acceptChunk } from '../game/src/builder/wire.js';
// Transport-independent protocol. Clients provide send(JSON text) and close(code, reason).
export const HOST_GRACE = 30000;
export const MAX_PLAYERS = 16;
export const MAX_MESSAGE_BYTES = 16384;
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
const ID = /^[A-Za-z0-9_-]{12}$/;
const RACES = new Set(['invite', 'invite-reply', 'race-start', 'race-progress', 'race-finish', 'race-cancel']);
export function roomAddress(url) {
  const u = new URL(url);
  const match = /^\/room\/([^/]+)$/.exec(u.pathname);
  const code = match?.[1];
  const id = u.searchParams.get('id');
  return CODE.test(code || '') && ID.test(id || '') ? { code, id } : null;
}
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const skinOK = skin => object(skin) && ['car', 'bike', 'jet'].includes(skin.vehicle) &&
  new TextEncoder().encode(JSON.stringify(skin)).length <= 1024;

export class Room {
  constructor(code, { now = Date.now, admission = new LobbyState({ now }), onChat = () => {} } = {}) {
    this.code = code;
    this.now = now; this.admission = admission;
    this.onChat = onChat;
    this.clients = new Map();
    this.passes = new Map();
    this.removed = new Set();
    this.passRevision = 0;
    this.world = null;
    this.layout = null; this.layoutPending = null;
  }
  get info() { return { id: this.code, players: this.players.length, max: MAX_PLAYERS,
    name: this.host?.player.name, created: this.host?.created, seen: this.host?.heartbeat ?? this.host?.created, anyone: !!this.host?.anyone }; }
  get host() { return [...this.clients.values()].find(s => s.player?.host); }
  get players() { return [...this.clients.values()].filter(s => s.player).map(s => s.player); }
  get deadline() {
    const deadlines = [...this.clients.values()].map(s => s.expires).filter(Number.isFinite);
    for (const pass of this.passes.values()) if (pass.until) deadlines.push(pass.until);
    if (this.host) deadlines.push((this.host.heartbeat ?? this.host.created ?? 0) + HOST_GRACE);
    return deadlines.length ? Math.min(...deadlines) : Infinity;
  }
  fullFor(id) {
    let taken = this.players.length;
    for (const [guest,pass] of this.passes) if (pass.until && guest !== id) taken++;
    return taken >= MAX_PLAYERS;
  }
  connect(id, client) {
    this.expire();
    if (!ID.test(id)) return this.reject(client, 'invalid-id');
    if ([...this.clients.values()].some(s => s.id === id)) return this.reject(client, 'duplicate-id');
    if (this.fullFor(id) || this.clients.size >= 64) return this.reject(client, 'full');
    this.clients.set(client, { id, player: null, lastState: null, key: crypto.randomUUID() });
    return true;
  }
  // Attachments are trusted adapter data, never accepted from a wire message.
  restore(client, session) { this.clients.set(client, structuredClone(session)); }
  session(client) { return this.clients.get(client); }
  send(client, msg) {
    try { client.send(JSON.stringify(msg)); } catch { /* Transport close/error performs cleanup. */ }
  }
  close(client, reason) { try { client.close(1000, reason); } catch { /* Already closed. */ } }
  reject(client, reason) {
    this.send(client, { t: 'closed', reason });
    this.close(client, reason);
    return false;
  }
  broadcast(msg, except, hostOnly = false) {
    for (const [client, session] of this.clients) {
      if (session.player && client !== except && (!hostOnly || session.player.host)) this.send(client, msg);
    }
  }
  roster() { this.broadcast({ t: 'roster', party: 1, ...(this.host?.earth && { earth: this.host.earth }), created: this.host?.created, players: this.players, weapons: this.host?.weapons !== false }); }
  receive(client, text) {
    this.expire(); // A late heartbeat cannot revive an expired host.
    const session = this.clients.get(client);
    if (!session) return;
    let msg;
    try {
      if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_MESSAGE_BYTES) return;
      msg = JSON.parse(text);
    } catch { return; }
    if (!object(msg) || typeof msg.t !== 'string') return;
    if (msg.t === 'leave') { this.leave(client); this.close(client, 'left'); return; }
    if (session.claiming) return;
    if (!session.player) {
      if (session.pending) return; // One outstanding request, no game traffic before admission.
      if (msg.t === 'resume') {
        const pass = this.passes.get(session.id);
        if (!this.host || !pass?.until || pass.until <= this.now() || pass.token !== msg.token)
          return this.removeRejected(client, 'resume-expired');
        session.pending = { name:pass.name, skin:pass.skin };
        session.party = true;
        this.admit(client, false, pass);
        return;
      }
      if (!['hello', 'join-request'].includes(msg.t)) return this.removeRejected(client, 'hello-required');
      if (typeof msg.name !== 'string' || msg.name.length > 128 || !CODE.test(msg.code || '') ||
          typeof msg.host !== 'boolean' || !skinOK(msg.skin)) return this.removeRejected(client, 'invalid-hello');
      if (msg.host && (msg.t !== 'hello' || this.host || msg.code !== this.code)) return this.removeRejected(client, 'host-conflict');
      if (msg.host && msg.earth) {
        const { lat, lon } = msg.earth;
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180)
          return this.removeRejected(client, 'invalid-hello');
        session.earth = { lat, lon };
      }
      if (!msg.host && this.host?.earth && msg.earthVersion !== 1)
        return this.removeRejected(client, 'Update the game to join this Earth place.');
      if (!msg.host && !this.host) return this.removeRejected(client, 'no-host');
      if (!msg.host && msg.invite != null && msg.invite !== this.host.created) return this.removeRejected(client, 'no-host');
      if (!msg.host && msg.t !== 'join-request') return this.removeRejected(client, 'approval-required');
      if (!msg.host && msg.party === 1 && (msg.name.trim().length < 2 || msg.name.length > 16))
        return this.removeRejected(client,'invalid-hello');
      if (!msg.host) {
        const reason = this.admission.claim(session.id, session.key);
        if (reason) return this.removeRejected(client, reason);
      }
      if (!msg.host && msg.party === 1) session.party = true;
      session.pending = { name: msg.name, skin: msg.skin };
      if (msg.host) { session.created = this.now(); session.heartbeat = session.created; session.anyone = false; session.weapons = true; this.admit(client, true); }
      else if (this.host.anyone && msg.invite == null && !this.removed.has(session.id)) this.admit(client);
      else {
        session.expires = this.now() + 30000;
        this.send(client, { t: 'join-pending', name: this.host.player.name });
        this.broadcast({ t: 'join-request', id: session.id, name: msg.name, expires: session.expires }, client, true);
      }
      return;
    }
    const srvT = this.now();
    if (msg.t === 'watch' && typeof msg.on === 'boolean') {
      if (msg.on === !!session.player.watching) return;
      if (msg.on && srvT - (session.lastWatch ?? -Infinity) < 500) {
        this.send(client, { t:'watch-refused' }); return;
      }
      session.lastWatch = srvT; session.player.watching = msg.on;
      this.roster(); return;
    }
    if (session.player.watching && (RACES.has(msg.t) || ['state','shot','hit','wrecked','tree-break'].includes(msg.t))) return;
    const forwarded = { ...msg, from: session.id, srvT };
    if (['join-accept', 'join-decline'].includes(msg.t) && session.player.host) {
      this.expire();
      const target = [...this.clients].find(([, s]) => s.id === msg.id && s.pending);
      if (target) { if (msg.t === 'join-accept') this.admit(target[0]); else this.decline(target[0]); }
    } else if (msg.t === 'join-policy' && session.player.host && typeof msg.anyone === 'boolean') {
      session.anyone = msg.anyone;
      this.send(client, { t: 'join-policy', anyone: session.anyone });
    } else if (msg.t === 'weapons-policy' && session.player.host && typeof msg.enabled === 'boolean') {
      session.weapons = msg.enabled;
      this.broadcast({ t: 'weapons-policy', enabled: session.weapons });
    } else if (msg.t === 'heartbeat' && session.player.host) {
      session.heartbeat = srvT;
    } else if (msg.t === 'ping') {
      this.send(client, { t: 'pong', c: msg.c, srvT });
    } else if (msg.t === 'state') {
      if (session.lastState !== null && srvT - session.lastState < 25) return;
      session.lastState = srvT;
      this.broadcast(forwarded, client);
    } else if (msg.t === 'skin' && skinOK(msg.skin)) {
      session.player.skin = msg.skin;
      this.broadcast(forwarded, client);
      this.roster();
    } else if (msg.t === 'world' && session.player.host) {
      if (!['host', 'own'].includes(msg.mode) || !object(msg.settings)) return;
      this.world = forwarded;
      this.broadcast(forwarded);
    } else if (msg.t === 'layout' && session.player.host && validChunk(msg)) {
      const { pending, complete } = acceptChunk(this.layoutPending, { t: 'layout', revision: msg.revision, index: msg.index, total: msg.total, data: msg.data, from: session.id, srvT });
      this.layoutPending = pending;
      if (complete) { this.layout = complete; for (const chunk of complete) this.broadcast(chunk, client); }
    } else if (msg.t === 'kick' && session.player.host) {
      const target = [...this.clients].find(([, s]) => s.id === msg.id && s.player && !s.player.host);
      if (!target) return;
      this.send(target[0], { t: 'kicked' });
      // A kick invalidates the pass. Even in an open room only the host can readmit this ID.
      this.removed.add(msg.id);
      this.leave(target[0]);
      this.close(target[0], 'kicked');
    } else if (msg.t === 'round' && session.player.host) {
      if (srvT - (session.lastRound ?? -Infinity) < 100 || !validRound(msg.value)) return;
      session.lastRound = srvT;
      this.broadcast({t:'round',value:msg.value,from:session.id,srvT});
    } else if (msg.t === 'chat') {
      const text = chatText(msg.text);
      if (!text) return;
      // A three-token bucket expressed as one refill timestamp (one token per 1000 ms).
      // Keeping only this integer also leaves room in the 2 KiB hibernation attachment.
      const next = Math.max(srvT - 2000, session.chatNext ?? -Infinity);
      if (next > srvT) return;
      session.chatNext = next + 1000;
      const line = { t: 'chat', from: session.id, name: session.player.name, text, srvT };
      this.broadcast(line);
      this.onChat(line);
    } else if (msg.t === 'shot') {
      if (this.host?.weapons === false || !validShot(msg)) return;
      // A guided shot names an admitted player other than the shooter.
      if (msg.k === 'guided' && (msg.to === session.id || !this.players.some(p => p.id === msg.to))) return;
      // Token bucket survives Durable Object hibernation in the session attachment.
      const tokens = Math.min(24, (session.shotTokens ?? 24) + Math.max(0, srvT - (session.shotTime ?? srvT)) * .018);
      session.shotTime = srvT;
      if (tokens < 1) { session.shotTokens = tokens; return; }
      // Flares also spend a small bucket of their own: 6 salvos, one more every 5 s.
      if (msg.k === 'flare') {
        const flares = Math.min(6, (session.flareTokens ?? 6) + Math.max(0, srvT - (session.flareTime ?? srvT)) * .0002);
        session.flareTime = srvT;
        if (flares < 1) { session.flareTokens = flares; session.shotTokens = tokens; return; }
        session.flareTokens = flares - 1;
      }
      session.shotTokens = tokens - 1;
      const shot = { t: 'shot', k: msg.k, n: msg.n, p: msg.p, v: msg.v, from: session.id, srvT };
      if (msg.k === 'guided') shot.to = msg.to;
      this.broadcast(shot, client);
    } else if (msg.t === 'hit') {
      if (this.host?.weapons === false || !validHit(msg) || msg.to === session.id) return;
      const target = [...this.clients].find(([, s]) => s.id === msg.to && s.player);
      if (!target) return;
      const tokens = Math.min(64, (session.hitTokens ?? 64) + Math.max(0, srvT - (session.hitTime ?? srvT)) * .048);
      session.hitTime = srvT;
      if (tokens < 1) { session.hitTokens = tokens; return; }
      session.hitTokens = tokens - 1;
      this.send(target[0], { t: 'hit', to: msg.to, k: msg.k, n: msg.n, d: msg.d, p: msg.p, from: session.id, srvT });
    } else if (msg.t === 'wrecked') {
      if (this.host?.weapons === false || !this.players.some(p => p.id === msg.by) || msg.by === session.id) return;
      if (srvT - (session.lastWreck ?? -Infinity) < 3000) return;
      session.lastWreck = srvT;
      this.broadcast({ t: 'wrecked', from: session.id, by: msg.by, srvT }, client);
    } else if (msg.t === 'tree-break') {
      if (typeof msg.id !== 'string' || !/^-?\d{1,3}_-?\d{1,3}:\d{1,6}$/.test(msg.id)) return;
      this.broadcast({ t: 'tree-break', id: msg.id, from: session.id, srvT });
    } else if (msg.t === 'tree-sync' && session.player.host) {
      if (!Array.isArray(msg.trees) || msg.trees.length > 128 || !msg.trees.every(tree => object(tree) &&
        typeof tree.id === 'string' && /^-?\d{1,3}_-?\d{1,3}:\d{1,6}$/.test(tree.id) &&
        Number.isFinite(tree.remainingMs) && tree.remainingMs > 0 && tree.remainingMs <= 300000)) return;
      const target = [...this.clients].find(([, s]) => s.id === msg.to && s.player && !s.player.host);
      if (target) this.send(target[0], { t: 'tree-sync', to: msg.to, from: session.id, srvT,
        trees: msg.trees.map(({ id, remainingMs }) => ({ id, remainingMs })) });
    } else if (RACES.has(msg.t)) {
      // Replay only terminal events missed during the short outage.
      if (['race-finish','race-cancel'].includes(msg.t) && typeof msg.inviteId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(msg.inviteId)) {
        for (const pass of this.passes.values()) if (pass.until && pass.missed.length < 16) {
          pass.missed.push({ t:msg.t, inviteId:msg.inviteId, time:typeof msg.time === 'number' ? msg.time : 0, from:session.id, srvT });
          this.passRevision++;
        }
      }
      this.broadcast(forwarded);
    }
  }
  admit(client, host = false, resumed = null) {
    const s = this.session(client); if (!s?.pending) return;
    if (this.fullFor(s.id)) return this.removeRejected(client, 'full');
    s.player = { id: s.id, ...s.pending, host };
    this.finishRequest(s);
    if (host) delete s.key; // Hosts never claim a Lobby request; their admission key is now unused.
    if (this.removed.delete(s.id)) this.passRevision++;
    if (this.passes.get(s.id)?.until && !resumed) this.broadcast({t:'left', id:s.id});
    if (this.passes.delete(s.id)) this.passRevision++;
    if (s.party) {
      const token = crypto.randomUUID();
      this.passes.set(s.id, { token }); this.passRevision++;
      this.send(client, { t:'pass', token });
    }
    this.broadcast({ t: 'joined', player: s.player, ...(resumed && { resumed:true }) }, client);
    this.roster();
    if (resumed) for (const msg of resumed.missed) this.send(client,msg);
    if (this.world) this.send(client, this.world);
    if (this.layout) for (const chunk of this.layout) this.send(client, chunk);
  }
  finishRequest(s) {
    if (!s?.pending) return;
    this.admission.release(s.id, s.key);
    if (s.expires) this.broadcast({ t: 'join-resolved', id: s.id }, null, true);
    delete s.pending; delete s.expires;
  }
  decline(client) {
    this.send(client, { t: 'join-declined', name: this.host?.player.name || 'The host' });
    this.removeRejected(client, 'declined');
  }
  expire() {
    for (const [id,pass] of this.passes) if (pass.until && pass.until <= this.now()) {
      this.passes.delete(id); this.passRevision++;
      this.broadcast({ t:'left', id });
    }
    const host = [...this.clients].find(([, s]) => s.player?.host);
    // Missing timestamps on legacy attachments fail closed, rather than gaining a new lease on wake.
    if (host && (!Number.isFinite(host[1].heartbeat ?? host[1].created) ||
        (host[1].heartbeat ?? host[1].created) + HOST_GRACE <= this.now())) {
      this.leave(host[0]);
      this.reject(host[0], 'host-expired');
    }
    for (const [client, s] of this.clients) if (s.expires && s.expires <= this.now()) this.decline(client);
  }
  removeRejected(client, reason) {
    this.finishRequest(this.session(client));
    this.clients.delete(client);
    return this.reject(client, reason);
  }
  leave(client, dropped = false) {
    const session = this.clients.get(client);
    if (!session) return;
    this.finishRequest(session);
    this.clients.delete(client);
    if (session.player?.host) {
      this.removed.clear(); this.passes.clear(); this.passRevision++;
      this.world = null;
      this.layout = null; this.layoutPending = null;
      const remaining = [...this.clients.keys()];
      for (const s of this.clients.values()) this.finishRequest(s);
      this.clients.clear(); // Remove before close callbacks can reenter.
      for (const peer of remaining) this.reject(peer, 'host-left');
    } else if (session.player) {
      const pass = this.passes.get(session.id);
      const resume = pass && dropped;
      if (resume) Object.assign(pass, { until:this.now()+15000, name:session.player.name, skin:session.player.skin, missed:[] });
      else this.passes.delete(session.id);
      this.passRevision++;
      this.broadcast({ t:'left', id:session.id, ...(resume && { until:pass.until }) });
      this.roster();
    }
  }
}
