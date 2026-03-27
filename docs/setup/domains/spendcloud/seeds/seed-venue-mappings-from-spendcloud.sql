-- =============================================================================
-- Seed Venue Mappings from SpendCloud Administrations
-- =============================================================================
-- Creates um.Venues and um.VenueMappings for each spendcloud.Administration
-- that does not yet have a mapping with SourceSystem = 'spendcloud'.
-- Run after spendcloud.Administrations is populated (run spendcloud sync jobs).
-- Idempotent: safe to run multiple times.
-- =============================================================================

SET NOCOUNT ON;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Administrations' AND schema_id = SCHEMA_ID('spendcloud'))
BEGIN
    PRINT 'Table [spendcloud].[Administrations] not found. Run create-spendcloud-schema.sql and sync spendcloud.sync.administrations first.';
    RETURN;
END

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'VenueMappings' AND schema_id = SCHEMA_ID('um'))
BEGIN
    PRINT 'Table [um].[VenueMappings] not found. Run create-venue-management-schema.sql first.';
    RETURN;
END

PRINT 'Seeding venue mappings from spendcloud.Administrations (only administrations without an existing spendcloud mapping)...';

DECLARE @AdminId UNIQUEIDENTIFIER;
DECLARE @AdminName NVARCHAR(300);
DECLARE @AdminNumber NVARCHAR(20);
DECLARE @AdminExportNumber NVARCHAR(50);
DECLARE @VenueId UNIQUEIDENTIFIER;
DECLARE @VenueName NVARCHAR(200);
DECLARE @SourceVenueId NVARCHAR(200);
DECLARE @Inserted INT = 0;

DECLARE admin_cursor CURSOR LOCAL FAST_FORWARD FOR
    SELECT
        a.AdministrationId,
        a.Name,
        a.Number,
        a.ExportNumber
    FROM spendcloud.Administrations a
    WHERE a.Active = 1
      AND NOT EXISTS (
          SELECT 1 FROM um.VenueMappings m
          WHERE m.SourceSystem = 'spendcloud'
            AND m.SourceVenueId = CAST(a.AdministrationId AS NVARCHAR(36))
      );

OPEN admin_cursor;

FETCH NEXT FROM admin_cursor INTO @AdminId, @AdminName, @AdminNumber, @AdminExportNumber;

WHILE @@FETCH_STATUS = 0
BEGIN
    SET @SourceVenueId = CAST(@AdminId AS NVARCHAR(36));
    -- Venue name must be unique (UQ_Venues_Name). Prefix to avoid collision; add number if needed for uniqueness.
    SET @VenueName = N'SpendCloud: ' + ISNULL(NULLIF(LTRIM(RTRIM(@AdminName)), N''), N'Administration');
    IF EXISTS (SELECT 1 FROM um.Venues WHERE Name = @VenueName)
        SET @VenueName = @VenueName + N' (' + ISNULL(@AdminNumber, CAST(@AdminId AS NVARCHAR(36))) + N')';

    SET @VenueId = NEWID();
    INSERT INTO um.Venues (VenueId, Name, Code, CountryCode, Region, IsActive, Description)
    VALUES (
        @VenueId,
        @VenueName,
        ISNULL(@AdminNumber, @SourceVenueId),
        N'NL',
        N'spendcloud',
        1,
        N'Auto-seeded from SpendCloud administration'
    );

    INSERT INTO um.VenueMappings (VenueId, SourceSystem, SourceVenueId, SourceVenueName, IsPrimary)
    VALUES (@VenueId, N'spendcloud', @SourceVenueId, @AdminName, 1);

    SET @Inserted = @Inserted + 1;
    PRINT '  Created venue and mapping: ' + @VenueName + ' -> ' + @SourceVenueId;

    FETCH NEXT FROM admin_cursor INTO @AdminId, @AdminName, @AdminNumber, @AdminExportNumber;
END

CLOSE admin_cursor;
DEALLOCATE admin_cursor;

PRINT '';
PRINT 'Done. Inserted ' + CAST(@Inserted AS NVARCHAR(10)) + ' venue(s) and mapping(s).';
GO
