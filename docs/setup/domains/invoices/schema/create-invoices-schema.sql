-- Invoice Router schema objects
-- Creates:
--   1) invoices.Tickets                 (Zoho ticket metadata)
--   2) invoices.ThreadMessages          (thread/message content per ticket)
--   3) invoices.Attachments             (per-ticket file metadata + blob ref)
--   4) invoices.Analyses                (extraction/classification runs per attachment)
--   5) invoices.RoutingDecisions        (routing outcome per analysis)
--   6) invoices.EntityRoutingConfig     (entity -> email destination mapping)
--   7) invoices.SupplierPatternConfig   (supplier override rules)
--   8) invoices.ManualReviewActions     (operator review/resolution log)
--
-- Safe to run multiple times (idempotent checks).

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'invoices')
BEGIN
    EXEC('CREATE SCHEMA invoices');
END
GO

-- ─── 1) Tickets ────────────────────────────────────────────────────────────────

IF OBJECT_ID('invoices.Tickets', 'U') IS NULL
BEGIN
    CREATE TABLE invoices.Tickets
    (
        TicketId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_invoices_Tickets PRIMARY KEY
            CONSTRAINT DF_invoices_Tickets_TicketId DEFAULT NEWID(),

        ZohoTicketId NVARCHAR(64) NOT NULL,
        Subject NVARCHAR(1000) NULL,
        SenderEmail NVARCHAR(500) NULL,
        ZohoStatus NVARCHAR(64) NULL,
        ZohoCreatedTime DATETIME2(7) NULL,
        ZohoDepartmentId NVARCHAR(64) NULL,

        ProcessingStatus NVARCHAR(32) NOT NULL
            CONSTRAINT DF_invoices_Tickets_ProcessingStatus DEFAULT 'ingested',

        IngestedAtUtc DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_Tickets_IngestedAtUtc DEFAULT SYSUTCDATETIME(),
        ThreadCount INT NOT NULL CONSTRAINT DF_invoices_Tickets_ThreadCount DEFAULT 0,
        AttachmentCount INT NOT NULL CONSTRAINT DF_invoices_Tickets_AttachmentCount DEFAULT 0,

        FlattenedThreadText NVARCHAR(MAX) NULL,
        LatestInboundText NVARCHAR(MAX) NULL,
        LatestInboundAt DATETIME2(7) NULL,
        LatestInboundFrom NVARCHAR(500) NULL,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_Tickets_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_Tickets_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_invoices_Tickets_ProcessingStatus
            CHECK (ProcessingStatus IN ('discovered', 'ingested', 'extracted', 'classified', 'routed', 'closed', 'skipped', 'failed')),

        CONSTRAINT UQ_invoices_Tickets_ZohoTicketId
            UNIQUE (ZohoTicketId)
    );
END
GO

-- ─── 2) ThreadMessages ─────────────────────────────────────────────────────────

IF OBJECT_ID('invoices.ThreadMessages', 'U') IS NULL
BEGIN
    CREATE TABLE invoices.ThreadMessages
    (
        MessageId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_invoices_ThreadMessages PRIMARY KEY
            CONSTRAINT DF_invoices_ThreadMessages_MessageId DEFAULT NEWID(),

        TicketId UNIQUEIDENTIFIER NOT NULL,
        ZohoThreadId NVARCHAR(64) NULL,
        Direction NVARCHAR(16) NOT NULL
            CONSTRAINT DF_invoices_ThreadMessages_Direction DEFAULT 'inbound',
        Subject NVARCHAR(1000) NULL,
        FromEmail NVARCHAR(500) NULL,
        ToAddresses NVARCHAR(MAX) NULL,
        CcAddresses NVARCHAR(MAX) NULL,
        [Content] NVARCHAR(MAX) NULL,
        ContentHtml NVARCHAR(MAX) NULL,
        ContentSummary NVARCHAR(2000) NULL,
        SentAt DATETIME2(7) NULL,
        ZohoCreatedTime DATETIME2(7) NULL,
        MessageIndex INT NOT NULL CONSTRAINT DF_invoices_ThreadMessages_MessageIndex DEFAULT 0,
        HasAttachments BIT NOT NULL CONSTRAINT DF_invoices_ThreadMessages_HasAttachments DEFAULT 0,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_ThreadMessages_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_invoices_ThreadMessages_Direction
            CHECK (Direction IN ('inbound', 'outbound', 'internal', 'unknown')),

        CONSTRAINT FK_invoices_ThreadMessages_Ticket
            FOREIGN KEY (TicketId) REFERENCES invoices.Tickets(TicketId) ON DELETE CASCADE
    );
