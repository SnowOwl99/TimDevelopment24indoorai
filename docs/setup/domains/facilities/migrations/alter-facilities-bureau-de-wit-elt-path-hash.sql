-- ============================================================================
-- Facilities Bureau de Wit ELT path-hash migration
-- ============================================================================
-- Purpose:
-- - Prevent SQL Server nonclustered index key length warnings/failures on NodePathKey (NVARCHAR(900))
-- - Introduce NodePathHash (SHA-256) and move large-key indexes/uniques to hash columns
--
-- Safe to run multiple times.

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'facilities')
BEGIN
    PRINT 'Schema [facilities] does not exist; nothing to alter.';
    RETURN;
END
GO

-- =============================================================================
-- Add hash columns where missing
-- =============================================================================
IF COL_LENGTH('facilities.BureauDeWitAuditQuestionNodesStaging', 'NodePathHash') IS NULL
BEGIN
    ALTER TABLE facilities.BureauDeWitAuditQuestionNodesStaging
    ADD NodePathHash BINARY(32) NULL;
END
GO

IF COL_LENGTH('facilities.BureauDeWitAuditQuestionNodesStaging', 'ParentNodePathHash') IS NULL
BEGIN
    ALTER TABLE facilities.BureauDeWitAuditQuestionNodesStaging
    ADD ParentNodePathHash BINARY(32) NULL;
END
GO

IF COL_LENGTH('facilities.BureauDeWitAuditQuestionAssessmentsStaging', 'NodePathHash') IS NULL
BEGIN
    ALTER TABLE facilities.BureauDeWitAuditQuestionAssessmentsStaging
    ADD NodePathHash BINARY(32) NULL;
END
GO

IF COL_LENGTH('facilities.BureauDeWitAuditQuestionNodes', 'NodePathHash') IS NULL
BEGIN
    ALTER TABLE facilities.BureauDeWitAuditQuestionNodes
    ADD NodePathHash BINARY(32) NULL;
END
GO

IF COL_LENGTH('facilities.BureauDeWitAuditQuestionNodes', 'ParentNodePathHash') IS NULL
BEGIN
    ALTER TABLE facilities.BureauDeWitAuditQuestionNodes
    ADD ParentNodePathHash BINARY(32) NULL;
END
GO

IF COL_LENGTH('facilities.BureauDeWitAuditQuestionAssessments', 'NodePathHash') IS NULL
BEGIN
    ALTER TABLE facilities.BureauDeWitAuditQuestionAssessments
    ADD NodePathHash BINARY(32) NULL;
END
GO

-- =============================================================================
-- Backfill hash values
-- =============================================================================
IF OBJECT_ID('facilities.BureauDeWitAuditQuestionNodesStaging', 'U') IS NOT NULL
BEGIN
    UPDATE s
    SET
        NodePathHash = HASHBYTES('SHA2_256', CONVERT(VARBINARY(MAX), s.NodePathKey)),
        ParentNodePathHash = CASE
            WHEN s.ParentNodePathKey IS NULL THEN NULL
            ELSE HASHBYTES('SHA2_256', CONVERT(VARBINARY(MAX), s.ParentNodePathKey))
        END
    FROM facilities.BureauDeWitAuditQuestionNodesStaging s
    WHERE s.NodePathHash IS NULL;
END
GO

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessmentsStaging', 'U') IS NOT NULL
BEGIN
    UPDATE s
    SET NodePathHash = HASHBYTES('SHA2_256', CONVERT(VARBINARY(MAX), s.NodePathKey))
    FROM facilities.BureauDeWitAuditQuestionAssessmentsStaging s
    WHERE s.NodePathHash IS NULL;
END
GO

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionNodes', 'U') IS NOT NULL
BEGIN
    UPDATE n
    SET
        NodePathHash = HASHBYTES('SHA2_256', CONVERT(VARBINARY(MAX), n.NodePathKey)),
        ParentNodePathHash = CASE
            WHEN n.ParentNodePathKey IS NULL THEN NULL
            ELSE HASHBYTES('SHA2_256', CONVERT(VARBINARY(MAX), n.ParentNodePathKey))
        END
    FROM facilities.BureauDeWitAuditQuestionNodes n
    WHERE n.NodePathHash IS NULL;
