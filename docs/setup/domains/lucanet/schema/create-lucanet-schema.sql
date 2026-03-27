-- =============================================================================
-- LucaNet Financial Reporting Schema
-- Creates the lucanet schema with raw facts (DECIMAL(28,6)), dimension tables,
-- AccountHierarchy, SyncLog, KpiDefinition, and aggregate tables with shadow
-- tables for atomic sp_rename swap during nightly rebuilds.
--
-- Source: LucaNet BI Export (star schema, 12 tables, ~9.4M fact rows)
-- Strategy: Nightly snapshot ingestion into L5a, pre-aggregated serving tables.
-- =============================================================================

USE [24Indoor]
GO

-- 1. Create schema
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'lucanet')
BEGIN
    DECLARE @sql NVARCHAR(MAX) = 'CREATE SCHEMA lucanet';
    EXEC sp_executesql @sql;
    PRINT 'Schema [lucanet] created.';
END
ELSE PRINT 'Schema [lucanet] already exists.';
GO

-- =============================================================================
-- 2. SyncLog — audit trail for every sync run
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'SyncLog' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.SyncLog (
        SyncLogId          BIGINT IDENTITY(1,1) PRIMARY KEY,
        SyncBatchId        UNIQUEIDENTIFIER     NOT NULL,
        JobType            NVARCHAR(100)        NOT NULL,
        StartedAt          DATETIME2            NOT NULL DEFAULT SYSUTCDATETIME(),
        CompletedAt        DATETIME2            NULL,
        Status             NVARCHAR(20)         NOT NULL DEFAULT 'running',
        SourceExportStart  DATETIME2            NULL,
        SourceExportLines  BIGINT               NULL,
        LocalRowCount      BIGINT               NULL,
        LocalValueSum      DECIMAL(38,6)        NULL,
        SourceRowCount     BIGINT               NULL,
        SourceValueSum     DECIMAL(38,6)        NULL,
        ReconciliationOk   BIT                  NULL,
        ErrorMessage       NVARCHAR(MAX)        NULL,
        DurationSeconds    AS DATEDIFF(SECOND, StartedAt, CompletedAt)
    );
    CREATE NONCLUSTERED INDEX IX_LN_SyncLog_BatchId ON lucanet.SyncLog (SyncBatchId);
    CREATE NONCLUSTERED INDEX IX_LN_SyncLog_JobType_Started ON lucanet.SyncLog (JobType, StartedAt DESC);
    PRINT 'Table [lucanet].[SyncLog] created.';
END
ELSE PRINT 'Table [lucanet].[SyncLog] already exists.';
GO

-- =============================================================================
-- 3. Raw Facts — mirrors source with DECIMAL(28,6) and proper indexes
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Facts' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.Facts (
        FactId                     BIGINT IDENTITY(1,1) PRIMARY KEY,
        ReportElementID            NVARCHAR(45)         NOT NULL,
        DataLevelID                BIGINT               NOT NULL,
        AdjustmentLevelID          BIGINT               NOT NULL,
        PartnerID                  BIGINT               NOT NULL,
        TransactionTypeID          BIGINT               NOT NULL,
        OrganisationElementID      BIGINT               NOT NULL,
        PeriodID                   NVARCHAR(7)          NOT NULL,
        DisplayCurrency            NVARCHAR(10)         NOT NULL,
        TransactionCurrency        NVARCHAR(255)        NOT NULL,
        StructureTransactionTypeID NVARCHAR(45)         NOT NULL,
        Value                      DECIMAL(28,6)        NULL,
        ReportElementName          NVARCHAR(255)        NULL,
        DataLevelName              NVARCHAR(255)        NULL,
        AdjustmentLevelName        NVARCHAR(255)        NULL,
        OrganisationElementName    NVARCHAR(255)        NULL,
        PartnerName                NVARCHAR(255)        NULL,
        TransactionTypeName        NVARCHAR(255)        NULL,
        SyncBatchId                UNIQUEIDENTIFIER     NOT NULL,
        LastSyncedAt               DATETIME2            NOT NULL DEFAULT SYSUTCDATETIME()
    );

    CREATE NONCLUSTERED INDEX IX_LN_Facts_Period_Org_DL
        ON lucanet.Facts (PeriodID, OrganisationElementID, DataLevelID, AdjustmentLevelID)
        INCLUDE (ReportElementID, Value, DisplayCurrency, ReportElementName);

    CREATE NONCLUSTERED INDEX IX_LN_Facts_Org_Period
        ON lucanet.Facts (OrganisationElementID, PeriodID, DataLevelID)
        INCLUDE (ReportElementID, Value, DisplayCurrency);

    CREATE NONCLUSTERED INDEX IX_LN_Facts_Account_Period
        ON lucanet.Facts (ReportElementID, PeriodID, DataLevelID, OrganisationElementID)
        INCLUDE (Value, DisplayCurrency);

    CREATE NONCLUSTERED INDEX IX_LN_Facts_PeriodOnly
        ON lucanet.Facts (PeriodID);

    PRINT 'Table [lucanet].[Facts] created with indexes.';
