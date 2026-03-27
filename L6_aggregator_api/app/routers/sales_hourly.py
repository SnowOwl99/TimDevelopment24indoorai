"""Sales-hourly endpoints: aggregated revenue and raw data."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.db.connection import execute_query
from app.queries import sales_hourly as sql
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

router = APIRouter(tags=["sales-hourly"])


@router.get("/revenue/hourly", response_model=DataResponse)
def revenue_hourly(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    ownership: Optional[str] = Query(None),
    main_category: Optional[str] = Query(None),
    caller: str = Depends(require_l6_auth),
):
    df, dt = validate_date_range(date_from, date_to)
    vc = validate_venue_codes(venue_codes)
    wb = WhereBuilder()
    wb.add_date_range(df, dt)
    wb.add_venue_codes(vc)
    wb.add_eq("CountryCode", "country", country)
    wb.add_eq("VenueOwnership", "ownership", ownership)
    wb.add_eq("MainCategory", "main_category", main_category)

    query = sql.REVENUE_HOURLY.format(where=wb.clause)
    rows = serialize_rows(execute_query(query, wb.params))
    return DataResponse(data=rows, total=len(rows))


@router.get("/raw/sales-hourly", response_model=PaginatedResponse)
def raw_sales_hourly(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    select: Optional[str] = Query(None),
    page: int = Query(1, ge=1, le=MAX_RAW_PAGE),
    page_size: int = Query(5000, ge=1, le=MAX_RAW_PAGE_SIZE),
    country: Optional[str] = Query(None),
    caller: str = Depends(require_l6_auth),
):
    df, dt = validate_raw_date_range(date_from, date_to)
    vc = validate_venue_codes(venue_codes)
    cols = validate_columns(select, sql.COLUMNS_ALLOWED)

    wb = WhereBuilder()
    wb.add_date_range(df, dt)
    wb.add_venue_codes(vc)
    wb.add_eq("CountryCode", "country", country)

    offset = (page - 1) * page_size
    params = {**wb.params, "offset": offset, "page_size": page_size}

    query = (
        f"SELECT {cols} FROM {sql.TABLE}{wb.clause} "
        f"ORDER BY ReportDate, ReportHour, VenueCode "
        f"OFFSET :offset ROWS FETCH NEXT :page_size ROWS ONLY"
    )
    rows = serialize_rows(execute_query(query, params))
    return PaginatedResponse(data=rows, total=len(rows), page=page, page_size=page_size)
