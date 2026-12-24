"""Clear finished, joined tiles. YR_ASSETS points at the complete staged assets.
Only replace the buildings array in packed tile JSON. Reports go outside game/.
"""
import argparse
from collections import Counter, defaultdict
from functools import lru_cache
import gzip
import json
import math
import os
from pathlib import Path
import subprocess

import numpy as np
import shapely as sh
from shapely.ops import nearest_points

from jsoncodec_v3 import dumps, matrix

GAP = 1.05
MOVE = 4


def polygon(pts):
    p = sh.Polygon(pts)
    return p if p.is_valid else p.buffer(0)


def read_sites(rows):
    roads, radii, kinds, houses, ids, fixed, posts = [], [], [], [], [], [], []
    for row in rows:
        t = json.loads(row)
        for kind, radius, pts in t['roads']:
            roads.append(sh.LineString(pts))
            radii.append(radius)
            kinds.append(kind)
        for ring in t['rings']:
            if len(ring) < 3:
                continue
            roads.append(polygon(ring))
            radii.append(0)
            kinds.append('junction')
        for i, (pts, replaced, height) in enumerate(t['houses']):
            houses.append(polygon(pts))
            ids.append((t['key'], i, replaced, height))
        fixed.extend(map(polygon, t['fixed']))
        posts.extend(t['posts'])
    return (np.array(roads), np.array(radii), kinds, np.array(houses), ids,
            sh.STRtree(fixed + list(sh.points(np.asarray(posts).reshape(-1, 2)))))


def water_test(root):
    world = json.loads((root/'world.json').read_bytes())
    size, step, margin = world['tile'], world['hstep'], world['hm']
    n = world['hn'] + 2 * margin
    tiles = set(map(tuple, world['tiles']))

    @lru_cache(12)
    def wet(x, z):
        path = root/'tiles'/f'{x}_{z}'
        def raster(name, dtype, width):
            buf = gzip.decompress((path/(name+'.bin.gz')).read_bytes())
            return np.frombuffer(buf, dtype).reshape(width, width)
        return raster('surface', 'u1', size), raster('ponds', '<u2', n)

    def test(q):
        x0, z0, x1, z1 = (v + size / 2 for v in q.bounds)
        for x in range(math.floor(x0/size), math.floor(x1/size)+1):
            for z in range(math.floor(z0/size), math.floor(z1/size)+1):
                if (x, z) not in tiles:
                    return True
                a, b = max(0, int(x0-x*size)), max(0, int(z0-z*size))
                c, d = min(size, math.ceil(x1-x*size)), min(size, math.ceil(z1-z*size))
                surf, ponds = wet(x, z)
                i, j, k, l = [int(v/step+.5)+margin for v in (a,b,c,d)]
                if (surf[b:d, a:c] == 5).any() or ponds[j:l+1, i:k+1].any():
                    return True
        return False
    return test


def shifted(p, edge, distance, partial=False):
    # Move perpendicular to the closest edge. Quantize the displacement once,
    # keeping wall lengths and angles (including those of rotated houses).
    a, b = nearest_points(edge, p)
    if partial and a.equals(b):
        a, b = nearest_points(edge, p.centroid)
    dx, dz = b.x-a.x, b.y-a.y
    length = math.hypot(dx, dz)
    if length < .001 or p.geom_type != 'Polygon':
        return
    for d in ((MOVE, 2) if partial else (distance+.025, MOVE)):
        if d > MOVE:
            continue
        delta = np.round(np.array([dx, dz]) * (d/length), 2)
        if np.linalg.norm(delta) > MOVE:
            delta = np.trunc(np.array([dx, dz]) * (100*d/length))/100
        yield sh.Polygon(np.round(np.asarray(p.exterior.coords)+delta, 2))


