-- Migration: Create integrations schema for generic OAuth provider management
-- Used by the OAuthTokenManager in L4b for distributed token coordination

-- Step 0: Create schema
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'integrations')
BEGIN
    EXEC('CREATE SCHEMA integrations');
    PRINT 'Schema [integrations] created.';
END
GO

-- Step 1: OAuthProviders — coordination metadata for OAuth2 integrations
-- Secrets (tokens, client credentials) live in Azure Key Vault, NOT here.
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'OAuthProviders' AND schema_id = SCHEMA_ID('integrations'))
BEGIN
    CREATE TABLE integrations.OAuthProviders (
        ProviderId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        ProviderName NVARCHAR(50) NOT NULL,
        DisplayName NVARCHAR(200) NOT NULL,
        TokenUrl NVARCHAR(500) NOT NULL,
        AuthorizeUrl NVARCHAR(500) NULL,
        Scopes NVARCHAR(500) NULL,
        Environment NVARCHAR(20) NOT NULL DEFAULT 'production',
        Status NVARCHAR(20) NOT NULL DEFAULT 'disconnected',
        LastRefreshedAt DATETIME2 NULL,
        TokenExpiresAt DATETIME2 NULL,
        RefreshLockUntil DATETIME2 NULL,
        ErrorMessage NVARCHAR(2000) NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT UQ_OAuthProviders_ProviderName UNIQUE (ProviderName),
        CONSTRAINT CK_OAuthProviders_Environment CHECK (Environment IN ('production', 'acceptance', 'development')),
        CONSTRAINT CK_OAuthProviders_Status CHECK (Status IN ('connected', 'disconnected', 'expired', 'error'))
    );

    CREATE NONCLUSTERED INDEX IX_OAuthProviders_ProviderName ON integrations.OAuthProviders (ProviderName);
    CREATE NONCLUSTERED INDEX IX_OAuthProviders_Status ON integrations.OAuthProviders (Status);

    PRINT 'Table [integrations].[OAuthProviders] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [integrations].[OAuthProviders] already exists.';
END
GO
