-- Migration: Create workforce schema and workforce data tables
-- This schema stores workforce data synced from Nostradamus BI system
-- System of record for employees, hours, planning, revenue, and related data
-- Workers (L5d) will sync data from Nostradamus API into these tables

-- Step 1: Create workforce schema
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'workforce')
BEGIN
    DECLARE @sql NVARCHAR(MAX) = 'CREATE SCHEMA workforce';
    EXEC sp_executesql @sql;
    PRINT 'Schema [workforce] created successfully.';
END
ELSE
BEGIN
    PRINT 'Schema [workforce] already exists.';
END

-- Step 2: Create Offices table (Filiaal)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Offices' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Offices (
        OfficeId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        Name NVARCHAR(200) NOT NULL,
        AccountantId NVARCHAR(100) NULL,  -- External ID from Nostradamus
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (filiaal_id)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        -- Ensure name is unique
        CONSTRAINT UQ_Offices_Name UNIQUE (Name),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Offices_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for name lookups
    CREATE NONCLUSTERED INDEX IX_Offices_Name ON workforce.Offices (Name);
    
    -- Filtered unique index for accountant ID (ensures uniqueness when provided)
    -- Note: SQL Server doesn't support filtered UNIQUE constraints, so we use a filtered unique index
    CREATE UNIQUE NONCLUSTERED INDEX UQ_Offices_AccountantId 
        ON workforce.Offices (AccountantId) WHERE AccountantId IS NOT NULL;
    
    -- Index for accountant ID lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_Offices_AccountantId 
        ON workforce.Offices (AccountantId) WHERE AccountantId IS NOT NULL;
    
    -- Index for source key lookups (for sync operations)
    -- Note: Only create if columns exist (defensive check)
    IF EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Offices'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Offices'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Offices_SourceKey 
            ON workforce.Offices (SourceSystem, SourceKey);
    END
    
    PRINT 'Table [workforce].[Offices] created successfully.';
END

-- Always check and add missing columns (even if table was just created, this is idempotent)
PRINT 'Checking for missing columns in workforce.Offices...';
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Offices'))
BEGIN
    PRINT 'Adding column SourceSystem to workforce.Offices...';
    ALTER TABLE workforce.Offices ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
    PRINT 'Added column SourceSystem to workforce.Offices';
END
ELSE
BEGIN
    PRINT 'Column SourceSystem already exists in workforce.Offices';
