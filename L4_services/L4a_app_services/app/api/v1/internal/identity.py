"""Identity sync API endpoints."""
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.schemas import (
    IdentitySyncRequest,
    IdentitySyncResponse,
    IdentityEffectiveRequest,
    IdentityEffectiveResponse,
)
from app.services.identity.effective_service import IdentityEffectiveService
from app.services.identity.sync_service import IdentitySyncService

router = APIRouter(prefix="/internal/identity", tags=["internal", "identity"])


@router.post("/sync", response_model=IdentitySyncResponse, status_code=status.HTTP_200_OK)
async def sync_identity(
    request: IdentitySyncRequest,
    req: Request,
    service_id: str = Depends(require_internal_auth),  # Validate internal token
    db: Session = Depends(get_db),
) -> IdentitySyncResponse:
    """
    Full identity sync endpoint.

    Performs:
    - User upsert (create or update)
    - Entra group membership sync
    - Role and permission resolution
    - Scope merging

    Returns:
        IdentitySyncResponse with AccessProfile
    """
    try:
        return IdentitySyncService.sync_identity(db=db, request=request)
    except Exception as e:
        # Print full traceback for debugging
        import traceback
        print("=" * 80)
        print("FULL TRACEBACK FROM SERVICE:")
        print("=" * 80)
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Identity sync failed: {str(e)}",
        ) from e


@router.get("/effective", response_model=IdentityEffectiveResponse, status_code=status.HTTP_200_OK)
async def get_effective_identity(
    req: Request,
    user_id: str | None = None,
    entra_oid: str | None = None,
    correlation_id: str = "unknown",
    ip: str | None = None,
    user_agent: str | None = None,
    service_id: str = Depends(require_internal_auth),  # Validate internal token
    db: Session = Depends(get_db),
) -> IdentityEffectiveResponse:
    """
    Get effective roles/permissions without full sync.

    Useful for:
    - Refreshing roles mid-session
    - Checking permissions without user upsert
    - Session validation

    Query Parameters:
        user_id: User ID (UUID)
        entra_oid: Entra object ID (UUID) - used if user_id not provided
        correlation_id: Request correlation ID
        ip: Client IP address
        user_agent: User agent string

    Returns:
        IdentityEffectiveResponse with AccessProfile

    Raises:
        404: If user not found
    """
    from uuid import UUID

    from app.models.schemas import RequestContext

    # Build request object from query parameters
    request = IdentityEffectiveRequest(
        user_id=UUID(user_id) if user_id else None,
        entra_oid=UUID(entra_oid) if entra_oid else None,
        request_context=RequestContext(
            correlation_id=correlation_id,
            ip=ip,
            user_agent=user_agent,
        ),
    )

    try:
        return IdentityEffectiveService.get_effective_identity(db=db, request=request)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e),
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to get effective identity: {str(e)}",
        )

