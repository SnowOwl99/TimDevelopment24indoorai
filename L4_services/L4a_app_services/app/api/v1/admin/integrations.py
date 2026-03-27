"""OAuth integrations admin API. S2S auth: called from L3 Gateway."""
import logging
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.integrations.l4b_client import get_l4b_client
from app.models.database.integrations import OAuthProvider
from app.models.schemas.integrations import (
    OAuthCallbackRequest,
    OAuthProviderResponse,
    OAuthProviderListResponse,
    OAuthProviderCreateRequest,
    OAuthConnectResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/integrations", tags=["admin", "integrations"])


@router.get("", response_model=OAuthProviderListResponse)
async def list_integrations(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> OAuthProviderListResponse:
    try:
        rows = db.query(OAuthProvider).order_by(OAuthProvider.provider_name).all()
        return OAuthProviderListResponse(
            providers=[OAuthProviderResponse.model_validate(r) for r in rows],
            total=len(rows),
        )
    except SQLAlchemyError as e:
        logger.exception("DB error listing OAuth providers: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.post("", response_model=OAuthProviderResponse, status_code=status.HTTP_201_CREATED)
async def create_integration(
    body: OAuthProviderCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> OAuthProviderResponse:
    """Register a new OAuth provider. Secrets (client_id, client_secret) go in Key Vault."""
    existing = db.query(OAuthProvider).filter(OAuthProvider.provider_name == body.provider_name).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Provider already exists")
    try:
        row = OAuthProvider(
            provider_name=body.provider_name,
            display_name=body.display_name,
            token_url=body.token_url,
            authorize_url=body.authorize_url,
            scopes=body.scopes,
            environment=body.environment,
            status="disconnected",
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return OAuthProviderResponse.model_validate(row)
    except SQLAlchemyError as e:
        logger.exception("DB error creating OAuth provider: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.get("/{provider}", response_model=OAuthProviderResponse)
async def get_integration(
    provider: str,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> OAuthProviderResponse:
    row = db.query(OAuthProvider).filter(OAuthProvider.provider_name == provider).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider not found")
    return OAuthProviderResponse.model_validate(row)


@router.post("/{provider}/connect", response_model=OAuthConnectResponse)
async def connect_integration(
    provider: str,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> OAuthConnectResponse:
    """Build and return the real authorize URL by querying L4b for credentials."""
    row = db.query(OAuthProvider).filter(OAuthProvider.provider_name == provider).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider not found")

    l4b = get_l4b_client()
    if not l4b:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="L4b client not configured")

    try:
        oauth_status = await l4b.loket_get_oauth_status()
    except Exception as e:
        logger.exception("Failed to get OAuth status from L4b for %s", provider)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"L4b error: {e}") from e

    authorize_url = oauth_status.get("authorize_url")
    state = oauth_status.get("state", "")

    if not authorize_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="L4b could not build authorize URL (missing client credentials or redirect URI)",
        )

    return OAuthConnectResponse(authorize_url=authorize_url, state=state)


@router.post("/{provider}/exchange-code")
async def exchange_code(
    provider: str,
    body: OAuthCallbackRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> dict:
    """Exchange authorization code for tokens via L4b, then update provider status."""
    row = db.query(OAuthProvider).filter(OAuthProvider.provider_name == provider).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider not found")

    l4b = get_l4b_client()
    if not l4b:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="L4b client not configured")

    try:
        result = await l4b.loket_exchange_code(code=body.code, state=body.state)
    except Exception as e:
        logger.exception("Token exchange failed for %s", provider)
        row.status = "error"
        row.error_message = str(e)[:500]
        db.commit()
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Token exchange failed: {e}") from e

    from datetime import datetime, timezone, timedelta
    expires_in = result.get("expires_in", 3600)
    row.status = "connected"
    row.error_message = None
    row.last_refreshed_at = datetime.now(timezone.utc)
    row.token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    db.commit()

    return {"ok": True, "provider": provider, "status": "connected"}


@router.post("/{provider}/disconnect")
async def disconnect_integration(
    provider: str,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> dict:
    """Mark provider as disconnected. Tokens remain in Key Vault until overwritten."""
    row = db.query(OAuthProvider).filter(OAuthProvider.provider_name == provider).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider not found")
    try:
        row.status = "disconnected"
        row.error_message = None
        db.commit()
        return {"status": "disconnected", "provider": provider}
    except SQLAlchemyError as e:
        logger.exception("DB error disconnecting provider: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.post("/{provider}/refresh")
async def refresh_integration(
    provider: str,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> dict:
    """Force token refresh via L4b. L4b must expose OAuth refresh endpoint."""
    l4b = get_l4b_client()
    if not l4b:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="L4b client not configured")
    # L4b may not have OAuth refresh endpoint yet - placeholder
    try:
        # await l4b.refresh_oauth_token(provider)  # To be implemented in L4b
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="OAuth refresh via L4b not yet implemented",
        )
    except HTTPException:
        raise
