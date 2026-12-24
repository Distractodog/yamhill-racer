import { gunzip } from './tilepack.js';

async function readNavigation() {
  const url = './assets/navigation.json';
  let response = await fetch(url + '.gz');
  // During a Pages rollout an edge may still have only the previous asset.
  if (response.status === 404) response = await fetch(url);
  if (!response.ok) throw Error('Road data unavailable');
  const bytes = await response.arrayBuffer();
  // Fetch already decompresses servers' Content-Encoding: gzip responses.
  const header = new Uint8Array(bytes, 0, 2);
  const json = header[0] === 0x1f && header[1] === 0x8b ? await gunzip(bytes) : bytes;
  return JSON.parse(new TextDecoder().decode(json));
}

// Directions and Autoland build different indexes over the same immutable data.
let loading;
export function loadNavigation() {
  return loading ??= readNavigation().catch(error => {
    loading = null;
    throw error;
  });
}
