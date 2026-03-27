-- =============================================================================
-- Seed BDW franchise venues
-- 
-- Reads distinct BDW locations from facilities.BureauDeWitAuditReports that
-- do NOT yet have a mapping in um.VenueMappings (SourceSystem = 'bureau-de-wit').
-- For each missing location it:
--   1. Inserts a new row in um.Venues  (IsFranchise = 1, IsActive = 1)
--   2. Inserts a mapping in um.VenueMappings (SourceSystem = 'bureau-de-wit',
--      SourceVenueId = LocationId, IsPrimary = 1)
--
-- Safe to run multiple times (idempotent via NOT EXISTS checks).
-- =============================================================================

SET NOCOUNT ON;

PRINT '=== Seeding BDW franchise venues ===';
PRINT '';

-- -------------------------------------------------------------------------
-- 0. Cleanup: remove "Franchise group test." test entry
-- -------------------------------------------------------------------------
IF EXISTS (SELECT 1 FROM um.Venues WHERE Name = 'Franchise group test.')
BEGIN
    DECLARE @TestVenueId UNIQUEIDENTIFIER;
    SELECT @TestVenueId = VenueId FROM um.Venues WHERE Name = 'Franchise group test.';

    DELETE FROM um.VenueMappings WHERE VenueId = @TestVenueId;
    PRINT 'Removed all mappings for test venue "Franchise group test."';

    DELETE FROM um.VenueManagers WHERE VenueId = @TestVenueId;
    DELETE FROM um.Venues WHERE VenueId = @TestVenueId;
    PRINT 'Deleted test venue "Franchise group test."';
END
ELSE
BEGIN
    PRINT 'Test venue "Franchise group test." not found — nothing to clean up.';
END
PRINT '';

-- Temp table to hold unmapped BDW locations
IF OBJECT_ID('tempdb..#UnmappedBdwLocations') IS NOT NULL
    DROP TABLE #UnmappedBdwLocations;

SELECT
    loc.LocationId,
    loc.LocationName,
    loc.City
INTO #UnmappedBdwLocations
FROM (
    SELECT
        r.LocationId,
        r.LocationName,
        r.City,
        ROW_NUMBER() OVER (
            PARTITION BY r.LocationId
            ORDER BY r.AuditDateUtc DESC, r.AuditReportRowId DESC
        ) AS rn
    FROM facilities.BureauDeWitAuditReports r
    WHERE r.Definitive = 1
      AND (r.Deleted = 0 OR r.Deleted IS NULL)
      AND r.LocationId IS NOT NULL
) loc
WHERE loc.rn = 1
  AND NOT EXISTS (
      SELECT 1
      FROM um.VenueMappings m
      WHERE m.SourceSystem = 'bureau-de-wit'
        AND m.SourceVenueId = CAST(loc.LocationId AS NVARCHAR(200))
  );

