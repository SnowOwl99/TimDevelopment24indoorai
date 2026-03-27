"""LucaNet Database endpoints (internal S2S only).

Proxies to the L6 LucaNet endpoints via LucaNetApiClient.
Adds Redis caching for dimension data (1 hour TTL).

Endpoints:
  - Discovery:   /lucanet/tables, /lucanet/columns
  - Dimensions:  /lucanet/organisations, /lucanet/accounts, etc. (cached)
  - Extraction:  /lucanet/extract/* (no cache — used by L5d sync pipeline)

Direct fact query endpoints have been removed. Financial reporting
now uses pre-aggregated lucanet.* tables in L5a via L4a /finance/*.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from app.clients.lucanet_api import get_lucanet_api_client
from app.cache import cache_get, cache_set
from app.core.s2s_auth import require_internal_auth

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/lucanet", tags=["lucanet-db"])

_TTL_DIMENSION = 3600
_CACHE_NS = "lucanet"


def _handle_error(prefix: str, error: Exception) -> None:
    if isinstance(error, httpx.HTTPStatusError):
        body = ""
        try:
            body = error.response.text[:300]
        except Exception:
            pass
        detail = f"{prefix}: upstream {error.response.status_code}"
        if body:
            detail += f" — {body}"
        logger.error("Upstream error for %s: %d %s", prefix, error.response.status_code, body)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail) from error
    raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"{prefix}: {error}") from error


def _cached_dimension(endpoint: str, fetcher, *, refresh: bool = False):
    """Fetch dimension data with 1-hour cache."""
    cache_params = {"ns": _CACHE_NS, "endpoint": endpoint}
    cached = cache_get(f"{_CACHE_NS}:{endpoint}", cache_params, refresh=refresh)
    if cached is not None:
        return cached

    try:
        data = fetcher()
    except Exception as e:
        _handle_error(endpoint, e)

    cache_set(f"{_CACHE_NS}:{endpoint}", cache_params, data, ttl=_TTL_DIMENSION)
    return data


# ===================================================================
# Discovery
# ===================================================================

class TableInfo(BaseModel):
    schema_name: str
    table_name: str
    row_count: int

class TablesResponse(BaseModel):
    tables: list[TableInfo]
    total: int

@router.get("/tables", response_model=TablesResponse)
def list_tables(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        tables = client.list_tables()
        items = [TableInfo(**t) for t in tables]
        return TablesResponse(tables=items, total=len(items))
    except Exception as e:
        _handle_error("lucanet/tables", e)


class ColumnInfo(BaseModel):
    schema_name: str
    table_name: str
    column_name: str
    data_type: str
    max_length: int
    is_nullable: bool

class ColumnsResponse(BaseModel):
    columns: list[ColumnInfo]
    total: int

@router.get("/columns", response_model=ColumnsResponse)
def list_columns(
    schema_name: Optional[str] = Query(None),
    table_name: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    try:
        client = get_lucanet_api_client()
        columns = client.list_columns(schema_name=schema_name, table_name=table_name)
        items = [ColumnInfo(**c) for c in columns]
        return ColumnsResponse(columns=items, total=len(items))
    except Exception as e:
        _handle_error("lucanet/columns", e)


# ===================================================================
# Dimension endpoints (cached 1 hour)
# ===================================================================

@router.get("/organisations")
def list_organisations(
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
):
    client = get_lucanet_api_client()
    data = _cached_dimension("organisations", client.organisations, refresh=refresh)
    return {"organisations": data, "total": len(data)}


@router.get("/accounts")
def list_accounts(
    workspace_id: Optional[str] = Query(None),
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
):
    client = get_lucanet_api_client()
    key = f"accounts:{workspace_id or 'all'}"
    data = _cached_dimension(key, lambda: client.accounts(workspace_id=workspace_id), refresh=refresh)
    return {"accounts": data, "total": len(data)}


@router.get("/periods")
def list_periods(
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
):
    client = get_lucanet_api_client()
    data = _cached_dimension("periods", client.periods, refresh=refresh)
    return {"periods": data, "total": len(data)}


@router.get("/data-levels")
def list_data_levels(
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
):
    client = get_lucanet_api_client()
    data = _cached_dimension("data-levels", client.data_levels, refresh=refresh)
    return {"data_levels": data, "total": len(data)}


@router.get("/adjustment-levels")
def list_adjustment_levels(
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
):
    client = get_lucanet_api_client()
    data = _cached_dimension("adjustment-levels", client.adjustment_levels, refresh=refresh)
    return {"adjustment_levels": data, "total": len(data)}


@router.get("/workspaces")
def list_workspaces(
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
):
    client = get_lucanet_api_client()
    data = _cached_dimension("workspaces", client.workspaces, refresh=refresh)
    return {"workspaces": data, "total": len(data)}


@router.get("/transaction-types")
def list_transaction_types(
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
):
    client = get_lucanet_api_client()
    data = _cached_dimension("transaction-types", client.transaction_types, refresh=refresh)
    return {"transaction_types": data, "total": len(data)}


@router.get("/partners")
def list_partners(
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
):
    client = get_lucanet_api_client()
    data = _cached_dimension("partners", client.partners, refresh=refresh)
    return {"partners": data, "total": len(data)}


@router.get("/exchange-rates")
def list_exchange_rates(
    period_from: Optional[str] = Query(None),
    period_to: Optional[str] = Query(None),
    refresh: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
):
    client = get_lucanet_api_client()
    key = f"exchange-rates:{period_from or '*'}:{period_to or '*'}"
    data = _cached_dimension(key, lambda: client.exchange_rates(period_from, period_to), refresh=refresh)
    return {"exchange_rates": data, "total": len(data)}


@router.get("/last-export")
def last_export(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        return {"last_export": client.last_export()}
    except Exception as e:
        _handle_error("lucanet/last-export", e)


# ===================================================================
# Extraction endpoints (no caching — for nightly sync pipeline only)
# ===================================================================

@router.get("/extract/export-info")
def extract_export_info(service_id: str = Depends(require_internal_auth)):
    """Pre-flight: latest LucaNet export metadata."""
    try:
        client = get_lucanet_api_client()
        return {"export_info": client.extract_export_info()}
    except Exception as e:
        _handle_error("lucanet/extract/export-info", e)


@router.get("/extract/facts")
def extract_facts(
    period_id: str = Query(..., description="PeriodID e.g. '2025-01'"),
    service_id: str = Depends(require_internal_auth),
):
    """Full fact extraction for one period. No caching."""
    try:
        client = get_lucanet_api_client()
        return client.extract_facts(period_id)
    except Exception as e:
        _handle_error("lucanet/extract/facts", e)


@router.get("/extract/facts-count")
def extract_facts_count(
    period_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    """Row count + value sum for reconciliation."""
    try:
        client = get_lucanet_api_client()
        return client.extract_facts_count(period_id)
    except Exception as e:
        _handle_error("lucanet/extract/facts-count", e)


@router.get("/extract/accounts")
def extract_accounts(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        data = client.extract_accounts()
        return {"data": data, "total": len(data)}
    except Exception as e:
        _handle_error("lucanet/extract/accounts", e)


@router.get("/extract/organisations")
def extract_organisations(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        data = client.extract_organisations()
        return {"data": data, "total": len(data)}
    except Exception as e:
        _handle_error("lucanet/extract/organisations", e)


@router.get("/extract/periods")
def extract_periods(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        data = client.extract_periods()
        return {"data": data, "total": len(data)}
    except Exception as e:
        _handle_error("lucanet/extract/periods", e)


@router.get("/extract/data-levels")
def extract_data_levels(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        data = client.extract_data_levels()
        return {"data": data, "total": len(data)}
    except Exception as e:
        _handle_error("lucanet/extract/data-levels", e)


@router.get("/extract/adjustment-levels")
def extract_adjustment_levels(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        data = client.extract_adjustment_levels()
        return {"data": data, "total": len(data)}
    except Exception as e:
        _handle_error("lucanet/extract/adjustment-levels", e)


@router.get("/extract/workspaces")
def extract_workspaces(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        data = client.extract_workspaces()
        return {"data": data, "total": len(data)}
    except Exception as e:
        _handle_error("lucanet/extract/workspaces", e)


@router.get("/extract/transaction-types")
def extract_transaction_types(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        data = client.extract_transaction_types()
        return {"data": data, "total": len(data)}
    except Exception as e:
        _handle_error("lucanet/extract/transaction-types", e)


@router.get("/extract/partners")
def extract_partners(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        data = client.extract_partners()
        return {"data": data, "total": len(data)}
    except Exception as e:
        _handle_error("lucanet/extract/partners", e)


@router.get("/extract/exchange-rates")
def extract_exchange_rates(service_id: str = Depends(require_internal_auth)):
    try:
        client = get_lucanet_api_client()
        data = client.extract_exchange_rates()
        return {"data": data, "total": len(data)}
    except Exception as e:
        _handle_error("lucanet/extract/exchange-rates", e)


@router.get("/extract/schema-info")
def extract_schema_info(service_id: str = Depends(require_internal_auth)):
    """Schema drift detection: table names and column lists."""
    try:
        client = get_lucanet_api_client()
        data = client.extract_schema_info()
        return {"tables": data, "total": len(data)}
    except Exception as e:
        _handle_error("lucanet/extract/schema-info", e)
