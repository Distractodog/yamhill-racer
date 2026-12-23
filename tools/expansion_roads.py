"""Join drawn strip ends and their padded collision strips at region cuts."""
import numpy as np
from roadnet import arclen


def ends(tile, axis, boundary):
    return [(p, i) for p in tile['paths'] for i in (0, -1) if p['pts'][i][axis] == boundary]


def crossing(tile, point, axis, step):
    """Locate the oriented segment of the padded strip straddling this end."""
    best = None
    for p in tile['physPaths']:
        a = np.column_stack((p['pts'], p['yc']))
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


def write(path, a, sign):
    a = a[::sign]
    path['pts'] = np.round(a[:, :2], 2).tolist()
    path['yc'] = np.column_stack((a[:, 2].round(3), a[:, 3].round(4))).tolist()


def fit(tile, other, axis, step, boundary, review):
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
        _, b, m, order = crossing(other, ref, axis, step)
        if order != direction or p.get('widen') or q.get('widen'):
            raise ValueError(f'Review direction or taper at {pt}')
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
            strip = np.vstack([np.r_[ref, q['yc'][j]], b[m+1:]])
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
        head = np.vstack([np.r_[ref, q['yc'][j]], b[m+1:end+1]])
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
            raise ValueError(f'Short approach at {pt}')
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
        far = np.column_stack((p['pts'], p['yc']))[::1 if i == 0 else -1]
        match = np.argmin(np.linalg.norm(far[:, :2]-tail[index, :2], axis=1))
        if np.linalg.norm(far[match, :2]-tail[index, :2]) > .1:
            raise ValueError(f'Short clipped road at {pt}')
        strip = np.vstack([head, tail[:index], far[match:]])
        write(p, strip, 1 if i == 0 else -1)
        write(phys, np.vstack([b[start:end+1], tail]), direction)
        if not p.get('bridge'):
            changes.append((strip[:len(head)+index+1], p['w']))
    if targets:
        raise ValueError(f"Missing continuation at {targets[0][0]['pts'][targets[0][1]]}")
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


def grazing(tile, other, axis, step, boundary, review):
    """A hairpin can put its outside wheels on the other tile even when
    neither centre-line end crosses. Replace its arc in both road lists.
    """
    changes = []
    for stub in other['physPaths']:
        b = np.column_stack((stub['pts'], stub['yc']))
        d = step*(b[:, axis]-boundary)
        outside = abs(b[:, 1-axis] - tile[('tx', 'tz')[1-axis]]*2000) - 1000
        if d.min() <= 0 or np.hypot(d, np.maximum(0, outside)).min() > stub['w']/2+1:
            continue
        # Use the common interior of the old padded strip. Its two clipped
        # extremities can have very short segments and noisy endpoint grades.
        if len(b) < 5 or min(d[0], d[-1]) < stub['w']/2+1:
            raise ValueError(f"Review short road grazing cut at {stub['pts'][0]}")
        b = b[1:-1]
        for name in ('paths', 'physPaths'):
            found = False
            for p in tile[name]:
                if p['kind'] != stub['kind'] or p['w'] != stub['w']:
                    continue
                a = np.column_stack((p['pts'], p['yc']))
                distances = np.linalg.norm(a[:, None, :2]-b[[0,-1], :2], axis=2)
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
                    u = np.minimum(1, s/80)
                    side[1:, 2] += (end[2]-original[2])*((1-u)**2*(1+2*u))[1:]
                write(p, joined, 1)
                if name == 'paths':
                    changes.append((joined[max(0, lo-45):lo+len(b)+45], p['w']))
                    review.append(['grazing', stub['pts'][0], stub['pts'][-1]])
                found = True
                break
            if not found:
                raise ValueError(f"Unmatched grazing road at {stub['pts'][0]}")
    return changes
