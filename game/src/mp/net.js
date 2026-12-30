// Transport only: importing this module never opens a socket or starts a timer.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
function storageDefault() { try { return globalThis.localStorage; } catch { return null; } }
function randomText(length) {
  const bytes = new Uint8Array(length);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join('');
}
function error(reason) { return Object.assign(new Error(reason), { reason }); }
export const LOCAL_RELAY = 'ws://127.0.0.1:8787', DEPLOYED_RELAY = 'wss://yamhill-racer-relay.yamhill-racer.workers.dev';
// window.YR_MP_RELAY, else ?relay=ws(s)://… on the page URL (testing), else the local stand-in for a page served from
// 127.0.0.1 / localhost (or no page: Node tools) and the deployed Cloudflare relay everywhere else
export function defaultRelay(win = globalThis.window) {
  if (win?.YR_MP_RELAY) return win.YR_MP_RELAY;
  let query = null; try { query = new URLSearchParams(win?.location?.search || '').get('relay'); } catch {}
  if (query && /^wss?:\/\/[^\s]+$/i.test(query)) return query;
  const host = win?.location?.hostname;
  return !win?.location || host === '127.0.0.1' || host === 'localhost' ? LOCAL_RELAY : DEPLOYED_RELAY;
}

// The few extra numbers other players need to animate this vehicle the way its driver sees it (mp/remotes.js reads
// them back with the same names; anything missing there falls back to a guess from the motion). Short keys, rounded,
// zeros left out:
//   st steer · th throttle (the jet: its lever) · br brake · hb handbrake · dr drifting · sl slip · la / lo sideways /
//   forward acceleration (body roll / pitch) · sf surface · w per-wheel spring compression in cm (-1 = in the air) ·
//   hi impact speed / ld landing strength (sound effects) · ws per-wheel surface (only when one differs from sf) · ow skimming water · wd water depth ·
//   tank: ty turret yaw · tp barrel elevation (optional radians)
//   bike: ln lean · pr pitch rate · wl wheelie · jet: md mode g|a|c · gr gear out 0..1 · ab air-brake flag · jc [pitch, roll, yaw] stick ·
//   wk how a crash began [seed, reason, place 3, attitude 4, speed 3, turning 3]
const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100;
export function animState(v) {
  const a = {}; if (!v) return a;
  const inp = v.input || {}, kind = v.kind;
  const put = (k, x, round = r2) => { if (Number.isFinite(x)) { x = round(x); if (x) a[k] = x; } };
  put('st', v.steer);
  put('th', kind === 'jet' ? v.throttle : inp.throttle);
  if (kind !== 'jet') { put('br', inp.brake); if (inp.handbrake) a.hb = 1; }
  if (v.combatProtected) a.cp = 1;
  if (v.combatWreck) a.cw = 1;
  if (v.drifting) a.dr = 1;
  put('hi', v.hit, r1); put('ld', v.landing);
  put('sl', v.slip); put('la', v.latAcc, r1); put('lo', v.lonAcc, r1);
  put('sf', v.surface, Math.round);
  if (Array.isArray(v.wheels) && v.wheels.length) {
    a.w = v.wheels.map(w => w.contact && Number.isFinite(w.comp) ? Math.round(w.comp * 100) : -1);
    if (v.wheels.some(w => (w.surf | 0) !== (a.sf || 0))) a.ws = v.wheels.map(w => w.surf | 0);
  }
  if (v.onWater) a.ow = 1;
  put('wd', v.waterDepth);
  if (kind === 'car' && v.type === 'tank') {
    put('ty', v.mesh?.userData.turret?.rotation.y);
    put('tp', -(v.mesh?.userData.barrel?.rotation.x || 0));
  }
  if (kind === 'bike') { put('ln', v.lean); put('pr', v.pitchRate, r1); if (v.wheelie) a.wl = 1; }
  if (kind === 'jet') {
    a.md = v.mode === 'air' ? 'a' : v.mode === 'crashed' ? 'c' : 'g';
    // the first half second of a crash: the few numbers it began with, so others see the same parts come off (mp/remotes.js)
    const c = v.mode === 'crashed' && v.wreck && v.crashT < .5 && v.crashNote;
    if (c) a.wk = [c.s, c.r, ...c.p.map(r2), ...c.q.map(x => Math.round(x * 1e4) / 1e4), ...c.v.map(r2), ...c.w.map(r2)];
    put('gr', v.gear);
    if (v.braking) a.ab = 1;
    const J = inp.jet; if (J && (J.pitch || J.roll || J.yaw)) a.jc = [r2(J.pitch || 0), r2(J.roll || 0), r2(J.yaw || 0)];
  }
  return a;
}

