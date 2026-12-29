// Build only for Pages. Keep the source tree runnable as plain browser modules.
import { build, version } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const game = fileURLToPath(new URL('../game/', import.meta.url));
if (!process.argv[2]) throw Error('Usage: node tools/build_site.mjs <empty-output-directory>');
const out = resolve(process.argv[2]);
if (out === resolve(game) || out.startsWith(game)) throw Error('Choose a directory outside game/');
await mkdir(out, { recursive: true });
if ((await readdir(out)).length) throw Error('Output directory must be empty');

const digest = createHash('sha256').update(version).update(await readFile(new URL(import.meta.url)));
const workers = {};
const entries = { main: 'src/main.js', minimap: 'src/minimap.js', visits: 'src/visits.js' };
const sources = new Map();
const css = new Map();
const key = path => relative(game, path).replaceAll('/', '-');
// The optional ?query is not part of the file, but the worker reads it: it stays in the packed address.
const url = /new\s+URL\(\s*(['"])(\.\.?\/[^'"?]+\.(?:js|css))(\?[^'"]*)?\1\s*,\s*import\.meta\.url\s*\)/g;
// Anything else would be missing from the packed site, so it stops the build.
function checkRecognised(path, text) {
  const rest = text.replace(url, 'PACKED');
  const missed = rest.match(/new\s+Worker\s*\((?!\s*PACKED)[^\n]*/) ||
    rest.match(/new\s+URL\s*\((?:(?!import\.meta\.url)[^;])*\.js\b(?:(?!import\.meta\.url)[^;])*import\.meta\.url/);
  if (missed) throw Error(relative(game, path) + ': this file address cannot be packed: ' + missed[0].trim() +
    "\nWrite it as new URL('./file.js', import.meta.url) with a plain text address, directly inside new Worker(...).");
}
for (const folder of ['src', 'vendor']) {
  for (const file of (await readdir(resolve(game, folder), { recursive: true })).sort()) {
    if (!/\.(js|css)$/.test(file)) continue;
    const path = resolve(game, folder, file);
    const text = await readFile(path, 'utf8');
    digest.update(key(path)).update(text);
    if (folder !== 'src' || !file.endsWith('.js')) continue;
    checkRecognised(path, text);
    sources.set(path, text.replace(url, (_, quote, ref, query = '') => {
      const target = resolve(dirname(path), ref);
      const name = key(target);
      if (ref.endsWith('.css')) css.set(name, target);
      else workers[name.slice(0, -3)] = target;
      return `new URL('./${name}${query}', import.meta.url)`;
    }));
  }
}
// Worker entries can refer back to themselves through shared modules. Version
// their directory as a unit to avoid cyclic filename hashes. Two levels keep
// the audio and texture URLs relative to the same assets/ directory.
const prefix = 'code/' + digest.digest('hex').slice(0, 16);
const dir = resolve(out, prefix);
// A stable virtual output path keeps map source paths and chunk hashes reproducible.
const virtual = resolve(game, prefix);
await mkdir(dir, { recursive: true });
const options = {
  absWorkingDir: game, entryPoints: entries, bundle: true, splitting: true, format: 'esm',
  target: 'es2022', minify: true, metafile: true, outdir: virtual, chunkNames: 'chunk-[hash]',
  alias: { 'three/addons': './vendor/three/addons', three: './vendor/three/three.module.js',
    'lil-gui': './vendor/lil-gui/lil-gui.esm.min.js' },
  plugins: [{ name: 'module-urls', setup(api) {
    api.onLoad({ filter: /\.js$/ }, ({ path }) => sources.has(path) ? { contents: sources.get(path) } : undefined);
  } }],
};
// Workers have independent JS heaps. Bundle each with its dependencies so they
// don't split the game's startup code into a separate chunk per worker.
// Keep maps in memory only. The decoder uses exactly the same chunk hashes as Pages.
const decode = process.argv[3] === '--decode';
async function emit(config) {
  const result = await build({ ...config, write: false, sourcemap: 'external' });
  for (const file of result.outputFiles) {
    if (file.path.endsWith('.map')) {
      if (decode && file.path === resolve(virtual, process.argv[5] + '.map')) {
        const { SourceMap } = await import('node:module');
        const entry = new SourceMap(JSON.parse(file.text)).findEntry(+process.argv[6]-1, +process.argv[7]-1);
        if (!entry.originalSource) throw Error('No mapping at that position');
        console.log(relative(game, resolve(virtual, entry.originalSource)) + ':' + (entry.originalLine+1) + ':' + (entry.originalColumn+1));
        process.exitCode = 0;
      }
    } else if (!decode) await writeFile(resolve(dir, relative(virtual, file.path)), file.contents);
  }
  return result;
}
if (decode) {
  if (prefix !== 'code/' + process.argv[4]) throw Error('Check out the matching revision. This build is ' + prefix);
  process.exitCode = 1;
}
await emit({ ...options, entryPoints: workers, splitting: false });

// esbuild splits on every distinct set of entry points. Give optional entries
// a common set of already-eager dependencies to keep those shared chunks together.
const { metafile } = await build({ ...options, write: false });
function reachable(path, seen = new Set()) {
  if (seen.has(path)) return seen;
  seen.add(path);
  for (const dep of metafile.inputs[path].imports)
    if (!dep.external && dep.kind !== 'dynamic-import') reachable(dep.path, seen);
  return seen;
}
const eager = reachable(entries.main);
const lazy = new Set(Object.values(metafile.inputs).flatMap(input =>
  input.imports.filter(i => i.kind === 'dynamic-import' && !eager.has(i.path)).map(i => i.path)));
const shared = new Set();
for (const entry of lazy)
  for (const path of reachable(entry)) if (eager.has(path)) shared.add(path);
const imports = [...shared].map(path => 'import ' + JSON.stringify(resolve(game, path)) + ';').join('\n');
for (const entry of lazy) {
  const path = resolve(game, entry);
  if (sources.has(path)) sources.set(path, sources.get(path) + '\n' + imports);
}
const result = await emit(options);
if (decode) process.exit(process.exitCode);
for (const [name, path] of css) await cp(path, resolve(dir, name));
for (const path of ['vendor/three/LICENSE', 'vendor/lil-gui/LICENSE.md']) await cp(resolve(game, path), resolve(out, path));
const styles = await readFile(resolve(game, 'presentation.css'), 'utf8');
const bootstrap = await readFile(new URL('./site_bootstrap.js', import.meta.url), 'utf8');
const html = (await readFile(resolve(game, 'index.html'), 'utf8'))
  .replace(/<script type="importmap">[\s\S]*?<\/script>\s*<link rel="modulepreload"[^>]*>/, '')
  .replace('<link rel="stylesheet" href="presentation.css">', '<style>' + styles + '</style>')
  .replace(/<script type="module">[\s\S]*?<\/script>/, () => '<script type="module">' + bootstrap.replaceAll('CODE/', prefix + '/') + '</script>')
  .replace(/<script type="module" src="src\/(main|visits)\.js"><\/script>/g, '');
await writeFile(resolve(out, 'index.html'), html);
await cp(resolve(game, 'assets'), resolve(out, 'assets'), { recursive: true });
await cp(resolve(game, 'sw.js'), resolve(out, 'sw.js'));
await cp(resolve(game, 'app'), resolve(out, 'app'), { recursive: true });
// Invalidate mutable map URLs only when asset contents change.
const assets = createHash('sha256');
async function hashAssets(dir) {
  for (const file of (await readdir(resolve(game, dir), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const path = dir + '/' + file.name;
    if (file.isDirectory()) await hashAssets(path);
    else assets.update(path).update(await readFile(resolve(game, path)));
  }
}
await hashAssets('assets');
const flag = JSON.parse(await readFile(resolve(game, 'sw.json'), 'utf8'));
const id = createHash('sha256').update(html).digest('hex');
await writeFile(resolve(out, 'sw.json'), JSON.stringify({ ...flag, id, assets: assets.digest('hex') }));
console.log(prefix, Object.keys(result.metafile.outputs).filter(f => f.endsWith('.js')).length, 'modules including', Object.keys(workers).length, 'workers');
