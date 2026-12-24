"""Expansion ownership, sparse world IDs, full uint16 capacity, and overflow."""
import unittest

import numpy as np
from check_expansion import PLAN
from expand_tiles import OLD, NEW, WORLD, windows, RADIUS
from water_ids import local_water


class ExpansionTest(unittest.TestCase):
    def test_regions(self):
        owners = []
        for r, core, halo in windows(NEW):
            owners.extend(core)
            self.assertTrue(set(core) <= set(halo))
            self.assertLessEqual(len(halo), 49)
            for x, z in core:
                expected = {(x+i, z+j) for i in (-1, 0, 1) for j in (-1, 0, 1)}
                self.assertTrue((expected & (OLD | NEW)) <= set(halo))
        self.assertEqual(sorted(owners), sorted(NEW))
        if PLAN:
            self.assertEqual((RADIUS, len(owners)), (PLAN['rim'], len(PLAN['new'])))
        else:
            self.assertEqual(RADIUS, WORLD['rim']['r']+10000)
            self.assertEqual(len([t for t in owners if t[0] <= -8]), 124)

    def test_water(self):
        ids = np.array([[0, 70234, 2], [2, 0, 12345678]])
        local, p, r = local_water(ids, {2: 4.5}, {70234: 1.5, 12345678: 1.4})
        self.assertEqual(local.dtype, np.dtype('<u2'))
        self.assertEqual(local.tolist(), [[0, 2, 1], [1, 0, 3]])
        self.assertEqual(p, {1: 4.5})
        self.assertEqual(r, {2: 1.5, 3: 1.4})
        self.assertRaises(KeyError, local_water, ids, {}, {})
        self.assertRaises(OverflowError, local_water, np.arange(65537), {}, {})
        full, _, levels = local_water(np.arange(1, 65536), {}, dict.fromkeys(range(1, 65536), 1.5))
        self.assertEqual(full.max(), 65535)
        self.assertEqual(len(levels), 65535)


if __name__ == '__main__':
    unittest.main()
