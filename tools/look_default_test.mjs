// A new device module per simulated navigator. Workers have no document.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

if (!process.argv[2]) {
  for (const device of ['desktop','mobile','iPad']) {
    const r = spawnSync(process.execPath, [process.argv[1], device], { stdio: 'inherit', timeout: 20000 });
    assert.equal(r.status, 0);
  }
  console.log('PASS detailed look defaults, overrides, storage, handhelds and workers');
} else {
  const device = process.argv[2], desktop = device === 'desktop';
  Object.defineProperty(globalThis, 'navigator', { value: {
    userAgent: device === 'iPad' ? 'Macintosh' : '', maxTouchPoints: desktop ? 0 : 5,
    userAgentData: { mobile: device === 'mobile' },
  } });
  let n = 0;
  const read = async () => (await import('../game/src/look/look.js?case=' + ++n)).REAL;
  assert.equal(await read(), false);
  globalThis.location = { search: '' };
  assert.equal(await read(), false);
  location.search = '?look=real';
  assert.equal(await read(), true);
  globalThis.document = {};
  let saved;
  Object.defineProperty(globalThis, 'localStorage', { get() {
    if (saved === 'blocked') throw new Error('disabled');
    return { getItem: k => k === 'yr-detailed-look' ? saved : null };
  } });
  for (saved of [null, '0', '1', 'other', 'blocked']) {
    for (const look of ['', 'plain', 'real']) {
      location.search = '?nostats' + (look && '&look=' + look);
      assert.equal(await read(), desktop && (look === 'real' || (!look && saved !== '0')), [device, saved, look].join('/'));
    }
  }
}
