-- Migration: Create email schema for the mailing manager
-- Supports: templates, mailing rules, send log, and scheduled email evaluation

-- Step 0: Create schema
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'email')
BEGIN
    EXEC('CREATE SCHEMA email');
    PRINT 'Schema [email] created.';
END
GO

-- Step 1: Templates — reusable HTML email templates with variable placeholders
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Templates' AND schema_id = SCHEMA_ID('email'))
BEGIN
    CREATE TABLE email.Templates (
        TemplateId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        Slug NVARCHAR(100) NOT NULL,
        DisplayName NVARCHAR(200) NOT NULL,
        Description NVARCHAR(500) NULL,
        Category NVARCHAR(20) NOT NULL DEFAULT 'system',
        FromAddress NVARCHAR(200) NOT NULL DEFAULT 'no-reply@24indoor.com',
        SubjectTemplate NVARCHAR(500) NOT NULL,
        BodyHtml NVARCHAR(MAX) NOT NULL,
        VariablesSchema NVARCHAR(MAX) NULL,
        IsActive BIT NOT NULL DEFAULT 1,
        Version INT NOT NULL DEFAULT 1,
        Locale NVARCHAR(5) NOT NULL DEFAULT 'nl',
        CreatedBy NVARCHAR(200) NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT UQ_Templates_Slug_Locale UNIQUE (Slug, Locale),
        CONSTRAINT CK_Templates_Category CHECK (Category IN ('hr', 'finance', 'ops', 'system')),
        CONSTRAINT CK_Templates_Locale CHECK (Locale IN ('nl', 'en', 'de'))
    );

    CREATE NONCLUSTERED INDEX IX_Templates_Slug ON email.Templates (Slug);
    CREATE NONCLUSTERED INDEX IX_Templates_Category ON email.Templates (Category);
    CREATE NONCLUSTERED INDEX IX_Templates_IsActive ON email.Templates (IsActive) WHERE IsActive = 1;

    PRINT 'Table [email].[Templates] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [email].[Templates] already exists.';
END
GO

-- Step 2: TemplateVersions — audit trail for template edits
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'TemplateVersions' AND schema_id = SCHEMA_ID('email'))
BEGIN
    CREATE TABLE email.TemplateVersions (
        TemplateVersionId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        TemplateId UNIQUEIDENTIFIER NOT NULL,
        Version INT NOT NULL,
        SubjectTemplate NVARCHAR(500) NOT NULL,
        BodyHtml NVARCHAR(MAX) NOT NULL,
        VariablesSchema NVARCHAR(MAX) NULL,
        CreatedBy NVARCHAR(200) NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_TemplateVersions_TemplateId
            FOREIGN KEY (TemplateId) REFERENCES email.Templates(TemplateId) ON DELETE CASCADE,
        CONSTRAINT UQ_TemplateVersions_Template_Version UNIQUE (TemplateId, Version)
    );

    CREATE NONCLUSTERED INDEX IX_TemplateVersions_TemplateId ON email.TemplateVersions (TemplateId);

    PRINT 'Table [email].[TemplateVersions] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [email].[TemplateVersions] already exists.';
END
GO

-- Step 3: MailingRules — rule-based email sending with event and scheduled triggers
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'MailingRules' AND schema_id = SCHEMA_ID('email'))
BEGIN
    CREATE TABLE email.MailingRules (
        MailingRuleId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        RuleName NVARCHAR(200) NOT NULL,
        Description NVARCHAR(500) NULL,
        IsActive BIT NOT NULL DEFAULT 1,
        TemplateId UNIQUEIDENTIFIER NULL,
        InlineSubject NVARCHAR(500) NULL,
        InlineBodyHtml NVARCHAR(MAX) NULL,
        FromAddress NVARCHAR(200) NULL,
        RecipientsConfig NVARCHAR(MAX) NOT NULL,
        CcRecipientsConfig NVARCHAR(MAX) NULL,
        TriggerType NVARCHAR(20) NOT NULL,
        EventType NVARCHAR(100) NULL,
        EventFilters NVARCHAR(MAX) NULL,
        ScheduleConfig NVARCHAR(MAX) NULL,
        NextRunAt DATETIME2 NULL,
        LastRunAt DATETIME2 NULL,
        Scope NVARCHAR(20) NOT NULL DEFAULT 'all',
        CreatedBy NVARCHAR(200) NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_MailingRules_TemplateId
            FOREIGN KEY (TemplateId) REFERENCES email.Templates(TemplateId),
        CONSTRAINT CK_MailingRules_TriggerType CHECK (TriggerType IN ('event', 'scheduled')),
        CONSTRAINT CK_MailingRules_Scope CHECK (Scope IN ('all', 'by-venue', 'by-brand'))
    );

    CREATE NONCLUSTERED INDEX IX_MailingRules_TriggerType ON email.MailingRules (TriggerType);
    CREATE NONCLUSTERED INDEX IX_MailingRules_EventType ON email.MailingRules (EventType) WHERE EventType IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_MailingRules_IsActive ON email.MailingRules (IsActive) WHERE IsActive = 1;
    CREATE NONCLUSTERED INDEX IX_MailingRules_NextRunAt
        ON email.MailingRules (NextRunAt) WHERE TriggerType = 'scheduled' AND IsActive = 1;

    PRINT 'Table [email].[MailingRules] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [email].[MailingRules] already exists.';
END
GO

-- Step 4: SendLog — audit trail of all sent emails
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'SendLog' AND schema_id = SCHEMA_ID('email'))
BEGIN
    CREATE TABLE email.SendLog (
        SendLogId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        MailingRuleId UNIQUEIDENTIFIER NULL,
        TemplateId UNIQUEIDENTIFIER NULL,
        TemplateVersion INT NULL,
        FromAddress NVARCHAR(200) NOT NULL,
        ToAddresses NVARCHAR(MAX) NOT NULL,
        CcAddresses NVARCHAR(MAX) NULL,
        SubjectRendered NVARCHAR(500) NOT NULL,
        BodyHtmlRendered NVARCHAR(MAX) NULL,
        Status NVARCHAR(20) NOT NULL DEFAULT 'queued',
        GraphMessageId NVARCHAR(200) NULL,
        ErrorMessage NVARCHAR(2000) NULL,
        ContextType NVARCHAR(50) NULL,
        ContextId NVARCHAR(100) NULL,
        EventType NVARCHAR(100) NULL,
        QueuedAt DATETIME2 NULL,
        SentAt DATETIME2 NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_SendLog_MailingRuleId
            FOREIGN KEY (MailingRuleId) REFERENCES email.MailingRules(MailingRuleId),
        CONSTRAINT FK_SendLog_TemplateId
            FOREIGN KEY (TemplateId) REFERENCES email.Templates(TemplateId),
        CONSTRAINT CK_SendLog_Status CHECK (Status IN ('queued', 'sent', 'failed', 'bounced'))
    );

    CREATE NONCLUSTERED INDEX IX_SendLog_MailingRuleId ON email.SendLog (MailingRuleId) WHERE MailingRuleId IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_SendLog_TemplateId ON email.SendLog (TemplateId) WHERE TemplateId IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_SendLog_Status ON email.SendLog (Status);
    CREATE NONCLUSTERED INDEX IX_SendLog_ContextType_ContextId
        ON email.SendLog (ContextType, ContextId) WHERE ContextType IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_SendLog_CreatedAt ON email.SendLog (CreatedAt DESC);

    PRINT 'Table [email].[SendLog] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [email].[SendLog] already exists.';
END
GO
