-- Migration: Add 'discovered' and 'uploaded' statuses for checkpointed pipeline
-- Safe to run multiple times (idempotent).
--
-- Background:
--   The invoice pipeline now uses short-lived committed transactions per stage.
--   Attachment rows are created BEFORE blob upload (status='discovered') and
--   updated to 'uploaded' after successful upload. Tickets start as 'discovered'
--   and transition to 'ingested' once children are committed.

-- ─── Tickets: add 'discovered' ──────────────────────────────────────────────────

IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_invoices_Tickets_ProcessingStatus'
      AND parent_object_id = OBJECT_ID('invoices.Tickets')
)
BEGIN
    ALTER TABLE invoices.Tickets
        DROP CONSTRAINT CK_invoices_Tickets_ProcessingStatus;
END
GO

ALTER TABLE invoices.Tickets
    ADD CONSTRAINT CK_invoices_Tickets_ProcessingStatus
    CHECK (ProcessingStatus IN (
        'discovered', 'ingested', 'extracted', 'classified', 'routed', 'closed', 'skipped', 'failed'
    ));
GO

-- ─── Attachments: add 'discovered' and 'uploaded' ──────────────────────────────

IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_invoices_Attachments_ProcessingStatus'
      AND parent_object_id = OBJECT_ID('invoices.Attachments')
)
BEGIN
    ALTER TABLE invoices.Attachments
        DROP CONSTRAINT CK_invoices_Attachments_ProcessingStatus;
END
GO

ALTER TABLE invoices.Attachments
    ADD CONSTRAINT CK_invoices_Attachments_ProcessingStatus
    CHECK (ProcessingStatus IN (
        'discovered', 'ingested', 'uploaded', 'extracted', 'classified', 'resolved', 'failed'
    ));
GO

PRINT 'Migration complete: invoices checkpoint statuses (discovered, uploaded) added.';
