-- =============================================================================
-- Remove SpendCloud-Seeded Venues and Mappings
-- =============================================================================
-- Deletes all um.Venues (and their mappings/managers/roles via CASCADE) that
-- were created by seed-venue-mappings-from-spendcloud.sql.
-- Identified by: Name LIKE 'SpendCloud:%' AND Region = 'spendcloud'.
-- Safe to run multiple times (idempotent).
-- =============================================================================

SET NOCOUNT ON;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Venues' AND schema_id = SCHEMA_ID('um'))
BEGIN
    PRINT 'Table [um].[Venues] not found. Nothing to remove.';
    RETURN;
END

DECLARE @Count INT;
SELECT @Count = COUNT(*)
FROM um.Venues
WHERE Name LIKE N'SpendCloud:%'
  AND Region = N'spendcloud';

IF @Count = 0
BEGIN
    PRINT 'No SpendCloud-seeded venues found (Name LIKE ''SpendCloud:%'', Region = ''spendcloud'').';
    RETURN;
END

PRINT 'Removing ' + CAST(@Count AS NVARCHAR(10)) + ' SpendCloud-seeded venue(s) (mappings/managers/roles will be removed by CASCADE)...';
PRINT '';

-- List what we're deleting (optional; comment out if too verbose)
SELECT VenueId, Name, Code, Region
FROM um.Venues
WHERE Name LIKE N'SpendCloud:%'
  AND Region = N'spendcloud'
ORDER BY Name;

-- Delete venues; CASCADE will remove um.VenueMappings, um.VenueManagers, um.VenueRoles, um.UserVenueRoles
DELETE FROM um.Venues
WHERE Name LIKE N'SpendCloud:%'
  AND Region = N'spendcloud';

PRINT '';
PRINT 'Done. Removed ' + CAST(@Count AS NVARCHAR(10)) + ' venue(s) and their mappings.';
GO
