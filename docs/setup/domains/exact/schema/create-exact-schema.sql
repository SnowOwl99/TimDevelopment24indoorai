-- =============================================================================
-- Exact Online Schema Migration (Step 1)
-- Creates the exact schema and Divisions table for synced Exact Online data.
-- Pattern: mirrors spendcloud schema (SourceSystem, SourceKey, SourceId).
-- Source: Exact Online REST API /api/v1/{division}/system/AllDivisions
-- SourceKey = str(DivisionCode) — integer Code is the natural key used in all API URLs.
-- =============================================================================

-- 1. Create schema (idempotent)
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'exact')
BEGIN
    DECLARE @sql NVARCHAR(MAX) = 'CREATE SCHEMA exact';
    EXEC sp_executesql @sql;
    PRINT 'Schema [exact] created successfully.';
END
ELSE
BEGIN
    PRINT 'Schema [exact] already exists.';
END
GO

-- =============================================================================
-- 2. Divisions (~80 rows) — all divisions in the Exact license
--    Maps to 24Indoor venues. Equivalent of spendcloud.Administrations.
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Divisions' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.Divisions (
        DivisionId      UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId        INT              NOT NULL,
        DivisionCode    INT              NOT NULL,
        DivisionName    NVARCHAR(255),
        Description     NVARCHAR(500),
        Country         NVARCHAR(10),
        Currency        NVARCHAR(10),
        Customer        UNIQUEIDENTIFIER,
        HID             INT,
        Main            BIT,
        Status          INT,
        VATNumber       NVARCHAR(50),
        SourceSystem    NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey       NVARCHAR(100)    NOT NULL,
        LastSyncedAt    DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt       DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt       DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_Divisions_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_Divisions_DivisionCode ON exact.Divisions (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_Divisions_Status ON exact.Divisions (Status);
    PRINT 'Table [exact].[Divisions] created.';
END
ELSE
BEGIN
    PRINT 'Table [exact].[Divisions] already exists.';
END
GO

-- =============================================================================
-- 3. DivisionsStaging — bulk MERGE for exact.Divisions (ADR-0008)
--    Enables staging + MERGE for large division sets and future growth.
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DivisionsStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.DivisionsStaging (
        SourceId        INT              NOT NULL,
        DivisionCode    INT              NOT NULL,
        DivisionName    NVARCHAR(255)    NULL,
        Description     NVARCHAR(500)    NULL,
        Country         NVARCHAR(10)     NULL,
        Currency        NVARCHAR(10)     NULL,
        Customer        NVARCHAR(50)     NULL,
        HID             INT              NULL,
        Main            BIT              NULL,
        Status          INT              NULL,
        VATNumber       NVARCHAR(50)     NULL,
        SourceSystem    NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey       NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_DivisionsStaging_SourceSystem_SourceKey
        ON exact.DivisionsStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[DivisionsStaging] created.';
END
ELSE
BEGIN
    PRINT 'Table [exact].[DivisionsStaging] already exists.';
END
GO

-- =============================================================================
-- Step 2 — Financial Reference Data
-- =============================================================================

-- GLAccounts
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'GLAccounts' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.GLAccounts (
        GLAccountId     UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId        INT              NOT NULL,
        ExactId         UNIQUEIDENTIFIER NOT NULL,
        DivisionCode    INT              NOT NULL,
        Code            NVARCHAR(20)     NOT NULL,
        Description     NVARCHAR(500)     NULL,
        BalanceSide     NVARCHAR(1)       NULL,
        BalanceType     NVARCHAR(1)      NULL,
        Type            INT              NULL,
        TypeDescription NVARCHAR(100)    NULL,
        IsBlocked       BIT              NULL,
        Costcenter      NVARCHAR(50)     NULL,
        Costunit        NVARCHAR(50)     NULL,
        VATCode         NVARCHAR(10)     NULL,
        SearchCode      NVARCHAR(50)     NULL,
        Compress        BIT              NULL,
        ExactCreated    DATETIME2        NULL,
        ExactModified   DATETIME2        NULL,
        SourceSystem    NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey       NVARCHAR(100)    NOT NULL,
        LastSyncedAt    DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt       DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt       DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_GLAccounts_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_GLAccounts_DivisionCode ON exact.GLAccounts (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_GLAccounts_Code ON exact.GLAccounts (Code);
    CREATE NONCLUSTERED INDEX IX_EX_GLAccounts_Type ON exact.GLAccounts (Type);
    PRINT 'Table [exact].[GLAccounts] created.';
END
GO

-- GLAccountsStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'GLAccountsStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.GLAccountsStaging (
        SourceId        INT              NOT NULL,
        ExactId         NVARCHAR(50)     NOT NULL,
        DivisionCode    INT              NOT NULL,
        Code            NVARCHAR(20)     NULL,
        Description     NVARCHAR(500)    NULL,
        BalanceSide     NVARCHAR(1)      NULL,
        BalanceType     NVARCHAR(1)      NULL,
        Type            INT              NULL,
        TypeDescription NVARCHAR(100)    NULL,
        IsBlocked       BIT              NULL,
        Costcenter      NVARCHAR(50)     NULL,
        Costunit        NVARCHAR(50)     NULL,
        VATCode         NVARCHAR(10)     NULL,
        SearchCode      NVARCHAR(50)     NULL,
        Compress        BIT              NULL,
        ExactCreated    NVARCHAR(50)     NULL,
        ExactModified   NVARCHAR(50)     NULL,
        SourceSystem    NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey       NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_GLAccountsStaging_SourceSystem_SourceKey ON exact.GLAccountsStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[GLAccountsStaging] created.';
END
GO

-- Journals
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Journals' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.Journals (
        JournalId       UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId        INT              NOT NULL,
        ExactId         UNIQUEIDENTIFIER NOT NULL,
        DivisionCode    INT              NOT NULL,
        Code            NVARCHAR(10)     NOT NULL,
        Description     NVARCHAR(255)    NULL,
        Type            INT              NULL,
        Currency        NVARCHAR(10)     NULL,
        GLAccount       UNIQUEIDENTIFIER NULL,
        GLAccountCode   NVARCHAR(20)     NULL,
        BankAccountIBAN NVARCHAR(50)     NULL,
        AllowVAT        BIT              NULL,
        IsBlocked       BIT              NULL,
        ExactCreated    DATETIME2        NULL,
        ExactModified   DATETIME2        NULL,
        SourceSystem    NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey       NVARCHAR(100)    NOT NULL,
        LastSyncedAt    DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt       DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt       DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_Journals_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_Journals_DivisionCode ON exact.Journals (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_Journals_Code ON exact.Journals (Code);
    CREATE NONCLUSTERED INDEX IX_EX_Journals_Type ON exact.Journals (Type);
    PRINT 'Table [exact].[Journals] created.';
END
GO

-- JournalsStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'JournalsStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.JournalsStaging (
        SourceId        INT              NOT NULL,
        ExactId         NVARCHAR(50)     NOT NULL,
        DivisionCode    INT              NOT NULL,
        Code            NVARCHAR(10)     NULL,
        Description     NVARCHAR(255)    NULL,
        Type            INT              NULL,
        Currency        NVARCHAR(10)     NULL,
        GLAccount       NVARCHAR(50)     NULL,
        GLAccountCode   NVARCHAR(20)     NULL,
        BankAccountIBAN NVARCHAR(50)     NULL,
        AllowVAT        BIT              NULL,
        IsBlocked       BIT              NULL,
        ExactCreated    NVARCHAR(50)     NULL,
        ExactModified   NVARCHAR(50)     NULL,
        SourceSystem    NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey       NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_JournalsStaging_SourceSystem_SourceKey ON exact.JournalsStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[JournalsStaging] created.';
END
GO

-- FinancialPeriods
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'FinancialPeriods' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.FinancialPeriods (
        FinancialPeriodId UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId         INT              NOT NULL,
        ExactId          UNIQUEIDENTIFIER NOT NULL,
        DivisionCode     INT              NOT NULL,
        FinYear          SMALLINT         NOT NULL,
        FinPeriod        SMALLINT         NOT NULL,
        StartDate        DATETIME2        NULL,
        EndDate          DATETIME2        NULL,
        ExactCreated     DATETIME2        NULL,
        ExactModified    DATETIME2        NULL,
        SourceSystem     NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey        NVARCHAR(100)    NOT NULL,
        LastSyncedAt     DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_FinancialPeriods_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_FinancialPeriods_DivisionCode ON exact.FinancialPeriods (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_FinancialPeriods_Year_Period ON exact.FinancialPeriods (FinYear, FinPeriod);
    PRINT 'Table [exact].[FinancialPeriods] created.';
END
GO

-- FinancialPeriodsStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'FinancialPeriodsStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.FinancialPeriodsStaging (
        SourceId        INT              NOT NULL,
        ExactId         NVARCHAR(50)     NOT NULL,
        DivisionCode    INT              NOT NULL,
        FinYear         SMALLINT         NULL,
        FinPeriod       SMALLINT         NULL,
        StartDate       NVARCHAR(50)     NULL,
        EndDate         NVARCHAR(50)     NULL,
        ExactCreated    NVARCHAR(50)     NULL,
        ExactModified   NVARCHAR(50)     NULL,
        SourceSystem    NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey       NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_FinancialPeriodsStaging_SourceSystem_SourceKey ON exact.FinancialPeriodsStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[FinancialPeriodsStaging] created.';
END
GO

-- VATCodes
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'VATCodes' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.VATCodes (
        VATCodeId        UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId         INT              NOT NULL,
        ExactId          UNIQUEIDENTIFIER NOT NULL,
        DivisionCode     INT              NOT NULL,
        Code             NVARCHAR(10)     NOT NULL,
        Description      NVARCHAR(255)    NOT NULL,
        Type             NVARCHAR(1)      NULL,
        Percentage       DECIMAL(18,4)    NULL,
        GLToClaim        UNIQUEIDENTIFIER NULL,
        GLToPay          UNIQUEIDENTIFIER NULL,
        IsBlocked        BIT              NULL,
        EUSalesListing   NVARCHAR(1)     NULL,
        VATTransactionType NVARCHAR(1)    NULL,
        TaxReturnType    SMALLINT         NULL,
        ExactCreated     DATETIME2        NULL,
        ExactModified    DATETIME2        NULL,
        SourceSystem     NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey        NVARCHAR(100)    NOT NULL,
        LastSyncedAt     DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_VATCodes_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_VATCodes_DivisionCode ON exact.VATCodes (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_VATCodes_Code ON exact.VATCodes (Code);
    PRINT 'Table [exact].[VATCodes] created.';
END
GO

-- VATCodesStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'VATCodesStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.VATCodesStaging (
        SourceId            INT              NOT NULL,
        ExactId             NVARCHAR(50)     NOT NULL,
        DivisionCode        INT              NOT NULL,
        Code                NVARCHAR(10)     NULL,
        Description         NVARCHAR(255)    NULL,
        Type                NVARCHAR(1)      NULL,
        Percentage          DECIMAL(18,4)    NULL,
        GLToClaim           NVARCHAR(50)     NULL,
        GLToPay             NVARCHAR(50)     NULL,
        IsBlocked           BIT              NULL,
        EUSalesListing      NVARCHAR(1)      NULL,
        VATTransactionType  NVARCHAR(1)      NULL,
        TaxReturnType       SMALLINT         NULL,
        ExactCreated        NVARCHAR(50)     NULL,
        ExactModified       NVARCHAR(50)     NULL,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey           NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_VATCodesStaging_SourceSystem_SourceKey ON exact.VATCodesStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[VATCodesStaging] created.';
END
GO

-- PaymentConditions
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'PaymentConditions' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.PaymentConditions (
        PaymentConditionId UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId          INT              NOT NULL,
        ExactId           UNIQUEIDENTIFIER NOT NULL,
        DivisionCode      INT              NOT NULL,
        Code              NVARCHAR(10)     NOT NULL,
        Description       NVARCHAR(255)    NOT NULL,
        PaymentDays       INT              NULL,
        PaymentEndOfMonths INT             NULL,
        PaymentMethod     NVARCHAR(1)      NULL,
        DiscountPercentage DECIMAL(18,4)   NULL,
        DiscountPaymentDays INT            NULL,
        DiscountCalculation NVARCHAR(1)     NULL,
        ExactCreated      DATETIME2        NULL,
        ExactModified     DATETIME2        NULL,
        SourceSystem      NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey         NVARCHAR(100)    NOT NULL,
        LastSyncedAt      DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_PaymentConditions_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_PaymentConditions_DivisionCode ON exact.PaymentConditions (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_PaymentConditions_Code ON exact.PaymentConditions (Code);
    PRINT 'Table [exact].[PaymentConditions] created.';
END
GO

-- PaymentConditionsStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'PaymentConditionsStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.PaymentConditionsStaging (
        SourceId            INT              NOT NULL,
        ExactId             NVARCHAR(50)     NOT NULL,
        DivisionCode        INT              NOT NULL,
        Code                NVARCHAR(10)     NULL,
        Description         NVARCHAR(255)    NULL,
        PaymentDays         INT              NULL,
        PaymentEndOfMonths  INT              NULL,
        PaymentMethod       NVARCHAR(1)      NULL,
        DiscountPercentage  DECIMAL(18,4)    NULL,
        DiscountPaymentDays INT              NULL,
        DiscountCalculation NVARCHAR(1)      NULL,
        ExactCreated        NVARCHAR(50)     NULL,
        ExactModified       NVARCHAR(50)     NULL,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey           NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_PaymentConditionsStaging_SourceSystem_SourceKey ON exact.PaymentConditionsStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[PaymentConditionsStaging] created.';
END
GO

-- =============================================================================
-- Step 3 — CRM / Accounts
-- =============================================================================

-- Accounts
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Accounts' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.Accounts (
        AccountId                UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId                 INT              NOT NULL,
        ExactId                  UNIQUEIDENTIFIER NOT NULL,
        DivisionCode             INT              NOT NULL,
        Code                     NVARCHAR(20)     NULL,
        Name                     NVARCHAR(500)   NOT NULL,
        SearchCode               NVARCHAR(50)     NULL,
        Status                   NVARCHAR(1)      NULL,
        IsSupplier               BIT              NULL,
        IsSales                  BIT              NULL,
        Blocked                  BIT              NULL,
        VATNumber                NVARCHAR(50)     NULL,
        ChamberOfCommerce        NVARCHAR(50)     NULL,
        AddressLine1             NVARCHAR(255)    NULL,
        AddressLine2             NVARCHAR(255)    NULL,
        Postcode                 NVARCHAR(20)     NULL,
        City                     NVARCHAR(200)    NULL,
        Country                  NVARCHAR(10)     NULL,
        Email                    NVARCHAR(255)    NULL,
        Phone                    NVARCHAR(50)     NULL,
        PaymentConditionPurchase NVARCHAR(10)     NULL,
        PaymentConditionSales    NVARCHAR(10)     NULL,
        GLAccountPurchase        UNIQUEIDENTIFIER NULL,
        GLAccountSales           UNIQUEIDENTIFIER NULL,
        GLAP                     UNIQUEIDENTIFIER NULL,
        GLAR                     UNIQUEIDENTIFIER NULL,
        PurchaseCurrency         NVARCHAR(10)     NULL,
        SalesCurrency            NVARCHAR(10)     NULL,
        CreditLinePurchase       DECIMAL(18,2)    NULL,
        CreditLineSales          DECIMAL(18,2)    NULL,
        DiscountPurchase         DECIMAL(18,4)    NULL,
        DiscountSales            DECIMAL(18,4)    NULL,
        ExactCreated             DATETIME2        NULL,
        ExactModified            DATETIME2        NULL,
        SourceSystem             NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey                NVARCHAR(100)    NOT NULL,
        LastSyncedAt             DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt                DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt                DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_Accounts_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_Accounts_DivisionCode ON exact.Accounts (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_Accounts_Code ON exact.Accounts (Code);
    CREATE NONCLUSTERED INDEX IX_EX_Accounts_Name ON exact.Accounts (Name);
    CREATE NONCLUSTERED INDEX IX_EX_Accounts_IsSupplier ON exact.Accounts (IsSupplier) WHERE IsSupplier = 1;
    PRINT 'Table [exact].[Accounts] created.';
END
GO

-- AccountsStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AccountsStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.AccountsStaging (
        SourceId                 INT              NOT NULL,
        ExactId                  NVARCHAR(50)     NOT NULL,
        DivisionCode             INT              NOT NULL,
        Code                     NVARCHAR(20)     NULL,
        Name                     NVARCHAR(500)   NOT NULL,
        SearchCode               NVARCHAR(50)     NULL,
        Status                   NVARCHAR(1)      NULL,
        IsSupplier               BIT              NULL,
        IsSales                  BIT              NULL,
        Blocked                  BIT              NULL,
        VATNumber                NVARCHAR(50)     NULL,
        ChamberOfCommerce        NVARCHAR(50)     NULL,
        AddressLine1             NVARCHAR(255)    NULL,
        AddressLine2             NVARCHAR(255)    NULL,
        Postcode                 NVARCHAR(20)     NULL,
        City                     NVARCHAR(200)    NULL,
        Country                  NVARCHAR(10)     NULL,
        Email                    NVARCHAR(255)    NULL,
        Phone                    NVARCHAR(50)     NULL,
        PaymentConditionPurchase NVARCHAR(10)     NULL,
        PaymentConditionSales    NVARCHAR(10)     NULL,
        GLAccountPurchase        NVARCHAR(50)     NULL,
        GLAccountSales           NVARCHAR(50)     NULL,
        GLAP                     NVARCHAR(50)     NULL,
        GLAR                     NVARCHAR(50)     NULL,
        PurchaseCurrency         NVARCHAR(10)     NULL,
        SalesCurrency            NVARCHAR(10)     NULL,
        CreditLinePurchase       DECIMAL(18,2)    NULL,
        CreditLineSales          DECIMAL(18,2)    NULL,
        DiscountPurchase         DECIMAL(18,4)    NULL,
        DiscountSales            DECIMAL(18,4)    NULL,
        ExactCreated             DATETIME2        NULL,
        ExactModified            DATETIME2        NULL,
        SourceSystem             NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey                NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_AccountsStaging_SourceSystem_SourceKey ON exact.AccountsStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[AccountsStaging] created.';
END
GO

-- BankAccounts
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'BankAccounts' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.BankAccounts (
        BankAccountId    UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId         INT              NOT NULL,
        ExactId          UNIQUEIDENTIFIER NOT NULL,
        DivisionCode     INT              NOT NULL,
        Account          UNIQUEIDENTIFIER NOT NULL,
        AccountName      NVARCHAR(255)    NULL,
        BankAccountNumber NVARCHAR(50)    NOT NULL,
        BankAccountHolderName NVARCHAR(255) NULL,
        BICCode          NVARCHAR(20)     NULL,
        Description      NVARCHAR(255)    NULL,
        IsMain           BIT              NULL,
        IsBlocked        BIT              NULL,
        Type             NVARCHAR(1)      NULL,
        ExactCreated     DATETIME2        NULL,
        ExactModified    DATETIME2        NULL,
        SourceSystem     NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey        NVARCHAR(100)    NOT NULL,
        LastSyncedAt     DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_BankAccounts_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_BankAccounts_DivisionCode ON exact.BankAccounts (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_BankAccounts_Account ON exact.BankAccounts (Account);
    PRINT 'Table [exact].[BankAccounts] created.';
END
GO

-- BankAccountsStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'BankAccountsStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.BankAccountsStaging (
        SourceId              INT              NOT NULL,
        ExactId               NVARCHAR(50)     NOT NULL,
        DivisionCode          INT              NOT NULL,
        Account               NVARCHAR(50)     NULL,
        AccountName           NVARCHAR(255)    NULL,
        BankAccountNumber     NVARCHAR(50)     NULL,
        BankAccountHolderName NVARCHAR(255)    NULL,
        BICCode               NVARCHAR(20)     NULL,
        Description           NVARCHAR(255)    NULL,
        IsMain                BIT              NULL,
        IsBlocked             BIT              NULL,
        Type                  NVARCHAR(1)      NULL,
        ExactCreated          NVARCHAR(50)     NULL,
        ExactModified         NVARCHAR(50)     NULL,
        SourceSystem          NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey             NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_BankAccountsStaging_SourceSystem_SourceKey ON exact.BankAccountsStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[BankAccountsStaging] created.';
END
GO

-- CostCenters
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'CostCenters' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.CostCenters (
        CostCenterId     UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId         INT              NOT NULL,
        ExactId          UNIQUEIDENTIFIER NOT NULL,
        DivisionCode     INT              NOT NULL,
        Code             NVARCHAR(20)     NOT NULL,
        Description      NVARCHAR(255)    NOT NULL,
        EndDate          DATETIME2        NULL,
        ExactCreated     DATETIME2        NULL,
        ExactModified    DATETIME2        NULL,
        SourceSystem     NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey        NVARCHAR(100)    NOT NULL,
        LastSyncedAt     DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_CostCenters_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_CostCenters_DivisionCode ON exact.CostCenters (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_CostCenters_Code ON exact.CostCenters (Code);
    PRINT 'Table [exact].[CostCenters] created.';
END
GO

-- CostCentersStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'CostCentersStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.CostCentersStaging (
        SourceId        INT              NOT NULL,
        ExactId         NVARCHAR(50)     NOT NULL,
        DivisionCode    INT              NOT NULL,
        Code            NVARCHAR(20)     NULL,
        Description     NVARCHAR(255)    NULL,
        EndDate         NVARCHAR(50)     NULL,
        ExactCreated    NVARCHAR(50)     NULL,
        ExactModified   NVARCHAR(50)     NULL,
        SourceSystem    NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey       NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_CostCentersStaging_SourceSystem_SourceKey ON exact.CostCentersStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[CostCentersStaging] created.';
END
GO

-- CostUnits
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'CostUnits' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.CostUnits (
        CostUnitId       UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId         INT              NOT NULL,
        ExactId          UNIQUEIDENTIFIER NOT NULL,
        DivisionCode     INT              NOT NULL,
        Code             NVARCHAR(20)     NOT NULL,
        Description      NVARCHAR(255)    NOT NULL,
        EndDate          DATETIME2        NULL,
        ExactCreated     DATETIME2        NULL,
        ExactModified    DATETIME2        NULL,
        SourceSystem     NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey        NVARCHAR(100)    NOT NULL,
        LastSyncedAt     DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_CostUnits_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_CostUnits_DivisionCode ON exact.CostUnits (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_CostUnits_Code ON exact.CostUnits (Code);
    PRINT 'Table [exact].[CostUnits] created.';
END
GO

-- CostUnitsStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'CostUnitsStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.CostUnitsStaging (
        SourceId        INT              NOT NULL,
        ExactId         NVARCHAR(50)     NOT NULL,
        DivisionCode    INT              NOT NULL,
        Code            NVARCHAR(20)     NULL,
        Description     NVARCHAR(255)    NULL,
        EndDate         NVARCHAR(50)     NULL,
        ExactCreated    NVARCHAR(50)     NULL,
        ExactModified   NVARCHAR(50)     NULL,
        SourceSystem    NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey       NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_CostUnitsStaging_SourceSystem_SourceKey ON exact.CostUnitsStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[CostUnitsStaging] created.';
END
GO

-- =============================================================================
-- Step 4 — TransactionLines, Payments, Receivables (staging + MERGE)
-- =============================================================================

-- TransactionLines
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'TransactionLines' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.TransactionLines (
        TransactionLineId UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId          INT              NOT NULL,
        ExactId           UNIQUEIDENTIFIER NOT NULL,
        DivisionCode      INT              NOT NULL,
        EntryID           UNIQUEIDENTIFIER NOT NULL,
        EntryNumber       INT              NULL,
        FinancialYear     SMALLINT         NULL,
        FinancialPeriod   SMALLINT         NULL,
        Date              DATETIME2        NULL,
        GLAccount         UNIQUEIDENTIFIER NULL,
        GLAccountCode     NVARCHAR(20)     NULL,
        GLAccountDescription NVARCHAR(500)  NULL,
        Account           UNIQUEIDENTIFIER NULL,
        AccountCode       NVARCHAR(20)     NULL,
        AccountName       NVARCHAR(500)    NULL,
        AmountDC          DECIMAL(18,2)   NULL,
        AmountFC          DECIMAL(18,2)   NULL,
        AmountVATFC       DECIMAL(18,2)   NULL,
        Currency          NVARCHAR(10)     NULL,
        ExchangeRate      DECIMAL(18,6)   NULL,
        JournalCode       NVARCHAR(10)     NULL,
        JournalDescription NVARCHAR(255)   NULL,
        LineNumber        INT              NULL,
        LineType          SMALLINT         NULL,
        Type              INT              NULL,
        Status            SMALLINT         NULL,
        Description       NVARCHAR(500)    NULL,
        InvoiceNumber     INT              NULL,
        DueDate           DATETIME2        NULL,
        PaymentReference  NVARCHAR(100)    NULL,
        CostCenter        NVARCHAR(50)     NULL,
        CostUnit          NVARCHAR(50)     NULL,
        VATCode           NVARCHAR(10)     NULL,
        VATPercentage     DECIMAL(18,4)   NULL,
        YourRef           NVARCHAR(100)    NULL,
        ExactCreated      DATETIME2        NULL,
        ExactModified     DATETIME2        NULL,
        SourceSystem      NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey         NVARCHAR(100)    NOT NULL,
        LastSyncedAt      DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_TransactionLines_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_TransactionLines_DivisionCode ON exact.TransactionLines (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_TransactionLines_EntryID ON exact.TransactionLines (EntryID);
    CREATE NONCLUSTERED INDEX IX_EX_TransactionLines_Date ON exact.TransactionLines (Date);
    CREATE NONCLUSTERED INDEX IX_EX_TransactionLines_Year_Period ON exact.TransactionLines (FinancialYear, FinancialPeriod);
    CREATE NONCLUSTERED INDEX IX_EX_TransactionLines_GLAccount ON exact.TransactionLines (GLAccount);
    CREATE NONCLUSTERED INDEX IX_EX_TransactionLines_Account ON exact.TransactionLines (Account);
    CREATE NONCLUSTERED INDEX IX_EX_TransactionLines_Type ON exact.TransactionLines (Type);
    PRINT 'Table [exact].[TransactionLines] created.';
END
GO

-- TransactionLinesStaging (subset of columns for bulk load)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'TransactionLinesStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.TransactionLinesStaging (
        SourceId          INT              NOT NULL,
        ExactId           NVARCHAR(50)     NOT NULL,
        DivisionCode      INT              NOT NULL,
        EntryID           NVARCHAR(50)     NOT NULL,
        EntryNumber       INT              NULL,
        FinancialYear     SMALLINT         NULL,
        FinancialPeriod   SMALLINT         NULL,
        Date              DATETIME2        NULL,
        GLAccount         NVARCHAR(50)     NULL,
        GLAccountCode     NVARCHAR(20)     NULL,
        GLAccountDescription NVARCHAR(500)  NULL,
        Account           NVARCHAR(50)     NULL,
        AccountCode       NVARCHAR(20)     NULL,
        AccountName       NVARCHAR(500)    NULL,
        AmountDC          DECIMAL(18,2)   NULL,
        AmountFC          DECIMAL(18,2)   NULL,
        AmountVATFC       DECIMAL(18,2)   NULL,
        Currency          NVARCHAR(10)     NULL,
        ExchangeRate      DECIMAL(18,6)   NULL,
        JournalCode       NVARCHAR(10)     NULL,
        JournalDescription NVARCHAR(255)   NULL,
        LineNumber        INT              NULL,
        LineType          SMALLINT         NULL,
        Type              INT              NULL,
        Status            SMALLINT         NULL,
        Description       NVARCHAR(500)    NULL,
        InvoiceNumber     INT              NULL,
        DueDate           DATETIME2        NULL,
        PaymentReference  NVARCHAR(100)    NULL,
        CostCenter        NVARCHAR(50)     NULL,
        CostUnit          NVARCHAR(50)     NULL,
        VATCode           NVARCHAR(10)     NULL,
        VATPercentage     DECIMAL(18,4)   NULL,
        YourRef           NVARCHAR(100)    NULL,
        ExactCreated      DATETIME2        NULL,
        ExactModified     DATETIME2        NULL,
        SourceSystem      NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey         NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_TransactionLinesStaging_SourceSystem_SourceKey ON exact.TransactionLinesStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[TransactionLinesStaging] created.';
END
GO

-- Payments
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Payments' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.Payments (
        PaymentId           UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId            INT              NOT NULL,
        ExactId             UNIQUEIDENTIFIER NOT NULL,
        DivisionCode        INT              NOT NULL,
        Account             UNIQUEIDENTIFIER NULL,
        AccountCode         NVARCHAR(20)     NULL,
        AccountName         NVARCHAR(255)    NULL,
        AmountDC            DECIMAL(18,2)   NULL,
        AmountFC            DECIMAL(18,2)   NULL,
        Currency            NVARCHAR(10)     NULL,
        DueDate             DATETIME2        NULL,
        EntryDate           DATETIME2        NULL,
        InvoiceDate         DATETIME2        NULL,
        InvoiceNumber       INT              NULL,
        Status              SMALLINT         NULL,
        PaymentMethod       NVARCHAR(1)      NULL,
        PaymentReference    NVARCHAR(100)    NULL,
        PaymentCondition    NVARCHAR(10)     NULL,
        BankAccountNumber   NVARCHAR(50)     NULL,
        TransactionEntryID  UNIQUEIDENTIFIER NULL,
        TransactionAmountDC DECIMAL(18,2)   NULL,
        TransactionAmountFC DECIMAL(18,2)   NULL,
        YourRef             NVARCHAR(100)    NULL,
        GLAccount           UNIQUEIDENTIFIER NULL,
        GLAccountCode       NVARCHAR(20)     NULL,
        ExactCreated        DATETIME2        NULL,
        ExactModified       DATETIME2        NULL,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey           NVARCHAR(100)    NOT NULL,
        LastSyncedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_Payments_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_Payments_DivisionCode ON exact.Payments (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_Payments_Account ON exact.Payments (Account);
    CREATE NONCLUSTERED INDEX IX_EX_Payments_Status ON exact.Payments (Status);
    CREATE NONCLUSTERED INDEX IX_EX_Payments_DueDate ON exact.Payments (DueDate);
    CREATE NONCLUSTERED INDEX IX_EX_Payments_InvoiceNumber ON exact.Payments (InvoiceNumber);
    PRINT 'Table [exact].[Payments] created.';
END
GO

-- PaymentsStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'PaymentsStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.PaymentsStaging (
        SourceId            INT              NOT NULL,
        ExactId             NVARCHAR(50)     NOT NULL,
        DivisionCode        INT              NOT NULL,
        Account             NVARCHAR(50)     NULL,
        AccountCode         NVARCHAR(20)     NULL,
        AccountName         NVARCHAR(255)    NULL,
        AmountDC            DECIMAL(18,2)   NULL,
        AmountFC            DECIMAL(18,2)   NULL,
        Currency            NVARCHAR(10)     NULL,
        DueDate             DATETIME2        NULL,
        EntryDate           DATETIME2        NULL,
        InvoiceDate         DATETIME2        NULL,
        InvoiceNumber       INT              NULL,
        Status              SMALLINT         NULL,
        PaymentMethod       NVARCHAR(1)      NULL,
        PaymentReference    NVARCHAR(100)    NULL,
        PaymentCondition    NVARCHAR(10)     NULL,
        BankAccountNumber   NVARCHAR(50)     NULL,
        TransactionEntryID  NVARCHAR(50)     NULL,
        TransactionAmountDC DECIMAL(18,2)   NULL,
        TransactionAmountFC DECIMAL(18,2)   NULL,
        YourRef             NVARCHAR(100)    NULL,
        GLAccount           NVARCHAR(50)     NULL,
        GLAccountCode       NVARCHAR(20)     NULL,
        ExactCreated        DATETIME2        NULL,
        ExactModified       DATETIME2        NULL,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey           NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_PaymentsStaging_SourceSystem_SourceKey ON exact.PaymentsStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[PaymentsStaging] created.';
END
GO

-- Receivables
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Receivables' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.Receivables (
        ReceivableId        UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId            INT              NOT NULL,
        ExactId             UNIQUEIDENTIFIER NOT NULL,
        DivisionCode        INT              NOT NULL,
        Account             UNIQUEIDENTIFIER NULL,
        AccountCode         NVARCHAR(20)     NULL,
        AccountName         NVARCHAR(255)    NULL,
        AmountDC            DECIMAL(18,2)   NULL,
        AmountFC            DECIMAL(18,2)   NULL,
        Currency            NVARCHAR(10)     NULL,
        DueDate             DATETIME2        NULL,
        EntryDate           DATETIME2        NULL,
        InvoiceDate         DATETIME2        NULL,
        InvoiceNumber       INT              NULL,
        Status              SMALLINT         NULL,
        PaymentMethod       NVARCHAR(1)      NULL,
        PaymentReference    NVARCHAR(100)    NULL,
        PaymentCondition    NVARCHAR(10)     NULL,
        BankAccountNumber   NVARCHAR(50)     NULL,
        TransactionEntryID  UNIQUEIDENTIFIER NULL,
        TransactionAmountDC DECIMAL(18,2)   NULL,
        TransactionAmountFC DECIMAL(18,2)   NULL,
        YourRef             NVARCHAR(100)    NULL,
        GLAccount           UNIQUEIDENTIFIER NULL,
        GLAccountCode       NVARCHAR(20)     NULL,
        IsFullyPaid         BIT              NULL,
        LastPaymentDate     DATETIME2        NULL,
        DirectDebitMandateReference NVARCHAR(50) NULL,
        ExactCreated        DATETIME2        NULL,
        ExactModified       DATETIME2        NULL,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey           NVARCHAR(100)    NOT NULL,
        LastSyncedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_Receivables_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_Receivables_DivisionCode ON exact.Receivables (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_Receivables_Account ON exact.Receivables (Account);
    CREATE NONCLUSTERED INDEX IX_EX_Receivables_Status ON exact.Receivables (Status);
    PRINT 'Table [exact].[Receivables] created.';
END
GO

-- ReceivablesStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ReceivablesStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.ReceivablesStaging (
        SourceId            INT              NOT NULL,
        ExactId             NVARCHAR(50)     NOT NULL,
        DivisionCode        INT              NOT NULL,
        Account             NVARCHAR(50)     NULL,
        AccountCode         NVARCHAR(20)     NULL,
        AccountName         NVARCHAR(255)    NULL,
        AmountDC            DECIMAL(18,2)   NULL,
        AmountFC            DECIMAL(18,2)   NULL,
        Currency            NVARCHAR(10)     NULL,
        DueDate             DATETIME2        NULL,
        EntryDate           DATETIME2        NULL,
        InvoiceDate         DATETIME2        NULL,
        InvoiceNumber       INT              NULL,
        Status              SMALLINT         NULL,
        PaymentMethod       NVARCHAR(1)      NULL,
        PaymentReference    NVARCHAR(100)    NULL,
        PaymentCondition    NVARCHAR(10)     NULL,
        BankAccountNumber   NVARCHAR(50)     NULL,
        TransactionEntryID  NVARCHAR(50)     NULL,
        TransactionAmountDC DECIMAL(18,2)   NULL,
        TransactionAmountFC DECIMAL(18,2)   NULL,
        YourRef             NVARCHAR(100)    NULL,
        GLAccount           NVARCHAR(50)     NULL,
        GLAccountCode       NVARCHAR(20)     NULL,
        IsFullyPaid         BIT              NULL,
        LastPaymentDate     DATETIME2        NULL,
        DirectDebitMandateReference NVARCHAR(50) NULL,
        ExactCreated        DATETIME2        NULL,
        ExactModified       DATETIME2        NULL,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey           NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_ReceivablesStaging_SourceSystem_SourceKey ON exact.ReceivablesStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[ReceivablesStaging] created.';
END
GO

-- =============================================================================
-- Step 5 — PurchaseInvoices, SalesInvoices
-- =============================================================================

-- PurchaseInvoices
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'PurchaseInvoices' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.PurchaseInvoices (
        PurchaseInvoiceId UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId          INT              NOT NULL,
        ExactId           UNIQUEIDENTIFIER NOT NULL,
        DivisionCode      INT              NOT NULL,
        EntryNumber       INT              NULL,
        Supplier          UNIQUEIDENTIFIER NOT NULL,
        Amount            DECIMAL(18,2)    NULL,
        AmountDC          DECIMAL(18,2)    NULL,
        AmountFCExclVat   DECIMAL(18,2)    NULL,
        VATAmount         DECIMAL(18,2)    NULL,
        Currency          NVARCHAR(10)     NULL,
        ExchangeRate      DECIMAL(18,6)    NULL,
        InvoiceDate       DATETIME2        NULL,
        DueDate           DATETIME2        NULL,
        Journal           NVARCHAR(10)     NOT NULL,
        FinancialYear     SMALLINT         NULL,
        FinancialPeriod   SMALLINT         NULL,
        Status            SMALLINT         NULL,
        Type              SMALLINT         NOT NULL,
        PaymentCondition  NVARCHAR(10)     NULL,
        PaymentReference  NVARCHAR(100)    NULL,
        YourRef           NVARCHAR(100)    NULL,
        Description       NVARCHAR(500)    NULL,
        Remarks           NVARCHAR(MAX)    NULL,
        Source            SMALLINT         NULL,
        ExactModified     DATETIME2        NULL,
        SourceSystem      NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey         NVARCHAR(100)    NOT NULL,
        LastSyncedAt      DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_PurchaseInvoices_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_PurchaseInvoices_DivisionCode ON exact.PurchaseInvoices (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_PurchaseInvoices_Supplier ON exact.PurchaseInvoices (Supplier);
    CREATE NONCLUSTERED INDEX IX_EX_PurchaseInvoices_InvoiceDate ON exact.PurchaseInvoices (InvoiceDate);
    CREATE NONCLUSTERED INDEX IX_EX_PurchaseInvoices_Status ON exact.PurchaseInvoices (Status);
    CREATE NONCLUSTERED INDEX IX_EX_PurchaseInvoices_YourRef ON exact.PurchaseInvoices (YourRef);
    CREATE NONCLUSTERED INDEX IX_EX_PurchaseInvoices_PaymentReference ON exact.PurchaseInvoices (PaymentReference);
    PRINT 'Table [exact].[PurchaseInvoices] created.';
END
GO

-- PurchaseInvoicesStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'PurchaseInvoicesStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.PurchaseInvoicesStaging (
        SourceId          INT              NOT NULL,
        ExactId           NVARCHAR(50)     NOT NULL,
        DivisionCode      INT              NOT NULL,
        EntryNumber       INT              NULL,
        Supplier          NVARCHAR(50)     NOT NULL,
        Amount            DECIMAL(18,2)    NULL,
        AmountDC          DECIMAL(18,2)    NULL,
        AmountFCExclVat   DECIMAL(18,2)    NULL,
        VATAmount         DECIMAL(18,2)    NULL,
        Currency          NVARCHAR(10)     NULL,
        ExchangeRate      DECIMAL(18,6)    NULL,
        InvoiceDate       DATETIME2        NULL,
        DueDate           DATETIME2        NULL,
        Journal           NVARCHAR(10)     NOT NULL,
        FinancialYear     SMALLINT         NULL,
        FinancialPeriod   SMALLINT         NULL,
        Status            SMALLINT         NULL,
        Type              SMALLINT         NOT NULL,
        PaymentCondition  NVARCHAR(10)     NULL,
        PaymentReference  NVARCHAR(100)    NULL,
        YourRef           NVARCHAR(100)    NULL,
        Description       NVARCHAR(500)    NULL,
        Remarks           NVARCHAR(MAX)    NULL,
        Source            SMALLINT         NULL,
        ExactModified     DATETIME2        NULL,
        SourceSystem      NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey         NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_PurchaseInvoicesStaging_SourceSystem_SourceKey ON exact.PurchaseInvoicesStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[PurchaseInvoicesStaging] created.';
END
GO

-- SalesInvoices
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'SalesInvoices' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.SalesInvoices (
        SalesInvoiceId    UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId          INT              NOT NULL,
        ExactId           UNIQUEIDENTIFIER NOT NULL,
        DivisionCode      INT              NOT NULL,
        InvoiceNumber     INT              NULL,
        Customer          UNIQUEIDENTIFIER NOT NULL,
        Amount            DECIMAL(18,2)    NULL,
        AmountDC          DECIMAL(18,2)    NULL,
        AmountFCExclVat   DECIMAL(18,2)    NULL,
        VATAmount         DECIMAL(18,2)    NULL,
        Currency          NVARCHAR(10)     NULL,
        ExchangeRate      DECIMAL(18,6)    NULL,
        InvoiceDate       DATETIME2        NULL,
        DueDate           DATETIME2        NULL,
        Journal           NVARCHAR(10)     NOT NULL,
        FinancialYear     SMALLINT         NULL,
        FinancialPeriod   SMALLINT         NULL,
        Status            SMALLINT         NULL,
        Type              SMALLINT         NOT NULL,
        PaymentCondition  NVARCHAR(10)     NULL,
        PaymentReference  NVARCHAR(100)    NULL,
        YourRef           NVARCHAR(100)    NULL,
        Description       NVARCHAR(500)    NULL,
        Remarks           NVARCHAR(MAX)    NULL,
        Source            SMALLINT         NULL,
        ExactModified     DATETIME2        NULL,
        SourceSystem      NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey         NVARCHAR(100)    NOT NULL,
        LastSyncedAt      DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_SalesInvoices_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_SalesInvoices_DivisionCode ON exact.SalesInvoices (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_SalesInvoices_Customer ON exact.SalesInvoices (Customer);
    CREATE NONCLUSTERED INDEX IX_EX_SalesInvoices_InvoiceDate ON exact.SalesInvoices (InvoiceDate);
    CREATE NONCLUSTERED INDEX IX_EX_SalesInvoices_Status ON exact.SalesInvoices (Status);
    PRINT 'Table [exact].[SalesInvoices] created.';
END
GO

-- SalesInvoicesStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'SalesInvoicesStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.SalesInvoicesStaging (
        SourceId          INT              NOT NULL,
        ExactId           NVARCHAR(50)     NOT NULL,
        DivisionCode      INT              NOT NULL,
        InvoiceNumber     INT              NULL,
        Customer          NVARCHAR(50)     NOT NULL,
        Amount            DECIMAL(18,2)    NULL,
        AmountDC          DECIMAL(18,2)    NULL,
        AmountFCExclVat   DECIMAL(18,2)    NULL,
        VATAmount         DECIMAL(18,2)    NULL,
        Currency          NVARCHAR(10)     NULL,
        ExchangeRate      DECIMAL(18,6)    NULL,
        InvoiceDate       DATETIME2        NULL,
        DueDate           DATETIME2        NULL,
        Journal           NVARCHAR(10)     NOT NULL,
        FinancialYear     SMALLINT         NULL,
        FinancialPeriod   SMALLINT         NULL,
        Status            SMALLINT         NULL,
        Type              SMALLINT         NOT NULL,
        PaymentCondition  NVARCHAR(10)     NULL,
        PaymentReference  NVARCHAR(100)    NULL,
        YourRef           NVARCHAR(100)    NULL,
        Description       NVARCHAR(500)    NULL,
        Remarks           NVARCHAR(MAX)    NULL,
        Source            SMALLINT         NULL,
        ExactModified     DATETIME2        NULL,
        SourceSystem      NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey         NVARCHAR(100)    NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_SalesInvoicesStaging_SourceSystem_SourceKey ON exact.SalesInvoicesStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[SalesInvoicesStaging] created.';
END
GO

-- =============================================================================
-- Step 6 — ReportingBalance, AgingPayables, AgingReceivables
-- =============================================================================

-- ReportingBalance
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ReportingBalance' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.ReportingBalance (
        ReportingBalanceId  UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId            INT              NOT NULL,
        ExactId             BIGINT           NOT NULL,
        DivisionCode        INT              NOT NULL,
        ReportingYear       INT              NOT NULL,
        ReportingPeriod     INT              NOT NULL,
        GLAccount           UNIQUEIDENTIFIER NULL,
        GLAccountCode       NVARCHAR(20)     NULL,
        GLAccountDescription NVARCHAR(500)   NULL,
        BalanceType         NVARCHAR(1)      NULL,
        Amount              DECIMAL(18,2)   NULL,
        AmountCredit        DECIMAL(18,2)   NULL,
        AmountDebit         DECIMAL(18,2)   NULL,
        Count                INT             NULL,
        CostCenterCode      NVARCHAR(50)     NULL,
        CostCenterDescription NVARCHAR(255)  NULL,
        CostUnitCode        NVARCHAR(50)     NULL,
        CostUnitDescription  NVARCHAR(255)   NULL,
        Status               INT            NULL,
        Type                 INT            NULL,
        SourceSystem         NVARCHAR(50)   NOT NULL DEFAULT 'exact',
        SourceKey            NVARCHAR(100)   NOT NULL,
        LastSyncedAt         DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt            DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt            DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_ReportingBalance_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_ReportingBalance_DivisionCode ON exact.ReportingBalance (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_ReportingBalance_Year_Period ON exact.ReportingBalance (ReportingYear, ReportingPeriod);
    CREATE NONCLUSTERED INDEX IX_EX_ReportingBalance_GLAccount ON exact.ReportingBalance (GLAccount);
    PRINT 'Table [exact].[ReportingBalance] created.';
END
GO

-- ReportingBalanceStaging
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ReportingBalanceStaging' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.ReportingBalanceStaging (
        SourceId            INT              NOT NULL,
        ExactId             BIGINT           NOT NULL,
        DivisionCode        INT              NOT NULL,
        ReportingYear       INT              NOT NULL,
        ReportingPeriod     INT              NOT NULL,
        GLAccount           NVARCHAR(50)     NULL,
        GLAccountCode       NVARCHAR(20)     NULL,
        GLAccountDescription NVARCHAR(500)   NULL,
        BalanceType         NVARCHAR(1)      NULL,
        Amount              DECIMAL(18,2)   NULL,
        AmountCredit        DECIMAL(18,2)   NULL,
        AmountDebit         DECIMAL(18,2)   NULL,
        Count                INT             NULL,
        CostCenterCode      NVARCHAR(50)     NULL,
        CostCenterDescription NVARCHAR(255)   NULL,
        CostUnitCode        NVARCHAR(50)     NULL,
        CostUnitDescription  NVARCHAR(255)   NULL,
        Status               INT            NULL,
        Type                 INT            NULL,
        SourceSystem         NVARCHAR(50)   NOT NULL DEFAULT 'exact',
        SourceKey            NVARCHAR(100)   NOT NULL
    );
    CREATE NONCLUSTERED INDEX IX_EX_ReportingBalanceStaging_SourceSystem_SourceKey ON exact.ReportingBalanceStaging (SourceSystem, SourceKey);
    PRINT 'Table [exact].[ReportingBalanceStaging] created.';
END
GO

-- AgingPayables (snapshot: DELETE + INSERT per division)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AgingPayables' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.AgingPayables (
        AgingPayableId       UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId             INT              NOT NULL,
        DivisionCode         INT              NOT NULL,
        AccountId            UNIQUEIDENTIFIER NOT NULL,
        AccountCode          NVARCHAR(20)     NULL,
        AccountName          NVARCHAR(255)    NULL,
        AgeGroup1Amount      DECIMAL(18,2)   NULL,
        AgeGroup1Description  NVARCHAR(100)    NULL,
        AgeGroup2Amount      DECIMAL(18,2)   NULL,
        AgeGroup2Description NVARCHAR(100)    NULL,
        AgeGroup3Amount      DECIMAL(18,2)   NULL,
        AgeGroup3Description NVARCHAR(100)    NULL,
        AgeGroup4Amount      DECIMAL(18,2)   NULL,
        AgeGroup4Description NVARCHAR(100)    NULL,
        TotalAmount          DECIMAL(18,2)   NULL,
        CurrencyCode         NVARCHAR(10)     NULL,
        SnapshotDate         DATETIME2        NOT NULL,
        SourceSystem         NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey            NVARCHAR(100)    NOT NULL,
        LastSyncedAt         DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt            DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt            DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_AgingPayables_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_AgingPayables_DivisionCode ON exact.AgingPayables (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_AgingPayables_AccountId ON exact.AgingPayables (AccountId);
    PRINT 'Table [exact].[AgingPayables] created.';
END
GO

-- AgingReceivables (snapshot: DELETE + INSERT per division)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'AgingReceivables' AND schema_id = SCHEMA_ID('exact'))
BEGIN
    CREATE TABLE exact.AgingReceivables (
        AgingReceivableId    UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        SourceId            INT              NOT NULL,
        DivisionCode        INT              NOT NULL,
        AccountId           UNIQUEIDENTIFIER NOT NULL,
        AccountCode         NVARCHAR(20)     NULL,
        AccountName         NVARCHAR(255)    NULL,
        AgeGroup1Amount     DECIMAL(18,2)   NULL,
        AgeGroup1Description NVARCHAR(100)   NULL,
        AgeGroup2Amount     DECIMAL(18,2)   NULL,
        AgeGroup2Description NVARCHAR(100)   NULL,
        AgeGroup3Amount     DECIMAL(18,2)   NULL,
        AgeGroup3Description NVARCHAR(100)   NULL,
        AgeGroup4Amount     DECIMAL(18,2)   NULL,
        AgeGroup4Description NVARCHAR(100)   NULL,
        TotalAmount         DECIMAL(18,2)   NULL,
        CurrencyCode        NVARCHAR(10)     NULL,
        SnapshotDate        DATETIME2        NOT NULL,
        SourceSystem        NVARCHAR(50)     NOT NULL DEFAULT 'exact',
        SourceKey           NVARCHAR(100)    NOT NULL,
        LastSyncedAt        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt           DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt           DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_EX_AgingReceivables_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    CREATE NONCLUSTERED INDEX IX_EX_AgingReceivables_DivisionCode ON exact.AgingReceivables (DivisionCode);
    CREATE NONCLUSTERED INDEX IX_EX_AgingReceivables_AccountId ON exact.AgingReceivables (AccountId);
    PRINT 'Table [exact].[AgingReceivables] created.';
END
GO

-- =============================================================================
-- Summary
-- =============================================================================
PRINT '========================================';
PRINT 'Exact Online schema migration (Steps 1–6) complete.';
PRINT 'Tables: exact.Divisions, DivisionsStaging,';
PRINT '  GLAccounts, GLAccountsStaging, Journals, JournalsStaging,';
PRINT '  FinancialPeriods, FinancialPeriodsStaging, VATCodes, VATCodesStaging,';
PRINT '  PaymentConditions, PaymentConditionsStaging,';
PRINT '  Accounts, AccountsStaging, BankAccounts, BankAccountsStaging,';
PRINT '  CostCenters, CostCentersStaging, CostUnits, CostUnitsStaging,';
PRINT '  TransactionLines, TransactionLinesStaging, Payments, PaymentsStaging,';
PRINT '  Receivables, ReceivablesStaging, PurchaseInvoices, PurchaseInvoicesStaging,';
PRINT '  SalesInvoices, SalesInvoicesStaging, ReportingBalance, ReportingBalanceStaging,';
PRINT '  AgingPayables, AgingReceivables';
PRINT 'Staging tables: 15 (all entities except AgingPayables/AgingReceivables which use snapshot)';
PRINT '========================================';
GO
