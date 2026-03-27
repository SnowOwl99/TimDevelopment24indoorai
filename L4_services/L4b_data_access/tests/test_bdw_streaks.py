"""
Unit tests for BDW 80+ streak computation and KPI edge cases.

Run with:  pytest L4_services/L4b_data_access/tests/test_bdw_streaks.py -v
"""
import pytest
from app.api.appdb_bdw import compute_80_streaks


class TestCompute80Streaks:
    """Verify current_streak and max_streak logic for all documented edge cases."""

    def test_empty_list(self):
        assert compute_80_streaks([]) == (0, 0)

    def test_all_above_80(self):
        assert compute_80_streaks([90, 85, 80, 95]) == (4, 4)

    def test_all_below_80(self):
        assert compute_80_streaks([60, 70, 50]) == (0, 0)

    def test_current_streak_broken_early(self):
        # Latest audit is below 80 → current streak = 0
        assert compute_80_streaks([75, 90, 85, 80]) == (0, 3)

    def test_exactly_80_counts(self):
        assert compute_80_streaks([80, 80, 80, 80]) == (4, 4)

    def test_exactly_4_streak_keurmerk(self):
        scores = [85, 90, 80, 82, 70, 60]
        current, max_run = compute_80_streaks(scores)
        assert current == 4
        assert max_run == 4
        assert current >= 4  # keurmerk eligible

    def test_null_score_breaks_current_streak(self):
        # None at position 2 breaks current streak at 2
        assert compute_80_streaks([90, 85, None, 80, 90]) == (2, 2)

    def test_null_at_start_breaks_immediately(self):
        assert compute_80_streaks([None, 90, 85, 80]) == (0, 3)

    def test_single_audit_above(self):
        assert compute_80_streaks([85]) == (1, 1)

    def test_single_audit_below(self):
        assert compute_80_streaks([70]) == (0, 0)

    def test_single_audit_null(self):
        assert compute_80_streaks([None]) == (0, 0)

    def test_max_streak_in_middle(self):
        # Max streak of 5 is in the middle, current streak is 2
        scores = [82, 90, 60, 80, 81, 82, 83, 84, 50]
        current, max_run = compute_80_streaks(scores)
        assert current == 2
        assert max_run == 5

    def test_ties_at_80_boundary(self):
        # 79 is below threshold, 80 is at threshold
        assert compute_80_streaks([80, 79, 80]) == (1, 1)

    def test_alternating_pass_fail(self):
        scores = [90, 70, 90, 70, 90]
        current, max_run = compute_80_streaks(scores)
        assert current == 1
        assert max_run == 1

    def test_long_current_streak_with_old_break(self):
        # 10 consecutive 80+ followed by a break, then more 80+
        scores = [85] * 10 + [60] + [85] * 3
        current, max_run = compute_80_streaks(scores)
        assert current == 10
        assert max_run == 10

    def test_custom_threshold(self):
        scores = [75, 72, 60, 80]
        current, max_run = compute_80_streaks(scores, threshold=70)
        assert current == 2
        assert max_run == 2

    def test_null_in_middle_of_long_streak(self):
        scores = [85, 90, 82, None, 88, 91, 80]
        current, max_run = compute_80_streaks(scores)
        assert current == 3
        assert max_run == 3

    def test_all_null_scores(self):
        assert compute_80_streaks([None, None, None]) == (0, 0)

    def test_keurmerk_boundary_3_is_not_eligible(self):
        scores = [80, 80, 80, 70, 90]
        current, _ = compute_80_streaks(scores)
        assert current == 3
        assert current < 4  # NOT keurmerk eligible

    def test_keurmerk_boundary_4_is_eligible(self):
        scores = [80, 80, 80, 80, 70, 90]
        current, _ = compute_80_streaks(scores)
        assert current == 4
        assert current >= 4  # keurmerk eligible
