"""Pydantic schemas for OAuth integration API contracts."""
from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field


class OAuthProviderResponse(BaseModel):
    """OAuth provider status for admin UI."""
    provider_id: UUID
    provider_name: str
    display_name: str
    token_url: str
    authorize_url: Optional[str] = None
    scopes: Optional[str] = None
    environment: str
    status: str
    last_refreshed_at: Optional[datetime] = None
    token_expires_at: Optional[datetime] = None
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class OAuthProviderListResponse(BaseModel):
    """List of OAuth providers."""
    providers: list[OAuthProviderResponse]
    total: int


class OAuthConnectResponse(BaseModel):
    """Response for initiating an OAuth connection."""
    authorize_url: str
    state: str


class OAuthCallbackRequest(BaseModel):
    """Request for handling OAuth callback."""
    code: str = Field(..., description="Authorization code from provider")
    state: str = Field(..., description="State parameter for CSRF verification")


class OAuthProviderCreateRequest(BaseModel):
    """Create a new OAuth provider (metadata only; secrets live in Key Vault)."""
    provider_name: str = Field(..., min_length=1, max_length=50, pattern="^[a-z0-9_-]+$")
    display_name: str = Field(..., min_length=1, max_length=200)
    token_url: str = Field(..., min_length=1, max_length=500)
    authorize_url: Optional[str] = Field(None, max_length=500)
    scopes: Optional[str] = Field(None, max_length=500)
    environment: str = Field(default="production", pattern="^(production|acceptance|development)$")


class OAuthProviderUpdateRequest(BaseModel):
    """Update provider configuration."""
    display_name: Optional[str] = Field(None, max_length=200)
    scopes: Optional[str] = Field(None, max_length=500)
    environment: Optional[str] = Field(None, pattern="^(production|acceptance|development)$")
