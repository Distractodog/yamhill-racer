// A phone or tablet? Decides memory and picture limits only; which controls show is touchmode.js.
// An iPad says it is a Mac, but no Mac has a touch screen.
const nav = globalThis.navigator || {};
export const handheld = nav.userAgentData?.mobile === true || /Android|iPhone|iPad|Mobile/i.test(nav.userAgent || '') ||
  (nav.maxTouchPoints > 1 && /Macintosh/.test(nav.userAgent || ''));