END
ELSE PRINT 'Table [lucanet].[Facts] already exists.';
GO

-- =============================================================================
-- 4. Dimension Tables
-- =============================================================================

-- DimAccount (from AccountStructure, ~6,783 rows)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DimAccount' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.DimAccount (
        ReportElementID    NVARCHAR(45)    NOT NULL PRIMARY KEY,
        ReportElementName  NVARCHAR(255)   NULL,
        WorkspaceID        NVARCHAR(100)   NULL,
        WorkspaceName      NVARCHAR(255)   NULL,
        BalanceType        NVARCHAR(50)    NULL,
        IsFormula          BIT             NOT NULL DEFAULT 0,
        IsTotalLine        BIT             NOT NULL DEFAULT 0,
        ParentID           NVARCHAR(45)    NULL,
        ParentName         NVARCHAR(255)   NULL,
        AccountLevel       INT             NULL,
        SortOrder          INT             NULL,
        LastSyncedAt       DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [lucanet].[DimAccount] created.';
END
ELSE PRINT 'Table [lucanet].[DimAccount] already exists.';
GO

-- DimOrganisation (from OrganisationStructure, ~566 rows)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DimOrganisation' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.DimOrganisation (
        OrganisationElementID    BIGINT          NOT NULL PRIMARY KEY,
        OrganisationElementName  NVARCHAR(255)   NULL,
        SourceType               NVARCHAR(50)    NULL,
        DefaultTransactionCurrency NVARCHAR(10)  NULL,
        ParentID                 BIGINT          NULL,
        ParentName               NVARCHAR(255)   NULL,
        OrganisationLevel        INT             NULL,
        SortOrder                INT             NULL,
        LastSyncedAt             DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [lucanet].[DimOrganisation] created.';
END
ELSE PRINT 'Table [lucanet].[DimOrganisation] already exists.';
GO

-- DimPeriod (from Period, ~60 rows)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DimPeriod' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.DimPeriod (
        PeriodID          NVARCHAR(7)     NOT NULL PRIMARY KEY,
        PeriodName        NVARCHAR(100)   NULL,
        FiscalYear        INT             NULL,
        FiscalMonth       INT             NULL,
        FiscalQuarter     INT             NULL,
        PeriodStart       DATE            NULL,
        PeriodEnd         DATE            NULL,
        IsCurrentPeriod   BIT             NOT NULL DEFAULT 0,
        IsClosedPeriod    BIT             NOT NULL DEFAULT 0,
        LastSyncedAt      DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [lucanet].[DimPeriod] created.';
END
ELSE PRINT 'Table [lucanet].[DimPeriod] already exists.';
GO

-- DimScenario (from DataLevel, ~41 rows)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DimScenario' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.DimScenario (
        DataLevelID       BIGINT          NOT NULL PRIMARY KEY,
        DataLevelName     NVARCHAR(255)   NULL,
        DataLevelType     NVARCHAR(100)   NULL,
        PeriodFrom        NVARCHAR(7)     NULL,
        PeriodTo          NVARCHAR(7)     NULL,
        LastSyncedAt      DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [lucanet].[DimScenario] created.';
END
ELSE PRINT 'Table [lucanet].[DimScenario] already exists.';
GO

-- DimAdjustment (from AdjustmentLevel, ~26 rows)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DimAdjustment' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.DimAdjustment (
        AdjustmentLevelID    BIGINT          NOT NULL PRIMARY KEY,
        AdjustmentLevelName  NVARCHAR(255)   NULL,
        LastSyncedAt         DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [lucanet].[DimAdjustment] created.';
END
ELSE PRINT 'Table [lucanet].[DimAdjustment] already exists.';
GO

-- DimWorkspace (from Workspace, ~7 rows)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DimWorkspace' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.DimWorkspace (
        WorkspaceID       NVARCHAR(100)   NOT NULL PRIMARY KEY,
        WorkspaceName     NVARCHAR(255)   NULL,
        WorkspaceType     NVARCHAR(100)   NULL,
        LastSyncedAt      DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [lucanet].[DimWorkspace] created.';