END
GO

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessments', 'U') IS NOT NULL
BEGIN
    UPDATE a
    SET a.NodePathHash = n.NodePathHash
    FROM facilities.BureauDeWitAuditQuestionAssessments a
    INNER JOIN facilities.BureauDeWitAuditQuestionNodes n
        ON n.QuestionNodeRowId = a.QuestionNodeRowId
    WHERE a.NodePathHash IS NULL;
END
GO

-- =============================================================================
-- Enforce non-null hash columns (where appropriate)
-- =============================================================================
IF EXISTS (
    SELECT 1
    FROM sys.columns
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionNodesStaging')
      AND name = 'NodePathHash'
      AND is_nullable = 1
)
BEGIN
    ALTER TABLE facilities.BureauDeWitAuditQuestionNodesStaging
    ALTER COLUMN NodePathHash BINARY(32) NOT NULL;
END
GO

IF EXISTS (
    SELECT 1
    FROM sys.columns
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessmentsStaging')
      AND name = 'NodePathHash'
      AND is_nullable = 1
)
BEGIN
    ALTER TABLE facilities.BureauDeWitAuditQuestionAssessmentsStaging
    ALTER COLUMN NodePathHash BINARY(32) NOT NULL;
END
GO

IF EXISTS (
    SELECT 1
    FROM sys.columns
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionNodes')
      AND name = 'NodePathHash'
      AND is_nullable = 1
)
BEGIN
    ALTER TABLE facilities.BureauDeWitAuditQuestionNodes
    ALTER COLUMN NodePathHash BINARY(32) NOT NULL;
END
GO

-- =============================================================================
-- Rebuild large-key indexes/unique constraints on hash keys
-- =============================================================================
IF EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionNodesStaging')
      AND name = 'IX_facilities_BureauDeWitAuditQuestionNodesStaging_RunAuditPath'
)
BEGIN
    DROP INDEX IX_facilities_BureauDeWitAuditQuestionNodesStaging_RunAuditPath
    ON facilities.BureauDeWitAuditQuestionNodesStaging;
END
GO

CREATE INDEX IX_facilities_BureauDeWitAuditQuestionNodesStaging_RunAuditPath
    ON facilities.BureauDeWitAuditQuestionNodesStaging (IngestRunId, AuditId, ChangedOnRaw, NodePathHash);
GO

IF EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessmentsStaging')
      AND name = 'IX_facilities_BureauDeWitAuditQuestionAssessmentsStaging_RunAuditPath'
)
BEGIN
    DROP INDEX IX_facilities_BureauDeWitAuditQuestionAssessmentsStaging_RunAuditPath
    ON facilities.BureauDeWitAuditQuestionAssessmentsStaging;
END
GO

CREATE INDEX IX_facilities_BureauDeWitAuditQuestionAssessmentsStaging_RunAuditPath
    ON facilities.BureauDeWitAuditQuestionAssessmentsStaging (IngestRunId, AuditId, ChangedOnRaw, NodePathHash);
GO

IF EXISTS (
    SELECT 1
    FROM sys.key_constraints
    WHERE parent_object_id = OBJECT_ID('facilities.BureauDeWitAuditQuestionNodes')
      AND name = 'UQ_facilities_BureauDeWitAuditQuestionNodes_NodePath'
)
BEGIN
    ALTER TABLE facilities.BureauDeWitAuditQuestionNodes
    DROP CONSTRAINT UQ_facilities_BureauDeWitAuditQuestionNodes_NodePath;
END
GO

ALTER TABLE facilities.BureauDeWitAuditQuestionNodes
ADD CONSTRAINT UQ_facilities_BureauDeWitAuditQuestionNodes_NodePath
    UNIQUE (AuditReportRowId, NodePathHash);
GO

PRINT 'Path-hash migration completed for Bureau de Wit ELT tables.';