DECLARE @Count INT = (SELECT COUNT(*) FROM #UnmappedBdwLocations);
PRINT CONCAT('Found ', @Count, ' unmapped BDW location(s).');

IF @Count = 0
BEGIN
    PRINT 'Nothing to seed. All BDW locations are already mapped.';
    RETURN;
END

-- Preview what will be inserted
PRINT '';
PRINT 'Locations to be seeded:';
SELECT LocationId, LocationName, City FROM #UnmappedBdwLocations ORDER BY LocationName;

-- Insert venues + mappings inside a transaction
BEGIN TRANSACTION;
BEGIN TRY

    DECLARE @LocationId   BIGINT;
    DECLARE @LocationName NVARCHAR(255);
    DECLARE @City         NVARCHAR(200);
    DECLARE @NewVenueId   UNIQUEIDENTIFIER;
    DECLARE @VenueName    NVARCHAR(200);

    DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
        SELECT LocationId, LocationName, City
        FROM #UnmappedBdwLocations
        ORDER BY LocationName;

    OPEN cur;
    FETCH NEXT FROM cur INTO @LocationId, @LocationName, @City;

    WHILE @@FETCH_STATUS = 0
    BEGIN
        SET @NewVenueId = NEWID();
        SET @VenueName  = LTRIM(RTRIM(@LocationName));

        -- Avoid duplicate venue Name (the table has a unique constraint)
        IF EXISTS (SELECT 1 FROM um.Venues WHERE Name = @VenueName)
        BEGIN
            PRINT CONCAT('  SKIP venue "', @VenueName, '" (LocationId=', @LocationId, ') - venue name already exists in um.Venues; creating mapping only.');

            -- Still map it if the mapping doesn't exist yet
            DECLARE @ExistingVenueId UNIQUEIDENTIFIER;
            SELECT @ExistingVenueId = VenueId FROM um.Venues WHERE Name = @VenueName;

            IF NOT EXISTS (
                SELECT 1 FROM um.VenueMappings
                WHERE SourceSystem = 'bureau-de-wit'
                  AND SourceVenueId = CAST(@LocationId AS NVARCHAR(200))
            )
            BEGIN
                INSERT INTO um.VenueMappings (VenueId, SourceSystem, SourceVenueId, SourceVenueName, IsPrimary)
                VALUES (@ExistingVenueId, 'bureau-de-wit', CAST(@LocationId AS NVARCHAR(200)), @VenueName, 1);

                -- Mark the existing venue as franchise
                UPDATE um.Venues SET IsFranchise = 1, UpdatedAt = SYSUTCDATETIME()
                WHERE VenueId = @ExistingVenueId AND IsFranchise = 0;

                PRINT CONCAT('    -> mapped existing venue ', CAST(@ExistingVenueId AS NVARCHAR(36)), ' to BDW LocationId=', @LocationId);
            END
        END
        ELSE
        BEGIN
            -- Insert new venue
            INSERT INTO um.Venues (VenueId, Name, Code, CountryCode, Region, IsActive, IsFranchise, Description)
            VALUES (
                @NewVenueId,
                @VenueName,
                NULL,
                NULL,
                @City,
                1,
                1,   -- IsFranchise = true
                CONCAT('Auto-seeded from BDW LocationId ', @LocationId)
            );

            -- Insert mapping
            INSERT INTO um.VenueMappings (VenueId, SourceSystem, SourceVenueId, SourceVenueName, IsPrimary)
            VALUES (@NewVenueId, 'bureau-de-wit', CAST(@LocationId AS NVARCHAR(200)), @VenueName, 1);

            PRINT CONCAT('  INSERT venue "', @VenueName, '" (', CAST(@NewVenueId AS NVARCHAR(36)), ') -> BDW LocationId=', @LocationId);
        END

        FETCH NEXT FROM cur INTO @LocationId, @LocationName, @City;
    END

    CLOSE cur;
    DEALLOCATE cur;

    COMMIT TRANSACTION;

    DECLARE @Inserted INT = (
        SELECT COUNT(*)
        FROM um.VenueMappings
        WHERE SourceSystem = 'bureau-de-wit'
          AND SourceVenueId IN (
              SELECT CAST(LocationId AS NVARCHAR(200)) FROM #UnmappedBdwLocations
          )
    );
    PRINT '';
    PRINT CONCAT('Done. ', @Inserted, ' BDW location(s) now mapped (IsFranchise=1).');

END TRY
BEGIN CATCH
    ROLLBACK TRANSACTION;
    PRINT '';
    PRINT CONCAT('ERROR: ', ERROR_MESSAGE());
    PRINT CONCAT('  Line: ', ERROR_LINE(), '  Severity: ', ERROR_SEVERITY(), '  State: ', ERROR_STATE());
    THROW;
END CATCH

DROP TABLE #UnmappedBdwLocations;

PRINT '';
PRINT '=== BDW franchise venue seeding complete ===';
GO
