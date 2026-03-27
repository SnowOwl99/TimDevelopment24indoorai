-- Migration: Expand AssetType CHECK constraint on brands.BrandAssets
-- Adds: image_bank, colour_palette, social_media, event

IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_BrandAssets_AssetType'
      AND parent_object_id = OBJECT_ID('brands.BrandAssets')
)
BEGIN
    ALTER TABLE brands.BrandAssets DROP CONSTRAINT CK_BrandAssets_AssetType;
    PRINT 'Dropped old CK_BrandAssets_AssetType constraint.';
END
GO

ALTER TABLE brands.BrandAssets ADD CONSTRAINT CK_BrandAssets_AssetType
    CHECK (AssetType IN (
        'logo', 'icon', 'banner', 'image', 'font', 'poster', 'video',
        'graphic_element', 'image_bank', 'colour_palette', 'social_media', 'event'
    ));
PRINT 'Added updated CK_BrandAssets_AssetType constraint with new asset types.';
GO
