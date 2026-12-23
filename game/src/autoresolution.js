// Settings → Graphics → Automatic resolution: when the graphics chip is too slow, draw the 3D view with fewer pixels,
// and go back up when there is room. Pure rules on frame intervals, no three.js or DOM (tools/autoresolution_test.mjs);
// graphicsapply.js multiplies the level's pixel ratio by `scale`.
// It can't see the graphics chip, only how long frames take, so it tries: one step down; if that did not help (the
// processor is the slow part) it goes back and leaves it alone. Going up is a try as well, because a 60 Hz screen
// shows 16.7 ms however much room is left; each failed try doubles the wait before the next.
export const SCALES = [1, 0.9, 0.8, 0.7, 0.6];      // of the level's pixel ratio
export const RESOLUTION = {
  windowMs: 3000, runs: 2,          // evidence: this many windows of play in a row
  settleMs: 1500, resumeMs: 1000,   // not counted: after a change (new drawing buffer), after a menu / pause
  maxGap: 250, trim: 0.05,          // held frames, and the slowest 5% of a window (single hitches)
  slowMs: 18.5, smoothMs: 17.4,     // under 54 fps is slow, over 57 smooth (also on a 120 Hz screen); between: no change
  helps: 0.92, tries: 2,            // a step helped if frames got 8% shorter; after 2 steps that didn't, go back
  raiseMs: 20000, raiseMaxMs: 640000, leaveMs: 300000, leaveMaxMs: 2400000,
};

export function createAutoResolution(options = {}) {
  const o = { ...RESOLUTION, ...options }, samples = new Float64Array(1500), last = SCALES.length - 1;
  let n, total, i, settle, slowRuns, slowSum, okRuns, smoothMs, base, tries, trial, raiseWait, leave, leaveWait;
  function clear() { n = total = 0; }
  function reset() {
    clear(); i = 0; settle = o.settleMs; slowRuns = slowSum = okRuns = smoothMs = tries = leave = 0;
    base = null; trial = false; raiseWait = o.raiseMs; leaveWait = o.leaveMs;
  }
  function go(to) {
    if (to === i) return false;
    i = to; settle = o.settleMs; slowRuns = slowSum = okRuns = smoothMs = 0; return true;
  }
  // the mean interval without the slowest few: unlike the median it also sees every third frame being late
  function average() {
    const s = samples.subarray(0, n).sort(), keep = Math.max(1, n - Math.ceil(n * o.trim));
    let sum = 0; for (let k = 0; k < keep; k++) sum += s[k];
    return sum / keep;
  }
  function decide(ms) {
    if (ms <= o.slowMs) {
      slowRuns = slowSum = 0; base = null; tries = 0;
      if (trial && ++okRuns >= o.runs) { trial = false; if (i === 0) raiseWait = o.raiseMs; }
      smoothMs = ms < o.smoothMs ? smoothMs + o.windowMs : 0;
      if (trial || i === 0 || smoothMs < raiseWait) return false;
      trial = true; return go(i - 1);
    }
    smoothMs = okRuns = 0; slowSum += ms;
    if (++slowRuns < o.runs) return false;
    const mean = slowSum / slowRuns; slowRuns = slowSum = 0;
    if (trial) { trial = false; raiseWait = Math.min(o.raiseMaxMs, raiseWait * 2); return go(i + 1); }
    if (leave > 0) return false;
    if (!base || mean <= base.ms * o.helps) { base = { i, ms: mean }; tries = 0; }
    else if (++tries >= o.tries || i === last) {
      const back = base.i; base = null; tries = 0;
      leave = leaveWait; leaveWait = Math.min(o.leaveMaxMs, leaveWait * 2);
      return go(back);
    }
    return i < last && go(i + 1);
  }
  reset();
  return {
    // one frame: its interval, playing = the player is driving (no menu, pause or hidden tab), loading = map tiles are
    // being built (left out, but the evidence so far stays). True when `scale` has changed.
    add(ms, playing = true, loading = false) {
      if (!playing) { clear(); slowRuns = slowSum = 0; settle = Math.max(settle, o.resumeMs); return false; }
      if (loading || !(ms > 0) || ms > o.maxGap) return false;
      if (leave > 0) leave -= ms;
      if (settle > 0) { settle -= ms; return false; }
      samples[n++] = ms; total += ms;
      if (total < o.windowMs && n < samples.length) return false;
      const ms95 = average(); clear();
      return decide(ms95);
    },
    reset,
    get scale() { return SCALES[i]; },
    get leaving() { return leave > 0; },       // resolution did not help: left alone for a while
  };
}
