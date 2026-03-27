-- Migration: Create HR schema for Loket integration and employee lifecycle management
-- Supports: onboarding, extensions, changes, termination flows

-- Step 0: Create schema
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'hr')
BEGIN
    EXEC('CREATE SCHEMA hr');
    PRINT 'Schema [hr] created.';
END
GO

-- Step 1: LoketEmployers — maps venues to Loket employer IDs (from employer_ids.json)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'LoketEmployers' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.LoketEmployers (
        LoketEmployerId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        VenueId UNIQUEIDENTIFIER NOT NULL,
        LoketEmployerExternalId NVARCHAR(100) NOT NULL,
        EmployerName NVARCHAR(200) NOT NULL,
        CountryCode NVARCHAR(2) NOT NULL DEFAULT 'NL',
        IsActive BIT NOT NULL DEFAULT 1,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_LoketEmployers_VenueId
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId),
        CONSTRAINT UQ_LoketEmployers_LoketEmployerExternalId UNIQUE (LoketEmployerExternalId),
        CONSTRAINT UQ_LoketEmployers_VenueId UNIQUE (VenueId)
    );

    CREATE NONCLUSTERED INDEX IX_LoketEmployers_VenueId ON hr.LoketEmployers (VenueId);
    CREATE NONCLUSTERED INDEX IX_LoketEmployers_IsActive ON hr.LoketEmployers (IsActive) WHERE IsActive = 1;

    PRINT 'Table [hr].[LoketEmployers] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [hr].[LoketEmployers] already exists.';
END
GO

-- Step 2: EmployeeTypes — job types (All-Round Medewerker, Teamleider, etc.)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'EmployeeTypes' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.EmployeeTypes (
        EmployeeTypeId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        Name NVARCHAR(200) NOT NULL,
        Description NVARCHAR(500) NULL,
        IsActive BIT NOT NULL DEFAULT 1,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT UQ_EmployeeTypes_Name UNIQUE (Name)
    );

    PRINT 'Table [hr].[EmployeeTypes] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [hr].[EmployeeTypes] already exists.';
END
GO

-- Step 3: SalaryMappings — salary by employee type and age bracket
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'SalaryMappings' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.SalaryMappings (
        SalaryMappingId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        EmployeeTypeId UNIQUEIDENTIFIER NOT NULL,
        AgeFrom INT NOT NULL,
        AgeTo INT NOT NULL,
        BaseSalary DECIMAL(10,2) NOT NULL,
        HolidayMoney DECIMAL(10,2) NOT NULL DEFAULT 0,
        HolidayPay DECIMAL(10,2) NOT NULL DEFAULT 0,
        IsActive BIT NOT NULL DEFAULT 1,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_SalaryMappings_EmployeeTypeId
            FOREIGN KEY (EmployeeTypeId) REFERENCES hr.EmployeeTypes(EmployeeTypeId),
        CONSTRAINT UQ_SalaryMappings_Type_Age UNIQUE (EmployeeTypeId, AgeFrom, AgeTo)
    );

    CREATE NONCLUSTERED INDEX IX_SalaryMappings_EmployeeTypeId ON hr.SalaryMappings (EmployeeTypeId);
    CREATE NONCLUSTERED INDEX IX_SalaryMappings_IsActive ON hr.SalaryMappings (IsActive) WHERE IsActive = 1;

    PRINT 'Table [hr].[SalaryMappings] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [hr].[SalaryMappings] already exists.';
END
GO

-- Step 4: ContractTemplates — Loket document templates by employment type
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ContractTemplates' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.ContractTemplates (
        ContractTemplateId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        Name NVARCHAR(200) NOT NULL,
        LoketTemplateId NVARCHAR(100) NULL,
        EmploymentType NVARCHAR(50) NOT NULL,
        IsActive BIT NOT NULL DEFAULT 1,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_ContractTemplates_EmploymentType
            CHECK (EmploymentType IN ('new', 'extension', 'change', 'fulltime', 'parttime', 'zero_hours'))
    );

    CREATE NONCLUSTERED INDEX IX_ContractTemplates_EmploymentType ON hr.ContractTemplates (EmploymentType);

    PRINT 'Table [hr].[ContractTemplates] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [hr].[ContractTemplates] already exists.';
