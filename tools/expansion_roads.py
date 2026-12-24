"""Join drawn strip ends and their padded collision strips at region cuts."""
import numpy as np
from shapely.geometry import LineString, Point, Polygon
from roadnet import arclen
from expansion_band import band, compatible, flip, opposed, samples, transfer, write
from expansion_lanes import absorb, ranges, ride, same_lane


def without_scraps(tile, owner, axis, step, cut, review):
    """Don't extend a folded map-edge fragment into empty ground.

    Inspect the entire padded strip, including the part in the next tile at
    corners. Both ends must return to the new side. Any contact with a road
    or junction there (even of another class) keeps the normal fit in charge,
    except where that road replaces the fragment (see astray).
    Only the join's view of the shipped neighbour is filtered.
    """
    centre = tile[('tx', 'tz')[1-axis]]*2000
    omitted, drawings, strayed = set(), set(), []
    for index, stub in enumerate(owner['physPaths']):
        if stub.get('bridge') or stub.get('widen'):
            continue
        b = np.asarray(stub['pts'])
        d = step*(b[:, axis]-cut)
        radius = stub['w']/2
        if min(d[0], d[-1]) < 0 or d.max() <= 0 or d.min() < -radius:
            continue
        outside = np.maximum(0, abs(b[:, 1-axis]-centre)-1000)
        if np.hypot(d, outside).min() > radius+1 or arclen(b)[-1] >= 40:
            continue
        line = LineString(b)
        touching = [p for p in tile['physPaths'] if line.distance(LineString(p['pts'])) <= radius+p['w']/2]
        source = astray(tile, owner, stub, axis, step, cut, touching)
        if touching and source is None:
            continue
        if any(line.distance(Polygon([v[:2] for v in j['ring']])) <= radius
               for j in tile['physJunctions']):
            continue

        # A small excursion back into the old tile may have two drawn
        # ends, or none for a graze. Never suppress an unrelated crossing.
        drawn = [i for i, p in enumerate(owner['paths']) if compatible(p, stub)
                 and p['pts'][0][axis] == p['pts'][-1][axis] == cut
                 and line.buffer(.02).covers(LineString(p['pts']))]
        if drawings.intersection(drawn):
            raise ValueError(f'Ambiguous map-edge fragment at {b[0]}')
        omitted.add(index)
        if source is not None:
            strayed.append(owner['physPaths'][source]['pts'])
        drawings.update(drawn)
        review.append(['omitted scrap', stub['cls'], stub['pts'][0], stub['pts'][-1], index, drawn]+([] if source is None else [source]))
    if not omitted:
        return owner
    return dict(owner, strayed=strayed, physPaths=[p for i, p in enumerate(owner['physPaths']) if i not in omitted],
                paths=[p for i, p in enumerate(owner['paths']) if i not in drawings])


def astray(tile, owner, stub, axis, step, cut, touching):
    """At the rim of the old survey a road can wander off its course, leave
    the padding and dip into it once more. The real road goes on elsewhere:
    the new survey continues the crossing piece and has nothing at the far
    end of the dip. Returns the index of the crossing piece, or None.
    """
    if len(touching) != 1 or not compatible(touching[0], stub):
        return None
    road = LineString(touching[0]['pts'])
    def leaves(pt):
        return abs(step*(pt[axis]-cut)-stub['w']) < .02

    if not all(leaves(stub['pts'][i]) for i in (0, -1)):
        return None
    found = []
    for i in (0, -1):
        for k, p in enumerate(owner['physPaths']):
            if p is stub or not compatible(p, stub) or min(step*(q[axis]-cut) for q in p['pts']) >= 0:
                continue
            for q in (p['pts'][0], p['pts'][-1]):
                if (leaves(q) and np.linalg.norm(np.subtract(q, stub['pts'][i])) < stub['w']/2
                        and road.distance(Point(q)) < stub['w']/2
                        and road.distance(Point(stub['pts'][-1-i])) > stub['w']):
                    found.append(k)
    return found[0] if len(found) == 1 else None


def ends(tile, axis, boundary):
    return [(p, i) for p in tile['paths'] for i in (0, -1) if p['pts'][i][axis] == boundary]


