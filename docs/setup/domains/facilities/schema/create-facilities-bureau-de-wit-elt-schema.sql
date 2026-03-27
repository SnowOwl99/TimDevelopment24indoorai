-- Facilities Bureau de Wit ELT schema objects (audits-focused)
-- Creates:
--   1) facilities.BureauDeWitIngestRuns                     (run tracking)
--   2) facilities.BureauDeWitAuditsStaging                  (staging: report-level)
--   3) facilities.BureauDeWitAuditQuestionNodesStaging      (staging: hierarchy nodes)
--   4) facilities.BureauDeWitAuditQuestionAssessmentsStaging(staging: leaf/checklist)
--   5) facilities.BureauDeWitAuditReports                   (final: report-level)
--   6) facilities.BureauDeWitAuditQuestionNodes             (final: hierarchy nodes)
--   7) facilities.BureauDeWitAuditQuestionAssessments       (final: leaf/checklist)
--
-- Notes:
-- - Keep raw ingestion on existing tables from create-facilities-bureau-de-wit-schema.sql.
-- - This script is idempotent and safe to run multiple times.

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'facilities')
BEGIN
    EXEC('CREATE SCHEMA facilities');
END
GO

IF OBJECT_ID('facilities.BureauDeWitIngestRuns', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.BureauDeWitIngestRuns
    (
        IngestRunId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_BureauDeWitIngestRuns PRIMARY KEY
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_IngestRunId DEFAULT NEWID(),
        SourceType NVARCHAR(32) NOT NULL,
        Status NVARCHAR(32) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_Status DEFAULT 'running',
        ContinueAtStart NVARCHAR(64) NULL,
        ContinueAtEnd NVARCHAR(64) NULL,
        StartedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_StartedAt DEFAULT SYSUTCDATETIME(),
        FinishedAt DATETIME2(7) NULL,
        RawRecordsInserted INT NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_RawRecordsInserted DEFAULT 0,
        StageReportsInserted INT NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_StageReportsInserted DEFAULT 0,
        StageNodesInserted INT NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_StageNodesInserted DEFAULT 0,
        StageAssessmentsInserted INT NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_StageAssessmentsInserted DEFAULT 0,
        FinalReportsMerged INT NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_FinalReportsMerged DEFAULT 0,
        FinalNodesMerged INT NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_FinalNodesMerged DEFAULT 0,
        FinalAssessmentsMerged INT NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_FinalAssessmentsMerged DEFAULT 0,
        ErrorSummary NVARCHAR(MAX) NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitIngestRuns_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_BureauDeWitIngestRuns_SourceType
            CHECK (SourceType IN ('audits', 'labresults')),
        CONSTRAINT CK_facilities_BureauDeWitIngestRuns_Status
            CHECK (Status IN ('running', 'succeeded', 'failed', 'partial')),
        CONSTRAINT CK_facilities_BureauDeWitIngestRuns_FinishedAt
            CHECK (FinishedAt IS NULL OR FinishedAt >= StartedAt)
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitIngestRuns')
      AND name = 'IX_facilities_BureauDeWitIngestRuns_SourceStatusStartedAt'
)
    CREATE INDEX IX_facilities_BureauDeWitIngestRuns_SourceStatusStartedAt
        ON facilities.BureauDeWitIngestRuns (SourceType, Status, StartedAt DESC);
GO

-- =============================================================================
-- Staging tables (truncate per batch/run before refill)
-- =============================================================================
IF OBJECT_ID('facilities.BureauDeWitAuditsStaging', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.BureauDeWitAuditsStaging
    (
        IngestRunId UNIQUEIDENTIFIER NOT NULL,
        AuditId BIGINT NOT NULL,
        AuditParentId BIGINT NULL,
        AuditTypeId INT NULL,
        LocationId BIGINT NULL,
        LocationName NVARCHAR(255) NULL,
        LocationHasCertification BIT NULL,
        ExternalLocationId BIGINT NULL,
        Definitive BIT NULL,
        Deleted BIT NULL,
        City NVARCHAR(200) NULL,
        AuditDateUtc DATETIME2(7) NULL,
        AuditDateRaw NVARCHAR(64) NULL,
        Description NVARCHAR(500) NULL,
        ContactPerson NVARCHAR(255) NULL,
        Auditor NVARCHAR(255) NULL,
        Score INT NULL,
        MaxScore INT NULL,
        MajorPenalty INT NULL,
        ScorePerc INT NULL,
        LinkToReport NVARCHAR(1000) NULL,
        ChangedOnUtc DATETIME2(7) NULL,
        ChangedOnRaw NVARCHAR(64) NOT NULL,
        SourceRecordId NVARCHAR(100) NOT NULL,
        PayloadHash CHAR(64) NOT NULL,
        SourceUpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitAuditsStaging_SourceUpdatedAt DEFAULT SYSUTCDATETIME()
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditsStaging')
      AND name = 'IX_facilities_BureauDeWitAuditsStaging_RunAuditVersion'
)
    CREATE INDEX IX_facilities_BureauDeWitAuditsStaging_RunAuditVersion
        ON facilities.BureauDeWitAuditsStaging (IngestRunId, AuditId, ChangedOnRaw);
GO

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionNodesStaging', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.BureauDeWitAuditQuestionNodesStaging
    (
        IngestRunId UNIQUEIDENTIFIER NOT NULL,
        AuditId BIGINT NOT NULL,
        ChangedOnRaw NVARCHAR(64) NOT NULL,
        NodePathKey NVARCHAR(900) NOT NULL,
        NodePathHash BINARY(32) NOT NULL,
        ParentNodePathKey NVARCHAR(900) NULL,
        ParentNodePathHash BINARY(32) NULL,
        DepthLevel SMALLINT NOT NULL,
        SortOrder INT NOT NULL,
        QuestionType NVARCHAR(64) NOT NULL,
        QuestionNr NVARCHAR(64) NULL,
        QuestionText NVARCHAR(MAX) NOT NULL,
        IsLeaf BIT NOT NULL
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionNodesStaging')
      AND name = 'IX_facilities_BureauDeWitAuditQuestionNodesStaging_RunAuditPath'
)
    CREATE INDEX IX_facilities_BureauDeWitAuditQuestionNodesStaging_RunAuditPath
        ON facilities.BureauDeWitAuditQuestionNodesStaging (IngestRunId, AuditId, ChangedOnRaw, NodePathHash);
GO

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessmentsStaging', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.BureauDeWitAuditQuestionAssessmentsStaging
    (
        IngestRunId UNIQUEIDENTIFIER NOT NULL,
        AuditId BIGINT NOT NULL,
        ChangedOnRaw NVARCHAR(64) NOT NULL,
        NodePathKey NVARCHAR(900) NOT NULL,
        NodePathHash BINARY(32) NOT NULL,
        Score INT NULL,
        Factor INT NULL,
        IsNotApplicable BIT NULL,
        ScoreColor NVARCHAR(32) NULL,
        ScoreText NVARCHAR(255) NULL,
        Note NVARCHAR(MAX) NULL,
        [Action] NVARCHAR(MAX) NULL,
        ActionResponsible NVARCHAR(255) NULL,
        ActionDeadline DATE NULL,
        ActionStatus NVARCHAR(100) NULL,
        ActionCause NVARCHAR(MAX) NULL
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessmentsStaging')
      AND name = 'IX_facilities_BureauDeWitAuditQuestionAssessmentsStaging_RunAuditPath'
)
    CREATE INDEX IX_facilities_BureauDeWitAuditQuestionAssessmentsStaging_RunAuditPath
        ON facilities.BureauDeWitAuditQuestionAssessmentsStaging (IngestRunId, AuditId, ChangedOnRaw, NodePathHash);
GO

-- =============================================================================
-- Final curated audit tables
-- =============================================================================
IF OBJECT_ID('facilities.BureauDeWitAuditReports', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.BureauDeWitAuditReports
    (
        AuditReportRowId BIGINT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_facilities_BureauDeWitAuditReports PRIMARY KEY,
        AuditId BIGINT NOT NULL,
        AuditParentId BIGINT NULL,
        AuditTypeId INT NULL,
        LocationId BIGINT NULL,
        LocationName NVARCHAR(255) NULL,
        LocationHasCertification BIT NULL,
        ExternalLocationId BIGINT NULL,
        Definitive BIT NULL,
        Deleted BIT NULL,
        City NVARCHAR(200) NULL,
        AuditDateUtc DATETIME2(7) NULL,
        AuditDateRaw NVARCHAR(64) NULL,
        Description NVARCHAR(500) NULL,
        ContactPerson NVARCHAR(255) NULL,
        Auditor NVARCHAR(255) NULL,
        Score INT NULL,
        MaxScore INT NULL,
        MajorPenalty INT NULL,
        ScorePerc INT NULL,
        LinkToReport NVARCHAR(1000) NULL,
        ChangedOnUtc DATETIME2(7) NULL,
        ChangedOnRaw NVARCHAR(64) NOT NULL,
        SourceRecordId NVARCHAR(100) NOT NULL,
        PayloadHash CHAR(64) NOT NULL,
        FirstSeenRunId UNIQUEIDENTIFIER NULL,
        LastSeenRunId UNIQUEIDENTIFIER NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitAuditReports_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitAuditReports_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT UQ_facilities_BureauDeWitAuditReports_AuditVersion
            UNIQUE (AuditId, ChangedOnRaw),
        CONSTRAINT CK_facilities_BureauDeWitAuditReports_Score
            CHECK (Score IS NULL OR Score >= 0),
        CONSTRAINT CK_facilities_BureauDeWitAuditReports_MaxScore
            CHECK (MaxScore IS NULL OR MaxScore >= 0),
        CONSTRAINT CK_facilities_BureauDeWitAuditReports_ScorePerc
            CHECK (ScorePerc IS NULL OR (ScorePerc >= -100 AND ScorePerc <= 200))
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditReports')
      AND name = 'IX_facilities_BureauDeWitAuditReports_LocationAuditDate'
)
    CREATE INDEX IX_facilities_BureauDeWitAuditReports_LocationAuditDate
        ON facilities.BureauDeWitAuditReports (LocationId, AuditDateUtc DESC);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditReports')
      AND name = 'IX_facilities_BureauDeWitAuditReports_AuditChangedOn'
)
    CREATE INDEX IX_facilities_BureauDeWitAuditReports_AuditChangedOn
        ON facilities.BureauDeWitAuditReports (AuditId, ChangedOnUtc DESC, ChangedOnRaw DESC);
GO

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionNodes', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.BureauDeWitAuditQuestionNodes
    (
        QuestionNodeRowId BIGINT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_facilities_BureauDeWitAuditQuestionNodes PRIMARY KEY,
        AuditReportRowId BIGINT NOT NULL,
        AuditId BIGINT NOT NULL,
        ChangedOnRaw NVARCHAR(64) NOT NULL,
        NodePathKey NVARCHAR(900) NOT NULL,
        NodePathHash BINARY(32) NOT NULL,
        ParentNodePathKey NVARCHAR(900) NULL,
        ParentNodePathHash BINARY(32) NULL,
        ParentQuestionNodeRowId BIGINT NULL,
        DepthLevel SMALLINT NOT NULL,
        SortOrder INT NOT NULL,
        QuestionType NVARCHAR(64) NOT NULL,
        QuestionNr NVARCHAR(64) NULL,
        QuestionText NVARCHAR(MAX) NOT NULL,
        IsLeaf BIT NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitAuditQuestionNodes_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitAuditQuestionNodes_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT UQ_facilities_BureauDeWitAuditQuestionNodes_NodePath
            UNIQUE (AuditReportRowId, NodePathHash),
        CONSTRAINT CK_facilities_BureauDeWitAuditQuestionNodes_DepthLevel
            CHECK (DepthLevel >= 0),
        CONSTRAINT CK_facilities_BureauDeWitAuditQuestionNodes_SortOrder
            CHECK (SortOrder >= 0),
        CONSTRAINT CK_facilities_BureauDeWitAuditQuestionNodes_QuestionType
            CHECK (LEN(LTRIM(RTRIM(QuestionType))) > 0),
        CONSTRAINT FK_facilities_BureauDeWitAuditQuestionNodes_AuditReport
            FOREIGN KEY (AuditReportRowId) REFERENCES facilities.BureauDeWitAuditReports(AuditReportRowId),
        CONSTRAINT FK_facilities_BureauDeWitAuditQuestionNodes_ParentNode
            FOREIGN KEY (ParentQuestionNodeRowId) REFERENCES facilities.BureauDeWitAuditQuestionNodes(QuestionNodeRowId)
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionNodes')
      AND name = 'IX_facilities_BureauDeWitAuditQuestionNodes_ReportParentSort'
)
    CREATE INDEX IX_facilities_BureauDeWitAuditQuestionNodes_ReportParentSort
        ON facilities.BureauDeWitAuditQuestionNodes (AuditReportRowId, ParentQuestionNodeRowId, SortOrder, QuestionNodeRowId);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionNodes')
      AND name = 'IX_facilities_BureauDeWitAuditQuestionNodes_ReportLeaf'
)
    CREATE INDEX IX_facilities_BureauDeWitAuditQuestionNodes_ReportLeaf
        ON facilities.BureauDeWitAuditQuestionNodes (AuditReportRowId, IsLeaf, QuestionType);
GO

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessments', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.BureauDeWitAuditQuestionAssessments
    (
        QuestionAssessmentRowId BIGINT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_facilities_BureauDeWitAuditQuestionAssessments PRIMARY KEY,
        QuestionNodeRowId BIGINT NOT NULL,
        AuditReportRowId BIGINT NOT NULL,
        AuditId BIGINT NOT NULL,
        ChangedOnRaw NVARCHAR(64) NOT NULL,
        NodePathHash BINARY(32) NULL,
        Score INT NULL,
        Factor INT NULL,
        IsNotApplicable BIT NULL,
        ScoreColor NVARCHAR(32) NULL,
        ScoreText NVARCHAR(255) NULL,
        Note NVARCHAR(MAX) NULL,
        [Action] NVARCHAR(MAX) NULL,
        ActionResponsible NVARCHAR(255) NULL,
        ActionDeadline DATE NULL,
        ActionStatus NVARCHAR(100) NULL,
        ActionCause NVARCHAR(MAX) NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitAuditQuestionAssessments_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitAuditQuestionAssessments_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT UQ_facilities_BureauDeWitAuditQuestionAssessments_Node
            UNIQUE (QuestionNodeRowId),
        CONSTRAINT CK_facilities_BureauDeWitAuditQuestionAssessments_Score
            CHECK (Score IS NULL OR Score >= 0),
        CONSTRAINT CK_facilities_BureauDeWitAuditQuestionAssessments_Factor
            CHECK (Factor IS NULL OR Factor >= 0),
        -- ScoreColor can be empty string (unscored questions from BDW API)
        CONSTRAINT FK_facilities_BureauDeWitAuditQuestionAssessments_QuestionNode
            FOREIGN KEY (QuestionNodeRowId) REFERENCES facilities.BureauDeWitAuditQuestionNodes(QuestionNodeRowId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_BureauDeWitAuditQuestionAssessments_AuditReport
            FOREIGN KEY (AuditReportRowId) REFERENCES facilities.BureauDeWitAuditReports(AuditReportRowId)
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessments')
      AND name = 'IX_facilities_BureauDeWitAuditQuestionAssessments_ReportScoreColor'
)
    CREATE INDEX IX_facilities_BureauDeWitAuditQuestionAssessments_ReportScoreColor
        ON facilities.BureauDeWitAuditQuestionAssessments (AuditReportRowId, ScoreColor, IsNotApplicable, ActionDeadline);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessments')
      AND name = 'IX_facilities_BureauDeWitAuditQuestionAssessments_NonGreen'
)
    CREATE INDEX IX_facilities_BureauDeWitAuditQuestionAssessments_NonGreen
        ON facilities.BureauDeWitAuditQuestionAssessments (ScoreColor, ActionDeadline, AuditReportRowId)
        WHERE ScoreColor IS NOT NULL AND ScoreColor <> 'GROEN';
GO

PRINT 'Facilities Bureau de Wit ELT tables created/verified.';
PRINT 'Created: BureauDeWitIngestRuns, BureauDeWitAuditsStaging, BureauDeWitAuditQuestionNodesStaging, BureauDeWitAuditQuestionAssessmentsStaging, BureauDeWitAuditReports, BureauDeWitAuditQuestionNodes, BureauDeWitAuditQuestionAssessments.';