END
GO

-- ─── 3) Attachments ────────────────────────────────────────────────────────────

IF OBJECT_ID('invoices.Attachments', 'U') IS NULL
BEGIN
    CREATE TABLE invoices.Attachments
    (
        AttachmentId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_invoices_Attachments PRIMARY KEY
            CONSTRAINT DF_invoices_Attachments_AttachmentId DEFAULT NEWID(),

        TicketId UNIQUEIDENTIFIER NOT NULL,
        ThreadMessageId UNIQUEIDENTIFIER NULL,
        ZohoAttachmentId NVARCHAR(64) NULL,
        OriginalFileName NVARCHAR(500) NOT NULL,
        ContentType NVARCHAR(100) NULL,
        FileSizeBytes BIGINT NULL,
        ContentHash NVARCHAR(128) NULL,

        BlobPath NVARCHAR(1000) NULL,

        ProcessingStatus NVARCHAR(32) NOT NULL
            CONSTRAINT DF_invoices_Attachments_ProcessingStatus DEFAULT 'ingested',
        FailureReasonCode NVARCHAR(100) NULL,
        RetryEligible BIT NOT NULL
            CONSTRAINT DF_invoices_Attachments_RetryEligible DEFAULT 1,
        LastProcessedAtUtc DATETIME2(7) NULL,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_Attachments_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_Attachments_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_invoices_Attachments_ProcessingStatus
            CHECK (ProcessingStatus IN ('discovered', 'ingested', 'uploaded', 'extracted', 'classified', 'resolved', 'failed')),

        CONSTRAINT FK_invoices_Attachments_Ticket
            FOREIGN KEY (TicketId) REFERENCES invoices.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_invoices_Attachments_ThreadMessage
            FOREIGN KEY (ThreadMessageId) REFERENCES invoices.ThreadMessages(MessageId)
    );
END
GO

-- ─── 4) Analyses ───────────────────────────────────────────────────────────────

IF OBJECT_ID('invoices.Analyses', 'U') IS NULL
BEGIN
    CREATE TABLE invoices.Analyses
    (
        AnalysisId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_invoices_Analyses PRIMARY KEY
            CONSTRAINT DF_invoices_Analyses_AnalysisId DEFAULT NEWID(),

        AttachmentId UNIQUEIDENTIFIER NOT NULL,
        ModelName NVARCHAR(64) NOT NULL,
        ModelVersion NVARCHAR(32) NOT NULL,
        PromptVersion NVARCHAR(32) NULL,

        DiExtractedText NVARCHAR(MAX) NULL,
        ClassifierInputText NVARCHAR(MAX) NULL,

        RawOutputJson NVARCHAR(MAX) NULL,
        NormalizedOutputJson NVARCHAR(MAX) NULL,

        DocumentType NVARCHAR(64) NULL,
        Confidence FLOAT NULL,
        SupplierName NVARCHAR(500) NULL,
        InvoiceNumber NVARCHAR(200) NULL,
        LikelyEntity NVARCHAR(300) NULL,

        IsActive BIT NOT NULL
            CONSTRAINT DF_invoices_Analyses_IsActive DEFAULT 1,

        AnalyzedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_Analyses_AnalyzedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_invoices_Analyses_Attachment
            FOREIGN KEY (AttachmentId) REFERENCES invoices.Attachments(AttachmentId) ON DELETE CASCADE
    );
END
GO

-- ─── 5) RoutingDecisions ───────────────────────────────────────────────────────

