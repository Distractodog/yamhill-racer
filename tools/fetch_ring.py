"""Vectors for the squares around a finished map, in resumable pieces (one request at a time).

YR_RAW=OUT python tools/fetch_ring.py osm      --list new.json --old OLD_VECTORS
YR_RAW=OUT python tools/fetch_ring.py overture --list new.json --old OLD_VECTORS --release YYYY-MM-DD.N
YR_RAW=OUT python tools/fetch_ring.py counts   --list new.json --base ASSETS

OUT needs naip_info.json. OLD_VECTORS is the folder the finished map was built from. Its OSM objects win over
newer copies of the same id, so roads and rivers at the old edge keep the shape they were built with.
Pieces stay in OUT/parts. Run again after an interruption. overture needs the overturemaps package.
"""
import argparse
from collections import defaultdict
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.parse

import fetch_tiles as ft

RAW = Path(ft.RAW)
PARTS = RAW / 'parts'
CELL = 8                       # squares per side of one request
LAND = ['landuse"~"^(grass|recreation_ground|cemetery|village_green|commercial|retail|industrial|garages)$',
        'leisure"~"^(park|pitch|playground|garden|golf_course|sports_centre)$', 'amenity"="parking']


def box(tiles, margin):
    x, z = zip(*tiles)
    half = ft.TILE / 2 + margin
    w, n = ft.world_to_lonlat(min(x)*ft.TILE - half, min(z)*ft.TILE - half)
    e, s = ft.world_to_lonlat(max(x)*ft.TILE + half, max(z)*ft.TILE + half)
    return w, s, e, n