def crossing(tile, point, axis, step):
    """Locate the oriented segment of the padded strip straddling this end."""
    best = None
    for p in tile['physPaths']:
        a = samples(p)
        d = (a[:, axis] - point[axis])*step
        for j in np.flatnonzero((d[:-1] * d[1:] <= 0) & (np.diff(d) != 0)):
            sign = 1 if d[j+1] > d[j] else -1
            q = a[j] + (a[j+1]-a[j])*d[j]/(d[j]-d[j+1])
            error = abs(q[1-axis] - point[1-axis])
            if best is None or error < best[0]:
                best = error, p, a[::sign].copy(), j if sign == 1 else len(a)-2-j, sign
    if best is None or best[0] > .1:
        raise ValueError(f'No padded road at {point}')
    return best[1:]


class Bend(Exception):
    """A single-end fit would run past the next clip or junction."""


def fit(tile, other, axis, step, boundary, review, notes=None, caps=None):
    """Fit normal crossings first. Retry a connected bend as one piece
    when a single-end fit reaches the next clip or junction.
    """
    before = dict(tile, physPaths=[p.copy() for p in tile['physPaths']])
    changes = absorb(tile, other, axis, step, boundary, crossing, ends)
    handled, lanes = set(), []
    if changes:
        lanes = [i for i, (p, q) in enumerate(zip(before['physPaths'], tile['physPaths']))
                 if p.get('widen') != q.get('widen')]
    while True:
        # Try normal joins on private records. Nothing from a partial fit
        # may survive when a later end needs the whole bend instead.
        trial = {k: [p.copy() for p in tile[k]] for k in ('paths', 'physPaths', 'junctions', 'physJunctions')}
        rows, shared = [], []
        try:
            result = _fit(trial, other, axis, step, boundary, rows, shared)
        except Bend as error:
            point, = error.args
        else:
            tile.update(trial)
            review.extend(rows)
            result += ride(before, tile, other, axis, boundary, lanes+shared)
            return changes + result
        if tuple(point) in handled:
            raise ValueError(f'Unresolved repeated fit at {point}')
        handled.add(tuple(point))
        stub, _, _, _ = crossing(other, point, axis, step)
        b = band(stub, point, axis, step, boundary)
        candidates = []
        for p, i in ends(tile, axis, boundary):
            pt = p['pts'][i]
            if compatible(p, stub) and np.linalg.norm(b[:, :2]-pt, axis=1).min() < 3:
                candidates.append(crossing(tile, pt, axis, step)[0])
        if candidates and all(p is candidates[0] for p in candidates):
            changes.append(transfer(tile, other, stub, b, axis, step, boundary, candidates[0]))
        elif not candidates and caps is not None and isolated(tile, stub, b, axis, step, boundary):
            changes.append(terminate(tile, other, stub, b, axis, step, boundary, notes, caps))
        else:
            raise ValueError(f'Unresolved continuation at {point}')


def isolated(tile, stub, b, axis, step, cut):
    # A return bend in the old margin without any nearby continuation
    # in the new survey. Don't infer a dead end for an ambiguous match.
    d = (b[:, axis]-cut)*step
    if d.min() < -stub['w'] or d.max() > stub['w']+.01:
        return False
    return not any(compatible(stub, p) and
                   np.linalg.norm(samples(p)[:, None, :2]-b[None, :, :2], axis=2).min() < stub['w']
                   for p in tile['physPaths'])


def terminate(tile, other, stub, b, axis, step, cut, notes, caps):
    # Keep the fixed-side half intact, including a bend that lies exactly
    # on the cut. Seat the exposed ends flush in the new terrain.
    change = transfer(tile, other, stub, b, axis, step, cut)
    ends_here = []
    for i in (0, -1):
        if abs(b[i, 1-axis]-tile[('tx', 'tz')[1-axis]]*2000) >= 1000:
            continue
        if (b[i, axis]-cut)*step < stub['w']/2:
            raise ValueError(f'No room for a road end at {b[i]}')
        caps.append((b[i], stub['w']))
        ends_here.append(b[i, :2].tolist())
    notes.append(['road end', stub['cls'], *ends_here])
    return change


