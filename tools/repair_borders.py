"""Repair the last known faults at the borders of the 1,740-square map, in finished squares too.

  YR_ASSETS=<staged assets> python tools/repair_borders.py [--out DIR]

Each fault is named here with its squares. Nothing further than 80 m from a
fault changes, and every changed file is printed. A second run finds nothing
to do. --out also copies just the changed files to DIR, with list.txt
(sha256 before and after). Run it on a copy of the map, after the join.

  strays   road pieces left over at the edge of older, smaller maps. There is
           no such road in OpenStreetMap and only one square had them.
  track    (9000, -29070): the older square 5_-14 ended here, and its last
           ground row lifted the track up to 4.4 m off the ground. 4_-15 has
           the height that fits the ground.
  dip      (13180, -39013): the older square 7_-19 ended here. Its road sank
           4 m below the ground of the new survey (repair_borders.json).
  corner   (47000, -28870): only one square could see a ramp that is in the
           way of a sidewalk corner (expansion_corners.reach).
"""
import argparse
import hashlib
import json
import os
from pathlib import Path

import numpy as np

import tilefmt
from expansion_band import samples
from expansion_corners import reach
from heightcodec_v3 import encode_land

N, M = 517, 8
# square, list, class, first point, last point
STRAYS = [
    ('5_9', 'paths', 'service:driveway', [10073.24, 19000.0], [10067.24, 19000.0]),
    ('5_9', 'physPaths', 'service:driveway', [10078.32, 19005.0], [10061.81, 19005.0]),
    ('6_-19', 'physPaths', 'unclassified', [12757.52, -39013.0], [12751.48, -39013.0]),
    ('6_-19', 'physPaths', 'track', [12757.42, -39012.0], [12750.88, -39012.0]),
    ('7_-19', 'physPaths', 'unclassified', [13180.09, -39013.0], [13155.75, -39013.0]),
    ('10_-19', 'physPaths', 'service', [20593.18, -39012.0], [20567.96, -39012.0]),
    ('10_-19', 'physPaths', 'tertiary', [20599.4, -39014.0], [20598.39, -39014.0]),
    ('16_-6', 'paths', 'tertiary', [33000.0, -11018.87], [33000.0, -11018.1]),
    ('16_-6', 'physPaths', 'tertiary', [33014.0, -11021.01], [33010.8, -11016.73]),
    ('16_-6', 'physPaths', 'tertiary', [33010.82, -11016.18], [33014.0, -11012.7]),
    ('16_-6', 'physPaths', 'service:driveway', [33005.0, -11005.87], [33000.0, -10995.0]),
    ('16_-5', 'paths', 'service:driveway', [33000.0, -10997.53], [33000.0, -10991.64]),
    ('16_-5', 'physPaths', 'service:driveway', [33003.85, -11005.0], [33005.0, -10982.91]),
]


class Map:
    """The squares in hand. Only what differs in the end is written."""

    def __init__(self, assets):
        self.tiles, self.data, self.land = Path(assets)/'tiles', {}, {}

    def road(self, t):
        if t not in self.data:
            self.data[t] = tilefmt.read_json(str(self.tiles/t))
        return self.data[t]

    def ground(self, t):
        if t not in self.land:
            raw = tilefmt.read_bytes(str(self.tiles/t), 'height.bin')
            self.land[t] = np.frombuffer(raw, '<f4').reshape(N, N).copy()
        return self.land[t]

    def set_ground(self, squares, posts):
        """posts: {(x, z): height} for ground every 4 m. The square that owns a post
        decides how far it moves. Every margin that repeats the post moves along.
        """
        owner = {}
        for (x, z), y in posts.items():
            for t in squares:
                i, j = self.post(t, x, z)
                if M <= i <= M+500 and M <= j <= M+500:
                    owner[x, z] = np.float32(y)-self.ground(t)[i, j]
        for (x, z), move in owner.items():
            for t in squares if move else ():
                i, j = self.post(t, x, z)
                if 0 <= i < N and 0 <= j < N:
                    # The owner and any other core get the same number.
                    core = M <= i <= M+500 and M <= j <= M+500
                    self.ground(t)[i, j] = posts[x, z] if core else self.ground(t)[i, j]+move

    @staticmethod
    def post(t, x, z):
        tx, tz = map(int, t.split('_'))
        return round((z-tz*2000+1000)/4)+M, round((x-tx*2000+1000)/4)+M

    def files(self):
        for t in sorted(self.land.keys() | self.data.keys()):
            folder = self.tiles/t
            if t in self.land and self.land[t].tobytes() != tilefmt.read_bytes(str(folder), 'height.bin'):
                yield folder/'height.bin.gz', tilefmt.gz(encode_land(self.land[t]))
            if t in self.data and self.data[t] != tilefmt.read_json(str(folder)):
                yield folder/'tile.json.gz', tilefmt.gz(tilefmt.encode_geometry(self.data[t]))


