-- Migration: Add email builder columns to email.Templates and email.TemplateVersions
-- Adds BodyJson, BrandPackId, and email.SavedSections table

-- Step 1: BodyJson on Templates
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('email.Templates') AND name = 'BodyJson'
)
BEGIN
    ALTER TABLE email.Templates ADD BodyJson NVARCHAR(MAX) NULL;
    PRINT 'Added BodyJson to [email].[Templates].';
END
ELSE
    PRINT 'Column [BodyJson] already exists on [email].[Templates].';
GO

-- Step 2: BodyJson on TemplateVersions
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('email.TemplateVersions') AND name = 'BodyJson'
)
BEGIN
    ALTER TABLE email.TemplateVersions ADD BodyJson NVARCHAR(MAX) NULL;
    PRINT 'Added BodyJson to [email].[TemplateVersions].';
END
ELSE
    PRINT 'Column [BodyJson] already exists on [email].[TemplateVersions].';
GO

-- Step 3: BrandPackId FK on Templates (pins template to a specific brand pack version)
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('email.Templates') AND name = 'BrandPackId'
)
BEGIN
    ALTER TABLE email.Templates ADD BrandPackId UNIQUEIDENTIFIER NULL;
    ALTER TABLE email.Templates ADD CONSTRAINT FK_Templates_BrandPackId
        FOREIGN KEY (BrandPackId) REFERENCES brands.BrandPacks(BrandPackId)
        ON DELETE SET NULL;
    PRINT 'Added BrandPackId FK to [email].[Templates].';
END
ELSE
    PRINT 'Column [BrandPackId] already exists on [email].[Templates].';
GO

-- Step 4: SavedSections table for reusable email builder sections
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'SavedSections' AND schema_id = SCHEMA_ID('email'))
BEGIN
    CREATE TABLE email.SavedSections (
        SectionId    UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        Name         NVARCHAR(200)    NOT NULL,
        Description  NVARCHAR(500)    NULL,
        Category     NVARCHAR(50)     NULL,
        BodyJson     NVARCHAR(MAX)    NOT NULL,
        BrandId      UNIQUEIDENTIFIER NULL REFERENCES brands.Brands(BrandId),
        ThumbnailUrl NVARCHAR(500)    NULL,
        CreatedBy    NVARCHAR(200)    NULL,
        CreatedAt    DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt    DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME()
    );
    PRINT 'Table [email].[SavedSections] created successfully.';
END
ELSE
    PRINT 'Table [email].[SavedSections] already exists.';
GO
