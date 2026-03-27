"""
SpendCloud BigQuery proxy router.

Exposes raw BigQuery data for L5d sync workers to consume.
These endpoints proxy directly to BigQuery — NOT for frontend use.
Frontend reads go through appdb_spendcloud.py (local DB).
"""

import logging
from fastapi import APIRouter, Depends, HTTPException

from app.core.s2s_auth import require_internal_auth
from app.clients.spend_cloud_bigquery import get_spend_cloud_bq_client

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/spend-cloud",
    tags=["spend-cloud"],
    dependencies=[Depends(require_internal_auth)],
)


def _require_client():
    client = get_spend_cloud_bq_client()
    if client is None:
        raise HTTPException(status_code=503, detail="SpendCloud BigQuery client not configured")
    return client


@router.get("/health")
async def health():
    client = get_spend_cloud_bq_client()
    if client is None:
        return {"status": "unconfigured"}
    ok = client.test_connection()
    return {"status": "healthy" if ok else "unhealthy"}


@router.get("/administrations")
async def get_administrations(client=Depends(_require_client)):
    """Fetch all administrations from BigQuery."""
    try:
        data = client.fetch_administrations()
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch administrations from BigQuery")
        raise HTTPException(status_code=502, detail=f"BigQuery error: {e}")


@router.get("/invoice-statuses")
async def get_invoice_statuses(client=Depends(_require_client)):
    """Fetch all invoice statuses from BigQuery."""
    try:
        data = client.fetch_invoice_statuses()
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch invoice statuses from BigQuery")
        raise HTTPException(status_code=502, detail=f"BigQuery error: {e}")


@router.get("/relations")
async def get_relations(client=Depends(_require_client)):
    """Fetch all creditor/vendor relations from BigQuery."""
    try:
        data = client.fetch_relations()
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch relations from BigQuery")
        raise HTTPException(status_code=502, detail=f"BigQuery error: {e}")


@router.get("/invoices")
async def get_invoices(limit: int = 0, client=Depends(_require_client)):
    """Fetch invoice headers from BigQuery."""
    try:
        data = client.fetch_invoices(limit=limit)
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch invoices from BigQuery")
        raise HTTPException(status_code=502, detail=f"BigQuery error: {e}")


@router.get("/invoice-lines")
async def get_invoice_lines(limit: int = 0, client=Depends(_require_client)):
    """Fetch invoice line items from BigQuery."""
    try:
        data = client.fetch_invoice_lines(limit=limit)
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch invoice lines from BigQuery")
        raise HTTPException(status_code=502, detail=f"BigQuery error: {e}")
