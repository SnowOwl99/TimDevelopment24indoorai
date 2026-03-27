"""LucaNet BI database endpoints.

Star-schema database exported by LucaNet #4042 with 12 tables.

Endpoints:
  - Discovery:   /lucanet/tables, /lucanet/columns, /lucanet/preview
  - Dimensions:  /lucanet/organisations, /lucanet/accounts, etc.
  - Extraction:  /lucanet/extract/* (used by L5d sync pipeline)

Direct fact queries have been removed — financial reporting now uses
pre-aggregated lucanet.* tables in L5a served by L4a /finance/*.
"""

from __future__ import annotations

import logging
import re
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from app.db.connection import execute_lucanet_query
from app.queries import lucanet as Q
from app.security.hmac_auth import require_l6_auth

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/lucanet", tags=["lucanet"])

_SAFE_IDENTIFIER = re.compile(r"^[A-Za-z_][A-Za-z0-9_ ]{0,127}$")


def _validate_identifier(value: str, label: str) -> str:
    if not _SAFE_IDENTIFIER.match(value):
        raise HTTPException(status_code=400, detail=f"Invalid {label}: {value!r}")
    return value


def _serialize_rows(rows: list[dict[str, Any]], *, decimal_as_string: bool = False) -> list[dict[str, Any]]:
    """Convert non-JSON-serializable values.

    Args:
        decimal_as_string: If True, serialize Decimal as str to preserve
            full DECIMAL(28,6) precision for extraction endpoints.
            If False (default), serialize as float for display endpoints.
    """
    out = []
    for row in rows:
        clean: dict[str, Any] = {}
        for k, v in row.items():
            if isinstance(v, (datetime, date)):
                clean[k] = v.isoformat()
            elif isinstance(v, Decimal):
                clean[k] = str(v) if decimal_as_string else float(v)
            elif isinstance(v, bytes):
                clean[k] = v.hex()
            else:
                clean[k] = v
        out.append(clean)
    return out


# ===================================================================
# Discovery endpoints
# ===================================================================

class TableInfo(BaseModel):
    schema_name: str
    table_name: str
    row_count: int

class TablesResponse(BaseModel):
    tables: list[TableInfo]
    total: int

@router.get("/tables", response_model=TablesResponse)
def list_tables(caller: str = Depends(require_l6_auth)):
    rows = execute_lucanet_query(Q.DISCOVER_TABLES)
    tables = [TableInfo(schema_name=str(r["schema_name"]), table_name=str(r["table_name"]),
                        row_count=int(r.get("row_count", 0) or 0)) for r in rows]
    return TablesResponse(tables=tables, total=len(tables))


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
    caller: str = Depends(require_l6_auth),
):
    rows = execute_lucanet_query(Q.DISCOVER_COLUMNS)
    columns = []
    for r in rows:
        sn, tn = str(r["schema_name"]), str(r["table_name"])
        if schema_name and sn.lower() != schema_name.lower():
            continue
        if table_name and tn.lower() != table_name.lower():
            continue
        columns.append(ColumnInfo(
            schema_name=sn, table_name=tn,
            column_name=str(r["column_name"]), data_type=str(r["data_type"]),
            max_length=int(r.get("max_length", 0) or 0), is_nullable=bool(r.get("is_nullable", False)),
        ))
    return ColumnsResponse(columns=columns, total=len(columns))


class PreviewResponse(BaseModel):
    schema_name: str
    table_name: str
    columns: list[str]
    rows: list[dict[str, Any]]
    total: int

@router.get("/preview", response_model=PreviewResponse)
def preview_table(
    schema_name: str = Query("dbo"),
    table_name: str = Query(...),
    row_limit: int = Query(100, ge=1, le=1000),
    caller: str = Depends(require_l6_auth),
):
    schema_name = _validate_identifier(schema_name, "schema")
    table_name = _validate_identifier(table_name, "table")
    sql = Q.TABLE_PREVIEW.format(schema=schema_name, table=table_name)
    rows = execute_lucanet_query(sql, {"row_limit": row_limit})
    col_names = list(rows[0].keys()) if rows else []
    return PreviewResponse(
        schema_name=schema_name, table_name=table_name,
        columns=col_names, rows=_serialize_rows(rows), total=len(rows),
    )


# ===================================================================
# Dimension endpoints (small tables, fully cacheable upstream)
# ===================================================================

