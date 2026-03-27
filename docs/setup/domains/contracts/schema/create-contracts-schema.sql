-- Contracts register schema objects
-- Creates:
--   1) contracts.Contracts              (main operational table)
--   2) contracts.ContractParties        (parties involved)
--   3) contracts.ContractExtractions    (extraction run history)
--   4) contracts.ContractAlerts         (deadline reminders)
--   5) contracts.ContractNotes          (threaded notes/comments)
--   6) contracts.ContractAuditLog       (change history)
--
-- Safe to run multiple times (idempotent checks).

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'contracts')
BEGIN
    EXEC('CREATE SCHEMA contracts');
END
GO

-- ─── 1) Contracts ──────────────────────────────────────────────────────────────

IF OBJECT_ID('contracts.Contracts', 'U') IS NULL
BEGIN
    CREATE TABLE contracts.Contracts
    (
        ContractId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_contracts_Contracts PRIMARY KEY
            CONSTRAINT DF_contracts_Contracts_ContractId DEFAULT NEWID(),

        Title NVARCHAR(500) NOT NULL,
        [Description] NVARCHAR(MAX) NULL,

        BlobPath NVARCHAR(1000) NOT NULL,
        OriginalFileName NVARCHAR(255) NOT NULL,
        ContentType NVARCHAR(100) NOT NULL,
        FileSizeBytes BIGINT NOT NULL,

        [Status] NVARCHAR(32) NOT NULL
            CONSTRAINT DF_contracts_Contracts_Status DEFAULT 'processing',
        SignedDate DATE NULL,
        EffectiveDate DATE NULL,
        ExpirationDate DATE NULL,
        RenewalType NVARCHAR(32) NULL
            CONSTRAINT DF_contracts_Contracts_RenewalType DEFAULT 'unknown',
        CancellationNoticeDays INT NULL,
        CancellationTerms NVARCHAR(MAX) NULL,
        ContractSummary NVARCHAR(MAX) NULL,

        ResponsibleName NVARCHAR(300) NULL,
        ResponsibleRole NVARCHAR(200) NULL,
        ResponsibleCompany NVARCHAR(300) NULL,
        ResponsibleEmail NVARCHAR(300) NULL,
        ResponsiblePhone NVARCHAR(100) NULL,

        ExtractionStatus NVARCHAR(32) NOT NULL
            CONSTRAINT DF_contracts_Contracts_ExtractionStatus DEFAULT 'pending',
        ActiveExtractionId UNIQUEIDENTIFIER NULL,

        Tags NVARCHAR(2000) NULL,

        IsDeleted BIT NOT NULL
            CONSTRAINT DF_contracts_Contracts_IsDeleted DEFAULT 0,
        DeletedAt DATETIME2(7) NULL,
        DeletedByUserId UNIQUEIDENTIFIER NULL,

        UploadedByUserId UNIQUEIDENTIFIER NOT NULL,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_contracts_Contracts_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_contracts_Contracts_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_contracts_Contracts_Status
            CHECK ([Status] IN ('processing', 'active', 'expired', 'terminated', 'deleted')),
        CONSTRAINT CK_contracts_Contracts_ExtractionStatus
            CHECK (ExtractionStatus IN ('pending', 'running', 'completed', 'failed')),
        CONSTRAINT CK_contracts_Contracts_RenewalType
            CHECK (RenewalType IN ('silent', 'manual', 'none', 'unknown') OR RenewalType IS NULL),

        CONSTRAINT FK_contracts_Contracts_UploadedByUser
            FOREIGN KEY (UploadedByUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_contracts_Contracts_DeletedByUser
            FOREIGN KEY (DeletedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

-- ─── 2) ContractParties ────────────────────────────────────────────────────────

IF OBJECT_ID('contracts.ContractParties', 'U') IS NULL
BEGIN
    CREATE TABLE contracts.ContractParties
    (
        PartyId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_contracts_ContractParties PRIMARY KEY
            CONSTRAINT DF_contracts_ContractParties_PartyId DEFAULT NEWID(),

        ContractId UNIQUEIDENTIFIER NOT NULL,
        PartyName NVARCHAR(300) NOT NULL,
        PartyRole NVARCHAR(100) NOT NULL,
        PartySide NVARCHAR(32) NOT NULL
            CONSTRAINT DF_contracts_ContractParties_PartySide DEFAULT 'counterparty',
        RepresentativeName NVARCHAR(300) NULL,
        RepresentativeEmail NVARCHAR(300) NULL,
        RepresentativePhone NVARCHAR(100) NULL,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_contracts_ContractParties_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_contracts_ContractParties_PartySide
            CHECK (PartySide IN ('our_entity', 'counterparty', 'other')),

        CONSTRAINT FK_contracts_ContractParties_Contract
            FOREIGN KEY (ContractId) REFERENCES contracts.Contracts(ContractId) ON DELETE CASCADE
    );
END
GO

-- ─── 3) ContractExtractions ────────────────────────────────────────────────────

IF OBJECT_ID('contracts.ContractExtractions', 'U') IS NULL
BEGIN
    CREATE TABLE contracts.ContractExtractions
    (
        ExtractionId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_contracts_ContractExtractions PRIMARY KEY
            CONSTRAINT DF_contracts_ContractExtractions_ExtractionId DEFAULT NEWID(),

        ContractId UNIQUEIDENTIFIER NOT NULL,
        Model NVARCHAR(64) NOT NULL,
        [Version] NVARCHAR(32) NOT NULL,
        RawBlobPath NVARCHAR(1000) NOT NULL,
        ExtractedFieldsJson NVARCHAR(MAX) NULL,
        Confidence FLOAT NULL,
        IsActive BIT NOT NULL
            CONSTRAINT DF_contracts_ContractExtractions_IsActive DEFAULT 1,
        CreatedBySystem BIT NOT NULL
            CONSTRAINT DF_contracts_ContractExtractions_CreatedBySystem DEFAULT 1,

        ExtractedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_contracts_ContractExtractions_ExtractedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_contracts_ContractExtractions_Contract
            FOREIGN KEY (ContractId) REFERENCES contracts.Contracts(ContractId) ON DELETE CASCADE
    );
END
GO

-- Add FK from Contracts.ActiveExtractionId -> ContractExtractions after both tables exist
IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = 'FK_contracts_Contracts_ActiveExtraction'
)
BEGIN
    ALTER TABLE contracts.Contracts
        ADD CONSTRAINT FK_contracts_Contracts_ActiveExtraction
        FOREIGN KEY (ActiveExtractionId) REFERENCES contracts.ContractExtractions(ExtractionId);