def _fit(tile, other, axis, step, boundary, review, shared):
    """Use the neighbour's actual collision segment at the joint. Continue its
    tangent, then smoothly ease both displacement and grade correction to zero.
    Never silently match a changed junction, gap or different road class.
    """
    targets = ends(other, axis, boundary)
    changes = []
    for p, i in ends(tile, axis, boundary):
        pt = p['pts'][i]
        pair = min(targets, key=lambda a: abs(a[0]['pts'][a[1]][1-axis]-pt[1-axis]), default=None)
        if pair is None:
            raise ValueError(f'Unpaired road at {pt}')
        q, j = pair
        targets.remove(pair)
        ref = q['pts'][j]
        if abs(pt[1-axis]-ref[1-axis]) > 2 or any(p.get(k) != q.get(k) for k in ('w', 'kind', 'bridge')):
            raise ValueError(f'Incompatible roads at {pt}, {ref}')
        review.append(dict(point=ref, cls=q['cls'], width=q['w'], surface=q['kind'],
                           delta=round(q['yc'][j][0]-p['yc'][i][0], 3)))
        if pt == ref and p['yc'][i] == q['yc'][j]:
            continue
        phys, a, k, direction = crossing(tile, pt, axis, step)
        stub, b, m, order = crossing(other, ref, axis, step)
        if order != direction:
            # Reversing the sample order reverses the lateral coordinate.
            b[:, 3] *= -1
        # A motorway can carry lane ranges hundreds of metres from
        # this crossing. Only allow fitting its constant-width section,
        # or a lane that both surveys start and end at the same places.
        mine = ranges(phys, a, k, np.array(pt), direction)
        same = same_lane(mine, ranges(stub, b, m, np.array(ref), order), p['w'])
        if same:
            shared.append(next(i for i, r in enumerate(tile['physPaths']) if r is phys))
        for path, idx in ((p, i), (q, j)):
            if path.get('widen') and not same:
                length = arclen(samples(path))[-1]
                if any((lo if idx == 0 else length-hi) < p['w'] for _, lo, hi, _, _ in path['widen']):
                    raise ValueError(f'Active taper at {pt}')
        camber = q['yc'][j][1] * order * direction
        # Keep every segment whose width can reach the cut. At shallow
        # angles this can span many samples on BOTH sides of the centre.
        if b[m+1, axis] == boundary and m+2 < len(b):
            m += 1
        start = m
        while start > 0 and abs(b[start, axis]-boundary) < p['w']:
            start -= 1
        # A dead end can lie entirely inside the old physics margin. Use
        # that measured stub and its cap instead of fitting a 3 m ramp.
        cap = next((c for c in other['physJunctions']
                    if c['c'][:2] == b[-1, :2].tolist() == a[-1, :2].tolist()), None)
        if cap and np.linalg.norm(b[-1, :2]-ref) < p['w']:
            strip = np.vstack([np.r_[ref, q['yc'][j][0], camber], b[m+1:]])
            write(p, strip, 1 if i == 0 else -1)
            write(phys, b[start:], direction)
            for name in ('junctions', 'physJunctions'):
                for junction in tile[name]:
                    if junction['c'][:2] == cap['c'][:2]:
                        junction.update(cap)
            changes.append((strip, p['w']))
            continue
        end = m+1
        while end+1 < len(b) and abs(b[end, axis]-boundary) < p['w']/2+2:
            end += 1
        anchor = b[end]
        head = np.vstack([np.r_[ref, q['yc'][j][0], camber], b[m+1:end+1]])
        tail = a[k+1:]
        s = arclen(np.vstack([pt, tail[:, :2]]))[1:]
        skip = np.searchsorted(s, arclen(head)[-1]+.5)
        tail = tail[skip:].copy()
        # A cap just beyond the crop may still be present in the old
        # padded junctions. Preserve that whole grade up to the real end.
        cap = next((c for c in other['physJunctions']
                    if c['c'][:2] == a[-1, :2].tolist()), None)
        if cap and len(tail) and np.linalg.norm(tail[-1, :2]-ref) < 2*p['w']:
            tail[:, 2] = np.linspace(anchor[2], cap['c'][2], len(tail)+1)[1:]
            for name in ('junctions', 'physJunctions'):
                for junction in tile[name]:
                    if junction['c'][:2] == cap['c'][:2]:
                        junction.update(cap)
        if len(tail) < 2:
            raise Bend(ref)
        if stub['pts'] in other.get('strayed', []):
            # This road was already leaving its course: lead it back sideways too.
            line = LineString(a[k:, :2])
            back = line.interpolate(line.project(Point(anchor[:2])))
            s = arclen(np.vstack([[back.x, back.y], tail[:, :2]]))[1:]
            u = np.minimum(1, s/min(64, s[-1]))
            tail[:, :2] += ((1-u)**2*(1+2*u))[:, None]*(anchor[:2]-[back.x, back.y])
        s = arclen(np.vstack([anchor, tail]))
        length = min(64, s[-1])
        u = np.minimum(1, s[1:]/length)
        grade = (anchor[2]-b[end-1, 2])/np.linalg.norm(anchor[:2]-b[end-1, :2])
        # Fade the old tangent into the new sampled profile with zero
        # derivative at either end. Preserve the next junction exactly.
        w = (1-u)**2*(1+2*u)
        tail[:, 2] += w*(anchor[2]+grade*s[1:]-tail[:, 2])
        tail[:, 3] += w*(anchor[3]-tail[:, 3])
        # Stop at the first unchanged vertex. Drawn and padded pieces
        # begin at different clips but share all original interior samples.
        index = np.searchsorted(s, length)-1
        far = samples(p)[::1 if i == 0 else -1]
        match = np.argmin(np.linalg.norm(far[:, :2]-tail[index, :2], axis=1))
        if np.linalg.norm(far[match, :2]-tail[index, :2]) > .1:
            raise Bend(ref)
        strip = np.vstack([head, tail[:index], far[match:]])
        write(p, strip, 1 if i == 0 else -1)
        whole = np.vstack([b[start:end+1], tail])
        if same and direction > 0:
            # The padded strip now begins at another sample. Its lanes stay put.
            shift = arclen(b[start:m+1])[-1]+np.linalg.norm(b[m, :2]-ref)-mine[1]
            length = arclen(whole)[-1]
            phys['widen'] = [[side, *np.clip([lo+shift, hi+shift], 0, length).round(2).tolist(), *w]
                             for side, lo, hi, *w in phys['widen']]
        write(phys, whole, direction)
        if not p.get('bridge'):
            changes.append((strip[:len(head)+index+1], p['w']))
    if targets:
        raise Bend(targets[0][0]['pts'][targets[0][1]])
    return changes


