"""Azure Key Vault-backed token store for production."""
import logging
from typing import Optional

from app.services.oauth_token_manager.models import OAuthTokens
from app.services.oauth_token_manager.store import TokenStore

logger = logging.getLogger(__name__)

_SECRET_PREFIX = "oauth"


def _secret_name(provider: str, key: str) -> str:
    return f"{_SECRET_PREFIX}-{provider}-{key}"


class KeyVaultTokenStore(TokenStore):
    """Reads/writes OAuth tokens from Azure Key Vault.

    Secret naming convention:
        oauth-{provider}-access-token
        oauth-{provider}-refresh-token
        oauth-{provider}-client-id
        oauth-{provider}-client-secret
    """

    def __init__(self, vault_url: str) -> None:
        from azure.identity import DefaultAzureCredential
        from azure.keyvault.secrets import SecretClient

        credential = DefaultAzureCredential()
        self._client = SecretClient(vault_url=vault_url, credential=credential)
        logger.info("KeyVaultTokenStore initialized for %s", vault_url)

    def _get_secret(self, name: str) -> Optional[str]:
        try:
            secret = self._client.get_secret(name)
            return secret.value
        except Exception:
            logger.debug("Secret %s not found in Key Vault", name)
            return None

    def _set_secret(self, name: str, value: str) -> None:
        self._client.set_secret(name, value)

    def get_tokens(self, provider: str) -> Optional[OAuthTokens]:
        access = self._get_secret(_secret_name(provider, "access-token"))
        refresh = self._get_secret(_secret_name(provider, "refresh-token"))
        if not access or not refresh:
            return None
        return OAuthTokens(access_token=access, refresh_token=refresh)

    def set_tokens(self, provider: str, tokens: OAuthTokens) -> None:
        self._set_secret(_secret_name(provider, "access-token"), tokens.access_token)
        self._set_secret(_secret_name(provider, "refresh-token"), tokens.refresh_token)
        logger.info("Stored tokens for provider %s in Key Vault", provider)

    def get_client_credentials(self, provider: str) -> tuple[str, str]:
        client_id = self._get_secret(_secret_name(provider, "client-id"))
        client_secret = self._get_secret(_secret_name(provider, "client-secret"))
        if not client_id or not client_secret:
            raise ValueError(f"Client credentials not found in Key Vault for provider '{provider}'")
        return client_id, client_secret

    def delete_tokens(self, provider: str) -> None:
        for key in ("access-token", "refresh-token"):
            name = _secret_name(provider, key)
            try:
                self._client.begin_delete_secret(name)
                logger.info("Deleted secret %s from Key Vault", name)
            except Exception:
                logger.warning("Failed to delete secret %s (may not exist)", name)
