"""Transfer a whole connected stretch of the owner's road padding.

A bend can enter the new tile several times before it leaves the old
collision margin. Fitting its crossings separately would overwrite the
previous fit, or mistake the next crossing for the end of the approach.
"""
import numpy as np
from roadnet import arclen


def samples(p):
    return np.column_stack((p['pts'], p['yc'])).astype(float, copy=False)


def write(path, a, sign=1):
    a = a[::sign]
    path['pts'] = np.round(a[:, :2], 2).tolist()
    path['yc'] = np.column_stack((a[:, 2].round(3), a[:, 3].round(4))).tolist()


def flip(a):
    """The same strip in the opposite point order. Left becomes right,
    so the cross slope changes sign.
    """
    a = a[::-1].copy()
    a[:, 3] *= -1
    return a


def opposed(a, b):
    """Two surveys can store one road in opposite point orders. Both ends
    must lie on the other strip: never turn around a merely nearby road.
    """
    dist = np.linalg.norm(a[:, None, :2]-b[[0, -1], :2], axis=2)
    lo, hi = dist.argmin(axis=0)
    return lo > hi and max(dist[lo, 0], dist[hi, 1]) <= 2


def clip(a, axis, cut, step):
    """Keep the open half plane, interpolating height and camber too.
    A segment lying on the cut belongs to the already drawn owner.
    """
    d = step*(a[:, axis]-cut)
    inside = np.flatnonzero(d > 0)
    def edge(k, l):
        return a[k] + (a[l]-a[k]) * (d[k]/(d[k]-d[l]))

    for run in np.split(inside, np.flatnonzero(np.diff(inside) > 1)+1):
        if not len(run):
            continue
        i, j = run[0], run[-1]
        yield np.vstack(([edge(i, i-1)] if i else []) + [a[i:j+1]] +
                        ([edge(j, j+1)] if j+1 < len(a) else []))


def compatible(p, q):
    return all(p.get(k) == q.get(k) for k in ('kind', 'w', 'bridge', 'cls'))


def draw(tile, other, stub, a, axis, step, cut, original, b):
    """Reclip the fitted collision strip. Use the exact drawn coordinates
    at cuts: clipping rounded samples a second time can lose centimetres.
    """
    refs = []
    for p in other['paths']:
        if compatible(p, stub):
            refs.extend(np.r_[p['pts'][i], p['yc'][i]] for i in (0, -1) if p['pts'][i][axis] == cut)
    across = 1-axis
    centre = 2000*tile[('tx', 'tz')[across]]
    pieces = list(clip(a, axis, cut, step))
    for sign in (1, -1):
        pieces = [q for p in pieces for q in clip(p, across, centre-sign*1000, sign)]
    for piece in pieces:
        p = stub.copy()
        for end in (piece[0], piece[-1]):
            if abs(end[axis]-cut) < .00001:
                if np.linalg.norm(b[:, :2]-end[:2], axis=1).min() > 2:
                    previous = [np.r_[r['pts'][i], r['yc'][i]] for r in original for i in (0, -1)]
                else:
                    previous = refs
                ref = min(previous, key=lambda r: abs(r[across]-end[across]), default=None)
                if ref is None or abs(ref[across]-end[across]) > .15:
                    raise ValueError(f'Unmatched clipped end {end}')
                end[:] = ref
            elif abs(abs(end[across]-centre)-1000) < .00001:
                for prev in original:
                    for i in (0, -1):
                        if np.linalg.norm(prev['pts'][i]-end[:2]) < .15:
                            end[:2] = prev['pts'][i]
        write(p, piece)
        if original:
            stops = {tuple(r['pts'][i]) for r in original for i in (0, -1) if r.get('stop', [False, False])[i]}
            if stops:
                p['stop'] = [tuple(p['pts'][i]) in stops for i in (0, -1)]
        tile['paths'].append(p)


