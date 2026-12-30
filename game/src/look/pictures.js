// All stacks share the connection. A picture waiting for a browser slot
// must not time out while another is still receiving data.
const STALL = 25000;
let lastProgress = 0;

async function download(url, retry) {
  const controller = new AbortController(), started = performance.now();
  let timer = setTimeout(check, STALL);
  function check() {
    const remaining = STALL - (performance.now() - Math.max(started, lastProgress));
    if (remaining > 0) timer = setTimeout(check, remaining);
    else controller.abort();
  }
  try {
    const r = await fetch(url, { signal: controller.signal, cache: retry ? 'reload' : 'default' });
    if (!r.ok) throw Error(String(r.status));
    lastProgress = performance.now();
    const reader = r.body.getReader(), chunks = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.length) { lastProgress = performance.now(); chunks.push(value); }
    }
    return new Blob(chunks, { type: r.headers.get('content-type') || 'image/webp' });
  } finally { clearTimeout(timer); }
}

// Shared by the surface and foliage stacks. Retry the failed picture only,
// including a failed decode, then let that layer keep its neutral pixels.
export async function picture(url, width, height) {
  for (let attempt = 0; attempt < 2; attempt++) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(await download(url, attempt), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      if (width && (bitmap.width !== width || bitmap.height !== height)) throw Error('wrong picture size');
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    } catch (error) {
      if (attempt) console.warn('Using neutral texture for', url, error.message);
    } finally { bitmap?.close(); }
  }
  return null;
}

// Shader materials share the uniform object. Upload its replacement first,
// then drop the temporary GPU allocation without changing sampler types.
export function replaceTexture(renderer, uniform, texture) {
  renderer.initTexture(texture);
  uniform.value?.dispose();
  uniform.value = texture;
}
