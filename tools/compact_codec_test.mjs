import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { decodeHeightsV3 } from '../game/src/heightcodec_v3.js';
import { decodeTrees } from '../game/src/treecodec_v3.js';

const cases = JSON.parse(execFileSync(process.env.PYTHON || '.venv/bin/python',
  ['tools/compact_codec_test.py', '--fixtures']));
for (const [name, wire, expected] of cases) {
  const input = Uint8Array.from(Buffer.from(wire, 'hex'));
  const decode = name === 'land' ? decodeHeightsV3 : decodeTrees;
  assert.equal(Buffer.from(decode(input.buffer)).toString('hex'), expected, name);
  assert.throws(() => decode(input.slice(0, -1).buffer));
  input[name === 'land' ? 16 + 2*17*17 : 52] ^= 128;
  assert.throws(() => decode(input.buffer));
}
console.log('PASS compact land, empty grid, seeded trees, truncated and mismatched masks');
