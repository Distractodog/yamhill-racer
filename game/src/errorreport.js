// Only fixed phrases may cross the network. Even a short exception can contain
// a nickname, a location, or an entire server response.
const messages = [
  'Cannot read properties of undefined', 'Cannot read properties of null',
  'Cannot set properties of undefined', 'Cannot set properties of null',
  'is not a function', 'is not defined', 'Failed to fetch', 'Maximum call stack size exceeded',
  'Unexpected token', 'Invalid array length', 'Out of memory', 'Script error',
  'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'Unhandled rejection', 'Unexpected error'
];
const filePattern = /^(?:chunk-[A-Z2-7]{8}|main|minimap|visits|src-[a-z0-9-]{1,60}worker)\.js$/;
const oneOf = (options,value) => options.includes(value) ? value : 'unknown';
export function cleanReport(r) {
  return {
    message: oneOf(messages,r.message), file: typeof r.file === 'string' && filePattern.test(r.file) ? r.file : 'unknown',
    line: Number.isInteger(r.line) && r.line > 0 && r.line < 100000 ? r.line : 0,
    column: Number.isInteger(r.column) && r.column > 0 && r.column < 10000000 ? r.column : 0,
    version: typeof r.version === 'string' && /^[a-f0-9]{16}$/.test(r.version) ? r.version : 'unknown',
    graphics: oneOf(['low','medium','high','ultra'],r.graphics),
    vehicle: oneOf(['car','bike','jet','heli','helicopter'],r.vehicle),
    browser: oneOf(['Chrome','Edge','Firefox','Safari','Other'],r.browser)
  };
}
export function describeError(e, game, browser) {
  const error = e.error || e.reason;
  const text = String(e.message || error?.message || error?.name || '');
  const frame = String(error?.stack || '').match(/\/code\/([a-f0-9]{16})\/([\w-]+\.js):(\d+):(\d+)/);
  const source = e.filename ? e.filename.split(/[?#]/)[0].match(/\/code\/([a-f0-9]{16})\/([\w-]+\.js)$/) : frame;
  return cleanReport({
    message: messages.find(m => text.includes(m)) || (e.type === 'unhandledrejection' ? 'Unhandled rejection' : 'Unexpected error'),
    file:source?.[2], version:source?.[1], line:e.lineno || Number(frame?.[3]), column:e.colno || Number(frame?.[4]),
    graphics:game?.graphics?.level, vehicle:game?.vehicles?.current?.kind, browser
  });
}
