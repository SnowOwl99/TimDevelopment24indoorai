-- ============================================================================
-- Loket Reference Data Schema
-- Creates the loket schema and tables for synced reference data.
-- Pattern: same as exact.* and spendcloud.* (L5d sync -> appdb -> L4a proxy)
-- ============================================================================

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'loket')
    EXEC('CREATE SCHEMA loket');
GO

-- Employers: maps to provider-level employer entities in Loket
IF OBJECT_ID('loket.Employers', 'U') IS NULL
CREATE TABLE loket.Employers (
    EmployerId          UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
    ExternalEmployerId  VARCHAR(100)     NOT NULL UNIQUE,
    Name                NVARCHAR(500)    NOT NULL,
    CountryCode         VARCHAR(10)      NULL,
    IsActive            BIT              NOT NULL DEFAULT 1,
    SyncedAt            DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- Payroll Administrations: per-employer payroll admin entities
IF OBJECT_ID('loket.PayrollAdministrations', 'U') IS NULL
CREATE TABLE loket.PayrollAdministrations (
    AdministrationId        UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
    ExternalAdministrationId VARCHAR(100)    NOT NULL,
    EmployerId              UNIQUEIDENTIFIER NOT NULL REFERENCES loket.Employers(EmployerId),
    Name                    NVARCHAR(500)    NOT NULL,
    IsActive                BIT              NOT NULL DEFAULT 1,
    SyncedAt                DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedAt               DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    UNIQUE (ExternalAdministrationId, EmployerId)
);
GO

-- Functions: per-employer function metadata (role definitions)
IF OBJECT_ID('loket.Functions', 'U') IS NULL
CREATE TABLE loket.Functions (
    FunctionId          UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
    ExternalFunctionId  VARCHAR(100)     NOT NULL,
    EmployerId          UNIQUEIDENTIFIER NOT NULL REFERENCES loket.Employers(EmployerId),
    Name                NVARCHAR(500)    NOT NULL,
    Code                VARCHAR(50)      NULL,
    IsActive            BIT              NOT NULL DEFAULT 1,
    SyncedAt            DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    UNIQUE (ExternalFunctionId, EmployerId)
);
GO

-- Document Templates: per-employer document template metadata
IF OBJECT_ID('loket.DocumentTemplates', 'U') IS NULL
CREATE TABLE loket.DocumentTemplates (
    TemplateId          UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
    ExternalTemplateId  VARCHAR(100)     NOT NULL,
    EmployerId          UNIQUEIDENTIFIER NOT NULL REFERENCES loket.Employers(EmployerId),
    Description         NVARCHAR(1000)   NULL,
    TargetCategory      NVARCHAR(200)    NULL,
    Year                INT              NULL,
    IsActive            BIT              NOT NULL DEFAULT 1,
    SyncedAt            DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    UNIQUE (ExternalTemplateId, EmployerId)
);
GO

-- Staging tables for MERGE pattern (gotcha #30)
IF OBJECT_ID('loket.Employers_Staging', 'U') IS NULL
CREATE TABLE loket.Employers_Staging (
    ExternalEmployerId  VARCHAR(100)     NOT NULL,
    Name                NVARCHAR(500)    NOT NULL,
    CountryCode         VARCHAR(10)      NULL
);
GO

IF OBJECT_ID('loket.PayrollAdministrations_Staging', 'U') IS NULL
CREATE TABLE loket.PayrollAdministrations_Staging (
    ExternalAdministrationId VARCHAR(100)  NOT NULL,
    ExternalEmployerId       VARCHAR(100)  NOT NULL,
    Name                     NVARCHAR(500) NOT NULL
);
GO

-- ============================================================================
-- Employee Type Request Permissions (hr schema)
-- ============================================================================

IF OBJECT_ID('hr.EmployeeTypeRequestPermissions', 'U') IS NULL
CREATE TABLE hr.EmployeeTypeRequestPermissions (
    PermissionId        UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
    EmployeeTypeId      UNIQUEIDENTIFIER NOT NULL REFERENCES hr.EmployeeTypes(EmployeeTypeId),
    RequestType         VARCHAR(20)      NOT NULL CHECK (RequestType IN ('new','extension','change','ending')),
    MinRequesterLevel   VARCHAR(10)      NOT NULL CHECK (MinRequesterLevel IN ('VM','AVM','RM','CM','MD')),
    MinApproverLevel    VARCHAR(10)      NOT NULL CHECK (MinApproverLevel IN ('RM','CM','MD')),
    IsActive            BIT              NOT NULL DEFAULT 1,
    CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    UNIQUE (EmployeeTypeId, RequestType)
);
GO

-- ============================================================================
-- Contract Type Mappings
-- Maps (employee type × venue × contract type × age range) to Loket template.
-- ============================================================================

IF OBJECT_ID('hr.ContractTypeMappings', 'U') IS NULL
CREATE TABLE hr.ContractTypeMappings (
    MappingId           UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
    EmployeeTypeId      UNIQUEIDENTIFIER NOT NULL REFERENCES hr.EmployeeTypes(EmployeeTypeId),
    VenueId             UNIQUEIDENTIFIER NOT NULL,
    ContractType        VARCHAR(30)      NOT NULL CHECK (ContractType IN ('fulltime','parttime','zero_hours')),
    AgeFrom             INT              NOT NULL DEFAULT 14,
    AgeTo               INT              NOT NULL DEFAULT 99,
    LoketTemplateId     VARCHAR(100)     NULL,
    TemplateName        NVARCHAR(500)    NULL,
    Description         NVARCHAR(1000)   NULL,
    IsActive            BIT              NOT NULL DEFAULT 1,
    CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- ============================================================================
-- Master Templates (DOCX with custom salary placeholders)
-- ============================================================================

IF OBJECT_ID('hr.MasterTemplates', 'U') IS NULL
CREATE TABLE hr.MasterTemplates (
    MasterTemplateId    UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
    Name                NVARCHAR(500)    NOT NULL,
    BlobPath            NVARCHAR(2000)   NOT NULL,
    ContractType        VARCHAR(30)      NOT NULL CHECK (ContractType IN ('fulltime','parttime','zero_hours')),
    EmployeeTypeId      UNIQUEIDENTIFIER NULL REFERENCES hr.EmployeeTypes(EmployeeTypeId),
    Category            NVARCHAR(200)    NULL,
    Description         NVARCHAR(1000)   NULL,
    IsActive            BIT              NOT NULL DEFAULT 1,
    CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- ============================================================================
-- Generated Templates (salary-resolved from master templates)
-- ============================================================================

IF OBJECT_ID('hr.GeneratedTemplates', 'U') IS NULL
CREATE TABLE hr.GeneratedTemplates (
    GeneratedTemplateId UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
    MasterTemplateId    UNIQUEIDENTIFIER NOT NULL REFERENCES hr.MasterTemplates(MasterTemplateId),
    SalaryMappingId     UNIQUEIDENTIFIER NOT NULL REFERENCES hr.SalaryMappings(SalaryMappingId),
    VersionLabel        NVARCHAR(50)     NOT NULL,
    BlobPath            NVARCHAR(2000)   NOT NULL,
    AgeFrom             INT              NOT NULL,
    AgeTo               INT              NOT NULL,
    BaseSalary          DECIMAL(10,2)    NOT NULL,
    HolidayMoney        DECIMAL(10,2)    NOT NULL DEFAULT 0,
    HolidayPay          DECIMAL(10,2)    NOT NULL DEFAULT 0,
    TotalSalaryHourly   DECIMAL(10,2)    NOT NULL,
    PushedToLoketAt     DATETIME2        NULL,
    LoketTemplateId     VARCHAR(100)     NULL,
    IsActive            BIT              NOT NULL DEFAULT 1,
    CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- ============================================================================
-- Migration: hr.LoketEmployers -> um.VenueMappings
-- Run AFTER deploying Loket as source system in venue management.
-- DO NOT drop hr.LoketEmployers until all services read from VenueMappings.
-- ============================================================================

-- INSERT INTO um.VenueMappings (VenueId, SourceSystem, SourceVenueId, SourceVenueName, IsPrimary)
-- SELECT VenueId, 'loket', LoketEmployerExternalId, EmployerName, 0
-- FROM hr.LoketEmployers WHERE IsActive = 1
-- AND NOT EXISTS (
--     SELECT 1 FROM um.VenueMappings
--     WHERE VenueId = hr.LoketEmployers.VenueId AND SourceSystem = 'loket'
-- );
-- GO