def trim(p, lines, widths):
    # Circumscribe circular joins so the chords and cm rounding stay clear.
    masks = sh.buffer(lines, (widths+GAP+.025)/math.cos(math.pi/48), quad_segs=12)
    exclusion = sh.union_all(masks)
    minimum = max(25, .6*p.area)
    if p.area < minimum:
        return None
    for tol in (.3, .08):
        # Simplify only the road side. Straighten bends without cutting a chord
        # across an existing recess or moving any other wall.
        cut = p.difference(exclusion.buffer(tol).simplify(tol))
        for part in sorted(sh.get_parts(cut), key=sh.area, reverse=True):
            if part.area < minimum or part.interiors:
                continue
            core = part.buffer(-.8, join_style='mitre')
            if core.is_empty or core.geom_type != 'Polygon':
                continue
            clean = core.buffer(.8, join_style='mitre').intersection(part)
            if clean.geom_type != 'Polygon':
                continue
            for eps in (.4, .08, .01):
                q = sh.Polygon(np.round(clean.simplify(eps).exterior.coords, 2))
                if not q.is_valid or q.area < minimum or q.minimum_clearance < .25:
                    continue
                if p.buffer(.008).covers(q) and np.all(sh.distance(q, lines) >= widths+GAP):
                    return q
    return None


def fit_fences(changes, water, areas):
    # Only try shorter walls near water. Each alternative fits entirely inside
    # the accepted polygon, so it cannot introduce a road or building overlap.
    candidates = defaultdict(list)
    for key, edits in changes.items():
        for slot, q in edits.items():
            if q is None or not 55 <= q.area <= 480 or not water(q.buffer(.6)):
                continue
            choices = [list(q.exterior.coords[:-1])]
            for inset in (.1, .2, .3, .4, .5):
                r = q.buffer(-inset, join_style='mitre')
                if r.geom_type != 'Polygon' or r.is_empty:
                    break
                r = sh.Polygon(np.round(r.exterior.coords, 2))
                if r.area < .6*areas[key, slot] or not r.is_valid or r.minimum_clearance < .25:
                    continue
                if q.covers(r):
                    choices.append(list(r.exterior.coords[:-1]))
            candidates[key].append([slot, choices])
    if candidates:
        tool = Path(__file__).with_name('building_fences.mjs')
        result = subprocess.check_output(['node', tool], input=dumps(candidates))
        for key, slot, points in json.loads(result):
            changes[key][slot] = sh.Polygon(points)


def rewrite(path, changes):
    # Preserve even numeric spellings outside buildings. Use the codec for
    # changed coordinates only, leaving all pooled paths and indices intact.
    raw = gzip.decompress(path.read_bytes())
    start = raw.index(b'"buildings":') + len(b'"buildings":')
    tail = raw[start:].decode()
    values, end = json.JSONDecoder().raw_decode(tail)
    end = len(tail[:end].encode())
    out = []
    for i, b in enumerate(values):
        if i in changes:
            if changes[i] is None:
                continue
            pts = np.asarray(changes[i].exterior.coords[:-1]).tolist()
            b['pts'] = matrix(pts, [100, 100]) if isinstance(b['pts'], dict) else pts
        out.append(b)
    result = raw[:start] + dumps(out) + raw[start+end:]
    temp = path.with_suffix('.tmp')
    temp.write_bytes(gzip.compress(result, 9, mtime=0))
    temp.replace(path)


