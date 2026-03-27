-- Migration: Create facilities schema and MatrixRules table
-- Base layer for facilities ticketing: Category -> SubCategory -> Requirement -> Answer -> Outcome.
-- No VenueId; venue will be used when ticketing is implemented.
-- Prerequisite: um schema and um.Users must exist (create identity/RBAC schemas first if needed).

-- Step 1: Create facilities schema
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'facilities')
BEGIN
    EXEC('CREATE SCHEMA facilities');
    PRINT 'Schema [facilities] created.';
END
ELSE
BEGIN
    PRINT 'Schema [facilities] already exists.';
END
GO

-- Step 2: Create MatrixRules table
IF NOT EXISTS (
    SELECT 1
    FROM sys.tables t
    INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
    WHERE t.name = 'MatrixRules' AND s.name = 'facilities'
)
BEGIN
    CREATE TABLE facilities.MatrixRules (
        MatrixRuleId       UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),

        -- Flow path (Category -> SubCategory -> Requirement -> Answer)
        CategoryKey        NVARCHAR(100) NOT NULL,
        CategoryLabel      NVARCHAR(200) NOT NULL,
        SubCategoryKey     NVARCHAR(100) NOT NULL,
        SubCategoryLabel   NVARCHAR(200) NOT NULL,
        RequirementKey     NVARCHAR(100) NOT NULL,
        RequirementQuestion NVARCHAR(500) NOT NULL,
        AnswerKey          NVARCHAR(100) NOT NULL,
        AnswerLabel        NVARCHAR(300) NOT NULL,

        -- Outcome (Uitkomst)
        PopUpTip           NVARCHAR(1000) NULL,
        ImpactLevel        NVARCHAR(32) NOT NULL,
        ResolverType       NVARCHAR(32) NOT NULL,
        Supplier           NVARCHAR(200) NULL,
        MaterialsInStock   BIT NOT NULL DEFAULT 0,
        MaterialLeadTime   NVARCHAR(100) NULL,

        -- Lifecycle
        IsActive           BIT NOT NULL DEFAULT 1,
        SortOrder          INT NOT NULL DEFAULT 0,
        VersionNo          INT NOT NULL DEFAULT 1,
        ValidFrom          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        ValidTo            DATETIME2 NULL,

        -- Audit
        CreatedAt          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedByUserId   UNIQUEIDENTIFIER NULL,
        UpdatedByUserId   UNIQUEIDENTIFIER NULL,

        CONSTRAINT PK_facilities_MatrixRules PRIMARY KEY CLUSTERED (MatrixRuleId),

        CONSTRAINT FK_facilities_MatrixRules_CreatedBy
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_facilities_MatrixRules_UpdatedBy
            FOREIGN KEY (UpdatedByUserId) REFERENCES um.Users(UserId),

        CONSTRAINT CK_facilities_MatrixRules_Impact
            CHECK (ImpactLevel IN ('laag','midden','hoog','critical')),
        CONSTRAINT CK_facilities_MatrixRules_Resolver
            CHECK (ResolverType IN ('intern_td','extern_expert')),
        CONSTRAINT CK_facilities_MatrixRules_LeadTime
            CHECK (
                (MaterialsInStock = 1 AND MaterialLeadTime IS NULL)
                OR (MaterialsInStock = 0)
            ),
        CONSTRAINT CK_facilities_MatrixRules_ValidRange
            CHECK (ValidTo IS NULL OR ValidTo > ValidFrom)
    );

    CREATE UNIQUE NONCLUSTERED INDEX UQ_facilities_MatrixRules_PathVersion
        ON facilities.MatrixRules (
            CategoryKey, SubCategoryKey, RequirementKey, AnswerKey, VersionNo
        );

    CREATE NONCLUSTERED INDEX IX_facilities_MatrixRules_Lookup
        ON facilities.MatrixRules (
            IsActive, CategoryKey, SubCategoryKey, RequirementKey, SortOrder
        );

    PRINT 'Table [facilities].[MatrixRules] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [facilities].[MatrixRules] already exists; skipping.';
END
GO
