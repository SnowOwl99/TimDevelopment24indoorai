"""
Aggregator analytics computation service.

Transforms raw/normalized revenue data from L4b into computed KPIs,
trends, period-over-period deltas, and cross-domain productivity metrics.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


def compute_revenue_kpis(daily_data: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Compute high-level revenue KPIs from daily-by-venue data.

    Returns total revenue, net revenue, average per venue, venue count,
    and day count.
    """
    if not daily_data:
        return {
            "total_revenue": 0.0,
            "total_net_revenue": 0.0,
            "avg_revenue_per_venue": 0.0,
            "avg_daily_revenue": 0.0,
            "venue_count": 0,
            "day_count": 0,
            "total_quantity": 0,
            "total_order_count": 0,
        }

    total_revenue = 0.0
    total_net_revenue = 0.0
    total_quantity = 0
    total_order_count = 0
    venues: set[str] = set()
    dates: set[str] = set()

    for row in daily_data:
        total_revenue += float(row.get("revenue", 0) or 0)
        total_net_revenue += float(row.get("net_revenue", 0) or 0)
        total_quantity += int(row.get("quantity", 0) or 0)
        total_order_count += int(row.get("order_count", 0) or 0)
        vc = row.get("venue_code") or row.get("aggregator_venue_code", "")
        if vc:
            venues.add(vc)
        d = row.get("date", "")
        if d:
            dates.add(d)

    venue_count = len(venues)
    day_count = len(dates)

    return {
        "total_revenue": round(total_revenue, 2),
        "total_net_revenue": round(total_net_revenue, 2),
        "avg_revenue_per_venue": round(total_revenue / venue_count, 2) if venue_count else 0.0,
        "avg_daily_revenue": round(total_revenue / day_count, 2) if day_count else 0.0,
        "venue_count": venue_count,
        "day_count": day_count,
        "total_quantity": total_quantity,
        "total_order_count": total_order_count,
    }


def compute_revenue_trend(daily_data: List[Dict[str, Any]], window: int = 7) -> List[Dict[str, Any]]:
    """
    Compute daily revenue trend with a rolling moving average.

    Groups by date, sums revenue, then applies a simple moving average
    over `window` days.
    """
    by_date: Dict[str, float] = defaultdict(float)
    for row in daily_data:
        d = str(row.get("date", ""))[:10]
        if d:
            by_date[d] += float(row.get("revenue", 0) or 0)

    sorted_dates = sorted(by_date.keys())
    trend: List[Dict[str, Any]] = []
    values: List[float] = []

    for d in sorted_dates:
        rev = round(by_date[d], 2)
        values.append(rev)
        ma = round(sum(values[-window:]) / min(len(values), window), 2)
        trend.append({
            "date": d,
            "revenue": rev,
            f"moving_avg_{window}d": ma,
        })

    return trend


def compute_comparison_deltas(comparison_data: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Compute absolute and percentage change between current and previous periods.

    L4b returns rows per venue with `current_revenue` and `previous_revenue`
    (plus net/quantity/orders variants).  We aggregate across all venues.
    """
    current_total = 0.0
    previous_total = 0.0
    current_net = 0.0
    previous_net = 0.0
    current_orders = 0
    previous_orders = 0

    for row in comparison_data:
        current_total += float(row.get("current_revenue", 0) or 0)
        previous_total += float(row.get("previous_revenue", 0) or 0)
        current_net += float(row.get("current_net_revenue", 0) or 0)
        previous_net += float(row.get("previous_net_revenue", 0) or 0)
        current_orders += int(row.get("current_orders", 0) or 0)
        previous_orders += int(row.get("previous_orders", 0) or 0)

    delta = round(current_total - previous_total, 2)
    pct = round((delta / previous_total) * 100, 2) if previous_total else None
    net_delta = round(current_net - previous_net, 2)
    net_pct = round((net_delta / previous_net) * 100, 2) if previous_net else None

    return {
        "current_revenue": round(current_total, 2),
        "previous_revenue": round(previous_total, 2),
        "delta": delta,
        "delta_pct": pct,
        "current_net_revenue": round(current_net, 2),
        "previous_net_revenue": round(previous_net, 2),
        "net_delta": net_delta,
        "net_delta_pct": net_pct,
        "current_orders": current_orders,
        "previous_orders": previous_orders,
        "venue_count": len(comparison_data),
    }


def compute_productivity(
    revenue_data: List[Dict[str, Any]],
    workforce_stats: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Compute revenue-per-employee and revenue-per-FTE from aggregator revenue
    and workforce dashboard stats.
    """
    total_revenue = sum(float(r.get("revenue", 0) or 0) for r in revenue_data)
    active = int(workforce_stats.get("active_employees", 0) or 0)
    avg_hours = float(workforce_stats.get("average_contract_hours", 0) or 0)

    fte_count = (active * avg_hours / 40.0) if avg_hours > 0 and active > 0 else 0.0

    return {
        "total_revenue": round(total_revenue, 2),
        "active_employees": active,
        "fte_count": round(fte_count, 2),
        "revenue_per_employee": round(total_revenue / active, 2) if active else None,
        "revenue_per_fte": round(total_revenue / fte_count, 2) if fte_count else None,
    }
