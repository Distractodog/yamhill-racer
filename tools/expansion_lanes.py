"""Extra lanes beside a ramp where they reach a region cut.

roadnet.tapers lays a ramp against its main road and gives that road an
extra lane there (`widen`). A cut can run through such a merge. Either
both surveys drew the same lane, or only the new one knew of it and the
owner still brings the ramp in as a strip of its own.
"""
import numpy as np
from roadnet import arclen
from expansion_band import band, compatible, flip, samples, transfer, write


def project(a, pts):
    """Nearest place on a strip: its surface extended sideways to each point,
    the lateral offset (left positive), the left normal and the cross slope.
    """
    a = a[np.r_[True, np.linalg.norm(np.diff(a[:, :2], axis=0), axis=1) > 0]]
    d = np.diff(a, axis=0)
    length = np.linalg.norm(d[:, :2], axis=1)
    rel = np.asarray(pts)[:, None, :2]-a[None, :-1, :2]
    u = np.clip((rel*d[:, :2]).sum(axis=2)/length**2, 0, 1)
    k = np.linalg.norm(rel-u[..., None]*d[:, :2], axis=2).argmin(axis=1)
    row = np.arange(len(k))
    foot = a[k]+u[row, k][:, None]*d[k]
    normal = np.column_stack((d[k, 1], -d[k, 0]))/length[k][:, None]
    off = ((np.asarray(pts)[:, :2]-foot[:, :2])*normal).sum(axis=1)
    return foot[:, 2]+off*foot[:, 3], off, normal, foot[:, 3], foot[:, 2]


def ranges(path, strip, k, point, sign):
    """Lane ranges measured from the cut into the new tile. strip already
    runs that way, so a reversed path also swaps its sides.
    """
    s = arclen(strip)
    at = s[k]+np.linalg.norm(point[:2]-strip[k, :2])
    rows = []
    for side, lo, hi, a, b in path.get('widen') or []:
        if sign < 0:
            side, lo, hi, a, b = -side, s[-1]-hi, s[-1]-lo, b, a
        rows.append((side, lo-at, hi-at, a, b))
    return rows, at, s[-1]-at


def window(rows, lo, hi):
    kept = []
    for side, s, t, a, b in rows:
        u, v = max(s, lo), min(t, hi)
        if v-u >= .5:
            kept.append((side, u, v, *np.interp([u, v], [s, t], [a, b])))
    return sorted(kept)


def lanes(new, old, width):
    """The lanes of both padded strips over the part they share, up to a
    road width on the owner's side and all of its margin on the other.
    """
    (p, back, reach), (q, back2, reach2) = new, old
    lo, hi = -min(width, back, back2), min(reach, reach2)
    return window(p, lo, hi), window(q, lo, hi)


def same_lane(new, old, width):
    p, q = lanes(new, old, width)
    return bool(p) and len(p) == len(q) and all(
        a[0] == b[0] and np.abs(np.subtract(a[1:3], b[1:3])).max() <= .1
        and np.abs(np.subtract(a[3:], b[3:])).max() <= .05 for a, b in zip(p, q))


def absorb(tile, other, axis, step, cut, crossing, ends):
    """The new survey ends its extra lane further on, in a tile which was
    drawn without it. There the ramp comes in over the edge of the main road.
    Stop marking the lane (the ramp paves its full width) and ease the ramp
    sideways onto the owner's line.
    """
    changes, targets = [], ends(other, axis, cut)
    for p, i in ends(tile, axis, cut):
        if not p.get('widen'):
            continue
        pt = np.array(p['pts'][i])
        near = [(q, j) for q, j in targets if compatible(p, q) and np.linalg.norm(q['pts'][j]-pt) <= 2]
        if len(near) != 1:
            continue
        ref = np.array(near[0][0]['pts'][near[0][1]])
        phys, a, k, sign = crossing(tile, pt, axis, step)
        stub, b, m, order = crossing(other, ref, axis, step)
        have, old = lanes(ranges(phys, a, k, pt, sign), ranges(stub, b, m, ref, order), p['w'])
        if len(have) != 1 or old or have[0][1] > 0 or have[0][3] != have[0][4]:
            continue
        side, width = have[0][0], have[0][3]
        ramps = []
        for r, u in ends(tile, axis, cut):
            if '_link' not in r['cls'] or not r.get('oneway') or r['w'] != width:
                continue
            off = side*project(a, [r['pts'][u]])[1][0]
            if abs(off-(p['w']+width)/2) > .1:
                continue
            for s, v in targets:
                shift = np.linalg.norm(np.subtract(s['pts'][v], r['pts'][u]))
                if compatible(r, s) and s.get('oneway') and shift < width and side*project(b, [s['pts'][v]])[1][0] > 0:
                    ramps.append((r['pts'][u], s['pts'][v]))
        if len(ramps) != 1:
            continue
        # Only the piece of the lane at the cut goes, on both lists.
        for path, strip, n, way in ((phys, a, k, sign), (p, samples(p)[::1 if i == 0 else -1], 0, 1 if i == 0 else -1)):
            rows = ranges(path, strip, n, pt, way)[0]
            path['widen'] = [w for w, r in zip(path['widen'], rows) if r[1] > .5 or r[2] < -.5]
            if not path['widen']:
                del path['widen']
        start, target = ramps[0]
        ramp = crossing(tile, start, axis, step)[0]
        line = crossing(other, target, axis, step)[0]
        changes.append(transfer(tile, other, line, band(line, np.array(target), axis, step, cut),
                                axis, step, cut, ramp))
    return changes


