// Small CacheStorage stand-in for eviction and scope checks. No browser required.
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const root = 'https://game.invalid/yamhill-racer/';
let listener, usage = 0;
const source = await readFile(new URL('../game/sw.js', import.meta.url), 'utf8');
const env = {
  self: { registration: { scope: root }, addEventListener(type, fn) { if (type === 'fetch') listener = fn; } },
  navigator: { storage: { estimate: async () => ({ quota: 1000, usage }) } },
  URL, Response, Set, Map,
};
const { store, touch, restart } = runInNewContext(source + `
  revision = 'test';
  ({ store, touch, restart() { inventory = null; } })`, env);
const files = new Map();
const cache = {
  async match(key) { return files.get(key)?.clone(); },
  async keys() { return [...files.keys()].map(url => ({ url })); },
  async put(key, response) { files.set(key, response); },
  async delete(key) { return files.delete(key); },
};
const url = name => root + 'assets/' + name;
async function save(name) {
  await store(cache, 'test', url(name), new Response('x'.repeat(40)));
}
await save('world.json');
await save('tiles/a/height');
await save('tiles/a/ground');
await save('tiles/b/height');
touch(url('tiles/a/ground'));
usage = 890;
await save('tiles/c/height');
assert(!files.has(url('tiles/b/height')), 'evict least recently visited tile');
restart();
await save('tiles/d/height');
assert(!files.has(url('tiles/a/ground')) && !files.has(url('tiles/a/height')), 'evict whole tile after restart');
assert(files.has(url('world.json')) && files.has(url('tiles/c/height')));
usage = 1000;
await save('tiles/d/ground');
assert(!files.has(url('tiles/d/ground')), 'skip writes without quota');
for (const path of ['https://tiles.invalid/map', root + 'stats', root + 'relay', root + 'sw.json', root + 'src/main.js']) {
  listener({ request: new Request(path), respondWith() { assert.fail('intercepted ' + path); } });
}
console.log('PASS scope, quota, place eviction and inventory restart');
