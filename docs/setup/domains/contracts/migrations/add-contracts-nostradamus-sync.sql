-- ============================================================================
-- Add Nostradamus sync support to workforce.Contracts
-- ============================================================================
-- Enables syncing from Nostradamus contracts endpoint (element=contracts).
-- Run after workforce.Contracts exists. Safe to run multiple times (IF NOT EXISTS).
--
-- IMPORTANT: Connect to the database that contains workforce.Contracts (e.g. 24Indoor),
-- then run the ENTIRE script (both batches). The GO separates column adds from the
-- UPDATE/constraint so the new columns exist when the second batch is parsed.
-- ============================================================================

PRINT 'Adding Nostradamus sync columns to workforce.Contracts...'

-- SourceSystem, SourceKey for upsert (same pattern as other workforce tables)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceSystem' AND object_id = OBJECT_ID('workforce.Contracts'))
BEGIN
    ALTER TABLE workforce.Contracts ADD SourceSystem NVARCHAR(50) NOT NULL DEFAULT 'nostradamus';
    PRINT '  Added column SourceSystem.';
END

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'SourceKey' AND object_id = OBJECT_ID('workforce.Contracts'))
BEGIN
    ALTER TABLE workforce.Contracts ADD SourceKey NVARCHAR(100) NOT NULL DEFAULT '';
    PRINT '  Added column SourceKey.';
END

-- Optional Nostradamus fields for analysis (contract_number, profile, cao, probation)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ContractNumber' AND object_id = OBJECT_ID('workforce.Contracts'))
BEGIN
    ALTER TABLE workforce.Contracts ADD ContractNumber NVARCHAR(50) NULL;
    PRINT '  Added column ContractNumber.';
END

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'Profile' AND object_id = OBJECT_ID('workforce.Contracts'))
BEGIN
    ALTER TABLE workforce.Contracts ADD Profile NVARCHAR(100) NULL;
    PRINT '  Added column Profile.';
END

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'Cao' AND object_id = OBJECT_ID('workforce.Contracts'))
BEGIN
    ALTER TABLE workforce.Contracts ADD Cao NVARCHAR(100) NULL;
    PRINT '  Added column Cao.';
END

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'ProbationEndDate' AND object_id = OBJECT_ID('workforce.Contracts'))
BEGIN
    ALTER TABLE workforce.Contracts ADD ProbationEndDate DATE NULL;
    PRINT '  Added column ProbationEndDate.';
END

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'LastSyncedAt' AND object_id = OBJECT_ID('workforce.Contracts'))
BEGIN
    ALTER TABLE workforce.Contracts ADD LastSyncedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();
    PRINT '  Added column LastSyncedAt.';
END

GO
-- Batch 2: run after columns exist (SQL Server parses whole batch, so UPDATE would fail in same batch as ADD)
-- Backfill SourceKey for existing rows so unique constraint can be added
UPDATE workforce.Contracts SET SourceKey = CAST(ContractId AS NVARCHAR(100)) WHERE SourceKey = '' OR SourceKey IS NULL;

-- Unique constraint for MERGE upsert (one row per Nostradamus contract id)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Contracts_SourceSystem_SourceKey' AND object_id = OBJECT_ID('workforce.Contracts'))
BEGIN
    ALTER TABLE workforce.Contracts ADD CONSTRAINT UQ_Contracts_SourceSystem_SourceKey UNIQUE (SourceSystem, SourceKey);
    PRINT '  Added unique constraint UQ_Contracts_SourceSystem_SourceKey.';
END

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Contracts_SourceKey' AND object_id = OBJECT_ID('workforce.Contracts'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_Contracts_SourceKey ON workforce.Contracts (SourceSystem, SourceKey);
    PRINT '  Created index IX_Contracts_SourceKey.';
END

PRINT 'Done. workforce.Contracts is ready for workforce.sync.contracts job.'
