// Cars that are no longer in the game, and what takes their place: in saved choices, links, and from players on an older version.
const GONE = { car: { hatch: 'rally', suv: 'truck' } };
export const typeNow = (kind, id) => (typeof id === 'string' && Object.hasOwn(GONE[kind] || {}, id) ? GONE[kind][id] : id);