def seat(h, t, changes):
    """Lower protruding terrain beneath the adjusted road and its shoulders."""
    for path, width in changes:
        for a, b in zip(path, path[1:]):
            d = b[:2]-a[:2]
            length = np.linalg.norm(d)
            if length < .01:
                continue
            x, z = np.rint((a[:2]-np.array(t)*2000)/4).astype(int)+258
            r = int(width/8)+3
            sl = np.s_[max(0, z-r):z+r+1, max(0, x-r):x+r+1]
            y = h[sl]
            if not y.size:
                continue
            iz, ix = np.indices(y.shape)
            dx = (ix+sl[1].start-258)*4+t[0]*2000-a[0]
            dz = (iz+sl[0].start-258)*4+t[1]*2000-a[1]
            along = (dx*d[0]+dz*d[1])/length
            off = (dx*d[1]-dz*d[0])/length
            top = a[2]+along*(b[2]-a[2])/length+off*a[3]-.1
            mask = (along >= -2) & (along <= length+2) & (np.abs(off) < width/2+3)
            np.minimum(y, top, out=y, where=mask)


def clipped_graze(tile, other, stub, b, axis, step, boundary, review):
    # Include real ends, not only interior samples. One end can
    # also be clipped by the perpendicular tile edge at a corner.
    matches = []
    for p in tile['physPaths']:
        if compatible(p, stub):
            a = samples(p)
            if np.linalg.norm(a[:, None, :2]-b[None, :, :2], axis=2).min(axis=0).max() <= 2:
                matches.append(p)
    if len(matches) != 1:
        raise ValueError(f'Ambiguous grazing road at {b[0]}')
    common = b[abs(b[:, axis]-boundary) < stub['w']/2+2]
    # Some short decks and parallel streets are identical all
    # the way through the contact zone, including cross slopes.
    present = set(map(tuple, samples(matches[0])))
    if all(tuple(row) in present for row in common):
        return []
    change = transfer(tile, other, stub, b, axis, step, boundary, matches[0])
    review.append(['grazing', stub['pts'][0], stub['pts'][-1]])
    return [change]


