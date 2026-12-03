"""Campus trace cleanup, before graph junctions, profiles and terrain carving.

An 8-connected skeleton must not keep a diagonal shortcut when an orthogonal
pixel already connects the same corner: that creates tiny triangular loops and
false degree-3 junctions. Smooth at metre scale, not at input-vertex density.
"""
import numpy as np
from scipy import ndimage
from skimage.morphology import skeletonize


def trace_skeleton(mask, min_len_px):
    ys, xs = np.nonzero(skeletonize(mask))
    on = set(zip(ys.tolist(), xs.tolist()))
    neighbours = {}
    for y, x in sorted(on):
        neighbours[y, x] = [(y + dy, x + dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)
                            if (dy or dx) and (y + dy, x + dx) in on
                            and not (dy and dx and ((y + dy, x) in on or (y, x + dx) in on))]
    degree = {p: len(n) for p, n in neighbours.items()}
    nodes = {p for p, d in degree.items() if d != 2}
    used, paths = set(), []
    for start in sorted(nodes) + sorted(on - nodes):
        for nxt in neighbours[start]:
            edge = tuple(sorted((start, nxt)))
            if edge in used:
                continue
            used.add(edge)
            path, prev, cur = [start, nxt], start, nxt
            while cur not in nodes and cur != start:
                candidates = [p for p in neighbours[cur] if p != prev and tuple(sorted((cur, p))) not in used]
                if not candidates:
                    break
                p = candidates[0]
                used.add(tuple(sorted((cur, p))))
                path.append(p)
                prev, cur = cur, p
            if not ((degree[path[0]] == 1 or degree[path[-1]] == 1) and len(path) < min_len_px):
                paths.append(path)
    return paths


def smooth_trail(points, width=12):
    """Remove sub-width tracing kinks; keep junction endpoints and closed loops.

    Regular 1 m samples prevent Chaikin's input-density-dependent tight bends.
    Limit displacement to 2 m: this cleans raster jitter, not real switchbacks.
    Tight real turns still require an audited route edit or narrower trail.
    """
    p = np.asarray(points, dtype=float)
    if len(p) < 3:
        return p
    keep = np.r_[True, np.linalg.norm(np.diff(p, axis=0), axis=1) > 1e-6]
    p = p[keep]
    if len(p) < 3:
        return p
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    closed = np.linalg.norm(p[0] - p[-1]) < 1e-6
    q = np.column_stack([np.interp(np.linspace(0, s[-1], max(3, int(np.ceil(s[-1])) + 1)), s, p[:, k]) for k in (0, 1)])
    source = q[:-1] if closed else q
    smooth = ndimage.gaussian_filter1d(source, max(1, width / 4), axis=0, mode='wrap' if closed else 'nearest')
    delta = smooth - source
    length = np.linalg.norm(delta, axis=1)
    delta *= np.minimum(1, 2 / np.maximum(length, 1e-9))[:, None]
    if not closed:
        ramp = np.minimum(np.arange(len(q)), np.arange(len(q))[::-1]) / max(1, width / 2)
        delta *= np.minimum(1, ramp)[:, None]
    result = source + delta
    return np.vstack([result, result[0]]) if closed else result


def limit_trail_profile(points, max_grade=.55):
    """Remove interior height spikes while keeping both junction heights exact.

    On a short connector whose endpoints already demand a steeper grade, use
    that unavoidable average grade. Rebuilding must not open a junction seam.
    Such connectors remain in the audit for a junction/route layout decision.
    """
    p = np.asarray(points)
    if len(p) < 3:
        return
    ds = np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1)
    s = np.r_[0, np.cumsum(ds)]
    if s[-1] < 1e-6:
        return
    y0, yn = p[0, 2], p[-1, 2]
    grade = max(max_grade, abs(yn - y0) / s[-1] + 1e-9)
    lo = np.maximum(y0 - grade * s, yn - grade * (s[-1] - s))
    hi = np.minimum(y0 + grade * s, yn + grade * (s[-1] - s))
    y = np.clip(p[:, 2], lo, hi)
    for i in range(1, len(y)):
        y[i] = np.clip(y[i], y[i-1] - grade * ds[i-1], y[i-1] + grade * ds[i-1])
    for i in range(len(y)-2, -1, -1):
        y[i] = np.clip(y[i], y[i+1] - grade * ds[i], y[i+1] + grade * ds[i])
    y[0], y[-1] = y0, yn
    p[:, 2] = y


# ---------------------------------------------------------------- automatic widths
TRAIL_WIDTHS = (12.0, 8.0, 6.0, 5.0)              # open ground, forest edge, woods / near buildings, tight woods


def width_targets(clear, canopy, building):
    """Per-sample width from the surroundings (windowed along the trail by the caller):
    clear = m from the centreline to canopy, canopy = share of canopy within 15 m, building = m to a building.
    Same classes as tools/trail_audit.mjs sections: near-building, tight-wooded, edge, open (thresholds matched to
    its sections on the 12 m build: canopy usually closes over a wooded trail, so clear is 0 there)."""
    clear, canopy, building = map(np.asarray, (clear, canopy, building))
    w = np.full(len(clear), 12.0)
    w[(clear < 8) | (canopy > .08)] = 8.0
    w[canopy > .55] = 6.0
    w[canopy > .85] = 5.0
    near = building < 12
    w[near] = np.minimum(w[near], 6.0)
    return w


