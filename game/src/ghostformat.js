export const GHOST_LIMITS = { samples: 12001, seconds: 600, races: 8, bytes: 1500000 };
// The longest bike course has a bronze target just under 15 minutes.
export const durationLimit = kind => kind === 'bike' ? 960 : GHOST_LIMITS.seconds;
export const kinds = new Set(['car', 'bike', 'jet']);
export function ghostCourse(ch) {
  const text = JSON.stringify([ch.id, ch.vehicle || 'car', ch.start, ch.gates, ch.route, ch.track, ch.ramps]);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `${ch.vehicle || 'car'}:${text.length}:${hash >>> 0}`;
}
export function validGhost(run, course) {
  if (!run || run.course !== course || !kinds.has(run.kind) || !Number.isFinite(run.time) || run.time <= 0 || run.time > durationLimit(run.kind) ||
      !Array.isArray(run.samples) || run.samples.length < 2 || run.samples.length > GHOST_LIMITS.samples) return false;
  let last = -1;
  for (const s of run.samples) {
    if (!Array.isArray(s) || s.length !== 8 || !s.every(Number.isFinite) || s[0] <= last || s[0] < 0 || s[0] > run.time ||
        s.slice(1, 4).some(v => Math.abs(v) > 1e6) || Math.abs(Math.hypot(...s.slice(4)) - 1) > .01) return false;
    last = s[0];
  }
  return run.samples[0][0] === 0 && last === run.time;
}
