-- Idempotent: add spendcloud.RelationsStaging for bulk MERGE (avoids long per-row upserts and Service Bus lock expiry).
-- Run this on existing DBs that already have spendcloud.Relations but not RelationsStaging.

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'RelationsStaging' AND schema_id = SCHEMA_ID('spendcloud'))
BEGIN
    CREATE TABLE spendcloud.RelationsStaging (
        SourceId            INT              NOT NULL,
        Number              NVARCHAR(50)     NULL,
        Name                NVARCHAR(500)    NOT NULL,
        SearchCode          NVARCHAR(200)    NULL,
        VatNumber           NVARCHAR(100)    NULL,
        CocNumber           NVARCHAR(100)    NULL,
        Address             NVARCHAR(500)    NULL,
        PostalCode          NVARCHAR(20)     NULL,
        City                NVARCHAR(200)    NULL,
        EmailAddress        NVARCHAR(300)    NULL,
        PhoneNumber         NVARCHAR(50)     NULL,
        Active              BIT              NOT NULL DEFAULT 1,
        Deleted             BIT              NOT NULL DEFAULT 0,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'spendcloud',
        SourceKey           NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_SC_RelationsStaging_SourceSystem_SourceKey
        ON spendcloud.RelationsStaging (SourceSystem, SourceKey);
    PRINT 'Table [spendcloud].[RelationsStaging] created.';
END
ELSE
    PRINT 'Table [spendcloud].[RelationsStaging] already exists.';
GO
