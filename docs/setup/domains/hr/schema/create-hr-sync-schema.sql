-- Migration: Create HR Loket sync tables (staging + MERGE pattern)
-- Supports: loket.sync.employers, loket.sync.employees
-- Reference: large-data-and-sync-jobs.mdc, ADR-0008

-- Step 0: Ensure hr schema exists
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'hr')
BEGIN
    EXEC('CREATE SCHEMA hr');
    PRINT 'Schema [hr] created.';
END
GO

-- Step 1: LoketEmployersSync — raw employer data from Loket API (for sync reference)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'LoketEmployersSync' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.LoketEmployersSync (
        LoketEmployerId NVARCHAR(100) NOT NULL PRIMARY KEY,
        EmployerName NVARCHAR(200) NULL,
        CountryCode NVARCHAR(2) NULL DEFAULT 'NL',
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [hr].[LoketEmployersSync] created.';
END
GO

-- Step 2: LoketEmployersSync_STAGING — staging for employer sync
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'LoketEmployersSync_STAGING' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.LoketEmployersSync_STAGING (
        LoketEmployerId NVARCHAR(100) NOT NULL,
        EmployerName NVARCHAR(200) NULL,
        CountryCode NVARCHAR(2) NULL,
        BatchId UNIQUEIDENTIFIER NULL
    );
    CREATE NONCLUSTERED INDEX IX_LoketEmployersSync_STAGING_LoketEmployerId
        ON hr.LoketEmployersSync_STAGING (LoketEmployerId);
    PRINT 'Table [hr].[LoketEmployersSync_STAGING] created.';
END
GO

-- Step 3: LoketEmployeesSync_STAGING — staging for employee sync
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'LoketEmployeesSync_STAGING' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.LoketEmployeesSync_STAGING (
        LoketEmployeeId NVARCHAR(100) NOT NULL,
        LoketEmployerId NVARCHAR(100) NOT NULL,
        VenueId UNIQUEIDENTIFIER NULL,
        FirstName NVARCHAR(100) NULL,
        LastName NVARCHAR(100) NULL,
        Email NVARCHAR(200) NULL,
        DateOfBirth DATE NULL,
        EmploymentType NVARCHAR(50) NULL,
        FunctionName NVARCHAR(200) NULL,
        StartDate DATE NULL,
        EndDate DATE NULL,
        ContractType NVARCHAR(50) NULL,
        Status NVARCHAR(50) NULL,
        CountryCode NVARCHAR(2) NULL,
        LastSyncedAt DATETIME2 NULL,
        BatchId UNIQUEIDENTIFIER NULL
    );
    CREATE NONCLUSTERED INDEX IX_LoketEmployeesSync_STAGING_LoketEmployeeId
        ON hr.LoketEmployeesSync_STAGING (LoketEmployeeId);
    PRINT 'Table [hr].[LoketEmployeesSync_STAGING] created.';
END
GO

-- Step 4: LoketEmployeesSync — final synced employee data (VenueId resolved from LoketEmployerId)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'LoketEmployeesSync' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.LoketEmployeesSync (
        LoketEmployeeId NVARCHAR(100) NOT NULL PRIMARY KEY,
        LoketEmployerId NVARCHAR(100) NOT NULL,
        VenueId UNIQUEIDENTIFIER NULL,
        FirstName NVARCHAR(100) NULL,
        LastName NVARCHAR(100) NULL,
        Email NVARCHAR(200) NULL,
        DateOfBirth DATE NULL,
        EmploymentType NVARCHAR(50) NULL,
        FunctionName NVARCHAR(200) NULL,
        StartDate DATE NULL,
        EndDate DATE NULL,
        ContractType NVARCHAR(50) NULL,
        Status NVARCHAR(50) NULL,
        CountryCode NVARCHAR(2) NULL,
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_LoketEmployeesSync_VenueId
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId)
    );
    CREATE NONCLUSTERED INDEX IX_LoketEmployeesSync_VenueId ON hr.LoketEmployeesSync (VenueId);
    CREATE NONCLUSTERED INDEX IX_LoketEmployeesSync_LoketEmployerId ON hr.LoketEmployeesSync (LoketEmployerId);
    CREATE NONCLUSTERED INDEX IX_LoketEmployeesSync_Status ON hr.LoketEmployeesSync (Status) WHERE Status IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_LoketEmployeesSync_EndDate ON hr.LoketEmployeesSync (EndDate) WHERE EndDate IS NOT NULL;
    PRINT 'Table [hr].[LoketEmployeesSync] created.';
END
GO
