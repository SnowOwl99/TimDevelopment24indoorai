-- Migration: Add BrandId FK to um.Venues for brand tagging
-- One brand per venue, ON DELETE SET NULL for safety

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('um.Venues') AND name = 'BrandId'
)
BEGIN
    ALTER TABLE um.Venues ADD BrandId UNIQUEIDENTIFIER NULL;
    ALTER TABLE um.Venues ADD CONSTRAINT FK_Venues_BrandId
        FOREIGN KEY (BrandId) REFERENCES brands.Brands(BrandId)
        ON DELETE SET NULL;
    PRINT 'Added BrandId column and FK to [um].[Venues].';
END
ELSE
BEGIN
    PRINT 'Column [BrandId] already exists on [um].[Venues].';
END
GO
