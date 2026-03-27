-- Migration: Create brands schema for brand pack management
-- Supports: brands, versioned brand packs (tokens, presets, config), file-based assets

-- Step 0: Create schema
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'brands')
BEGIN
    EXEC('CREATE SCHEMA brands');
    PRINT 'Schema [brands] created.';
END
GO

-- Step 1: Brands — lightweight brand identity
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Brands' AND schema_id = SCHEMA_ID('brands'))
BEGIN
    CREATE TABLE brands.Brands (
        BrandId     UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        Name        NVARCHAR(100)    NOT NULL,
        Slug        NVARCHAR(50)     NOT NULL UNIQUE,
        IsActive    BIT              NOT NULL DEFAULT 1,
        CreatedAt   DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt   DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE NONCLUSTERED INDEX IX_Brands_Slug ON brands.Brands (Slug);
    PRINT 'Table [brands].[Brands] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [brands].[Brands] already exists.';
END
GO

-- Step 2: BrandPacks — versioned design tokens, component presets, config
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'BrandPacks' AND schema_id = SCHEMA_ID('brands'))
BEGIN
    CREATE TABLE brands.BrandPacks (
        BrandPackId          UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        BrandId              UNIQUEIDENTIFIER NOT NULL REFERENCES brands.Brands(BrandId),
        Version              INT              NOT NULL DEFAULT 1,
        Status               NVARCHAR(20)     NOT NULL DEFAULT 'draft'
            CHECK (Status IN ('draft', 'published', 'archived')),
        TokensJson           NVARCHAR(MAX)    NOT NULL,
        ComponentPresetsJson NVARCHAR(MAX)    NULL,
        ConfigJson           NVARCHAR(MAX)    NULL,
        PublishedAt          DATETIME2        NULL,
        PublishedBy          NVARCHAR(200)    NULL,
        CreatedAt            DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedBy            NVARCHAR(200)    NULL,
        CONSTRAINT UQ_BrandPacks_BrandVersion UNIQUE (BrandId, Version)
    );
    CREATE NONCLUSTERED INDEX IX_BrandPacks_BrandId_Status ON brands.BrandPacks (BrandId, Status);
    PRINT 'Table [brands].[BrandPacks] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [brands].[BrandPacks] already exists.';
END
GO

-- Step 3: BrandAssets — file-based brand assets with enhanced metadata
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'BrandAssets' AND schema_id = SCHEMA_ID('brands'))
BEGIN
    CREATE TABLE brands.BrandAssets (
        AssetId        UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        BrandId        UNIQUEIDENTIFIER NOT NULL REFERENCES brands.Brands(BrandId),
        AssetType      NVARCHAR(20)     NOT NULL
            CHECK (AssetType IN ('logo', 'icon', 'banner', 'image', 'font',
                                 'poster', 'video', 'graphic_element')),
        Category       NVARCHAR(50)     NULL,
        Name           NVARCHAR(200)    NOT NULL,
        Description    NVARCHAR(500)    NULL,
        BlobPath       NVARCHAR(500)    NOT NULL,
        ContentType    NVARCHAR(100)    NOT NULL,
        SizeBytes      BIGINT           NULL,
        Width          INT              NULL,
        Height         INT              NULL,
        AltText        NVARCHAR(500)    NULL,
        Variant        NVARCHAR(50)     NULL,
        Locale         NVARCHAR(5)      NULL,
        ApprovalStatus NVARCHAR(20)     NOT NULL DEFAULT 'approved'
            CHECK (ApprovalStatus IN ('draft', 'approved', 'archived')),
        OpsTags        NVARCHAR(MAX)    NULL,
        SocialTags     NVARCHAR(MAX)    NULL,
        CreatedBy      NVARCHAR(200)    NULL,
        CreatedAt      DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE NONCLUSTERED INDEX IX_BrandAssets_BrandId ON brands.BrandAssets (BrandId);
    CREATE NONCLUSTERED INDEX IX_BrandAssets_AssetType ON brands.BrandAssets (AssetType);
    CREATE NONCLUSTERED INDEX IX_BrandAssets_ApprovalStatus ON brands.BrandAssets (ApprovalStatus);
    PRINT 'Table [brands].[BrandAssets] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [brands].[BrandAssets] already exists.';
END
GO
