-- ============================================================================
-- Grant Bureau de Wit facilities permissions to worker DB principal
-- ============================================================================
-- Update @DbPrincipal to the SQL user used by L5d workers (from DATABASE_URL).
-- Example from dev env: dev_local

DECLARE @DbPrincipal SYSNAME = N'dev_local';
DECLARE @PrincipalQuoted NVARCHAR(300) = QUOTENAME(@DbPrincipal);

IF DATABASE_PRINCIPAL_ID(@DbPrincipal) IS NULL
BEGIN
    PRINT 'ERROR: Database principal not found: ' + @DbPrincipal;
    RETURN;
END

-- Raw tables + cursor (current runtime path)
EXEC('GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::facilities.BureauDeWitAuditsRaw TO ' + @PrincipalQuoted);
EXEC('GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::facilities.BureauDeWitLabResultsRaw TO ' + @PrincipalQuoted);
EXEC('GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::facilities.BureauDeWitSyncCursor TO ' + @PrincipalQuoted);

-- ELT run + staging + final tables (for curated mode)
IF OBJECT_ID('facilities.BureauDeWitIngestRuns', 'U') IS NOT NULL
    EXEC('GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::facilities.BureauDeWitIngestRuns TO ' + @PrincipalQuoted);

IF OBJECT_ID('facilities.BureauDeWitAuditsStaging', 'U') IS NOT NULL
    EXEC('GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::facilities.BureauDeWitAuditsStaging TO ' + @PrincipalQuoted);

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionNodesStaging', 'U') IS NOT NULL
    EXEC('GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::facilities.BureauDeWitAuditQuestionNodesStaging TO ' + @PrincipalQuoted);

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessmentsStaging', 'U') IS NOT NULL
    EXEC('GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::facilities.BureauDeWitAuditQuestionAssessmentsStaging TO ' + @PrincipalQuoted);

IF OBJECT_ID('facilities.BureauDeWitAuditReports', 'U') IS NOT NULL
    EXEC('GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::facilities.BureauDeWitAuditReports TO ' + @PrincipalQuoted);

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionNodes', 'U') IS NOT NULL
    EXEC('GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::facilities.BureauDeWitAuditQuestionNodes TO ' + @PrincipalQuoted);

IF OBJECT_ID('facilities.BureauDeWitAuditQuestionAssessments', 'U') IS NOT NULL
    EXEC('GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::facilities.BureauDeWitAuditQuestionAssessments TO ' + @PrincipalQuoted);

-- Merge stored procedure execution right
IF OBJECT_ID('facilities.usp_BureauDeWit_MergeAuditEtl', 'P') IS NOT NULL
    EXEC('GRANT EXECUTE ON OBJECT::facilities.usp_BureauDeWit_MergeAuditEtl TO ' + @PrincipalQuoted);

PRINT 'Granted Bureau de Wit facilities permissions to ' + @DbPrincipal;