def splice(a, b, axis, step, cut, width):
    """Keep tails beyond the overlap and ease offsets to zero at the
    next joint. A shifted parallel road can have a large lateral offset.
    """
    dist = np.linalg.norm(a[:, None, :2]-b[[0, -1], :2], axis=2)
    lo, hi = dist.argmin(axis=0)
    if lo >= hi or max(dist[lo, 0], dist[hi, 1]) > 45:
        raise ValueError(f'Cannot align padded arc {b[0]} to {a[0]}')
    # Do not pull the next crossing into the blend. A clipped endpoint
    # is rarely a vertex of a, so use a shared interior sample instead.
    tails = []
    for side, end in ((a[:lo+1][::-1], b[0]), (a[hi:], b[-1])):
        s = arclen(side)
        if (step*(side[:, axis]-cut) <= -width/2).all():
            # What is left lies out of reach on the owner's side: a vertex
            # duplicated by the clip, or the last metre of a shifted strip.
            side = side[:1]
        elif len(s) > 1:
            offset = end-side[0]
            near = np.flatnonzero(step*(side[:, axis]-cut) <= width/2+1)
            limit = s[near[0]] if len(near) else s[-1]
            if limit <= 0:
                raise ValueError(f'Unexpected overlap at {end}')
            if np.linalg.norm(offset[:2]) > 1.05*s[-1] and s[-1] > 2:
                raise ValueError(f'Insufficient approach at {end}')
            u = np.minimum(1, s/min(80, limit))
            side += offset*((1-u)**2*(1+2*u))[:, None]
        tails.append(side[1:])
    return np.vstack((tails[0][::-1], b, tails[1]))


def overlap(a, b, axis, step, cut, width):
    """Discard the noisy clipped sample at either end of the margin.
    On diverging tracks keep one sample beyond tyre reach, leaving
    as much room as possible to merge back to the surveyed course.
    """
    for sign in (1, -1):
        edge = b[::sign]
        d = step*(edge[:, axis]-cut)
        if len(edge) <= 2 or d[0] < width-.01:
            continue
        limit = np.flatnonzero(d <= width/2+1)[0]
        trim = max(0, limit-1)
        if trim and np.linalg.norm(a[:, :2]-edge[trim, :2], axis=1).min() < 2:
            trim = 1
        b = edge[trim:][::sign]
    return b