@router.get("/organisations")
def list_organisations(caller: str = Depends(require_l6_auth)):
    rows = execute_lucanet_query(Q.ALL_ORGANISATIONS)
    return {"organisations": _serialize_rows(rows), "total": len(rows)}

@router.get("/accounts")
def list_accounts(
    workspace_id: Optional[str] = Query(None, description="Filter by WorkspaceID e.g. 'Balans'"),
    caller: str = Depends(require_l6_auth),
):
    rows = execute_lucanet_query(Q.ALL_ACCOUNTS)
    if workspace_id:
        rows = [r for r in rows if str(r.get("WorkspaceID", "")).lower() == workspace_id.lower()]
    return {"accounts": _serialize_rows(rows), "total": len(rows)}

@router.get("/periods")
def list_periods(caller: str = Depends(require_l6_auth)):
    rows = execute_lucanet_query(Q.ALL_PERIODS)
    return {"periods": _serialize_rows(rows), "total": len(rows)}

@router.get("/data-levels")
def list_data_levels(caller: str = Depends(require_l6_auth)):
    rows = execute_lucanet_query(Q.ALL_DATA_LEVELS)
    return {"data_levels": _serialize_rows(rows), "total": len(rows)}

@router.get("/adjustment-levels")
def list_adjustment_levels(caller: str = Depends(require_l6_auth)):
    rows = execute_lucanet_query(Q.ALL_ADJUSTMENT_LEVELS)
    return {"adjustment_levels": _serialize_rows(rows), "total": len(rows)}

@router.get("/workspaces")
def list_workspaces(caller: str = Depends(require_l6_auth)):
    rows = execute_lucanet_query(Q.ALL_WORKSPACES)
    return {"workspaces": _serialize_rows(rows), "total": len(rows)}

@router.get("/transaction-types")
def list_transaction_types(caller: str = Depends(require_l6_auth)):
    rows = execute_lucanet_query(Q.ALL_TRANSACTION_TYPES)
    return {"transaction_types": _serialize_rows(rows), "total": len(rows)}

@router.get("/partners")
def list_partners(caller: str = Depends(require_l6_auth)):
    rows = execute_lucanet_query(Q.ALL_PARTNERS)
    return {"partners": _serialize_rows(rows), "total": len(rows)}

@router.get("/exchange-rates")
def list_exchange_rates(
    period_from: Optional[str] = Query(None),
    period_to: Optional[str] = Query(None),
    caller: str = Depends(require_l6_auth),
):
    rows = execute_lucanet_query(Q.ALL_EXCHANGE_RATES)
    if period_from:
        rows = [r for r in rows if str(r.get("PeriodID", "")) >= period_from]
    if period_to:
        rows = [r for r in rows if str(r.get("PeriodID", "")) <= period_to]
    return {"exchange_rates": _serialize_rows(rows), "total": len(rows)}

@router.get("/last-export")
def last_export(caller: str = Depends(require_l6_auth)):
    rows = execute_lucanet_query(Q.LAST_EXPORT_INFO)
    if not rows:
        return {"last_export": None}
    return {"last_export": _serialize_rows(rows)[0]}


# ===================================================================
# Extraction endpoints (for nightly sync pipeline — full dumps)
# Decimal values serialized as strings to preserve DECIMAL(28,6) precision.
# ===================================================================

@router.get("/extract/export-info")
def extract_export_info(caller: str = Depends(require_l6_auth)):
    """Pre-flight check: returns the latest export metadata from MetaInfo.

    Workers use this to decide whether to run a sync (compare
    ExportStart with the last known value in SyncLog).
    """
    rows = execute_lucanet_query(Q.EXTRACT_EXPORT_INFO)
    if not rows:
        return {"export_info": None}
    return {"export_info": _serialize_rows(rows, decimal_as_string=True)[0]}


@router.get("/extract/facts")
def extract_facts(
    period_id: str = Query(..., description="PeriodID e.g. '2025-01'"),
    caller: str = Depends(require_l6_auth),
):
    """Full fact extraction for one period (no pagination, no ORDER BY).

    Returns all rows for the given PeriodID. Typical volume is ~157K rows.
    Values are serialized as strings to preserve DECIMAL precision.
    """
    rows = execute_lucanet_query(Q.EXTRACT_FACTS_BY_PERIOD, {"period_id": period_id})
    return {"data": _serialize_rows(rows, decimal_as_string=True), "total": len(rows), "period_id": period_id}


