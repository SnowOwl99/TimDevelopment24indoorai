-- =============================================================================
-- PayablesList & ReceivablesList tables (snapshot: DELETE + INSERT per division)
--
-- Source: read/financial/PayablesList, read/financial/ReceivablesList
-- These contain individual open invoices (one row per invoice) as opposed to
-- AgingPayables/AgingReceivables which aggregate by account into 4 age groups.
-- =============================================================================

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'PayablesList' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.PayablesList (
        PayablesListId       UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId             INT              NOT NULL,
        DivisionCode         INT              NOT NULL,
        AccountCode          NVARCHAR(20)     NULL,
        AccountName          NVARCHAR(255)    NULL,
        Amount               DECIMAL(18,2)    NULL,
        AmountInTransit      DECIMAL(18,2)    NULL,
        CurrencyCode         NVARCHAR(10)     NULL,
        Description          NVARCHAR(500)    NULL,
        DueDate              DATETIME2        NULL,
        EntryNumber          INT              NULL,
        HID                  BIGINT           NULL,
        InvoiceDate          DATETIME2        NULL,
        InvoiceNumber        INT              NULL,
        YourRef              NVARCHAR(200)    NULL,
        SnapshotDate         DATETIME2        NOT NULL,
        SourceSystem         NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey            NVARCHAR(100)    NOT NULL,
        LastSyncedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt            DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt            DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_PayablesList_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_PayablesList_DivisionCode ON exact.PayablesList (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_PayablesList_AccountCode ON exact.PayablesList (DivisionCode, AccountCode);
    CREATE NONCLUSTERED INDEX IX_EX_PayablesList_DueDate ON exact.PayablesList (DueDate) INCLUDE (DivisionCode, AccountCode, Amount);
    PRINT 'Table [exact].[PayablesList] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ReceivablesList' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.ReceivablesList (
        ReceivablesListId    UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId             INT              NOT NULL,
        DivisionCode         INT              NOT NULL,
        AccountCode          NVARCHAR(20)     NULL,
        AccountName          NVARCHAR(255)    NULL,
        Amount               DECIMAL(18,2)    NULL,
        AmountInTransit      DECIMAL(18,2)    NULL,
        CurrencyCode         NVARCHAR(10)     NULL,
        Description          NVARCHAR(500)    NULL,
        DueDate              DATETIME2        NULL,
        EntryNumber          INT              NULL,
        HID                  BIGINT           NULL,
        InvoiceDate          DATETIME2        NULL,
        InvoiceNumber        INT              NULL,
        YourRef              NVARCHAR(200)    NULL,
        SnapshotDate         DATETIME2        NOT NULL,
        SourceSystem         NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey            NVARCHAR(100)    NOT NULL,
        LastSyncedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt            DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt            DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_ReceivablesList_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_ReceivablesList_DivisionCode ON exact.ReceivablesList (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_ReceivablesList_AccountCode ON exact.ReceivablesList (DivisionCode, AccountCode);
    CREATE NONCLUSTERED INDEX IX_EX_ReceivablesList_DueDate ON exact.ReceivablesList (DueDate) INCLUDE (DivisionCode, AccountCode, Amount);
    PRINT 'Table [exact].[ReceivablesList] created.';
END
GO
