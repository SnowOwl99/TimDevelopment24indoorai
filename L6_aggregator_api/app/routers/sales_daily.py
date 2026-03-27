"""Sales-daily endpoints: aggregated revenue and raw data."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, Query

from app.db.connection import execute_query
from app.queries import sales_daily as sql
from app.queries.filters import WhereBuilder
from app.routers.common import (
    MAX_RAW_PAGE,
    MAX_RAW_PAGE_SIZE,
    DataResponse,
    PaginatedResponse,
    serialize_rows,
    validate_columns,
    validate_date_range,
    validate_raw_date_range,
    validate_venue_codes,
)
from app.security.hmac_auth import require_l6_auth

router = APIRouter(tags=["sales-daily"])


def _build_filters(
    date_from: str,
    date_to: str,
    venue_codes: Optional[str],
    country: Optional[str],
    ownership: Optional[str],
    main_category: Optional[str],
    sub_category: Optional[str],
    pricing: Optional[str],
    sales_channel: Optional[str],
    payment_method: Optional[str],
) -> WhereBuilder:
    wb = WhereBuilder()
    wb.add_date_range(date_from, date_to)
    wb.add_venue_codes(venue_codes)
    wb.add_eq("CountryCode", "country", country)
    wb.add_eq("VenueOwnership", "ownership", ownership)
    wb.add_eq("MainCategory", "main_category", main_category)
    wb.add_eq("SubCategory", "sub_category", sub_category)
    wb.add_eq("Pricing", "pricing", pricing)
    wb.add_eq("SalesChannel", "sales_channel", sales_channel)
    wb.add_eq("PaymentMethod", "payment_method", payment_method)
    return wb


# --- Aggregated endpoints ---


@router.get("/revenue/daily", response_model=DataResponse)
def revenue_daily(
    date_from: str = Query(..., description="YYYY-MM-DD"),
    date_to: str = Query(..., description="YYYY-MM-DD"),
    venue_codes: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    ownership: Optional[str] = Query(None),
    main_category: Optional[str] = Query(None),
    sub_category: Optional[str] = Query(None),
    pricing: Optional[str] = Query(None),
    sales_channel: Optional[str] = Query(None),
    payment_method: Optional[str] = Query(None),
    caller: str = Depends(require_l6_auth),
):
    df, dt = validate_date_range(date_from, date_to)
    vc = validate_venue_codes(venue_codes)
    wb = _build_filters(df, dt, vc, country, ownership, main_category, sub_category, pricing, sales_channel, payment_method)
    query = sql.REVENUE_DAILY.format(where=wb.clause)
    rows = serialize_rows(execute_query(query, wb.params))
    return DataResponse(data=rows, total=len(rows))


@router.get("/revenue/daily-by-category", response_model=DataResponse)
def revenue_daily_by_category(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    ownership: Optional[str] = Query(None),
    main_category: Optional[str] = Query(None),
    sub_category: Optional[str] = Query(None),
    pricing: Optional[str] = Query(None),
    sales_channel: Optional[str] = Query(None),
    payment_method: Optional[str] = Query(None),
    caller: str = Depends(require_l6_auth),
):
    df, dt = validate_date_range(date_from, date_to)
    vc = validate_venue_codes(venue_codes)
    wb = _build_filters(df, dt, vc, country, ownership, main_category, sub_category, pricing, sales_channel, payment_method)
    query = sql.REVENUE_DAILY_BY_CATEGORY.format(where=wb.clause)
    rows = serialize_rows(execute_query(query, wb.params))
    return DataResponse(data=rows, total=len(rows))


@router.get("/revenue/by-venue", response_model=DataResponse)
def revenue_by_venue(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    ownership: Optional[str] = Query(None),
    caller: str = Depends(require_l6_auth),
):
    df, dt = validate_date_range(date_from, date_to)
    vc = validate_venue_codes(venue_codes)
    wb = WhereBuilder()
    wb.add_date_range(df, dt)
    wb.add_venue_codes(vc)
    wb.add_eq("CountryCode", "country", country)
    wb.add_eq("VenueOwnership", "ownership", ownership)
    query = sql.REVENUE_BY_VENUE.format(where=wb.clause)
    rows = serialize_rows(execute_query(query, wb.params))
    return DataResponse(data=rows, total=len(rows))


@router.get("/revenue/comparison", response_model=DataResponse)
def revenue_comparison(
    curr_from: str = Query(..., description="Current period start YYYY-MM-DD"),
    curr_to: str = Query(..., description="Current period end YYYY-MM-DD"),
    prev_from: str = Query(..., description="Previous period start YYYY-MM-DD"),
    prev_to: str = Query(..., description="Previous period end YYYY-MM-DD"),
    venue_codes: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    caller: str = Depends(require_l6_auth),
):
    cf, ct = validate_date_range(curr_from, curr_to)
    pf, pt = validate_date_range(prev_from, prev_to)
    vc = validate_venue_codes(venue_codes)

    extra_parts: list[str] = []
    params: dict[str, Any] = {
        "curr_from": cf, "curr_to": ct,
        "prev_from": pf, "prev_to": pt,
    }

    if vc:
        extra_parts.append(
            "AND VenueCode IN (SELECT LTRIM(RTRIM(value)) FROM STRING_SPLIT(:venue_codes, ','))"
        )
        params["venue_codes"] = vc
    if country and country.strip():
        extra_parts.append("AND CountryCode = :country")
        params["country"] = country.strip()

    extra = "\n    ".join(extra_parts) if extra_parts else ""
    query = sql.REVENUE_COMPARISON.format(extra_conditions=extra)
    rows = serialize_rows(execute_query(query, params))
    return DataResponse(data=rows, total=len(rows))


# --- Raw data endpoint ---


@router.get("/raw/sales-daily", response_model=PaginatedResponse)
def raw_sales_daily(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    select: Optional[str] = Query(None, description="Comma-separated columns"),
    page: int = Query(1, ge=1, le=MAX_RAW_PAGE),
    page_size: int = Query(5000, ge=1, le=MAX_RAW_PAGE_SIZE),
    country: Optional[str] = Query(None),
    ownership: Optional[str] = Query(None),
    main_category: Optional[str] = Query(None),
    caller: str = Depends(require_l6_auth),
):
    df, dt = validate_raw_date_range(date_from, date_to)
    vc = validate_venue_codes(venue_codes)
    cols = validate_columns(select, sql.COLUMNS_ALLOWED)

    wb = WhereBuilder()
    wb.add_date_range(df, dt)
    wb.add_venue_codes(vc)
    wb.add_eq("CountryCode", "country", country)
    wb.add_eq("VenueOwnership", "ownership", ownership)
    wb.add_eq("MainCategory", "main_category", main_category)

    offset = (page - 1) * page_size
    params = {**wb.params, "offset": offset, "page_size": page_size}

    query = (
        f"SELECT {cols} FROM {sql.TABLE}{wb.clause} "
        f"ORDER BY ReportDate, VenueCode "
        f"OFFSET :offset ROWS FETCH NEXT :page_size ROWS ONLY"
    )
    rows = serialize_rows(execute_query(query, params))
    return PaginatedResponse(data=rows, total=len(rows), page=page, page_size=page_size)
