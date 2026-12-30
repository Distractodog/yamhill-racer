"""Rank broken stream crossings around Sheridan. YR_RAW points to the source OSM and NAIP metadata."""
import json, math, os, signal
from pathlib import Path
import numpy as np
import shapely as sh
import rivers, tilefmt


def streams(raw, kinds=('stream',)):
    e = json.loads((raw / 'naip_info.json').read_text())['extent']
    cx, cy = [(e[k+'min'] + e[k+'max']) / 2 for k in 'xy']
    r = 6378137
    k = 1 / math.cosh(cy / r)
    for way in json.loads((raw / 'osm_region.json').read_text())['elements']:
        tags = way.get('tags', {})
        if tags.get('waterway') not in kinds or not way.get('geometry'):
            continue
        lon, lat = np.radians([(q['lon'], q['lat']) for q in way['geometry']]).T
        p = np.stack([(r*lon-cx)*k, (cy-r*np.log(np.tan(np.pi/4+lat/2)))*k], 1)
        channel = rivers.from_osm(tags, p)
        if len(p) > 1 and channel:
            yield way['id'], tags.get('name', ''), sh.LineString(p), channel['w']


def scan():
    ways = list(streams(Path(os.environ['YR_RAW'])))
    lines = sh.STRtree([w[2] for w in ways])
    print('source streams, km', len(ways), round(sum(w[2].length for w in ways)/1000), flush=True)
    hits = []
    for tx, tz in json.loads(Path('game/assets/world.json').read_text())['tiles']:
        if abs(tx) > 6 or abs(tz) > 5:
            continue
        d = Path('game/assets/tiles') / f'{tx}_{tz}'
        x, z = tx*2000, tz*2000
        area = sh.box(x-750, z-750, x+750, z+750)
        ids = lines.query(area, predicate='intersects')
        if not len(ids):
            continue
        def read(name): return tilefmt.read_bytes(d, name)
        tile = json.loads(read('tile.json'))
        roads = [p for p in tile['paths'] if p['kind'] == 'asphalt' and not p.get('bridge')]
        strips = [sh.LineString(p['pts']) for p in roads]
        tree = sh.STRtree(strips)
        levels = {int(i): y for i, y in tile.get('rivers', {}).items()}
        pools = np.frombuffer(read('ponds.bin'), '<u2').reshape(517, 517)
        ground = None
        for i in ids:
            osm, name, line, _ = ways[i]
            for j in tree.query(line, predicate='crosses'):
                road = strips[j]
                pt = road.intersection(line)
                if pt.geom_type != 'Point' or not area.contains(pt):
                    continue
                s = line.project(pt)
                if min(s, line.length-s) < 165:
                    continue
                a = np.arange(-160, 161)
                pts = sh.line_interpolate_point(line, s+a)
                u, v = sh.get_x(pts), sh.get_y(pts)
                def grid(arr, u, v):
                    return arr[np.rint((v-z)/4).astype(int)+258, np.rint((u-x)/4).astype(int)+258]
                if ground is None:
                    ground = np.frombuffer(read('height.bin'), '<f4').reshape(517, 517)
                h = grid(ground, u, v)
                w = np.array([levels.get(id, -np.inf) for id in grid(pools, u, v)])
                wet = h < w
                if not (wet[:160].any() and wet[161:].any()):
                    continue
                gap = np.argmax(wet[161:])+np.argmax(wet[159::-1])+2
                step = abs(np.diff(w[wet])).max()
                bend = 320 - math.hypot(u[-1]-u[0], v[-1]-v[0])
                norm = np.gradient(u) + 1j*np.gradient(v)
                norm = 9j*norm/np.maximum(abs(norm), .01)
                rise = max((grid(ground, u+sign*norm.real, v+sign*norm.imag)-w)[wet].max() for sign in (-1,1))
                near = sh.distance(pts, road)
                off = h[160]-np.median(w[wet & (abs(a) < 40)]) if (wet & (abs(a) < 40)).any() else 0
                ang = abs(near[150]+near[170])/20
                hits.append((gap+10*step+rise+0.2*bend, f'{tx}_{tz} {pt.x:.0f} {pt.y:.0f} gap {gap} step {step:.1f} rise {rise:.1f} bend {bend:.1f} road {roads[j]["w"]} delta {off:.1f} sin {ang:.2f} wet {wet.sum()} osm {osm} {name}'))
    for _, row in sorted(hits, reverse=True):
        print(row)


if __name__ == '__main__':
    signal.alarm(90)
    scan()
