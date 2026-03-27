"""Application configuration."""
from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# Find the env file - check multiple locations
_current_dir = Path(__file__).parent.parent.parent  # L4_services/L4b_data_access
_local_env = _current_dir / ".env"

# Check for env/dev/data-access.env relative to project root
_project_root = _current_dir.parent.parent
_dev_env = _project_root / "env" / "dev" / "data-access.env"

# Use the first file that exists
_env_file = None
if _local_env.exists():
    _env_file = str(_local_env)
elif _dev_env.exists():
    _env_file = str(_dev_env)


class Settings(BaseSettings):
    """Application settings."""

    # L4b Service
    app_name: str = "L4b Data Access"
    app_version: str = "1.0.0"
    debug: bool = False

    # Service-to-Service Auth (for L3, L5d → L4b calls)
    internal_s2s_secret: str = Field(
        default="",
        alias="INTERNAL_S2S_SECRET",
        description="Shared secret for inter-service authentication",
    )
    
    allowed_services_str: str = Field(
        default="l3-gateway,l4a-app-services,l5d-workers",
        alias="ALLOWED_INTERNAL_SERVICES",
        description="Comma-separated list of allowed service IDs",
    )
    
    @property
    def allowed_internal_services(self) -> list[str]:
        """Parse allowed services from comma-separated string."""
        return [s.strip() for s in self.allowed_services_str.split(",") if s.strip()]

    # Nostradamus API Configuration
    nostradamus_subdomain: str = Field(
        default="",
        alias="NOSTRADAMUS_SUBDOMAIN",
        description="Nostradamus BI subdomain (e.g., 'klant')",
    )
    
    nostradamus_api_token: str = Field(
        default="",
        alias="NOSTRADAMUS_API_TOKEN",
        description="Nostradamus BI API token/key",
    )

    # Bureau de Wit API Configuration
    bureau_de_wit_base_url: str = Field(
        default="https://apibdw.ftbnl.eurofins.com:9292",
        alias="BUREAU_DE_WIT_BASE_URL",
        description="Bureau de Wit API base URL",
    )

    bureau_de_wit_access_key: str = Field(
        default="",
        alias="BUREAU_DE_WIT_ACCESS_KEY",
        description="Bureau de Wit AccessKey header value",
    )

    # Zoho Desk API Configuration (Invoice Router - external business API, L4b-only per ADR-0018)
    zoho_desk_org_id: str = Field(
        default="",
        alias="ZOHO_DESK_ORG_ID",
        description="Zoho Desk organization ID",
    )
    zoho_desk_api_url: str = Field(
        default="https://desk.zoho.eu",
        alias="ZOHO_DESK_API_URL",
        description="Zoho Desk API base URL",
    )
    zoho_desk_accounts_url: str = Field(
        default="https://accounts.zoho.eu",
        alias="ZOHO_DESK_ACCOUNTS_URL",
        description="Zoho accounts URL for OAuth2 token refresh",
    )
    zoho_desk_client_id: str = Field(
        default="",
        alias="ZOHO_DESK_CLIENT_ID",
        description="Zoho OAuth2 client ID",
    )
    zoho_desk_client_secret: str = Field(
        default="",
        alias="ZOHO_DESK_CLIENT_SECRET",
        description="Zoho OAuth2 client secret",
    )
    zoho_desk_refresh_token: str = Field(
        default="",
        alias="ZOHO_DESK_REFRESH_TOKEN",
        description="Zoho OAuth2 refresh token (long-lived)",
    )
    zoho_desk_department_id: str = Field(
        default="",
        alias="ZOHO_DESK_DEPARTMENT_ID",
        description="Zoho Desk department ID to filter tickets (Finance inbox)",
    )

    # Aggregator API (L6) — replaces DAB (ADR-0017)
    aggregator_api_url: str = Field(
        default="http://localhost:5001",
        alias="AGGREGATOR_API_URL",
        description="Base URL for the L6 Aggregator API",
    )

    # Dedicated L6 secret for X-L6-Token HMAC auth (separate from INTERNAL_S2S_SECRET)
    l6_api_secret: str = Field(
        default="",
        alias="L6_API_SECRET",
        description="Shared secret for L4b→L6 HMAC auth (min 64 chars in production)",
    )

    # Redis Cache (L5b) - Optional
    redis_url: str = Field(
        default="",
        alias="REDIS_URL",
        description="Redis connection URL for caching (optional)",
    )

    # Audit Sink DB - Optional
    audit_database_url: str = Field(
        default="",
        alias="AUDIT_DATABASE_URL",
        description="SQL Server connection string for Audit Sink DB (optional)",
    )

    # SpendCloud (Google BigQuery) — external bookkeeping data via BigQuery API
    google_service_account_json: str = Field(
        default="",
        alias="GOOGLE_SERVICE_ACCOUNT_JSON",
        description="Minified JSON string of the Google service account key (never commit)",
    )
    google_bq_project_id: str = Field(
        default="review-api-484012",
        alias="GOOGLE_BQ_PROJECT_ID",
        description="Google Cloud project ID for BigQuery",
    )
    google_bq_dataset: str = Field(
        default="spend_cloud_24indoor",
        alias="GOOGLE_BQ_DATASET",
        description="BigQuery dataset name for SpendCloud data",
    )

    # Exact Online — via Chief Token Manager (OAuth2 tokens for Exact REST API)
    exact_online_base_url: str = Field(
        default="https://start.exactonline.nl",
        alias="EXACT_BASE_URL",
    )
    exact_online_chief_token_api_key: str = Field(
        default="",
        alias="EXACT_API_KEY",
        description="Chief Token Manager API key for obtaining Exact Online OAuth2 tokens (secret)",
    )
    exact_online_chief_token_base_url: str = Field(
        default="https://api-tokens.wearechief.nl",
        alias="CHIEF_TOKEN_BASE_URL",
    )
    exact_online_chief_token_id: str = Field(
        default="",
        alias="EXACT_CHIEF_TOKEN_ID",
        description="Specific Chief Token ID to use for Exact Online access tokens",
    )
    exact_online_default_division: int = Field(
        default=0,
        alias="EXACT_DEFAULT_DIVISION",
        description="Fallback division code if /api/v1/current/Me returns 0",
    )

    # App DB (L5a) - Read-only for dashboard/list data (workforce.*, spendcloud.*)
    # Same database as L4a and L5d; L5d jobs populate it from Nostradamus/SpendCloud via L4b.
    app_database_url: str = Field(
        default="",
        alias="APP_DATABASE_URL",
        description="SQL Server connection URL for App DB (L5a) - read-only workforce queries",
    )

    # Generic OAuth Token Manager
    azure_key_vault_url: str = Field(
        default="",
        alias="AZURE_KEY_VAULT_URL",
        description="Azure Key Vault URL for token storage (empty = dev mode with local file)",
    )
    oauth_token_file: str = Field(
        default="",
        alias="OAUTH_TOKEN_FILE",
        description="Local JSON file for dev token storage (default: env/dev/oauth-tokens.json)",
    )

    # Loket.nl API Configuration
    loket_api_base_url: str = Field(
        default="",
        alias="LOKET_API_BASE_URL",
        description="Loket.nl REST API base URL (e.g. https://api.loket.nl)",
    )
    loket_token_url: str = Field(
        default="https://oauth.loket.nl/token",
        alias="LOKET_TOKEN_URL",
        description="Loket OAuth2 token endpoint",
    )
    loket_redirect_uri: str = Field(
        default="",
        alias="LOKET_REDIRECT_URI",
        description="OAuth redirect URI for Loket authorization code flow",
    )
    loket_environment: str = Field(
        default="production",
        alias="LOKET_ENVIRONMENT",
        description="Loket environment (production or acceptance)",
    )

    # OpenCage Geocoding
    opencage_api_key: str = Field(
        default="",
        alias="OPENCAGE_API_KEY",
        description="OpenCage Geocoding API key (for venue address geocoding)",
    )

    # Microsoft Graph Email (client credentials for Mail.Send)
    graph_tenant_id: str = Field(
        default="",
        alias="GRAPH_TENANT_ID",
        description="Azure AD tenant ID for Graph API",
    )
    graph_client_id: str = Field(
        default="",
        alias="GRAPH_CLIENT_ID",
        description="App registration client ID with Mail.Send permission",
    )
    graph_client_secret: str = Field(
        default="",
        alias="GRAPH_CLIENT_SECRET",
        description="App registration client secret (secret)",
    )
    graph_default_from_address: str = Field(
        default="no-reply@24indoor.com",
        alias="GRAPH_SENDER_MAILBOX",
        description="Default sender mailbox for Graph email",
    )

    model_config = SettingsConfigDict(
        env_file=_env_file if _env_file else ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


settings = Settings()