END

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Offices'))
BEGIN
    PRINT 'Adding column SourceKey to workforce.Offices...';
    ALTER TABLE workforce.Offices ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
    -- Use dynamic SQL to update existing rows (avoids parser validation error)
    DECLARE @UpdateSourceKeySql NVARCHAR(MAX);
    SET @UpdateSourceKeySql = N'UPDATE workforce.Offices SET SourceKey = CAST(OfficeId AS NVARCHAR(100)) WHERE SourceKey = ''''';
    EXEC sp_executesql @UpdateSourceKeySql;
    PRINT 'Added column SourceKey to workforce.Offices';
END
ELSE
BEGIN
    PRINT 'Column SourceKey already exists in workforce.Offices';
END

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Offices'))
BEGIN
    PRINT 'Adding column LastSyncedAt to workforce.Offices...';
    ALTER TABLE workforce.Offices ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
    PRINT 'Added column LastSyncedAt to workforce.Offices';
END
ELSE
BEGIN
    PRINT 'Column LastSyncedAt already exists in workforce.Offices';
END

-- Add unique constraint if it doesn't exist
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Offices_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Offices'))
BEGIN
    PRINT 'Adding unique constraint UQ_Offices_SourceSystem_SourceKey...';
    ALTER TABLE workforce.Offices ADD CONSTRAINT UQ_Offices_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
    PRINT 'Added unique constraint UQ_Offices_SourceSystem_SourceKey';
END
ELSE
BEGIN
    PRINT 'Unique constraint UQ_Offices_SourceSystem_SourceKey already exists';
END

-- Create index if it doesn't exist
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Offices_SourceKey' AND object_id = OBJECT_ID('workforce.Offices'))
    AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Offices'))
    AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Offices'))
BEGIN
    PRINT 'Creating index IX_Offices_SourceKey...';
    CREATE NONCLUSTERED INDEX IX_Offices_SourceKey 
        ON workforce.Offices (SourceSystem, SourceKey);
    PRINT 'Created index IX_Offices_SourceKey';
END
ELSE
BEGIN
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Offices_SourceKey' AND object_id = OBJECT_ID('workforce.Offices'))
    BEGIN
        PRINT 'Index IX_Offices_SourceKey already exists';
    END
    ELSE
    BEGIN
        PRINT 'Index IX_Offices_SourceKey not created - SourceSystem or SourceKey columns missing';
    END
END

-- Step 3: Create Departments table (Afdeling)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Departments' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Departments (
        DepartmentId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        Reference NVARCHAR(100) NULL,  -- External reference code
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (afdeling_id)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Departments_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId) ON DELETE CASCADE,
        
        -- Ensure name is unique within an office
        CONSTRAINT UQ_Departments_OfficeId_Name UNIQUE (OfficeId, Name),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Departments_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Departments_OfficeId ON workforce.Departments (OfficeId);
    
    -- Index for name lookups
    CREATE NONCLUSTERED INDEX IX_Departments_Name ON workforce.Departments (Name);
    
    -- Index for source key lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_Departments_SourceKey 
        ON workforce.Departments (SourceSystem, SourceKey);
    
    PRINT 'Table [workforce].[Departments] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Departments] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Departments'))
    BEGIN
        ALTER TABLE workforce.Departments ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Departments';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Departments'))
    BEGIN
        ALTER TABLE workforce.Departments ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        DECLARE @UpdateDeptSourceKeySql NVARCHAR(MAX);
        SET @UpdateDeptSourceKeySql = N'UPDATE workforce.Departments SET SourceKey = CAST(DepartmentId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdateDeptSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Departments';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Departments'))
    BEGIN
        ALTER TABLE workforce.Departments ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Departments';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Departments_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Departments'))
    BEGIN
        ALTER TABLE workforce.Departments ADD CONSTRAINT UQ_Departments_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Departments_SourceSystem_SourceKey';
    END
    
    -- Create index if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Departments_SourceKey' AND object_id = OBJECT_ID('workforce.Departments'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Departments'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Departments_SourceKey 
            ON workforce.Departments (SourceSystem, SourceKey);
        PRINT 'Created index IX_Departments_SourceKey';
    END
END

-- Step 4: Create Teams table
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Teams' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Teams (
        TeamId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        DepartmentId UNIQUEIDENTIFIER NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (team_id)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Teams_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId) ON DELETE NO ACTION,
        
        CONSTRAINT FK_Teams_DepartmentId 
            FOREIGN KEY (DepartmentId) REFERENCES workforce.Departments(DepartmentId) ON DELETE CASCADE,
        
        -- Ensure name is unique within a department
        CONSTRAINT UQ_Teams_DepartmentId_Name UNIQUE (DepartmentId, Name),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Teams_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for department lookups
    CREATE NONCLUSTERED INDEX IX_Teams_DepartmentId ON workforce.Teams (DepartmentId);
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Teams_OfficeId ON workforce.Teams (OfficeId);
    
    -- Index for source key lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_Teams_SourceKey 
        ON workforce.Teams (SourceSystem, SourceKey);
    
    PRINT 'Table [workforce].[Teams] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Teams] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Teams'))
    BEGIN
        ALTER TABLE workforce.Teams ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Teams';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Teams'))
    BEGIN
        ALTER TABLE workforce.Teams ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        DECLARE @UpdateTeamSourceKeySql NVARCHAR(MAX);
        SET @UpdateTeamSourceKeySql = N'UPDATE workforce.Teams SET SourceKey = CAST(TeamId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdateTeamSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Teams';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Teams'))
    BEGIN
        ALTER TABLE workforce.Teams ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Teams';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Teams_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Teams'))
    BEGIN
        ALTER TABLE workforce.Teams ADD CONSTRAINT UQ_Teams_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Teams_SourceSystem_SourceKey';
    END
    
    -- Create index if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Teams_SourceKey' AND object_id = OBJECT_ID('workforce.Teams'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Teams'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Teams_SourceKey 
            ON workforce.Teams (SourceSystem, SourceKey);
        PRINT 'Created index IX_Teams_SourceKey';
    END
END

-- Step 5: Create Functions table (Functie)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Functions' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Functions (
        FunctionId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        Description NVARCHAR(500) NULL,
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (functie_id)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Functions_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId) ON DELETE CASCADE,
        
        -- Ensure name is unique within an office
        CONSTRAINT UQ_Functions_OfficeId_Name UNIQUE (OfficeId, Name),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Functions_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Functions_OfficeId ON workforce.Functions (OfficeId);
    
    -- Index for name lookups
    CREATE NONCLUSTERED INDEX IX_Functions_Name ON workforce.Functions (Name);
    
    -- Index for source key lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_Functions_SourceKey 
        ON workforce.Functions (SourceSystem, SourceKey);
    
    PRINT 'Table [workforce].[Functions] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Functions] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Functions'))
    BEGIN
        ALTER TABLE workforce.Functions ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Functions';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Functions'))
    BEGIN
        ALTER TABLE workforce.Functions ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        DECLARE @UpdateFuncSourceKeySql NVARCHAR(MAX);
        SET @UpdateFuncSourceKeySql = N'UPDATE workforce.Functions SET SourceKey = CAST(FunctionId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdateFuncSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Functions';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Functions'))
    BEGIN
        ALTER TABLE workforce.Functions ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Functions';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Functions_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Functions'))
    BEGIN
        ALTER TABLE workforce.Functions ADD CONSTRAINT UQ_Functions_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Functions_SourceSystem_SourceKey';
    END
    
    -- Create index if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Functions_SourceKey' AND object_id = OBJECT_ID('workforce.Functions'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Functions'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Functions_SourceKey 
            ON workforce.Functions (SourceSystem, SourceKey);
        PRINT 'Created index IX_Functions_SourceKey';
    END
END

-- Step 6: Create Employees table (Personeel/Staff)
-- Note: Privacy-preserving - personal identifiers (name, email, phone) removed
-- Geographic and contract data retained for analytics drilldown
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Employees' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Employees (
        EmployeeId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        DepartmentId UNIQUEIDENTIFIER NULL,
        TeamId UNIQUEIDENTIFIER NULL,
        FunctionId UNIQUEIDENTIFIER NULL,
        AccountantNumber NVARCHAR(100) NULL,  -- External ID from Nostradamus (card_accountant_number or card_clock_number)
        DateOfBirth DATE NULL,  -- Stored for continuous age calculation
        Gender NVARCHAR(20) NULL,  -- 'M', 'F', etc.
        StartDate DATE NOT NULL,
        EndDate DATE NULL,  -- NULL = active, set when employee leaves
        ContractHours DECIMAL(5,2) NULL,  -- Hours per week/month
        HourlySalary DECIMAL(10,2) NULL,
        SalaryRate DECIMAL(10,2) NULL,  -- Additional salary rate (card_salary_rate)
        ContractType NVARCHAR(50) NULL,  -- 'permanent', 'temporary', 'freelance', etc. (from card_contract_profile or derived)
        ContractProfile INT NULL,  -- Contract profile ID (card_contract_profile)
        EmploymentType NVARCHAR(20) NULL,  -- 'full-time', 'part-time', 'casual' (derived from ContractHours)
        Status NVARCHAR(20) NOT NULL DEFAULT 'active',  -- 'active', 'inactive'
        -- Geographic data for regional analytics (privacy-safe: no full address)
        AddressCity NVARCHAR(100) NULL,  -- City for regional workforce analysis
        AddressCountry NVARCHAR(100) NULL DEFAULT 'Nederland',  -- Country for international analysis
        -- Compliance certifications
        VogDate DATE NULL,  -- Verklaring Omtrent Gedrag (background check)
        Bhv NVARCHAR(50) NULL,  -- Bedrijfshulpverlener (first aid) certification
        SocialeHygiene NVARCHAR(50) NULL,  -- Social hygiene certification
        Sleutelhouder NVARCHAR(50) NULL,  -- Key holder status
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (card_id)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Employees_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),
        
        CONSTRAINT FK_Employees_DepartmentId 
            FOREIGN KEY (DepartmentId) REFERENCES workforce.Departments(DepartmentId),
        
        CONSTRAINT FK_Employees_TeamId 
            FOREIGN KEY (TeamId) REFERENCES workforce.Teams(TeamId),
        
        CONSTRAINT FK_Employees_FunctionId 
            FOREIGN KEY (FunctionId) REFERENCES workforce.Functions(FunctionId),
        
        -- Ensure status is valid
        CONSTRAINT CK_Employees_StatusValid 
            CHECK (Status IN ('active', 'inactive')),
        
        -- Ensure date of birth is reasonable (not in future, not too old)
        CONSTRAINT CK_Employees_DateOfBirthValid 
            CHECK (DateOfBirth IS NULL OR (DateOfBirth <= CAST(GETDATE() AS DATE) AND DateOfBirth >= DATEADD(YEAR, -100, CAST(GETDATE() AS DATE)))),
        
        -- Ensure employment type is valid if provided
        CONSTRAINT CK_Employees_EmploymentTypeValid 
            CHECK (EmploymentType IS NULL OR EmploymentType IN ('full-time', 'part-time', 'casual', 'temporary', 'nul uren')),
        
        -- Ensure contract hours is positive if provided
        CONSTRAINT CK_Employees_ContractHoursPositive 
            CHECK (ContractHours IS NULL OR ContractHours > 0),
        
        -- Ensure hourly salary is positive if provided
        CONSTRAINT CK_Employees_HourlySalaryPositive 
            CHECK (HourlySalary IS NULL OR HourlySalary >= 0),
        
        -- Ensure end date is after start date if both provided
        CONSTRAINT CK_Employees_EndDateAfterStartDate 
            CHECK (EndDate IS NULL OR StartDate IS NULL OR EndDate >= StartDate),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Employees_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Employees_OfficeId ON workforce.Employees (OfficeId);
    
    -- Index for department lookups
    CREATE NONCLUSTERED INDEX IX_Employees_DepartmentId 
        ON workforce.Employees (DepartmentId) WHERE DepartmentId IS NOT NULL;
    
    -- Index for team lookups
    CREATE NONCLUSTERED INDEX IX_Employees_TeamId 
        ON workforce.Employees (TeamId) WHERE TeamId IS NOT NULL;
    
    -- Index for status filtering (common query)
    CREATE NONCLUSTERED INDEX IX_Employees_Status 
        ON workforce.Employees (Status) WHERE Status = 'active';
    
    -- Index for accountant number lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_Employees_AccountantNumber 
        ON workforce.Employees (AccountantNumber) WHERE AccountantNumber IS NOT NULL;
    
    -- Index for demographic analytics (age calculated from DateOfBirth)
    -- Note: Only create if columns exist (defensive check) - use dynamic SQL to avoid parser errors
    IF EXISTS (SELECT 1 FROM sys.columns WHERE name = 'DateOfBirth' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'Gender' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Employees_DateOfBirthGender ON workforce.Employees (DateOfBirth, Gender) WHERE DateOfBirth IS NOT NULL AND Gender IS NOT NULL');
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Employees_DateOfBirthGender - columns may not exist';
        END CATCH
    END
    
    -- Index for geographic analytics
    -- Note: Only create if columns exist (defensive check) - use dynamic SQL to avoid parser errors
    IF EXISTS (SELECT 1 FROM sys.columns WHERE name = 'AddressCity' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'AddressCountry' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Employees_Geographic ON workforce.Employees (AddressCity, AddressCountry) WHERE AddressCity IS NOT NULL');
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Employees_Geographic - columns may not exist';
        END CATCH
    END
    
    -- Index for source key lookups (for sync operations)
    -- Note: Only create if columns exist (defensive check)
    IF EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Employees_SourceKey 
            ON workforce.Employees (SourceSystem, SourceKey);
    END
    
    -- Index for contract type analytics
    -- Note: Only create if columns exist (defensive check) - use dynamic SQL to avoid parser errors
    IF EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ContractType' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'EmploymentType' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Employees_ContractType ON workforce.Employees (ContractType, EmploymentType) WHERE ContractType IS NOT NULL');
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Employees_ContractType - columns may not exist';
        END CATCH
    END
    
    -- Index for tenure analysis (calculated from StartDate)
    CREATE NONCLUSTERED INDEX IX_Employees_StartDate 
        ON workforce.Employees (StartDate, Status) WHERE Status = 'active';
    
    PRINT 'Table [workforce].[Employees] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Employees] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'DateOfBirth' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD DateOfBirth DATE NULL;
        PRINT 'Added column DateOfBirth to workforce.Employees';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'AddressCity' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD AddressCity NVARCHAR(100) NULL;
        PRINT 'Added column AddressCity to workforce.Employees';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'AddressCountry' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD AddressCountry NVARCHAR(100) NULL DEFAULT 'Nederland';
        PRINT 'Added column AddressCountry to workforce.Employees';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ContractType' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD ContractType NVARCHAR(50) NULL;
        PRINT 'Added column ContractType to workforce.Employees';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ContractProfile' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD ContractProfile INT NULL;
        PRINT 'Added column ContractProfile to workforce.Employees';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'EmploymentType' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD EmploymentType NVARCHAR(20) NULL;
        PRINT 'Added column EmploymentType to workforce.Employees';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SalaryRate' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD SalaryRate DECIMAL(10,2) NULL;
        PRINT 'Added column SalaryRate to workforce.Employees';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Employees';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        -- Update existing rows with a temporary source key - use dynamic SQL
        DECLARE @UpdateEmpSourceKeySql NVARCHAR(MAX);
        SET @UpdateEmpSourceKeySql = N'UPDATE workforce.Employees SET SourceKey = CAST(EmployeeId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdateEmpSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Employees';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Employees';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Employees_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        ALTER TABLE workforce.Employees ADD CONSTRAINT UQ_Employees_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Employees_SourceSystem_SourceKey';
    END
    
    -- Create indexes if they don't exist and columns exist
    -- Use dynamic SQL to avoid parse-time column validation errors
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Employees_DateOfBirthGender' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'DateOfBirth' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'Gender' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Employees_DateOfBirthGender ON workforce.Employees (DateOfBirth, Gender) WHERE DateOfBirth IS NOT NULL AND Gender IS NOT NULL');
            PRINT 'Created index IX_Employees_DateOfBirthGender';
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Employees_DateOfBirthGender - columns may not exist';
        END CATCH
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Employees_Geographic' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'AddressCity' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'AddressCountry' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Employees_Geographic ON workforce.Employees (AddressCity, AddressCountry) WHERE AddressCity IS NOT NULL');
            PRINT 'Created index IX_Employees_Geographic';
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Employees_Geographic - columns may not exist';
        END CATCH
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Employees_ContractType' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ContractType' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'EmploymentType' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Employees_ContractType ON workforce.Employees (ContractType, EmploymentType) WHERE ContractType IS NOT NULL');
            PRINT 'Created index IX_Employees_ContractType';
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Employees_ContractType - columns may not exist';
        END CATCH
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Employees_SourceKey' AND object_id = OBJECT_ID('workforce.Employees'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Employees'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Employees_SourceKey 
            ON workforce.Employees (SourceSystem, SourceKey);
        PRINT 'Created index IX_Employees_SourceKey';
    END
END

-- Step 7: Create EmployeeHash table (for anonymization/privacy-preserving analytics)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'EmployeeHash' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.EmployeeHash (
        EmployeeHashId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        Hash NVARCHAR(64) NOT NULL,  -- SHA-256 hash (64 hex characters)
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_EmployeeHash_EmployeeId 
            FOREIGN KEY (EmployeeId) REFERENCES workforce.Employees(EmployeeId) ON DELETE CASCADE,
        
        -- Ensure hash is unique
        CONSTRAINT UQ_EmployeeHash_Hash UNIQUE (Hash),
        
        -- Ensure one hash per employee
        CONSTRAINT UQ_EmployeeHash_EmployeeId UNIQUE (EmployeeId)
    );
    
    -- Index for hash lookups (most common query)
    CREATE NONCLUSTERED INDEX IX_EmployeeHash_Hash ON workforce.EmployeeHash (Hash);
    
    -- Index for employee lookups
    CREATE NONCLUSTERED INDEX IX_EmployeeHash_EmployeeId ON workforce.EmployeeHash (EmployeeId);
    
    PRINT 'Table [workforce].[EmployeeHash] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[EmployeeHash] already exists.';
END

-- Step 8: Create OfficeHash table (for anonymization/privacy-preserving analytics)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'OfficeHash' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.OfficeHash (
        OfficeHashId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        Hash NVARCHAR(64) NOT NULL,  -- SHA-256 hash (64 hex characters)
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_OfficeHash_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId) ON DELETE CASCADE,
        
        -- Ensure hash is unique
        CONSTRAINT UQ_OfficeHash_Hash UNIQUE (Hash),
        
        -- Ensure one hash per office
        CONSTRAINT UQ_OfficeHash_OfficeId UNIQUE (OfficeId)
    );
    
    -- Index for hash lookups (most common query)
    CREATE NONCLUSTERED INDEX IX_OfficeHash_Hash ON workforce.OfficeHash (Hash);
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_OfficeHash_OfficeId ON workforce.OfficeHash (OfficeId);
    
    PRINT 'Table [workforce].[OfficeHash] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[OfficeHash] already exists.';
END

-- Step 9: Create Contracts table
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Contracts' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Contracts (
        ContractId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        Type NVARCHAR(50) NOT NULL,  -- 'permanent', 'temporary', 'freelance', etc.
        StartDate DATE NOT NULL,
        EndDate DATE NULL,  -- NULL = indefinite
        HoursPerWeek DECIMAL(5,2) NULL,
        Salary DECIMAL(10,2) NULL,  -- Monthly/annual salary
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Contracts_EmployeeId 
            FOREIGN KEY (EmployeeId) REFERENCES workforce.Employees(EmployeeId) ON DELETE CASCADE,
        
        -- Ensure end date is after start date if both provided
        CONSTRAINT CK_Contracts_EndDateAfterStartDate 
            CHECK (EndDate IS NULL OR EndDate >= StartDate),
        
        -- Ensure hours per week is positive if provided
        CONSTRAINT CK_Contracts_HoursPerWeekPositive 
            CHECK (HoursPerWeek IS NULL OR HoursPerWeek > 0),
        
        -- Ensure salary is positive if provided
        CONSTRAINT CK_Contracts_SalaryPositive 
            CHECK (Salary IS NULL OR Salary >= 0)
    );
    
    -- Index for employee lookups
    CREATE NONCLUSTERED INDEX IX_Contracts_EmployeeId ON workforce.Contracts (EmployeeId);
    
    -- Index for date range queries
    CREATE NONCLUSTERED INDEX IX_Contracts_DateRange 
        ON workforce.Contracts (StartDate, EndDate);
    
    PRINT 'Table [workforce].[Contracts] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Contracts] already exists.';
END

-- Step 10: Create Hours table (Uren - worked hours)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hours' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Hours (
        HourId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,  -- Where the shift occurred (hour_office_id)
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        DepartmentId UNIQUEIDENTIFIER NULL,  -- Department during shift (hour_department_id)
        TeamId UNIQUEIDENTIFIER NULL,  -- Team during shift (hour_team_id)
        Date DATE NOT NULL,
        Hours DECIMAL(5,2) NOT NULL,  -- Total hours worked
        EnterTime TIME NULL,  -- Clock-in time
        ExitTime TIME NULL,  -- Clock-out time
        BreakHours DECIMAL(4,2) NULL,  -- Break duration
        Type NVARCHAR(50) NULL,  -- Shift type code
        TypeName NVARCHAR(200) NULL,  -- Shift type description
        ProjectId INT NULL,  -- Project ID for project-based cost analysis (hour_project_id)
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (hour_id or composite key)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Hours_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),
        
        CONSTRAINT FK_Hours_EmployeeId 
            FOREIGN KEY (EmployeeId) REFERENCES workforce.Employees(EmployeeId),
        
        CONSTRAINT FK_Hours_DepartmentId 
            FOREIGN KEY (DepartmentId) REFERENCES workforce.Departments(DepartmentId),
        
        CONSTRAINT FK_Hours_TeamId 
            FOREIGN KEY (TeamId) REFERENCES workforce.Teams(TeamId),
        
        -- Ensure hours is positive
        CONSTRAINT CK_Hours_HoursPositive 
            CHECK (Hours > 0),
        
        -- Ensure break hours is non-negative if provided
        CONSTRAINT CK_Hours_BreakHoursNonNegative 
            CHECK (BreakHours IS NULL OR BreakHours >= 0),
        
        -- Ensure exit time is after enter time if both provided
        CONSTRAINT CK_Hours_ExitTimeAfterEnterTime 
            CHECK (EnterTime IS NULL OR ExitTime IS NULL OR ExitTime > EnterTime),
        
        -- Ensure one record per employee per date per office (idempotency for sync)
        CONSTRAINT UQ_Hours_EmployeeId_OfficeId_Date UNIQUE (EmployeeId, OfficeId, Date),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Hours_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for employee lookups
    CREATE NONCLUSTERED INDEX IX_Hours_EmployeeId ON workforce.Hours (EmployeeId);
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Hours_OfficeId ON workforce.Hours (OfficeId);
    
    -- Index for date range queries (most common)
    CREATE NONCLUSTERED INDEX IX_Hours_Date 
        ON workforce.Hours (Date DESC, OfficeId);
    
    -- Index for department lookups
    CREATE NONCLUSTERED INDEX IX_Hours_DepartmentId 
        ON workforce.Hours (DepartmentId) WHERE DepartmentId IS NOT NULL;
    
    -- Composite index for employee date queries
    CREATE NONCLUSTERED INDEX IX_Hours_EmployeeId_Date 
        ON workforce.Hours (EmployeeId, Date DESC);
    
    -- Index for project-based analytics
    -- Note: Only create if column exists (defensive check) - use dynamic SQL to avoid parser errors
    IF EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ProjectId' AND object_id = OBJECT_ID('workforce.Hours'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Hours_ProjectId ON workforce.Hours (ProjectId) WHERE ProjectId IS NOT NULL');
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Hours_ProjectId - column may not exist';
        END CATCH
    END
    
    -- Index for source key lookups (for sync operations)
    -- Note: Only create if columns exist (defensive check)
    IF EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Hours'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Hours'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Hours_SourceKey 
            ON workforce.Hours (SourceSystem, SourceKey);
    END
    
    PRINT 'Table [workforce].[Hours] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Hours] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ProjectId' AND object_id = OBJECT_ID('workforce.Hours'))
    BEGIN
        ALTER TABLE workforce.Hours ADD ProjectId INT NULL;
        PRINT 'Added column ProjectId to workforce.Hours';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Hours'))
    BEGIN
        ALTER TABLE workforce.Hours ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Hours';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Hours'))
    BEGIN
        ALTER TABLE workforce.Hours ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        -- Update existing rows with a temporary source key - use dynamic SQL
        DECLARE @UpdateHoursSourceKeySql NVARCHAR(MAX);
        SET @UpdateHoursSourceKeySql = N'UPDATE workforce.Hours SET SourceKey = CAST(HourId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdateHoursSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Hours';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Hours'))
    BEGIN
        ALTER TABLE workforce.Hours ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Hours';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Hours_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Hours'))
    BEGIN
        ALTER TABLE workforce.Hours ADD CONSTRAINT UQ_Hours_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Hours_SourceSystem_SourceKey';
    END
    
    -- Create indexes if they don't exist and columns exist
    -- Use dynamic SQL to avoid parse-time column validation errors
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Hours_ProjectId' AND object_id = OBJECT_ID('workforce.Hours'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ProjectId' AND object_id = OBJECT_ID('workforce.Hours'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Hours_ProjectId ON workforce.Hours (ProjectId) WHERE ProjectId IS NOT NULL');
            PRINT 'Created index IX_Hours_ProjectId';
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Hours_ProjectId - column may not exist';
        END CATCH
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Hours_SourceKey' AND object_id = OBJECT_ID('workforce.Hours'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Hours'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Hours_SourceKey 
            ON workforce.Hours (SourceSystem, SourceKey);
        PRINT 'Created index IX_Hours_SourceKey';
    END
END

-- Step 11: Create Planning table (Rooster - scheduled shifts)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Planning' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Planning (
        PlanningId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        DepartmentId UNIQUEIDENTIFIER NULL,
        TeamId UNIQUEIDENTIFIER NULL,
        Date DATE NOT NULL,
        StartTime TIME NULL,
        EndTime TIME NULL,
        Hours DECIMAL(5,2) NULL,  -- Planned hours
        BreakHours DECIMAL(4,2) NULL,  -- Planned break duration
        Type NVARCHAR(50) NULL,  -- Shift type code
        TypeName NVARCHAR(200) NULL,  -- Shift type description
        ProjectId INT NULL,  -- Project ID for project-based planning (planning_project_id)
        PlanningCosts DECIMAL(10,2) NULL,  -- Planned costs for cost vs actual analysis (planning_costs)
        -- Workplace/workspace at venue (Nostradamus: planning_workplace_id, planning_workspace_name, planning_workspace_type)
        WorkplaceId INT NULL,
        WorkplaceName NVARCHAR(255) NULL,
        WorkplaceType INT NULL,
        Labels NVARCHAR(255) NULL,   -- planning_labels
        Remarks NVARCHAR(255) NULL, -- planning_remarks
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (planning_id or composite key)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Planning_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),
        
        CONSTRAINT FK_Planning_EmployeeId 
            FOREIGN KEY (EmployeeId) REFERENCES workforce.Employees(EmployeeId),
        
        CONSTRAINT FK_Planning_DepartmentId 
            FOREIGN KEY (DepartmentId) REFERENCES workforce.Departments(DepartmentId),
        
        CONSTRAINT FK_Planning_TeamId 
            FOREIGN KEY (TeamId) REFERENCES workforce.Teams(TeamId),
        
        -- Ensure hours is positive if provided
        CONSTRAINT CK_Planning_HoursPositive 
            CHECK (Hours IS NULL OR Hours > 0),
        
        -- Ensure break hours is non-negative if provided
        CONSTRAINT CK_Planning_BreakHoursNonNegative 
            CHECK (BreakHours IS NULL OR BreakHours >= 0),
        
        -- Ensure end time is after start time if both provided
        CONSTRAINT CK_Planning_EndTimeAfterStartTime 
            CHECK (StartTime IS NULL OR EndTime IS NULL OR EndTime > StartTime),
        
        -- Ensure one record per employee/office/day/shift-time combination
        -- (allows multiple shifts per day as long as start/end differ)
        CONSTRAINT UQ_Planning_EmployeeId_OfficeId_Date_StartTime_EndTime
            UNIQUE (EmployeeId, OfficeId, Date, StartTime, EndTime),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Planning_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for employee lookups
    CREATE NONCLUSTERED INDEX IX_Planning_EmployeeId ON workforce.Planning (EmployeeId);
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Planning_OfficeId ON workforce.Planning (OfficeId);
    
    -- Index for date range queries (most common)
    CREATE NONCLUSTERED INDEX IX_Planning_Date 
        ON workforce.Planning (Date DESC, OfficeId);
    
    -- Index for department lookups
    CREATE NONCLUSTERED INDEX IX_Planning_DepartmentId 
        ON workforce.Planning (DepartmentId) WHERE DepartmentId IS NOT NULL;
    
    -- Composite index for employee date queries
    CREATE NONCLUSTERED INDEX IX_Planning_EmployeeId_Date 
        ON workforce.Planning (EmployeeId, Date DESC);
    
    -- Index for project-based analytics
    -- Note: Only create if column exists (defensive check) - use dynamic SQL to avoid parser errors
    IF EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ProjectId' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Planning_ProjectId ON workforce.Planning (ProjectId) WHERE ProjectId IS NOT NULL');
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Planning_ProjectId - column may not exist';
        END CATCH
    END
    
    -- Index for cost analysis
    -- Note: Only create if column exists (defensive check) - use dynamic SQL to avoid parser errors
    IF EXISTS (SELECT 1 FROM sys.columns WHERE name = 'PlanningCosts' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Planning_Costs ON workforce.Planning (PlanningCosts) WHERE PlanningCosts IS NOT NULL');
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Planning_Costs - column may not exist';
        END CATCH
    END
    
    -- Index for source key lookups (for sync operations)
    -- Note: Only create if columns exist (defensive check)
    IF EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Planning'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Planning_SourceKey 
            ON workforce.Planning (SourceSystem, SourceKey);
    END
    
    PRINT 'Table [workforce].[Planning] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Planning] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ProjectId' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD ProjectId INT NULL;
        PRINT 'Added column ProjectId to workforce.Planning';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'PlanningCosts' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD PlanningCosts DECIMAL(10,2) NULL;
        PRINT 'Added column PlanningCosts to workforce.Planning';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Planning';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        -- Update existing rows with a temporary source key - use dynamic SQL
        DECLARE @UpdatePlanningSourceKeySql NVARCHAR(MAX);
        SET @UpdatePlanningSourceKeySql = N'UPDATE workforce.Planning SET SourceKey = CAST(PlanningId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdatePlanningSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Planning';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Planning';
    END
    
    -- Nostradamus planning SDK: workplace/workspace and free text (planning_workplace_id, planning_workspace_name, planning_workspace_type, planning_labels, planning_remarks)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'WorkplaceId' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD WorkplaceId INT NULL;
        PRINT 'Added column WorkplaceId to workforce.Planning';
    END
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'WorkplaceName' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD WorkplaceName NVARCHAR(255) NULL;
        PRINT 'Added column WorkplaceName to workforce.Planning';
    END
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'WorkplaceType' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD WorkplaceType INT NULL;
        PRINT 'Added column WorkplaceType to workforce.Planning';
    END
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'Labels' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD Labels NVARCHAR(255) NULL;
        PRINT 'Added column Labels to workforce.Planning';
    END
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'Remarks' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD Remarks NVARCHAR(255) NULL;
        PRINT 'Added column Remarks to workforce.Planning';
    END
    
    -- Legacy migration: old unique key blocked multiple shifts per day.
    IF EXISTS (
        SELECT 1
        FROM sys.key_constraints
        WHERE type = 'UQ'
          AND name = 'UQ_Planning_EmployeeId_OfficeId_Date'
          AND parent_object_id = OBJECT_ID('workforce.Planning')
    )
    BEGIN
        ALTER TABLE workforce.Planning DROP CONSTRAINT UQ_Planning_EmployeeId_OfficeId_Date;
        PRINT 'Dropped legacy constraint UQ_Planning_EmployeeId_OfficeId_Date';
    END

    -- Add shift-level unique constraint if it doesn't exist
    IF NOT EXISTS (
        SELECT 1
        FROM sys.key_constraints
        WHERE type = 'UQ'
          AND name = 'UQ_Planning_EmployeeId_OfficeId_Date_StartTime_EndTime'
          AND parent_object_id = OBJECT_ID('workforce.Planning')
    )
    BEGIN
        ALTER TABLE workforce.Planning
            ADD CONSTRAINT UQ_Planning_EmployeeId_OfficeId_Date_StartTime_EndTime
            UNIQUE (EmployeeId, OfficeId, Date, StartTime, EndTime);
        PRINT 'Added shift-level unique constraint UQ_Planning_EmployeeId_OfficeId_Date_StartTime_EndTime';
    END

    -- Add unique source key constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Planning_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        ALTER TABLE workforce.Planning ADD CONSTRAINT UQ_Planning_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Planning_SourceSystem_SourceKey';
    END
    
    -- Create indexes if they don't exist and columns exist
    -- Use dynamic SQL to avoid parse-time column validation errors
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Planning_ProjectId' AND object_id = OBJECT_ID('workforce.Planning'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ProjectId' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Planning_ProjectId ON workforce.Planning (ProjectId) WHERE ProjectId IS NOT NULL');
            PRINT 'Created index IX_Planning_ProjectId';
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Planning_ProjectId - column may not exist';
        END CATCH
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Planning_Costs' AND object_id = OBJECT_ID('workforce.Planning'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'PlanningCosts' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        BEGIN TRY
            EXEC('CREATE NONCLUSTERED INDEX IX_Planning_Costs ON workforce.Planning (PlanningCosts) WHERE PlanningCosts IS NOT NULL');
            PRINT 'Created index IX_Planning_Costs';
        END TRY
        BEGIN CATCH
            PRINT 'Warning: Could not create index IX_Planning_Costs - column may not exist';
        END CATCH
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Planning_SourceKey' AND object_id = OBJECT_ID('workforce.Planning'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Planning'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Planning_SourceKey 
            ON workforce.Planning (SourceSystem, SourceKey);
        PRINT 'Created index IX_Planning_SourceKey';
    END
END

-- Step 12: Create Sickness table (Ziekte)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Sickness' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Sickness (
        SicknessId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        StartDate DATE NOT NULL,
        EndDate DATE NULL,  -- NULL = ongoing
        Days INT NULL,  -- Calculated days
        Hours DECIMAL(5,2) NULL,  -- Calculated hours
        Type NVARCHAR(50) NULL,  -- Sickness type code
        TypeName NVARCHAR(200) NULL,  -- Sickness type description
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (sickness_id or composite key)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Sickness_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),
        
        CONSTRAINT FK_Sickness_EmployeeId 
            FOREIGN KEY (EmployeeId) REFERENCES workforce.Employees(EmployeeId),
        
        -- Ensure end date is after start date if both provided
        CONSTRAINT CK_Sickness_EndDateAfterStartDate 
            CHECK (EndDate IS NULL OR EndDate >= StartDate),
        
        -- Ensure days is positive if provided
        CONSTRAINT CK_Sickness_DaysPositive 
            CHECK (Days IS NULL OR Days > 0),
        
        -- Ensure hours is positive if provided
        CONSTRAINT CK_Sickness_HoursPositive 
            CHECK (Hours IS NULL OR Hours > 0),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Sickness_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for employee lookups
    CREATE NONCLUSTERED INDEX IX_Sickness_EmployeeId ON workforce.Sickness (EmployeeId);
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Sickness_OfficeId ON workforce.Sickness (OfficeId);
    
    -- Index for date range queries
    CREATE NONCLUSTERED INDEX IX_Sickness_DateRange 
        ON workforce.Sickness (StartDate, EndDate);
    
    -- Index for active sickness (end date is NULL or in future)
    -- Note: Using a computed column approach or removing GETDATE() since filtered indexes require deterministic expressions
    -- For now, we'll create a simpler index that can be used with date filtering in queries
    CREATE NONCLUSTERED INDEX IX_Sickness_Active 
        ON workforce.Sickness (EmployeeId, EndDate) WHERE EndDate IS NULL;
    
    -- Index for source key lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_Sickness_SourceKey 
        ON workforce.Sickness (SourceSystem, SourceKey);
    
    PRINT 'Table [workforce].[Sickness] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Sickness] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Sickness'))
    BEGIN
        ALTER TABLE workforce.Sickness ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Sickness';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Sickness'))
    BEGIN
        ALTER TABLE workforce.Sickness ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        DECLARE @UpdateSicknessSourceKeySql NVARCHAR(MAX);
        SET @UpdateSicknessSourceKeySql = N'UPDATE workforce.Sickness SET SourceKey = CAST(SicknessId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdateSicknessSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Sickness';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Sickness'))
    BEGIN
        ALTER TABLE workforce.Sickness ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Sickness';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Sickness_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Sickness'))
    BEGIN
        ALTER TABLE workforce.Sickness ADD CONSTRAINT UQ_Sickness_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Sickness_SourceSystem_SourceKey';
    END
    
    -- Create index if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Sickness_SourceKey' AND object_id = OBJECT_ID('workforce.Sickness'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Sickness'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Sickness_SourceKey 
            ON workforce.Sickness (SourceSystem, SourceKey);
        PRINT 'Created index IX_Sickness_SourceKey';
    END
END

-- Step 13: Create Leave table (Vrije dagen)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Leave' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Leave (
        LeaveId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        StartDate DATE NOT NULL,
        EndDate DATE NOT NULL,
        Days DECIMAL(5,2) NULL,  -- Calculated days
        Hours DECIMAL(5,2) NULL,  -- Calculated hours
        Type NVARCHAR(50) NULL,  -- Leave type code
        Remarks NVARCHAR(500) NULL,
        Status NVARCHAR(20) NOT NULL DEFAULT 'pending',  -- 'pending', 'approved', 'rejected'
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (leave_id or composite key)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Leave_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),
        
        CONSTRAINT FK_Leave_EmployeeId 
            FOREIGN KEY (EmployeeId) REFERENCES workforce.Employees(EmployeeId),
        
        -- Ensure end date is after or equal to start date
        CONSTRAINT CK_Leave_EndDateAfterStartDate 
            CHECK (EndDate >= StartDate),
        
        -- Ensure days is positive if provided
        CONSTRAINT CK_Leave_DaysPositive 
            CHECK (Days IS NULL OR Days > 0),
        
        -- Ensure hours is positive if provided
        CONSTRAINT CK_Leave_HoursPositive 
            CHECK (Hours IS NULL OR Hours > 0),
        
        -- Ensure status is valid
        CONSTRAINT CK_Leave_StatusValid 
            CHECK (Status IN ('pending', 'approved', 'rejected')),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Leave_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for employee lookups
    CREATE NONCLUSTERED INDEX IX_Leave_EmployeeId ON workforce.Leave (EmployeeId);
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Leave_OfficeId ON workforce.Leave (OfficeId);
    
    -- Index for date range queries
    CREATE NONCLUSTERED INDEX IX_Leave_DateRange 
        ON workforce.Leave (StartDate, EndDate);
    
    -- Index for status filtering
    CREATE NONCLUSTERED INDEX IX_Leave_Status 
        ON workforce.Leave (Status) WHERE Status = 'pending';
    
    -- Index for source key lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_Leave_SourceKey 
        ON workforce.Leave (SourceSystem, SourceKey);
    
    PRINT 'Table [workforce].[Leave] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Leave] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Leave'))
    BEGIN
        ALTER TABLE workforce.Leave ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Leave';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Leave'))
    BEGIN
        ALTER TABLE workforce.Leave ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        DECLARE @UpdateLeaveSourceKeySql NVARCHAR(MAX);
        SET @UpdateLeaveSourceKeySql = N'UPDATE workforce.Leave SET SourceKey = CAST(LeaveId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdateLeaveSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Leave';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Leave'))
    BEGIN
        ALTER TABLE workforce.Leave ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Leave';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Leave_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Leave'))
    BEGIN
        ALTER TABLE workforce.Leave ADD CONSTRAINT UQ_Leave_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Leave_SourceSystem_SourceKey';
    END
    
    -- Create index if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Leave_SourceKey' AND object_id = OBJECT_ID('workforce.Leave'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Leave'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Leave_SourceKey 
            ON workforce.Leave (SourceSystem, SourceKey);
        PRINT 'Created index IX_Leave_SourceKey';
    END
END

-- Step 14: Create Summaries table (Omzet/Revenue per day per location)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Summaries' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Summaries (
        SummaryId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        Date DATE NOT NULL,
        GuestsTurnover DECIMAL(12,2) NULL,  -- Revenue/turnover amount
        GuestsArriving INT NULL,  -- Number of guests/visitors
        DayOfTheWeek INT NULL,  -- 0 = Sunday, 1 = Monday, ..., 6 = Saturday
        WeekOfTheYear INT NULL,  -- ISO week number (1-53)
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (summary_id or composite: office_id + date)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Summaries_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),
        
        -- Ensure day of week is valid (0-6)
        CONSTRAINT CK_Summaries_DayOfTheWeekValid 
            CHECK (DayOfTheWeek IS NULL OR (DayOfTheWeek >= 0 AND DayOfTheWeek <= 6)),
        
        -- Ensure week of year is valid (1-53)
        CONSTRAINT CK_Summaries_WeekOfTheYearValid 
            CHECK (WeekOfTheYear IS NULL OR (WeekOfTheYear >= 1 AND WeekOfTheYear <= 53)),
        
        -- Ensure guests arriving is non-negative if provided
        CONSTRAINT CK_Summaries_GuestsArrivingNonNegative 
            CHECK (GuestsArriving IS NULL OR GuestsArriving >= 0),
        
        -- Ensure guests turnover is non-negative if provided
        CONSTRAINT CK_Summaries_GuestsTurnoverNonNegative 
            CHECK (GuestsTurnover IS NULL OR GuestsTurnover >= 0),
        
        -- Ensure one record per office per date (idempotency for sync)
        CONSTRAINT UQ_Summaries_OfficeId_Date UNIQUE (OfficeId, Date),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Summaries_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Summaries_OfficeId ON workforce.Summaries (OfficeId);
    
    -- Index for date range queries (most common)
    CREATE NONCLUSTERED INDEX IX_Summaries_Date 
        ON workforce.Summaries (Date DESC, OfficeId);
    
    -- Index for week queries
    CREATE NONCLUSTERED INDEX IX_Summaries_WeekOfTheYear 
        ON workforce.Summaries (WeekOfTheYear, OfficeId) WHERE WeekOfTheYear IS NOT NULL;
    
    -- Index for day of week queries
    CREATE NONCLUSTERED INDEX IX_Summaries_DayOfTheWeek 
        ON workforce.Summaries (DayOfTheWeek, OfficeId) WHERE DayOfTheWeek IS NOT NULL;
    
    -- Index for source key lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_Summaries_SourceKey 
        ON workforce.Summaries (SourceSystem, SourceKey);
    
    PRINT 'Table [workforce].[Summaries] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Summaries] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Summaries'))
    BEGIN
        ALTER TABLE workforce.Summaries ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Summaries';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Summaries'))
    BEGIN
        ALTER TABLE workforce.Summaries ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        DECLARE @UpdateSummariesSourceKeySql NVARCHAR(MAX);
        SET @UpdateSummariesSourceKeySql = N'UPDATE workforce.Summaries SET SourceKey = CAST(SummaryId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdateSummariesSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Summaries';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Summaries'))
    BEGIN
        ALTER TABLE workforce.Summaries ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Summaries';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Summaries_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Summaries'))
    BEGIN
        ALTER TABLE workforce.Summaries ADD CONSTRAINT UQ_Summaries_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Summaries_SourceSystem_SourceKey';
    END
    
    -- Create index if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Summaries_SourceKey' AND object_id = OBJECT_ID('workforce.Summaries'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Summaries'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Summaries_SourceKey 
            ON workforce.Summaries (SourceSystem, SourceKey);
        PRINT 'Created index IX_Summaries_SourceKey';
    END
END

-- Step 15: Create GuestTypes table (Gast typen)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'GuestTypes' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.GuestTypes (
        GuestTypeId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        TypeId INT NOT NULL,  -- External ID from Nostradamus
        ParentTypeId INT NULL,  -- Parent type for hierarchical structure
        Name NVARCHAR(200) NOT NULL,  -- Type name
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (type_id or composite: office_id + type_id)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_GuestTypes_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),
        
        -- Ensure one type per office per external type ID
        CONSTRAINT UQ_GuestTypes_OfficeId_TypeId UNIQUE (OfficeId, TypeId),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_GuestTypes_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_GuestTypes_OfficeId ON workforce.GuestTypes (OfficeId);
    
    -- Index for parent type lookups (hierarchical structure)
    CREATE NONCLUSTERED INDEX IX_GuestTypes_ParentTypeId 
        ON workforce.GuestTypes (ParentTypeId) WHERE ParentTypeId IS NOT NULL;
    
    -- Index for external type ID lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_GuestTypes_TypeId ON workforce.GuestTypes (TypeId);
    
    -- Index for source key lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_GuestTypes_SourceKey 
        ON workforce.GuestTypes (SourceSystem, SourceKey);
    
    PRINT 'Table [workforce].[GuestTypes] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[GuestTypes] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.GuestTypes'))
    BEGIN
        ALTER TABLE workforce.GuestTypes ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.GuestTypes';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.GuestTypes'))
    BEGIN
        ALTER TABLE workforce.GuestTypes ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        DECLARE @UpdateGuestTypesSourceKeySql NVARCHAR(MAX);
        SET @UpdateGuestTypesSourceKeySql = N'UPDATE workforce.GuestTypes SET SourceKey = CAST(GuestTypeId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdateGuestTypesSourceKeySql;
        PRINT 'Added column SourceKey to workforce.GuestTypes';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.GuestTypes'))
    BEGIN
        ALTER TABLE workforce.GuestTypes ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.GuestTypes';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_GuestTypes_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.GuestTypes'))
    BEGIN
        ALTER TABLE workforce.GuestTypes ADD CONSTRAINT UQ_GuestTypes_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_GuestTypes_SourceSystem_SourceKey';
    END
    
    -- Create index if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_GuestTypes_SourceKey' AND object_id = OBJECT_ID('workforce.GuestTypes'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.GuestTypes'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_GuestTypes_SourceKey 
            ON workforce.GuestTypes (SourceSystem, SourceKey);
        PRINT 'Created index IX_GuestTypes_SourceKey';
    END
END

-- Step 16: Create Turnover table (Detailed article-level turnover)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Turnover' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Turnover (
        TurnoverId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        ArticleId INT NULL,  -- Article/product ID
        ArticleName NVARCHAR(200) NULL,  -- Article/product name
        Date DATE NOT NULL,
        ArticlesValue DECIMAL(12,2) NULL,  -- Total value of articles
        ArticlesSold INT NULL,  -- Number of articles sold
        ArticlesTurnover DECIMAL(12,2) NULL,  -- Turnover for this article
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (turnover_id or composite: office_id + date + article_id)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Turnover_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),
        
        -- Ensure articles sold is non-negative if provided
        CONSTRAINT CK_Turnover_ArticlesSoldNonNegative 
            CHECK (ArticlesSold IS NULL OR ArticlesSold >= 0),
        
        -- Ensure articles value is non-negative if provided
        CONSTRAINT CK_Turnover_ArticlesValueNonNegative 
            CHECK (ArticlesValue IS NULL OR ArticlesValue >= 0),
        
        -- Ensure articles turnover is non-negative if provided
        CONSTRAINT CK_Turnover_ArticlesTurnoverNonNegative 
            CHECK (ArticlesTurnover IS NULL OR ArticlesTurnover >= 0),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Turnover_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Turnover_OfficeId ON workforce.Turnover (OfficeId);
    
    -- Index for date range queries (most common)
    CREATE NONCLUSTERED INDEX IX_Turnover_Date 
        ON workforce.Turnover (Date DESC, OfficeId);
    
    -- Index for article lookups
    CREATE NONCLUSTERED INDEX IX_Turnover_ArticleId 
        ON workforce.Turnover (ArticleId) WHERE ArticleId IS NOT NULL;
    
    -- Composite index for office/date/article analysis
    CREATE NONCLUSTERED INDEX IX_Turnover_OfficeId_Date_ArticleId 
        ON workforce.Turnover (OfficeId, Date DESC, ArticleId);
    
    -- Index for source key lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_Turnover_SourceKey 
        ON workforce.Turnover (SourceSystem, SourceKey);
    
    PRINT 'Table [workforce].[Turnover] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Turnover] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Turnover'))
    BEGIN
        ALTER TABLE workforce.Turnover ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Turnover';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Turnover'))
    BEGIN
        ALTER TABLE workforce.Turnover ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        DECLARE @UpdateTurnoverSourceKeySql NVARCHAR(MAX);
        SET @UpdateTurnoverSourceKeySql = N'UPDATE workforce.Turnover SET SourceKey = CAST(TurnoverId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdateTurnoverSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Turnover';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Turnover'))
    BEGIN
        ALTER TABLE workforce.Turnover ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Turnover';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Turnover_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Turnover'))
    BEGIN
        ALTER TABLE workforce.Turnover ADD CONSTRAINT UQ_Turnover_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Turnover_SourceSystem_SourceKey';
    END
    
    -- Create index if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Turnover_SourceKey' AND object_id = OBJECT_ID('workforce.Turnover'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Turnover'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Turnover_SourceKey 
            ON workforce.Turnover (SourceSystem, SourceKey);
        PRINT 'Created index IX_Turnover_SourceKey';
    END
END

-- Step 17: Create Prognosis table (Forecasted guests/spending)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Prognosis' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.Prognosis (
        PrognosisId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        GuestTypeId UNIQUEIDENTIFIER NULL,  -- FK to GuestTypes (if type_id exists)
        TypeId INT NULL,  -- External type ID from Nostradamus (for lookup)
        PrognosisDate DATE NOT NULL,
        PrognosisGuests INT NULL,  -- Forecasted number of guests
        PrognosisSpending DECIMAL(12,2) NULL,  -- Forecasted spending per guest
        PrognosisTurnover DECIMAL(12,2) NULL,  -- Forecasted total turnover
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,  -- External ID from Nostradamus (prognosis_id or composite: office_id + type_id + date)
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_Prognosis_OfficeId 
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),
        
        CONSTRAINT FK_Prognosis_GuestTypeId 
            FOREIGN KEY (GuestTypeId) REFERENCES workforce.GuestTypes(GuestTypeId),
        
        -- Ensure prognosis guests is non-negative if provided
        CONSTRAINT CK_Prognosis_PrognosisGuestsNonNegative 
            CHECK (PrognosisGuests IS NULL OR PrognosisGuests >= 0),
        
        -- Ensure prognosis spending is non-negative if provided
        CONSTRAINT CK_Prognosis_PrognosisSpendingNonNegative 
            CHECK (PrognosisSpending IS NULL OR PrognosisSpending >= 0),
        
        -- Ensure prognosis turnover is non-negative if provided
        CONSTRAINT CK_Prognosis_PrognosisTurnoverNonNegative 
            CHECK (PrognosisTurnover IS NULL OR PrognosisTurnover >= 0),
        
        -- Ensure one record per office per date per type (idempotency for sync)
        CONSTRAINT UQ_Prognosis_OfficeId_TypeId_PrognosisDate UNIQUE (OfficeId, TypeId, PrognosisDate),
        
        -- Ensure unique source system + key combination
        CONSTRAINT UQ_Prognosis_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );
    
    -- Index for office lookups
    CREATE NONCLUSTERED INDEX IX_Prognosis_OfficeId ON workforce.Prognosis (OfficeId);
    
    -- Index for date range queries (most common)
    CREATE NONCLUSTERED INDEX IX_Prognosis_Date 
        ON workforce.Prognosis (PrognosisDate DESC, OfficeId);
    
    -- Index for guest type lookups
    CREATE NONCLUSTERED INDEX IX_Prognosis_GuestTypeId 
        ON workforce.Prognosis (GuestTypeId) WHERE GuestTypeId IS NOT NULL;
    
    -- Composite index for forecast vs actual analysis
    CREATE NONCLUSTERED INDEX IX_Prognosis_OfficeId_Date 
        ON workforce.Prognosis (OfficeId, PrognosisDate DESC);
    
    -- Index for source key lookups (for sync operations)
    CREATE NONCLUSTERED INDEX IX_Prognosis_SourceKey 
        ON workforce.Prognosis (SourceSystem, SourceKey);
    
    PRINT 'Table [workforce].[Prognosis] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[Prognosis] already exists.';
    
    -- Add missing columns if they don't exist (migration support)
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Prognosis'))
    BEGIN
        ALTER TABLE workforce.Prognosis ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
        PRINT 'Added column SourceSystem to workforce.Prognosis';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Prognosis'))
    BEGIN
        ALTER TABLE workforce.Prognosis ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
        DECLARE @UpdatePrognosisSourceKeySql NVARCHAR(MAX);
        SET @UpdatePrognosisSourceKeySql = N'UPDATE workforce.Prognosis SET SourceKey = CAST(PrognosisId AS NVARCHAR(100)) WHERE SourceKey = ''''';
        EXEC sp_executesql @UpdatePrognosisSourceKeySql;
        PRINT 'Added column SourceKey to workforce.Prognosis';
    END
    
    IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Prognosis'))
    BEGIN
        ALTER TABLE workforce.Prognosis ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
        PRINT 'Added column LastSyncedAt to workforce.Prognosis';
    END
    
    -- Add unique constraint if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Prognosis_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Prognosis'))
    BEGIN
        ALTER TABLE workforce.Prognosis ADD CONSTRAINT UQ_Prognosis_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
        PRINT 'Added unique constraint UQ_Prognosis_SourceSystem_SourceKey';
    END
    
    -- Create index if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Prognosis_SourceKey' AND object_id = OBJECT_ID('workforce.Prognosis'))
        AND EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Prognosis'))
    BEGIN
        CREATE NONCLUSTERED INDEX IX_Prognosis_SourceKey 
            ON workforce.Prognosis (SourceSystem, SourceKey);
        PRINT 'Created index IX_Prognosis_SourceKey';
    END
