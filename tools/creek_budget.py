"""Time and size of an in-memory prototype channel table. No asset writes.
YR_RAW=<source directory> python tools/creek_budget.py
Includes existing perennial river, canal and stream ways. A production pass
must also connect split lines at OSM tunnel tags, grade the whole watershed
and resolve duplicate carriageways before making culverts."""
import gzip
import json
import os
import signal
import struct
import time
from pathlib import Path

import numpy as np
import shapely as sh

from creek_scan import streams, rivers, tilefmt


def estimate():
    start = time.monotonic()
    ways = list(streams(Path(os.environ['YR_RAW']), rivers.WIDTH))
    lines = sh.STRtree([w[2] for w in ways])
    assets = Path('game/assets')
    tiles = json.loads((assets/'world.json').read_text())['tiles']
    length = count = total = packed = crossings = bridges = vertices = pieces = 0
    for tx, tz in tiles:
        x, z = tx*2000-1000, tz*2000-1000
        box = sh.box(x, z, x+2000, z+2000)
        ids = lines.query(box, predicate='intersects')
        if not len(ids):
            continue
        count += 1
        path = assets/'tiles'/f'{tx}_{tz}'
        tile = json.loads(tilefmt.read_bytes(path, 'tile.json'))
        roads = [r for r in tile['paths'] if r['kind'] in ('asphalt','gravel')]
        tree = sh.STRtree([sh.LineString(r['pts']) for r in roads])
        ground = np.frombuffer(tilefmt.read_bytes(path,'height.bin'),'<f4').reshape(517,517)
        table = bytearray()
        for i in ids:
            osm, _, line, width = ways[i]
            for part in sh.get_parts(line.intersection(box)):
                if part.length < .1:
                    continue
                pieces += 1
                length += part.length
                # Preserve every bend and add profile control at least every 15 m.
                coords = sh.get_coordinates(sh.segmentize(part,15)) - [x,z]
                u, v = np.rint(coords.T/4).astype(int)+8
                y = np.minimum.accumulate(ground[v,u]-.5)
                points = np.column_stack((np.rint(coords*10),np.rint(y*100)))
                vertices += len(points)
                # Six bytes per point. Heights relative to the first, centimetres.
                table.extend(struct.pack('<IHHf',osm,len(points),round(width*10),y[0]))
                points[:,2] -= points[0,2]
                table.extend(np.diff(points,axis=0,prepend=[[0,0,0]]).astype('<i2').tobytes())
                for j in tree.query(part,predicate='crosses'):
                    road = roads[j]
                    for pt in sh.get_parts(part.intersection(tree.geometries[j])):
                        if pt.geom_type != 'Point':
                            continue
                        if road.get('bridge'):
                            bridges += 1
                            continue
                        crossings += 1
                        table.extend(struct.pack('<HHHH',j,round(part.project(pt)*10),round(road['w']*10),round(width*10)))
        total += len(table)
        packed += len(gzip.compress(table,compresslevel=6))
    print('tiles',count,'of',len(tiles),'km',round(length/1000),'pieces',pieces,'points',vertices,
          'street intersections',crossings,'bridge intersections',bridges,'raw bytes',total,'gzip bytes',packed,
          'seconds',round(time.monotonic()-start,2))


if __name__ == '__main__':
    signal.alarm(240)
    estimate()
