"""One last look at roads that reach several neighbours near a corner.

Each cut is fitted by itself. Where another cut is close, the later fit can
ease a road away from what the earlier one had settled, a third tile's strip
can keep its own survey, and a tile of the same region is not compared at all.
Hold such a road to all its finished neighbours at once and ease the rest.
Roads that already agree are left exactly as they are.
"""
import numpy as np
from shapely.geometry import Point, Polygon
from roadnet import arclen
from expansion_band import arms, compatible, samples, write
from expansion_lanes import project

ALLOWED = .015      # the audit accepts .02 m at the edge of a road
WALK = 2.2          # a sidewalk reaches this far beyond a junction
AROUND = 40         # the longest corner the game lays (sidewalks.js REACH)


def away(tile, pts, axis, step, cut):
    """Distance from one side of the tile, past its ends too."""
    outside = abs(pts[:, 1-axis]-2000*tile[('tx', 'tz')[1-axis]])-1000
    return np.hypot(pts[:, axis]-cut, np.maximum(0, outside))


def nearest(a, b):
    """Feet of a on strip b as rows of a, and how far away they are."""
    top, off, normal, cross, middle = project(b, a)
    feet = a[:, :2]-off[:, None]*normal
    # project() gives no foot past the end of b: its offset is only sideways.
    seg = b[:, None, :2]-a[None, :, :2]
    inside = np.linalg.norm(seg, axis=2).min(axis=0) < 2.1
    way = project(a, a)[2]
    turn = np.sign((way*normal).sum(axis=1))
    return np.column_stack((feet, middle, cross*turn)), np.where(inside, abs(off), np.inf)


def measure(phys, a, tile, owners):
    """Where the finished neighbours want each sample, and the largest
    height error at an edge of the road that another tile can see.
    """
    held, delta, worst, points = np.zeros(len(a), bool), np.zeros((len(a), 4)), 0, []
    for other, axis, step, cut in owners:
        far = away(tile, a, axis, step, cut)
        zone = far <= phys['w']/2+2
        if not zone.any():
            continue
        # The neighbour can hold several pieces of a road that comes back.
        d, near = np.zeros((len(a), 4)), np.full(len(a), np.inf)
        for q in other['physPaths']:
            b = samples(q)
            if not compatible(phys, q) or np.linalg.norm(b[:, None, :2]-a[None, zone, :2], axis=2).min() > 2:
                continue
            feet, dist = nearest(a, b)
            closer = dist < near
            d[closer], near[closer] = (feet-a)[closer], dist[closer]
            index = np.flatnonzero((away(tile, b, axis, step, cut) <= phys['w']/2+2) &
                                   (np.linalg.norm(b[:, None, :2]-a[None, :, :2], axis=2).min(axis=1) < 2.1))
            points += [b[run] for run in np.split(index, np.flatnonzero(np.diff(index) > 1)+1) if len(run)]
        good = zone & (near <= 1)
        held |= good
        delta[good] = d[good]
        tight = good & (far <= phys['w']/2+.1)
        if tight.any():
            worst = max(worst, (abs(d[:, 2])+phys['w']/2*abs(d[:, 3]))[tight].max())
    return held, delta, worst, points


def adopt(a, s, points):
    """Use the neighbour's own sample places where it has any: the chords
    of a bend differ between two sets, and mixing them leaves segments too
    short to have a direction.
    """
    keep, taken = np.ones(len(a), bool), [s[0], s[-1]]
    for b in reversed(points):
        at = np.sort(along(a, s, b))
        keep &= (s < at[0]-.5) | (s > at[-1]+.5)
        for v in at:
            if min(abs(v-w) for w in taken) >= .5:
                taken.append(v)
    keep[[0, -1]] = False
    at = np.sort(np.concatenate([taken, s[keep]]))
    return np.column_stack([np.interp(at, s, a[:, c]) for c in range(4)])