def strays(world):
    left = 0
    for t, name, cls, first, last in STRAYS:
        tile = world.road(t)
        keep = [p for p in tile[name] if not (p['cls'] == cls and p['pts'][0] == first and p['pts'][-1] == last)]
        if len(tile[name])-len(keep) > 1:
            raise ValueError(f'More than one {cls} at {first} in {t}')
        left += len(tile[name])-len(keep)
        tile[name] = keep
    if left not in (0, len(STRAYS)):
        raise ValueError(f'Only {left} of {len(STRAYS)} stray pieces are there: is this the 1,740-square map?')
    return left


def foot(line, p):
    """Distance along a line [x, z, height] to the foot of p, how far p is from it, height there."""
    d, v = np.diff(line[:, :2], axis=0), p-line[:-1, :2]
    long = np.hypot(*d.T)
    u = np.clip((v*d).sum(axis=1)/np.maximum(long**2, 1e-9), 0, 1)
    off = np.hypot(*(v-u[:, None]*d).T)
    k = off.argmin()
    return long[:k].sum()+u[k]*long[k], off[k], line[k, 2]+u[k]*(line[k+1, 2]-line[k, 2])


def ease(a, b):
    """Heights between two rows [s, height, grade] without a kink at either."""
    (s0, y0, g0), (s1, y1, g1), size = a, b, b[0]-a[0]
    def at(s):
        u = (s-s0)/size
        return ((1+2*u)*(1-u)**2*y0+u*(1-u)**2*size*g0+u*u*(3-2*u)*y1+u*u*(u-1)*size*g1)
    return at


def set_road(world, squares, cls, width, line):
    """Give every sample of this road that lies on `line` the height of the line."""
    for t in squares:
        for p in world.road(t)['paths']+world.road(t)['physPaths']:
            if p['cls'] != cls or p['w'] != width:
                continue
            for q, y in zip(p['pts'], p['yc']):
                s, off, h = foot(line, np.array(q[:2]))
                if off < .02:
                    y[0] = round(float(h), 3)


