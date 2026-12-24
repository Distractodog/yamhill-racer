// Races a vehicle type cannot drive (pure). The Long Walk's 5 m walls leave no room for the tank's 8 m hull in its bends.
const REFUSED = { 'long-walk': { tank: { reason: 'Too narrow for the tank', instead: 'rally' } } };
// → null, or { reason, instead: the type that takes its place }
export const raceRefuses = (race, type) => REFUSED[race?.id]?.[type] || null;
