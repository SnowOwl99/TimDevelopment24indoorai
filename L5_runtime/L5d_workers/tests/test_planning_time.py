"""
Test planning time parsing and transform: overnight end (32:00:00 -> 08:00:00 + 1 day).
Run from L5d_workers: python tests/test_planning_time.py
"""

import sys
from pathlib import Path

# Add project root (L5d_workers) so worker package is importable
_root = Path(__file__).resolve().parent.parent
if str(_root) not in sys.path:
    sys.path.insert(0, str(_root))

from worker.jobs.workforce.planning import _parse_planning_time, PlanningSyncJob


def test_parse_planning_time():
    """Test _parse_planning_time: mod 24 for time, extra_days = HH // 24."""
    # Normal times
    assert _parse_planning_time("09:00:00") == ("09:00:00", 0)
    assert _parse_planning_time("17:00:00") == ("17:00:00", 0)
    assert _parse_planning_time("11:00:00") == ("11:00:00", 0)
    # Overnight: 32:00 -> 08:00, 1 day
    assert _parse_planning_time("32:00:00") == ("08:00:00", 1)
    # 47:30 -> 23:30, 1 day
    assert _parse_planning_time("47:30:00") == ("23:30:00", 1)
    # 24:00 -> 00:00, 1 day
    assert _parse_planning_time("24:00:00") == ("00:00:00", 1)
    # None / empty
    assert _parse_planning_time(None) == (None, 0)
    assert _parse_planning_time("") == (None, 0)
    # Full datetime string: take time part, no extra days
    assert _parse_planning_time("2026-02-28 11:00:00") == ("11:00:00", 0)
    print("[OK] _parse_planning_time: all cases passed")


def test_transform_record_overnight():
    """Test transform_record with overnight end (32:00:00)."""
    job = PlanningSyncJob("http://localhost:8002")
    record = {
        "office_id": "9",
        "card_id": "299",
        "planning_department_id": "17",
        "planning_team_id": "59",
        "planning_date": "2026-02-28",
        "planning_start": "11:00:00",
        "planning_end": "32:00:00",
        "planning_hours": "20.5",
        "planning_costs": "503.89",
    }
    out = job.transform_record(record)
    assert out is not None and out != {}
    assert out["start_time"] == "11:00:00"
    assert out["end_time"] == "08:00:00", f"expected end_time 08:00:00, got {out.get('end_time')}"
    assert out["start_datetime"] == "2026-02-28 11:00:00"
    assert out["end_datetime"] == "2026-03-01 08:00:00", f"expected end_datetime 2026-03-01 08:00:00, got {out.get('end_datetime')}"
    assert out["date"] == "2026-02-28"
    print("[OK] transform_record overnight: end_time=08:00:00, end_datetime=2026-03-01 08:00:00")


def test_transform_record_normal():
    """Test transform_record with same-day shift."""
    job = PlanningSyncJob("http://localhost:8002")
    record = {
        "office_id": "22",
        "card_id": "413",
        "planning_date": "2026-01-29",
        "planning_start": "09:00:00",
        "planning_end": "17:00:00",
        "planning_hours": "8",
    }
    out = job.transform_record(record)
    assert out["start_time"] == "09:00:00"
    assert out["end_time"] == "17:00:00"
    assert out["start_datetime"] == "2026-01-29 09:00:00"
    assert out["end_datetime"] == "2026-01-29 17:00:00"
    print("[OK] transform_record normal: same-day times and datetimes correct")


def main():
    print("Testing planning time logic (mod 24 + extra days)...")
    print()
    test_parse_planning_time()
    test_transform_record_overnight()
    test_transform_record_normal()
    print()
    print("All tests passed.")


if __name__ == "__main__":
    main()
