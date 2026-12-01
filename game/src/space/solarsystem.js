// Temporary shared-contract stub. Replace with the spacesky worker's solar-system module.
export const R_EARTH = 6371000, C_LIGHT = 299792458, SPACE_ALT = 100000, G_GAME = 24, G_EARTH = 9.81;
export function worldToSpace(p, out) { return out.set(p.x, p.y + R_EARTH, p.z); }
export function spaceToWorld(s, out) { return out.set(s.x, s.y - R_EARTH, s.z); }
export function altitude(sPos) { return Math.hypot(sPos.x, sPos.y, sPos.z) - R_EARTH; }
