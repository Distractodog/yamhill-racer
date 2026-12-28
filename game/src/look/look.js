// The detailed look (test): ?look=real. Off = the game as it was, nothing below is loaded.
export const REAL = typeof location !== 'undefined' && /[?&]look=real\b/.test(location.search);
