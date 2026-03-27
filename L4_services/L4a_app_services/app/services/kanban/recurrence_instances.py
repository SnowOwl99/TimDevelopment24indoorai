"""Generate recurrence occurrence dates for kanban tasks. Aligns with frontend recurrence.ts rule shape."""
from datetime import date, timedelta
from typing import Any, List, Optional

# Weekday 0=Monday .. 6=Sunday (ISO)
WEEKDAY_CODES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]


def _parse_rule(rule_json: Optional[str]) -> Optional[dict]:
    if not rule_json or not rule_json.strip():
        return None
    try:
        import json
        data = json.loads(rule_json)
        return data if isinstance(data, dict) and data.get("frequency") else None
    except Exception:
        return None


def _last_day_of_month(y: int, m: int) -> int:
    if m == 12:
        return 31
    return (date(y, m + 1, 1) - timedelta(days=1)).day


def _occurrence_dates_in_month(
    rule: dict,
    start: date,
    year: int,
    month: int,
    until: Optional[date],
) -> List[date]:
    """Return occurrence dates in the given calendar month (year, month)."""
    out: List[date] = []
    freq = (rule.get("frequency") or "").upper()
    interval = max(1, int(rule.get("interval") or 1))
    end_cond = rule.get("end_condition") or {}
    until_date = None
    if end_cond.get("type") == "until_date" and end_cond.get("until_date"):
        try:
            until_date = date.fromisoformat(end_cond["until_date"].split("T")[0][:10])
        except Exception:
            pass
    if until is not None and until_date is not None and until_date < until:
        until = until_date
    elif until_date is not None:
        until = until_date

    first_of_month = date(year, month, 1)
    last_day = _last_day_of_month(year, month)
    last_of_month = date(year, month, last_day)

    def add_if_valid(d: date) -> None:
        if d < first_of_month or d > last_of_month:
            return
        if d < start:
            return
        if until and d > until:
            return
        if d not in out:
            out.append(d)

    if freq == "DAILY":
        current = max(start, first_of_month)
        while current <= last_of_month:
            add_if_valid(current)
            current += timedelta(days=interval)
    elif freq == "WEEKLY":
        by_day = rule.get("anchor") or {}
        days = by_day.get("by_day") if isinstance(by_day, dict) else None
        if not days:
            days = [WEEKDAY_CODES[start.weekday()]]
        for day in range(1, last_day + 1):
            d = date(year, month, day)
            wd = (d.weekday() + 1) % 7  # ISO: Mon=0
            code = WEEKDAY_CODES[wd] if wd < len(WEEKDAY_CODES) else "SU"
            if code in days:
                add_if_valid(d)
    elif freq == "MONTHLY":
        anchor = rule.get("anchor") or "DAY_OF_MONTH"
        day = 1
        if anchor == "DAY_OF_MONTH":
            day = min(rule.get("day_of_month") or start.day, last_day)
        elif anchor == "END_OF_MONTH":
            day = last_day
        else:
            day = min(start.day, last_day)
        add_if_valid(date(year, month, day))
    elif freq == "YEARLY":
        if start.month != month:
            return []
        day = min(start.day, last_day)
        add_if_valid(date(year, month, day))
    else:
        day = min(start.day, last_day)
        add_if_valid(date(year, month, day))
    return sorted(out)


def get_occurrence_dates_for_range(
    recurrence_rule_json: Optional[str],
    start_date: date,
    months_ahead: int = 24,
    end_condition_until: Optional[date] = None,
) -> List[date]:
    """
    Yield all occurrence dates from start_date for the next months_ahead months.
    Used to generate instance rows for a recurring template task.
    """
    rule = _parse_rule(recurrence_rule_json)
    if not rule:
        return []
    until = end_condition_until
    if rule.get("end_condition", {}).get("type") == "until_date" and rule["end_condition"].get("until_date"):
        try:
            u = date.fromisoformat(rule["end_condition"]["until_date"].split("T")[0][:10])
            until = u if until is None else min(until, u)
        except Exception:
            pass
    result: List[date] = []
    y, m = start_date.year, start_date.month
    for _ in range(months_ahead + 1):
        for d in _occurrence_dates_in_month(rule, start_date, y, m, until):
            if d >= start_date and d not in result:
                result.append(d)
        m += 1
        if m > 12:
            m = 1
            y += 1
    return sorted(result)


def get_existing_occurrence_dates(existing_dates: List[date]) -> set:
    """Return set of occurrence dates that already have instance rows (to avoid duplicates)."""
    return set(existing_dates)
