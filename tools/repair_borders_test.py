"""The helpers of repair_borders.py on small fixtures. The repair itself: walk_border_test.mjs on the repaired map."""
import unittest

import numpy as np

from repair_borders import M, N, Map, bed, ease, foot


class Repair(unittest.TestCase):
    def test_ease_has_no_kink(self):
        f = ease([10, 5, .1], [50, 3, -.2])
        self.assertAlmostEqual(f(10), 5)
        self.assertAlmostEqual(f(50), 3)
        self.assertAlmostEqual((f(10.001)-f(10))/.001, .1, 3)
        self.assertAlmostEqual((f(50)-f(49.999))/.001, -.2, 3)

    def test_foot(self):
        s, off, y = foot(np.array([[0, 0, 1], [10, 0, 2], [10, 10, 4]], float), np.array([12, 5]))
        self.assertEqual((s, off, y), (15, 2, 3))

    def test_ground_moves_in_every_square_and_only_down(self):
        world = Map('.')
        world.land = {'0_0': np.full((N, N), 10, '<f4'), '1_0': np.full((N, N), 10, '<f4')}
        world.land['0_0'][:, M+501:] = 12       # an old margin that does not match the neighbour
        line = np.array([[960, 0, 9], [1040, 0, 9]], float)
        world.set_ground(['0_0', '1_0'], bed(world, ['0_0', '1_0'], line, 12, {}))
        a, b = world.land['0_0'], world.land['1_0']
        self.assertTrue((a[:, M+500] == b[:, M]).all())
        self.assertAlmostEqual(float(b[M+250, M]), 8.9, 5)
        self.assertAlmostEqual(float(a[M+250, M+501]), 10.9, 5)     # moves along, keeps its difference
        far = np.abs(np.arange(N)-M-250)*4 > 11.7+10
        self.assertTrue((b[far] == 10).all() and b.max() == 10)
        before = a.copy(), b.copy()
        world.set_ground(['0_0', '1_0'], bed(world, ['0_0', '1_0'], line, 12, {}))
        self.assertTrue((a == before[0]).all() and (b == before[1]).all())


if __name__ == '__main__':
    unittest.main()
