"""Plan and audit a larger map around a finished one. No network or game writes.

python tools/check_expansion.py list new.json
YR_RAW=... python tools/check_expansion.py audit report.json --old OLD_RAW --fallback FROM_WINDOWS

YR_BASE=ASSETS   the finished map to grow (default game/assets)
YR_PLAN=FILE     what to add: {base: squares in the finished map, rim: new radius in m, new: [[tx, tz], ...],
                 aim_bytes, max_bytes: size of the whole game}. See tools/next_map.json.
                 Without a plan: every square within five of the finished map, rim + 10 km.
"""
import argparse
from collections import Counter
import json
import math
import os
from pathlib import Path
import numpy as np
from PIL import Image


BANDS = 5
SCENERY = 600                  # m of land kept outside the rim
BASE = Path(os.environ.get('YR_BASE') or Path(__file__).resolve().parents[1] / 'game/assets')
PLAN = json.loads(Path(os.environ['YR_PLAN']).read_bytes()) if os.environ.get('YR_PLAN') else None


def radius(world):
    return PLAN['rim'] if PLAN else world['rim']['r'] + BANDS * world['tile']


def distance(tile, rim, size=2000):
    """From the middle of the round map to the nearest point of a square."""
    return math.hypot(*(max(0, abs(t*size - c) - size/2) for t, c in zip(tile, (rim['cx'], rim['cz']))))


def expansion(world):
    old = set(map(tuple, world['tiles']))
    if PLAN:
        added = set(map(tuple, PLAN['new']))
        if len(old) != PLAN['base'] or old & added or len(added) != len(PLAN['new']):
            raise ValueError(f'The plan is for a map of {PLAN["base"]} squares without the new ones; YR_BASE has {len(old)}')
        reach = PLAN['rim'] + SCENERY
        span = range(-math.ceil(reach/2000) - 10, math.ceil(reach/2000) + 11)
        holes = {(x, z) for x in span for z in span if distance((x, z), world['rim']) < reach} - old - added
        if holes:
            raise ValueError(f'No land within {SCENERY} m of the rim at {sorted(holes)}')
        return old, added
    area = {(x+i, z+j) for x, z in old for i in range(-BANDS, BANDS+1) for j in range(-BANDS, BANDS+1)}
    return old, area - old


def osm_counts(raw, tiles):
    """Count intersecting source ways, including long segments with no node in the tile."""
    from shapely import STRtree, box, LineString, Polygon
    from fetch_tiles import world_to_lonlat, TILE
    boxes = []
    for x, z in tiles:
        w, n = world_to_lonlat((x-.5)*TILE, (z-.5)*TILE)
        e, s = world_to_lonlat((x+.5)*TILE, (z+.5)*TILE)
        boxes.append(box(w, s, e, n))
    index = STRtree(boxes)
    counts = {tile: Counter(road=0, building=0, water=0) for tile in tiles}
    for filename in ('osm_landuse.json', 'osm_region.json'):
        data = json.loads((raw / filename).read_bytes())
        if data.get('remark') or not data.get('elements'):
            raise ValueError(f'{filename} incomplete: {data.get("remark")}')
        if filename == 'osm_landuse.json':
            continue
        for feature in data['elements']:
            tags = feature.get('tags', {})
            kinds = []
            if 'highway' in tags:
                kinds.append('road')
            if 'building' in tags:
                kinds.append('building')
            if tags.get('natural') == 'water' or 'waterway' in tags:
                kinds.append('water')
            if not kinds:
                continue
            hits = set()
            for part in feature.get('members', [feature]):
                pts = [(q['lon'], q['lat']) for q in part.get('geometry', []) if q]
                if len(pts) < 2:
                    continue
                shape = Polygon(pts) if len(pts) >= 4 and pts[0] == pts[-1] else LineString(pts)
                hits.update(index.query(shape, predicate='intersects'))
            for i in hits:
                counts[tiles[i]].update(kinds)
    # The supplementary extract is clipped to the new tiles. Count actual area,
    # not a neighbour touching the polygon along a shared edge.
    footprints = raw / 'footprints.geojson'
    if footprints.exists():
        from shapely.geometry import shape as geometry
        for row in counts.values():
            row['overture'] = 0
        for feature in json.loads(footprints.read_bytes())['features']:
            polygon = geometry(feature['geometry'])
            for i in index.query(polygon, predicate='intersects'):
                if polygon.intersection(boxes[i]).area > 0:
                    counts[tiles[i]]['overture'] += 1
    return counts