IF OBJECT_ID('invoices.RoutingDecisions', 'U') IS NULL
BEGIN
    CREATE TABLE invoices.RoutingDecisions
    (
        DecisionId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_invoices_RoutingDecisions PRIMARY KEY
            CONSTRAINT DF_invoices_RoutingDecisions_DecisionId DEFAULT NEWID(),

        AnalysisId UNIQUEIDENTIFIER NOT NULL,
        AttachmentId UNIQUEIDENTIFIER NOT NULL,
        Classification NVARCHAR(64) NULL,

        DecisionVersion INT NOT NULL CONSTRAINT DF_invoices_RoutingDecisions_DecisionVersion DEFAULT 1,
        RouteStatus NVARCHAR(32) NOT NULL
            CONSTRAINT DF_invoices_RoutingDecisions_RouteStatus DEFAULT 'pending',
        DestinationEmail NVARCHAR(500) NULL,
        MatchedEntityName NVARCHAR(300) NULL,
        ReasonCode NVARCHAR(64) NOT NULL,
        ReasonDetail NVARCHAR(2000) NULL,
        IsFinal BIT NOT NULL
            CONSTRAINT DF_invoices_RoutingDecisions_IsFinal DEFAULT 0,

        ForwardedAt DATETIME2(7) NULL,
        ForwardedTo NVARCHAR(300) NULL,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_RoutingDecisions_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_invoices_RoutingDecisions_RouteStatus
            CHECK (RouteStatus IN ('pending', 'ready_to_route', 'routed', 'manual_review', 'skipped', 'failed')),
        CONSTRAINT CK_invoices_RoutingDecisions_ReasonCode
            CHECK (ReasonCode IN (
                'auto_matched', 'supplier_override', 'low_confidence',
                'no_entity_match', 'not_invoice', 'multiple_matches',
                'manual_override', 'retry', 'error'
            )),

        CONSTRAINT FK_invoices_RoutingDecisions_Analysis
            FOREIGN KEY (AnalysisId) REFERENCES invoices.Analyses(AnalysisId),
        CONSTRAINT FK_invoices_RoutingDecisions_Attachment
            FOREIGN KEY (AttachmentId) REFERENCES invoices.Attachments(AttachmentId) ON DELETE CASCADE
    );
END
GO

-- ─── 6) EntityRoutingConfig ────────────────────────────────────────────────────

IF OBJECT_ID('invoices.EntityRoutingConfig', 'U') IS NULL
BEGIN
    CREATE TABLE invoices.EntityRoutingConfig
    (
        EntityConfigId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_invoices_EntityRoutingConfig PRIMARY KEY
            CONSTRAINT DF_invoices_EntityRoutingConfig_EntityConfigId DEFAULT NEWID(),

        EntityName NVARCHAR(300) NOT NULL,
        DestinationEmail NVARCHAR(500) NULL,
        Country NVARCHAR(10) NULL,
        Patterns NVARCHAR(MAX) NULL,
        IsActive BIT NOT NULL
            CONSTRAINT DF_invoices_EntityRoutingConfig_IsActive DEFAULT 1,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_EntityRoutingConfig_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_EntityRoutingConfig_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT UQ_invoices_EntityRoutingConfig_EntityName
            UNIQUE (EntityName)
    );
END
GO

-- ─── 7) SupplierPatternConfig ──────────────────────────────────────────────────

IF OBJECT_ID('invoices.SupplierPatternConfig', 'U') IS NULL
BEGIN
    CREATE TABLE invoices.SupplierPatternConfig
    (
        PatternId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_invoices_SupplierPatternConfig PRIMARY KEY
            CONSTRAINT DF_invoices_SupplierPatternConfig_PatternId DEFAULT NEWID(),

        SupplierPattern NVARCHAR(500) NOT NULL,
        MatchType NVARCHAR(16) NOT NULL
            CONSTRAINT DF_invoices_SupplierPatternConfig_MatchType DEFAULT 'contains',
        OverrideEntityName NVARCHAR(300) NOT NULL,
        IsActive BIT NOT NULL
            CONSTRAINT DF_invoices_SupplierPatternConfig_IsActive DEFAULT 1,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_SupplierPatternConfig_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_SupplierPatternConfig_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_invoices_SupplierPatternConfig_MatchType
            CHECK (MatchType IN ('exact', 'contains', 'starts_with', 'regex'))
    );
END
GO

-- ─── 8) ManualReviewActions ────────────────────────────────────────────────────