def cells(tiles):
    groups = defaultdict(list)
    for x, z in tiles:
        groups[x // CELL, z // CELL].append((x, z))
    return sorted(groups.items())


def query(layer, bounds):
    """The same selections as fetch_tiles.py fetch_osm / fetch_landuse."""
    w, s, e, n = bounds
    bb = f'{s},{w},{n},{e}'
    if layer == 'osm_region':
        body = (f'way["highway"]({bb});way["building"]({bb});way["natural"="water"]({bb});'
                f'way["waterway"~"river|stream|canal"]({bb});relation["natural"="water"]({bb});')
    else:
        body = ''.join(f'way["{s}"]({bb});relation["{s}"]({bb});' for s in LAND)
    return f'[out:json][timeout:180];({body});out tags geom;'


def patient(url, name):
    """The public server is often full for a while. Wait longer each time, up to three hours in all."""
    for wait in (60, 120, 300, 600, 900, 1800, 3600, 3600, None):
        try:
            return ft.get(url, tries=3)
        except OSError as e:
            if wait is None:
                raise
            print(name, e, f'- next try in {wait} s', flush=True)
            time.sleep(wait)


def merge(old, parts):
    """Old objects first and unchanged, then every new (type, id) once. Also returns how many old ones differ now."""
    rows = {(e['type'], e['id']): e for e in old}
    first, changed = set(rows), 0
    for part in parts:
        for e in part:
            k = e['type'], e['id']
            if k in first:
                changed += e.get('geometry') != rows[k].get('geometry')
            else:
                rows[k] = e
    return list(rows.values()), changed


def osm(tiles, old):
    for layer in ('osm_region', 'osm_landuse'):
        # Land use is small: four requests. Roads and buildings are cut finer.
        known = {tuple(t) for t in json.loads((old / 'footprints.geojson').read_bytes())['metadata']['tiles']}
        pieces = [(f'{i}_{j}', g) for (i, j), g in cells(tiles)] if layer == 'osm_region' else \
            list(strips(tiles, set(map(tuple, ft._world['tiles'])) | known).items())
        for name, group in pieces:
            path = PARTS / f'{layer}_{name}.json'
            if path.exists():
                continue
            t = time.time()
            url = 'https://overpass-api.de/api/interpreter?' + urllib.parse.urlencode({'data': query(layer, box(group, 1000))})
            data = patient(url, path.name)
            result = json.loads(data)
            # An empty land use answer is possible in forest. A remark always means an incomplete one.
            if result.get('remark') or 'elements' not in result or layer == 'osm_region' and not result['elements']:
                raise ValueError(f'{path.name}: {result.get("remark") or "empty"}')
            ft.save(path, lambda f: f.write(data))
            print(path.name, len(group), 'squares', len(result['elements']), 'objects',
                  f'{len(data)/1e6:.1f} MB {time.time()-t:.0f}s', flush=True)
            time.sleep(5)
        source = json.loads((old / f'{layer}.json').read_bytes())
        parts, stamps = [], []
        for name, _ in pieces:
            p = json.loads((PARTS / f'{layer}_{name}.json').read_bytes())
            parts.append(p['elements'])
            stamps.append(p['osm3s']['timestamp_osm_base'])
        rows, changed = merge(source['elements'], parts)
        out = dict(source, elements=rows, ring=dict(timestamps=[min(stamps), max(stamps)]))
        ft.save(RAW / f'{layer}.json', lambda f: f.write(json.dumps(out).encode()))
        print(layer, len(source['elements']), 'old +', len(rows)-len(source['elements']), 'new;', changed,
              'old objects have a newer shape (old one kept)', flush=True)


def strips(tiles, old):
    """Four boxes around the old map, so its inside is not downloaded again."""
    x0, x1 = (f(x for x, _ in old) for f in (min, max))
    z0, z1 = (f(z for _, z in old) for f in (min, max))
    groups = dict(north=[t for t in tiles if t[1] < z0], south=[t for t in tiles if t[1] > z1])
    rest = [t for t in tiles if z0 <= t[1] <= z1]
    mid = (x0 + x1) / 2
    groups.update(west=[t for t in rest if t[0] < mid], east=[t for t in rest if t[0] > mid])
    return {k: v for k, v in groups.items() if v}


def overture(tiles, old, release):
    from fetch_buildings import clip_features, summarize, tile_region, CREDIT, LICENSE, SOURCE
    base = json.loads((old / 'footprints.geojson').read_bytes())
    region = tile_region(tiles, ft.TILE, ft.world_to_lonlat)
    done = {tuple(t) for t in base['metadata']['tiles']}
    features, digests = [], {}
    for name, group in strips(tiles, set(map(tuple, ft._world['tiles'])) | done).items():
        path = PARTS / f'overture_{name}.geojson'
        if not path.exists():
            ft.check_space()
            part = PARTS / f'overture_{name}.part.geojson'
            subprocess.run([sys.executable, '-m', 'overturemaps', 'download', '--bbox=' + ','.join(map(str, box(group, 0))),
                            '--release', release, '--type=building', '-f', 'geojson', '-o', str(part)], check=True)
            os.replace(part, path)
        data = path.read_bytes()
        digests[name] = hashlib.sha256(data).hexdigest()
        rows = json.loads(data)['features']
        print(name, len(group), 'squares', len(rows), 'buildings', f'{len(data)/1e6:.0f} MB', flush=True)
        features += rows
    clipped, stats = clip_features(features, region)
    ring = dict(source=SOURCE, release=release, license=LICENSE, attribution=CREDIT, tiles=list(tiles),
                extract_sha256=digests, clip_statistics=stats, **summarize(clipped))
    # Both sets are clipped to their own squares, so a building across the old edge is in both, one part each.
    out = dict(type='FeatureCollection', metadata=dict(base['metadata'], ring=ring), features=base['features'] + clipped)
    ft.save(RAW / 'footprints.geojson', lambda f: f.write(json.dumps(out, separators=(',', ':')).encode()))
    print(json.dumps(stats), len(base['features']), 'old +', len(clipped), 'new', flush=True)


def counts(tiles, assets):
    """Objects per new square against its neighbours in the finished map. Writes OUT/counts.json."""
    from check_expansion import osm_counts
    old = set(map(tuple, json.loads((assets / 'world.json').read_bytes())['tiles']))
    edge = {t for t in old if any((t[0]+i, t[1]+j) in tiles for i in (-1, 0, 1) for j in (-1, 0, 1))}
    rows = osm_counts(RAW, sorted(set(tiles) | edge))
    (RAW / 'counts.json').write_text(json.dumps({f'{x}_{z}': dict(c, old=(x, z) in old) for (x, z), c in rows.items()}, indent=1))
    for name, group in (('old edge', edge), ('new', tiles)):
        for kind in ('road', 'building', 'overture', 'water'):
            n = sorted(rows[t][kind] for t in group)
            print(f'{name:9}{kind:9} squares {len(n)} empty {n.count(0)} median {n[len(n)//2]} mean {sum(n)/len(n):.0f} max {n[-1]}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('action', choices=['osm', 'overture', 'counts'])
    parser.add_argument('--list', type=Path, required=True)
    parser.add_argument('--old', type=Path)
    parser.add_argument('--base', type=Path)
    parser.add_argument('--release')
    args = parser.parse_args()
    squares = sorted(map(tuple, json.loads(args.list.read_bytes())))
    PARTS.mkdir(parents=True, exist_ok=True)
    if args.action == 'osm':
        osm(squares, args.old)
    elif args.action == 'overture':
        overture(squares, args.old, args.release)
    else:
        counts(squares, args.base)