END
GO

-- Step 5: EmployeeTypeFunctionMappings — venue-specific Loket function keys
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'EmployeeTypeFunctionMappings' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.EmployeeTypeFunctionMappings (
        MappingId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        EmployeeTypeId UNIQUEIDENTIFIER NOT NULL,
        VenueId UNIQUEIDENTIFIER NOT NULL,
        LoketFunctionKey NVARCHAR(100) NOT NULL,
        LoketFunctionName NVARCHAR(200) NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_EmpTypeFuncMap_EmployeeTypeId
            FOREIGN KEY (EmployeeTypeId) REFERENCES hr.EmployeeTypes(EmployeeTypeId),
        CONSTRAINT FK_EmpTypeFuncMap_VenueId
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId),
        CONSTRAINT UQ_EmpTypeFuncMap_Type_Venue UNIQUE (EmployeeTypeId, VenueId)
    );

    CREATE NONCLUSTERED INDEX IX_EmpTypeFuncMap_EmployeeTypeId ON hr.EmployeeTypeFunctionMappings (EmployeeTypeId);
    CREATE NONCLUSTERED INDEX IX_EmpTypeFuncMap_VenueId ON hr.EmployeeTypeFunctionMappings (VenueId);

    PRINT 'Table [hr].[EmployeeTypeFunctionMappings] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [hr].[EmployeeTypeFunctionMappings] already exists.';
END
GO

-- Step 6: EmployeeRequests — core request table for all employee lifecycle actions
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'EmployeeRequests' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.EmployeeRequests (
        EmployeeRequestId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        VenueId UNIQUEIDENTIFIER NOT NULL,
        LoketEmployerId UNIQUEIDENTIFIER NULL,
        RequestType NVARCHAR(20) NOT NULL,
        RequesterUserId UNIQUEIDENTIFIER NOT NULL,
        ApproverUserId UNIQUEIDENTIFIER NULL,
        Status NVARCHAR(30) NOT NULL DEFAULT 'draft',
        RejectionReason NVARCHAR(2000) NULL,
        EmployeeFirstName NVARCHAR(100) NOT NULL,
        EmployeeLastName NVARCHAR(100) NOT NULL,
        EmployeeEmail NVARCHAR(200) NULL,
        EmployeeTypeId UNIQUEIDENTIFIER NULL,
        EmploymentType NVARCHAR(20) NULL,
        StartDate DATE NULL,
        EndDate DATE NULL,
        HoursPerWeek DECIMAL(5,2) NULL,
        ChangeType NVARCHAR(50) NULL,
        ChangeOldValue NVARCHAR(500) NULL,
        ChangeNewValue NVARCHAR(500) NULL,
        TerminationType NVARCHAR(30) NULL,
        LoketConceptEmployeeId NVARCHAR(100) NULL,
        LoketEmployeeId NVARCHAR(100) NULL,
        LoketStatus NVARCHAR(50) NULL,
        ApprovedAt DATETIME2 NULL,
        RejectedAt DATETIME2 NULL,
        CompletedAt DATETIME2 NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_EmployeeRequests_VenueId
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId),
        CONSTRAINT FK_EmployeeRequests_LoketEmployerId
            FOREIGN KEY (LoketEmployerId) REFERENCES hr.LoketEmployers(LoketEmployerId),
        CONSTRAINT FK_EmployeeRequests_EmployeeTypeId
            FOREIGN KEY (EmployeeTypeId) REFERENCES hr.EmployeeTypes(EmployeeTypeId),
        CONSTRAINT CK_EmployeeRequests_RequestType
            CHECK (RequestType IN ('new', 'extension', 'change', 'ending')),
        CONSTRAINT CK_EmployeeRequests_Status
            CHECK (Status IN ('draft', 'pending_approval', 'approved', 'rejected', 'processing', 'completed', 'failed', 'cancelled')),
        CONSTRAINT CK_EmployeeRequests_EmploymentType
            CHECK (EmploymentType IS NULL OR EmploymentType IN ('fulltime', 'parttime', 'zero_hours')),
        CONSTRAINT CK_EmployeeRequests_TerminationType
            CHECK (TerminationType IS NULL OR TerminationType IN ('resignation', 'dismissal', 'mutual', 'end_of_contract'))
    );

    CREATE NONCLUSTERED INDEX IX_EmployeeRequests_VenueId ON hr.EmployeeRequests (VenueId);
    CREATE NONCLUSTERED INDEX IX_EmployeeRequests_RequesterUserId ON hr.EmployeeRequests (RequesterUserId);
    CREATE NONCLUSTERED INDEX IX_EmployeeRequests_Status ON hr.EmployeeRequests (Status);
    CREATE NONCLUSTERED INDEX IX_EmployeeRequests_RequestType ON hr.EmployeeRequests (RequestType);
    CREATE NONCLUSTERED INDEX IX_EmployeeRequests_LoketConceptEmployeeId
        ON hr.EmployeeRequests (LoketConceptEmployeeId) WHERE LoketConceptEmployeeId IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_EmployeeRequests_LoketStatus ON hr.EmployeeRequests (LoketStatus) WHERE LoketStatus IS NOT NULL;

    PRINT 'Table [hr].[EmployeeRequests] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [hr].[EmployeeRequests] already exists.';