def ease(s, held, delta, clamp):
    """Between held samples follow a cubic with their values and slopes,
    and fade to zero over 64 m where there is room.
    """
    out = np.where(held[:, None], delta, 0.)
    index = np.flatnonzero(held)
    def slope(i, j):
        if not (0 <= j < len(s)) or not held[j] or abs(s[i]-s[j]) < .5:
            return np.zeros(4)
        return (delta[i]-delta[j])/(s[i]-s[j])*[0, 0, 1, 0]

    def fade(rows, i, j, length):
        u = np.clip(abs(s[rows]-s[i])/length, 0, 1)[:, None]
        away = slope(i, j)*np.sign(s[rows]-s[i])[:, None]
        out[rows] += delta[i]*(1-u)**2*(1+2*u)+away*length*u*(1-u)**2

    for i, j in zip(index, index[1:]):
        if j-i > 1:
            rows, length = np.arange(i+1, j), min(64, s[j]-s[i])
            fade(rows, i, i-1, length)
            fade(rows, j, j+1, length)
    first, last = index[0], index[-1]
    for i, j, rows, end in ((first, first+1, np.arange(first), 0), (last, last-1, np.arange(last+1, len(s)), -1)):
        room = abs(s[end]-s[i])
        if len(rows) and room > 0:
            fade(rows, i, j, min(64, room) if clamp[end] else 64)
    return out


def hold(tile, owners):
    """owners: finished neighbours as (tile, axis, step, cut), the ones
    that decide last. Returns changed drawn strips and a note for each road.
    """
    changes, notes = [], []
    for phys in tile['physPaths']:
        if phys.get('bridge'):
            continue
        a = samples(phys)
        _, _, worst, points = measure(phys, a, tile, owners)
        if worst <= ALLOWED:
            continue
        a = adopt(a, arclen(a), points)
        held, delta, worst, _ = measure(phys, a, tile, owners)
        s = arclen(a)
        centre = 2000*np.array([tile['tx'], tile['tz']])
        clamp = {i: abs(a[i, :2]-centre).max() < 1000 for i in (0, -1)}
        move = ease(s, held, delta, clamp)
        for p in tile['paths']:
            if not compatible(p, phys):
                continue
            r = samples(p)
            dist = np.linalg.norm(r[:, None, :2]-a[None, :, :2], axis=2)
            if np.median(dist.min(axis=1)) > .1 or dist.min(axis=1).max() > 1.1:
                continue
            k = dist.argmin(axis=1)
            sign = 1 if len(r) < 2 or k[-1] >= k[0] else -1
            at = along(a, s, r)
            # The drawing keeps its own ends and takes every sample between them.
            inside = np.flatnonzero((s > at.min()+.5) & (s < at.max()-.5))[::sign]
            at = np.concatenate([at[:1], s[inside], at[-1:]])
            r = np.vstack([r[:1], a[inside]*[1, 1, 1, sign], r[-1:]])
            new = r+np.column_stack([np.interp(at, s, move[:, c])*(sign if c == 3 else 1) for c in range(4)])
            for i, n in ((0, 1), (-1, -2)):
                new[i] = border(tile, owners, p, r[i], new[i], new[n])
            write(p, new)
            changes.append((new[np.interp(at, s, abs(move[:, 2])) > .0005], p['w']))
        write(phys, a+move)
        k = np.argmax(abs(move[:, 2]))
        notes.append(['held at corner', phys['cls'], a[k, :2].tolist(), round(float(worst), 3)])
    for other, axis, step, cut in owners:
        fans(tile, other, axis, step, cut, notes)
    return [(c, w) for c, w in changes if len(c) > 1], notes


def along(a, s, pts):
    """Distance along strip a of each point."""
    d = np.diff(a[:, :2], axis=0)
    size = np.maximum((d**2).sum(axis=1), 1e-12)
    rel = pts[:, None, :2]-a[None, :-1, :2]
    u = np.clip((rel*d).sum(axis=2)/size, 0, 1)
    k = np.linalg.norm(rel-u[..., None]*d, axis=2).argmin(axis=1)
    return s[k]+u[np.arange(len(k)), k]*np.sqrt(size[k])


def border(tile, owners, p, before, end, inner):
    """A drawn end stays on the side of the tile where it was. There it
    is the very point its finished neighbour has.
    """
    for axis in (0, 1):
        middle = 2000*tile[('tx', 'tz')[axis]]
        if abs(before[axis]-middle) != 1000:
            continue
        for other, side, step, cut in reversed(owners):
            if side != axis or cut != before[axis]:
                continue
            refs = [(q, i) for q in other['paths'] if compatible(p, q) for i in (0, -1)
                    if q['pts'][i][axis] == cut and np.linalg.norm(q['pts'][i]-before[:2]) <= 1]
            if refs:
                q, i = min(refs, key=lambda r: np.linalg.norm(r[0]['pts'][r[1]]-before[:2]))
                # The point order agrees if one drawing starts where the other ends.
                start = np.allclose(before[:2], p['pts'][0])
                flip = -1 if start == (i == 0) else 1
                return np.array([*q['pts'][i], q['yc'][i][0], flip*q['yc'][i][1]])
        run = end[axis]-inner[axis]
        out = end.copy()
        if abs(run) > .1:
            out = inner+(end-inner)*(before[axis]-inner[axis])/run
        out[axis] = before[axis]
        return out
    return end


