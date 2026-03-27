-- =============================================================================
-- Update franchise venues: fill in Code, CountryCode, and Region
--
-- For every um.Venues row with IsFranchise = 1 that is missing Code or
-- CountryCode, this script:
--   1. Derives a short Code from the BDW city (or venue name as fallback)
--   2. Sets CountryCode = 'NL' (default — adjust afterwards if needed)
--   3. Ensures Region = city from BDW data (for RM-level grouping)
--
-- Safe to run multiple times (only touches rows that need updating).
-- =============================================================================

SET NOCOUNT ON;

PRINT '=== Updating franchise venue codes & countries ===';
PRINT '';

-- Build a lookup of franchise venues joined with their BDW city
IF OBJECT_ID('tempdb..#FranchiseUpdate') IS NOT NULL
    DROP TABLE #FranchiseUpdate;

SELECT
    v.VenueId,
    v.Name,
    v.Code       AS CurrentCode,
    v.CountryCode AS CurrentCountry,
    v.Region     AS CurrentRegion,
    LTRIM(RTRIM(COALESCE(bdw.City, v.Region))) AS BdwCity
INTO #FranchiseUpdate
FROM um.Venues v
LEFT JOIN um.VenueMappings m
    ON m.VenueId = v.VenueId AND m.SourceSystem = 'bureau-de-wit'
LEFT JOIN (
    SELECT
        r.LocationId,
        r.City,
        ROW_NUMBER() OVER (
            PARTITION BY r.LocationId
            ORDER BY r.AuditDateUtc DESC, r.AuditReportRowId DESC
        ) AS rn
    FROM facilities.BureauDeWitAuditReports r
    WHERE r.Definitive = 1
      AND (r.Deleted = 0 OR r.Deleted IS NULL)
      AND r.LocationId IS NOT NULL
) bdw ON bdw.rn = 1 AND CAST(bdw.LocationId AS NVARCHAR(200)) = m.SourceVenueId
WHERE v.IsFranchise = 1
  AND (v.Code IS NULL OR v.CountryCode IS NULL);

DECLARE @Total INT = (SELECT COUNT(*) FROM #FranchiseUpdate);
PRINT CONCAT('Found ', @Total, ' franchise venue(s) needing Code/CountryCode.');

IF @Total = 0
BEGIN
    PRINT 'Nothing to update. All franchise venues already have Code and CountryCode.';

    -- Still show current state for reference
    PRINT '';
    PRINT 'Current franchise venues:';
    SELECT
        v.VenueId, v.Name, v.Code, v.CountryCode, v.Region, v.IsFranchise
    FROM um.Venues v
    WHERE v.IsFranchise = 1
    ORDER BY v.Name;
    RETURN;
END

-- Preview before updating
PRINT '';
PRINT 'Preview — venues to be updated:';
SELECT
    VenueId,
    Name,
    CurrentCode,
    CurrentCountry,
    CurrentRegion,
    BdwCity
FROM #FranchiseUpdate
ORDER BY Name;

-- Perform the update
BEGIN TRANSACTION;
BEGIN TRY

    -- Generate a unique short code from the city.
    -- Strategy: uppercase first 3 chars of city + 'F' suffix for franchise.
    -- If the city is NULL or empty, fall back to first 3 chars of venue Name.
    -- If a collision occurs, append a numeric suffix.
    DECLARE @VenueId       UNIQUEIDENTIFIER;
    DECLARE @VenueName     NVARCHAR(200);
    DECLARE @City          NVARCHAR(200);
    DECLARE @ProposedCode  NVARCHAR(50);
    DECLARE @FinalCode     NVARCHAR(50);
    DECLARE @Suffix        INT;

    DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
        SELECT VenueId, Name, BdwCity
        FROM #FranchiseUpdate
        ORDER BY Name;

    OPEN cur;
    FETCH NEXT FROM cur INTO @VenueId, @VenueName, @City;

    WHILE @@FETCH_STATUS = 0
    BEGIN
        -- Build base code from city (or venue name if no city)
        SET @ProposedCode = UPPER(
            LEFT(
                REPLACE(REPLACE(REPLACE(COALESCE(NULLIF(@City, ''), @VenueName), ' ', ''), '-', ''), '''', ''),
                3
            )
        ) + 'F';

        -- Check for uniqueness, append number if needed
        SET @FinalCode = @ProposedCode;
        SET @Suffix = 2;
        WHILE EXISTS (
            SELECT 1 FROM um.Venues
            WHERE Code = @FinalCode AND VenueId <> @VenueId
        )
        BEGIN
            SET @FinalCode = @ProposedCode + CAST(@Suffix AS NVARCHAR(10));
            SET @Suffix = @Suffix + 1;
        END

        UPDATE um.Venues
        SET Code        = COALESCE(Code, @FinalCode),
            CountryCode = COALESCE(CountryCode, 'NL'),
            Region      = COALESCE(NULLIF(Region, ''), NULLIF(@City, ''), Region),
            UpdatedAt   = SYSUTCDATETIME()
        WHERE VenueId = @VenueId;

        PRINT CONCAT('  ', @VenueName, '  ->  Code=', @FinalCode, '  Country=NL  Region=', COALESCE(NULLIF(@City, ''), '(unchanged)'));

        FETCH NEXT FROM cur INTO @VenueId, @VenueName, @City;
    END

    CLOSE cur;
    DEALLOCATE cur;

    COMMIT TRANSACTION;

    PRINT '';
    PRINT CONCAT('Updated ', @Total, ' franchise venue(s).');

END TRY
BEGIN CATCH
    ROLLBACK TRANSACTION;
    PRINT '';
    PRINT CONCAT('ERROR: ', ERROR_MESSAGE());
    PRINT CONCAT('  Line: ', ERROR_LINE(), '  Severity: ', ERROR_SEVERITY(), '  State: ', ERROR_STATE());
    THROW;
END CATCH

-- Final state
PRINT '';
PRINT 'Final state of all franchise venues:';
SELECT
    v.VenueId, v.Name, v.Code, v.CountryCode, v.Region, v.IsActive
FROM um.Venues v
WHERE v.IsFranchise = 1
ORDER BY v.CountryCode, v.Region, v.Name;

DROP TABLE #FranchiseUpdate;

PRINT '';
PRINT '=== Franchise venue code update complete ===';
PRINT '';
PRINT 'NOTE: All venues defaulted to CountryCode=NL.';
PRINT '      If any franchise is in BE, DE, etc., update manually:';
PRINT '        UPDATE um.Venues SET CountryCode = ''BE'' WHERE Name = ''...'';';
GO