def near(p, r0):
    """Whether p is a piece of the strip r0, which may have moved sideways."""
    r = samples(p)[:, None, :2]
    return np.median(np.linalg.norm(r-r0[None, :, :2], axis=2).min(axis=1)) <= 3


def lay(p, r0, a, b, fixed, axis, cut):
    """Keep what the owner decided and what the survey had between ramp and
    main road. In between fade one into the other over 64 m, on top of the
    refitted main road. a and b are that road before and after, r0 the ramp.
    """
    r = samples(p)
    sign = 1 if abs(r[0, axis]-cut) < abs(r[-1, axis]-cut) else -1
    r = r if sign > 0 else flip(r)
    held = np.linalg.norm(r[:, None, :3]-fixed[None, :, :3], axis=2).min(axis=1) < .002
    if not held.any():
        raise ValueError(f'Ramp without its fixed side at {r[0]}')
    k = np.flatnonzero(held)[-1]
    way = project(r, r)[2]
    def on(road, pts):
        top, _, normal, cross, _ = project(road, pts)
        return np.column_stack((top, cross*(way*normal).sum(axis=1)))

    # The ramp may have moved sideways, so compare the surveys on its old line.
    _, off, normal, cross, middle = project(r0, r)
    survey = np.column_stack((middle, cross*(way*normal).sum(axis=1)))
    rest = survey-on(a, r[:, :2]-off[:, None]*normal)
    top = on(b, r)
    gap = r[k, 2:]-top[k]
    if abs(gap[0]) > .02:
        raise ValueError(f'Ramp off its main road at {r[k]}')
    s = arclen(r)-arclen(r)[k]
    u = np.clip(s/64, 0, 1)
    w = ((1-u)**2*(1+2*u))[:, None]
    tail = (np.arange(len(r)) > k) & ((w[:, 0] > 0) | (abs(top-on(a, r))[:, 0] > .0005))
    r[tail, 2:] = (top+rest+w*(gap-rest))[tail]
    write(p, r if sign > 0 else flip(r))
    return r[:max(k, *np.flatnonzero(tail), 0)+2]


def ride(before, tile, other, axis, cut, mains):
    """A ramp beside its main road and the gore between them lie on that
    road's surface. Seat them on it again after the road was refitted.
    """
    changes = []
    for index in mains:
        old, new = before['physPaths'][index], tile['physPaths'][index]
        a, b = samples(old), samples(new)
        for ramp in before['physPaths']:
            if '_link' not in ramp['cls'] or not ramp.get('oneway') or ramp.get('bridge'):
                continue
            r0 = samples(ramp)
            c = r0[abs(r0[:, axis]-cut) < 100]
            reach = (old['w']+ramp['w'])/2
            if not len(c) or (abs(abs(project(a, c)[1])-reach) < .05).sum() < 3:
                continue
            fixed = np.vstack([samples(q) for q in other['physPaths'] if compatible(ramp, q)])
            for name in ('paths', 'physPaths'):
                for p in tile[name]:
                    if compatible(p, ramp) and near(p, r0):
                        strip = lay(p, r0, a, b, fixed, axis, cut)
                        if name == 'paths':
                            changes.append((strip, p['w']))
            r1, = [samples(p) for p in tile['physPaths'] if compatible(p, ramp) and near(p, r0)]
            for name in ('junctions', 'physJunctions'):
                for i, j in enumerate(tile[name]):
                    if j.get('gore'):
                        tile[name][i] = gore(j, a, b, old['w'], r0, r1, ramp['w'])
    return changes


def gore(j, a, b, width, r0, r1, narrow):
    """Lift each corner with the road edge it was taken from."""
    ring = np.array(j['ring'], float)
    main, off = project(a, ring)[:2]
    side, offr = project(r0, ring)[:2]
    inner = abs(abs(off)-width/2) < .05
    outer = abs(abs(offr)-narrow/2) < .05
    if not (inner | outer).all() or not inner.any() or not outer.any():
        return j
    y = ring[:, 2]+np.where(inner, project(b, ring)[0]-main, project(r1, ring)[0]-side)
    c = np.array([j['c']], float)
    middle = c[0, 2]+project(b, c)[0][0]-project(a, c)[0][0]
    return dict(j, c=[*j['c'][:2], round(float(middle), 3)],
                ring=[[*v[:2], round(float(h), 3), *v[3:]] for v, h in zip(j['ring'], y)])
