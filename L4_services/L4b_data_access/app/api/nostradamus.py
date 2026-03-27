"""
Nostradamus BI API endpoints.

Provides internal endpoints for L5d workers to fetch data from Nostradamus.
All endpoints require S2S authentication.
"""

import logging
from typing import Optional, List, Dict, Any
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from app.core.s2s_auth import require_internal_auth
from app.clients.nostradamus import get_nostradamus_client

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/nostradamus", tags=["nostradamus"])


class NostradamusResponse(BaseModel):
    """Response model for Nostradamus data."""
    data: List[Dict[str, Any]]
    element: str
    count: int


@router.get("/offices", response_model=NostradamusResponse)
async def get_offices(
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """
    Fetch offices/filial data from Nostradamus.
    
    Requires S2S authentication.
    """
    try:
        client = get_nostradamus_client()
        data = client.fetch("offices")
        
        return NostradamusResponse(
            data=data,
            element="offices",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching offices: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching offices: {str(e)}",
        )


@router.get("/departments", response_model=NostradamusResponse)
async def get_departments(
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch departments/afdeling data from Nostradamus."""
    try:
        client = get_nostradamus_client()
        data = client.fetch("departments")
        
        return NostradamusResponse(
            data=data,
            element="departments",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching departments: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching departments: {str(e)}",
        )


@router.get("/teams", response_model=NostradamusResponse)
async def get_teams(
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch teams data from Nostradamus."""
    try:
        client = get_nostradamus_client()
        data = client.fetch("teams")
        
        return NostradamusResponse(
            data=data,
            element="teams",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching teams: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching teams: {str(e)}",
        )


@router.get("/functions", response_model=NostradamusResponse)
async def get_functions(
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch functions/functie data from Nostradamus."""
    try:
        client = get_nostradamus_client()
        data = client.fetch("functions")
        
        return NostradamusResponse(
            data=data,
            element="functions",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching functions: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching functions: {str(e)}",
        )


@router.get("/contracts", response_model=NostradamusResponse)
async def get_contracts(
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch contracts (Contracten) from Nostradamus. Canonical source for contract_week_hours, contract_type, profile, cao."""
    try:
        client = get_nostradamus_client()
        data = client.fetch("contracts")
        return NostradamusResponse(
            data=data,
            element="contracts",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching contracts: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching contracts: {str(e)}",
        )


@router.get("/staff", response_model=NostradamusResponse)
async def get_staff(
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch staff/employees data from Nostradamus. skipCustomParams=0 for custom fields (VOG, BHV, etc.)."""
    try:
        client = get_nostradamus_client()
        data = client.fetch("staff", filters={"skipCustomParams": "0"})
        
        return NostradamusResponse(
            data=data,
            element="staff",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching staff: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching staff: {str(e)}",
        )


@router.get("/hours", response_model=NostradamusResponse)
async def get_hours(
    date_from: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch worked hours/uren data from Nostradamus."""
    try:
        client = get_nostradamus_client()
        filters = {}
        if date_from:
            filters["date_from"] = date_from
        if date_to:
            filters["date_to"] = date_to
        
        data = client.fetch("hours", filters=filters if filters else None)
        
        return NostradamusResponse(
            data=data,
            element="hours",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching hours: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching hours: {str(e)}",
        )


@router.get("/planning", response_model=NostradamusResponse)
async def get_planning(
    date_from: Optional[str] = Query(None, description="Start date (YYYY-MM-DD), sent as start to API"),
    date_to: Optional[str] = Query(None, description="End date (YYYY-MM-DD), sent as end to API"),
    state: Optional[int] = Query(None, description="Publication filter: 0=unpublished, 1=published, 2=both (default API behaviour)"),
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch scheduled shifts/rooster data from Nostradamus (element=planning; filters: start, end, state)."""
    try:
        client = get_nostradamus_client()
        filters = {}
        if date_from:
            filters["date_from"] = date_from
        if date_to:
            filters["date_to"] = date_to
        if state is not None:
            filters["state"] = str(state)
        
        data = client.fetch("planning", filters=filters if filters else None)
        # Log raw first record so we can see exactly what Nostradamus returns (keys, types, values)
        if data:
            first = data[0]
            logger.info(
                "Nostradamus planning raw (first record): keys=%s | planning_start=%r (type=%s) planning_end=%r (type=%s) planning_date=%r",
                list(first.keys()),
                first.get("planning_start"),
                type(first.get("planning_start")).__name__,
                first.get("planning_end"),
                type(first.get("planning_end")).__name__,
                first.get("planning_date"),
            )
            logger.debug("Nostradamus planning raw first record full: %s", first)
        
        return NostradamusResponse(
            data=data,
            element="planning",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching planning: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching planning: {str(e)}",
        )


@router.get("/sickness", response_model=NostradamusResponse)
async def get_sickness(
    date_from: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch sickness/ziekte data from Nostradamus."""
    try:
        client = get_nostradamus_client()
        filters = {}
        if date_from:
            filters["date_from"] = date_from
        if date_to:
            filters["date_to"] = date_to
        
        data = client.fetch("sickness", filters=filters if filters else None)
        
        return NostradamusResponse(
            data=data,
            element="sickness",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching sickness: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching sickness: {str(e)}",
        )


@router.get("/freedays", response_model=NostradamusResponse)
async def get_freedays(
    date_from: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch leave/vrije dagen data from Nostradamus."""
    try:
        client = get_nostradamus_client()
        filters = {}
        if date_from:
            filters["date_from"] = date_from
        if date_to:
            filters["date_to"] = date_to
        
        data = client.fetch("freedays", filters=filters if filters else None)
        
        return NostradamusResponse(
            data=data,
            element="freedays",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching freedays: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching freedays: {str(e)}",
        )


@router.get("/summaries", response_model=NostradamusResponse)
async def get_summaries(
    date_from: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch daily revenue/omzet summaries from Nostradamus."""
    try:
        client = get_nostradamus_client()
        filters = {}
        if date_from:
            filters["date_from"] = date_from
        if date_to:
            filters["date_to"] = date_to
        
        data = client.fetch("summaries", filters=filters if filters else None)
        
        return NostradamusResponse(
            data=data,
            element="summaries",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching summaries: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching summaries: {str(e)}",
        )


@router.get("/guest-types", response_model=NostradamusResponse)
async def get_guest_types(
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch guest types/gast typen catalog from Nostradamus."""
    try:
        client = get_nostradamus_client()
        data = client.fetch("guest-types")
        
        return NostradamusResponse(
            data=data,
            element="guest-types",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching guest-types: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching guest-types: {str(e)}",
        )


@router.get("/turnover", response_model=NostradamusResponse)
async def get_turnover(
    date_from: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch article-level turnover data from Nostradamus. Requires Nostradamus artikeladvies or inkoop module."""
    try:
        client = get_nostradamus_client()
        filters = {}
        if date_from:
            filters["date_from"] = date_from
        if date_to:
            filters["date_to"] = date_to
        
        data = client.fetch("turnover", filters=filters if filters else None)
        
        return NostradamusResponse(
            data=data,
            element="turnover",
            count=len(data),
        )
    except httpx.HTTPStatusError as e:
        if e.response.status_code == 500:
            logger.warning(
                "Nostradamus returned 500 for turnover (tenant may lack artikeladvies/inkoop module): %s",
                e.response.url,
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={
                    "message": "Turnover endpoint unavailable. Nostradamus may require the artikeladvies or inkoop module.",
                    "code": "UPSTREAM_UNAVAILABLE",
                },
            ) from e
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"message": str(e), "code": "UPSTREAM_ERROR"},
        ) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching turnover: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching turnover: {str(e)}",
        )


@router.get("/cumulative", response_model=NostradamusResponse)
async def get_cumulative(
    date_from: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch cumulative hour balances (overuren, verlof, compensatie) from Nostradamus."""
    try:
        client = get_nostradamus_client()
        filters = {}
        if date_from:
            filters["date_from"] = date_from
        if date_to:
            filters["date_to"] = date_to

        data = client.fetch("cumulative", filters=filters if filters else None)

        return NostradamusResponse(
            data=data,
            element="cumulative",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching cumulative: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching cumulative: {str(e)}",
        )


@router.get("/prognosis", response_model=NostradamusResponse)
async def get_prognosis(
    date_from: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    service_id: str = Depends(require_internal_auth),
) -> NostradamusResponse:
    """Fetch forecasted guests/spending data from Nostradamus."""
    try:
        client = get_nostradamus_client()
        filters = {}
        if date_from:
            filters["date_from"] = date_from
        if date_to:
            filters["date_to"] = date_to
        
        data = client.fetch("prognosis", filters=filters if filters else None)
        
        return NostradamusResponse(
            data=data,
            element="prognosis",
            count=len(data),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
    except Exception as e:
        logger.error(f"Error fetching prognosis: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching prognosis: {str(e)}",
        )