def run(root, report, sites):
    roads, radii, kinds, houses, ids, obstacles = sites
    routes = [sh.LineString([a[:2] for a in (r.get('track') or r['route'])])
              for r in json.loads((root/'challenges.json').read_bytes())]
    places = json.loads((root/'places.json').read_bytes())['places']
    # Search places are rounded to metres. Protect their buildings even
    # when the point lands just outside a wall.
    names = sh.STRtree([sh.Point(places[i+4:i+6]) for i in range(0, len(places), 6)])
    water = water_test(root)
    # Global indices cover both sides of a seam, including long buildings.
    blocks = sh.STRtree(houses)
    index = sh.STRtree(roads)
    near = defaultdict(list)
    hi, ri = index.query(houses, predicate='dwithin', distance=max(radii, default=0)+GAP+MOVE)
    gaps = sh.distance(houses[hi], roads[ri]) - radii[ri]
    hits = np.unique(hi[gaps < GAP])
    for i, j in zip(hi[gaps <= GAP+MOVE], ri[gaps <= GAP+MOVE]):
        near[i].append(j)
    areas = {(ids[i][0], ids[i][1]): houses[i].area for i in hits}
    changes = defaultdict(dict)
    log = []
    for i in hits:
        key, slot, replaced, height = ids[i]
        p = houses[i]
        js = sorted(near[i])
        lines, widths = roads[js], radii[js]
        margins = sh.distance(p, lines)-widths
        worst = margins.argmin()
        named = names.query(p, predicate='dwithin', distance=2)
        q = None
        action = 'fixed'
        if not replaced:
            def fits(candidate):
                if not candidate.is_valid or np.any(sh.distance(candidate, lines) < widths+GAP):
                    return False
                # The immutable tree finds both unchanged and shifted neighbours.
                if any(j != i and candidate.intersects(houses[j])
                       for j in blocks.query(candidate, predicate='dwithin', distance=MOVE+.01)):
                    return False
                if obstacles.query(candidate, predicate='dwithin', distance=.35).size or water(candidate):
                    return False
                return not any(r.distance(p) < 100 and r.distance(candidate)+1e-6 < r.distance(p)
                               for r in routes)

            needed = GAP-margins[worst]
            if needed <= MOVE:
                for candidate in shifted(p, lines[worst], needed):
                    if fits(candidate):
                        q, action = candidate, 'move'
                        break
            if q is None:
                close = margins < GAP+.15
                q = trim(p, lines[close], widths[close])
                if q is not None and np.any(sh.distance(q, lines) < widths+GAP):
                    q = None
                action = 'trim'
            if q is None:
                # At a deep bend a short setback plus a smaller cut can save
                # a house that would lose most of its area if cut in place.
                for moved in shifted(p, lines[worst], needed, partial=True):
                    close = sh.distance(moved, lines) < widths+GAP+.15
                    candidate = trim(moved, lines[close], widths[close]) if close.any() else moved
                    if candidate is not None and fits(candidate):
                        q, action = candidate, 'move_trim'
                        break
            if q is None:
                # Town schools exceed 400 m². Keep tall footprints too,
                # covering the smaller churches inferred by townbuild.js.
                action = 'review' if p.area >= 400 or height >= 11 or named.size else 'omit'
            if action != 'review':
                changes[key][slot] = q
                if q is not None:
                    houses[i] = q
        log.append(dict(tile=key, slot=slot, action=action, road=kinds[js[worst]],
                        gap=round(float(margins[worst]), 3), area=round(p.area, 1),
                        at=[round(p.centroid.x, 2), round(p.centroid.y, 2)],
                        names=[places[6*j] for j in named]))
    # The report also serves as the complete list of exceptions. Check
    # final footprints against all strips, including cross-tile moves.
    exempt = {i for i, entry in zip(hits, log) if entry['action'] in ('review', 'fixed', 'omit')}
    kept = [i for i in hits if i not in exempt]
    a, b = index.query(houses[kept], predicate='dwithin', distance=max(radii, default=0)+GAP)
    if np.any(sh.distance(houses[kept][a], roads[b]) < radii[b]+GAP):
        raise ValueError('a replacement footprint still conflicts with a street')
    fit_fences(changes, water, areas)
    report.mkdir(parents=True, exist_ok=True)
    (report/'buildings.json').write_bytes(dumps(log))
    (report/'exceptions.json').write_text(json.dumps([r for r in log if r['action'] in ('fixed','review')], indent=2))
    print(len(changes), 'tiles', Counter(r['action'] for r in log), flush=True)
    for key in sorted(changes):
        rewrite(root/'tiles'/key/'tile.json.gz', changes[key])
    (report/'changed-tiles.txt').write_text(''.join(k+'\n' for k in sorted(changes)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args()
    with subprocess.Popen(['node', Path(__file__).with_name('building_sites.mjs')], stdout=subprocess.PIPE) as proc:
        sites = read_sites(proc.stdout)
        if proc.wait():
            raise RuntimeError('could not read tile geometry')
    run(Path(os.environ['YR_ASSETS']), args.report, sites)