def fans(tile, other, axis, step, cut, notes):
    """A junction in the neighbour can still reach this tile with its
    sidewalk. Its heights are the neighbour's too.
    """
    theirs = {tuple(j['c'][:2]): j for j in other['physJunctions'] if not j.get('gore')}
    for peer in tile['physJunctions']:
        j = theirs.get(tuple(peer['c'][:2]))
        if j is None or peer.get('gore') or len(j['ring']) != len(peer['ring']):
            continue
        ring, mine = np.array(j['ring'], float), np.array(peer['ring'], float)
        d = (ring[:, axis]-cut)*step
        if d.max() > 0 or away(tile, ring, axis, step, cut).min() > WALK:
            continue
        if not any(arm[0].get('sidewalk') for arm in arms(other, ring)):
            continue
        if abs(ring[:, :2]-mine[:, :2]).max() > .02 or abs(ring[:, 2]-mine[:, 2]).max() <= ALLOWED:
            continue
        notes.append(['held junction', j['c'][:2], round(float(abs(ring[:, 2]-mine[:, 2]).max()), 3)])
        for k in tile['junctions']+[peer]:
            if k['c'][:2] == j['c'][:2]:
                k.update(j)


def reach(tile, others):
    """Let a tile see as much of a crossing at its edge as its neighbour does.

    The game lays a sidewalk round a corner that crosses the line only where
    no road is in the way, and each tile decides that from its own strips. A
    strip is cut off its own width past the line, so a narrow road can stop
    short of a wide crossing: one tile lays the corner, the other does not.
    Carry such a strip on with the neighbour's own samples until it is clear
    of the crossing. All of that lies outside the tile.
    """
    changes = []
    centre = 2000*np.array([tile['tx'], tile['tz']])
    def beyond(p):
        return np.abs(np.asarray(p, float)[..., :2]-centre).max(axis=-1)-1000
    walked = [q['pts'][i] for q in tile['physPaths'] if q.get('sidewalk') for i in (0, -1)]
    rings = []
    for j in tile['physJunctions']:
        ring = np.array([v[:2] for v in j['ring']], float)
        if beyond(ring).max() > 0 > beyond(ring).min() and walked:
            size = np.linalg.norm(ring-j['c'][:2], axis=1).max()
            if np.linalg.norm(np.array(walked, float)-j['c'][:2], axis=1).min() <= size:
                rings.append(Polygon(ring))
    if not rings:
        return changes
    for p in tile['physPaths']:
        for i in (0, -1):
            a = samples(p)[::1 if i else -1]
            if len(a) < 3 or p.get('widen') or p.get('bridge') or abs(beyond(a[-1])-p['w']) > .02:
                continue
            clear = p['w']/2+WALK
            if min(r.distance(Point(a[-1, :2])) for r in rings) > clear+AROUND:
                continue
            for other in others:
                # The clip itself is no sample of the neighbour. The one before it is.
                found = [(q, s, k) for q in other['physPaths'] if compatible(p, q) for s in (1, -1)
                         for k in np.flatnonzero((samples(q)[::s, :2] == a[-2, :2]).all(axis=1))
                         if k > 0 and (samples(q)[::s][k-1, :2] == a[-3, :2]).all()]
                if len(found) != 1:
                    continue
                q, s, k = found[0]
                b = samples(q)[::s][k+1:].copy()
                if s != (1 if i else -1):
                    b[:, 3] *= -1
                # A street that ends at the crossing is one of its own. The game counts those itself.
                tips = [Point(samples(q)[e, :2]) for e in (0, -1)]
                passed = [r for r in rings if min(map(r.distance, tips)) > .1]
                b = b[:np.searchsorted(arclen(np.vstack((a[-2:-1], b)))[1:], AROUND+clear)]
                close = [k for k, v in enumerate(b) if any(r.distance(Point(v[:2])) < clear for r in passed)]
                b = b[:close[-1]+2] if close else b[:0]
                if len(b) and beyond(b).min() > p['w']/2:
                    write(p, np.vstack((a[:-1], b)), 1 if i else -1)
                    changes.append([p['cls'], a[-1, :2].tolist(), b[-1, :2].tolist()])
                    break
    return changes
