// On a phone the game runs in a frame that the page around it can turn sideways (the script at the top of index.html), so
// that it also plays with the phone's rotation lock on. view: that page's yrView; null on a tablet or a computer.
const outer = (() => { try { return window !== parent && parent.yrView ? parent : null; } catch { return null; } })();
export const view = outer?.yrView || null;
// the page that has the address bar, the full screen and the home screen's icon
export const host = outer || globalThis;
// a link's #spot or #join is used up: a reload is a normal start again
export function clearHash() { for (const w of new Set([globalThis, host])) w.history.replaceState(null, '', w.location.pathname + w.location.search); }