END
GO

-- Step 7: OnboardingRequests — token-based public onboarding forms
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'OnboardingRequests' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.OnboardingRequests (
        OnboardingRequestId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        EmployeeRequestId UNIQUEIDENTIFIER NOT NULL,
        Token NVARCHAR(200) NOT NULL,
        TokenExpiresAt DATETIME2 NOT NULL,
        TokenUsedAt DATETIME2 NULL,
        FormDataJson NVARCHAR(MAX) NULL,
        Status NVARCHAR(20) NOT NULL DEFAULT 'pending',
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_OnboardingRequests_EmployeeRequestId
            FOREIGN KEY (EmployeeRequestId) REFERENCES hr.EmployeeRequests(EmployeeRequestId) ON DELETE CASCADE,
        CONSTRAINT UQ_OnboardingRequests_Token UNIQUE (Token),
        CONSTRAINT UQ_OnboardingRequests_EmployeeRequestId UNIQUE (EmployeeRequestId),
        CONSTRAINT CK_OnboardingRequests_Status
            CHECK (Status IN ('pending', 'submitted', 'processed', 'failed', 'expired'))
    );

    CREATE NONCLUSTERED INDEX IX_OnboardingRequests_Token ON hr.OnboardingRequests (Token);
    CREATE NONCLUSTERED INDEX IX_OnboardingRequests_Status ON hr.OnboardingRequests (Status);

    PRINT 'Table [hr].[OnboardingRequests] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [hr].[OnboardingRequests] already exists.';
END
GO

-- Step 8: ContractActions — tracks contract generation, signing, and conversion events
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ContractActions' AND schema_id = SCHEMA_ID('hr'))
BEGIN
    CREATE TABLE hr.ContractActions (
        ContractActionId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        EmployeeRequestId UNIQUEIDENTIFIER NOT NULL,
        ActionType NVARCHAR(20) NOT NULL,
        LoketDocumentId NVARCHAR(100) NULL,
        SignatureStatus NVARCHAR(50) NULL,
        ErrorMessage NVARCHAR(2000) NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CompletedAt DATETIME2 NULL,

        CONSTRAINT FK_ContractActions_EmployeeRequestId
            FOREIGN KEY (EmployeeRequestId) REFERENCES hr.EmployeeRequests(EmployeeRequestId) ON DELETE CASCADE,
        CONSTRAINT CK_ContractActions_ActionType
            CHECK (ActionType IN ('generate', 'sign', 'convert'))
    );

    CREATE NONCLUSTERED INDEX IX_ContractActions_EmployeeRequestId ON hr.ContractActions (EmployeeRequestId);
    CREATE NONCLUSTERED INDEX IX_ContractActions_ActionType ON hr.ContractActions (ActionType);
    CREATE NONCLUSTERED INDEX IX_ContractActions_SignatureStatus
        ON hr.ContractActions (SignatureStatus) WHERE SignatureStatus IS NOT NULL;

    PRINT 'Table [hr].[ContractActions] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [hr].[ContractActions] already exists.';
END
GO
