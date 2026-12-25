"""Small seam fixtures. Run with python tools/expansion_roads_test.py."""
import copy
import json
from pathlib import Path
import unittest

import numpy as np

from expansion_band import close_ends, contacts, join_tips, settle
from expansion_corners import hold, reach
from expansion_lanes import project
from expansion_roads import ends, fit, grazing, without_scraps

# Pieces of the real surveys around six places on the 1,740-square map.
CASES = json.loads(Path(__file__).with_name('expansion_roads_cases.json').read_bytes())


def road(points, y=10, slope=0, **extra):
    return dict(kind='asphalt', cls='service', w=6, pts=points,
                yc=[[y, slope] for _ in points], **extra)


def tile(paths, phys, tx=0):
    return dict(tx=tx, tz=0, paths=paths, physPaths=phys, junctions=[], physJunctions=[])


def line(lo, hi):
    return [[x, 0] for x in range(lo, hi+1)]


class Cuts(unittest.TestCase):
    def join(self, new, shipped):
        original = copy.deepcopy(shipped)
        self.notes, self.caps = [], []
        owner = without_scraps(new, shipped, 0, 1, 0, self.notes)
        fit(new, owner, 0, 1, 0, [], self.notes, self.caps)
        grazing(new, owner, 0, 1, 0, self.notes, self.caps)
        contacts(new, owner, 0, 1, 0, self.caps)
        self.assertEqual(original, shipped)
        for t in (new, owner):
            self.assertTrue(all(len(r['pts']) == len(r['yc']) for r in t['paths']+t['physPaths']))
        self.assertEqual(sorted(p['pts'][i] for p, i in ends(new, 0, 0)),
                         sorted(p['pts'][i] for p, i in ends(owner, 0, 0)))

    def test_short_approach(self):
        new = tile([road(line(0, 3), 7)], [road(line(-6, 3), 7)])
        self.join(new, tile([road(line(-15, 0))], [road(line(-15, 3))]))
        self.assertEqual(new['paths'], [road(line(0, 3))])
        self.assertEqual(new['physPaths'], [road(line(-6, 3))])

    def test_short_clipped_return(self):
        bend = [[-6, 0], [-4, 0], [-2, 0], [0, 0], [1, 1], [1, 3], [0, 4], [-2, 4], [-4, 4], [-6, 4]]
        new = tile([road(bend[3:7], 8)], [road(bend, 8)])
        self.join(new, tile([road(bend[:4]), road(bend[6:])], [road(bend)]))
        self.assertEqual(new['paths'], [road(bend[3:7])])

    def test_missing_return(self):
        bend = [[-6, 0], [-3, 0], [-1, 0], [0, 0], [1, 1], [0, 2], [-1, 3], [0, 4], [2, 5], [4, 6], [6, 7]]
        new = tile([road([[0, 0], [2, 1], [3, 3], [4, 5], [6, 7], [8, 9]], 8)],
                   [road([[-6, 0], [-3, 0], [0, 0], [2, 1], [3, 3], [4, 5], [6, 7], [8, 9]], 8)])
        self.join(new, tile([road(bend[:4]), road(bend[5:8])], [road(bend)]))
        self.assertEqual(len(new['paths']), 2)
        self.assertFalse(self.caps)

    def test_parallel_and_short_grazes(self):
        for pts in ([[2, 0], [2, 2]], [[1, i] for i in range(90)]):
            new = tile([road(pts, 7)], [road(pts, 7)])
            self.join(new, tile([], [road(pts)]))
            self.assertEqual(new['paths'], [road(pts)])
            self.assertEqual(new['physPaths'], [road(pts)])

    def test_short_disconnected_fold_and_graze(self):
        for pts in ([[6, 0], [4, 1], [2, 2], [0, 4], [0, 6], [2, 7], [4, 8], [6, 9]],
                    [[6, 0], [4, 1], [2, 2], [4, 3], [6, 4]],
                    [[6, 0], [2, 1], [0, 2], [-1, 3], [0, 4], [2, 5], [6, 6]]):
            new = tile([], [])
            fixed = [pt for pt in pts if pt[0] <= 0]
            clips = [road(fixed)] if fixed else []
            self.join(new, tile(clips, [road(pts)]))
            self.assertEqual(new, tile([], []))
            self.assertEqual(self.caps, [])
            self.assertEqual(self.notes, [['omitted scrap', 'service', pts[0], pts[-1], 0, [0] if clips else []]])

    def test_keep_connected_and_long_fragments(self):
        pts = [[6, 0], [4, 1], [2, 2], [4, 3], [6, 4]]
        owner = tile([], [road(pts)])
        # Contact in the middle of a segment of another class, or via a fan.
        arm = dict(road([[9, -10], [9, 10]]), cls='track')
        fan = dict(c=[9, 0, 10], ring=[[6, -3, 10, 0], [6, 3, 10, 1], [12, 0, 10, 1]])
        for new in (tile([arm], [arm]), dict(tile([], []), physJunctions=[fan])):
            self.assertIs(without_scraps(new, owner, 0, 1, 0, []), owner)
        for pts in ([[6, 0], [4, 1], [2, 2], [0, 4], [0, 46], [2, 47], [4, 48], [6, 49]],
                    [[6, 0], [4, 1], [2, 2], [4, 43], [6, 44]]):
            new = tile([], [])
            self.join(new, tile([road(pts[3:5])] if len(pts) == 8 else [], [road(pts)]))
            self.assertEqual(self.notes[0][0], 'road end')
            self.assertEqual(len(self.caps), 2)
            h = np.zeros((517, 517))
            settle(h, (0, 0), self.caps)
            close_ends(h, (0, 0), new, self.caps)
            self.assertEqual(h[258, 260], 10)
            self.assertEqual(h[0, 0], 0)

    def test_retired_arm_does_not_reinstate_old_junction(self):
        stub = road([[6, 0], [4, 1], [2, 2], [4, 3], [6, 4]])
        owner = tile([], [stub])
        new = tile([], [])
        owner['physJunctions'] = [dict(c=[9, 0, 10], ring=[[6, -3, 10, 0], [6, 3, 10, 1], [12, 0, 10, 1]])]
        current = dict(c=[9, 0, 17], ring=[[8, -1, 17, 1], [8, 1, 17, 1], [11, 0, 17, 1]])
        new['physJunctions'] = [copy.deepcopy(current)]
        self.join(new, owner)
        self.assertEqual(new['physJunctions'], [current])

    def test_reversed_crossfall(self):
        new = tile([road(line(0, 80)[::-1], 9)], [road(line(-6, 80)[::-1], 9)])
        self.join(new, tile([road(line(-50, 0), slope=.05)], [road(line(-50, 6), slope=.05)]))
        self.assertEqual(new['paths'][0]['yc'][-1], [10, -.05])
        self.assertEqual(new['physPaths'][0]['yc'][-1], [10, -.05])

    def test_remote_and_active_taper(self):
        for start in (0, 100):
            width = [[1, start, start+20, 0, 4]]
            new = tile([road(line(0, 140), 9, widen=width)], [road(line(-6, 140), 9)])
            other = tile([road(line(-20, 0))], [road(line(-20, 6))])
            if start:
                self.join(new, other)
                self.assertEqual(new['paths'][0]['widen'], width)
            else:
                with self.assertRaisesRegex(ValueError, 'Active taper'):
                    self.join(new, other)

    def test_fan_crosses_without_centre(self):
        new, other = tile([], []), tile([], [])
        for t, h in ((new, 8), (other, 9)):
            t['physJunctions'] = [dict(c=[1, 0, h], ring=[[-1, 0, h, 1], [3, 2, h, 1], [3, -2, h, 1]])]
        self.join(new, other)
        self.assertEqual(new['physJunctions'], other['physJunctions'])

    def test_short_strip_to_fan(self):
        # A strip may end at a junction just inside the owner's margin.
        # The outgoing arm has a different grade in the two surveys.
        outgoing = [[8, 0], [10, 0], [12, 0]]
        new = tile([road(line(0, 5), 8), road(outgoing, 8)],
                   [road(line(-6, 5), 8), road(outgoing, 8)])
        other = tile([road(line(-15, 0))], [road(line(-15, 5))])
        for t, h in ((new, 8), (other, 10)):
            fan = dict(c=[6, 0, h], ring=[[5, -3, h, 0], [5, 3, h, 1],
                                         [8, 3, h-.12, 0], [8, -3, h+.12, 1]])
            t['physJunctions'] = [fan]
            if t is new:
                t['junctions'] = [copy.deepcopy(fan)]
        self.join(new, other)
        self.assertEqual(new['junctions'], other['physJunctions'])
        for name in ('paths', 'physPaths'):
            arm = next(p for p in new[name] if p['pts'] == outgoing)
            self.assertEqual(arm['yc'][0], [10, .04])
            self.assertEqual(arm['yc'][-1], [8, 0])

    def test_padded_corner(self):
        # A third tile owns the visible strip. Neither core has an end
        # here, but the outside edge is within reach of both tiles.
        pts = [[-2, 1002], [0, 1002], [2, 1002]]
        new = tile([], [road(pts, 7)])
        owner = tile([], [road(pts)])
        self.join(new, owner)
        self.assertEqual(new['physPaths'], owner['physPaths'])
        self.assertEqual(new['paths'], [])

    def test_same_deck_needs_no_rewrite(self):
        pts = [[1, 0], [2, 2], [3, 4]]
        deck = road(pts, bridge=True)
        new = tile([deck.copy()], [deck.copy()])
        before = copy.deepcopy(new)
        self.join(new, tile([], [deck]))
        self.assertEqual(new, before)

    def test_zero_normal_at_shipped_clip(self):
        owner = tile([road([[-1, -1], [0, 0], [0, 0]])], [])
        new = tile([road([[0, 0], [1, 0]])], [])
        join_tips(new, owner, 0, 0)
        fan, = new['junctions']
        self.assertEqual(fan['c'], [0, 0, 10])
        self.assertEqual(fan['ring'][1][:3], [0, 3, 10])
        self.assertAlmostEqual(fan['ring'][2][0], -3/np.sqrt(2))
        self.assertFalse(new['physJunctions'])
        self.assertFalse(owner['junctions'])

    def test_graze_past_the_end_of_the_tile(self):
        # The old padding runs on past z = 1000, where the drawn road is cut for the next tile.
        x = lambda z: 5-1.5*np.sin((z-960)/52*np.pi)
        pts = lambda lo, hi, off=0: [[float(x(z))+off, float(z)] for z in range(lo, hi+1)]
        new = tile([road(pts(900, 1000), 8)], [road(pts(900, 1012), 8)])
        self.join(new, tile([], [road(pts(960, 1012, .5), 9)]))
        for name in ('paths', 'physPaths'):
            p, = new[name]
            at = {q[1]: (q[0], c[0]) for q, c in zip(p['pts'], p['yc'])}
            self.assertAlmostEqual(at[985][0], x(985)+.5, places=2)
            self.assertAlmostEqual(at[985][1], 9, places=2)
            self.assertAlmostEqual(at[900][1], 8, places=1)
        self.assertEqual(max(q[1] for q in new['paths'][0]['pts']), 1000)

    def real(self, name, change=None):
        c = copy.deepcopy(CASES[name])
        new, shipped, axis, step, cut = (c[k] for k in ('new', 'owner', 'axis', 'step', 'cut'))
        if change:
            change(new, shipped)
        before = copy.deepcopy((new, shipped))
        self.notes, self.caps = [], []
        owner = without_scraps(new, shipped, axis, step, cut, self.notes)
        fit(new, owner, axis, step, cut, [], self.notes, self.caps)
        grazing(new, owner, axis, step, cut, self.notes, self.caps)
        contacts(new, owner, axis, step, cut, self.caps)
        self.assertEqual(before[1], shipped)
        self.assertEqual(self.caps, [])
        at = lambda t: sorted((p['pts'][i], p['yc'][i][0]) for p, i in ends(t, axis, cut))
        self.assertEqual(at(new), at(owner))
        # No jump in the course, and no sudden change of grade.
        for p in new['paths']+new['physPaths']:
            gap = np.linalg.norm(np.diff(p['pts'], axis=0), axis=1)
            self.assertLess(gap.max(), 4.1)
            y, far = np.array(p['yc'])[:, 0], gap > .5
            grade = (np.diff(y)/np.maximum(gap, .01))[far]
            self.assertLess(abs(np.diff(grade)).max(), .06)
        return before[0], new, shipped

    def surface(self, t, x, z, cls):
        p = min((p for p in t['physPaths'] if p['cls'] == cls),
                key=lambda p: np.linalg.norm(np.array(p['pts'])-[x, z], axis=1).min())
        a = np.column_stack((p['pts'], p['yc']))
        return project(a, np.array([[x, z]]))[0][0]

    def test_real_graze_in_opposite_order(self):
        old, new, owner = self.real('graze stored the other way round')
        self.assertAlmostEqual(self.surface(new, 37003, 21660.38, 'residential'), 69.314, places=2)
        a, b = [np.subtract(t['paths'][0]['pts'][-1], t['paths'][0]['pts'][0]) for t in (old, new)]
        self.assertGreater(a @ b, 0)

        def slope(new, owner):
            for p in owner['physPaths']:
                p['yc'] = [[y, .02] for y, _ in p['yc']]
        _, new, _ = self.real('graze stored the other way round', slope)
        p = new['paths'][0]
        k = np.argmin(np.linalg.norm(np.array(p['pts'])-[37003, 21660.38], axis=1))
        self.assertEqual(p['yc'][k][1], -.02)

        def oneway(new, owner):
            for p in new['paths']+new['physPaths']+owner['physPaths']:
                p['oneway'] = True
        with self.assertRaisesRegex(ValueError, 'Unmatched grazing'):
            self.real('graze stored the other way round', oneway)

    def test_real_bend_in_opposite_order(self):
        _, new, _ = self.real('bend stored the other way round')
        self.assertAlmostEqual(self.surface(new, -15049.21, 25006.36, 'track'), 889.068, places=2)

        def oneway(new, owner):
            for p in new['paths']+new['physPaths']+owner['paths']+owner['physPaths']:
                p['oneway'] = True
        with self.assertRaisesRegex(ValueError, 'Cannot align'):
            self.real('bend stored the other way round', oneway)

    def test_real_double_vertex(self):
        _, new, owner = self.real('padding clip with a double vertex')
        self.assertAlmostEqual(self.surface(new, -9011.96, -37005.97, 'unclassified'), 243.864, places=2)
        # Nothing turns back at the edge of the margin.
        for p in new['physPaths']:
            d = np.diff(p['pts'], axis=0)
            self.assertGreater((d[1:]*d[:-1]).sum(axis=1).min(), -1e-9)

    def beside(self, new, first=0, last=100):
        main, ramp = [next(np.column_stack((p['pts'], p['yc'])) for p in new['physPaths'] if p['cls'] == c)
                      for c in ('motorway', 'motorway_link')]
        top = project(main, ramp)[0]
        return abs(ramp[:, 2]-top)[(ramp[:, 1] > first) & (ramp[:, 1] < last)].max()

    def test_real_lane_in_both(self):
        old, new, owner = self.real('lane in both surveys')
        self.assertEqual([p.get('widen') for p in new['paths']], [p.get('widen') for p in old['paths']])
        self.assertLess(self.beside(new, 0, 24592), .003)
        # The gore meets the owner's copy and both of its roads.
        for a, b in zip(new['physJunctions'], owner['physJunctions']):
            self.assertLess(abs(np.array(a['ring'])-b['ring']).max(), .005)
        self.assertEqual(new['junctions'], new['physJunctions'])

        def later(new, owner):
            for p in new['paths']+new['physPaths']:
                p['widen'] = [[s, lo+1, hi, a, b] for s, lo, hi, a, b in p['widen']] if 'widen' in p else None
                if not p['widen']:
                    del p['widen']
        with self.assertRaisesRegex(ValueError, 'Active taper'):
            self.real('lane in both surveys', later)

    def test_real_lane_in_new_only(self):
        old, new, _ = self.real('lane only in the new survey')
        self.assertTrue(any('widen' in p for p in old['paths']))
        self.assertFalse(any('widen' in p for p in new['paths']+new['physPaths']))
        self.assertLess(self.beside(new, 25000, 25120), .005)

        def no_ramp(new, owner):
            owner['paths'] = [p for p in owner['paths'] if '_link' not in p['cls']]
        with self.assertRaisesRegex(ValueError, 'Active taper'):
            self.real('lane only in the new survey', no_ramp)

    def test_real_road_that_left_the_padding(self):
        old, new, owner = self.real('road that left the old padding')
        self.assertEqual([n[0] for n in self.notes], ['omitted scrap'])
        self.assertEqual(len(new['paths']), len(old['paths']))
        # It leads back to its course without a kink.
        for p in new['paths']+new['physPaths']:
            d = np.diff(p['pts'], axis=0)
            d = d[np.linalg.norm(d, axis=1) > .5]
            self.assertLess(abs(np.diff(np.unwrap(np.arctan2(*d.T)))).max(), .15)

        def onward(new, owner):
            # A real road at the far end of the dip.
            pts = [[13155.75-i, -39013-2*i] for i in range(20)]
            new['physPaths'].append(dict(new['physPaths'][0], pts=pts, yc=[[107, 0]]*20))
        with self.assertRaises(ValueError):
            self.real('road that left the old padding', onward)

    def test_real_road_over_a_corner(self):
        c = copy.deepcopy(CASES['padding over the corner of four squares'])
        new, owner = c['new'], c['owner']
        before = copy.deepcopy((new, owner))
        _, notes = hold(new, [(owner, 1, -1, -33000)])
        self.assertEqual(len(notes), 1)
        self.assertEqual(before[1], owner)
        # It stood 2.8 m below the finished map's strip.
        a = np.array(new['physPaths'][0]['pts'])
        y = np.array(new['physPaths'][0]['yc'])[:, 0]
        theirs = np.vstack([np.column_stack((p['pts'], p['yc'])) for p in owner['physPaths']])
        near = (a[:, 1] > -33006) & (np.linalg.norm(a-[-19000, -33000], axis=1) < 12)
        gap = [y[i]-theirs[np.linalg.norm(theirs[:, :2]-a[i], axis=1).argmin(), 2] for i in np.flatnonzero(near)]
        self.assertLess(np.abs(gap).max(), .16)       # their samples lie up to 1 m further on
        far = np.linalg.norm(np.diff(a, axis=0), axis=1)
        self.assertLess(abs(np.diff((np.diff(y)/np.maximum(far, .01))[far > .5])).max(), .06)
        # The drawing keeps its place on the cut and follows the padded strip.
        self.assertEqual(new['paths'][0]['pts'][0][0], -19000)
        # A second look finds nothing to do.
        again = copy.deepcopy(new)
        self.assertEqual(hold(again, [(owner, 1, -1, -33000)]), ([], []))
        self.assertEqual(again, new)

    def test_corner_between_two_neighbours(self):
        course = [[x-1000, 995] for x in range(-6, 201, 2)]
        def wide(points, y=10):
            return dict(road(points, y), w=18)
        # The west side agrees already, the south one is 0.5 m higher.
        new = tile([wide(course[3:])], [wide(course)])
        west = tile([wide(course[:4])], [wide(course[:8])], -1)
        south = dict(tile([], [wide(course[20:30], 10.5)]), tz=1)
        moved, notes = hold(new, [(south, 1, -1, 1000), (west, 0, 1, -1000)])
        self.assertEqual(len(notes), 1)
        at = {q[0]+1000: c[0] for q, c in zip(new['paths'][0]['pts'], new['paths'][0]['yc'])}
        self.assertEqual([at[0], at[8], at[34], at[50], at[200]], [10, 10, 10.5, 10.5, 10])
        self.assertTrue(10 < at[20] < 10.5)

    def test_reach_sees_a_ramp_beside_a_corner_across_the_line(self):
        # (47000, -28870): the ramp is cut off 6.5 m past the line, 12 m short of the crossing it runs along.
        ring = [[46980.26, -28864.5], [46992.66, -28876.14], [47008.37, -28859.38], [46996.05, -28847.66]]
        cross = dict(c=[46999.45, -28856.42, 62], ring=[[*p, 62, 0] for p in ring])
        street = dict(road([[46979.11, -28878.18], [46986.46, -28870.32]]), w=17, sidewalk='both')
        whole = [[46998.09, -28895.13], [47002.9, -28877.12], [47003.93, -28875.49], [47004.96, -28873.87],
                 [47006.0, -28872.25], [47007.04, -28870.64], [47010, -28866], [47013, -28861], [47030, -28830]]
        ramp = dict(road(whole, 62, .01), w=6.5)
        clipped = dict(ramp, pts=whole[:5]+[[47006.5, -28871.48]], yc=ramp['yc'][:6])
        new = dict(tile([], [street, clipped]), tx=23, tz=-14, physJunctions=[cross])
        other = dict(tile([], [copy.deepcopy(ramp)]), tx=24, tz=-14)
        backwards = dict(ramp, pts=whole[::-1], yc=[[62, -.01]]*len(whole))
        turned, plain = copy.deepcopy(new), copy.deepcopy(new)
        self.assertEqual(len(reach(new, [other])), 1)
        self.assertEqual(new['physPaths'][1]['pts'], whole[:-1])      # one sample past the crossing
        self.assertEqual(new['physPaths'][0], street)
        self.assertEqual(reach(new, [other]), [])
        # Stored the other way round it gives the same strip.
        reach(turned, [dict(other, physPaths=[backwards])])
        self.assertEqual(turned['physPaths'], new['physPaths'])
        # Without sidewalks nothing depends on it.
        del plain['physPaths'][0]['sidewalk']
        self.assertEqual(reach(plain, [other]), [])

    def test_wrong_class_and_ambiguous_graze(self):
        with self.assertRaisesRegex(ValueError, 'Incompatible'):
            r = road(line(-20, 0))
            r['w'] = 12
            self.join(tile([road(line(0, 20))], []), tile([r], []))
        stub = road([[1, 0], [1, 1]])
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            self.join(tile([], [stub, stub]), tile([], [stub]))


if __name__ == '__main__':
    unittest.main()
