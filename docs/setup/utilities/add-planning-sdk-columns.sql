-- Add Nostradamus planning SDK fields to workforce.Planning
-- Run this before (or with) the planning sync worker that writes these columns.
-- Fields: planning_workplace_id, planning_workspace_name, planning_workspace_type, planning_labels, planning_remarks

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'WorkplaceId' AND object_id = OBJECT_ID('workforce.Planning'))
BEGIN
    ALTER TABLE workforce.Planning ADD WorkplaceId INT NULL;
    PRINT 'Added column WorkplaceId to workforce.Planning';
END
ELSE PRINT 'Column WorkplaceId already exists on workforce.Planning';

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'WorkplaceName' AND object_id = OBJECT_ID('workforce.Planning'))
BEGIN
    ALTER TABLE workforce.Planning ADD WorkplaceName NVARCHAR(255) NULL;
    PRINT 'Added column WorkplaceName to workforce.Planning';
END
ELSE PRINT 'Column WorkplaceName already exists on workforce.Planning';

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'WorkplaceType' AND object_id = OBJECT_ID('workforce.Planning'))
BEGIN
    ALTER TABLE workforce.Planning ADD WorkplaceType INT NULL;
    PRINT 'Added column WorkplaceType to workforce.Planning';
END
ELSE PRINT 'Column WorkplaceType already exists on workforce.Planning';

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'Labels' AND object_id = OBJECT_ID('workforce.Planning'))
BEGIN
    ALTER TABLE workforce.Planning ADD Labels NVARCHAR(255) NULL;
    PRINT 'Added column Labels to workforce.Planning';
END
ELSE PRINT 'Column Labels already exists on workforce.Planning';

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'Remarks' AND object_id = OBJECT_ID('workforce.Planning'))
BEGIN
    ALTER TABLE workforce.Planning ADD Remarks NVARCHAR(255) NULL;
    PRINT 'Added column Remarks to workforce.Planning';
END
ELSE PRINT 'Column Remarks already exists on workforce.Planning';

PRINT 'Planning SDK columns migration finished.';