END
ELSE PRINT 'Table [lucanet].[DimWorkspace] already exists.';
GO

-- DimTransactionType (from TransactionTypeStructure, ~91 rows)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DimTransactionType' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.DimTransactionType (
        TransactionTypeID    BIGINT          NOT NULL PRIMARY KEY,
        TransactionTypeName  NVARCHAR(255)   NULL,
        ParentID             BIGINT          NULL,
        LastSyncedAt         DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [lucanet].[DimTransactionType] created.';
END
ELSE PRINT 'Table [lucanet].[DimTransactionType] already exists.';
GO

-- DimPartner (from PartnerStructure, ~84 rows)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DimPartner' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.DimPartner (
        PartnerID       BIGINT          NOT NULL PRIMARY KEY,
        PartnerName     NVARCHAR(255)   NULL,
        ParentID        BIGINT          NULL,
        LastSyncedAt    DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [lucanet].[DimPartner] created.';
END
ELSE PRINT 'Table [lucanet].[DimPartner] already exists.';
GO

-- DimExchangeRate (from ExchangeRate, ~1,104 rows)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DimExchangeRate' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.DimExchangeRate (
        ExchangeRateId      BIGINT IDENTITY(1,1) PRIMARY KEY,
        SourceCurrency      NVARCHAR(10)    NULL,
        TargetCurrency      NVARCHAR(10)    NULL,
        PeriodID            NVARCHAR(7)     NULL,
        Rate                DECIMAL(28,10)  NULL,
        LastSyncedAt        DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [lucanet].[DimExchangeRate] created.';
END
ELSE PRINT 'Table [lucanet].[DimExchangeRate] already exists.';
GO

-- =============================================================================
-- 5. AccountHierarchy — flattened once during dimension sync
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AccountHierarchy' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AccountHierarchy (
        ReportElementID  NVARCHAR(45)    NOT NULL PRIMARY KEY,
        AccountName      NVARCHAR(255)   NULL,
        WorkspaceID      NVARCHAR(100)   NULL,
        BalanceType      NVARCHAR(50)    NULL,
        IsLeaf           BIT             NOT NULL DEFAULT 0,
        IsFormula        BIT             NOT NULL DEFAULT 0,
        IsTotalLine      BIT             NOT NULL DEFAULT 0,
        Level1ID         NVARCHAR(45)    NULL,
        Level1Name       NVARCHAR(255)   NULL,
        Level2ID         NVARCHAR(45)    NULL,
        Level2Name       NVARCHAR(255)   NULL,
        Level3ID         NVARCHAR(45)    NULL,
        Level3Name       NVARCHAR(255)   NULL,
        Level4ID         NVARCHAR(45)    NULL,
        Level4Name       NVARCHAR(255)   NULL,
        Level5ID         NVARCHAR(45)    NULL,
        Level5Name       NVARCHAR(255)   NULL,
        Level6ID         NVARCHAR(45)    NULL,
        Level6Name       NVARCHAR(255)   NULL,
        Level7ID         NVARCHAR(45)    NULL,
        Level7Name       NVARCHAR(255)   NULL,
        SignMultiplier   SMALLINT        NOT NULL DEFAULT 1,
        HierarchyPath    NVARCHAR(1000)  NULL,
        LastSyncedAt     DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE NONCLUSTERED INDEX IX_LN_AcctHier_Workspace ON lucanet.AccountHierarchy (WorkspaceID);
    CREATE NONCLUSTERED INDEX IX_LN_AcctHier_Level2 ON lucanet.AccountHierarchy (Level2ID) INCLUDE (WorkspaceID, IsLeaf);
    PRINT 'Table [lucanet].[AccountHierarchy] created.';
END
ELSE PRINT 'Table [lucanet].[AccountHierarchy] already exists.';
GO

-- =============================================================================
-- 6. KpiDefinition — maps KPI codes to account hierarchy rules
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'KpiDefinition' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.KpiDefinition (
        KpiCode          NVARCHAR(50)    NOT NULL PRIMARY KEY,
        KpiName          NVARCHAR(100)   NOT NULL,
        KpiCategory      NVARCHAR(50)    NOT NULL,
        ComputationType  NVARCHAR(20)    NOT NULL DEFAULT 'SUM',
        WorkspaceFilter  NVARCHAR(100)   NULL,
        AccountFilter    NVARCHAR(500)   NULL,
        SignConvention   SMALLINT        NOT NULL DEFAULT 1,
        SortOrder        INT             NOT NULL DEFAULT 0,
        Description      NVARCHAR(500)   NULL
    );
    PRINT 'Table [lucanet].[KpiDefinition] created.';
