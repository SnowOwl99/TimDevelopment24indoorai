-- =============================================================================
-- Set Region = 'Franchise' for all franchise venues
--
-- Keeps CountryCode = 'NL'. Only updates rows where Region != 'Franchise'.
-- Safe to run multiple times (idempotent).
-- =============================================================================

SET NOCOUNT ON;

PRINT '=== Setting Region = Franchise on all franchise venues ===';
PRINT '';

-- Preview
PRINT 'Franchise venues to be updated:';
SELECT VenueId, Name, Code, CountryCode, Region
FROM um.Venues
WHERE IsFranchise = 1
  AND (Region <> 'Franchise' OR Region IS NULL)
ORDER BY Name;

DECLARE @Count INT = (
    SELECT COUNT(*) FROM um.Venues
    WHERE IsFranchise = 1
      AND (Region <> 'Franchise' OR Region IS NULL)
);

IF @Count = 0
BEGIN
    PRINT 'Nothing to update. All franchise venues already have Region = Franchise.';
END
ELSE
BEGIN
    UPDATE um.Venues
    SET Region      = 'Franchise',
        CountryCode = COALESCE(CountryCode, 'NL'),
        UpdatedAt   = SYSUTCDATETIME()
    WHERE IsFranchise = 1
      AND (Region <> 'Franchise' OR Region IS NULL);

    PRINT CONCAT('Updated ', @Count, ' franchise venue(s) -> Region = Franchise, CountryCode = NL.');
END

PRINT '';
PRINT 'Final state:';
SELECT VenueId, Name, Code, CountryCode, Region, IsActive
FROM um.Venues
WHERE IsFranchise = 1
ORDER BY Name;

PRINT '';
PRINT '=== Done ===';
GO
