"""Local file-backed token store for development."""
import json
import logging
import os
from pathlib import Path
from typing import Optional

from app.services.oauth_token_manager.models import OAuthTokens
from app.services.oauth_token_manager.store import TokenStore

logger = logging.getLogger(__name__)


class DevFileTokenStore(TokenStore):
    """Reads/writes OAuth tokens from a local JSON file or env vars.

    JSON structure:
    {
        "loket": {
            "client_id": "...",
            "client_secret": "...",
            "access_token": "...",
            "refresh_token": "..."
        }
    }
    """

    def __init__(self, file_path: str = "") -> None:
        self._file_path = Path(file_path) if file_path else None
        self._data: dict = {}
        if self._file_path and self._file_path.exists():
            with open(self._file_path) as f:
                self._data = json.load(f)
            logger.info("DevFileTokenStore loaded from %s", self._file_path)
        else:
            logger.info("DevFileTokenStore using environment variables (no token file found)")

    def _save(self) -> None:
        if self._file_path:
            self._file_path.parent.mkdir(parents=True, exist_ok=True)
            with open(self._file_path, "w") as f:
                json.dump(self._data, f, indent=2)

    def get_tokens(self, provider: str) -> Optional[OAuthTokens]:
        provider_data = self._data.get(provider, {})
        access = provider_data.get("access_token") or os.environ.get(f"{provider.upper()}_ACCESS_TOKEN", "")
        refresh = provider_data.get("refresh_token") or os.environ.get(f"{provider.upper()}_REFRESH_TOKEN", "")
        if not refresh:
            return None
        return OAuthTokens(access_token=access or "", refresh_token=refresh)

    def set_tokens(self, provider: str, tokens: OAuthTokens) -> None:
        if provider not in self._data:
            self._data[provider] = {}
        self._data[provider]["access_token"] = tokens.access_token
        self._data[provider]["refresh_token"] = tokens.refresh_token
        self._save()
        logger.info("Stored tokens for provider %s in dev file", provider)

    def get_client_credentials(self, provider: str) -> tuple[str, str]:
        provider_data = self._data.get(provider, {})
        client_id = provider_data.get("client_id") or os.environ.get(f"{provider.upper()}_CLIENT_ID", "")
        client_secret = provider_data.get("client_secret") or os.environ.get(f"{provider.upper()}_CLIENT_SECRET", "")
        if not client_id or not client_secret:
            raise ValueError(
                f"Client credentials not found for provider '{provider}'. "
                f"Set {provider.upper()}_CLIENT_ID and {provider.upper()}_CLIENT_SECRET env vars or add to token file."
            )
        return client_id, client_secret

    def delete_tokens(self, provider: str) -> None:
        if provider in self._data:
            self._data[provider].pop("access_token", None)
            self._data[provider].pop("refresh_token", None)
            self._save()
            logger.info("Deleted tokens for provider %s from dev file", provider)