END
ELSE PRINT 'Table [lucanet].[KpiDefinition] already exists.';
GO

-- =============================================================================
-- 7. Aggregate Tables (each with _NEW shadow for atomic swap)
-- =============================================================================

-- Helper: creates a table and its _NEW shadow with identical schema
-- We define each table inline for clarity.

-- ---------- AggPnlMonthly ----------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggPnlMonthly' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggPnlMonthly (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        FiscalQuarter              INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        DataLevelName              NVARCHAR(255)   NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        AdjustmentLevelName        NVARCHAR(255)   NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        AccountLevel3              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL,
        RowCount                   INT             NOT NULL DEFAULT 0
    );
    CREATE NONCLUSTERED INDEX IX_LN_AggPnl_Period_Org
        ON lucanet.AggPnlMonthly (PeriodID, OrganisationElementID, DataLevelID);
    PRINT 'Table [lucanet].[AggPnlMonthly] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggPnlMonthly_NEW' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggPnlMonthly_NEW (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        FiscalQuarter              INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        DataLevelName              NVARCHAR(255)   NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        AdjustmentLevelName        NVARCHAR(255)   NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        AccountLevel3              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL,
        RowCount                   INT             NOT NULL DEFAULT 0
    );
    PRINT 'Table [lucanet].[AggPnlMonthly_NEW] created.';
END
GO

-- ---------- AggBalanceSheetMonthly ----------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggBalanceSheetMonthly' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggBalanceSheetMonthly (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        FiscalQuarter              INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        DataLevelName              NVARCHAR(255)   NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        AdjustmentLevelName        NVARCHAR(255)   NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        AccountLevel3              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL,
        RowCount                   INT             NOT NULL DEFAULT 0
    );
    CREATE NONCLUSTERED INDEX IX_LN_AggBS_Period_Org
        ON lucanet.AggBalanceSheetMonthly (PeriodID, OrganisationElementID, DataLevelID);
    PRINT 'Table [lucanet].[AggBalanceSheetMonthly] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggBalanceSheetMonthly_NEW' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggBalanceSheetMonthly_NEW (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        FiscalQuarter              INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        DataLevelName              NVARCHAR(255)   NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        AdjustmentLevelName        NVARCHAR(255)   NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        AccountLevel3              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL,
        RowCount                   INT             NOT NULL DEFAULT 0
    );
    PRINT 'Table [lucanet].[AggBalanceSheetMonthly_NEW] created.';
END
GO

-- ---------- AggBudgetVarianceMonthly ----------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggBudgetVarianceMonthly' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggBudgetVarianceMonthly (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        WorkspaceID                NVARCHAR(100)   NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        ActualValue                DECIMAL(28,6)   NULL,
        BudgetValue                DECIMAL(28,6)   NULL,
        VarianceAmount             DECIMAL(28,6)   NULL,
        VariancePct                DECIMAL(10,4)   NULL
    );
    CREATE NONCLUSTERED INDEX IX_LN_AggBV_Period_Org
        ON lucanet.AggBudgetVarianceMonthly (PeriodID, OrganisationElementID);
    PRINT 'Table [lucanet].[AggBudgetVarianceMonthly] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggBudgetVarianceMonthly_NEW' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggBudgetVarianceMonthly_NEW (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        WorkspaceID                NVARCHAR(100)   NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        ActualValue                DECIMAL(28,6)   NULL,
        BudgetValue                DECIMAL(28,6)   NULL,
        VarianceAmount             DECIMAL(28,6)   NULL,
        VariancePct                DECIMAL(10,4)   NULL
    );
    PRINT 'Table [lucanet].[AggBudgetVarianceMonthly_NEW] created.';
END
GO

