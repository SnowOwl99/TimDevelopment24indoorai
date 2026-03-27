"""Generic OAuth2 token manager with distributed lock coordination.

Handles token refresh for any OAuth2 provider. Secrets live in a pluggable
TokenStore (Key Vault for prod, local file for dev). Coordination metadata
(lock, status, expiry) lives in integrations.OAuthProviders in the App DB.
"""
import logging
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

import httpx

from app.services.oauth_token_manager.models import CachedToken, OAuthTokens, ProviderConfig
from app.services.oauth_token_manager.store import TokenStore

logger = logging.getLogger(__name__)

_TOKEN_BUFFER_SECONDS = 60
_LOCK_DURATION_SECONDS = 30
_LOCK_WAIT_SECONDS = 5
_LOCK_WAIT_RETRIES = 3


class OAuthTokenManager:
    """Provider-agnostic OAuth2 token manager.

    - In-memory cache avoids hitting Key Vault on every request.
    - DB-based distributed lock prevents double-refresh across replicas.
    - Pluggable TokenStore for secret storage.
    """

    def __init__(self, store: TokenStore, db_url: str = "") -> None:
        self._store = store
        self._db_url = db_url
        self._cache: dict[str, CachedToken] = {}
        self._locks: dict[str, threading.Lock] = {}
        self._global_lock = threading.Lock()
        self._http = httpx.Client(timeout=30.0)

    def _get_lock(self, provider: str) -> threading.Lock:
        with self._global_lock:
            if provider not in self._locks:
                self._locks[provider] = threading.Lock()
            return self._locks[provider]

    def get_access_token(self, provider: str) -> str:
        """Get a valid access token, refreshing if necessary."""
        cached = self._cache.get(provider)
        if cached and cached.expires_at > datetime.now(timezone.utc):
            return cached.access_token

        lock = self._get_lock(provider)
        with lock:
            cached = self._cache.get(provider)
            if cached and cached.expires_at > datetime.now(timezone.utc):
                return cached.access_token

            tokens = self._store.get_tokens(provider)
            if not tokens:
                raise ValueError(f"No tokens found for provider '{provider}'. Connect via admin UI first.")

            if tokens.expires_at and tokens.expires_at > datetime.now(timezone.utc) + timedelta(seconds=_TOKEN_BUFFER_SECONDS):
                self._update_cache(provider, tokens.access_token, tokens.expires_at)
                return tokens.access_token

            return self._refresh_tokens(provider)

    def force_refresh(self, provider: str) -> str:
        """Evict cache and force a token refresh."""
        self._cache.pop(provider, None)
        lock = self._get_lock(provider)
        with lock:
            return self._refresh_tokens(provider)

    def store_initial_tokens(
        self,
        provider: str,
        access_token: str,
        refresh_token: str,
        expires_in: int = 3600,
    ) -> None:
        """Store tokens after OAuth code exchange."""
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
        tokens = OAuthTokens(
            access_token=access_token,
            refresh_token=refresh_token,
            expires_at=expires_at,
        )
        self._store.set_tokens(provider, tokens)
        self._update_cache(provider, access_token, expires_at)
        self._update_provider_status(provider, "connected", expires_at=expires_at)
        logger.info("Stored initial tokens for provider %s (expires in %ds)", provider, expires_in)

    def get_provider_status(self, provider: str) -> dict:
        """Get provider status from DB for admin UI."""
        return self._read_provider_row(provider) or {
            "provider_name": provider,
            "status": "unknown",
        }

    def list_providers(self) -> list[dict]:
        """List all registered providers from DB."""
        return self._list_provider_rows()

    def _refresh_tokens(self, provider: str) -> str:
        """Perform the actual token refresh with distributed lock."""
        if not self._acquire_db_lock(provider):
            for _ in range(_LOCK_WAIT_RETRIES):
                time.sleep(_LOCK_WAIT_SECONDS)
                tokens = self._store.get_tokens(provider)
                if tokens and tokens.expires_at and tokens.expires_at > datetime.now(timezone.utc):
                    self._update_cache(provider, tokens.access_token, tokens.expires_at)
                    return tokens.access_token
            raise RuntimeError(f"Could not acquire refresh lock for provider '{provider}' and no fresh token available")

        try:
            tokens = self._store.get_tokens(provider)
            if not tokens:
                raise ValueError(f"No tokens found for provider '{provider}'")

            client_id, client_secret = self._store.get_client_credentials(provider)
            provider_row = self._read_provider_row(provider)
            if not provider_row:
                raise ValueError(f"Provider '{provider}' not registered in database")

            token_url = provider_row.get("token_url", "")
            if not token_url:
                raise ValueError(f"No token_url configured for provider '{provider}'")

            response = self._http.post(
                token_url,
                data={
                    "grant_type": "refresh_token",
                    "refresh_token": tokens.refresh_token,
                    "client_id": client_id,
                    "client_secret": client_secret,
                },
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
            response.raise_for_status()
            data = response.json()

            new_access = data["access_token"]
            new_refresh = data.get("refresh_token", tokens.refresh_token)
            expires_in = data.get("expires_in", 3600)
            expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)

            new_tokens = OAuthTokens(
                access_token=new_access,
                refresh_token=new_refresh,
                expires_at=expires_at,
            )
            self._store.set_tokens(provider, new_tokens)
            self._update_cache(provider, new_access, expires_at)
            self._update_provider_status(provider, "connected", expires_at=expires_at)

            logger.info("Refreshed tokens for provider %s (expires in %ds)", provider, expires_in)
            return new_access

        except Exception as e:
            logger.exception("Token refresh failed for provider %s", provider)
            self._update_provider_status(provider, "error", error_message=str(e))
            raise
        finally:
            self._release_db_lock(provider)

    def _update_cache(self, provider: str, access_token: str, expires_at: datetime) -> None:
        buffer = timedelta(seconds=_TOKEN_BUFFER_SECONDS)
        self._cache[provider] = CachedToken(
            access_token=access_token,
            expires_at=expires_at - buffer,
            provider_name=provider,
        )

    # --- DB coordination methods ---
    # These use raw SQL to avoid importing L4a's SQLAlchemy models into L4b.

    def _get_db_connection(self):
        if not self._db_url:
            return None
        import pyodbc
        try:
            conn_str = self._db_url
            if conn_str.startswith("mssql+pyodbc://"):
                from urllib.parse import urlparse, unquote, parse_qs
                parsed = urlparse(conn_str)
                user = unquote(parsed.username or "")
                pwd = unquote(parsed.password or "")
                host = parsed.hostname or ""
                port = parsed.port or 1433
                db = (parsed.path or "").lstrip("/")
                qs = parse_qs(parsed.query)
                driver = qs.get("driver", ["ODBC Driver 18 for SQL Server"])[0].replace("+", " ")
                encrypt = qs.get("Encrypt", ["yes"])[0]
                trust = qs.get("TrustServerCertificate", ["no"])[0]
                conn_str = (
                    f"DRIVER={{{driver}}};SERVER={host},{port};DATABASE={db};"
                    f"UID={user};PWD={pwd};Encrypt={encrypt};TrustServerCertificate={trust}"
                )
            return pyodbc.connect(conn_str, autocommit=True)
        except Exception:
            logger.warning("Could not connect to App DB for token coordination — proceeding without DB lock")
            return None

    def _acquire_db_lock(self, provider: str) -> bool:
        conn = self._get_db_connection()
        if not conn:
            return True  # No DB = dev mode, always succeed
        try:
            cursor = conn.cursor()
            now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
            lock_until = (datetime.now(timezone.utc) + timedelta(seconds=_LOCK_DURATION_SECONDS)).strftime("%Y-%m-%d %H:%M:%S")
            cursor.execute(
                "UPDATE integrations.OAuthProviders "
                "SET RefreshLockUntil = ? "
                "WHERE ProviderName = ? AND (RefreshLockUntil IS NULL OR RefreshLockUntil < ?)",
                lock_until, provider, now,
            )
            return cursor.rowcount == 1
        except Exception:
            logger.exception("Failed to acquire DB lock for %s", provider)
            return True  # Proceed without lock on DB error
        finally:
            conn.close()

    def _release_db_lock(self, provider: str) -> None:
        conn = self._get_db_connection()
        if not conn:
            return
        try:
            cursor = conn.cursor()
            cursor.execute(
                "UPDATE integrations.OAuthProviders SET RefreshLockUntil = NULL WHERE ProviderName = ?",
                provider,
            )
        except Exception:
            logger.exception("Failed to release DB lock for %s", provider)
        finally:
            conn.close()

    def _update_provider_status(
        self,
        provider: str,
        status: str,
        expires_at: Optional[datetime] = None,
        error_message: Optional[str] = None,
    ) -> None:
        conn = self._get_db_connection()
        if not conn:
            return
        try:
            cursor = conn.cursor()
            now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
            exp_str = expires_at.strftime("%Y-%m-%d %H:%M:%S") if expires_at else None
            cursor.execute(
                "UPDATE integrations.OAuthProviders "
                "SET Status = ?, LastRefreshedAt = ?, TokenExpiresAt = ?, ErrorMessage = ?, UpdatedAt = ? "
                "WHERE ProviderName = ?",
                status, now, exp_str, error_message, now, provider,
            )
        except Exception:
            logger.exception("Failed to update provider status for %s", provider)
        finally:
            conn.close()

    def _read_provider_row(self, provider: str) -> Optional[dict]:
        conn = self._get_db_connection()
        if not conn:
            return None
        try:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT ProviderId, ProviderName, DisplayName, TokenUrl, AuthorizeUrl, "
                "Scopes, Environment, Status, LastRefreshedAt, TokenExpiresAt, ErrorMessage "
                "FROM integrations.OAuthProviders WHERE ProviderName = ?",
                provider,
            )
            row = cursor.fetchone()
            if not row:
                return None
            columns = [col[0] for col in cursor.description]
            return {
                col.lower().replace("providerid", "provider_id")
                    .replace("providername", "provider_name")
                    .replace("displayname", "display_name")
                    .replace("tokenurl", "token_url")
                    .replace("authorizeurl", "authorize_url")
                    .replace("lastrefreshedat", "last_refreshed_at")
                    .replace("tokenexpiresat", "token_expires_at")
                    .replace("errormessage", "error_message"): val
                for col, val in zip(columns, row)
            }
        except Exception:
            logger.exception("Failed to read provider row for %s", provider)
            return None
        finally:
            conn.close()

    def _list_provider_rows(self) -> list[dict]:
        conn = self._get_db_connection()
        if not conn:
            return []
        try:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT ProviderId, ProviderName, DisplayName, TokenUrl, AuthorizeUrl, "
                "Scopes, Environment, Status, LastRefreshedAt, TokenExpiresAt, ErrorMessage "
                "FROM integrations.OAuthProviders ORDER BY ProviderName"
            )
            columns = [col[0] for col in cursor.description]
            rows = []
            for row in cursor.fetchall():
                rows.append({col.lower(): val for col, val in zip(columns, row)})
            return rows
        except Exception:
            logger.exception("Failed to list provider rows")
            return []
        finally:
            conn.close()

    def close(self) -> None:
        """Clean up HTTP client."""
        self._http.close()
