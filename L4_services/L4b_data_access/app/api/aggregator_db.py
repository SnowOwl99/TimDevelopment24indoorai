"""Aggregator Database endpoints (internal S2S only).

Proxies to the L6 Aggregator API (ADR-0017) via AggregatorApiClient.
Adds venue-code normalisation (um.VenueMappings) and Redis caching.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from datetime import date, datetime
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import text

from app.cache import TTL_AGGREGATED, TTL_VENUES, cache_get, cache_set
from app.clients.aggregator_api import get_aggregator_api_client
from app.core.config import settings
from app.core.s2s_auth import require_internal_auth
from app.db.session import get_app_db_session

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/aggregator", tags=["aggregator-db"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _handle_error(prefix: str, error: Exception) -> None:
    if isinstance(error, httpx.HTTPStatusError):
        body = ""
        try:
            body = error.response.text[:300]
        except Exception:
            pass
        detail = f"{prefix}: upstream returned {error.response.status_code}"
        if body:
            detail += f" — {body}"
        logger.error("Upstream error for %s: %d %s", prefix, error.response.status_code, body)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=detail,
        ) from error
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"{prefix}: {str(error)}",
    ) from error


def _load_venue_mapping() -> Dict[str, Dict[str, Any]]:
    """Load aggregator venue-code -> internal venue mapping from App DB."""
    if not settings.app_database_url:
        return {}
    try:
        with get_app_db_session() as db:
            rows = db.execute(text(
                "SELECT m.SourceVenueId, v.VenueId, v.Code, v.Name, v.Region "
                "FROM um.VenueMappings m "
                "INNER JOIN um.Venues v ON v.VenueId = m.VenueId "
                "WHERE m.SourceSystem = 'aggregator'"
            )).fetchall()
            return {
                str(r[0]).strip(): {
                    "venue_id": str(r[1]),
                    "internal_code": str(r[2]).strip() if r[2] else str(r[0]).strip(),
                    "name": str(r[3]).strip() if r[3] else "",
                    "region": str(r[4]).strip() if r[4] else "",
                }
                for r in rows
            }
    except Exception as e:
        logger.warning("Failed to load aggregator venue mapping: %s", e)
        return {}


def _parse_date(s: str) -> Optional[date]:
    try:
        return datetime.strptime(s[:10], "%Y-%m-%d").date()
    except (ValueError, TypeError):
        return None


# ---------------------------------------------------------------------------
# Venues
# ---------------------------------------------------------------------------

class AggregatorVenue(BaseModel):
    venue_code: str
    venue_name: str
    venue_city: str
    country_code: str


class AggregatorVenuesResponse(BaseModel):
    venues: List[AggregatorVenue]
    total: int
    cached: bool = False


@router.get("/venues", response_model=AggregatorVenuesResponse)
def list_aggregator_venues(
    refresh: bool = Query(False, description="Bypass cache"),
    service_id: str = Depends(require_internal_auth),
) -> AggregatorVenuesResponse:
    """Distinct venues from the Aggregator DB (cached 1 hour)."""
    cache_params = {"endpoint": "venues/distinct"}
    cached = cache_get("venues/distinct", cache_params, refresh=refresh)
    if cached is not None:
        venues = [AggregatorVenue(**v) for v in cached]
        return AggregatorVenuesResponse(venues=venues, total=len(venues), cached=True)

    try:
        client = get_aggregator_api_client()
        raw = client.distinct_venues()
        venues = [
            AggregatorVenue(
                venue_code=str(r.get("venue_code", "")).strip(),
                venue_name=str(r.get("venue_name", "")).strip(),
                venue_city=str(r.get("venue_city", "")).strip(),
                country_code=str(r.get("country_code", "")).strip(),
            )
            for r in raw
            if str(r.get("venue_code", "")).strip()
        ]
        venues.sort(key=lambda v: v.venue_code)
    except Exception as e:
        logger.error("Failed to list aggregator venues: %s", e, exc_info=True)
        _handle_error("venues", e)
        return

    cache_set("venues/distinct", cache_params, [v.model_dump() for v in venues], ttl=TTL_VENUES)
    return AggregatorVenuesResponse(venues=venues, total=len(venues), cached=False)


# ---------------------------------------------------------------------------
# Revenue — daily by venue (aggregated at L6, normalised here)
# ---------------------------------------------------------------------------

class DailyVenueRevenue(BaseModel):
    date: str
    aggregator_venue_code: str
    venue_code: str
    venue_name: str
    region: str
    revenue: float
    net_revenue: float
    quantity: int
    order_count: int
    budget: float


class DailyVenueRevenueResponse(BaseModel):
    data: List[DailyVenueRevenue]
    total: int
    venue_mapping_loaded: bool
    cached: bool = False


@router.get("/revenue/daily-by-venue", response_model=DailyVenueRevenueResponse)
def get_daily_revenue_by_venue(
    date_from: str = Query(..., description="Start date YYYY-MM-DD"),
    date_to: str = Query(..., description="End date YYYY-MM-DD"),
    venue_codes: Optional[str] = Query(None, description="Comma-separated aggregator VenueCodes"),
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
) -> DailyVenueRevenueResponse:
    """Aggregated daily revenue per venue."""
    df = _parse_date(date_from)
    dt = _parse_date(date_to)
    if df is None or dt is None:
        raise HTTPException(status_code=400, detail="Invalid date (expected YYYY-MM-DD)")

    cache_params = {"date_from": date_from, "date_to": date_to, "venue_codes": venue_codes or ""}
    cached = cache_get("revenue/daily-by-venue", cache_params, refresh=refresh)
    if cached is not None:
        return DailyVenueRevenueResponse(**cached)

    mapping = _load_venue_mapping()

    try:
        client = get_aggregator_api_client()
        raw = client.revenue_daily(
            date_from=date_from,
            date_to=date_to,
            venue_codes=venue_codes,
        )
    except Exception as e:
        logger.error("Failed to fetch daily revenue: %s", e, exc_info=True)
        _handle_error("revenue/daily-by-venue", e)

    rows: List[DailyVenueRevenue] = []
    for r in raw:
        vc = str(r.get("VenueCode", ""))
        m = mapping.get(vc, {})
        rows.append(DailyVenueRevenue(
            date=str(r.get("ReportDate", ""))[:10],
            aggregator_venue_code=vc,
            venue_code=m.get("internal_code", vc),
            venue_name=m.get("name", str(r.get("VenueName", ""))),
            region=m.get("region", ""),
            revenue=round(float(r.get("Revenue", 0) or 0), 2),
            net_revenue=round(float(r.get("NetRevenue", 0) or 0), 2),
            quantity=int(r.get("Quantity", 0) or 0),
            order_count=int(r.get("OrderCount", 0) or 0),
            budget=round(float(r.get("Budget", 0) or 0), 2),
        ))

    result = DailyVenueRevenueResponse(
        data=rows, total=len(rows), venue_mapping_loaded=bool(mapping),
    )
    cache_set("revenue/daily-by-venue", cache_params, result.model_dump(), ttl=TTL_AGGREGATED)
    return result


# ---------------------------------------------------------------------------
# Revenue — hourly by venue
# ---------------------------------------------------------------------------

class HourlyVenueRevenue(BaseModel):
    date: str
    hour: int
    aggregator_venue_code: str
    venue_code: str
    venue_name: str
    revenue: float
    net_revenue: float
    quantity: int
    order_count: int


class HourlyVenueRevenueResponse(BaseModel):
    data: List[HourlyVenueRevenue]
    total: int
    venue_mapping_loaded: bool
    cached: bool = False


@router.get("/revenue/hourly-by-venue", response_model=HourlyVenueRevenueResponse)
def get_hourly_revenue_by_venue(
    date_from: str = Query(..., description="Start date YYYY-MM-DD"),
    date_to: str = Query(..., description="End date YYYY-MM-DD"),
    venue_codes: Optional[str] = Query(None),
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
) -> HourlyVenueRevenueResponse:
    """Aggregated hourly revenue per venue."""
    df = _parse_date(date_from)
    dt = _parse_date(date_to)
    if df is None or dt is None:
        raise HTTPException(status_code=400, detail="Invalid date (expected YYYY-MM-DD)")

    cache_params = {"date_from": date_from, "date_to": date_to, "venue_codes": venue_codes or ""}
    cached = cache_get("revenue/hourly-by-venue", cache_params, refresh=refresh)
    if cached is not None:
        return HourlyVenueRevenueResponse(**cached)

    mapping = _load_venue_mapping()

    try:
        client = get_aggregator_api_client()
        raw = client.revenue_hourly(
            date_from=date_from,
            date_to=date_to,
            venue_codes=venue_codes,
        )
    except Exception as e:
        logger.error("Failed to fetch hourly revenue: %s", e, exc_info=True)
        _handle_error("revenue/hourly-by-venue", e)

    rows: List[HourlyVenueRevenue] = []
    for r in raw:
        vc = str(r.get("VenueCode", ""))
        m = mapping.get(vc, {})
        rows.append(HourlyVenueRevenue(
            date=str(r.get("ReportDate", ""))[:10],
            hour=int(r.get("ReportHour", 0) or 0),
            aggregator_venue_code=vc,
            venue_code=m.get("internal_code", vc),
            venue_name=m.get("name", str(r.get("VenueName", ""))),
            revenue=round(float(r.get("Revenue", 0) or 0), 2),
            net_revenue=round(float(r.get("NetRevenue", 0) or 0), 2),
            quantity=int(r.get("Quantity", 0) or 0),
            order_count=int(r.get("OrderCount", 0) or 0),
        ))

    result = HourlyVenueRevenueResponse(
        data=rows, total=len(rows), venue_mapping_loaded=bool(mapping),
    )
    cache_set("revenue/hourly-by-venue", cache_params, result.model_dump(), ttl=TTL_AGGREGATED)
    return result


# ---------------------------------------------------------------------------
# Revenue — comparison (current vs previous period)
# ---------------------------------------------------------------------------

class RevenueComparisonResponse(BaseModel):
    data: List[Dict[str, Any]]
    total: int
    venue_mapping_loaded: bool = False
    cached: bool = False


@router.get("/revenue/comparison", response_model=RevenueComparisonResponse)
def get_revenue_comparison(
    curr_from: str = Query(...),
    curr_to: str = Query(...),
    prev_from: str = Query(...),
    prev_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
) -> RevenueComparisonResponse:
    """Period-over-period revenue comparison."""
    cache_params = {
        "curr_from": curr_from, "curr_to": curr_to,
        "prev_from": prev_from, "prev_to": prev_to,
        "venue_codes": venue_codes or "", "country": country or "",
    }
    cached = cache_get("revenue/comparison", cache_params, refresh=refresh)
    if cached is not None:
        return RevenueComparisonResponse(**cached)

    mapping = _load_venue_mapping()

    try:
        client = get_aggregator_api_client()
        raw = client.revenue_comparison(
            curr_from=curr_from, curr_to=curr_to,
            prev_from=prev_from, prev_to=prev_to,
            venue_codes=venue_codes, country=country,
        )
    except Exception as e:
        logger.error("Failed to fetch revenue comparison: %s", e, exc_info=True)
        _handle_error("revenue/comparison", e)

    for row in raw:
        vc = str(row.get("VenueCode", ""))
        m = mapping.get(vc, {})
        row["venue_code"] = m.get("internal_code", vc)
        row["venue_name"] = m.get("name", str(row.get("VenueName", "")))
        row["region"] = m.get("region", "")

    result = RevenueComparisonResponse(data=raw, total=len(raw), venue_mapping_loaded=bool(mapping))
    cache_set("revenue/comparison", cache_params, result.model_dump(), ttl=TTL_AGGREGATED)
    return result


# ---------------------------------------------------------------------------
# Revenue — by venue (totals over a date range)
# ---------------------------------------------------------------------------

class RevenueByVenueResponse(BaseModel):
    data: List[Dict[str, Any]]
    total: int
    venue_mapping_loaded: bool = False
    cached: bool = False


@router.get("/revenue/by-venue", response_model=RevenueByVenueResponse)
def get_revenue_by_venue(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    ownership: Optional[str] = Query(None),
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
) -> RevenueByVenueResponse:
    """Total revenue per venue for a date range."""
    cache_params = {
        "date_from": date_from, "date_to": date_to,
        "venue_codes": venue_codes or "", "country": country or "",
        "ownership": ownership or "",
    }
    cached = cache_get("revenue/by-venue", cache_params, refresh=refresh)
    if cached is not None:
        return RevenueByVenueResponse(**cached)

    mapping = _load_venue_mapping()

    try:
        client = get_aggregator_api_client()
        raw = client.revenue_by_venue(
            date_from=date_from, date_to=date_to,
            venue_codes=venue_codes, country=country,
            ownership=ownership,
        )
    except Exception as e:
        logger.error("Failed to fetch revenue by venue: %s", e, exc_info=True)
        _handle_error("revenue/by-venue", e)

    for row in raw:
        vc = str(row.get("VenueCode", ""))
        m = mapping.get(vc, {})
        row["venue_code"] = m.get("internal_code", vc)
        row["venue_name"] = m.get("name", str(row.get("VenueName", "")))
        row["region"] = m.get("region", "")

    result = RevenueByVenueResponse(data=raw, total=len(raw), venue_mapping_loaded=bool(mapping))
    cache_set("revenue/by-venue", cache_params, result.model_dump(), ttl=TTL_AGGREGATED)
    return result


# ---------------------------------------------------------------------------
# Revenue — daily by category
# ---------------------------------------------------------------------------

class RevenueDailyCategoryResponse(BaseModel):
    data: List[Dict[str, Any]]
    total: int
    venue_mapping_loaded: bool = False
    cached: bool = False


@router.get("/revenue/daily-by-category", response_model=RevenueDailyCategoryResponse)
def get_revenue_daily_by_category(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    main_category: Optional[str] = Query(None),
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
) -> RevenueDailyCategoryResponse:
    """Daily revenue broken down by category."""
    cache_params = {
        "date_from": date_from, "date_to": date_to,
        "venue_codes": venue_codes or "", "country": country or "",
        "main_category": main_category or "",
    }
    cached = cache_get("revenue/daily-by-category", cache_params, refresh=refresh)
    if cached is not None:
        return RevenueDailyCategoryResponse(**cached)

    mapping = _load_venue_mapping()

    try:
        client = get_aggregator_api_client()
        raw = client.revenue_daily_by_category(
            date_from=date_from, date_to=date_to,
            venue_codes=venue_codes, country=country,
            main_category=main_category,
        )
    except Exception as e:
        logger.error("Failed to fetch daily revenue by category: %s", e, exc_info=True)
        _handle_error("revenue/daily-by-category", e)

    for row in raw:
        vc = str(row.get("VenueCode", ""))
        m = mapping.get(vc, {})
        row["venue_code"] = m.get("internal_code", vc)
        row["venue_name"] = m.get("name", str(row.get("VenueName", "")))
        row["region"] = m.get("region", "")

    result = RevenueDailyCategoryResponse(data=raw, total=len(raw), venue_mapping_loaded=bool(mapping))
    cache_set("revenue/daily-by-category", cache_params, result.model_dump(), ttl=TTL_AGGREGATED)
    return result


# ---------------------------------------------------------------------------
# Top products
# ---------------------------------------------------------------------------

class TopProductsResponse(BaseModel):
    data: List[Dict[str, Any]]
    total: int
    cached: bool = False


@router.get("/products/top", response_model=TopProductsResponse)
def get_top_products(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    top_n: int = Query(50, ge=1, le=500),
    main_category: Optional[str] = Query(None),
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
) -> TopProductsResponse:
    """Top N products by revenue."""
    cache_params = {
        "date_from": date_from, "date_to": date_to,
        "venue_codes": venue_codes or "", "country": country or "",
        "top_n": top_n, "main_category": main_category or "",
    }
    cached = cache_get("products/top", cache_params, refresh=refresh)
    if cached is not None:
        return TopProductsResponse(**cached)

    try:
        client = get_aggregator_api_client()
        raw = client.top_products(
            date_from=date_from, date_to=date_to,
            venue_codes=venue_codes, country=country,
            top_n=top_n, main_category=main_category,
        )
    except Exception as e:
        logger.error("Failed to fetch top products: %s", e, exc_info=True)
        _handle_error("products/top", e)

    result = TopProductsResponse(data=raw, total=len(raw))
    cache_set("products/top", cache_params, result.model_dump(), ttl=TTL_AGGREGATED)
    return result