-- ---------- AggKpiMonthly ----------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggKpiMonthly' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggKpiMonthly (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        KpiCode                    NVARCHAR(50)    NOT NULL,
        KpiName                    NVARCHAR(100)   NULL,
        KpiCategory                NVARCHAR(50)    NULL,
        Value                      DECIMAL(28,6)   NULL,
        DisplayCurrency            NVARCHAR(10)    NULL
    );
    CREATE NONCLUSTERED INDEX IX_LN_AggKpi_Period_Org
        ON lucanet.AggKpiMonthly (PeriodID, OrganisationElementID, DataLevelID);
    CREATE NONCLUSTERED INDEX IX_LN_AggKpi_KpiCode
        ON lucanet.AggKpiMonthly (KpiCode, PeriodID);
    PRINT 'Table [lucanet].[AggKpiMonthly] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggKpiMonthly_NEW' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggKpiMonthly_NEW (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        KpiCode                    NVARCHAR(50)    NOT NULL,
        KpiName                    NVARCHAR(100)   NULL,
        KpiCategory                NVARCHAR(50)    NULL,
        Value                      DECIMAL(28,6)   NULL,
        DisplayCurrency            NVARCHAR(10)    NULL
    );
    PRINT 'Table [lucanet].[AggKpiMonthly_NEW] created.';
END
GO

-- ---------- AggOrgSummaryMonthly ----------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggOrgSummaryMonthly' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggOrgSummaryMonthly (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        Revenue                    DECIMAL(28,6)   NULL,
        COGS                       DECIMAL(28,6)   NULL,
        GrossProfit                DECIMAL(28,6)   NULL,
        OPEX                       DECIMAL(28,6)   NULL,
        EBITDA                     DECIMAL(28,6)   NULL,
        NetProfit                  DECIMAL(28,6)   NULL,
        TotalAssets                DECIMAL(28,6)   NULL,
        TotalLiabilities           DECIMAL(28,6)   NULL,
        TotalEquity                DECIMAL(28,6)   NULL
    );
    CREATE NONCLUSTERED INDEX IX_LN_AggOrgSum_Period_Org
        ON lucanet.AggOrgSummaryMonthly (PeriodID, OrganisationElementID);
    PRINT 'Table [lucanet].[AggOrgSummaryMonthly] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggOrgSummaryMonthly_NEW' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggOrgSummaryMonthly_NEW (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        Revenue                    DECIMAL(28,6)   NULL,
        COGS                       DECIMAL(28,6)   NULL,
        GrossProfit                DECIMAL(28,6)   NULL,
        OPEX                       DECIMAL(28,6)   NULL,
        EBITDA                     DECIMAL(28,6)   NULL,
        NetProfit                  DECIMAL(28,6)   NULL,
        TotalAssets                DECIMAL(28,6)   NULL,
        TotalLiabilities           DECIMAL(28,6)   NULL,
        TotalEquity                DECIMAL(28,6)   NULL
    );
    PRINT 'Table [lucanet].[AggOrgSummaryMonthly_NEW] created.';
END
GO

-- ---------- AggCashFlowMonthly ----------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggCashFlowMonthly' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggCashFlowMonthly (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        FiscalQuarter              INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL,
        RowCount                   INT             NOT NULL DEFAULT 0
    );
    CREATE NONCLUSTERED INDEX IX_LN_AggCF_Period_Org
        ON lucanet.AggCashFlowMonthly (PeriodID, OrganisationElementID, DataLevelID);
    PRINT 'Table [lucanet].[AggCashFlowMonthly] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggCashFlowMonthly_NEW' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggCashFlowMonthly_NEW (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        FiscalQuarter              INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL,
        RowCount                   INT             NOT NULL DEFAULT 0
    );
    PRINT 'Table [lucanet].[AggCashFlowMonthly_NEW] created.';
END
GO

-- ---------- AggCostControlMonthly ----------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggCostControlMonthly' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggCostControlMonthly (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL,
        RowCount                   INT             NOT NULL DEFAULT 0
    );
    CREATE NONCLUSTERED INDEX IX_LN_AggCC_Period_Org
        ON lucanet.AggCostControlMonthly (PeriodID, OrganisationElementID, DataLevelID);
    PRINT 'Table [lucanet].[AggCostControlMonthly] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggCostControlMonthly_NEW' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggCostControlMonthly_NEW (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL,
        RowCount                   INT             NOT NULL DEFAULT 0
    );
    PRINT 'Table [lucanet].[AggCostControlMonthly_NEW] created.';
END
GO

