-- =============================================================================
-- SpendCloud Schema Migration
-- Creates the spendcloud schema and tables for synced BigQuery data.
-- Pattern: mirrors workforce schema (Nostradamus sync) per ADR-0008.
-- Source: Google BigQuery dataset spend_cloud_24indoor (project review-api-484012)
-- =============================================================================

-- 1. Create schema (idempotent)
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'spendcloud')
BEGIN
    DECLARE @sql NVARCHAR(MAX) = 'CREATE SCHEMA spendcloud';
    EXEC sp_executesql @sql;
    PRINT 'Schema [spendcloud] created successfully.';
END
ELSE
BEGIN
    PRINT 'Schema [spendcloud] already exists.';
END
GO

-- =============================================================================
-- 2. Administrations (BQ: raw_00_administration, ~80 rows)
--    Maps to 24Indoor entities/venues (BVs, GmbHs)
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Administrations' AND schema_id = SCHEMA_ID('spendcloud'))
BEGIN
    CREATE TABLE spendcloud.Administrations (
        AdministrationId    UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId            INT              NOT NULL,
        Number              NVARCHAR(20)     NULL,
        ExportNumber        NVARCHAR(50)     NULL,
        Name                NVARCHAR(300)    NOT NULL,
        Active              BIT              NOT NULL DEFAULT 1,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'spendcloud',
        SourceKey           NVARCHAR(100)    NOT NULL,
        LastSyncedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_SC_Administrations_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE INDEX IX_SC_Administrations_SourceId ON spendcloud.Administrations (SourceId);
    PRINT 'Table [spendcloud].[Administrations] created.';
END
GO

-- =============================================================================
-- 3. InvoiceStatuses (BQ: raw_01_invoice_status, ~15 rows)
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'InvoiceStatuses' AND schema_id = SCHEMA_ID('spendcloud'))
BEGIN
    CREATE TABLE spendcloud.InvoiceStatuses (
        InvoiceStatusId     UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId            INT              NOT NULL,
        Description         NVARCHAR(200)    NULL,
        Active              BIT              NOT NULL DEFAULT 1,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'spendcloud',
        SourceKey           NVARCHAR(100)    NOT NULL,
        LastSyncedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_SC_InvoiceStatuses_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE INDEX IX_SC_InvoiceStatuses_SourceId ON spendcloud.InvoiceStatuses (SourceId);
    PRINT 'Table [spendcloud].[InvoiceStatuses] created.';
END
GO

-- =============================================================================
-- 4. Relations (BQ: raw_00_relation, ~7K rows)
--    Creditor/vendor master data
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Relations' AND schema_id = SCHEMA_ID('spendcloud'))
BEGIN
    CREATE TABLE spendcloud.Relations (
        RelationId          UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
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
        SourceKey           NVARCHAR(100)    NOT NULL,
        LastSyncedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_SC_Relations_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE INDEX IX_SC_Relations_SourceId ON spendcloud.Relations (SourceId);
    CREATE INDEX IX_SC_Relations_Name ON spendcloud.Relations (Name);
    PRINT 'Table [spendcloud].[Relations] created.';
END
GO

-- =============================================================================
-- 4b. RelationsStaging (bulk MERGE for spendcloud.Relations — avoids long per-row upserts and lock expiry)
-- =============================================================================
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
GO

-- =============================================================================
-- 5. Invoices (BQ: raw_01_invoice, ~53K rows)
--    Main invoice headers — PaymentReference is the key matching field
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Invoices' AND schema_id = SCHEMA_ID('spendcloud'))
BEGIN
    CREATE TABLE spendcloud.Invoices (
        InvoiceId               UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId                INT              NOT NULL,
        AdministrationSourceId  INT              NULL,
        RelationSourceId        INT              NULL,
        InvoiceDate             DATE             NULL,
        JournalNumber           NVARCHAR(100)    NULL,
        PaymentReference        NVARCHAR(500)    NULL,
        OurPaymentReference     NVARCHAR(500)    NULL,
        OrderNumber             NVARCHAR(200)    NULL,
        InvoiceStatusId         INT              NULL,
        TotalAmount             DECIMAL(18,2)    NULL,
        TotalAmountExVat        DECIMAL(18,2)    NULL,
        VatAmount               DECIMAL(18,2)    NULL,
        Period                  DATE             NULL,
        Remark                  NVARCHAR(MAX)    NULL,
        InvoiceType             INT              NULL,
        ExportId                INT              NULL,
        LockedExportId          INT              NULL,
        SourceSystem            NVARCHAR(50)     NOT NULL DEFAULT 'spendcloud',
        SourceKey               NVARCHAR(100)    NOT NULL,
        LastSyncedAt            DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt               DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt               DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_SC_Invoices_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE INDEX IX_SC_Invoices_PaymentReference ON spendcloud.Invoices (PaymentReference);
    CREATE INDEX IX_SC_Invoices_JournalNumber ON spendcloud.Invoices (JournalNumber);
    CREATE INDEX IX_SC_Invoices_RelationSourceId ON spendcloud.Invoices (RelationSourceId);
    CREATE INDEX IX_SC_Invoices_AdminSourceId ON spendcloud.Invoices (AdministrationSourceId);
    CREATE INDEX IX_SC_Invoices_InvoiceDate ON spendcloud.Invoices (InvoiceDate);
    CREATE INDEX IX_SC_Invoices_StatusId ON spendcloud.Invoices (InvoiceStatusId);
    PRINT 'Table [spendcloud].[Invoices] created.';
END
GO

-- =============================================================================
-- 6. InvoiceLines (BQ: raw_01_invoice_line, ~150K rows)
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'InvoiceLines' AND schema_id = SCHEMA_ID('spendcloud'))
BEGIN
    CREATE TABLE spendcloud.InvoiceLines (
        InvoiceLineId       UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId            INT              NOT NULL,
        InvoiceSourceId     INT              NOT NULL,
        AdministrationId    INT              NULL,
        TotalAmount         DECIMAL(18,2)    NULL,
        TotalAmountExVat    DECIMAL(18,2)    NULL,
        VatAmount           DECIMAL(18,2)    NULL,
        Period              DATE             NULL,
        Description         NVARCHAR(1000)   NULL,
        Remark              NVARCHAR(MAX)    NULL,
        LedgerId            INT              NULL,
        CostcenterId        INT              NULL,
        CostunitId          INT              NULL,
        CosttypeId          INT              NULL,
        ProjectId           INT              NULL,
        Quantity            DECIMAL(18,4)    NULL,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'spendcloud',
        SourceKey           NVARCHAR(100)    NOT NULL,
        LastSyncedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_SC_InvoiceLines_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE INDEX IX_SC_InvoiceLines_InvoiceSourceId ON spendcloud.InvoiceLines (InvoiceSourceId);
    PRINT 'Table [spendcloud].[InvoiceLines] created.';
END
GO

-- =============================================================================
-- 7. Staging tables (for bulk MERGE during sync — ADR-0008)
-- Bulk load into staging then MERGE into target; avoids row-by-row upsert.
-- Ref: https://techcommunity.microsoft.com/blog/azuresqlblog/optimize-azure-sql-database-bulk-upsert-scenarios/781075
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'InvoicesStaging' AND schema_id = SCHEMA_ID('spendcloud'))
BEGIN
    CREATE TABLE spendcloud.InvoicesStaging (
        SourceId                INT              NOT NULL,
        AdministrationSourceId  INT              NULL,
        RelationSourceId        INT              NULL,
        InvoiceDate             DATE             NULL,
        JournalNumber           NVARCHAR(100)    NULL,
        PaymentReference        NVARCHAR(500)    NULL,
        OurPaymentReference     NVARCHAR(500)    NULL,
        OrderNumber             NVARCHAR(200)    NULL,
        InvoiceStatusId         INT              NULL,
        TotalAmount             DECIMAL(18,2)    NULL,
        TotalAmountExVat        DECIMAL(18,2)    NULL,
        VatAmount               DECIMAL(18,2)    NULL,
        Period                  DATE             NULL,
        Remark                  NVARCHAR(MAX)    NULL,
        InvoiceType             INT              NULL,
        ExportId                INT              NULL,
        LockedExportId          INT              NULL,
        SourceSystem            NVARCHAR(50)     NOT NULL DEFAULT 'spendcloud',
        SourceKey               NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_SC_InvoicesStaging_SourceSystem_SourceKey
        ON spendcloud.InvoicesStaging (SourceSystem, SourceKey);
    PRINT 'Table [spendcloud].[InvoicesStaging] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'InvoiceLinesStaging' AND schema_id = SCHEMA_ID('spendcloud'))
BEGIN
    CREATE TABLE spendcloud.InvoiceLinesStaging (
        SourceId            INT              NOT NULL,
        InvoiceSourceId     INT              NOT NULL,
        AdministrationId    INT              NULL,
        TotalAmount         DECIMAL(18,2)    NULL,
        TotalAmountExVat    DECIMAL(18,2)    NULL,
        VatAmount           DECIMAL(18,2)    NULL,
        Period              DATE             NULL,
        Description         NVARCHAR(1000)   NULL,
        Remark              NVARCHAR(MAX)    NULL,
        LedgerId            INT              NULL,
        CostcenterId        INT              NULL,
        CostunitId          INT              NULL,
        CosttypeId          INT              NULL,
        ProjectId           INT              NULL,
        Quantity            DECIMAL(18,4)    NULL,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'spendcloud',
        SourceKey           NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_SC_InvoiceLinesStaging_SourceSystem_SourceKey
        ON spendcloud.InvoiceLinesStaging (SourceSystem, SourceKey);
    PRINT 'Table [spendcloud].[InvoiceLinesStaging] created.';
END
GO

-- =============================================================================
-- Summary
-- =============================================================================
PRINT '========================================';
PRINT 'SpendCloud schema migration complete.';
PRINT 'Tables created:';
PRINT '  - spendcloud.Administrations  (BQ: raw_00_administration)';
PRINT '  - spendcloud.InvoiceStatuses  (BQ: raw_01_invoice_status)';
PRINT '  - spendcloud.Relations        (BQ: raw_00_relation)';
PRINT '  - spendcloud.Invoices         (BQ: raw_01_invoice)';
PRINT '  - spendcloud.InvoiceLines     (BQ: raw_01_invoice_line)';
PRINT '  - spendcloud.RelationsStaging (bulk MERGE staging)';
PRINT '  - spendcloud.InvoicesStaging  (bulk MERGE staging)';
PRINT '  - spendcloud.InvoiceLinesStaging (bulk MERGE staging)';
PRINT '========================================';
GO
