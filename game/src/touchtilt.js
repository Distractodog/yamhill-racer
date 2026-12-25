// Steering by tilting the phone: which way is up, seen from the screen, from the browser's three angles. Working with the
// up direction instead of the angles themselves avoids their jump when a phone is held upright on its side.
const rad = Math.PI / 180, clamp = v => Math.max(-1, Math.min(1, v));
const FULL_STEER = 28 * rad, FULL_PITCH = 24 * rad, DEAD = .06;
const part = v => (Math.abs(v) < DEAD ? 0 : clamp((v - Math.sign(v) * DEAD) / (1 - DEAD)));

// beta, gamma (degrees) and the screen's turn → { turn: clockwise like a steering wheel, lean: 0 upright .. 90° flat }, radians
export function tiltOf(beta, gamma, screenAngle) {
  const b = beta * rad, g = gamma * rad, a = screenAngle * rad;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), uz = Math.cos(b) * Math.cos(g);
  const x = ux * Math.cos(a) - uy * Math.sin(a), y = ux * Math.sin(a) + uy * Math.cos(a);
  return { turn: Math.asin(clamp(-x)), lean: Math.atan2(uz, y) };
}
// held sideways: 1 with the phone's top to the left, -1 to the right, 0 when it is not clear
export function sideOf(beta, gamma) {
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return 0;
  const right = -Math.cos(beta * rad) * Math.sin(gamma * rad), top = Math.sin(beta * rad);
  return Math.abs(right) > .5 && Math.abs(right) > 2 * Math.abs(top) ? Math.sign(right) : 0;
}
// turned(): degrees the game turned the picture itself, on a page that stays upright
export function createTilt(target = globalThis, turned = () => 0) {
  const Sensor = target.DeviceOrientationEvent;
  let on = false, turn = 0, lean = 0, level = null, seen = null;
  function read(e) {
    if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;
    const t = tiltOf(e.beta, e.gamma, (target.screen?.orientation?.angle ?? target.orientation ?? 0) + turned());
    if (!on) { on = true; turn = t.turn; lean = t.lean; seen?.(true); }
    turn += (t.turn - turn) * .4; lean += (t.lean - lean) * .4;
    level ??= lean;
  }
  return {
    get on() { return on; }, get needsAsking() { return typeof Sensor?.requestPermission === 'function'; },
    // → true once the first reading is in; false: not allowed, or no sensor
    async start() {
      if (on) return true;
      if (!Sensor) return false;
      try { if (Sensor.requestPermission && await Sensor.requestPermission() !== 'granted') return false; } catch { return false; }
      target.addEventListener('deviceorientation', read);
      const ok = await new Promise(done => { seen = done; setTimeout(() => done(on), 1500); });
      if (!ok) target.removeEventListener('deviceorientation', read);
      return ok;
    },
    straight() { level = on ? lean : null; },          // the way it is held now flies level
    get x() { return part(turn / FULL_STEER); }, get y() { return level === null ? 0 : part(-(lean - level) / FULL_PITCH); },
  };
}
