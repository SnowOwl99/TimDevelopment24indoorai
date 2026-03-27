-- Migration: Create centralized venue management system
-- This schema provides a centralized venue registry that abstracts venues from source systems
-- Supports venue-level role assignments and multi-source venue mapping

-- Step 1: Create Venues table (centralized venue registry)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Venues' AND schema_id = SCHEMA_ID('um'))
BEGIN
    CREATE TABLE um.Venues (
        VenueId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        Name NVARCHAR(200) NOT NULL,
        Code NVARCHAR(50) NULL,  -- Short code (e.g., "HQ", "AMS")
        CountryCode NVARCHAR(2) NULL,  -- ISO country code (e.g., "NL", "DE")
        Region NVARCHAR(100) NULL,  -- Region name (e.g., "North", "South")
        IsActive BIT NOT NULL DEFAULT 1,
        Description NVARCHAR(500) NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT UQ_Venues_Name UNIQUE (Name)
    );
    
    -- Indexes
    CREATE NONCLUSTERED INDEX IX_Venues_Name ON um.Venues (Name);
    
    -- Filtered unique index for Code (ensures uniqueness when provided)
    CREATE UNIQUE NONCLUSTERED INDEX UQ_Venues_Code 
        ON um.Venues (Code) WHERE Code IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_Venues_CountryCode ON um.Venues (CountryCode) WHERE CountryCode IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_Venues_Region ON um.Venues (Region) WHERE Region IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_Venues_IsActive ON um.Venues (IsActive);
    
    PRINT 'Table [um].[Venues] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [um].[Venues] already exists.';
END

-- Step 2: Create VenueMappings table (maps source system venues to centralized venues)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'VenueMappings' AND schema_id = SCHEMA_ID('um'))
BEGIN
    CREATE TABLE um.VenueMappings (
        MappingId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        VenueId UNIQUEIDENTIFIER NOT NULL,
        SourceSystem NVARCHAR(50) NOT NULL,  -- 'nostradamus', 'chief_it', etc.
        SourceVenueId NVARCHAR(200) NOT NULL,  -- ID from source system (can be UUID or string)
        SourceVenueName NVARCHAR(200) NULL,  -- Name from source system (for reference)
        IsPrimary BIT NOT NULL DEFAULT 0,  -- Primary mapping for this source system
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_VenueMappings_VenueId 
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId) ON DELETE CASCADE,
        
        -- Ensure unique source system + source venue ID combination
        CONSTRAINT UQ_VenueMappings_SourceSystem_SourceVenueId 
            UNIQUE (SourceSystem, SourceVenueId)
    );
    
    -- Indexes
    CREATE NONCLUSTERED INDEX IX_VenueMappings_VenueId ON um.VenueMappings (VenueId);
    CREATE NONCLUSTERED INDEX IX_VenueMappings_SourceSystem_SourceVenueId 
        ON um.VenueMappings (SourceSystem, SourceVenueId);
    CREATE NONCLUSTERED INDEX IX_VenueMappings_IsPrimary 
        ON um.VenueMappings (VenueId, SourceSystem, IsPrimary) WHERE IsPrimary = 1;
    
    PRINT 'Table [um].[VenueMappings] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [um].[VenueMappings] already exists.';
END

-- Step 3: Create VenueRoles table (assigns roles to venues)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'VenueRoles' AND schema_id = SCHEMA_ID('um'))
BEGIN
    CREATE TABLE um.VenueRoles (
        VenueRoleId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        VenueId UNIQUEIDENTIFIER NOT NULL,
        RoleId INT NOT NULL,
        IsActive BIT NOT NULL DEFAULT 1,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_VenueRoles_VenueId 
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId) ON DELETE CASCADE,
        CONSTRAINT FK_VenueRoles_RoleId 
            FOREIGN KEY (RoleId) REFERENCES um.Roles(RoleId),
        
        CONSTRAINT UQ_VenueRoles_VenueId_RoleId 
            UNIQUE (VenueId, RoleId)
    );
    
    -- Indexes
    CREATE NONCLUSTERED INDEX IX_VenueRoles_VenueId ON um.VenueRoles (VenueId);
    CREATE NONCLUSTERED INDEX IX_VenueRoles_RoleId ON um.VenueRoles (RoleId);
    CREATE NONCLUSTERED INDEX IX_VenueRoles_IsActive ON um.VenueRoles (IsActive);
    
    PRINT 'Table [um].[VenueRoles] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [um].[VenueRoles] already exists.';
