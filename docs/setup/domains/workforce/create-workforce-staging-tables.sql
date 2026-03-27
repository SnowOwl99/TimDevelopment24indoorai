-- Migration: Create workforce staging tables for bulk MERGE (ADR-0008)
-- Staging tables mirror the "source" side of each workforce MERGE.
-- Workers bulk-insert into staging, then run one MERGE per chunk from staging into the target table.
-- No PK/FK/unique on staging; truncate or delete after each chunk before refill.
-- Run after create-workforce-schema.sql (and add-contracts-nostradamus-sync.sql if using Contracts).

-- =============================================================================
-- Offices
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'OfficesStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.OfficesStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        AccountantId NVARCHAR(100) NULL
    );
    PRINT 'Table [workforce].[OfficesStaging] created.';
END
ELSE PRINT 'Table [workforce].[OfficesStaging] already exists.';

-- =============================================================================
-- Departments
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'DepartmentsStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.DepartmentsStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        Reference NVARCHAR(100) NULL
    );
    PRINT 'Table [workforce].[DepartmentsStaging] created.';
END
ELSE PRINT 'Table [workforce].[DepartmentsStaging] already exists.';

-- =============================================================================
-- Teams
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'TeamsStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.TeamsStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        DepartmentId UNIQUEIDENTIFIER NOT NULL,
        Name NVARCHAR(200) NOT NULL
    );
    PRINT 'Table [workforce].[TeamsStaging] created.';
END
ELSE PRINT 'Table [workforce].[TeamsStaging] already exists.';

-- =============================================================================
-- Functions
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'FunctionsStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.FunctionsStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        Description NVARCHAR(500) NULL
    );
    PRINT 'Table [workforce].[FunctionsStaging] created.';
END
ELSE PRINT 'Table [workforce].[FunctionsStaging] already exists.';

-- =============================================================================
-- GuestTypes
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'GuestTypesStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.GuestTypesStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        TypeId INT NOT NULL,
        ParentTypeId INT NULL,
        Name NVARCHAR(200) NOT NULL
    );
    PRINT 'Table [workforce].[GuestTypesStaging] created.';
END
ELSE PRINT 'Table [workforce].[GuestTypesStaging] already exists.';

-- =============================================================================
-- Prognosis
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'PrognosisStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.PrognosisStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        GuestTypeId UNIQUEIDENTIFIER NULL,
        TypeId INT NULL,
        PrognosisDate DATE NOT NULL,
        PrognosisGuests INT NULL,
        PrognosisSpending DECIMAL(12,2) NULL,
        PrognosisTurnover DECIMAL(12,2) NULL
    );
    PRINT 'Table [workforce].[PrognosisStaging] created.';
END
ELSE PRINT 'Table [workforce].[PrognosisStaging] already exists.';

-- =============================================================================
-- Turnover
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'TurnoverStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.TurnoverStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        ArticleId INT NULL,
        ArticleName NVARCHAR(200) NULL,
        Date DATE NOT NULL,
        ArticlesValue DECIMAL(12,2) NULL,
        ArticlesSold INT NULL,
        ArticlesTurnover DECIMAL(12,2) NULL
    );
    PRINT 'Table [workforce].[TurnoverStaging] created.';
END
ELSE PRINT 'Table [workforce].[TurnoverStaging] already exists.';

-- =============================================================================
-- Summaries
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'SummariesStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.SummariesStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        Date DATE NOT NULL,
        GuestsTurnover DECIMAL(12,2) NULL,
        GuestsArriving INT NULL,
        DayOfTheWeek INT NULL,
        WeekOfTheYear INT NULL
    );
    PRINT 'Table [workforce].[SummariesStaging] created.';
END
ELSE PRINT 'Table [workforce].[SummariesStaging] already exists.';

