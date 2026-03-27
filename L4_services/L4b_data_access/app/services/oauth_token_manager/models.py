"""Data models for the OAuth token manager."""
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional


@dataclass
class OAuthTokens:
    """Container for OAuth2 tokens."""
    access_token: str
    refresh_token: str
    expires_at: Optional[datetime] = None
    token_type: str = "Bearer"


@dataclass
class ProviderConfig:
    """Configuration for an OAuth2 provider."""
    provider_name: str
    display_name: str
    token_url: str
    authorize_url: str = ""
    scopes: str = ""
    environment: str = "production"


@dataclass
class CachedToken:
    """In-memory cached access token with expiry."""
    access_token: str
    expires_at: datetime
    provider_name: str
