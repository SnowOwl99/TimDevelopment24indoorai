"""
Bureau de Wit internal data-access endpoints.

These endpoints are internal-only (S2S) and expose BDW pages to workers.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.clients.bureau_de_wit import get_bureau_de_wit_client
from app.core.s2s_auth import require_internal_auth

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/bdw", tags=["bureau-de-wit"])


def _handle_error(prefix: str, error: Exception) -> None:
    if isinstance(error, ValueError):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(error),
        ) from error
    if isinstance(error, httpx.HTTPStatusError):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"{prefix}: upstream returned {error.response.status_code}",
        ) from error
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"{prefix}: {str(error)}",
    ) from error


@router.get("/getaudits")
async def get_audits(
    maxnumberofaudits: int = Query(40, ge=1, le=500),
    continueat: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Fetch one audits page from Bureau de Wit."""
    try:
        client = get_bureau_de_wit_client()
        return client.fetch_page(
            endpoint="/getaudits",
            continueat=continueat,
            page_size_param_name="maxnumberofaudits",
            page_size=maxnumberofaudits,
        )
    except Exception as e:
        logger.error("Error fetching BDW audits for service %s: %s", service_id, e, exc_info=True)
        _handle_error("Error fetching BDW audits", e)


@router.get("/getlabresults")
async def get_labresults(
    maxnumberoflabreports: int = Query(40, ge=1, le=500),
    continueat: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Fetch one labresults page from Bureau de Wit."""
    try:
        client = get_bureau_de_wit_client()
        return client.fetch_page(
            endpoint="/getlabresults",
            continueat=continueat,
            page_size_param_name="maxnumberoflabreports",
            page_size=maxnumberoflabreports,
        )
    except Exception as e:
        logger.error("Error fetching BDW labresults for service %s: %s", service_id, e, exc_info=True)
        _handle_error("Error fetching BDW labresults", e)
