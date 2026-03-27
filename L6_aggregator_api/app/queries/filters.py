"""Dynamic WHERE clause builder.

Builds SQL WHERE fragments by appending only the conditions whose
parameters are actually provided.  Never uses the ``(param IS NULL OR
col = param)`` anti-pattern — keeps queries sargable and index-friendly.
"""

from __future__ import annotations

from typing import Any


class WhereBuilder:
    """Accumulates WHERE conditions and their parameter bindings."""

    def __init__(self) -> None:
        self._conditions: list[str] = []
        self._params: dict[str, Any] = {}

    def add_date_range(self, date_from: str | None, date_to: str | None) -> None:
        if date_from:
            self._conditions.append("ReportDate >= :date_from")
            self._params["date_from"] = date_from
        if date_to:
            self._conditions.append("ReportDate <= :date_to")
            self._params["date_to"] = date_to

    def add_venue_codes(self, venue_codes: str | None) -> None:
        """Use STRING_SPLIT for stable query text and plan caching."""
        if venue_codes and venue_codes.strip():
            self._conditions.append(
                "VenueCode IN (SELECT LTRIM(RTRIM(value)) FROM STRING_SPLIT(:venue_codes, ','))"
            )
            self._params["venue_codes"] = venue_codes

    def add_eq(self, column: str, param_name: str, value: str | None) -> None:
        if value and value.strip():
            self._conditions.append(f"{column} = :{param_name}")
            self._params[param_name] = value.strip()

    @property
    def clause(self) -> str:
        if not self._conditions:
            return ""
        return " WHERE " + " AND ".join(self._conditions)

    @property
    def params(self) -> dict[str, Any]:
        return dict(self._params)
