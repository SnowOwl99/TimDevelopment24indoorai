-- Facilities Bureau de Wit raw storage schema
-- Creates separate raw tables for audits and labresults + cursor table for incremental sync.
-- Safe to run multiple times.

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'facilities')
BEGIN
    EXEC('CREATE SCHEMA facilities');
END
GO

IF OBJECT_ID('facilities.BureauDeWitAuditsRaw', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.BureauDeWitAuditsRaw
    (
        BureauDeWitAuditRawId BIGINT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_facilities_BureauDeWitAuditsRaw PRIMARY KEY,
        SourceRecordId NVARCHAR(100) NOT NULL,
        ChangedOnRaw NVARCHAR(64) NULL,
        PayloadJson NVARCHAR(MAX) NOT NULL,
        PayloadHash CHAR(64) NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitAuditsRaw_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitAuditsRaw_UpdatedAt DEFAULT SYSUTCDATETIME()
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditsRaw')
      AND name = 'UQ_facilities_BureauDeWitAuditsRaw_SourceRecordId'
)
    CREATE UNIQUE INDEX UQ_facilities_BureauDeWitAuditsRaw_SourceRecordId
        ON facilities.BureauDeWitAuditsRaw (SourceRecordId);
GO

IF OBJECT_ID('facilities.BureauDeWitLabResultsRaw', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.BureauDeWitLabResultsRaw
    (
        BureauDeWitLabResultRawId BIGINT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_facilities_BureauDeWitLabResultsRaw PRIMARY KEY,
        SourceRecordId NVARCHAR(100) NOT NULL,
        ChangedOnRaw NVARCHAR(64) NULL,
        PayloadJson NVARCHAR(MAX) NOT NULL,
        PayloadHash CHAR(64) NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitLabResultsRaw_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitLabResultsRaw_UpdatedAt DEFAULT SYSUTCDATETIME()
    );
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitLabResultsRaw')
      AND name = 'UQ_facilities_BureauDeWitLabResultsRaw_SourceRecordId'
)
    CREATE UNIQUE INDEX UQ_facilities_BureauDeWitLabResultsRaw_SourceRecordId
        ON facilities.BureauDeWitLabResultsRaw (SourceRecordId);
GO

IF OBJECT_ID('facilities.BureauDeWitSyncCursor', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.BureauDeWitSyncCursor
    (
        SourceType NVARCHAR(32) NOT NULL
            CONSTRAINT PK_facilities_BureauDeWitSyncCursor PRIMARY KEY,
        ContinueAt NVARCHAR(64) NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitSyncCursor_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_BureauDeWitSyncCursor_UpdatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT CK_facilities_BureauDeWitSyncCursor_SourceType
            CHECK (SourceType IN ('audits', 'labresults'))
    );
END
GO

PRINT 'Facilities Bureau de Wit tables created/verified: BureauDeWitAuditsRaw, BureauDeWitLabResultsRaw, BureauDeWitSyncCursor.';