END

-- Step 19: Create CumulativeBalances table (Cumulatief — overuren, verlof, compensatie)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'CumulativeBalances' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.CumulativeBalances (
        CumulativeBalanceId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId UNIQUEIDENTIFIER NOT NULL,
        EmployeeId UNIQUEIDENTIFIER NOT NULL,
        Period NVARCHAR(10) NOT NULL,            -- e.g. '2026-3' (year-month from Nostradamus)
        CummOverHours DECIMAL(10,2) NULL,        -- Cumulative overtime balance
        CummHolidayHours DECIMAL(10,2) NULL,     -- Cumulative holiday hours balance
        CummCompensationHours DECIMAL(10,2) NULL,-- Cumulative compensation hours balance
        -- Source tracking for sync operations
        SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus',
        SourceKey NVARCHAR(100) NOT NULL,        -- Composite: office_id:card_id:period
        LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_CumulativeBalances_OfficeId
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),

        CONSTRAINT FK_CumulativeBalances_EmployeeId
            FOREIGN KEY (EmployeeId) REFERENCES workforce.Employees(EmployeeId),

        CONSTRAINT UQ_CumulativeBalances_Employee_Office_Period UNIQUE (EmployeeId, OfficeId, Period),

        CONSTRAINT UQ_CumulativeBalances_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey)
    );

    CREATE NONCLUSTERED INDEX IX_CumulativeBalances_OfficeId ON workforce.CumulativeBalances (OfficeId);
    CREATE NONCLUSTERED INDEX IX_CumulativeBalances_EmployeeId ON workforce.CumulativeBalances (EmployeeId);
    CREATE NONCLUSTERED INDEX IX_CumulativeBalances_Period ON workforce.CumulativeBalances (Period, OfficeId);
    CREATE NONCLUSTERED INDEX IX_CumulativeBalances_SourceKey ON workforce.CumulativeBalances (SourceSystem, SourceKey);

    PRINT 'Table [workforce].[CumulativeBalances] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[CumulativeBalances] already exists.';