IF OBJECT_ID('invoices.ManualReviewActions', 'U') IS NULL
BEGIN
    CREATE TABLE invoices.ManualReviewActions
    (
        ActionId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_invoices_ManualReviewActions PRIMARY KEY
            CONSTRAINT DF_invoices_ManualReviewActions_ActionId DEFAULT NEWID(),

        DecisionId UNIQUEIDENTIFIER NOT NULL,
        ResolvedByUserId UNIQUEIDENTIFIER NOT NULL,
        ActionType NVARCHAR(32) NOT NULL,
        OverrideEntityName NVARCHAR(300) NULL,
        OverrideEmail NVARCHAR(500) NULL,
        Notes NVARCHAR(MAX) NULL,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_invoices_ManualReviewActions_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_invoices_ManualReviewActions_ActionType
            CHECK (ActionType IN ('approved', 'rerouted', 'skipped', 'retried')),

        CONSTRAINT FK_invoices_ManualReviewActions_Decision
            FOREIGN KEY (DecisionId) REFERENCES invoices.RoutingDecisions(DecisionId),
        CONSTRAINT FK_invoices_ManualReviewActions_User
            FOREIGN KEY (ResolvedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

-- ─── Indexes ───────────────────────────────────────────────────────────────────

-- Tickets
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.Tickets') AND name = 'UQ_invoices_Tickets_ZohoTicketId')
    CREATE UNIQUE INDEX UQ_invoices_Tickets_ZohoTicketId
        ON invoices.Tickets (ZohoTicketId);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.Tickets') AND name = 'IX_invoices_Tickets_ProcessingStatus')
    CREATE INDEX IX_invoices_Tickets_ProcessingStatus
        ON invoices.Tickets (ProcessingStatus, CreatedAt DESC);
GO

-- Attachments
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.Attachments') AND name = 'IX_invoices_Attachments_TicketId')
    CREATE INDEX IX_invoices_Attachments_TicketId
        ON invoices.Attachments (TicketId);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.Attachments') AND name = 'IX_invoices_Attachments_ProcessingStatus')
    CREATE INDEX IX_invoices_Attachments_ProcessingStatus
        ON invoices.Attachments (ProcessingStatus, CreatedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.Attachments') AND name = 'IX_invoices_Attachments_ContentHash')
    CREATE INDEX IX_invoices_Attachments_ContentHash
        ON invoices.Attachments (ContentHash)
        WHERE ContentHash IS NOT NULL;
GO

-- Analyses
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.Analyses') AND name = 'IX_invoices_Analyses_AttachmentId')
    CREATE INDEX IX_invoices_Analyses_AttachmentId
        ON invoices.Analyses (AttachmentId, AnalyzedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.Analyses') AND name = 'IX_invoices_Analyses_Active')
    CREATE INDEX IX_invoices_Analyses_Active
        ON invoices.Analyses (AttachmentId)
        WHERE IsActive = 1;
GO

-- RoutingDecisions
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.RoutingDecisions') AND name = 'IX_invoices_RoutingDecisions_AttachmentId')
    CREATE INDEX IX_invoices_RoutingDecisions_AttachmentId
        ON invoices.RoutingDecisions (AttachmentId, CreatedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.RoutingDecisions') AND name = 'IX_invoices_RoutingDecisions_RouteStatus')
    CREATE INDEX IX_invoices_RoutingDecisions_RouteStatus
        ON invoices.RoutingDecisions (RouteStatus)
        WHERE RouteStatus IN ('pending', 'manual_review');
GO

-- ThreadMessages
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.ThreadMessages') AND name = 'IX_invoices_ThreadMessages_TicketId')
    CREATE INDEX IX_invoices_ThreadMessages_TicketId
        ON invoices.ThreadMessages (TicketId, MessageIndex);
GO

-- EntityRoutingConfig
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.EntityRoutingConfig') AND name = 'IX_invoices_EntityRoutingConfig_Active')
    CREATE INDEX IX_invoices_EntityRoutingConfig_Active
        ON invoices.EntityRoutingConfig (IsActive, EntityName)
        WHERE IsActive = 1;
GO

-- ManualReviewActions
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('invoices.ManualReviewActions') AND name = 'IX_invoices_ManualReviewActions_DecisionId')
    CREATE INDEX IX_invoices_ManualReviewActions_DecisionId
        ON invoices.ManualReviewActions (DecisionId);
GO

PRINT 'Invoice Router schema created/verified: Tickets, ThreadMessages, Attachments, Analyses, RoutingDecisions, EntityRoutingConfig, SupplierPatternConfig, ManualReviewActions.';
