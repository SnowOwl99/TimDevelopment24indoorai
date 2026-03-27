-- Facilities media schema objects
-- Creates:
--   1) facilities.MediaAssets       (final media assets)
--   2) facilities.UploadSessions    (chunked upload sessions)
--   3) facilities.UploadParts      (upload parts/blocks)
--   4) facilities.MediaDerivatives  (processed versions)
--
-- Safe to run multiple times (idempotent checks).

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'facilities')
BEGIN
    EXEC('CREATE SCHEMA facilities');
END
GO

-- MediaAssets table
IF OBJECT_ID('facilities.MediaAssets', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.MediaAssets
    (
        MediaAssetId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_MediaAssets PRIMARY KEY
            CONSTRAINT DF_facilities_MediaAssets_MediaAssetId DEFAULT NEWID(),

        OwnerType NVARCHAR(50) NOT NULL,
        OwnerId UNIQUEIDENTIFIER NULL,
        VenueId UNIQUEIDENTIFIER NOT NULL,
        [Kind] NVARCHAR(32) NOT NULL,
        MimeType NVARCHAR(255) NOT NULL,
        FileName NVARCHAR(255) NOT NULL,
        SizeBytes INT NOT NULL,
        ChecksumSha256 NVARCHAR(64) NOT NULL,
        OriginalBlobPath NVARCHAR(1000) NOT NULL,
        [Status] NVARCHAR(32) NOT NULL
            CONSTRAINT DF_facilities_MediaAssets_Status DEFAULT 'uploaded',
        ProcessingJobRunId UNIQUEIDENTIFIER NULL,
        CreatedByUserId UNIQUEIDENTIFIER NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_MediaAssets_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_MediaAssets_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_MediaAssets_Kind
            CHECK ([Kind] IN ('image', 'video', 'document')),
        CONSTRAINT CK_facilities_MediaAssets_Status
            CHECK ([Status] IN ('uploaded', 'processing', 'ready', 'failed')),

        CONSTRAINT FK_facilities_MediaAssets_Venue
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId),
        CONSTRAINT FK_facilities_MediaAssets_CreatedByUser
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

-- UploadSessions table
IF OBJECT_ID('facilities.UploadSessions', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.UploadSessions
    (
        UploadSessionId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_UploadSessions PRIMARY KEY
            CONSTRAINT DF_facilities_UploadSessions_UploadSessionId DEFAULT NEWID(),

        ContextType NVARCHAR(50) NOT NULL,
        TicketId UNIQUEIDENTIFIER NULL,
        InfoRequestId UNIQUEIDENTIFIER NULL,
        VenueId UNIQUEIDENTIFIER NOT NULL,
        FileName NVARCHAR(255) NOT NULL,
        MimeType NVARCHAR(255) NOT NULL,
        SizeBytes INT NOT NULL,
        MediaKind NVARCHAR(32) NOT NULL,
        ChecksumSha256 NVARCHAR(64) NOT NULL,
        PartSizeBytes INT NOT NULL,
        PartsExpected INT NOT NULL,
        [Status] NVARCHAR(32) NOT NULL
            CONSTRAINT DF_facilities_UploadSessions_Status DEFAULT 'active',
        UploadBlobPath NVARCHAR(1000) NOT NULL,
        MediaAssetId UNIQUEIDENTIFIER NULL,
        CreatedByUserId UNIQUEIDENTIFIER NOT NULL,
        ExpiresAt DATETIME2(7) NOT NULL,
        CompletedAt DATETIME2(7) NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_UploadSessions_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_UploadSessions_UpdatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_UploadSessions_ContextType
            CHECK (ContextType IN ('ticket_issue', 'info_request_request', 'info_request_answer')),
        CONSTRAINT CK_facilities_UploadSessions_Status
            CHECK ([Status] IN ('active', 'completed', 'aborted', 'expired')),
        CONSTRAINT CK_facilities_UploadSessions_MediaKind
            CHECK (MediaKind IN ('image', 'video', 'document')),

        CONSTRAINT FK_facilities_UploadSessions_Venue
            FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId),
        CONSTRAINT FK_facilities_UploadSessions_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE NO ACTION,
        CONSTRAINT FK_facilities_UploadSessions_InfoRequest
            FOREIGN KEY (InfoRequestId) REFERENCES facilities.TicketInfoRequests(InfoRequestId) ON DELETE NO ACTION,
        CONSTRAINT FK_facilities_UploadSessions_MediaAsset
            FOREIGN KEY (MediaAssetId) REFERENCES facilities.MediaAssets(MediaAssetId) ON DELETE NO ACTION,
        CONSTRAINT FK_facilities_UploadSessions_CreatedByUser
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

-- UploadParts table
IF OBJECT_ID('facilities.UploadParts', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.UploadParts
    (
        UploadPartId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_UploadParts PRIMARY KEY
            CONSTRAINT DF_facilities_UploadParts_UploadPartId DEFAULT NEWID(),

        UploadSessionId UNIQUEIDENTIFIER NOT NULL,
        PartNo INT NOT NULL,
        BlobPath NVARCHAR(1000) NOT NULL,
        BlockId NVARCHAR(64) NOT NULL,
        SizeBytes INT NOT NULL,
        ChecksumSha256 NVARCHAR(64) NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_UploadParts_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_facilities_UploadParts_UploadSession
            FOREIGN KEY (UploadSessionId) REFERENCES facilities.UploadSessions(UploadSessionId) ON DELETE CASCADE,
        CONSTRAINT UQ_facilities_UploadParts_SessionPart
            UNIQUE (UploadSessionId, PartNo)
    );
END
GO

-- MediaDerivatives table
IF OBJECT_ID('facilities.MediaDerivatives', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.MediaDerivatives
    (
        MediaDerivativeId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_MediaDerivatives PRIMARY KEY
            CONSTRAINT DF_facilities_MediaDerivatives_MediaDerivativeId DEFAULT NEWID(),

        MediaAssetId UNIQUEIDENTIFIER NOT NULL,
        DerivativeType NVARCHAR(100) NOT NULL,
        BlobPath NVARCHAR(1000) NOT NULL,
        MimeType NVARCHAR(255) NOT NULL,
        SizeBytes INT NOT NULL,
        MetaJson NVARCHAR(MAX) NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_MediaDerivatives_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_facilities_MediaDerivatives_MediaAsset
            FOREIGN KEY (MediaAssetId) REFERENCES facilities.MediaAssets(MediaAssetId) ON DELETE CASCADE
    );
END
GO

-- Indexes
IF OBJECT_ID('facilities.MediaAssets', 'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.MediaAssets') AND name = 'IX_facilities_MediaAssets_Owner')
        CREATE INDEX IX_facilities_MediaAssets_Owner
            ON facilities.MediaAssets (OwnerType, OwnerId);
    
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.MediaAssets') AND name = 'IX_facilities_MediaAssets_Venue')
        CREATE INDEX IX_facilities_MediaAssets_Venue
            ON facilities.MediaAssets (VenueId);
    
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.MediaAssets') AND name = 'IX_facilities_MediaAssets_Status')
        CREATE INDEX IX_facilities_MediaAssets_Status
            ON facilities.MediaAssets ([Status]);
END
GO

IF OBJECT_ID('facilities.UploadSessions', 'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.UploadSessions') AND name = 'IX_facilities_UploadSessions_Venue')
        CREATE INDEX IX_facilities_UploadSessions_Venue
            ON facilities.UploadSessions (VenueId);
    
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.UploadSessions') AND name = 'IX_facilities_UploadSessions_Status')
        CREATE INDEX IX_facilities_UploadSessions_Status
            ON facilities.UploadSessions ([Status]);
    
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.UploadSessions') AND name = 'IX_facilities_UploadSessions_ExpiresAt')
        CREATE INDEX IX_facilities_UploadSessions_ExpiresAt
            ON facilities.UploadSessions (ExpiresAt);
END
GO

IF OBJECT_ID('facilities.MediaDerivatives', 'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.MediaDerivatives') AND name = 'IX_facilities_MediaDerivatives_MediaAsset')
        CREATE INDEX IX_facilities_MediaDerivatives_MediaAsset
            ON facilities.MediaDerivatives (MediaAssetId);
END
GO

PRINT 'Facilities media tables created/verified: MediaAssets, UploadSessions, UploadParts, MediaDerivatives.';