-- =============================================================================
-- Contracts (requires add-contracts-nostradamus-sync.sql for SourceSystem/SourceKey etc.)
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ContractsStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.ContractsStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        Type NVARCHAR(50) NOT NULL,
        StartDate DATE NOT NULL,
        EndDate DATE NULL,
        HoursPerWeek DECIMAL(5,2) NULL,
        Salary DECIMAL(10,2) NULL,
        ContractNumber NVARCHAR(50) NULL,
        Profile NVARCHAR(100) NULL,
        Cao NVARCHAR(100) NULL,
        ProbationEndDate DATE NULL
    );
    PRINT 'Table [workforce].[ContractsStaging] created.';
END
ELSE PRINT 'Table [workforce].[ContractsStaging] already exists.';

-- =============================================================================
-- Planning (includes SDK columns and StartDateTime/EndDateTime if present on target)
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'PlanningStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.PlanningStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        DepartmentId UNIQUEIDENTIFIER NULL,
        TeamId UNIQUEIDENTIFIER NULL,
        Date DATE NOT NULL,
        StartTime TIME NULL,
        EndTime TIME NULL,
        Hours DECIMAL(5,2) NULL,
        BreakHours DECIMAL(4,2) NULL,
        Type NVARCHAR(50) NULL,
        TypeName NVARCHAR(200) NULL,
        ProjectId INT NULL,
        PlanningCosts DECIMAL(10,2) NULL,
        WorkplaceId INT NULL,
        WorkplaceName NVARCHAR(255) NULL,
        WorkplaceType INT NULL,
        Labels NVARCHAR(255) NULL,
        Remarks NVARCHAR(255) NULL,
        StartDateTime DATETIME2 NULL,
        EndDateTime DATETIME2 NULL
    );
    PRINT 'Table [workforce].[PlanningStaging] created.';
END
ELSE PRINT 'Table [workforce].[PlanningStaging] already exists.';

-- Helpful non-unique indexes for staging dedupe/merge joins.
IF EXISTS (SELECT 1 FROM sys.tables WHERE name = 'PlanningStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_PlanningStaging_EmployeeOfficeDateTime' AND object_id = OBJECT_ID('workforce.PlanningStaging'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_PlanningStaging_EmployeeOfficeDateTime
            ON workforce.PlanningStaging (EmployeeId, OfficeId, Date, StartTime, EndTime);
        PRINT 'Created index IX_PlanningStaging_EmployeeOfficeDateTime';
    END
    ELSE PRINT 'Index IX_PlanningStaging_EmployeeOfficeDateTime already exists.';

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_PlanningStaging_SourceKey' AND object_id = OBJECT_ID('workforce.PlanningStaging'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_PlanningStaging_SourceKey
            ON workforce.PlanningStaging (SourceSystem, SourceKey);
        PRINT 'Created index IX_PlanningStaging_SourceKey';
    END
    ELSE PRINT 'Index IX_PlanningStaging_SourceKey already exists.';
END

-- =============================================================================
-- Hours
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'HoursStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.HoursStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        DepartmentId UNIQUEIDENTIFIER NULL,
        TeamId UNIQUEIDENTIFIER NULL,
        Date DATE NOT NULL,
        Hours DECIMAL(5,2) NOT NULL,
        EnterTime TIME NULL,
        ExitTime TIME NULL,
        BreakHours DECIMAL(4,2) NULL,
        Type NVARCHAR(50) NULL,
        TypeName NVARCHAR(200) NULL,
        ProjectId INT NULL
    );
    PRINT 'Table [workforce].[HoursStaging] created.';
END
ELSE PRINT 'Table [workforce].[HoursStaging] already exists.';

-- =============================================================================
-- Employees (Vog/Bhv/SocialeHygiene/Sleutelhouder as in job MERGE)
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'EmployeesStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.EmployeesStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        DepartmentId UNIQUEIDENTIFIER NULL,
        TeamId UNIQUEIDENTIFIER NULL,
        FunctionId UNIQUEIDENTIFIER NULL,
        AccountantNumber NVARCHAR(100) NULL,
        DateOfBirth DATE NULL,
        Gender NVARCHAR(20) NULL,
        AddressCity NVARCHAR(100) NULL,
        AddressCountry NVARCHAR(100) NULL,
        ContractType NVARCHAR(50) NULL,
        ContractProfile INT NULL,
        EmploymentType NVARCHAR(20) NULL,
        SalaryRate DECIMAL(10,2) NULL,
        StartDate DATE NOT NULL,
        EndDate DATE NULL,
        ContractHours DECIMAL(5,2) NULL,
        HourlySalary DECIMAL(10,2) NULL,
        Status NVARCHAR(20) NOT NULL,
        Vog NVARCHAR(50) NULL,
        Bhv NVARCHAR(50) NULL,
        SocialeHygiene NVARCHAR(50) NULL,
        Sleutelhouder NVARCHAR(50) NULL
    );
    PRINT 'Table [workforce].[EmployeesStaging] created.';