END

-- Summary
PRINT '';
PRINT '=== Workforce Schema Setup Complete ===';
PRINT 'Created tables:';
PRINT '  - workforce.Offices (locations/filialen)';
PRINT '  - workforce.Departments (afdelingen)';
PRINT '  - workforce.Teams';
PRINT '  - workforce.Functions (functies)';
PRINT '  - workforce.EmployeeHash (anonymization mapping)';
PRINT '  - workforce.OfficeHash (anonymization mapping)';
PRINT '  - workforce.Employees (personeel/staff - privacy-preserving)';
PRINT '  - workforce.Contracts';
PRINT '  - workforce.Hours (worked hours/uren)';
PRINT '  - workforce.Planning (scheduled shifts/rooster)';
PRINT '  - workforce.Sickness (ziekte)';
PRINT '  - workforce.Leave (vrije dagen)';
PRINT '  - workforce.Summaries (daily revenue/omzet)';
PRINT '  - workforce.GuestTypes (visitor/guest types)';
PRINT '  - workforce.Turnover (detailed article-level turnover)';
PRINT '  - workforce.Prognosis (forecasted guests/spending)';
PRINT '  - workforce.CumulativeBalances (cumulative overtime/holiday/comp hours)';
PRINT '';
PRINT 'Privacy & Anonymization:';
PRINT '  - EmployeeHash: Maps SHA-256 hash to EmployeeId for anonymized analytics';
PRINT '  - OfficeHash: Maps SHA-256 hash to OfficeId for anonymized analytics';
PRINT '  - Employees table: Personal info removed (address, email, phone, etc.)';
PRINT '    Only Age and Gender retained for demographic analytics';
PRINT '';
PRINT 'Next steps:';
PRINT 'Revenue & Visitor Analytics:';
PRINT '  - Summaries: Daily aggregated revenue per office';
PRINT '  - GuestTypes: Visitor/guest type catalog for segmentation';
PRINT '  - Turnover: Article/product-level revenue details';
PRINT '  - Prognosis: Forecasted guests/spending for forecast vs actual analysis';
PRINT '';
PRINT 'Next steps:';
PRINT '1. Create job definitions for workforce sync jobs:';
PRINT '   - "workforce.sync.offices"';
PRINT '   - "workforce.sync.departments"';
PRINT '   - "workforce.sync.teams"';
PRINT '   - "workforce.sync.functions"';
PRINT '   - "workforce.sync.employees"';
PRINT '   - "workforce.sync.hours"';
PRINT '   - "workforce.sync.planning"';
PRINT '   - "workforce.sync.sickness"';
PRINT '   - "workforce.sync.leave"';
PRINT '   - "workforce.sync.summaries"';
PRINT '   - "workforce.sync.guest-types"';
PRINT '   - "workforce.sync.turnover"';
PRINT '   - "workforce.sync.prognosis"';
PRINT '2. Create schedules for regular sync operations';
PRINT '3. Build L5d workers to fetch data from Nostradamus API and populate these tables';
PRINT '4. Workers should calculate Age from DateOfBirth (stored for continuous calculation)';
PRINT '5. Workers should generate hashes for EmployeeHash and OfficeHash tables';
PRINT '6. Build frontend dashboards to query and visualize this data using hashes';
PRINT '';