// The tuning other players' copies of this vehicle are drawn with (what Car / Bike syncMesh read from `t`): car rl
// spring rest length, sl steering lock; bike tr suspension travel. Sent in the skin, so only when it changes.
export function animTuning(v) {
  const t = v?.t, out = {}, r3 = x => Math.round(x * 1000) / 1000;
  const put = (k, x) => { if (Number.isFinite(x)) out[k] = r3(x); };
  if (t && v.kind === 'car') { put('rl', t.restLength); put('sl', t.steerLock); }
  if (t && v.kind === 'bike') put('tr', t.travel);
  return out;
}

export class Net {
  constructor({ WebSocketImpl = globalThis.WebSocket, storage = storageDefault(), relay,
    clock = () => Date.now(), timers = globalThis, fetchImpl = globalThis.fetch } = {}) {
    this._fetch = fetchImpl?.bind(globalThis); this._WebSocket = WebSocketImpl; this._storage = storage; this._relay = relay;
    this._clock = clock; this._timers = timers; this._events = new Map();
    const read = (key, valid, fallback) => {
      let value; try { value = storage?.getItem(key); } catch {}
      if (!valid(value)) value = fallback();
      try { storage?.setItem(key, value); } catch {}
      return value;
    };
    this.me = {
      id: read('yr-mp-id-1', v => typeof v === 'string' && /^[A-Za-z0-9]{12}$/.test(v), () => randomText(12)),
      code: read('yr-mp-code-1', v => CODE.test(v), () => randomText(5)),
      name: read('yr-mp-name-1', v => validName(v) && !/^Racer\d{3}$/.test(v.trim()), () => ''),
    };
    if (!this.me.name) try { storage?.removeItem('yr-mp-name-1'); } catch {}
    this.weaponsEnabled = true; this.inGame = false; this.isHost = false; this.roomCode = null; this.players = new Map();
    this._offset = 0; this._pings = new Map(); this._socket = null; this._pending = null;
    this._heartbeatTimer = null; this._stateTimer = null; this._pingTimer = null; this._timeout = null; this._retryTimer = null;
    this._source = () => null; this._skinSignature = ''; this._retried = false;
  }

  // Main supplies the live player proxy and the getters returned by cosmetics/glidercolors.
  // Read only at 15 Hz while connected, including colours changed without storage access.
  setVehicleSource(source) { this._source = source; }
  setName(name) {
    const value = String(name ?? '').trim();
    this.me.name = validName(value) ? value : '';
    try { if (this.me.name) this._storage?.setItem('yr-mp-name-1', this.me.name); else this._storage?.removeItem('yr-mp-name-1'); } catch {}
    // The wire protocol carries names in hello; the new name applies on the next connection.
  }
  on(type, fn) {
    if (!this._events.has(type)) this._events.set(type, new Set());
    this._events.get(type).add(fn);
    return () => this.off(type, fn);
  }
  off(type, fn) { this._events.get(type)?.delete(fn); }
  _emit(type, message) {
    for (const fn of [...(this._events.get(type) || [])]) {
      try { fn(message); } catch (e) { console.error('Multiplayer event handler:', e); }
    }
  }
  now() { return this._clock() + this._offset; }
  async listGames() {
    const relay = (this._relay ?? defaultRelay()).replace(/^ws/, 'http').replace(/\/$/, '');
    const controller = new AbortController();
    const timeout = this._timers.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await this._fetch(`${relay}/lobby`, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw error('lobby-unavailable');
      const data = await response.json();
      if (!Array.isArray(data.games)) throw error('lobby-unavailable');
      return data.games;
    } finally { this._timers.clearTimeout(timeout); }
  }

