-- Migration: Update venue management schema for direct manager assignments
-- Replaces role-based assignments with direct VM/RM/CM/MD fields
-- Run this after create-venue-management-schema.sql

-- Step 1: Create VenueManagers table for direct manager assignments
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'VenueManagers' AND schema_id = SCHEMA_ID('um'))
BEGIN
    CREATE TABLE um.VenueManagers (
        VenueManagerId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        VenueId UNIQUEIDENTIFIER NOT NULL,
        UserId UNIQUEIDENTIFIER NOT NULL,
        ManagerType NVARCHAR(20) NOT NULL,  -- 'VM', 'RM', 'CM', 'MD'
        AssignedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        AssignedByUserId UNIQUEIDENTIFIER NULL,
        
        CONSTRAINT FK_VenueManagers_VenueId 
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId) ON DELETE CASCADE,
        CONSTRAINT FK_VenueManagers_UserId 
            FOREIGN KEY (UserId) REFERENCES um.Users(UserId) ON DELETE CASCADE,
        CONSTRAINT FK_VenueManagers_AssignedByUserId 
            FOREIGN KEY (AssignedByUserId) REFERENCES um.Users(UserId),
        
        -- Ensure manager type is valid
        CONSTRAINT CK_VenueManagers_ManagerTypeValid 
            CHECK (ManagerType IN ('VM', 'RM', 'CM', 'MD')),
        
        -- Ensure unique user+venue+manager type combination
        CONSTRAINT UQ_VenueManagers_UserId_VenueId_ManagerType 
            UNIQUE (UserId, VenueId, ManagerType)
    );
    
    -- Indexes
    CREATE NONCLUSTERED INDEX IX_VenueManagers_VenueId ON um.VenueManagers (VenueId);
    CREATE NONCLUSTERED INDEX IX_VenueManagers_UserId ON um.VenueManagers (UserId);
    CREATE NONCLUSTERED INDEX IX_VenueManagers_ManagerType ON um.VenueManagers (ManagerType);
    CREATE NONCLUSTERED INDEX IX_VenueManagers_VenueId_ManagerType 
        ON um.VenueManagers (VenueId, ManagerType);
    
    PRINT 'Table [um].[VenueManagers] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [um].[VenueManagers] already exists.';
END

-- Step 2: Note about existing UserVenueRoles table
-- The um.UserVenueRoles table can remain for role-based assignments if needed
-- This new table is specifically for manager assignments (VM/RM/CM/MD)

PRINT 'Venue manager assignments schema update completed.';
PRINT 'Use um.VenueManagers for VM/RM/CM/MD assignments.';
PRINT 'Use um.UserVenueRoles for role-based venue access if needed.';

