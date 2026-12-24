"""Small seam fixtures. Run with python tools/expansion_roads_test.py."""
import copy
import unittest

import numpy as np

from expansion_band import close_ends, contacts, join_tips, settle
from expansion_roads import ends, fit, grazing, without_scraps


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
