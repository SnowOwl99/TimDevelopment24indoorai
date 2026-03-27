-- v9: Add ExactStatus to invoices.Reminders for Exact Online reconciliation.
-- ExactStatus: NULL = not checked / no Exact mapping; received = at least one line found in Exact, not all paid; paid = all relevant lines found and paid.
-- Run this migration before deploying L4a/L5d code that writes ExactStatus.
-- Column and constraint are in separate batches so SQL Server sees the new column when compiling the CHECK.

IF COL_LENGTH('invoices.Reminders', 'ExactStatus') IS NULL
BEGIN
    ALTER TABLE invoices.Reminders
    ADD ExactStatus NVARCHAR(32) NULL;
    PRINT 'Added invoices.Reminders.ExactStatus column.';
END
ELSE
BEGIN
    PRINT 'Column invoices.Reminders.ExactStatus already exists.';
END
GO

IF COL_LENGTH('invoices.Reminders', 'ExactStatus') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Reminders_ExactStatus' AND parent_object_id = OBJECT_ID('invoices.Reminders'))
BEGIN
    ALTER TABLE invoices.Reminders
    ADD CONSTRAINT CK_Reminders_ExactStatus
    CHECK (ExactStatus IS NULL OR ExactStatus IN ('received', 'paid'));
    PRINT 'Added CK_Reminders_ExactStatus constraint.';
END
GO

PRINT 'Invoice Router schema migration v9 complete: ExactStatus on Reminders.';