def plan_widths(s, target, min_run=50.0, taper=24.0):
    """Width knots (s, w) along one trail: runs of one width at least min_run long (a shorter run takes its
    neighbour's width, the nearer width first, the narrower on a tie), and a linear taper of `taper` m inside the
    wider run at every change, so the narrow stretch stays narrow all the way."""
    s, target = np.asarray(s, float), np.asarray(target, float)
    L = s[-1]
    cut = np.r_[0, (s[1:] + s[:-1]) / 2, L]
    runs = []                                     # [w, s0, s1]
    for k, w in enumerate(target):
        if runs and runs[-1][0] == w: runs[-1][2] = cut[k + 1]
        else: runs.append([w, cut[k], cut[k + 1]])
    while len(runs) > 1:
        k = min(range(len(runs)), key=lambda i: (runs[i][2] - runs[i][1], i))
        if runs[k][2] - runs[k][1] >= min_run: break
        nb = [j for j in (k - 1, k + 1) if 0 <= j < len(runs)]
        j = min(nb, key=lambda j: (abs(runs[j][0] - runs[k][0]), runs[j][0]))
        runs[k][0] = runs[j][0]
        merged = []
        for r in runs:
            if merged and merged[-1][0] == r[0]: merged[-1][2] = r[2]
            else: merged.append(list(r))
        runs = merged
    ks, kw = [0.0], [runs[0][0]]
    for a, b in zip(runs[:-1], runs[1:]):
        x = a[2]
        t0, t1 = (x - taper, x) if a[0] > b[0] else (x, x + taper)
        t0, t1 = max(t0, ks[-1]), min(t1, L)
        ks += [t0, t1]; kw += [a[0], b[0]]
    ks.append(L); kw.append(runs[-1][0])
    return np.array(ks), np.array(kw)


# ---------------------------------------------------------------- graded profile
def grade_trail_profile(points, max_grade=.30, max_change=.018, end_slopes=(None, None)):
    """Trail heights (column 2) re-fitted to the terrain profile they hold: least total height change (L1) such
    that the grade stays within max_grade and changes by at most max_change per metre (no sudden crests or dips),
    both end heights kept exact (junction seams) and, where given, the slope at each end (the junction plane's
    slope, so the grade runs on through the junction piece). The ground is then carved to this profile.

    Short connectors whose ends demand more use that average grade; if still infeasible, the change limit is
    relaxed, then the end slopes dropped, then limit_trail_profile used (stays in the audit)."""
    from scipy.optimize import linprog
    from scipy import sparse
    p = np.asarray(points)
    n = len(p)
    if n < 3:
        return
    ds = np.maximum(np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1), 1e-3)
    s = np.r_[0, np.cumsum(ds)]
    t = p[:, 2].astype(float).copy()
    G = max(max_grade, abs(t[-1] - t[0]) / s[-1] + 1e-6)
    I = sparse.identity(n, format='csr')
    D1 = sparse.diags([-1 / ds, 1 / ds], [0, 1], shape=(n - 1, n), format='csr')          # slope per segment
    D2 = (D1[1:] - D1[:-1]).tocsr()                                                    # slope change per vertex
    span = (ds[1:] + ds[:-1]) / 2
    wt = np.r_[ds[0] / 2, span, ds[-1] / 2]
    Z1, Z2 = sparse.csr_matrix((n - 1, n)), sparse.csr_matrix((n - 2, n))
    c = np.r_[np.zeros(n), wt]
    for kappa, ends in ((max_change, end_slopes), (2 * max_change, end_slopes), (2 * max_change, (None, None))):
        A = sparse.vstack([sparse.hstack([I, -I]), sparse.hstack([-I, -I]), sparse.hstack([D1, Z1]),
                           sparse.hstack([-D1, Z1]), sparse.hstack([D2, Z2]), sparse.hstack([-D2, Z2])]).tocsr()
        b = np.r_[t, -t, np.full(n - 1, G), np.full(n - 1, G), kappa * span, kappa * span]
        Ae, be = [], []
        for k in (0, n - 1):
            row = np.zeros(2 * n); row[k] = 1; Ae.append(row); be.append(t[k])
        for k, g in zip((0, n - 2), ends):
            if g is None or abs(g) > G: continue
            Ae.append(np.r_[D1[k].toarray()[0], np.zeros(n)]); be.append(g)
        r = linprog(c, A_ub=A, b_ub=b, A_eq=np.array(Ae), b_eq=np.array(be),
                    bounds=[(None, None)] * n + [(0, None)] * n, method='highs')
        if r.status == 0:
            y = r.x[:n]
            y[0], y[-1] = t[0], t[-1]
            p[:, 2] = y
            return
    limit_trail_profile(p, G)
