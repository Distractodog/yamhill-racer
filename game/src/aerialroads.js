// Ground imagery contains footprints and fields, but roads are normally separate
// meshes. Rasterise the padded paths so a road crossing a tile edge stays joined.
export function aerialRoads(tile, tx, tz, size) {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(1024, 1024);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(canvas.width / size, canvas.height / size);
  ctx.translate((.5 - tx) * size, (.5 - tz) * size);
  ctx.lineJoin = ctx.lineCap = 'round';
  const colors = { asphalt: '#50535c', trail: '#c98d55', gravel: '#b9a888' };
  for (const path of tile.physPaths || tile.paths || []) {
    if (!colors[path.kind] || path.pts.length < 2) continue;
    ctx.strokeStyle = path.flat ? '#8f9196' : colors[path.kind];
    ctx.lineWidth = path.w;
    ctx.beginPath();
    for (const [x, z] of path.pts) ctx.lineTo(x, z);
    ctx.stroke();
  }
  return canvas.transferToImageBitmap();
}
