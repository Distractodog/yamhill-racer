// Tile loading for world.js: fetch → build (a generator, stepped within each frame's time budget) → finish.
// A tile that fails anywhere (download, a corrupt file throwing while it is decoded in a build step, a build step, a
// build that returns nothing, finish) is dropped cleanly: its job leaves the queue, whatever it had built so far is
// freed (free(job): the build puts its partial output on job.partial), it stops counting as loading, and it may be
// tried again `retryMs` later (then exponential backoff, capped at `maxRetryMs`, with no attempt limit).
// Retried jobs carry reload=true so fetches bypass a possibly corrupt cached response, including decode failures.
// Before, an error inside a build step threw out of the frame loop and left the tile
// "loading" for good: it never came, and it held one of the three streaming slots.
//   const q = createTileQueue({ fetch: job => data, build: (job, data) => generator, finish: (job, value) => {}, free: job => {} });
// A build may yield a promise (a worker's reply: the job is parked, others go on) or HOLD (nothing more this frame).
// cancel(job) drops a tile nobody wants any more, wherever it is: its download stops, a worker request not yet sent is
// never sent, and what it had built is freed. It does not count as a failure.
//   q.start(key, { tx, tz }, sync?)  ·  q.active.get(key)  ·  q.cancel(job)  ·  q.update(budgetMs, job => distance)  ·  q.pending()  ·  q.loading  ·  q.slowStep
// A tile's download: its data and its ground bitmaps (loadBitmaps() → a list of promises, one per bitmap) in parallel.
// If any part fails, every bitmap made is closed: those already there, and those that arrive after the failure
// (otherwise each failed tile left up to four 1024² bitmaps behind).
export async function fetchTileParts(loadData, loadBitmaps) {
  let failed = false;
  const made = [];
  const keep = b => { if (failed) b?.close?.(); else made.push(b); return b; };
  const bitmaps = Promise.resolve().then(loadBitmaps).then(list => Promise.all(list.map(p => Promise.resolve(p).then(keep))));
  try {
    const [data, img] = await Promise.all([Promise.resolve().then(loadData), bitmaps]);
    return { data, img };
  } catch (e) {
    failed = true; made.splice(0).forEach(b => b?.close?.());
    throw e;
  }
}

export const HOLD = Symbol('next frame');
export function createTileQueue({ fetch, build, finish, free = () => {}, now = () => performance.now(), retryMs = 1500, maxRetryMs = 12000,
  warn = (...a) => console.warn(...a) }) {
  const loading = new Set(), active = new Map(), failedAt = new Map(), failures = new Map(), jobs = [];
  let carry = 0;                            // ms of last frame's budget left because the next step didn't fit
  const stepCost = new Map();               // step kind (what the generator yielded before it) -> recent cost, ms
  const slowStep = { label: '', ms: 0 };    // this frame's slowest build step (tools/lib/hitchprobe.mjs reads it)
  const drop = job => { const i = jobs.indexOf(job); if (i >= 0) jobs.splice(i, 1); };
  const leave = job => { if (active.get(job.k) === job) { active.delete(job.k); loading.delete(job.k); } };
  function discard(job) {
    drop(job);
    try { job.gen?.return(); } catch {}
    try { free(job); } catch (e) { warn(`tile ${job.k}: freeing an unfinished build:`, e); }
    leave(job);
  }
  function cancel(job) {
    if (job.cancelled || active.get(job.k) !== job) return;
    job.cancelled = true;
    job.abort.abort();
    discard(job);
  }
  function fail(job, e) {
    if (job.cancelled) return;
    warn(`tile ${job.k}:`, e);
    discard(job);
    job.failed = true; failedAt.set(job.k, now());
    failures.set(job.k, (failures.get(job.k) || 0) + 1);
  }
  // one build step: 'more' | 'done' | 'failed'
  function stepOnce(job) {
    let r;
    try { r = job.gen.next(job.reply); job.reply = undefined; } catch (e) { fail(job, e); return 'failed'; }
    // A worker request parks just this build. It still owns its loading slot,
    // but other tiles can spend the frame budget until the reply arrives.
    if (!r.done && r.value?.then) {
      drop(job);
      r.value.then(reply => { if (job.cancelled) return; job.reply = reply; job.next = 'worker'; jobs.push(job); }, e => fail(job, e));
      return 'waiting';
    }
    if (!r.done && r.value === HOLD) { job.held = true; return 'more'; }
    if (!r.done) { job.next = r.value; return 'more'; }
    drop(job);
    if (!r.value) { fail(job, new Error('the build returned nothing')); return 'failed'; }
    try { finish(job, r.value); } catch (e) { job.partial = r.value; fail(job, e); return 'failed'; }
    leave(job); failedAt.delete(job.k); failures.delete(job.k);
    return 'done';
  }
  return {
    loading, active, failedAt, jobs, slowStep, cancel,
    pending: () => loading.size + jobs.length,
    canStart: k => !loading.has(k) && (failedAt.get(k) ?? -Infinity) <= now() -
      Math.min(maxRetryMs, retryMs * 2 ** Math.min(20, (failures.get(k) || 1) - 1)),
    // sync: build it all at once as soon as it has arrived (the start-up tiles)
    start(k, info = {}, sync = false) {
      if (!this.canStart(k)) return null;
      loading.add(k);
      const job = { ...info, k, reload: failedAt.has(k), gen: null, next: undefined, partial: null, failed: false, cancelled: false, held: false, abort: new AbortController() };
      active.set(k, job);
      return Promise.resolve().then(() => fetch(job)).then(data => {
        if (job.cancelled) { free({ ...job, partial: null, ...data }); return; }     // arrived anyway: only its bitmaps are left
        job.gen = build(job, data);
        if (sync) { while (stepOnce(job) === 'more'); } else jobs.push(job);
      }).catch(e => { if (!job.failed) fail(job, e); });
    },
    // Each step's cost is remembered by the label the job yielded just before it (that label tells which piece comes
    // next); a step only starts if its usual cost still fits in what is left of this frame's budget. The first step
    // of a frame always runs, so the queue never stalls. order(job): nearest first.
    // The cost kept is a cautious one (it jumps up at once and falls slowly), so with a tile cut into many small steps a
    // frame used to stop ~1/4 of its budget early (McMinnville: 3.7 of 5 ms a frame on average, tools/ground_lag_sim.mjs
    // --teleport). What a frame leaves because the next step didn't fit is carried to the next frame (up to
    // CARRY_MAX_MS), so the builder gets its whole budget on average without bigger frames.
    // eager(job): run its steps to the end of the budget, whatever they usually cost. One slow step of a town tile (50 ms
    // among 120 of 3) otherwise leaves one step a frame for the next second.
    update(budget, order = null, eager = null) {
      if (order && jobs.length > 1) jobs.sort((p, q) => order(p) - order(q));
      slowStep.ms = 0;
      for (const job of jobs) job.held = false;
      const t0 = now(), total = budget + carry;
      for (let first = true; jobs.length; first = false) {
        const t = now(), j = jobs.find(job => !job.held), label = j?.next;
        if (!j) break;
        if (!first && t - t0 + (eager?.(j) ? 0 : stepCost.get(label) || 0) > total) break;
        stepOnce(j);
        const d = now() - t, c = stepCost.get(label);
        stepCost.set(label, c === undefined ? d : Math.max(d, c * 0.9 + d * 0.1));   // falls slowly, jumps up at once
        if (d > slowStep.ms) { slowStep.ms = d; slowStep.label = label || 'decode-height'; }
      }
      carry = jobs.length ? Math.min(CARRY_MAX_MS, Math.max(0, total - (now() - t0))) : 0;
    },
    get carry() { return carry; },
  };
}

