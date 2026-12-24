// Road moisture is independent of vehicle finishes. Seconds here are real simulation time,
// not the accelerated day clock: a fully soaked road dries in 75 seconds.
export function roadWetness(current, rain, dt) {
  const target = Math.max(0, Math.min(1, rain));
  return target > current ? Math.min(target, current + dt / 8) : Math.max(target, current - dt / 75);
}

// Grip lost on a soaked / fully snowed-over surface. Snow is slipperier than rain and takes as much from the brakes as
// from the corners. Where both lie, the larger loss counts: they never add up.
export const RAIN_LOSS = { paved: .23, loose: .08 }, RAIN_BRAKE_LOSS = { paved: 1 - 1 / 1.15, loose: .06 };   // 1 / 1.15: about 15% more stopping distance (plus existing drag)
export const SNOW_LOSS = { paved: .35, loose: .27 };
const part = v => Math.max(0, Math.min(1, Number(v) || 0));
// Asphalt includes campus roads, junctions and bridge decks; ramps inherit the road below.
// Water keeps its own buoyancy / planing rules.
// In a race lying snow is only a picture, so times compare fairly with summer: neither the snow nor the wet road under it
// takes grip, only rain does (world.rainWetness: what rain alone has left on the road).
const kept = (world, surface, rain) => {
  if (surface === 5) return 1;
  const race = !!world.racing?.(), wet = race ? world.rainWetness : world.wetness, snow = race ? 0 : world.snowCover;
  const ground = surface === 3 || surface === 6 || surface === 7 ? 'paved' : 'loose';
  return 1 - Math.max(part(wet) * rain[ground], part(snow) * SNOW_LOSS[ground]);
};
export const wetGrip = (world, surface) => kept(world, surface, RAIN_LOSS);
export const wetBraking = (world, surface) => kept(world, surface, RAIN_BRAKE_LOSS);
