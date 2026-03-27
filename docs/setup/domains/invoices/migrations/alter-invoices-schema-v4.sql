-- v4: Add ZohoDownloadHref to Attachments
-- The standard Zoho EU /attachments/{id}/content endpoint often returns 404.
-- Persisting the direct download href from attachment metadata allows reliable downloads.

IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'invoices'
      AND TABLE_NAME   = 'Attachments'
      AND COLUMN_NAME  = 'ZohoDownloadHref'
)
BEGIN
    ALTER TABLE invoices.Attachments
        ADD ZohoDownloadHref NVARCHAR(2000) NULL;
END;
GO
