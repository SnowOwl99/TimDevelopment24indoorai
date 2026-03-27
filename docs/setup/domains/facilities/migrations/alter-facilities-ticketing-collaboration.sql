-- Facilities ticketing collaboration migration
-- Adds:
--   - facilities.TicketInfoRequests
--   - facilities.TicketMessages
--   - facilities.TicketInfoRequestAttachments
--   - TicketEvents event types for collaboration timeline

IF OBJECT_ID('facilities.Tickets', 'U') IS NULL
BEGIN
    PRINT 'facilities.Tickets does not exist. Run create-facilities-ticketing-schema.sql first.';
    RETURN;
END
GO

IF OBJECT_ID('facilities.TicketInfoRequests', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketInfoRequests
    (
        InfoRequestId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketInfoRequests PRIMARY KEY
            CONSTRAINT DF_facilities_TicketInfoRequests_InfoRequestId DEFAULT NEWID(),
        TicketId UNIQUEIDENTIFIER NOT NULL,
        RequestedByUserId UNIQUEIDENTIFIER NOT NULL,
        TargetUserId UNIQUEIDENTIFIER NULL,
        Question NVARCHAR(MAX) NOT NULL,
        [Status] NVARCHAR(32) NOT NULL
            CONSTRAINT DF_facilities_TicketInfoRequests_Status DEFAULT 'open',
        AnswerText NVARCHAR(MAX) NULL,
        AnsweredByUserId UNIQUEIDENTIFIER NULL,
        RequestedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketInfoRequests_RequestedAt DEFAULT SYSUTCDATETIME(),
        AnsweredAt DATETIME2(7) NULL,
        ClosedAt DATETIME2(7) NULL,

        CONSTRAINT CK_facilities_TicketInfoRequests_Status
            CHECK ([Status] IN ('open', 'answered', 'closed')),

        CONSTRAINT FK_facilities_TicketInfoRequests_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketInfoRequests_RequestedByUser
            FOREIGN KEY (RequestedByUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_facilities_TicketInfoRequests_TargetUser
            FOREIGN KEY (TargetUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_facilities_TicketInfoRequests_AnsweredByUser
            FOREIGN KEY (AnsweredByUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF OBJECT_ID('facilities.TicketMessages', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketMessages
    (
        MessageId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketMessages PRIMARY KEY
            CONSTRAINT DF_facilities_TicketMessages_MessageId DEFAULT NEWID(),
        TicketId UNIQUEIDENTIFIER NOT NULL,
        AuthorUserId UNIQUEIDENTIFIER NOT NULL,
        Body NVARCHAR(MAX) NOT NULL,
        Visibility NVARCHAR(32) NOT NULL
            CONSTRAINT DF_facilities_TicketMessages_Visibility DEFAULT 'internal',
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketMessages_CreatedAt DEFAULT SYSUTCDATETIME(),
        EditedAt DATETIME2(7) NULL,

        CONSTRAINT CK_facilities_TicketMessages_Visibility
            CHECK (Visibility IN ('public', 'internal')),

        CONSTRAINT FK_facilities_TicketMessages_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketMessages_AuthorUser
            FOREIGN KEY (AuthorUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF OBJECT_ID('facilities.TicketInfoRequestAttachments', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketInfoRequestAttachments
    (
        AttachmentId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketInfoRequestAttachments PRIMARY KEY
            CONSTRAINT DF_facilities_TicketInfoRequestAttachments_AttachmentId DEFAULT NEWID(),
        InfoRequestId UNIQUEIDENTIFIER NOT NULL,
        TicketId UNIQUEIDENTIFIER NOT NULL,
        AttachmentScope NVARCHAR(16) NOT NULL,
        BlobPath NVARCHAR(1000) NOT NULL,
        OriginalFileName NVARCHAR(255) NOT NULL,
        ContentType NVARCHAR(255) NULL,
        FileSizeBytes INT NOT NULL,
        UploadedByUserId UNIQUEIDENTIFIER NOT NULL,
        UploadedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketInfoRequestAttachments_UploadedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_TicketInfoRequestAttachments_AttachmentScope
            CHECK (AttachmentScope IN ('request', 'answer')),

        CONSTRAINT FK_facilities_TicketInfoRequestAttachments_InfoRequest
            FOREIGN KEY (InfoRequestId) REFERENCES facilities.TicketInfoRequests(InfoRequestId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketInfoRequestAttachments_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE NO ACTION,
        CONSTRAINT FK_facilities_TicketInfoRequestAttachments_UploadedByUser
            FOREIGN KEY (UploadedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF OBJECT_ID('facilities.TicketIssueAttachments', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketIssueAttachments
    (
        AttachmentId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketIssueAttachments PRIMARY KEY
            CONSTRAINT DF_facilities_TicketIssueAttachments_AttachmentId DEFAULT NEWID(),
        TicketId UNIQUEIDENTIFIER NOT NULL,
        BlobPath NVARCHAR(1000) NOT NULL,
        OriginalFileName NVARCHAR(255) NOT NULL,
        ContentType NVARCHAR(255) NULL,
        FileSizeBytes INT NOT NULL,
        UploadedByUserId UNIQUEIDENTIFIER NOT NULL,
        UploadedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketIssueAttachments_UploadedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_facilities_TicketIssueAttachments_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketIssueAttachments_UploadedByUser
            FOREIGN KEY (UploadedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

-- Expand event type constraint so collaboration actions appear in timeline history.
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_facilities_TicketEvents_EventType')
    ALTER TABLE facilities.TicketEvents DROP CONSTRAINT CK_facilities_TicketEvents_EventType;
GO
ALTER TABLE facilities.TicketEvents ADD CONSTRAINT CK_facilities_TicketEvents_EventType
    CHECK (EventType IN (
        'created',
        'status_changed',
        'assignment_changed',
        'urgency_changed',
        'review_added',
        'comment',
        'closed',
        'reopened',
        'vm_approved',
        'rm_approved',
        'approval_rejected',
        'planned_date_set',
        'material_ordered',
        'complication_added',
        'info_requested',
        'info_answered',
        'message_added'
    ));
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketInfoRequests') AND name = 'IX_facilities_TicketInfoRequests_TicketRequestedAt')
    CREATE INDEX IX_facilities_TicketInfoRequests_TicketRequestedAt
        ON facilities.TicketInfoRequests (TicketId, RequestedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketMessages') AND name = 'IX_facilities_TicketMessages_TicketCreatedAt')
    CREATE INDEX IX_facilities_TicketMessages_TicketCreatedAt
        ON facilities.TicketMessages (TicketId, CreatedAt DESC);
GO

-- Create indexes on TicketInfoRequestAttachments only if the table exists (e.g. if this script was run from the top).
IF OBJECT_ID('facilities.TicketInfoRequestAttachments', 'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketInfoRequestAttachments') AND name = 'IX_facilities_TicketInfoRequestAttachments_InfoRequestUploadedAt')
        CREATE INDEX IX_facilities_TicketInfoRequestAttachments_InfoRequestUploadedAt
            ON facilities.TicketInfoRequestAttachments (InfoRequestId, UploadedAt DESC);

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketInfoRequestAttachments') AND name = 'IX_facilities_TicketInfoRequestAttachments_TicketUploadedAt')
        CREATE INDEX IX_facilities_TicketInfoRequestAttachments_TicketUploadedAt
            ON facilities.TicketInfoRequestAttachments (TicketId, UploadedAt DESC);
END
GO

IF OBJECT_ID('facilities.TicketIssueAttachments', 'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketIssueAttachments') AND name = 'IX_facilities_TicketIssueAttachments_TicketUploadedAt')
        CREATE INDEX IX_facilities_TicketIssueAttachments_TicketUploadedAt
            ON facilities.TicketIssueAttachments (TicketId, UploadedAt DESC);
END
GO

PRINT 'Facilities ticketing collaboration tables (including info + issue attachments) and event types applied.';
