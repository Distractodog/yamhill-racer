"""Fit the new cores, then assemble margins from those immutable cores.

Use a stable owner at a cut (shipped first, otherwise the east or south
region). Coordinates and query IDs on the shipped side never change.
"""
from functools import lru_cache
import json
import shutil

import numpy as np

from expand_tiles import BASE, OLD, NEW, WORLD, RADIUS, key, region, space
from expansion_pictures import pictures, sides, source
from expansion_corners import hold, reach
from expansion_band import close_ends, contacts, join_tips, settle
from expansion_roads import fit, seat, grazing, without_scraps
from heightcodec_v3 import encode_land
import tilefmt
from water_ids import local_water

M, LAST = WORLD['hm'], WORLD['hn']-1
N = LAST + 2*M + 1
# Keep source identity while exchanging margins. Tile ordinals need >8 bits.
ORDINAL = {t: i for i, t in enumerate(sorted(OLD | NEW))}


def grid(folder, name, dtype):
    return np.frombuffer(tilefmt.read_bytes(folder, name+'.bin'), dtype).reshape(N, N)


def water(folder, t, ponds, rivers):
    offset = ORDINAL[t] << 16
    data = tilefmt.read_json(folder)
    for group, table in (('ponds', ponds), ('rivers', rivers)):
        table.update({offset+int(k): v for k, v in data.get(group, {}).items()})
    ids = grid(folder, 'ponds', '<u2').astype(np.int32)
    ids[ids != 0] += offset
    return ids


def view(a, axis, step):
    return a.swapaxes(0, axis)[::step]


def match_water(a, b, h, levels):
    # Continue each crossing at the existing pool level through the first
    # new cell. Match pools by their shared bed, not by their local ID.
    old = b[M]
    wet = np.flatnonzero(old)
    for k in np.unique(a[M]):
        if not k or not len(wet):
            continue
        pos = np.flatnonzero(a[M] == k)
        distance = abs(pos[:, None] - wet)
        i, j = np.unravel_index(distance.argmin(), distance.shape)
        if distance[i, j] > 2:
            continue
        target = old[wet[j]]
        # A stepped river can have two successive pools on the same row.
        # Do not flatten an entire reach just because its bank touches it.
        if distance[i, j] == 0:
            change = a == k
            h[change] += levels[target]-levels[k]
            a[change] = target
    for i in np.flatnonzero(a[M+1]):
        if len(wet):
            near = wet[np.argmin(abs(wet-i))]
            if abs(near-i) <= 2:
                a[M+1, i] = old[near]
    a[M] = old


def stage(work, t, tiles, ponds, rivers, report):
    folder = source(work, t)
    tile = tilefmt.read_json(folder)
    h = grid(folder, 'height', '<f4').copy()
    w = water(folder, t, ponds, rivers)
    changes, locks, caps, owners, rows = [], [], [], [], []
    for n, axis, step in sorted(sides(t), key=lambda s: s[0] in OLD):
        if n not in OLD and (n not in tiles or region(t) == region(n) or step > 0):
            continue
        neighbour = source(work, n)
        # The owner may itself meet a shipped side around the corner.
        # Its roads already include that fit. Terrain and water still
        # use the immutable rasters, with shared posts set in assemble.
        other = (tilefmt.read_json(neighbour) if n in OLD else
                 json.loads((work/'fit'/key(n)/'data.json').read_bytes()))
        cut = (t[1-axis]+n[1-axis])*1000
        row = dict(tile=t, neighbour=n, roads=[], review=[])
        for data in (tile, other):
            for p in data['paths']:
                if (p.get('bridge') or p.get('widen') or '_link' in p['cls']) and any(
                        abs(q[1-axis]-cut) < 120 for q in p['pts']):
                    row['review'].append([p['cls'], p['pts'][0], p['pts'][-1]])
        if n in OLD:
            other = without_scraps(tile, other, 1-axis, step, cut, row['review'])
        changes += fit(tile, other, 1-axis, step, cut, row['roads'], row['review'], caps)
        changes += grazing(tile, other, 1-axis, step, cut, row['review'], caps)
        changes += contacts(tile, other, 1-axis, step, cut, caps)
        owners.append((other, 1-axis, step, cut))
        a = view(h, axis, step)
        b = view(grid(neighbour, 'height', '<f4'), axis, -step)
        bw = view(water(neighbour, n, ponds, rivers), axis, -step)
        match_water(view(w, axis, step), bw, a, {**ponds, **rivers})
        # Smooth the residual toward zero over 64 m, independent of processing order.
        u = np.linspace(0, 1, 17)[:, None]
        a[M:M+17] += (b[M]-a[M])*(1-u)**2*(1+2*u)
        locks.append((a, b))
        rows.append(row)
    # Squares of one region fit their other sides separately, so they can
    # differ at a corner too. They decide less than any fitted neighbour.
    inner = [(json.loads((work/'fit'/key(n)/'data.json').read_bytes()), 1-axis, step, (t[1-axis]+n[1-axis])*1000)
             for n, axis, step in sides(t) if step < 0 and n in tiles and region(n) == region(t)]
    moved, notes = hold(tile, inner+owners)
    changes += moved
    if rows:
        rows[-1]['review'] += notes
    report += rows
    for other, axis, step, cut in owners:
        join_tips(tile, other, axis, cut)
    seat(h, t, changes)
    settle(h, t, caps)
    for a, b in locks:
        a[M] = b[M]
    close_ends(h, t, tile, caps)
    out = work/'fit'/key(t)
    out.mkdir(parents=True, exist_ok=True)
    np.save(out/'h.npy', h)
    np.save(out/'w.npy', w)
    (out/'data.json').write_text(json.dumps(tile))


