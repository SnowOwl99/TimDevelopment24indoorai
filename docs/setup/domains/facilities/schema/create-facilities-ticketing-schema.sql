-- Facilities ticketing schema objects
-- Creates:
--   1) facilities.Tickets       (main operational table)
--   2) facilities.TicketEvents  (audit/history timeline)
--
-- Safe to run multiple times (idempotent checks).

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'facilities')
BEGIN
    EXEC('CREATE SCHEMA facilities');
END
GO

IF OBJECT_ID('facilities.Tickets', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.Tickets
    (
        TicketId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_Tickets PRIMARY KEY
            CONSTRAINT DF_facilities_Tickets_TicketId DEFAULT NEWID(),

        VenueId UNIQUEIDENTIFIER NOT NULL,
        MatrixRuleId UNIQUEIDENTIFIER NULL,

        CategoryKey NVARCHAR(100) NOT NULL,
        SubCategoryKey NVARCHAR(100) NOT NULL,
        RequirementKey NVARCHAR(100) NOT NULL,
        AnswerKey NVARCHAR(100) NOT NULL,

        CategoryLabelSnapshot NVARCHAR(200) NOT NULL,
        SubCategoryLabelSnapshot NVARCHAR(200) NOT NULL,
        RequirementQuestionSnapshot NVARCHAR(500) NOT NULL,
        AnswerLabelSnapshot NVARCHAR(300) NOT NULL,

        [Description] NVARCHAR(MAX) NOT NULL,
        ReviewNotes NVARCHAR(MAX) NULL,

        [Status] NVARCHAR(32) NOT NULL
            CONSTRAINT DF_facilities_Tickets_Status DEFAULT 'unassigned',
        Urgency NVARCHAR(16) NOT NULL
            CONSTRAINT DF_facilities_Tickets_Urgency DEFAULT 'medium',
        AutoAssignmentQueue NVARCHAR(64) NOT NULL,

        AssignedToUserId UNIQUEIDENTIFIER NULL,
        RequestedByUserId UNIQUEIDENTIFIER NOT NULL,
        PlannedForDate DATE NULL,
        HasMaterialsOrdered BIT NOT NULL
            CONSTRAINT DF_facilities_Tickets_HasMaterialsOrdered DEFAULT 0,
        HasComplication BIT NOT NULL
            CONSTRAINT DF_facilities_Tickets_HasComplication DEFAULT 0,
        LatestMaterialDeliveryDate DATE NULL,

        SlaDueAt DATETIME2(7) NULL,
        ClosedAt DATETIME2(7) NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_Tickets_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_Tickets_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_Tickets_Status
            CHECK ([Status] IN ('unassigned', 'assigned', 'planned', 'done')),
        CONSTRAINT CK_facilities_Tickets_Urgency
            CHECK (Urgency IN ('low', 'medium', 'high', 'critical')),
        CONSTRAINT CK_facilities_Tickets_AutoAssignmentQueue
            CHECK (AutoAssignmentQueue IN ('internal_td_queue', 'external_expert_queue')),
        CONSTRAINT CK_facilities_Tickets_PlannedRequiresDate
            CHECK (([Status] <> 'planned') OR (PlannedForDate IS NOT NULL)),
        CONSTRAINT CK_facilities_Tickets_ClosedAt
            CHECK ((ClosedAt IS NULL) OR (ClosedAt >= CreatedAt)),

        CONSTRAINT FK_facilities_Tickets_Venue
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId),
        CONSTRAINT FK_facilities_Tickets_MatrixRule
            FOREIGN KEY (MatrixRuleId) REFERENCES facilities.MatrixRules(MatrixRuleId),
        CONSTRAINT FK_facilities_Tickets_AssignedToUser
            FOREIGN KEY (AssignedToUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_facilities_Tickets_RequestedByUser
            FOREIGN KEY (RequestedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF OBJECT_ID('facilities.TicketRequirementAnswers', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketRequirementAnswers
    (
        TicketRequirementAnswerId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketRequirementAnswers PRIMARY KEY
            CONSTRAINT DF_facilities_TicketRequirementAnswers_TicketRequirementAnswerId DEFAULT NEWID(),

        TicketId UNIQUEIDENTIFIER NOT NULL,
        MatrixRuleId UNIQUEIDENTIFIER NOT NULL,
        RequirementKey NVARCHAR(100) NOT NULL,
        RequirementQuestionSnapshot NVARCHAR(500) NOT NULL,
        AnswerKey NVARCHAR(100) NOT NULL,
        AnswerLabelSnapshot NVARCHAR(300) NOT NULL,
        PopUpTip NVARCHAR(1000) NULL,
        ImpactLevel NVARCHAR(32) NOT NULL,
        ResolverType NVARCHAR(32) NOT NULL,
        SortOrder INT NOT NULL
            CONSTRAINT DF_facilities_TicketRequirementAnswers_SortOrder DEFAULT 0,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketRequirementAnswers_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_TicketRequirementAnswers_Impact
            CHECK (ImpactLevel IN ('laag', 'midden', 'hoog', 'critical')),
        CONSTRAINT CK_facilities_TicketRequirementAnswers_Resolver
            CHECK (ResolverType IN ('intern_td', 'extern_expert')),
        CONSTRAINT UQ_facilities_TicketRequirementAnswers_TicketRequirement
            UNIQUE (TicketId, RequirementKey),

        CONSTRAINT FK_facilities_TicketRequirementAnswers_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketRequirementAnswers_MatrixRule
            FOREIGN KEY (MatrixRuleId) REFERENCES facilities.MatrixRules(MatrixRuleId)
    );
END
GO

IF OBJECT_ID('facilities.TicketEvents', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketEvents
    (
        EventId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketEvents PRIMARY KEY
            CONSTRAINT DF_facilities_TicketEvents_EventId DEFAULT NEWID(),

        TicketId UNIQUEIDENTIFIER NOT NULL,
        EventType NVARCHAR(64) NOT NULL,
        FromValue NVARCHAR(500) NULL,
        ToValue NVARCHAR(500) NULL,
        Note NVARCHAR(MAX) NULL,
        CreatedByUserId UNIQUEIDENTIFIER NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketEvents_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_TicketEvents_EventType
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
            )),

        CONSTRAINT FK_facilities_TicketEvents_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketEvents_CreatedByUser
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF OBJECT_ID('facilities.TicketComplications', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketComplications
    (
        ComplicationId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketComplications PRIMARY KEY
            CONSTRAINT DF_facilities_TicketComplications_ComplicationId DEFAULT NEWID(),
        TicketId UNIQUEIDENTIFIER NOT NULL,
        ComplicationType NVARCHAR(100) NOT NULL,
        Note NVARCHAR(1000) NULL,
        CreatedByUserId UNIQUEIDENTIFIER NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketComplications_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_facilities_TicketComplications_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketComplications_CreatedByUser
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF OBJECT_ID('facilities.TicketMaterialOrders', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketMaterialOrders
    (
        MaterialOrderId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketMaterialOrders PRIMARY KEY
            CONSTRAINT DF_facilities_TicketMaterialOrders_MaterialOrderId DEFAULT NEWID(),
        TicketId UNIQUEIDENTIFIER NOT NULL,
        OrderConfirmationImageDataUrl NVARCHAR(MAX) NOT NULL,
        InvoiceImageDataUrl NVARCHAR(MAX) NOT NULL,
        OrderDetails NVARCHAR(MAX) NOT NULL,
        ExpectedDeliveryDate DATE NOT NULL,
        CreatedByUserId UNIQUEIDENTIFIER NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketMaterialOrders_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_facilities_TicketMaterialOrders_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketMaterialOrders_CreatedByUser
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId)
    );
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

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'IX_facilities_Tickets_StatusUrgency')
    CREATE INDEX IX_facilities_Tickets_StatusUrgency
        ON facilities.Tickets ([Status], Urgency, CreatedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'IX_facilities_Tickets_VenueStatus')
    CREATE INDEX IX_facilities_Tickets_VenueStatus
        ON facilities.Tickets (VenueId, [Status], CreatedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'IX_facilities_Tickets_RequestedBy')
    CREATE INDEX IX_facilities_Tickets_RequestedBy
        ON facilities.Tickets (RequestedByUserId, CreatedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'IX_facilities_Tickets_AssignedTo')
    CREATE INDEX IX_facilities_Tickets_AssignedTo
        ON facilities.Tickets (AssignedToUserId, [Status], CreatedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketEvents') AND name = 'IX_facilities_TicketEvents_TicketCreatedAt')
    CREATE INDEX IX_facilities_TicketEvents_TicketCreatedAt
        ON facilities.TicketEvents (TicketId, CreatedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketRequirementAnswers') AND name = 'IX_facilities_TicketRequirementAnswers_TicketSort')
    CREATE INDEX IX_facilities_TicketRequirementAnswers_TicketSort
        ON facilities.TicketRequirementAnswers (TicketId, SortOrder, CreatedAt);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketRequirementAnswers') AND name = 'IX_facilities_TicketRequirementAnswers_MatrixRule')
    CREATE INDEX IX_facilities_TicketRequirementAnswers_MatrixRule
        ON facilities.TicketRequirementAnswers (MatrixRuleId);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketComplications') AND name = 'IX_facilities_TicketComplications_TicketCreatedAt')
    CREATE INDEX IX_facilities_TicketComplications_TicketCreatedAt
        ON facilities.TicketComplications (TicketId, CreatedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketMaterialOrders') AND name = 'IX_facilities_TicketMaterialOrders_TicketCreatedAt')
    CREATE INDEX IX_facilities_TicketMaterialOrders_TicketCreatedAt
        ON facilities.TicketMaterialOrders (TicketId, CreatedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketInfoRequests') AND name = 'IX_facilities_TicketInfoRequests_TicketRequestedAt')
    CREATE INDEX IX_facilities_TicketInfoRequests_TicketRequestedAt
        ON facilities.TicketInfoRequests (TicketId, RequestedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketMessages') AND name = 'IX_facilities_TicketMessages_TicketCreatedAt')
    CREATE INDEX IX_facilities_TicketMessages_TicketCreatedAt
        ON facilities.TicketMessages (TicketId, CreatedAt DESC);
GO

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

PRINT 'Facilities ticketing tables created/verified: Tickets, TicketRequirementAnswers, TicketEvents, TicketComplications, TicketMaterialOrders, TicketInfoRequests, TicketMessages, TicketInfoRequestAttachments, TicketIssueAttachments.';
PRINT 'Note: Media tables (MediaAssets, UploadSessions, UploadParts, MediaDerivatives) are created separately via create-facilities-media-schema.sql';
