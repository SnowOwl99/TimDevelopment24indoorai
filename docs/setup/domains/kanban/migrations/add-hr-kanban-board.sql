/* Add HR Kanban board and default streams (idempotent) */

DECLARE @HrBoardId UNIQUEIDENTIFIER;
DECLARE @ColumnIds NVARCHAR(MAX) = N'["todo","in-progress","done","under-review","approved"]';
DECLARE @ColumnLabels NVARCHAR(MAX) = N'{"todo":"To Do","in-progress":"In Progress","done":"Done","under-review":"Under review","approved":"Approved"}';

IF NOT EXISTS (SELECT 1 FROM kanban.Boards WHERE DepartmentKey = N'hr' AND Slug = N'hr-main')
BEGIN
    SET @HrBoardId = NEWID();
    INSERT INTO kanban.Boards (BoardId, DepartmentKey, Name, Slug, ColumnIds, ColumnLabels, IsActive, CreatedAt, UpdatedAt)
    VALUES (@HrBoardId, N'hr', N'HR', N'hr-main', @ColumnIds, @ColumnLabels, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
    PRINT 'Seed: HR board inserted.';
END
ELSE
BEGIN
    SELECT @HrBoardId = BoardId
    FROM kanban.Boards
    WHERE DepartmentKey = N'hr' AND Slug = N'hr-main';
    PRINT 'Seed: HR board already exists.';
END

IF @HrBoardId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @HrBoardId AND StreamKey = N'people-ops')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@HrBoardId, N'people-ops', N'People Ops', 0, SYSUTCDATETIME());
    END

    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @HrBoardId AND StreamKey = N'recruitment')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@HrBoardId, N'recruitment', N'Recruitment', 1, SYSUTCDATETIME());
    END

    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @HrBoardId AND StreamKey = N'onboarding')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@HrBoardId, N'onboarding', N'Onboarding', 2, SYSUTCDATETIME());
    END

    IF NOT EXISTS (SELECT 1 FROM kanban.Streams WHERE BoardId = @HrBoardId AND StreamKey = N'compliance')
    BEGIN
        INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
        VALUES (@HrBoardId, N'compliance', N'Compliance', 3, SYSUTCDATETIME());
    END

    PRINT 'Seed: HR streams ensured.';
END

