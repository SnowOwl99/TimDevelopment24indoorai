-- Facilities preventive maintenance schema objects
-- Creates:
--   1) facilities.PreventiveSchedules
--   2) facilities.PreventiveChecklistItems
--   3) facilities.PreventiveInstances
--
-- Safe to run multiple times (idempotent checks).

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'facilities')
BEGIN
    EXEC('CREATE SCHEMA facilities');
END
GO

IF OBJECT_ID('facilities.PreventiveSchedules', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.PreventiveSchedules
    (
        ScheduleId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_PreventiveSchedules PRIMARY KEY
            CONSTRAINT DF_facilities_PreventiveSchedules_ScheduleId DEFAULT NEWID(),

        VenueId UNIQUEIDENTIFIER NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        [Type] NVARCHAR(32) NOT NULL,
        Area NVARCHAR(200) NOT NULL
            CONSTRAINT DF_facilities_PreventiveSchedules_Area DEFAULT 'General',
        Frequency NVARCHAR(32) NOT NULL,
        [Interval] INT NOT NULL
            CONSTRAINT DF_facilities_PreventiveSchedules_Interval DEFAULT 1,
        RecurrenceRule NVARCHAR(500) NOT NULL,
        StartDate DATE NOT NULL,
        EndDate DATE NULL,
        GenerateHorizonMonths INT NOT NULL
            CONSTRAINT DF_facilities_PreventiveSchedules_GenerateHorizonMonths DEFAULT 12,
        [Status] NVARCHAR(32) NOT NULL
            CONSTRAINT DF_facilities_PreventiveSchedules_Status DEFAULT 'active',
        AssignedToUserId UNIQUEIDENTIFIER NULL,
        CreatedByUserId UNIQUEIDENTIFIER NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_PreventiveSchedules_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_PreventiveSchedules_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_PreventiveSchedules_Type
            CHECK ([Type] IN ('maintenance', 'inspection', 'safety', 'cleaning', 'vendor')),
        CONSTRAINT CK_facilities_PreventiveSchedules_Frequency
            CHECK (Frequency IN ('daily', 'weekly', 'monthly', 'quarterly', 'yearly')),
        CONSTRAINT CK_facilities_PreventiveSchedules_Status
            CHECK ([Status] IN ('active', 'paused', 'archived')),
        CONSTRAINT CK_facilities_PreventiveSchedules_Interval
            CHECK ([Interval] >= 1 AND [Interval] <= 99),
        CONSTRAINT CK_facilities_PreventiveSchedules_Horizon
            CHECK (GenerateHorizonMonths >= 1 AND GenerateHorizonMonths <= 60),
        CONSTRAINT CK_facilities_PreventiveSchedules_EndDate
            CHECK (EndDate IS NULL OR EndDate >= StartDate),

        CONSTRAINT FK_facilities_PreventiveSchedules_Venue
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId),
        CONSTRAINT FK_facilities_PreventiveSchedules_AssignedToUser
            FOREIGN KEY (AssignedToUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_facilities_PreventiveSchedules_CreatedByUser
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF OBJECT_ID('facilities.PreventiveChecklistItems', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.PreventiveChecklistItems
    (
        ChecklistItemId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_PreventiveChecklistItems PRIMARY KEY
            CONSTRAINT DF_facilities_PreventiveChecklistItems_ChecklistItemId DEFAULT NEWID(),
        ScheduleId UNIQUEIDENTIFIER NOT NULL,
        Label NVARCHAR(500) NOT NULL,
        IsRequired BIT NOT NULL
            CONSTRAINT DF_facilities_PreventiveChecklistItems_IsRequired DEFAULT 0,
        SortOrder INT NOT NULL
            CONSTRAINT DF_facilities_PreventiveChecklistItems_SortOrder DEFAULT 0,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_PreventiveChecklistItems_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_PreventiveChecklistItems_SortOrder
            CHECK (SortOrder >= 0),
        CONSTRAINT FK_facilities_PreventiveChecklistItems_Schedule
            FOREIGN KEY (ScheduleId) REFERENCES facilities.PreventiveSchedules(ScheduleId) ON DELETE CASCADE
    );
END
GO

IF OBJECT_ID('facilities.PreventiveInstances', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.PreventiveInstances
    (
        InstanceId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_PreventiveInstances PRIMARY KEY
            CONSTRAINT DF_facilities_PreventiveInstances_InstanceId DEFAULT NEWID(),
        ScheduleId UNIQUEIDENTIFIER NOT NULL,
        DueDate DATE NOT NULL,
        [Status] NVARCHAR(32) NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstances_Status DEFAULT 'scheduled',
        CompletedAt DATETIME2(7) NULL,
        CompletedByUserId UNIQUEIDENTIFIER NULL,
        TicketId UNIQUEIDENTIFIER NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstances_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstances_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_PreventiveInstances_Status
            CHECK ([Status] IN ('scheduled', 'due', 'overdue', 'completed')),
        CONSTRAINT CK_facilities_PreventiveInstances_CompletedAt
            CHECK (
                ([Status] <> 'completed' AND CompletedAt IS NULL)
                OR ([Status] = 'completed' AND CompletedAt IS NOT NULL)
            ),
        CONSTRAINT UQ_facilities_PreventiveInstances_ScheduleDueDate
            UNIQUE (ScheduleId, DueDate),

        CONSTRAINT FK_facilities_PreventiveInstances_Schedule
            FOREIGN KEY (ScheduleId) REFERENCES facilities.PreventiveSchedules(ScheduleId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_PreventiveInstances_CompletedByUser
            FOREIGN KEY (CompletedByUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_facilities_PreventiveInstances_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId)
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.PreventiveSchedules')
      AND name = 'IX_facilities_PreventiveSchedules_VenueStatus'
)
    CREATE INDEX IX_facilities_PreventiveSchedules_VenueStatus
        ON facilities.PreventiveSchedules (VenueId, [Status], StartDate, CreatedAt DESC);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.PreventiveSchedules')
      AND name = 'IX_facilities_PreventiveSchedules_TypeFrequency'
)
    CREATE INDEX IX_facilities_PreventiveSchedules_TypeFrequency
        ON facilities.PreventiveSchedules ([Type], Frequency, [Status]);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.PreventiveChecklistItems')
      AND name = 'IX_facilities_PreventiveChecklistItems_ScheduleSort'
)
    CREATE INDEX IX_facilities_PreventiveChecklistItems_ScheduleSort
        ON facilities.PreventiveChecklistItems (ScheduleId, SortOrder, CreatedAt);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.PreventiveInstances')
      AND name = 'IX_facilities_PreventiveInstances_DueStatus'
)
    CREATE INDEX IX_facilities_PreventiveInstances_DueStatus
        ON facilities.PreventiveInstances (DueDate, [Status], ScheduleId);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.PreventiveInstances')
      AND name = 'IX_facilities_PreventiveInstances_ScheduleDue'
)
    CREATE INDEX IX_facilities_PreventiveInstances_ScheduleDue
        ON facilities.PreventiveInstances (ScheduleId, DueDate, [Status]);
GO

IF EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = 'CK_facilities_PreventiveInstances_Status'
      AND parent_object_id = OBJECT_ID('facilities.PreventiveInstances')
)
BEGIN
    ALTER TABLE facilities.PreventiveInstances
    DROP CONSTRAINT CK_facilities_PreventiveInstances_Status;