END
GO

-- ─── 4) ContractAlerts ─────────────────────────────────────────────────────────

IF OBJECT_ID('contracts.ContractAlerts', 'U') IS NULL
BEGIN
    CREATE TABLE contracts.ContractAlerts
    (
        AlertId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_contracts_ContractAlerts PRIMARY KEY
            CONSTRAINT DF_contracts_ContractAlerts_AlertId DEFAULT NEWID(),

        ContractId UNIQUEIDENTIFIER NOT NULL,
        AlertType NVARCHAR(64) NOT NULL,
        AlertDate DATE NOT NULL,
        DaysAhead INT NULL,
        IsSent BIT NOT NULL
            CONSTRAINT DF_contracts_ContractAlerts_IsSent DEFAULT 0,
        SentAt DATETIME2(7) NULL,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_contracts_ContractAlerts_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_contracts_ContractAlerts_AlertType
            CHECK (AlertType IN ('expiration_warning', 'renewal_reminder', 'cancellation_deadline')),

        CONSTRAINT FK_contracts_ContractAlerts_Contract
            FOREIGN KEY (ContractId) REFERENCES contracts.Contracts(ContractId) ON DELETE CASCADE
    );
END
GO

-- ─── 5) ContractNotes ──────────────────────────────────────────────────────────

IF OBJECT_ID('contracts.ContractNotes', 'U') IS NULL
BEGIN
    CREATE TABLE contracts.ContractNotes
    (
        NoteId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_contracts_ContractNotes PRIMARY KEY
            CONSTRAINT DF_contracts_ContractNotes_NoteId DEFAULT NEWID(),

        ContractId UNIQUEIDENTIFIER NOT NULL,
        AuthorUserId UNIQUEIDENTIFIER NOT NULL,
        Body NVARCHAR(MAX) NOT NULL,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_contracts_ContractNotes_CreatedAt DEFAULT SYSUTCDATETIME(),
        EditedAt DATETIME2(7) NULL,

        CONSTRAINT FK_contracts_ContractNotes_Contract
            FOREIGN KEY (ContractId) REFERENCES contracts.Contracts(ContractId) ON DELETE CASCADE,
        CONSTRAINT FK_contracts_ContractNotes_Author
            FOREIGN KEY (AuthorUserId) REFERENCES um.Users(UserId)
    );
END
GO

-- ─── 6) ContractAuditLog ──────────────────────────────────────────────────────

