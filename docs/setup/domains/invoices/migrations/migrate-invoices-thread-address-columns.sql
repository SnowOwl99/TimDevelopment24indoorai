-- Migration: Widen ToAddresses and CcAddresses to NVARCHAR(MAX)
-- Zoho threads can have very long recipient lists with display names.
-- NVARCHAR(2000) is insufficient for real-world data.

ALTER TABLE invoices.ThreadMessages ALTER COLUMN ToAddresses NVARCHAR(MAX) NULL;
GO

ALTER TABLE invoices.ThreadMessages ALTER COLUMN CcAddresses NVARCHAR(MAX) NULL;
GO

PRINT 'Migration complete: ThreadMessages ToAddresses/CcAddresses widened to NVARCHAR(MAX).';