// The velocity the look-ahead follows. Hitting a house or a tree turns or stops a fast vehicle from one frame to the
// next, often for a frame or two only. Following that at once dropped the half-loaded tiles ahead and asked for them
// again when the speed was back (over Salem up to 14 times a tile), until the ground came too late. No vehicle gains or
// loses KNOCK_SPEED (m/s) in a frame by itself, so such a jump counts only once it has lasted KNOCK_MS. Turns,
// braking and a start in the air at full speed pass straight through; so does a teleport or respawn (moved).
//   const steady = createSteadyVelocity();  steady({ x, z } | null, now, moved?) → { x, z } | null
export const KNOCK_SPEED = 40, KNOCK_MS = 500;
export function createSteadyVelocity() {
  const kept = { x: 0, z: 0 };
  let known = false, since = -1;
  return (vel, now, moved = false) => {
    if (!vel) { known = false; since = -1; return null; }
    if (known && !moved && Math.hypot(vel.x - kept.x, vel.z - kept.z) > KNOCK_SPEED
      && Math.hypot(vel.x, vel.z) < Math.hypot(kept.x, kept.z) + KNOCK_SPEED) {
      if (since < 0) since = now;
      if (now - since < KNOCK_MS) return kept;
    }
    known = true; since = -1; kept.x = vel.x; kept.z = vel.z;
    return kept;
  };
}

// The tile builder's time for one frame (ms). base: its budget for a 60 Hz frame (world.js: 5 ms, up to 9 at speed,
// plus a respawn hold's extra); frameMs: the recent frame interval. A frame slower than 60 Hz (a GPU-bound Retina
// screen, a busy machine) gets proportionally more, up to FRAME_MAX_MS, so the world loads as many ms a second at 40 fps
// as at 60 instead of a third slower; 60 Hz and faster screens keep base (a 120 Hz one builds twice a 60 Hz frame's).
export const REF_FRAME_MS = 1000 / 60, FRAME_MAX_MS = 9, CARRY_MAX_MS = 2.5;
export function frameBudget(base, frameMs = REF_FRAME_MS) {
  const scaled = base * Math.min(Math.max(frameMs, REF_FRAME_MS), 100) / REF_FRAME_MS;
  return Math.max(base, Math.min(scaled, FRAME_MAX_MS));
}