@router.get("/extract/facts-count")
def extract_facts_count(
    period_id: Optional[str] = Query(None, description="PeriodID; omit for total count"),
    caller: str = Depends(require_l6_auth),
):
    """Row count and value sum for reconciliation."""
    if period_id:
        rows = execute_lucanet_query(Q.EXTRACT_FACTS_COUNT_BY_PERIOD, {"period_id": period_id})
    else:
        rows = execute_lucanet_query(Q.EXTRACT_FACTS_TOTAL_COUNT)
    if not rows:
        return {"row_count": 0, "value_sum": "0"}
    row = rows[0]
    return {
        "row_count": int(row.get("row_count") or 0),
        "value_sum": str(row.get("value_sum") or 0),
        "period_id": period_id,
    }


@router.get("/extract/accounts")
def extract_accounts(caller: str = Depends(require_l6_auth)):
    """Full AccountStructure dump for dimension sync."""
    rows = execute_lucanet_query(Q.EXTRACT_ALL_ACCOUNTS)
    return {"data": _serialize_rows(rows, decimal_as_string=True), "total": len(rows)}


@router.get("/extract/organisations")
def extract_organisations(caller: str = Depends(require_l6_auth)):
    """Full OrganisationStructure dump for dimension sync."""
    rows = execute_lucanet_query(Q.EXTRACT_ALL_ORGANISATIONS)
    return {"data": _serialize_rows(rows, decimal_as_string=True), "total": len(rows)}


@router.get("/extract/periods")
def extract_periods(caller: str = Depends(require_l6_auth)):
    """Full Period dump for dimension sync."""
    rows = execute_lucanet_query(Q.EXTRACT_ALL_PERIODS)
    return {"data": _serialize_rows(rows, decimal_as_string=True), "total": len(rows)}


@router.get("/extract/data-levels")
def extract_data_levels(caller: str = Depends(require_l6_auth)):
    """Full DataLevel dump for dimension sync."""
    rows = execute_lucanet_query(Q.EXTRACT_ALL_DATA_LEVELS)
    return {"data": _serialize_rows(rows, decimal_as_string=True), "total": len(rows)}


@router.get("/extract/adjustment-levels")
def extract_adjustment_levels(caller: str = Depends(require_l6_auth)):
    """Full AdjustmentLevel dump for dimension sync."""
    rows = execute_lucanet_query(Q.EXTRACT_ALL_ADJUSTMENT_LEVELS)
    return {"data": _serialize_rows(rows, decimal_as_string=True), "total": len(rows)}


@router.get("/extract/workspaces")
def extract_workspaces(caller: str = Depends(require_l6_auth)):
    """Full Workspace dump for dimension sync."""
    rows = execute_lucanet_query(Q.EXTRACT_ALL_WORKSPACES)
    return {"data": _serialize_rows(rows, decimal_as_string=True), "total": len(rows)}


@router.get("/extract/transaction-types")
def extract_transaction_types(caller: str = Depends(require_l6_auth)):
    """Full TransactionTypeStructure dump for dimension sync."""
    rows = execute_lucanet_query(Q.EXTRACT_ALL_TRANSACTION_TYPES)
    return {"data": _serialize_rows(rows, decimal_as_string=True), "total": len(rows)}


@router.get("/extract/partners")
def extract_partners(caller: str = Depends(require_l6_auth)):
    """Full PartnerStructure dump for dimension sync."""
    rows = execute_lucanet_query(Q.EXTRACT_ALL_PARTNERS)
    return {"data": _serialize_rows(rows, decimal_as_string=True), "total": len(rows)}


@router.get("/extract/exchange-rates")
def extract_exchange_rates(caller: str = Depends(require_l6_auth)):
    """Full ExchangeRate dump for dimension sync."""
    rows = execute_lucanet_query(Q.EXTRACT_ALL_EXCHANGE_RATES)
    return {"data": _serialize_rows(rows, decimal_as_string=True), "total": len(rows)}


@router.get("/extract/schema-info")
def extract_schema_info(caller: str = Depends(require_l6_auth)):
    """Schema drift detection: table names and column lists."""
    rows = execute_lucanet_query(Q.EXTRACT_SCHEMA_INFO)
    return {"tables": _serialize_rows(rows), "total": len(rows)}