  requestJoin(id, invite) { return this.join(id, invite); }
  host() { return this._start(this.me.code, true); }
  join(code, invite) {
    code = String(code ?? '').trim().toUpperCase();
    if (!CODE.test(code)) return Promise.reject(error('invalid-code'));
    return this._start(code, false, invite);
  }
  _start(code, host, invite) {
    this.leave();
    this.invite = invite; this.party = false; this.weaponsEnabled = true; this.roomCode = code; this.isHost = host; this._retried = false; this._offset = 0;
    return new Promise((resolve, reject) => {
      this._pending = { resolve, reject };
      this._connect();
    });
  }
  _connect() {
    let socket;
    try {
      const relay = this._relay ?? defaultRelay();
      socket = new this._WebSocket(`${relay.replace(/\/$/, '')}/room/${this.roomCode}?id=${encodeURIComponent(this.me.id)}`);
    } catch { this._end('connection-failed'); return; }
    this._socket = socket;
    this._timeout = this._timers.setTimeout(() => {
      if (this._socket === socket) this._end('timeout');
    }, this._pass ? Math.max(1,this._until-this._clock()) : this.isHost ? 10000 : 40000);
    socket.onopen = () => {
      if (socket !== this._socket) return;
      const skin = this._skin();
      this._skinSignature = JSON.stringify(skin);
      if (this._pass) { this._write({ t:'resume', token:this._pass }); return; }
      this.earthRoom = this.isHost ? this.earthOrigin?.() : null;
      this._write({ ...(!this.isHost && {party:1, earthVersion:1}), ...(this.earthRoom && { earth:this.earthRoom }), t: this.isHost ? 'hello' : 'join-request', name: this.me.name, code: this.me.code, host: this.isHost, skin, invite: this.invite });
    };
    socket.onmessage = event => {
      if (socket !== this._socket) return;
      let msg; try { msg = JSON.parse(event.data); } catch { return; }
      if (!msg || typeof msg.t !== 'string') return;
      this._receive(msg);
    };
    socket.onerror = () => {
      // Browsers also close failed sockets; handle fakes/platforms that only report error.
      if (socket === this._socket) this._drop('connection-failed');
    };
    socket.onclose = () => { if (socket === this._socket) this._drop('connection-lost'); };
  }
  _receive(msg) {
    if (msg.t === 'pass') { this._pass = msg.token; return; }
    if (msg.t === 'stats-game') this.statsGameId = msg.id;
    if (msg.t === 'join-declined') {
      this._emit(msg.t, msg); this._end('declined'); return;
    }
    if (msg.t === 'closed' && msg.reason === 'duplicate-id' && this._until) return this._drop(msg.reason);
    if (msg.t === 'closed' || msg.t === 'kicked') {
      this._emit(msg.t, msg);
      this._end(msg.reason || msg.t);
      return;
    }
    if (msg.t === 'weapons-policy' && typeof msg.enabled === 'boolean') this.weaponsEnabled = msg.enabled;
    if (msg.t === 'roster' && Array.isArray(msg.players)) {
      if (!this.inGame && this.isHost && this.earthRoom && !msg.earth)
        return this._end('This server does not support Earth places yet.');
      if (!this.inGame) this.earthRoom = msg.earth;
      this.party = msg.party === 1; this.created = msg.created;
      this.weaponsEnabled = msg.weapons !== false;
      this.players.clear();
      for (const p of msg.players) if (p && typeof p.id === 'string') this.players.set(p.id, p);
      if (!this.inGame && this.players.has(this.me.id)) {
        this.inGame = true; this._until = 0;
        if (this._pass) this._retried = false;
        if (this._terminal) { this.send(this._terminal); this._terminal = null; }
        this._timers.clearTimeout(this._timeout); this._timeout = null;
        this._pending?.resolve(); this._pending = null;
        this._stateTimer = this._timers.setInterval(() => this._tick(), 1000 / 15);
        this._pingTimer = this._timers.setInterval(() => this._ping(), 5000);
        this._ping();
        if (this.isHost) this._heartbeatTimer = this._timers.setInterval(() => this.send({ t: 'heartbeat' }), 10000);
        this._emit('connected', { roomCode: this.roomCode, isHost: this.isHost });
      }
    } else if (msg.t === 'joined' && msg.player) this.players.set(msg.player.id, msg.player);
    else if (msg.t === 'left') this.players.delete(msg.id);
    else if (msg.t === 'pong' && this._pings.has(msg.c) && Number.isFinite(msg.srvT)) {
      this._offset = msg.srvT - (this._pings.get(msg.c) + this._clock()) / 2;
      this._pings.delete(msg.c);
    } else if (msg.t === 'ping') this.send({ t: 'pong', c: msg.c });
    this._emit(msg.t, msg);
  }
  _ping() {
    const c = this._clock();
    this._pings.clear(); this._pings.set(c, c);
    this.send({ t: 'ping', c });
  }
  _skin(sample = this._source()) {
    const kind = sample?.kind || sample?.vehicle?.kind || 'car';
    const tune = animTuning(sample?.vehicle);
    const type = sample?.type || sample?.vehicle?.type || (kind === 'car' ? 'race' : kind === 'bike' ? 'dirt' : undefined);
    return { vehicle: kind, ...(type ? { type } : {}), colors: sample?.colors || {}, glider: sample?.glider || {}, ...(Object.keys(tune).length ? { tune } : {}) };
  }
  _tick() {
    if (this.watching || !this.inGame) return;
    const sample = this._source(), vehicle = sample?.vehicle;
    const skin = this._skin(sample), signature = JSON.stringify(skin);
    if (signature !== this._skinSignature && this.send({ t: 'skin', skin })) this._skinSignature = signature;
    if (!vehicle) return;
    const p = vehicle.pos, q = vehicle.quat, vel = vehicle.vel;
    if (!p || !q || !vel) return;
    const state = { t: 'state', ...(sample.busy && {busy:true}), v: skin.vehicle, p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w],
      grounded: !!vehicle.grounded, mode: vehicle.kind === 'jet' ? vehicle.mode : undefined,
      ghostUntil: Number.isFinite(vehicle.ghostUntil) ? vehicle.ghostUntil : 0,
      vel: [vel.x, vel.y, vel.z], glide: !!vehicle.glide?.active, ts: this.now(), ...animState(vehicle) };
    if ([...state.p, ...state.q, ...state.vel].every(Number.isFinite)) this.send(state);
  }
  _write(msg) {
    if (this._socket?.readyState !== 1) return false;
    // Drop stale state under back pressure rather than queueing minutes of old positions.
    if (msg.t === 'state' && this._socket.bufferedAmount > 65536) return false;
    try { this._socket.send(JSON.stringify(msg)); return true; } catch { return false; }
  }
  send(msg) {
    if (!this.inGame && this._until && ['race-finish','race-cancel'].includes(msg.t)) this._terminal = msg;
    return this.inGame && this._write(msg);
  }
  _clearConnection() {
    this._timers.clearInterval(this._heartbeatTimer); this._heartbeatTimer = null;
    this._timers.clearInterval(this._stateTimer); this._timers.clearInterval(this._pingTimer);
    this._timers.clearTimeout(this._timeout);
    this._stateTimer = this._pingTimer = this._timeout = null;
    this._pings.clear();
    const socket = this._socket; this._socket = null;
    if (socket) { socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null; socket.close(); }
  }
  _drop(reason) {
    if (this.inGame && this._pass) this._until = this._clock()+15000;
    const retry = this._pass ? this._clock() < this._until : this.inGame && !this._retried;
    if (!retry) { this._end(reason); return; }
    this.statsGameId = null;
    this._clearConnection(); this.inGame = false; this.players.clear(); this._retried = true;
    this._retryTimer = this._timers.setTimeout(() => { this._retryTimer = null; this._connect(); }, 500);
    this._emit('disconnected', { reason, retrying:true, resuming:!!this._pass });
  }
  _end(reason) {
    this._pass = null; this._until = 0; this._terminal = null;
    const active = !!this.roomCode;
    this._timers.clearTimeout(this._retryTimer); this._retryTimer = null;
    this.statsGameId = null;
    this._clearConnection(); this.weaponsEnabled = true; this.inGame = false; this.isHost = false; this.roomCode = null; this.players.clear();
    this._pending?.reject(error(reason)); this._pending = null;
    if (active) this._emit('disconnected', { reason, retrying: false });
  }
  leave() {
    // The sending socket authenticates departure, including a pending join request.
    if (this._socket?.readyState === 1) {
      try { this._socket.send(JSON.stringify({ t: 'leave' })); } catch { /* Lease/close cleans up a broken transport. */ }
    }
    this._end('left');
  }
}

function validName(value) { return typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= 16 && /^[A-Za-z0-9 _.-]+$/.test(value.trim()); }

export const mp = new Net();
