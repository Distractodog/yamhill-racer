import unittest
import numpy as np
from campus_trails import trace_skeleton, smooth_trail, limit_trail_profile, width_targets, plan_widths, grade_trail_profile


class Trails(unittest.TestCase):
    def test_corner_is_one_path(self):
        mask = np.zeros((12, 12), bool)
        mask[2:8, 3] = True
        mask[7, 3:10] = True
        paths = trace_skeleton(mask, 1)
        self.assertEqual(len(paths), 1)
        self.assertEqual(set([paths[0][0], paths[0][-1]]), {(2, 3), (7, 9)})

    def test_t_junction(self):
        mask = np.zeros((12, 12), bool)
        mask[2:10, 5] = True
        mask[5, 5:10] = True
        paths = trace_skeleton(mask, 1)
        self.assertEqual(len(paths), 3)

    def test_closed_loop_survives(self):
        p = np.array([[0, 0], [30, 0], [30, 30], [0, 30], [0, 0]])
        q = smooth_trail(p)
        np.testing.assert_allclose(q[0], q[-1])
        self.assertGreater(np.linalg.norm(np.diff(q, axis=0), axis=1).sum(), 100)

    def test_endpoints_and_bounded_jitter(self):
        p = np.column_stack([np.arange(60), np.arange(60) % 2])
        q = smooth_trail(p)
        np.testing.assert_allclose(q[[0, -1]], p[[0, -1]])
        self.assertTrue(np.isfinite(q).all())
        self.assertLess(np.max(np.abs(np.diff(q[8:-8, 1]))), .1)

    def test_profile_spike_keeps_junctions(self):
        p = np.column_stack([np.arange(21), np.zeros(21), np.zeros(21), np.zeros(21)])
        p[10, 2] = 8
        p[-1, 2] = 2
        limit_trail_profile(p)
        np.testing.assert_allclose(p[[0, -1], 2], [0, 2])
        self.assertLessEqual(np.max(np.abs(np.diff(p[:, 2]))), .55 + 1e-8)

    def test_steep_short_connector_keeps_endpoints(self):
        p = np.array([[0., 0, 0], [1, 0, 5], [2, 0, 2]])
        limit_trail_profile(p)
        np.testing.assert_allclose(p[:, 2], [0, 1, 2], atol=1e-8)

    def test_width_classes(self):
        w = width_targets([30, 5, 0, 0, 30], [0, .1, .6, .95, 0], [99, 99, 99, 99, 5])
        np.testing.assert_allclose(w, [12, 8, 6, 5, 6])

    def test_widths_taper_inside_wide_run(self):
        s = np.arange(0, 300, 2.)
        t = np.where(s < 100, 12., np.where(s < 110, 8., np.where(s < 200, 5., 12.)))
        ks, kw = plan_widths(s, t)
        w = np.interp(s, ks, kw)
        self.assertTrue(np.all(w[(s > 101) & (s < 199)] == 5))           # the short 8 m run joins the narrow one
        self.assertTrue(np.all(np.isin(kw, [5, 12])))
        for a, b, wa, wb in zip(ks[:-1], ks[1:], kw[:-1], kw[1:]):
            if wa != wb: self.assertGreaterEqual(b - a, 20)

    def test_graded_profile_limits_grade_and_change(self):
        n = 200; x = np.arange(n) * 2.
        y = np.where(x < 150, 0, (x - 150) * .4); y[60] += 6
        p = np.column_stack([x, np.zeros(n), y, np.zeros(n)])
        grade_trail_profile(p, .30, .018, (0.0, None))
        g = np.diff(p[:, 2]) / 2
        np.testing.assert_allclose(p[[0, -1], 2], y[[0, -1]])
        self.assertLessEqual(np.abs(g).max(), .30 + 1e-6)
        self.assertLessEqual(np.abs(np.diff(g)).max() / 2, .018 + 1e-6)
        self.assertLess(abs(g[0]), 1e-6)                                    # end slope kept


if __name__ == '__main__':
    unittest.main()
