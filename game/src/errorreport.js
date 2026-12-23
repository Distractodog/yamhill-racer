// Only fixed phrases may cross the network. Even a short exception can contain
// a nickname, a location, or an entire server response.
const messages = [
  'Cannot read properties of undefined', 'Cannot read properties of null',
  'Cannot set properties of undefined', 'Cannot set properties of null',
  'is not a function', 'is not defined', 'Failed to fetch', 'Maximum call stack size exceeded',
  'Unexpected token', 'Invalid array length', 'Out of memory', 'Script error',
  'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'Unhandled rejection', 'Unexpected error'
];
const files = new Set(('main car bike jet world data vehicles vehicle graphics graphicsapply atmosphere daycycle '+
  'settings challenges racemenu raceloading ghost scores visits minimap mapimage mapimageworker '+
  'effects audio engines net races racecore remotes menu controls builder garage lights space earth').split(' ').map(n=>n+'.js'));
const oneOf = (options,value) => options.includes(value) ? value : 'unknown';
export function cleanReport(r) {
  return {
    message: oneOf(messages,r.message), file: files.has(r.file) ? r.file : 'unknown',
    line: Number.isInteger(r.line) && r.line > 0 && r.line < 100000 ? r.line : 0,
    version: oneOf(['2026.12.23'],r.version),
    graphics: oneOf(['low','medium','high','ultra'],r.graphics),
    vehicle: oneOf(['car','bike','jet','heli','helicopter'],r.vehicle),
    browser: oneOf(['Chrome','Edge','Firefox','Safari','Other'],r.browser)
  };
}
export function describeError(e, game, browser) {
  const error = e.error || e.reason;
  const text = String(e.message || error?.message || error?.name || '');
  const frame = String(error?.stack || '').match(/\/([\w-]+\.js):(\d+):\d+/);
  const file = e.filename ? e.filename.split(/[?#]/)[0].split('/').pop() : frame?.[1];
  return cleanReport({
    message: messages.find(m => text.includes(m)) || (e.type === 'unhandledrejection' ? 'Unhandled rejection' : 'Unexpected error'),
    file, line:e.lineno || Number(frame?.[2]), version:'2026.12.23',
    graphics:game?.graphics?.level, vehicle:game?.vehicles?.current?.kind, browser
  });
}
