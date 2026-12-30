// Race preparation. Pure sampling/readiness functions also run in Node; the view shares the J menu's route picture.
import { raceFacts, bigRoute } from './racemenu.js';
import { MEDALS, MEDAL_ICON, MEDAL_NAME } from './medals.js';

export function raceLoadPoints(race, start = race.start) {
  const points = [[start.x, start.z]];
  // Include the camera's ground and the neighbouring tiles even at a tile corner.
  for (const dx of [-250, 0, 250]) for (const dz of [-250, 0, 250]) points.push([start.x + dx, start.z + dz]);
  const route = race.route?.length > 1 ? race.route : race.gates.map(g => [g.x, g.z]);
  // Short sprints can reach a neighbouring finish tile before streaming catches
  // up. Prepare the arch and its approach with the start, even on winding routes.
  const finish = race.gates?.at(-1);
  if (finish && race.vehicle !== 'jet' && race.length <= 3000) points.push([finish.x, finish.z]);
  let left = 1000;
  for (let i = 1; i < route.length && left > 0; i++) {
    const [x, z] = route[i - 1], dx = route[i][0] - x, dz = route[i][1] - z, length = Math.hypot(dx, dz);
    const take = Math.min(left, length), steps = Math.max(1, Math.ceil(take / 100));
    for (let j = 0; j <= steps; j++) {
      const t = length ? take * j / steps / length : 0;
      for (const side of [-80, 0, 80]) points.push([x + dx * t + (length ? dz / length * side : 0), z + dz * t - (length ? dx / length * side : 0)]);
    }
    left -= take;
  }
  return points;
}

export function raceGroundProgress(world, points) {
  const needed = points.filter(([x, z], i) => i === 0 || !world.mapContains || world.mapContains(x, z, 0));
  return needed.filter(([x, z]) => world.loadedAt(x, z)).length / needed.length;
}

// now is monotonic milliseconds; sync uses the independent relay clock. The deadline releases failed downloads and shader compilation as well as a stalled relay clock.
export function createRaceLoadState({ now = () => performance.now(), minimum = 800, timeout = 20000, fade = 250, sync = null } = {}) {
  const began = now();
  let fadeAt = null, cancelled = false, timedOut = false;
  return {
    cancel() { cancelled = true; },
    update({ ground = 0, furniture = false, compiled = false } = {}) {
      if (cancelled) return { phase: 'cancelled', progress: 0, timedOut };
      const at = now(), ready = ground === 1 && furniture && compiled;
      timedOut ||= at - began >= timeout && (!ready || (!!sync && sync.at - sync.now() > 3000));
      const progress = Math.min(1, ground * .8 + Number(furniture) * .1 + Number(compiled) * .1);
      if ((ready || timedOut) && at - began >= minimum) {
        if (!timedOut && sync && sync.at - sync.now() > 3000) return { phase: 'waiting', progress: 1, timedOut };
        fadeAt ??= at;
      }
      return { phase: fadeAt === null ? 'loading' : at - fadeAt >= fade ? 'done' : 'fading', progress, timedOut };
    },
  };
}

export function createRaceLoadingView({ fmtTime, base, onCancel }) {
  // The race manager also runs in Node physics tests without a browser DOM.
  if (typeof window === 'undefined') return { show() {}, update() {}, hide() {} };
  const root = document.createElement('section'); root.id = 'race-loading'; root.hidden = true;
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'rl-title');
  root.innerHTML = `<canvas class="rm-map" aria-label="Race route"></canvas><div class="rl-panel"><h2 id="rl-title"></h2><p class="rl-facts"></p><div class="rl-targets rm-targets"></div></div>
    <button type="button" class="rl-cancel" aria-label="Cancel race loading">Cancel</button>
    <div class="rl-foot"><p class="rl-status" role="status"></p><div class="load-bar"><i></i></div></div>`;
  document.body.append(root);
  root.querySelector('.rl-cancel').addEventListener('click', onCancel);
  let big = null;
  return {
    show(race) {
      const facts = raceFacts(race);
      root.hidden = false; root.className = '';
      root.querySelector('h2').textContent = race.name;
      root.querySelector('.rl-facts').textContent = [facts.vehicle, facts.dist, facts.extra].filter(Boolean).join(' · ');
      root.querySelector('.rl-targets').innerHTML = race.medals ? MEDALS.map(m => `<span class="rm-target" title="${MEDAL_NAME[m]}">${MEDAL_ICON[m]}${fmtTime(race.medals[m])}</span>`).join('') : '';
      const canvas = root.querySelector('canvas');
      try { big ||= bigRoute(canvas, base); big(race, true); } catch {} // Minimal DOM in headless physics tests.
      this.update({ phase: 'loading', progress: 0 });
    },
    update(s) {
      root.className = s.phase === 'fading' ? 'fading' : '';
      const percent = `${Math.floor(s.progress * 100)}%`, status = s.timedOut ? 'This is slow. Starting with the scenery that is here.' : s.phase === 'waiting' ? 'Waiting for others…' : s.progress === 1 ? 'Ready to race' : `Loading course… ${percent}`;
      root.querySelector('.load-bar i').style.width = percent;
      root.querySelector('.rl-status').textContent = status;
    },
    hide() { root.hidden = true; },
  };
}