def unfitted(work, t, ponds, rivers):
    folder, out = source(work, t), work/'fit'/key(t)
    out.mkdir(parents=True, exist_ok=True)
    np.save(out/'h.npy', grid(folder, 'height', '<f4'))
    np.save(out/'w.npy', water(folder, t, ponds, rivers))
    (out/'data.json').write_text(json.dumps(tilefmt.read_json(folder)))


def slices(delta):
    start, end = max(0, M+delta), min(N, M+LAST+1+delta)
    return slice(start, end), slice(start-delta, end-delta)


@lru_cache(maxsize=48)
def roads(work, t):
    if t in OLD:
        return tilefmt.read_json(source(work, t))
    return json.loads((work/'fit'/key(t)/'data.json').read_bytes())


def assemble(work, assets, t, tiles, ponds, rivers, load):
    folder = source(work, t)
    out = assets/'tiles'/key(t)
    out.mkdir(parents=True, exist_ok=True)
    for name in ('trees.bin.gz', 'surface.bin.gz'):
        shutil.copyfile(folder/name, out/name)
    tile = json.loads((work/'fit'/key(t)/'data.json').read_bytes())
    h, w = [a.copy() for a in load(t)]
    x, z = t
    # Fill each of the four sides and all four corners from the actual
    # owner of that post, including when three or four regions meet.
    near = {(x+i, z+j) for i in (-1, 0, 1) for j in (-1, 0, 1)} & (OLD | tiles)
    reach(tile, [roads(work, n) for n in sorted(near-{t})])
    for n in sorted(near, key=lambda k: (k in OLD, k)):
        ix, jx = slices((n[0]-x)*LAST)
        iz, jz = slices((n[1]-z)*LAST)
        nh, nw = load(n)
        h[iz, ix] = nh[jz, jx]
        w[iz, ix] = nw[jz, jx]
    for n, axis, step in sides(t):
        if n in OLD:
            # Shipped margins at the old bounding box are edge-clamped.
            # Reproduce their centred derivative using a ghost sample rather
            # than extruding that plateau 32 m over the new road and river.
            a = view(h, axis, step)
            b = view(load(n)[0], axis, -step)
            a[M-1] = a[M+1] + (b[M+1]-b[M-1])
    # At the end of a shipped side the continuation shares the same
    # corner normal. Lock its four gradient samples in every touching tile.
    for n in sorted(near & OLD):
        nh = load(n)[0]
        for i in (M, M+LAST):
            for j in (M, M+LAST):
                z0, x0 = i+(n[1]-z)*LAST, j+(n[0]-x)*LAST
                if 0 < z0 < N-1 and 0 < x0 < N-1:
                    h[z0-1:z0+2, x0] = nh[i-1:i+2, j]
                    h[z0, x0-1:x0+2] = nh[i, j-1:j+2]
    ids, tile['ponds'], tile['rivers'] = local_water(w, ponds, rivers)
    (out/'height.bin.gz').write_bytes(tilefmt.gz(encode_land(h)))
    tilefmt.write_bytes(out, 'ponds.bin', ids.tobytes())
    tilefmt.write_bytes(out, 'tile.json', json.dumps(tile).encode())


def join(work, assets, tiles):
    for t in tiles:
        if not (work/key(region(t))/'done').exists():
            raise ValueError(f'Incomplete region for {t}')
    ponds, rivers, report = {}, {}, []
    # Every new neighbour used by stage is one tile east or south.
    # Descending (x,z) is therefore a topological order for road fits.
    stops = []
    for t in sorted(tiles, reverse=True):
        space(work)
        rows = []
        try:
            stage(work, t, tiles, ponds, rivers, rows)
        except ValueError as error:
            # Go on without this fit, only to list every road that needs a look in one run.
            stops.append([key(t), str(error)])
            unfitted(work, t, ponds, rivers)
        report += rows
    (work/'cuts.json').write_text(json.dumps(report, indent=1))
    if stops:
        raise SystemExit('Roads at the cuts without a clear answer:\n' + '\n'.join(': '.join(s) for s in stops))

    @lru_cache(maxsize=16)
    def load(t):
        if t in OLD:
            folder = source(work, t)
            return grid(folder, 'height', '<f4'), water(folder, t, ponds, rivers)
        return tuple(np.load(work/'fit'/key(t)/name) for name in ('h.npy', 'w.npy'))

    # The staged world is self-contained. Never link writable outputs to the game.
    for t in sorted(OLD):
        space(work)
        shutil.copytree(BASE/'tiles'/key(t), assets/'tiles'/key(t), dirs_exist_ok=True)
    for t in sorted(tiles):
        space(work)
        assemble(work, assets, t, tiles, ponds, rivers, load)
    # A repeated geometry fit does not require recompressing immutable
    # pictures. Mark only a complete, successful set.
    stamp = work/'pictures.done'
    if not stamp.exists() or not all((assets/'tiles'/key(t)/'ground.avif').is_file() for t in tiles):
        pictures(work, assets, tiles)
        stamp.touch()
    x, z = zip(*(OLD | tiles))
    extent = [min(x)*2000-1000, min(z)*2000-1000, max(x)*2000+1000, max(z)*2000+1000]
    world = dict(WORLD, tiles=WORLD['tiles']+sorted(tiles), extent=extent, rim=dict(WORLD['rim'], r=RADIUS))
    (assets/'world.json').write_text(json.dumps(world, indent=1))
