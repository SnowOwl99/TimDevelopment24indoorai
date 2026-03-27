-- Migration: Add Latitude and Longitude columns to um.Venues for geocoded coordinates
-- Populated by the venues.geocode worker job (L5d) via OpenCage geocoding (L4b).
-- Once set, coordinates are reused on every map render — no repeated API calls.

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('um.Venues') AND name = 'Latitude'
)
BEGIN
    ALTER TABLE um.Venues ADD Latitude FLOAT NULL;
    PRINT 'Added Latitude column to [um].[Venues].';
END
ELSE
BEGIN
    PRINT 'Column [Latitude] already exists on [um].[Venues].';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('um.Venues') AND name = 'Longitude'
)
BEGIN
    ALTER TABLE um.Venues ADD Longitude FLOAT NULL;
    PRINT 'Added Longitude column to [um].[Venues].';
END
ELSE
BEGIN
    PRINT 'Column [Longitude] already exists on [um].[Venues].';
END
GO
