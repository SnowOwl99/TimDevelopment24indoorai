"""OAuth integration provider models (integrations.*)."""
from sqlalchemy import Column, String, Boolean, DateTime, CheckConstraint
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.sql import func

from app.db.base import Base


class OAuthProvider(Base):
    """OAuth provider coordination metadata (integrations.OAuthProviders).

    Stores connection state and distributed lock info.
    Actual secrets (tokens, client credentials) live in Azure Key Vault.
    """

    __tablename__ = "OAuthProviders"
    __table_args__ = (
        CheckConstraint(
            "Environment IN ('production', 'acceptance', 'development')",
            name="CK_OAuthProviders_Environment",
        ),
        CheckConstraint(
            "Status IN ('connected', 'disconnected', 'expired', 'error')",
            name="CK_OAuthProviders_Status",
        ),
        {"schema": "integrations"},
    )

    provider_id = Column("ProviderId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    provider_name = Column("ProviderName", String(50), nullable=False, unique=True)
    display_name = Column("DisplayName", String(200), nullable=False)
    token_url = Column("TokenUrl", String(500), nullable=False)
    authorize_url = Column("AuthorizeUrl", String(500), nullable=True)
    scopes = Column("Scopes", String(500), nullable=True)
    environment = Column("Environment", String(20), nullable=False, server_default="production")
    status = Column("Status", String(20), nullable=False, server_default="disconnected")
    last_refreshed_at = Column("LastRefreshedAt", DateTime(timezone=True), nullable=True)
    token_expires_at = Column("TokenExpiresAt", DateTime(timezone=True), nullable=True)
    refresh_lock_until = Column("RefreshLockUntil", DateTime(timezone=True), nullable=True)
    error_message = Column("ErrorMessage", String(2000), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)
