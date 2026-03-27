"""Shared helpers for Exact Online sync jobs: type parsing, Guid handling."""

import re
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID

_ODATA_DATE_RE = re.compile(r"^/Date\((\d+)([+-]\d+)?\)/$")
_EPOCH = datetime(1970, 1, 1)


def safe_int(value: Any) -> Any:
    if value is None:
        return None
    try:
        return int(value)
    except (ValueError, TypeError):
        return None


def safe_decimal(value: Any) -> Any:
    if value is None:
        return None
    try:
        return float(value)
    except (ValueError, TypeError):
        return None


def parse_guid(value: Any) -> Any:
    """Return UUID string for DB (NVARCHAR) or None."""
    if value is None:
        return None
    if isinstance(value, str) and value.strip():
        return value.strip()
    if isinstance(value, UUID):
        return str(value)
    return None


def parse_datetime(value: Any) -> Any:
    """Convert Exact Online date to ISO string for DATETIME2.

    Handles:
      - /Date(1670511892987)/        OData v2/v3 ms-since-epoch
      - /Date(1670511892987+0100)/   OData with timezone offset
      - 2024-01-15T00:00:00          ISO string (passed through)
      - datetime object              converted to ISO
    """
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, str):
        m = _ODATA_DATE_RE.match(value)
        if m:
            ms = int(m.group(1))
            dt = _EPOCH + timedelta(milliseconds=ms)
            return dt.isoformat()
        if value.strip():
            return value.strip()
        return None
    return None