END
ELSE PRINT 'Table [workforce].[EmployeesStaging] already exists.';

-- =============================================================================
-- Leave
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'LeaveStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.LeaveStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        StartDate DATE NOT NULL,
        EndDate DATE NOT NULL,
        Days DECIMAL(5,2) NULL,
        Hours DECIMAL(5,2) NULL,
        Type NVARCHAR(50) NULL,
        Remarks NVARCHAR(500) NULL,
        Status NVARCHAR(20) NOT NULL
    );
    PRINT 'Table [workforce].[LeaveStaging] created.';
END
ELSE PRINT 'Table [workforce].[LeaveStaging] already exists.';

-- =============================================================================
-- Sickness
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'SicknessStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.SicknessStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        StartDate DATE NOT NULL,
        EndDate DATE NULL,
        Days INT NULL,
        Hours DECIMAL(5,2) NULL,
        Type NVARCHAR(50) NULL,
        TypeName NVARCHAR(200) NULL
    );
    PRINT 'Table [workforce].[SicknessStaging] created.';
END
ELSE PRINT 'Table [workforce].[SicknessStaging] already exists.';

-- =============================================================================
-- EmployeeHash (bulk MERGE matches on EmployeeId; no SourceKey)
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'EmployeeHashStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.EmployeeHashStaging (
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        Hash NVARCHAR(64) NOT NULL
    );
    PRINT 'Table [workforce].[EmployeeHashStaging] created.';
END
ELSE PRINT 'Table [workforce].[EmployeeHashStaging] already exists.';

-- =============================================================================
-- CumulativeBalances
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'CumulativeBalancesStaging' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.CumulativeBalancesStaging (
        SourceSystem NVARCHAR(50) NOT NULL,
        SourceKey NVARCHAR(100) NOT NULL,
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        Period NVARCHAR(10) NOT NULL,
        CummOverHours DECIMAL(10,2) NULL,
        CummHolidayHours DECIMAL(10,2) NULL,
        CummCompensationHours DECIMAL(10,2) NULL
    );
    PRINT 'Table [workforce].[CumulativeBalancesStaging] created.';
END
ELSE PRINT 'Table [workforce].[CumulativeBalancesStaging] already exists.';

-- =============================================================================
-- Summary
-- =============================================================================
PRINT '';
PRINT '=== Workforce staging tables setup complete ===';
PRINT 'Staging tables created for bulk MERGE (ADR-0008):';
PRINT '  workforce.OfficesStaging, DepartmentsStaging, TeamsStaging, FunctionsStaging';
PRINT '  workforce.GuestTypesStaging, PrognosisStaging, TurnoverStaging, SummariesStaging';
PRINT '  workforce.ContractsStaging, PlanningStaging, HoursStaging, EmployeesStaging';
PRINT '  workforce.LeaveStaging, SicknessStaging, EmployeeHashStaging';
PRINT '  workforce.CumulativeBalancesStaging';
PRINT '';
PRINT 'Usage: Bulk INSERT into staging -> MERGE target FROM staging ON (SourceSystem, SourceKey) -> TRUNCATE staging.';
PRINT 'Chunk size: 1k-5k rows per batch recommended.';
PRINT '';
