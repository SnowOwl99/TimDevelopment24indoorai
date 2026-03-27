"""Abstract base for token storage backends."""
from abc import ABC, abstractmethod
from typing import Optional

from app.services.oauth_token_manager.models import OAuthTokens


class TokenStore(ABC):
    """Abstract token store. Implementations handle actual secret storage."""

    @abstractmethod
    def get_tokens(self, provider: str) -> Optional[OAuthTokens]:
        """Read access + refresh tokens for a provider."""
        ...

    @abstractmethod
    def set_tokens(self, provider: str, tokens: OAuthTokens) -> None:
        """Write tokens for a provider."""
        ...

    @abstractmethod
    def get_client_credentials(self, provider: str) -> tuple[str, str]:
        """Return (client_id, client_secret) for a provider."""
        ...

    @abstractmethod
    def delete_tokens(self, provider: str) -> None:
        """Remove all tokens for a provider (disconnect)."""
        ...
