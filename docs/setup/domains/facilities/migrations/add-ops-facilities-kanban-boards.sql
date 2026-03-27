/* Add Ops + Facilities Kanban boards and default streams (idempotent) */

DECLARE @ColumnIds NVARCHAR(MAX) = N'["todo","in-progress","done","under-review","approved"]';
DECLARE @ColumnLabels NVARCHAR(MAX) = N'{"todo":"To Do","in-progress":"In Progress","done":"Done","under-review":"Under review","approved":"Approved"}';

DECLARE @OpsBoardId UNIQUEIDENTIFIER;
IF NOT EXISTS (SELECT 1 FROM kanban.Boards WHERE DepartmentKey = N'ops' AND Slug = N'ops-main')
BEGIN
    SET @OpsBoardId = NEWID();
    INSERT INTO kanban.Boards (BoardId, DepartmentKey, Name, Slug, ColumnIds, ColumnLabels, IsActive, CreatedAt, UpdatedAt)
    VALUES (@OpsBoardId, N'ops', N'Ops', N'ops-main', @ColumnIds, @ColumnLabels, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
    PRINT 'Seed: Ops board inserted.';
END
ELSE
BEGIN
    SELECT @OpsBoardId = BoardId
    FROM kanban.Boards
    WHERE DepartmentKey = N'ops' AND Slug = N'ops-main';
    PRINT 'Seed: Ops board already exists.';
END

IF @OpsBoardId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @OpsBoardId AND StreamKey = N'operations')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@OpsBoardId, N'operations', N'Operations', 0, SYSUTCDATETIME());
    END

    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @OpsBoardId AND StreamKey = N'inventory')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@OpsBoardId, N'inventory', N'Inventory', 1, SYSUTCDATETIME());
    END

    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @OpsBoardId AND StreamKey = N'scheduling')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@OpsBoardId, N'scheduling', N'Scheduling', 2, SYSUTCDATETIME());
    END

    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @OpsBoardId AND StreamKey = N'support')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@OpsBoardId, N'support', N'Support', 3, SYSUTCDATETIME());
    END

    PRINT 'Seed: Ops streams ensured.';
END

DECLARE @FacilitiesBoardId UNIQUEIDENTIFIER;
IF NOT EXISTS (SELECT 1 FROM kanban.Boards WHERE DepartmentKey = N'facilities' AND Slug = N'facilities-main')
BEGIN
    SET @FacilitiesBoardId = NEWID();
    INSERT INTO kanban.Boards (BoardId, DepartmentKey, Name, Slug, ColumnIds, ColumnLabels, IsActive, CreatedAt, UpdatedAt)
    VALUES (@FacilitiesBoardId, N'facilities', N'Facilities', N'facilities-main', @ColumnIds, @ColumnLabels, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
    PRINT 'Seed: Facilities board inserted.';
END
ELSE
BEGIN
    SELECT @FacilitiesBoardId = BoardId
    FROM kanban.Boards
    WHERE DepartmentKey = N'facilities' AND Slug = N'facilities-main';
    PRINT 'Seed: Facilities board already exists.';
END

IF @FacilitiesBoardId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @FacilitiesBoardId AND StreamKey = N'maintenance')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@FacilitiesBoardId, N'maintenance', N'Maintenance', 0, SYSUTCDATETIME());
    END

    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @FacilitiesBoardId AND StreamKey = N'inspections')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@FacilitiesBoardId, N'inspections', N'Inspections', 1, SYSUTCDATETIME());
    END

    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @FacilitiesBoardId AND StreamKey = N'vendors')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@FacilitiesBoardId, N'vendors', N'Vendors', 2, SYSUTCDATETIME());
    END

    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @FacilitiesBoardId AND StreamKey = N'compliance')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@FacilitiesBoardId, N'compliance', N'Compliance', 3, SYSUTCDATETIME());
    END

    PRINT 'Seed: Facilities streams ensured.';
END

