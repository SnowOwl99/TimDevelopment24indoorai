"""
Aggregator analytics internal API endpoints.

Provides computed KPIs, trends, period-over-period deltas, and cross-domain
productivity metrics.  Called by L3 Gateway with venue_codes already scoped
to the requesting user.
"""

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.s2s_auth import require_internal_auth
from app.integrations.l4b_client import get_l4b_client
from app.services.aggregator.analytics_service import (
    compute_comparison_deltas,
    compute_productivity,
    compute_revenue_kpis,
    compute_revenue_trend,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/internal/aggregator-analytics", tags=["aggregator-analytics"])

try:
    import httpx
except ImportError:
    httpx = None  # type: ignore[assignment]


def _handle_l4b_error(endpoint: str, exc: Exception) -> None:
    if httpx is not None and isinstance(exc, (httpx.ConnectError, httpx.NetworkError)):
        raise HTTPException(status_code=503, detail=f"L4b unreachable while fetching {endpoint}")
    if httpx is not None and isinstance(exc, httpx.HTTPStatusError):
        raise HTTPException(
            status_code=502,
            detail=f"L4b returned {exc.response.status_code} for {endpoint}",
        )
    raise HTTPException(status_code=500, detail=f"Error fetching {endpoint}: {exc}")


def _require_l4b():
    client = get_l4b_client()
    if client is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    return client


# ---------------------------------------------------------------------------
# Revenue KPIs
# ---------------------------------------------------------------------------

@router.get("/revenue-kpis")
async def revenue_kpis(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Compute high-level revenue KPIs (total, net, avg per venue/day)."""
    client = _require_l4b()
    try:
        resp = await client.fetch_aggregator_daily_revenue(
            date_from=date_from, date_to=date_to, venue_codes=venue_codes,
        )
    except Exception as exc:
        _handle_l4b_error("aggregator/revenue/daily-by-venue", exc)

    data: List[Dict[str, Any]] = resp.get("data", [])
    return compute_revenue_kpis(data)


# ---------------------------------------------------------------------------
# Revenue trend (with moving average)
# ---------------------------------------------------------------------------

@router.get("/revenue-trend")
async def revenue_trend(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    window: int = Query(7, ge=1, le=90, description="Moving-average window in days"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Daily revenue trend with rolling moving average."""
    client = _require_l4b()
    try:
        resp = await client.fetch_aggregator_daily_revenue(
            date_from=date_from, date_to=date_to, venue_codes=venue_codes,
        )
    except Exception as exc:
        _handle_l4b_error("aggregator/revenue/daily-by-venue", exc)

    data: List[Dict[str, Any]] = resp.get("data", [])
    trend = compute_revenue_trend(data, window=window)
    return {"trend": trend, "total_days": len(trend)}


# ---------------------------------------------------------------------------
# Period comparison deltas
# ---------------------------------------------------------------------------

@router.get("/comparison-deltas")
async def comparison_deltas(
    curr_from: str = Query(...),
    curr_to: str = Query(...),
    prev_from: str = Query(...),
    prev_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Compute absolute and percentage delta between two periods."""
    client = _require_l4b()
    try:
        resp = await client.fetch_aggregator_revenue_comparison(
            curr_from=curr_from, curr_to=curr_to,
            prev_from=prev_from, prev_to=prev_to,
            venue_codes=venue_codes,
        )
    except Exception as exc:
        _handle_l4b_error("aggregator/revenue/comparison", exc)

    data: List[Dict[str, Any]] = resp.get("data", [])
    return compute_comparison_deltas(data)


# ---------------------------------------------------------------------------
# Cross-domain productivity (revenue + workforce)
# ---------------------------------------------------------------------------

@router.get("/productivity")
async def productivity(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Revenue per employee / per FTE (cross-domain: aggregator + workforce)."""
    client = _require_l4b()

    try:
        rev_resp = await client.fetch_aggregator_daily_revenue(
            date_from=date_from, date_to=date_to, venue_codes=venue_codes,
        )
    except Exception as exc:
        _handle_l4b_error("aggregator/revenue/daily-by-venue", exc)

    try:
        wf_stats = await client.fetch_appdb_workforce_dashboard_stats(
            start_date=date_from, end_date=date_to,
        )
    except Exception as exc:
        logger.warning("Workforce stats unavailable for productivity: %s", exc)
        wf_stats = {}

    revenue_data: List[Dict[str, Any]] = rev_resp.get("data", [])
    return compute_productivity(revenue_data, wf_stats)
