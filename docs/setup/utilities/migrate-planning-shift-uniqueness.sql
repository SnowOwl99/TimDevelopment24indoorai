-- Migrate Planning uniqueness to shift-level key:
-- duplicate only when EmployeeId + OfficeId + Date + StartTime + EndTime are equal.
-- Also adds supportive non-unique indexes to PlanningStaging for merge/dedupe performance.

-- 1) Drop legacy day-level uniqueness that blocks multiple shifts per day
IF EXISTS (
    SELECT 1
    FROM sys.key_constraints
    WHERE type = 'UQ'
      AND name = 'UQ_Planning_EmployeeId_OfficeId_Date'
      AND parent_object_id = OBJECT_ID('workforce.Planning')
)
BEGIN
    ALTER TABLE workforce.Planning DROP CONSTRAINT UQ_Planning_EmployeeId_OfficeId_Date;
    PRINT 'Dropped legacy constraint UQ_Planning_EmployeeId_OfficeId_Date';
END
ELSE
BEGIN
    PRINT 'Legacy constraint UQ_Planning_EmployeeId_OfficeId_Date not found (already migrated).';
END;

-- 2) Add shift-level uniqueness on Planning
IF NOT EXISTS (
    SELECT 1
    FROM sys.key_constraints
    WHERE type = 'UQ'
      AND name = 'UQ_Planning_EmployeeId_OfficeId_Date_StartTime_EndTime'
      AND parent_object_id = OBJECT_ID('workforce.Planning')
)
BEGIN
    ALTER TABLE workforce.Planning
        ADD CONSTRAINT UQ_Planning_EmployeeId_OfficeId_Date_StartTime_EndTime
        UNIQUE (EmployeeId, OfficeId, Date, StartTime, EndTime);
    PRINT 'Added UQ_Planning_EmployeeId_OfficeId_Date_StartTime_EndTime';
END
ELSE
BEGIN
    PRINT 'Constraint UQ_Planning_EmployeeId_OfficeId_Date_StartTime_EndTime already exists.';
END;

-- 3) Keep source-key uniqueness
IF NOT EXISTS (
    SELECT 1
    FROM sys.key_constraints
    WHERE type = 'UQ'
      AND name = 'UQ_Planning_SourceSystem_SourceKey'
      AND parent_object_id = OBJECT_ID('workforce.Planning')
)
BEGIN
    ALTER TABLE workforce.Planning
        ADD CONSTRAINT UQ_Planning_SourceSystem_SourceKey
        UNIQUE (SourceSystem, SourceKey);
    PRINT 'Added UQ_Planning_SourceSystem_SourceKey';
END
ELSE
BEGIN
    PRINT 'Constraint UQ_Planning_SourceSystem_SourceKey already exists.';
END;

-- 4) PlanningStaging: add non-unique helper indexes (safe for duplicates)
IF OBJECT_ID('workforce.PlanningStaging', 'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE name = 'IX_PlanningStaging_EmployeeOfficeDateTime'
          AND object_id = OBJECT_ID('workforce.PlanningStaging')
    )
    BEGIN
        CREATE NONCLUSTERED INDEX IX_PlanningStaging_EmployeeOfficeDateTime
            ON workforce.PlanningStaging (EmployeeId, OfficeId, Date, StartTime, EndTime);
        PRINT 'Created index IX_PlanningStaging_EmployeeOfficeDateTime';
    END
    ELSE
    BEGIN
        PRINT 'Index IX_PlanningStaging_EmployeeOfficeDateTime already exists.';
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE name = 'IX_PlanningStaging_SourceKey'
          AND object_id = OBJECT_ID('workforce.PlanningStaging')
    )
    BEGIN
        CREATE NONCLUSTERED INDEX IX_PlanningStaging_SourceKey
            ON workforce.PlanningStaging (SourceSystem, SourceKey);
        PRINT 'Created index IX_PlanningStaging_SourceKey';
    END
    ELSE
    BEGIN
        PRINT 'Index IX_PlanningStaging_SourceKey already exists.';
    END;
END
ELSE
BEGIN
    PRINT 'Table workforce.PlanningStaging not found; skipped staging index creation.';
END;