IF OBJECT_ID('contracts.ContractAuditLog', 'U') IS NULL
BEGIN
    CREATE TABLE contracts.ContractAuditLog
    (
        AuditId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_contracts_ContractAuditLog PRIMARY KEY
            CONSTRAINT DF_contracts_ContractAuditLog_AuditId DEFAULT NEWID(),

        ContractId UNIQUEIDENTIFIER NOT NULL,
        [Action] NVARCHAR(64) NOT NULL,
        ChangedField NVARCHAR(100) NULL,
        OldValue NVARCHAR(MAX) NULL,
        NewValue NVARCHAR(MAX) NULL,
        PerformedByUserId UNIQUEIDENTIFIER NOT NULL,
        CorrelationId NVARCHAR(64) NULL,

        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_contracts_ContractAuditLog_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_contracts_ContractAuditLog_Action
            CHECK ([Action] IN ('created', 'updated', 'extracted', 'party_added', 'party_updated', 'party_removed', 'note_added', 'soft_deleted', 'restored')),

        CONSTRAINT FK_contracts_ContractAuditLog_Contract
            FOREIGN KEY (ContractId) REFERENCES contracts.Contracts(ContractId) ON DELETE CASCADE,
        CONSTRAINT FK_contracts_ContractAuditLog_PerformedByUser
            FOREIGN KEY (PerformedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

-- ─── Indexes ───────────────────────────────────────────────────────────────────

-- Contracts
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.Contracts') AND name = 'IX_contracts_Contracts_StatusExpiration')
    CREATE INDEX IX_contracts_Contracts_StatusExpiration
        ON contracts.Contracts ([Status], ExpirationDate DESC)
        WHERE IsDeleted = 0;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.Contracts') AND name = 'IX_contracts_Contracts_ExpirationDate')
    CREATE INDEX IX_contracts_Contracts_ExpirationDate
        ON contracts.Contracts (ExpirationDate)
        WHERE IsDeleted = 0 AND ExpirationDate IS NOT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.Contracts') AND name = 'IX_contracts_Contracts_RenewalType')
    CREATE INDEX IX_contracts_Contracts_RenewalType
        ON contracts.Contracts (RenewalType)
        WHERE IsDeleted = 0;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.Contracts') AND name = 'IX_contracts_Contracts_UploadedByUser')
    CREATE INDEX IX_contracts_Contracts_UploadedByUser
        ON contracts.Contracts (UploadedByUserId, CreatedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.Contracts') AND name = 'IX_contracts_Contracts_ExtractionStatus')
    CREATE INDEX IX_contracts_Contracts_ExtractionStatus
        ON contracts.Contracts (ExtractionStatus)
        WHERE ExtractionStatus IN ('pending', 'running', 'failed');
GO

-- ContractParties
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.ContractParties') AND name = 'IX_contracts_ContractParties_ContractId')
    CREATE INDEX IX_contracts_ContractParties_ContractId
        ON contracts.ContractParties (ContractId);
GO

-- ContractExtractions
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.ContractExtractions') AND name = 'IX_contracts_ContractExtractions_ContractExtractedAt')
    CREATE INDEX IX_contracts_ContractExtractions_ContractExtractedAt
        ON contracts.ContractExtractions (ContractId, ExtractedAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.ContractExtractions') AND name = 'IX_contracts_ContractExtractions_Active')
    CREATE INDEX IX_contracts_ContractExtractions_Active
        ON contracts.ContractExtractions (ContractId)
        WHERE IsActive = 1;
GO

-- ContractAlerts: unique constraint for idempotent alert generation
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.ContractAlerts') AND name = 'UQ_contracts_ContractAlerts_ContractTypeDate')
    CREATE UNIQUE INDEX UQ_contracts_ContractAlerts_ContractTypeDate
        ON contracts.ContractAlerts (ContractId, AlertType, AlertDate);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.ContractAlerts') AND name = 'IX_contracts_ContractAlerts_Pending')
    CREATE INDEX IX_contracts_ContractAlerts_Pending
        ON contracts.ContractAlerts (AlertDate, IsSent)
        WHERE IsSent = 0;
GO

-- ContractNotes
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.ContractNotes') AND name = 'IX_contracts_ContractNotes_ContractCreatedAt')
    CREATE INDEX IX_contracts_ContractNotes_ContractCreatedAt
        ON contracts.ContractNotes (ContractId, CreatedAt ASC);
GO

-- ContractAuditLog
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('contracts.ContractAuditLog') AND name = 'IX_contracts_ContractAuditLog_ContractCreatedAt')
    CREATE INDEX IX_contracts_ContractAuditLog_ContractCreatedAt
        ON contracts.ContractAuditLog (ContractId, CreatedAt DESC);
GO

PRINT 'Contracts schema created/verified: Contracts, ContractParties, ContractExtractions, ContractAlerts, ContractNotes, ContractAuditLog.';
