import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cleanReport } from '../game/src/errorreport.js';

const [version, file, line, column] = process.argv.slice(2);
const report = cleanReport({ version, file, line:+line, column:+column });
if (!report.column || !report.line || report.file === 'unknown' || report.version === 'unknown')
  throw Error('Usage: node tools/decode_error.mjs <build> <file.js> <line> <column>');
const out = await mkdtemp(tmpdir() + '/yr-map-');
try {
  const script = fileURLToPath(new URL('./build_site.mjs', import.meta.url));
  process.exitCode = spawnSync(process.execPath, [script, out, '--decode', version, file, line, column], {stdio:'inherit'}).status ?? 1;
} finally { await rm(out, {recursive:true}); }
