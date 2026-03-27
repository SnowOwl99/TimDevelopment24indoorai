-- Seed known OAuth providers into integrations.OAuthProviders
-- Run after create-integrations-schema.sql. Idempotent: only inserts if provider missing.

-- Loket.nl (HR/payroll) — token/authorize URLs from Loket developer docs
IF NOT EXISTS (SELECT 1 FROM integrations.OAuthProviders WHERE ProviderName = N'loket')
BEGIN
    INSERT INTO integrations.OAuthProviders (
        ProviderName,
        DisplayName,
        TokenUrl,
        AuthorizeUrl,
        Scopes,
        Environment,
        Status
    ) VALUES (
        N'loket',
        N'Loket.nl (HR & Payroll)',
        N'https://oauth.loket.nl/token',
        N'https://oauth.loket.nl/authorize',
        N'openid profile email',
        N'production',
        N'disconnected'
    );
    PRINT 'Seeded provider: loket';
END
ELSE
    PRINT 'Provider loket already exists.';
GO
