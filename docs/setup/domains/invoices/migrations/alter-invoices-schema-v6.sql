-- v6: Add IsInline column to Attachments + 'skipped' to ProcessingStatus
-- Allows the pipeline to detect and skip inline email images (logos, icons,
-- tracking pixels) so they don't block ticket rollup and auto-close.

-- 1. Add IsInline column
IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'invoices'
      AND TABLE_NAME   = 'Attachments'
      AND COLUMN_NAME  = 'IsInline'
)
BEGIN
    ALTER TABLE invoices.Attachments
        ADD IsInline BIT NOT NULL CONSTRAINT DF_invoices_Attachments_IsInline DEFAULT 0;
END;
GO

-- 2. Widen Attachments ProcessingStatus to include 'discovered' and 'skipped'
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_invoices_Attachments_ProcessingStatus')
    ALTER TABLE invoices.Attachments DROP CONSTRAINT CK_invoices_Attachments_ProcessingStatus;
GO

ALTER TABLE invoices.Attachments
    ADD CONSTRAINT CK_invoices_Attachments_ProcessingStatus
    CHECK (ProcessingStatus IN (
        'discovered','ingested','uploaded','extracted',
        'classified','resolved','failed','skipped'
    ));
GO

PRINT 'Invoice Router schema migration v6 complete: IsInline column + skipped status.';
