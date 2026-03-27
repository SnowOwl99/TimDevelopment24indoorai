-- Invoice Router schema migration v2
-- Adds columns that were added to the schema definition after initial table creation.
-- Safe to run multiple times (idempotent IF COL_LENGTH guards).

-- ─── ThreadMessages ──────────────────────────────────────────────────────────

IF COL_LENGTH('invoices.ThreadMessages', 'Subject') IS NULL
    ALTER TABLE invoices.ThreadMessages ADD Subject NVARCHAR(1000) NULL;
GO

IF COL_LENGTH('invoices.ThreadMessages', 'ToAddresses') IS NULL
    ALTER TABLE invoices.ThreadMessages ADD ToAddresses NVARCHAR(2000) NULL;
GO

IF COL_LENGTH('invoices.ThreadMessages', 'CcAddresses') IS NULL
    ALTER TABLE invoices.ThreadMessages ADD CcAddresses NVARCHAR(2000) NULL;
GO

IF COL_LENGTH('invoices.ThreadMessages', 'ContentHtml') IS NULL
    ALTER TABLE invoices.ThreadMessages ADD ContentHtml NVARCHAR(MAX) NULL;
GO

IF COL_LENGTH('invoices.ThreadMessages', 'SentAt') IS NULL
    ALTER TABLE invoices.ThreadMessages ADD SentAt DATETIME2(7) NULL;
GO

IF COL_LENGTH('invoices.ThreadMessages', 'HasAttachments') IS NULL
    ALTER TABLE invoices.ThreadMessages ADD HasAttachments BIT NOT NULL CONSTRAINT DF_invoices_ThreadMessages_HasAttachments DEFAULT 0;
GO

-- ─── Attachments ─────────────────────────────────────────────────────────────

IF COL_LENGTH('invoices.Attachments', 'ThreadMessageId') IS NULL
    ALTER TABLE invoices.Attachments ADD ThreadMessageId UNIQUEIDENTIFIER NULL;
GO

IF COL_LENGTH('invoices.Attachments', 'FailureReasonCode') IS NULL
    ALTER TABLE invoices.Attachments ADD FailureReasonCode NVARCHAR(100) NULL;
GO

IF COL_LENGTH('invoices.Attachments', 'RetryEligible') IS NULL
    ALTER TABLE invoices.Attachments ADD RetryEligible BIT NOT NULL CONSTRAINT DF_invoices_Attachments_RetryEligible DEFAULT 1;
GO

IF COL_LENGTH('invoices.Attachments', 'LastProcessedAtUtc') IS NULL
    ALTER TABLE invoices.Attachments ADD LastProcessedAtUtc DATETIME2(7) NULL;
GO

-- FK for ThreadMessageId (only if column was just added and FK doesn't exist)
IF COL_LENGTH('invoices.Attachments', 'ThreadMessageId') IS NOT NULL
   AND NOT EXISTS (
       SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_invoices_Attachments_ThreadMessage'
   )
    ALTER TABLE invoices.Attachments
        ADD CONSTRAINT FK_invoices_Attachments_ThreadMessage
        FOREIGN KEY (ThreadMessageId) REFERENCES invoices.ThreadMessages(MessageId);
GO

-- ─── Analyses ────────────────────────────────────────────────────────────────

IF COL_LENGTH('invoices.Analyses', 'DiExtractedText') IS NULL
    ALTER TABLE invoices.Analyses ADD DiExtractedText NVARCHAR(MAX) NULL;
GO

IF COL_LENGTH('invoices.Analyses', 'ClassifierInputText') IS NULL
    ALTER TABLE invoices.Analyses ADD ClassifierInputText NVARCHAR(MAX) NULL;
GO

-- ─── RoutingDecisions ────────────────────────────────────────────────────────

IF COL_LENGTH('invoices.RoutingDecisions', 'Classification') IS NULL
    ALTER TABLE invoices.RoutingDecisions ADD Classification NVARCHAR(64) NULL;
GO

IF COL_LENGTH('invoices.RoutingDecisions', 'ForwardedTo') IS NULL
    ALTER TABLE invoices.RoutingDecisions ADD ForwardedTo NVARCHAR(300) NULL;
GO

-- ─── EntityRoutingConfig ─────────────────────────────────────────────────────

IF COL_LENGTH('invoices.EntityRoutingConfig', 'Patterns') IS NULL
    ALTER TABLE invoices.EntityRoutingConfig ADD Patterns NVARCHAR(MAX) NULL;
GO

PRINT 'Invoice Router schema migration v2 complete.';