def transfer(tile, other, stub, b, axis, step, cut, phys=None):
    if stub.get('widen') or stub.get('bridge'):
        raise ValueError(f'Cannot transplant deck or taper at {b[0]}')
    original = []
    if phys is None:
        phys = stub.copy()
        tile['physPaths'].append(phys)
        joined = b
    else:
        a = samples(phys)
        if not compatible(phys, stub) or phys.get('widen'):
            raise ValueError(f'Changed class at {b[0]}')
        # Clipped ends lie between samples, but the interior vertices of
        # every drawn piece are also in the padded strip.
        for p in tile['paths']:
            if not compatible(p, phys):
                continue
            if all(np.min(np.linalg.norm(a[:, :2]-pt, axis=1)) <= 1.1
                   for pt in (p['pts'][0], p['pts'][-1], p['pts'][len(p['pts'])//2])):
                original.append(p)
        for p in original:
            tile['paths'].remove(p)
        b = overlap(a, b, axis, step, cut, stub['w'])
        if not stub.get('oneway') and opposed(a, b):
            b = flip(b)
        joined = splice(a, b, axis, step, cut, stub['w'])
    write(phys, joined)
    draw(tile, other, phys, joined, axis, step, cut, original, b)
    return joined, stub['w']


def band(stub, point, axis, step, cut):
    """A connected portion of the owner inside the new padded rectangle."""
    pieces = list(clip(samples(stub), axis, cut-step*stub['w'], step))
    return min(pieces, key=lambda a: np.linalg.norm(a[:, :2]-point, axis=1).min())


def arms(tile, ring):
    """A flag-zero ring edge spans an opening. Its midpoint is the
    strip end, and its two heights determine the signed cross slope.
    """
    for a, b in zip(ring, np.roll(ring, -1, axis=0)):
        if a[3]:
            continue
        mid = (a+b)/2
        for name in ('paths', 'physPaths'):
            for p in tile[name]:
                for i in (0, -1):
                    if abs(mid[0]-p['pts'][i][0]) > .03 or np.linalg.norm(mid[:2]-p['pts'][i]) > .03:
                        continue
                    k = 0 if i == 0 else -2
                    dx, dz = np.subtract(p['pts'][k+1], p['pts'][k])
                    sign = np.sign(np.dot([dz, -dx], a[:2]-b[:2]))
                    yield p, i, mid, sign*(a[2]-b[2])/p['w'], name == 'paths'


def contacts(tile, other, axis, step, cut, caps=()):
    """The owner's fan, not just the road centre, can cross the cut.
    Synchronise fan openings and collision-only strips on the far bank.
    """
    changes = []
    for p in tile['physPaths']:
        a = samples(p)
        d = (a[:, axis]-cut)*step
        outside = abs(a[:, 1-axis]-2000*tile[('tx', 'tz')[1-axis]]) - 1000
        corner = 0 < outside.min() <= p['w']/2 and abs(d).min() < p['w']/2
        if not corner and (d.max() >= 0 or d.max() < -p['w']/2-1):
            continue
        for q in other['physPaths']:
            if not compatible(p, q):
                continue
            b = samples(q)
            dist = np.linalg.norm(b[:, None, :2]-a[None, [0, -1], :2], axis=2)
            lo, hi = dist.argmin(axis=0)
            if lo <= hi and max(dist[lo, 0], dist[hi, 1]) < 1.1:
                if corner:
                    # A third tile owns the drawing. Keep this tile's
                    # clipping but use the fixed neighbour's samples.
                    if a.shape == b.shape and np.array_equal(a[:, :2], b[:, :2]):
                        write(p, b)
                else:
                    write(p, b[max(0, lo-1):hi+2])
                break

    # The other end of a very short approach can be inside the
    # collision margin even though its junction doesn't cross the cut.
    # Keep the entire fan, then ease its openings into the outgoing roads.
    peers = {tuple(j['c'][:2]): j for j in tile['physJunctions']}
    closed = {tuple(end[:2]) for end, _ in caps}
    for j in other['physJunctions']:
        c, ring = j['c'], np.array(j['ring'])
        peer = peers.get(tuple(c[:2]))
        if not peer or j.get('gore'):
            continue
        d = step*(ring[:, axis]-cut)
        if d.max() < 0 or d.min() > 40:
            continue
        # A retired approach must not bring back the obsolete junction
        # it used to lead to, even when the new one has the same centre.
        openings = [arm for arm in arms(tile, ring) if tuple(arm[0]['pts'][arm[1]]) not in closed]
        if peer != j and d.min() > 0 and not any(
                step*(mid[axis]-cut) <= p['w']+1 and
                (abs(p['yc'][i][0]-mid[2]) < .002 or abs(p['pts'][-1 if i == 0 else 0][axis]-cut) < p['w'])
                for p, i, mid, slope, drawn in openings):
            continue
        if peer != j:
            for k in tile['junctions'] + [peer]:
                if k['c'][:2] == c[:2]:
                    k.update(j)
            # Seat radial sections below the fan, including the ground
            # between an incoming strip and a diverging side street.
            for a, b in zip(ring, np.roll(ring, -1, axis=0)):
                count = max(1, int(np.ceil(np.linalg.norm(a[:2]-b[:2])/2)))
                for pt in np.linspace(a[:3], b[:3], count, endpoint=False):
                    steps = max(1, int(np.ceil(np.linalg.norm(pt[:2]-c[:2])/2)))
                    changes.append((np.linspace(np.r_[c, 0], np.r_[pt, 0], steps+1), 4))
        for p, i, mid, slope, drawn in openings:
            path = samples(p)[::1 if i == 0 else -1]
            delta = [mid[2], slope]-path[0, 2:]
            if abs(delta[0])+p['w']/2*abs(delta[1]) < .002:
                continue
            s = arclen(path)
            near = np.flatnonzero(step*(path[:, axis]-cut) < p['w']/2+1)
            length = min(64, s[-1], s[near[0]] if len(near) else 64)
            if length <= 0:
                continue
            u = np.minimum(1, s/length)
            path[:, 2:] += delta*((1-u)**2*(1+2*u))[:, None]
            write(p, path, 1 if i == 0 else -1)
            if drawn and not p.get('bridge'):
                changes.append((path[s <= length+2], p['w']))
    return changes


def settle(h, t, caps):
    """Seat the full width of a closed end on a level patch of ground.
    Neighbouring ends on a folded strip share the same landing height.
    """
    if not caps:
        return
    offsets = (np.arange(len(h))-len(h)//2)*4
    x, z = offsets + t[0]*2000, offsets + t[1]*2000
    for end, width in caps:
        nearby = [q[2] for q, w in caps if np.linalg.norm(q[:2]-end[:2]) <= (w+width)/2+6]
        level = round(float(np.mean(nearby)), 3)
        distance = np.hypot(x-end[0], z[:, None]-end[1])
        u = np.clip((distance-width/2-5.7)/8, 0, 1)
        h += (level-h)*(1-u)**2*(1+2*u)


def close_ends(h, t, tile, caps):
    """After restoring fixed posts, balance the two road edges over
    the actual terrain triangles. The last cross section stays level.
    """
    def height(pt):
        x, z = (pt - np.array(t)*2000)/4 + len(h)//2
        i, j = int(z), int(x)
        u, v = x-j, z-i
        (a, b), (c, d) = h[i:i+2, j:j+2]
        if u+v <= 1:
            return a+(b-a)*u+(c-a)*v
        return d+(c-d)*(1-u)+(b-d)*(1-v)

    for end, width in caps:
        point = end[:2].tolist()
        for p in tile['paths']+tile['physPaths']:
            for i in (0, -1):
                if p['pts'][i] != point:
                    continue
                delta = end[:2]-p['pts'][1 if i == 0 else -2]
                across = np.array([delta[1], -delta[0]])/np.linalg.norm(delta)
                levels = [height(end[:2]+across*w) for w in (-width/2, 0, width/2)]
                if max(levels)-min(levels) > .038:
                    raise ValueError(f'Uneven road end at {point}')
                p['yc'][i] = [round(float((min(levels)+max(levels))/2), 3), 0.]


def join_tips(tile, other, axis, cut):
    """Fill the same outer sector as roads.js roadJoin when a clip
    duplicated its last vertex. In that case the runtime end normal is
    zero, even though the next distinct vertex has a full cross section.
    Use a drawn fan on the new tile only. The collision strips already
    run straight through the cut, independently of these drawing clips.
    """
    def tips(data):
        for p in data['paths']:
            for i in (0, -1):
                if p['pts'][i][axis] == cut:
                    yield tuple(p['pts'][i]), (p, i)

    def normal(p, i):
        sign = 1 if i == 0 else -1
        for q in p['pts'][::sign]:
            dx, dz = np.subtract(q, p['pts'][i])
            length = np.hypot(dx, dz)
            if length:
                return np.array([dz/length, -dx/length, sign*p['yc'][i][1]])
        raise ValueError(f"Zero length road at {p['pts'][i]}")

    targets = dict(tips(other))
    for point, (p, i) in tips(tile):
        q, j = targets[point]
        if all(r['pts'][1 if k == 0 else -2] != r['pts'][k] for r, k in ((p, i), (q, j))):
            continue
        u, v = normal(p, i), normal(q, j)
        side = np.sign(u[0]*v[1]-u[1]*v[0])
        if not side:
            continue
        c = np.r_[point, p['yc'][i][0]]
        a, b = c + u*side*p['w']/2, c - v*side*q['w']/2
        # Flag-zero radial edges meet the two strips. Keep the centre
        # at their common end so this adds no new navigation waypoint.
        tile['junctions'].append(dict(kind=p['kind'], c=c.tolist(),
                                      ring=[[*c.tolist(), 0], [*a.tolist(), 1], [*b.tolist(), 0]]))
