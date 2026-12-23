// Run against an ordinary Pages output. Throw inside a real minified shared chunk.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { describeError } from '../game/src/errorreport.js';
const code = resolve(process.argv[2], 'code');
const [id] = await readdir(code);
assert(!(await readdir(resolve(code,id))).some(f => f.endsWith('.map')));
const game = await import(resolve(code,id,'minimap.js'));
const expected = (await readFile("game/src/minimap.js","utf8")).split("\n").findIndex(s => s.includes("function createMinimap("))+1;
await assert.rejects(game.createMinimap('',null), error => {
  const r = describeError({error});
  assert.equal(r.version,id);
  const args = [id,r.file,r.line,r.column];
  const source = execFileSync(process.execPath,['tools/decode_error.mjs',...args],{encoding:'utf8'}).trim();
  console.log(...args,source);
  assert.match(source,/^src\/minimap.js:/);
  const line = source.split(':')[1];
  return Number(line) === expected;
});
