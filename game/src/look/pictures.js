// Shared by the surface and foliage stacks. Retry the failed picture only,
// including a failed decode, then let that layer keep its neutral pixels.
export async function picture(url, width, height) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 25000);
    let bitmap;
    try {
      const r = await fetch(url, { signal: abort.signal, cache: attempt ? 'reload' : 'default' });
      if (!r.ok) throw Error(String(r.status));
      bitmap = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      if (width && (bitmap.width !== width || bitmap.height !== height)) throw Error('wrong picture size');
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    } catch (error) {
      if (attempt) console.warn('Using neutral texture for', url, error.message);
    } finally { clearTimeout(timer); bitmap?.close(); }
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
