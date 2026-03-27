-- =============================================================================
-- Add indexes on SpendCloud staging tables for MERGE join performance
-- Run if staging tables already existed without these indexes.
-- Ref: https://techcommunity.microsoft.com/blog/azuresqlblog/optimize-azure-sql-database-bulk-upsert-scenarios/781075
-- =============================================================================

-- InvoicesStaging: index on MERGE join key (SourceSystem, SourceKey)
IF EXISTS (SELECT 1 FROM sys.tables WHERE name = 'InvoicesStaging' AND schema_id = SCHEMA_ID('spendcloud'))
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SC_InvoicesStaging_SourceSystem_SourceKey' AND object_id = OBJECT_ID('spendcloud.InvoicesStaging'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_SC_InvoicesStaging_SourceSystem_SourceKey
        ON spendcloud.InvoicesStaging (SourceSystem, SourceKey);
    PRINT 'Created index IX_SC_InvoicesStaging_SourceSystem_SourceKey.';
END
ELSE
    PRINT 'InvoicesStaging index already exists or table missing.';
GO

-- InvoiceLinesStaging: index on MERGE join key (SourceSystem, SourceKey)
IF EXISTS (SELECT 1 FROM sys.tables WHERE name = 'InvoiceLinesStaging' AND schema_id = SCHEMA_ID('spendcloud'))
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SC_InvoiceLinesStaging_SourceSystem_SourceKey' AND object_id = OBJECT_ID('spendcloud.InvoiceLinesStaging'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_SC_InvoiceLinesStaging_SourceSystem_SourceKey
        ON spendcloud.InvoiceLinesStaging (SourceSystem, SourceKey);
    PRINT 'Created index IX_SC_InvoiceLinesStaging_SourceSystem_SourceKey.';
END
ELSE
    PRINT 'InvoiceLinesStaging index already exists or table missing.';
GO
