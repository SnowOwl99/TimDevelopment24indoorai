"""
Configuration management for L5d Workers.

Loads configuration from environment variables using pydantic-settings.
"""

import os
from pathlib import Path
from typing import Optional
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, field_validator
from dotenv import load_dotenv

# Try to load .env file from multiple locations
_env_paths = [
    Path.cwd() / ".env",
    Path(__file__).parent.parent / ".env",
    Path(__file__).parent.parent.parent.parent / "env" / "dev" / "workers.env",
]

for env_path in _env_paths:
    if env_path.exists():
        load_dotenv(env_path, override=True)
        break


class WorkerConfig(BaseSettings):
    """Configuration for L5d Workers."""
    
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )
    
    # Database (L5a App DB)
    database_url: str = Field(
        ...,
        alias="DATABASE_URL",
        description="SQL Server connection string for App DB (L5a)"
    )
    
    # Azure Service Bus (L5c)
    service_bus_connection_string: str = Field(
        ...,
        alias="SERVICE_BUS_CONNECTION_STRING",
        description="Azure Service Bus connection string with Listen permission"
    )

    @field_validator("service_bus_connection_string", mode="before")
    @classmethod
    def normalize_service_bus_connection_string(cls, value: str) -> str:
        """
        Normalize and validate Service Bus connection string.

        Helps with ACA/secret copy-paste issues where value may be quoted or include newlines.
        """
        if value is None:
            raise ValueError("SERVICE_BUS_CONNECTION_STRING is not set")

        cleaned = str(value).strip()

        # Remove wrapping quotes when secrets are pasted with quotes.
        if (cleaned.startswith('"') and cleaned.endswith('"')) or (
            cleaned.startswith("'") and cleaned.endswith("'")
        ):
            cleaned = cleaned[1:-1].strip()

        # Service Bus SDK expects a single-line semicolon-delimited string.
        cleaned = cleaned.replace("\r", "").replace("\n", "").strip()

        required_parts = ("Endpoint=", "SharedAccessKeyName=", "SharedAccessKey=")
        missing = [part for part in required_parts if part not in cleaned]
        if missing:
            raise ValueError(
                "SERVICE_BUS_CONNECTION_STRING is malformed; missing required part(s): "
                + ", ".join(missing)
            )

        return cleaned
    
    default_queue_name: str = Field(
        default="jobs-default",
        alias="DEFAULT_QUEUE_NAME",
        description="Default queue name for job consumption"
    )
    
    # L4b Data Access Service
    l4b_data_access_url: str = Field(
        ...,
        alias="L4B_DATA_ACCESS_URL",
        description="Base URL for L4b Data Access service (for upstream data)"
    )

    # L4a App Services (optional – for e.g. reminder Exact reconciliation job)
    l4a_app_services_url: Optional[str] = Field(
        default=None,
        alias="L4A_APP_SERVICES_URL",
        description="Base URL for L4a App Services (used by invoices.router.reconcile-exact job)",
    )

    # Service-to-Service Authentication
    internal_s2s_secret: Optional[str] = Field(
        default=None,
        alias="INTERNAL_S2S_SECRET",
        description="Shared secret for S2S authentication to L4b and L4a"
    )

    # Bureau de Wit (Facilities external API)
    bureau_de_wit_base_url: str = Field(
        default="https://apibdw.ftbnl.eurofins.com:9292",
        alias="BUREAU_DE_WIT_BASE_URL",
        description="Base URL for Bureau de Wit API"
    )
    bureau_de_wit_access_key: Optional[str] = Field(
        default=None,
        alias="BUREAU_DE_WIT_ACCESS_KEY",
        description="Deprecated in SAD-compliant mode (BDW key now lives in L4b); kept for backward compatibility"
    )
    bureau_de_wit_maxnumberofaudits: int = Field(
        default=40,
        alias="BUREAU_DE_WIT_MAX_NUMBER_OF_AUDITS",
        description="Default maxnumberofaudits query parameter for Bureau de Wit API"
    )
    bureau_de_wit_maxnumberoflabreports: int = Field(
        default=40,
        alias="BUREAU_DE_WIT_MAX_NUMBER_OF_LABREPORTS",
        description="Default maxnumberoflabreports query parameter for Bureau de Wit API"
    )
    
    # Azure Blob Storage (L5f) — per ADR-0018
    l5f_blob_connection_string: str = Field(
        default="",
        alias="L5F_BLOB_CONNECTION_STRING",
        description="Azure Blob Storage connection string for job artifact storage",
    )

    # Azure Document Intelligence — per ADR-0018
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

    # Invoice Intelligence Foundry Agent (Responses protocol, Entra ID auth)
    invoice_router_agent_endpoint: str = Field(
        default="",
        alias="INVOICE_ROUTER_AGENT_ENDPOINT",
        description="Full URL to the Foundry agent's OpenAI Responses protocol endpoint",
    )

    # Invoice Router
    invoice_router_forward_enabled: bool = Field(
        default=False,
        alias="INVOICE_ROUTER_FORWARD_ENABLED",
        description="Env-var fallback; runtime setting is read from invoices.SystemSettings in the DB",
    )
    invoice_router_confidence_threshold: float = Field(
        default=0.6,
        alias="INVOICE_ROUTER_CONFIDENCE_THRESHOLD",
        description="Minimum confidence score to auto-route an invoice",
    )
    invoice_router_from_email: str = Field(
        default="",
        alias="INVOICE_ROUTER_FROM_EMAIL",
        description="Zoho Desk from-address used when forwarding invoices (must be configured in the Zoho portal)",
    )
    invoice_router_auto_close_enabled: bool = Field(
        default=False,
        alias="INVOICE_ROUTER_AUTO_CLOSE_ENABLED",
        description="Auto-close tickets in Zoho Desk after all attachments are forwarded",
    )

    # Audit Sink DB (optional)
    audit_database_url: Optional[str] = Field(
        default=None,
        alias="AUDIT_DATABASE_URL",
        description="SQL Server connection string for Audit Sink DB (optional)"
    )
    
    # Redis (L5b) - optional, for future cache/job progress use per SAD §5.3
    redis_url: Optional[str] = Field(
        default=None,
        alias="REDIS_URL",
        description="Redis connection URL (optional)",
    )
    
    # Worker settings
    max_concurrent_jobs: int = Field(
        default=5,
        alias="MAX_CONCURRENT_JOBS",
        description="Maximum number of concurrent job executions"
    )
    
    message_receive_timeout: int = Field(
        default=30,
        alias="MESSAGE_RECEIVE_TIMEOUT",
        description="Timeout in seconds for receiving messages from ASB"
    )
    
    max_message_lock_duration: int = Field(
        default=300,
        alias="MAX_MESSAGE_LOCK_DURATION",
        description="Maximum message lock duration in seconds (default 5 minutes)"
    )
    
    lock_renewal_duration: int = Field(
        default=1800,
        alias="LOCK_RENEWAL_DURATION",
        description="Seconds to keep renewing message lock during processing (default 30 min for long jobs like invoice classification)"
    )

    # Email send queue (separate from jobs-default)
    email_queue_name: str = Field(
        default="email-send",
        alias="EMAIL_QUEUE_NAME",
        description="Azure Service Bus queue name for email send messages",
    )
    email_queue_max_lock_duration: int = Field(
        default=30,
        alias="EMAIL_QUEUE_MAX_LOCK_DURATION",
        description="Max message lock duration in seconds for email-send queue (emails send quickly)",
    )
    
    # Logging
    log_level: str = Field(
        default="INFO",
        alias="LOG_LEVEL",
        description="Logging level (DEBUG, INFO, WARNING, ERROR)"
    )
    
    # Service identification
    worker_instance_id: str = Field(
        default_factory=lambda: os.getenv("HOSTNAME", "worker-unknown"),
        alias="WORKER_INSTANCE_ID",
        description="Unique identifier for this worker instance"
    )

    # Worker presence heartbeat (Redis/L5b)
    worker_presence_heartbeat_seconds: int = Field(
        default=15,
        alias="WORKER_PRESENCE_HEARTBEAT_SECONDS",
        description="Seconds between Redis heartbeat updates",
    )
    worker_presence_ttl_seconds: int = Field(
        default=90,
        alias="WORKER_PRESENCE_TTL_SECONDS",
        description="TTL in seconds for worker heartbeat keys",
    )
    worker_presence_prefix: str = Field(
        default="workers:heartbeat:",
        alias="WORKER_PRESENCE_PREFIX",
        description="Redis key prefix for worker presence",
    )


def load_config() -> WorkerConfig:
    """Load and return worker configuration."""
    return WorkerConfig()

