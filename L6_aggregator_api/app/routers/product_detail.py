"""Product-detail-daily endpoints: top products and raw data."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.db.connection import execute_query
from app.queries import product_detail as sql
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

router = APIRouter(tags=["product-detail"])


@router.get("/products/top", response_model=DataResponse)
def top_products(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    top_n: int = Query(50, ge=1, le=500),
    main_category: Optional[str] = Query(None),
    caller: str = Depends(require_l6_auth),
):
    df, dt = validate_date_range(date_from, date_to)
    vc = validate_venue_codes(venue_codes)
    wb = WhereBuilder()
    wb.add_date_range(df, dt)
    wb.add_venue_codes(vc)
    wb.add_eq("CountryCode", "country", country)
    wb.add_eq("MainCategory", "main_category", main_category)

    params = {**wb.params, "top_n": top_n}
    query = sql.TOP_PRODUCTS.format(where=wb.clause)
    rows = serialize_rows(execute_query(query, params))
    return DataResponse(data=rows, total=len(rows))


@router.get("/raw/product-detail", response_model=PaginatedResponse)
def raw_product_detail(
    date_from: str = Query(...),
    date_to: str = Query(...),
    venue_codes: Optional[str] = Query(None),
    select: Optional[str] = Query(None),
    page: int = Query(1, ge=1, le=MAX_RAW_PAGE),
    page_size: int = Query(5000, ge=1, le=MAX_RAW_PAGE_SIZE),
    country: Optional[str] = Query(None),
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
