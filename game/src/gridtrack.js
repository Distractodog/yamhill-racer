// Extend the race corridor behind the grid: the ordinary rounded start cap would squash rows together.
export function gridTrack(points, start, count, kind) {
  if (!points?.length || !Number.isFinite(count) || count < 1) return points;
  const back = 16 + Math.ceil(count / 2) * (kind === 'jet' ? 16 : 8);
  const width = Math.max(kind === 'jet' ? 10 : 6, points[0][2]);
  return [[start.x - Math.sin(start.yaw) * back, start.z - Math.cos(start.yaw) * back, width],
    [points[0][0], points[0][1], width], ...points.slice(1)];
}