-- ---------- AggRevenueControlMonthly ----------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggRevenueControlMonthly' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggRevenueControlMonthly (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL,
        RowCount                   INT             NOT NULL DEFAULT 0
    );
    CREATE NONCLUSTERED INDEX IX_LN_AggRC_Period_Org
        ON lucanet.AggRevenueControlMonthly (PeriodID, OrganisationElementID, DataLevelID);
    PRINT 'Table [lucanet].[AggRevenueControlMonthly] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggRevenueControlMonthly_NEW' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggRevenueControlMonthly_NEW (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL,
        RowCount                   INT             NOT NULL DEFAULT 0
    );
    PRINT 'Table [lucanet].[AggRevenueControlMonthly_NEW] created.';
END
GO

-- ---------- AggAccountDrillMonthly ----------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggAccountDrillMonthly' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggAccountDrillMonthly (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        WorkspaceID                NVARCHAR(100)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        AccountLevel3              NVARCHAR(255)   NULL,
        AccountLevel4              NVARCHAR(255)   NULL,
        AccountLevel5              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL
    );
    CREATE NONCLUSTERED INDEX IX_LN_AggDrill_Period_Org
        ON lucanet.AggAccountDrillMonthly (PeriodID, OrganisationElementID, DataLevelID);
    CREATE NONCLUSTERED INDEX IX_LN_AggDrill_Account
        ON lucanet.AggAccountDrillMonthly (ReportElementID, PeriodID);
    PRINT 'Table [lucanet].[AggAccountDrillMonthly] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggAccountDrillMonthly_NEW' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggAccountDrillMonthly_NEW (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        WorkspaceID                NVARCHAR(100)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        AccountLevel3              NVARCHAR(255)   NULL,
        AccountLevel4              NVARCHAR(255)   NULL,
        AccountLevel5              NVARCHAR(255)   NULL,
        HierarchyPath              NVARCHAR(1000)  NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        TotalValue                 DECIMAL(28,6)   NULL
    );
    PRINT 'Table [lucanet].[AggAccountDrillMonthly_NEW] created.';
END
GO

-- ---------- AggYtdMonthly ----------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggYtdMonthly' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggYtdMonthly (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        WorkspaceID                NVARCHAR(100)   NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        MonthValue                 DECIMAL(28,6)   NULL,
        YtdValue                   DECIMAL(28,6)   NULL
    );
    CREATE NONCLUSTERED INDEX IX_LN_AggYtd_Period_Org
        ON lucanet.AggYtdMonthly (PeriodID, OrganisationElementID, DataLevelID);
    PRINT 'Table [lucanet].[AggYtdMonthly] created.';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AggYtdMonthly_NEW' AND schema_id = SCHEMA_ID('lucanet'))
BEGIN
    CREATE TABLE lucanet.AggYtdMonthly_NEW (
        PeriodID                   NVARCHAR(7)     NOT NULL,
        FiscalYear                 INT             NOT NULL,
        FiscalMonth                INT             NOT NULL,
        OrganisationElementID      BIGINT          NOT NULL,
        OrganisationElementName    NVARCHAR(255)   NULL,
        DataLevelID                BIGINT          NOT NULL,
        AdjustmentLevelID          BIGINT          NOT NULL,
        WorkspaceID                NVARCHAR(100)   NULL,
        ReportElementID            NVARCHAR(45)    NOT NULL,
        ReportElementName          NVARCHAR(255)   NULL,
        AccountLevel1              NVARCHAR(255)   NULL,
        AccountLevel2              NVARCHAR(255)   NULL,
        DisplayCurrency            NVARCHAR(10)    NULL,
        MonthValue                 DECIMAL(28,6)   NULL,
        YtdValue                   DECIMAL(28,6)   NULL
    );
    PRINT 'Table [lucanet].[AggYtdMonthly_NEW] created.';
END
GO

PRINT '';
PRINT '=== LucaNet schema creation complete ===';
PRINT 'Tables created: SyncLog, Facts, DimAccount, DimOrganisation, DimPeriod,';
PRINT '  DimScenario, DimAdjustment, DimWorkspace, DimTransactionType, DimPartner,';
PRINT '  DimExchangeRate, AccountHierarchy, KpiDefinition,';
PRINT '  AggPnlMonthly (+_NEW), AggBalanceSheetMonthly (+_NEW),';
PRINT '  AggBudgetVarianceMonthly (+_NEW), AggKpiMonthly (+_NEW),';
PRINT '  AggOrgSummaryMonthly (+_NEW), AggCashFlowMonthly (+_NEW),';
PRINT '  AggCostControlMonthly (+_NEW), AggRevenueControlMonthly (+_NEW),';
PRINT '  AggAccountDrillMonthly (+_NEW), AggYtdMonthly (+_NEW)';
GO
