"""Shared Pydantic models and helpers for routers."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any, Optional

from fastapi import HTTPException, Query
from pydantic import BaseModel

MAX_VENUE_CODES = 200
MAX_RAW_PAGE = 50
MAX_RAW_PAGE_SIZE = 10_000
MAX_RAW_DATE_RANGE_DAYS = 31


class DataResponse(BaseModel):
    data: list[dict[str, Any]]
    total: int


class PaginatedResponse(BaseModel):
    data: list[dict[str, Any]]
    total: int
    page: int
    page_size: int


def validate_date_range(date_from: str, date_to: str) -> tuple[str, str]:
    """Validate and return normalized date strings."""
    try:
        df = datetime.strptime(date_from, "%Y-%m-%d").date()
        dt = datetime.strptime(date_to, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")
    if df > dt:
        raise HTTPException(status_code=400, detail="date_from must be <= date_to")
    return df.isoformat(), dt.isoformat()


def validate_raw_date_range(date_from: str, date_to: str) -> tuple[str, str]:
    """Validate date range for raw endpoints (max 31 days)."""
    df_str, dt_str = validate_date_range(date_from, date_to)
    df = datetime.strptime(df_str, "%Y-%m-%d").date()
    dt = datetime.strptime(dt_str, "%Y-%m-%d").date()
    if (dt - df).days > MAX_RAW_DATE_RANGE_DAYS:
        raise HTTPException(
            status_code=400,
            detail=f"Raw endpoints support max {MAX_RAW_DATE_RANGE_DAYS} day range",
        )
    return df_str, dt_str


def validate_venue_codes(venue_codes: Optional[str]) -> Optional[str]:
    if not venue_codes or not venue_codes.strip():
        return None
    codes = [c.strip() for c in venue_codes.split(",") if c.strip()]
    if len(codes) > MAX_VENUE_CODES:
        raise HTTPException(
            status_code=400,
            detail=f"Max {MAX_VENUE_CODES} venue codes allowed",
        )
    return ",".join(codes)


def validate_columns(select: Optional[str], allowed: set[str]) -> str:
    if not select:
        return ", ".join(sorted(allowed))
    requested = [c.strip() for c in select.split(",") if c.strip()]
    safe = [c for c in requested if c in allowed]
    if not safe:
        raise HTTPException(
            status_code=400,
            detail=f"No valid columns. Allowed: {sorted(allowed)}",
        )
    return ", ".join(safe)


def serialize_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Convert date/datetime/Decimal values to JSON-safe types."""
    out = []
    for r in rows:
        row: dict[str, Any] = {}
        for k, v in r.items():
            if isinstance(v, datetime):
                row[k] = v.isoformat()
            elif isinstance(v, date):
                row[k] = v.isoformat()
            elif isinstance(v, Decimal):
                row[k] = float(v)
            else:
                row[k] = v
        out.append(row)
    return out