def raster(folder, heights=False):
    dem = np.load(folder / 'dem.npy')
    if dem.dtype != np.float32 or dem.shape != (533, 533) or not np.isfinite(dem).all() or dem.min() < -60 or dem.max() > 2000:
        raise ValueError('invalid DEM')
    if heights:
        return dem, None
    with Image.open(folder / 'naip.jpg') as image:
        if image.size != (2128, 2128) or image.mode != 'RGB' or image.format != 'JPEG':
            raise ValueError('invalid NAIP format')
        rgb = np.asarray(image)
    if rgb.std() < 1 or rgb.mean() < 3 or (rgb.max(axis=2) < 3).mean() > .1:
        raise ValueError('blank or black NAIP')
    return dem, rgb


def compare(new, old, dx, dz):
    # Compare the same ground in both margins (128 m), not neighbouring hills.
    result = {}
    for label, a, b, width in zip(('height_m', 'rgb'), new, old, (33, 128)):
        if b is None:
            continue
        if dx:
            a, b = a.swapaxes(0, 1), b.swapaxes(0, 1)
        if dx + dz < 0:
            a, b = b, a
        diff = np.abs(a[-width:].astype(float) - b[:width])
        result[label] = [float(diff.mean()), float(np.percentile(diff, 95)), float(diff.max())]
    return result


def tile_folder(key, roots, names=('dem.npy', 'naip.jpg', 'chm.npy')):
    """Prefer the first complete tile. An interrupted download must not shadow a complete one.
    A root is a raw folder (squares in ROOT/tiles) or holds the squares itself."""
    for root in roots:
        folder = (root / 'tiles' if (root / 'tiles').is_dir() else root) / key
        if all((folder / name).is_file() for name in names):
            return folder
    raise FileNotFoundError(f'{key} incomplete in all tile folders')


def audit(old, added, old_roots, output, fallback):
    from fetch_tiles import RAW
    raw = Path(RAW)
    roots = [raw / 'tiles', fallback or raw.parent / 'from-windows']
    tiles = sorted(added)
    counts = osm_counts(raw, tiles)
    report = {}
    for x, z in tiles:
        key = f'{x}_{z}'
        row = report[key] = dict(counts[x, z], borders={})
        try:
            folder = tile_folder(key, roots)
            row['source'] = folder.parent.name
            dem, rgb = raster(folder)
            chm = np.load(folder / 'chm.npy')
            if chm.dtype != np.float32 or chm.shape != (2128, 2128) or not np.isfinite(chm).all() or chm.min() < 0 or chm.max() > 150:
                raise ValueError('invalid canopy')
            row.update(low=float(dem.min()), high=float(dem.max()), canopy=float(chm.max()))
            if not chm.any():
                row['review'] = 'zero canopy'
            for dx, dz in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                if (x+dx, z+dz) in old:
                    other = f'{x+dx}_{z+dz}'
                    side = tile_folder(other, old_roots, ('dem.npy',))
                    ref = raster(side, not (side / 'naip.jpg').is_file())     # the laptop has only the old heights
                    row['borders'][other] = compare((dem, rgb), ref, dx, dz)
        except (OSError, ValueError, EOFError) as exc:
            row['error'] = str(exc)
    output.write_text(json.dumps(report, indent=2))
    print('Sources:', dict(Counter(row.get('source', 'missing') for row in report.values())))
    borders = [b for row in report.values() for b in row['borders'].values()]
    print(len(borders), 'shared sides checked')
    for label in ('height_m', 'rgb'):
        values = np.array([b[label] for b in borders if label in b])
        if len(values):
            print(label, 'mean absolute difference, worst side p95, max:',
                  values[:, 0].mean(), values[:, 1].max(), values[:, 2].max())
    bad = [key for key, row in report.items() if 'error' in row or 'review' in row]
    print(f'{len(report)} tiles, {len(bad)} missing or needing review')
    return bool(bad)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['list', 'audit'])
    parser.add_argument('output', type=Path)
    parser.add_argument('--old', type=Path, nargs='+', help='raw folders of the finished map')
    parser.add_argument('--fallback', type=Path, help='second tile directory (default: sibling from-windows)')
    parser.add_argument('--world', type=Path, default=BASE / 'world.json')
    args = parser.parse_args()
    old, added = expansion(json.loads(args.world.read_bytes()))
    if args.action == 'list':
        args.output.write_text(json.dumps(sorted(added, key=lambda t: (t[1], t[0]))))
        print(len(old), '+', len(added), '=', len(old | added))
        xs, zs = zip(*(old | added))
        for z in range(min(zs), max(zs)+1):
            print(''.join('#' if (x, z) in old else '+' if (x, z) in added else ' '
                          for x in range(min(xs), max(xs)+1)).rstrip())
    else:
        if not args.old:
            parser.error('audit needs --old')
        raise SystemExit(audit(old, added, args.old, args.output, args.fallback))