def grazing(tile, other, axis, step, boundary, review, caps=None):
    """A hairpin can put its outside wheels on the other tile even when
    neither centre-line end crosses. Replace its arc in both road lists.
    """
    changes = []
    # A folded road can leave several pieces of padding. Test isolation
    # against the new survey, excluding stubs just added by fit().
    closed = {tuple(cap[:2]) for cap, _ in (caps or [])}
    initial = dict(tile, physPaths=[p for p in tile['physPaths'] if tuple(p['pts'][0]) not in closed])
    for stub in other['physPaths']:
        b = samples(stub)
        d = step*(b[:, axis]-boundary)
        outside = abs(b[:, 1-axis] - tile[('tx', 'tz')[1-axis]]*2000) - 1000
        # At a corner the cut itself may belong to the next tile, but
        # the short approach on this side still needs its visible half.
        if (caps is not None and d.min() == 0 and outside[d == 0].min() > 0
                and isolated(initial, stub, b, axis, step, boundary)):
            changes.append(terminate(tile, other, stub, b, axis, step, boundary, review, caps))
            continue
        if d.min() <= 0 or np.hypot(d, np.maximum(0, outside)).min() > stub['w']/2+1:
            continue
        # Use the common interior of the old padded strip. Its two clipped
        # extremities can have very short segments and noisy endpoint grades.
        if len(b) < 5 or min(d[0], d[-1]) < stub['w']/2+1:
            changes += clipped_graze(tile, other, stub, b, axis, step, boundary, review)
            continue
        if caps is not None and isolated(initial, stub, b, axis, step, boundary):
            changes.append(terminate(tile, other, stub, b, axis, step, boundary, review, caps))
            continue
        whole, b = b, b[1:-1]
        if not stub.get('oneway'):
            near = [a for a in map(samples, tile['physPaths']) if
                    np.linalg.norm(a[:, None, :2]-b[None, [0, -1], :2], axis=2).min(axis=0).max() <= 2]
            if near and all(opposed(a, b) for a in near):
                b = flip(b)
        for name in ('paths', 'physPaths'):
            found = False
            for p in tile[name]:
                if p['kind'] != stub['kind'] or p['w'] != stub['w']:
                    continue
                a = samples(p)
                distances = np.linalg.norm(a[:, None, :2]-b[[0, -1], :2], axis=2)
                lo, hi = np.argmin(distances, axis=0)
                if distances[lo, 0] > 2 or distances[hi, 1] > 2 or lo >= hi:
                    continue
                if p.get('widen') or p.get('bridge'):
                    raise ValueError('Review grazing taper or deck')
                joined = np.vstack([a[:lo], b, a[hi+1:]])
                # Shift the neighbouring profile over 80 m at each end.
                for side, end, original in [(joined[:lo+1][::-1], b[0], a[lo]),
                                             (joined[lo+len(b)-1:], b[-1], a[hi])]:
                    s = arclen(side)
                    near = np.flatnonzero(step*(side[:, axis]-boundary) < p['w']/2+1)
                    length = min(80, s[near[0]]) if len(near) and near[0] else 80
                    u = np.minimum(1, s/length)
                    side[1:, 2] += (end[2]-original[2])*((1-u)**2*(1+2*u))[1:]
                write(p, joined, 1)
                if name == 'paths':
                    changes.append((joined[max(0, lo-45):lo+len(b)+45], p['w']))
                    review.append(['grazing', stub['pts'][0], stub['pts'][-1]])
                found = True
                break
            if not found and name == 'paths' and outside[[0, -1]].max() > 0:
                # The drawn road stops at the corner of the tile, before the old padding does.
                changes += clipped_graze(tile, other, stub, whole, axis, step, boundary, review)
                break
            if not found:
                raise ValueError(f"Unmatched grazing road at {stub['pts'][0]}")
    return changes