def bed(world, squares, line, width, before, bank=10, spread=1.5):
    """Lower the ground under a road that moved, with a bank beside it. `before`: posts already changed."""
    # A square of the 4 m ground grid is 5.7 m from corner to corner: no corner of one under the road may stick out.
    half, posts = width/2+5.7, dict(before)
    lo, hi = line[:, :2].min(axis=0)-20, line[:, :2].max(axis=0)+20
    for x in range(int(lo[0]//4*4), int(hi[0])+4, 4):
        for z in range(int(lo[1]//4*4), int(hi[1])+4, 4):
            _, off, y = foot(line, np.array([x, z], float))
            if off > half+bank:
                continue
            for t in squares:
                i, j = world.post(t, x, z)
                if M <= i <= M+500 and M <= j <= M+500:
                    h = posts.get((x, z), float(world.ground(t)[i, j]))
                    top = y-.1+spread*max(0, off-half)
                    if h > top:
                        posts[x, z] = top
                    break
    return posts


def only(tile, name, cls, width, near):
    found = [p for p in tile[name] if p['cls'] == cls and p['w'] == width
             and np.hypot(*(np.array(p['pts'])[:, :2]-near).T).min() < 3]
    if len(found) != 1:
        raise ValueError(f'{len(found)} roads {cls} near {near}')
    return samples(found[0])


def track(world):
    squares = ['5_-15', '5_-14', '4_-15', '4_-14']
    right = only(world.road('4_-15'), 'physPaths', 'track', 12, (9005.71, -29061.89))[:, :3]
    south = only(world.road('5_-14'), 'physPaths', 'track', 12, (9020, -28990))[:, :3]
    north = only(world.road('5_-15'), 'physPaths', 'track', 12, (9005.71, -29061.89))[:, :3]
    if south[0, 1] < south[-1, 1]:
        south = south[::-1]
    if north[0, 1] < north[-1, 1]:
        north = north[::-1]
    # one line through both squares, southern part first, of samples they share
    line = np.vstack((south[(south[:, 1] > -28995) & (south[:, 1] < -28970)], north[north[:, 1] < -28995]))
    line = line[(line[:, 1] < -28970) & (line[:, 1] > -29076) & (line[:, 0] < 9040)]
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(line[:, :2], axis=0).T))]
    fits = np.array([foot(right, p[:2])[1] < .02 for p in line])
    a, b = np.flatnonzero(line[:, 1] < -28979)[0], np.flatnonzero(fits)[0]
    new = line.copy()
    new[fits, 2] = [foot(right, p[:2])[2] for p in line[fits]]
    b += 1          # the clipped end of the padding gives no grade
    curve = ease([s[a], line[a, 2], (line[a, 2]-line[a-1, 2])/(s[a]-s[a-1])],
                 [s[b], new[b, 2], (new[b+1, 2]-new[b, 2])/(s[b+1]-s[b])])
    new[a+1:b, 2] = [curve(v) for v in s[a+1:b]]
    new[:, 2] = new[:, 2].round(3)
    if abs(new[:, 2]-line[:, 2]).max() < .002:
        return 0
    moved = float(abs(new[:, 2]-line[:, 2]).max())
    set_road(world, squares, 'track', 12, new)
    world.set_ground(squares, bed(world, squares, new[a:], 12, {}))
    return moved


def dip(world):
    survey = json.loads(Path(__file__).with_name('repair_borders.json').read_bytes())
    squares = ['7_-19', '7_-20']
    old = only(world.road('7_-19'), 'physPaths', 'unclassified', 13, (13206.9, -38984))[:, :3]
    new = only(world.road('7_-20'), 'physPaths', 'unclassified', 13, (13206.9, -38984))[:, :3]
    if old[0, 1] < old[-1, 1]:
        old = old[::-1]
    if new[0, 1] < new[-1, 1]:
        new = new[::-1]
    line = np.vstack((old[(old[:, 1] > -38990) & (old[:, 1] < -38965)], new[new[:, 1] < -38990]))
    line = line[np.r_[True, np.hypot(*np.diff(line[:, :2], axis=0).T) > .3]]
    right = np.array(survey['road'])
    line = line[(line[:, 1] > right[-1, 1]+2) | (line[:, 0] > 13130)]
    line = line[line[:, 0] > 13120]
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(line[:, :2], axis=0).T))]
    level = line.copy()
    # Beside its real course by up to 2 m near the border: take the height square across.
    a, b = np.flatnonzero(line[:, 1] < -38975)[0], np.flatnonzero(line[:, 1] < -38990)[0]
    level[b:, 2] = [foot(right, p[:2])[2] for p in line[b:]]
    curve = ease([s[a], line[a, 2], (line[a, 2]-line[a-1, 2])/(s[a]-s[a-1])],
                 [s[b], level[b, 2], (level[b+1, 2]-level[b, 2])/(s[b+1]-s[b])])
    level[a+1:b, 2] = [curve(v) for v in s[a+1:b]]
    level[:, 2] = level[:, 2].round(3)
    if abs(level[:, 2]-line[:, 2]).max() < .01:
        return 0
    moved = float(abs(level[:, 2]-line[:, 2]).max())
    # The older square's padding strayed off the road: let it repeat the road itself.
    for p in world.road('7_-19')['physPaths']:
        if p['cls'] == 'unclassified' and p['w'] == 13 and p['pts'][-1] == [13182.13, -39013.0]:
            tail = new[(new[:, 1] < -39000) & (new[:, 1] > -39013)]
            k = next(k for k, q in enumerate(p['pts']) if q[1] < -39000)
            q0, q1 = tail[-1], new[new[:, 1] <= -39013][0]
            end = q0+(q1-q0)*(q0[1]+39013)/(q0[1]-q1[1])
            whole = np.vstack((tail, end))
            p['pts'][k:] = whole[:, :2].round(2).tolist()
            p['yc'][k:] = [[round(float(y), 3), 0.0] for y in whole[:, 2]]
            break
    else:
        raise ValueError('The padding of 7_-19 is not the one this repair knows')
    changed = level[a:]
    set_road(world, squares, 'unclassified', 13, level)
    # Ground: the new survey near the road, easing into what is there. North of the border as far as it reaches.
    posts, moves = {}, np.abs(level[:, 2]-line[:, 2]) > .05
    for i, row in enumerate(survey['ground']):
        for j, y in enumerate(row):
            x, z = survey['x0']+4*j, survey['z0']+4*i
            far = np.hypot(*(level[moves, :2]-[x, z]).T).min()
            w = smooth((45-far)/25)*smooth((-38972-z)/16)
            t = '7_-20' if z <= -39000 else '7_-19'
            h = float(world.ground(t)[world.post(t, x, z)])
            if w > 0 and abs(y-h) > .01:
                posts[x, z] = h+w*(y-h)
    world.set_ground(squares, bed(world, squares, changed, 13, posts, bank=0))     # the survey has its banks
    return moved


def smooth(u):
    u = min(1, max(0, u))
    return u*u*(3-2*u)


def corner(world):
    return len(reach(world.road('23_-14'), [world.road('24_-14')]))


def sha(b):
    return hashlib.sha256(b).hexdigest()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    assets = Path(os.environ['YR_ASSETS'])
    world = Map(assets)
    for job in (strays, track, dip, corner):
        print(job.__name__, round(job(world), 3))
    # Encode everything before the first file is replaced.
    changed = [(p, p.read_bytes(), b) for p, b in world.files()]
    rows = []
    for p, before, after in changed:
        temp = p.with_name(p.name+'.tmp')
        temp.write_bytes(after)
        os.replace(temp, p)
        name = p.relative_to(assets.parent)
        rows.append(f'{name} {sha(before)} {sha(after)}')
        print('changed', name, len(before), '->', len(after), 'bytes')
        if args.out:
            (args.out/name).parent.mkdir(parents=True, exist_ok=True)
            (args.out/name).write_bytes(after)
    if args.out and rows:
        (args.out/'list.txt').write_text('\n'.join(['# file, sha256 before, sha256 after']+rows)+'\n')
    print(len(rows), 'files changed')