END

-- Step 4: Create UserVenueRoles table (assigns users to venue+role combinations)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'UserVenueRoles' AND schema_id = SCHEMA_ID('um'))
BEGIN
    CREATE TABLE um.UserVenueRoles (
        UserVenueRoleId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        UserId UNIQUEIDENTIFIER NOT NULL,
        VenueId UNIQUEIDENTIFIER NOT NULL,
        RoleId INT NOT NULL,
        AssignedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        AssignedByUserId UNIQUEIDENTIFIER NULL,
        
        CONSTRAINT FK_UserVenueRoles_UserId 
            FOREIGN KEY (UserId) REFERENCES um.Users(UserId) ON DELETE CASCADE,
        CONSTRAINT FK_UserVenueRoles_VenueId 
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId) ON DELETE CASCADE,
        CONSTRAINT FK_UserVenueRoles_RoleId 
            FOREIGN KEY (RoleId) REFERENCES um.Roles(RoleId),
        CONSTRAINT FK_UserVenueRoles_AssignedByUserId 
            FOREIGN KEY (AssignedByUserId) REFERENCES um.Users(UserId),
        
        CONSTRAINT UQ_UserVenueRoles_UserId_VenueId_RoleId 
            UNIQUE (UserId, VenueId, RoleId)
    );
    
    -- Indexes
    CREATE NONCLUSTERED INDEX IX_UserVenueRoles_UserId ON um.UserVenueRoles (UserId);
    CREATE NONCLUSTERED INDEX IX_UserVenueRoles_VenueId ON um.UserVenueRoles (VenueId);
    CREATE NONCLUSTERED INDEX IX_UserVenueRoles_RoleId ON um.UserVenueRoles (RoleId);
    CREATE NONCLUSTERED INDEX IX_UserVenueRoles_UserId_VenueId 
        ON um.UserVenueRoles (UserId, VenueId);
    
    PRINT 'Table [um].[UserVenueRoles] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [um].[UserVenueRoles] already exists.';
END

-- Step 5: Add trigger to ensure only one primary mapping per venue per source system
-- This is a complex check constraint, so we use a trigger instead
IF NOT EXISTS (SELECT 1 FROM sys.triggers WHERE name = 'TR_VenueMappings_OnePrimaryPerSource')
BEGIN
    EXEC('
    CREATE TRIGGER um.TR_VenueMappings_OnePrimaryPerSource
    ON um.VenueMappings
    AFTER INSERT, UPDATE
    AS
    BEGIN
        SET NOCOUNT ON;
        
        -- Check if multiple primary mappings exist for same venue+source
        IF EXISTS (
            SELECT 1
            FROM um.VenueMappings
            WHERE IsPrimary = 1
            GROUP BY VenueId, SourceSystem
            HAVING COUNT(*) > 1
        )
        BEGIN
            RAISERROR(''Only one primary mapping allowed per venue per source system'', 16, 1);
            ROLLBACK TRANSACTION;
            RETURN;
        END
    END
    ');
    
    PRINT 'Trigger [um].[TR_VenueMappings_OnePrimaryPerSource] created successfully.';
END
ELSE
BEGIN
    PRINT 'Trigger [um].[TR_VenueMappings_OnePrimaryPerSource] already exists.';
END

PRINT 'Venue management schema creation completed.';

