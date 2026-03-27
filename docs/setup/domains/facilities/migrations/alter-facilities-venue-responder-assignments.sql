-- Migration: facilities.VenueResponderAssignments
-- Purpose:
--   Map responders to venues by resolver queue so ticket creation can auto-assign
--   when queue = internal_td_queue (and optionally external_expert_queue).

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'facilities')
BEGIN
    EXEC('CREATE SCHEMA facilities');
END
GO

IF OBJECT_ID('facilities.VenueResponderAssignments', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.VenueResponderAssignments
    (
        AssignmentId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_VenueResponderAssignments PRIMARY KEY
            CONSTRAINT DF_facilities_VenueResponderAssignments_AssignmentId DEFAULT NEWID(),

        VenueId UNIQUEIDENTIFIER NOT NULL,
        ResponderUserId UNIQUEIDENTIFIER NOT NULL,
        ResolverQueue NVARCHAR(64) NOT NULL,
        Priority INT NOT NULL
            CONSTRAINT DF_facilities_VenueResponderAssignments_Priority DEFAULT 100,
        IsActive BIT NOT NULL
            CONSTRAINT DF_facilities_VenueResponderAssignments_IsActive DEFAULT 1,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_VenueResponderAssignments_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_VenueResponderAssignments_UpdatedAt DEFAULT SYSUTCDATETIME(),
        CreatedByUserId UNIQUEIDENTIFIER NULL,
        UpdatedByUserId UNIQUEIDENTIFIER NULL,

        CONSTRAINT CK_facilities_VenueResponderAssignments_ResolverQueue
            CHECK (ResolverQueue IN ('internal_td_queue', 'external_expert_queue')),

        CONSTRAINT FK_facilities_VenueResponderAssignments_Venue
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId),
        CONSTRAINT FK_facilities_VenueResponderAssignments_ResponderUser
            FOREIGN KEY (ResponderUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_facilities_VenueResponderAssignments_CreatedBy
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_facilities_VenueResponderAssignments_UpdatedBy
            FOREIGN KEY (UpdatedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.VenueResponderAssignments')
      AND name = 'UQ_facilities_VenueResponderAssignments_UniquePair'
)
BEGIN
    CREATE UNIQUE INDEX UQ_facilities_VenueResponderAssignments_UniquePair
        ON facilities.VenueResponderAssignments (VenueId, ResponderUserId, ResolverQueue);
END
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.VenueResponderAssignments')
      AND name = 'IX_facilities_VenueResponderAssignments_Lookup'
)
BEGIN
    CREATE INDEX IX_facilities_VenueResponderAssignments_Lookup
        ON facilities.VenueResponderAssignments (VenueId, ResolverQueue, IsActive, Priority, CreatedAt);
END
GO

PRINT 'Migration complete: facilities.VenueResponderAssignments is ready.';
