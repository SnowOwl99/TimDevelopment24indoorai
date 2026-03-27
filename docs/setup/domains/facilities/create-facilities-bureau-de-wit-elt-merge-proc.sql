-- ============================================================================
-- Facilities Bureau de Wit ELT merge procedure (audits)
-- ============================================================================
-- Usage:
--   EXEC facilities.usp_BureauDeWit_MergeAuditEtl @IngestRunId = '...';
--
-- Reads staged rows for a given IngestRunId and merges into final curated tables.
-- Expects NodePathHash to be precomputed by the loader/parser.

IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'facilities')
BEGIN
    EXEC('CREATE SCHEMA facilities');
END
GO

CREATE OR ALTER PROCEDURE facilities.usp_BureauDeWit_MergeAuditEtl
    @IngestRunId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @IngestRunId IS NULL
    BEGIN
        RAISERROR('IngestRunId is required.', 16, 1);
        RETURN;
    END;

    BEGIN TRANSACTION;
    DECLARE @MergeReports TABLE ([Action] NVARCHAR(10) NOT NULL);
    DECLARE @MergeNodes TABLE ([Action] NVARCHAR(10) NOT NULL);
    DECLARE @MergeAssessments TABLE ([Action] NVARCHAR(10) NOT NULL);

    -- 1) Report-level merge
    MERGE facilities.BureauDeWitAuditReports AS target
    USING (
        SELECT
            s.AuditId,
            s.AuditParentId,
            s.AuditTypeId,
            s.LocationId,
            s.LocationName,
            s.LocationHasCertification,
            s.ExternalLocationId,
            s.Definitive,
            s.Deleted,
            s.City,
            s.AuditDateUtc,
            s.AuditDateRaw,
            s.Description,
            s.ContactPerson,
            s.Auditor,
            s.Score,
            s.MaxScore,
            s.MajorPenalty,
            s.ScorePerc,
            s.LinkToReport,
            s.ChangedOnUtc,
            s.ChangedOnRaw,
            s.SourceRecordId,
            s.PayloadHash
        FROM facilities.BureauDeWitAuditsStaging s
        WHERE s.IngestRunId = @IngestRunId
    ) AS source
    ON target.AuditId = source.AuditId
       AND target.ChangedOnRaw = source.ChangedOnRaw
    WHEN MATCHED THEN
        UPDATE SET
            AuditParentId = source.AuditParentId,
            AuditTypeId = source.AuditTypeId,
            LocationId = source.LocationId,
            LocationName = source.LocationName,
            LocationHasCertification = source.LocationHasCertification,
            ExternalLocationId = source.ExternalLocationId,
            Definitive = source.Definitive,
            Deleted = source.Deleted,
            City = source.City,
            AuditDateUtc = source.AuditDateUtc,
            AuditDateRaw = source.AuditDateRaw,
            Description = source.Description,
            ContactPerson = source.ContactPerson,
            Auditor = source.Auditor,
            Score = source.Score,
            MaxScore = source.MaxScore,
            MajorPenalty = source.MajorPenalty,
            ScorePerc = source.ScorePerc,
            LinkToReport = source.LinkToReport,
            ChangedOnUtc = source.ChangedOnUtc,
            SourceRecordId = source.SourceRecordId,
            PayloadHash = source.PayloadHash,
            LastSeenRunId = @IngestRunId,
            UpdatedAt = SYSUTCDATETIME()
    WHEN NOT MATCHED BY TARGET THEN
        INSERT (
            AuditId, AuditParentId, AuditTypeId, LocationId, LocationName, LocationHasCertification,
            ExternalLocationId, Definitive, Deleted, City, AuditDateUtc, AuditDateRaw, Description,
            ContactPerson, Auditor, Score, MaxScore, MajorPenalty, ScorePerc, LinkToReport,
            ChangedOnUtc, ChangedOnRaw, SourceRecordId, PayloadHash, FirstSeenRunId, LastSeenRunId,
            CreatedAt, UpdatedAt
        )
        VALUES (
            source.AuditId, source.AuditParentId, source.AuditTypeId, source.LocationId, source.LocationName, source.LocationHasCertification,
            source.ExternalLocationId, source.Definitive, source.Deleted, source.City, source.AuditDateUtc, source.AuditDateRaw, source.Description,
            source.ContactPerson, source.Auditor, source.Score, source.MaxScore, source.MajorPenalty, source.ScorePerc, source.LinkToReport,
            source.ChangedOnUtc, source.ChangedOnRaw, source.SourceRecordId, source.PayloadHash, @IngestRunId, @IngestRunId,
            SYSUTCDATETIME(), SYSUTCDATETIME()
        )
    OUTPUT $action INTO @MergeReports([Action]);

    -- 2) Question node hierarchy merge
    ;WITH SourceNodes AS (
        SELECT
            r.AuditReportRowId,
            s.AuditId,
            s.ChangedOnRaw,
            s.NodePathKey,
            s.NodePathHash,
            s.ParentNodePathKey,
            s.ParentNodePathHash,
            s.DepthLevel,
            s.SortOrder,
            s.QuestionType,
            s.QuestionNr,
            s.QuestionText,
            s.IsLeaf
        FROM facilities.BureauDeWitAuditQuestionNodesStaging s
        INNER JOIN facilities.BureauDeWitAuditReports r
            ON r.AuditId = s.AuditId
           AND r.ChangedOnRaw = s.ChangedOnRaw
        WHERE s.IngestRunId = @IngestRunId
    )
    MERGE facilities.BureauDeWitAuditQuestionNodes AS target
    USING SourceNodes AS source
    ON target.AuditReportRowId = source.AuditReportRowId
       AND target.NodePathHash = source.NodePathHash
    WHEN MATCHED THEN
        UPDATE SET
            AuditId = source.AuditId,
            ChangedOnRaw = source.ChangedOnRaw,
            NodePathKey = source.NodePathKey,
            ParentNodePathKey = source.ParentNodePathKey,
            ParentNodePathHash = source.ParentNodePathHash,
            DepthLevel = source.DepthLevel,
            SortOrder = source.SortOrder,
            QuestionType = source.QuestionType,
            QuestionNr = source.QuestionNr,
            QuestionText = source.QuestionText,
            IsLeaf = source.IsLeaf,
            UpdatedAt = SYSUTCDATETIME()
    WHEN NOT MATCHED BY TARGET THEN
        INSERT (
            AuditReportRowId, AuditId, ChangedOnRaw, NodePathKey, NodePathHash, ParentNodePathKey,
            ParentNodePathHash, ParentQuestionNodeRowId, DepthLevel, SortOrder, QuestionType,
            QuestionNr, QuestionText, IsLeaf, CreatedAt, UpdatedAt
        )
        VALUES (
            source.AuditReportRowId, source.AuditId, source.ChangedOnRaw, source.NodePathKey, source.NodePathHash, source.ParentNodePathKey,
            source.ParentNodePathHash, NULL, source.DepthLevel, source.SortOrder, source.QuestionType,
            source.QuestionNr, source.QuestionText, source.IsLeaf, SYSUTCDATETIME(), SYSUTCDATETIME()
        )
    OUTPUT $action INTO @MergeNodes([Action]);

    -- 2b) Resolve parent row ids in final table using hash keys
    UPDATE child
    SET child.ParentQuestionNodeRowId = parent.QuestionNodeRowId,
        child.UpdatedAt = SYSUTCDATETIME()
    FROM facilities.BureauDeWitAuditQuestionNodes child
    INNER JOIN facilities.BureauDeWitAuditQuestionNodes parent
        ON parent.AuditReportRowId = child.AuditReportRowId
       AND parent.NodePathHash = child.ParentNodePathHash
    WHERE child.AuditReportRowId IN (
        SELECT DISTINCT r.AuditReportRowId
        FROM facilities.BureauDeWitAuditQuestionNodesStaging s
        INNER JOIN facilities.BureauDeWitAuditReports r
            ON r.AuditId = s.AuditId
           AND r.ChangedOnRaw = s.ChangedOnRaw
        WHERE s.IngestRunId = @IngestRunId
    )
      AND (
            child.ParentNodePathHash IS NULL
            OR child.ParentQuestionNodeRowId IS NULL
            OR child.ParentQuestionNodeRowId <> parent.QuestionNodeRowId
      );

    -- 3) Leaf assessment merge
    ;WITH SourceAssessments AS (
        SELECT
            n.QuestionNodeRowId,
            n.AuditReportRowId,
            s.AuditId,
            s.ChangedOnRaw,
            s.NodePathHash,
            s.Score,
            s.Factor,
            s.IsNotApplicable,
            s.ScoreColor,
            s.ScoreText,
            s.Note,
            s.[Action],
            s.ActionResponsible,
            s.ActionDeadline,
            s.ActionStatus,
            s.ActionCause
        FROM facilities.BureauDeWitAuditQuestionAssessmentsStaging s
        INNER JOIN facilities.BureauDeWitAuditReports r
            ON r.AuditId = s.AuditId
           AND r.ChangedOnRaw = s.ChangedOnRaw
        INNER JOIN facilities.BureauDeWitAuditQuestionNodes n
            ON n.AuditReportRowId = r.AuditReportRowId
           AND n.NodePathHash = s.NodePathHash
        WHERE s.IngestRunId = @IngestRunId
    )
    MERGE facilities.BureauDeWitAuditQuestionAssessments AS target
    USING SourceAssessments AS source
    ON target.QuestionNodeRowId = source.QuestionNodeRowId
    WHEN MATCHED THEN
        UPDATE SET
            AuditReportRowId = source.AuditReportRowId,
            AuditId = source.AuditId,
            ChangedOnRaw = source.ChangedOnRaw,
            NodePathHash = source.NodePathHash,
            Score = source.Score,
            Factor = source.Factor,
            IsNotApplicable = source.IsNotApplicable,
            ScoreColor = source.ScoreColor,
            ScoreText = source.ScoreText,
            Note = source.Note,
            [Action] = source.[Action],
            ActionResponsible = source.ActionResponsible,
            ActionDeadline = source.ActionDeadline,
            ActionStatus = source.ActionStatus,
            ActionCause = source.ActionCause,
            UpdatedAt = SYSUTCDATETIME()
    WHEN NOT MATCHED BY TARGET THEN
        INSERT (
            QuestionNodeRowId, AuditReportRowId, AuditId, ChangedOnRaw, NodePathHash, Score, Factor,
            IsNotApplicable, ScoreColor, ScoreText, Note, [Action], ActionResponsible,
            ActionDeadline, ActionStatus, ActionCause, CreatedAt, UpdatedAt
        )
        VALUES (
            source.QuestionNodeRowId, source.AuditReportRowId, source.AuditId, source.ChangedOnRaw, source.NodePathHash, source.Score, source.Factor,
            source.IsNotApplicable, source.ScoreColor, source.ScoreText, source.Note, source.[Action], source.ActionResponsible,
            source.ActionDeadline, source.ActionStatus, source.ActionCause, SYSUTCDATETIME(), SYSUTCDATETIME()
        )
    OUTPUT $action INTO @MergeAssessments([Action]);

    COMMIT TRANSACTION;

    SELECT
        reports_inserted = SUM(CASE WHEN [Action] = 'INSERT' THEN 1 ELSE 0 END),
        reports_updated = SUM(CASE WHEN [Action] = 'UPDATE' THEN 1 ELSE 0 END),
        nodes_inserted = (SELECT SUM(CASE WHEN [Action] = 'INSERT' THEN 1 ELSE 0 END) FROM @MergeNodes),
        nodes_updated = (SELECT SUM(CASE WHEN [Action] = 'UPDATE' THEN 1 ELSE 0 END) FROM @MergeNodes),
        assessments_inserted = (SELECT SUM(CASE WHEN [Action] = 'INSERT' THEN 1 ELSE 0 END) FROM @MergeAssessments),
        assessments_updated = (SELECT SUM(CASE WHEN [Action] = 'UPDATE' THEN 1 ELSE 0 END) FROM @MergeAssessments)
    FROM @MergeReports;
END
GO

PRINT 'Created/updated procedure: facilities.usp_BureauDeWit_MergeAuditEtl';