END
GO

ALTER TABLE facilities.PreventiveInstances
ADD CONSTRAINT CK_facilities_PreventiveInstances_Status
CHECK ([Status] IN ('scheduled', 'due', 'overdue', 'todo', 'in_progress', 'under_review', 'approved', 'completed'));
GO

IF OBJECT_ID('facilities.PreventiveInstanceSubmissions', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.PreventiveInstanceSubmissions
    (
        SubmissionId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_PreventiveInstanceSubmissions PRIMARY KEY
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissions_SubmissionId DEFAULT NEWID(),
        InstanceId UNIQUEIDENTIFIER NOT NULL,
        SubmissionStatus NVARCHAR(32) NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissions_Status DEFAULT 'submitted',
        SubmittedByUserId UNIQUEIDENTIFIER NOT NULL,
        SubmittedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissions_SubmittedAt DEFAULT SYSUTCDATETIME(),
        SubmitComment NVARCHAR(2000) NULL,
        ReviewedByUserId UNIQUEIDENTIFIER NULL,
        ReviewedAt DATETIME2(7) NULL,
        ReviewComment NVARCHAR(2000) NULL,
        ReturnToState NVARCHAR(32) NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissions_CreatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT CK_facilities_PreventiveInstanceSubmissions_Status
            CHECK (SubmissionStatus IN ('submitted', 'approved', 'rejected')),
        CONSTRAINT CK_facilities_PreventiveInstanceSubmissions_ReturnToState
            CHECK (ReturnToState IS NULL OR ReturnToState IN ('todo', 'in_progress')),
        CONSTRAINT FK_facilities_PreventiveInstanceSubmissions_Instance
            FOREIGN KEY (InstanceId) REFERENCES facilities.PreventiveInstances(InstanceId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_PreventiveInstanceSubmissions_SubmittedBy
            FOREIGN KEY (SubmittedByUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_facilities_PreventiveInstanceSubmissions_ReviewedBy
            FOREIGN KEY (ReviewedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF OBJECT_ID('facilities.PreventiveInstanceSubmissionItems', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.PreventiveInstanceSubmissionItems
    (
        SubmissionItemId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_PreventiveInstanceSubmissionItems PRIMARY KEY
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissionItems_SubmissionItemId DEFAULT NEWID(),
        SubmissionId UNIQUEIDENTIFIER NOT NULL,
        ChecklistItemId UNIQUEIDENTIFIER NULL,
        LabelSnapshot NVARCHAR(500) NOT NULL,
        IsRequired BIT NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissionItems_IsRequired DEFAULT 0,
        IsChecked BIT NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissionItems_IsChecked DEFAULT 0,
        Note NVARCHAR(1000) NULL,
        SortOrder INT NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissionItems_SortOrder DEFAULT 0,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissionItems_CreatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_facilities_PreventiveInstanceSubmissionItems_Submission
            FOREIGN KEY (SubmissionId) REFERENCES facilities.PreventiveInstanceSubmissions(SubmissionId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_PreventiveInstanceSubmissionItems_ChecklistItem
            FOREIGN KEY (ChecklistItemId) REFERENCES facilities.PreventiveChecklistItems(ChecklistItemId)
    );
END
GO

IF OBJECT_ID('facilities.PreventiveInstanceSubmissionAttachments', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.PreventiveInstanceSubmissionAttachments
    (
        AttachmentId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_PreventiveInstanceSubmissionAttachments PRIMARY KEY
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissionAttachments_AttachmentId DEFAULT NEWID(),
        SubmissionId UNIQUEIDENTIFIER NOT NULL,
        FileName NVARCHAR(255) NOT NULL,
        ContentType NVARCHAR(255) NULL,
        FileDataUrl NVARCHAR(MAX) NOT NULL,
        UploadedByUserId UNIQUEIDENTIFIER NOT NULL,
        UploadedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_PreventiveInstanceSubmissionAttachments_UploadedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_facilities_PreventiveInstanceSubmissionAttachments_Submission
            FOREIGN KEY (SubmissionId) REFERENCES facilities.PreventiveInstanceSubmissions(SubmissionId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_PreventiveInstanceSubmissionAttachments_UploadedBy
            FOREIGN KEY (UploadedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.PreventiveInstanceSubmissions')
      AND name = 'IX_facilities_PreventiveInstanceSubmissions_InstanceSubmittedAt'
)
    CREATE INDEX IX_facilities_PreventiveInstanceSubmissions_InstanceSubmittedAt
        ON facilities.PreventiveInstanceSubmissions (InstanceId, SubmittedAt DESC);
GO

PRINT 'Facilities preventive tables created/verified: PreventiveSchedules, PreventiveChecklistItems, PreventiveInstances.';
