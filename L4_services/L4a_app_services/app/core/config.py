"""Application configuration."""
from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


# Find the env file - check multiple locations
_current_dir = Path(__file__).parent.parent.parent  # L4_services/L4a_app_services
_local_env = _current_dir / ".env"

# Check for env/dev/app-services.env relative to project root
# Project root is 2 levels up from L4_services/L4a_app_services/app/core
_project_root = _current_dir.parent.parent
_dev_env = _project_root / "env" / "dev" / "app-services.env"

# Use the first file that exists
_env_file = None
if _local_env.exists():
    _env_file = str(_local_env)
elif _dev_env.exists():
    _env_file = str(_dev_env)


class Settings(BaseSettings):
    """Application settings."""

    # Database (L5a App DB)
    database_url: str = Field(
        default="mssql+pyodbc://user:pass@localhost/db?driver=ODBC+Driver+18+for+SQL+Server",
        alias="L5a_DATABASE_URL",
    )
    database_pool_size: int = Field(default=20, alias="DATABASE_POOL_SIZE")
    database_max_overflow: int = Field(default=20, alias="DATABASE_MAX_OVERFLOW")
    database_pool_recycle: int = Field(default=1500, alias="DATABASE_POOL_RECYCLE")
    database_pool_timeout: int = Field(default=30, alias="DATABASE_POOL_TIMEOUT")
    database_connect_timeout: int = Field(default=10, alias="DATABASE_CONNECT_TIMEOUT")

    # Azure Service Bus (L5c) - Manage permission for admin operations
    service_bus_connection_string: str = Field(
        default="",
        alias="SERVICE_BUS_CONNECTION_STRING",
        description="Azure Service Bus connection string with Manage permission (for admin job control)",
    )

    # Azure Blob Storage (L5f) - facilities ticket attachments
    l5f_blob_connection_string: str = Field(
        default="",
        alias="L5F_BLOB_CONNECTION_STRING",
        description="Azure Blob Storage connection string for L5f ticket attachment storage",
    )
    l5f_blob_container_facilities: str = Field(
        default="facilities-ticket-images",
        alias="L5F_BLOB_CONTAINER_FACILITIES",
        description="Private blob container name for facilities ticket attachments (L5f). Other containers can use separate env vars later.",
    )
    l5f_blob_sas_ttl_minutes: int = Field(
        default=10,
        alias="L5F_BLOB_SAS_TTL_MINUTES",
        description="Read SAS TTL (minutes) for generated attachment URLs",
    )

    # Media upload session controls
    l5f_media_upload_session_ttl_minutes: int = Field(
        default=60,
        alias="L5F_MEDIA_UPLOAD_SESSION_TTL_MINUTES",
        description="Upload session TTL (minutes) before expiration",
    )
    l5f_media_upload_part_size_bytes: int = Field(
        default=8388608,
        alias="L5F_MEDIA_UPLOAD_PART_SIZE_BYTES",
        description="Part size in bytes for chunked uploads (default 8MB)",
    )
    l5f_media_upload_max_parts: int = Field(
        default=2048,
        alias="L5F_MEDIA_UPLOAD_MAX_PARTS",
        description="Maximum number of parts per upload session",
    )
    l5f_media_max_image_bytes: int = Field(
        default=52428800,
        alias="L5F_MEDIA_MAX_IMAGE_BYTES",
        description="Maximum image file size in bytes (default 50MB)",
    )
    l5f_media_max_video_bytes: int = Field(
        default=536870912,
        alias="L5F_MEDIA_MAX_VIDEO_BYTES",
        description="Maximum video file size in bytes (default 512MB)",
    )
    l5f_media_max_document_bytes: int = Field(
        default=52428800,
        alias="L5F_MEDIA_MAX_DOCUMENT_BYTES",
        description="Maximum document file size in bytes (default 50MB)",
    )

    # Contracts blob containers (L5f)
    l5f_blob_container_contracts: str = Field(
        default="contracts",
        alias="L5F_BLOB_CONTAINER_CONTRACTS",
        description="Blob container for uploaded contract PDFs",
    )
    l5f_blob_container_contracts_processed: str = Field(
        default="contracts-processed",
        alias="L5F_BLOB_CONTAINER_CONTRACTS_PROCESSED",
        description="Blob container for DI extraction raw JSON output",
    )

    # Invoice Router blob container (L5f)
    l5f_blob_container_invoices: str = Field(
        default="invoices",
        alias="L5F_BLOB_CONTAINER_INVOICES",
        description="Blob container for invoice attachment PDFs and DI output",
    )

    # Brands blob container (L5f)
    l5f_blob_container_brands: str = Field(
        default="brands",
        alias="L5F_BLOB_CONTAINER_BRANDS",
        description="Blob container for brand assets (logos, images, fonts, etc.)",
    )

    # Azure Document Intelligence
    azure_doc_intelligence_endpoint: str = Field(
        default="",
        alias="AZURE_DOC_INTELLIGENCE_ENDPOINT",
        description="Azure Document Intelligence endpoint URL",
    )
    azure_doc_intelligence_key: str = Field(
        default="",
        alias="AZURE_DOC_INTELLIGENCE_KEY",
        description="Azure Document Intelligence API key",
    )

    # Azure OpenAI (LLM-based contract field extraction)
    azure_openai_endpoint: str = Field(
        default="",
        alias="AZURE_OPENAI_ENDPOINT",
        description="Azure OpenAI endpoint URL",
    )
    azure_openai_key: str = Field(
        default="",
        alias="AZURE_OPENAI_KEY",
        description="Azure OpenAI API key",
    )
    azure_openai_deployment: str = Field(
        default="gpt-4o",
        alias="AZURE_OPENAI_DEPLOYMENT",
        description="Azure OpenAI deployment/model name for contract extraction",
    )
    azure_openai_api_version: str = Field(
        default="2024-12-01-preview",
        alias="AZURE_OPENAI_API_VERSION",
        description="Azure OpenAI API version",
    )

    # L4a Service
    app_name: str = "L4a App Services"
    app_version: str = "1.0.0"
    debug: bool = False
    app_url: str = Field(
        default="https://app.24indoor.com",
        alias="APP_URL",
        description="Canonical base URL for the frontend (used in email links)",
    )
    email_queue_name: str = Field(
        default="email-send",
        alias="EMAIL_QUEUE_NAME",
        description="Azure Service Bus queue for email send jobs",
    )

    # Service-to-Service Auth (for L3 → L4a calls, and L4a → L4b calls)
    # Shared secret for validating internal service requests
    # Must match INTERNAL_S2S_SECRET in calling services (L3, L4b, etc.)
    internal_s2s_secret: str = Field(
        default="",
        alias="INTERNAL_S2S_SECRET",
        description="Shared secret for inter-service authentication",
    )
    
    # Redis (L5b) - only L4a, L4b, L5d may connect per SAD §5.3
    redis_url: str = Field(
        default="",
        alias="REDIS_URL",
        description="Redis connection URL (session store, optional caches). Empty = session store disabled.",
    )
    redis_cluster: bool = Field(
        default=False,
        alias="REDIS_CLUSTER",
        description="Set to true when REDIS_URL points to a Redis Cluster (e.g. Azure Cache for Redis cluster). Uses cluster client so MOVED redirects are followed.",
    )
    worker_presence_prefix: str = Field(
        default="workers:heartbeat:",
        alias="WORKER_PRESENCE_PREFIX",
        description="Redis key prefix for live worker heartbeats",
    )
    venue_access_cache_ttl: int = Field(
        default=600,
        alias="VENUE_ACCESS_CACHE_TTL",
        description="TTL in seconds for cached user venue/office ID lookups (default 10 min)",
    )

    # L4b Data Access Service (for fetching upstream data)
    l4b_data_access_url: str = Field(
        default="",
        alias="L4B_DATA_ACCESS_URL",
        description="Base URL for L4b Data Access service (for upstream data)",
    )
    
    # Allowed service IDs that can call /internal/* endpoints
    # Comma-separated list of service identifiers (from environment variable)
    # Format: "l3-gateway,l4b-data-access" (comma-separated)
    # Using private attribute pattern with model_validator to handle the underscore
    allowed_services_str: str = Field(
        default="l3-gateway",
        alias="ALLOWED_INTERNAL_SERVICES",
        description="Comma-separated list of allowed service IDs",
    )
    
    @property
    def allowed_internal_services(self) -> list[str]:
        """Parse allowed services from comma-separated string."""
        return [s.strip() for s in self.allowed_services_str.split(",") if s.strip()]

    model_config = SettingsConfigDict(
        env_file=_env_file if _env_file else ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",  # Ignore extra fields in env file (like REDIS_URL, SERVICE_BUS_CONNECTION_STRING)
    )


settings = Settings()

