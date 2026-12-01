// Keep the discovery silent until the flight condition has been held for one second.
export function createSpaceUnlock({ storage } = {}) {
  let unlocked = false, held = 0;
  try {
    storage ??= globalThis.localStorage;
    unlocked = storage?.getItem('yr-space') === '1';
  } catch { /* Storage may be disabled; discovery still works for this session. */ }
  return {
    get unlocked() { return unlocked; },
    update(vehicle, dt) {
      if (unlocked) return;
      if (vehicle?.kind !== 'jet' || vehicle.type !== 'blackbird' || !(vehicle.pos.y >= 25000) ||
          !(vehicle.vel.length() >= 3300 / 3.6)) { held = 0; return; }
      if (!Number.isFinite(dt) || dt <= 0) return;
      held += dt;
      if (held < 1 - 1e-9) return;
      unlocked = true;
      try { storage?.setItem('yr-space', '1'); } catch { /* Remain unlocked for this session. */ }
      vehicle.say('Space travel unlocked', 4);
    },
  };
}
