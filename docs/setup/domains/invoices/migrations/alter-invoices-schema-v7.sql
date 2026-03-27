-- v7: Add VatNumber, CocNumber, Address columns to EntityRoutingConfig
-- Enriches entity routing with structured identifiers for stronger matching.

-- 1. Add VatNumber column
IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'invoices'
      AND TABLE_NAME   = 'EntityRoutingConfig'
      AND COLUMN_NAME  = 'VatNumber'
)
BEGIN
    ALTER TABLE invoices.EntityRoutingConfig
        ADD VatNumber NVARCHAR(50) NULL;
END;
GO

-- 2. Add CocNumber column (Chamber of Commerce / KvK)
IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'invoices'
      AND TABLE_NAME   = 'EntityRoutingConfig'
      AND COLUMN_NAME  = 'CocNumber'
)
BEGIN
    ALTER TABLE invoices.EntityRoutingConfig
        ADD CocNumber NVARCHAR(50) NULL;
END;
GO

-- 3. Add Address column
IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'invoices'
      AND TABLE_NAME   = 'EntityRoutingConfig'
      AND COLUMN_NAME  = 'Address'
)
BEGIN
    ALTER TABLE invoices.EntityRoutingConfig
        ADD Address NVARCHAR(500) NULL;
END;
GO

PRINT 'Invoice Router schema migration v7 complete: VatNumber, CocNumber, Address on EntityRoutingConfig.';
