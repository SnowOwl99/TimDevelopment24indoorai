-- Migration: Create kanban schema and tables for department boards
-- Supports tasks, projects, subtasks, streams, and saved views (multi-department)
-- Assignees/Owners reference um.Users. See docs/architecture/feature-specific/kanban-schema-and-data-flow.md

-- Prerequisite: um.Users must exist (identity sync / app DB)

-- Step 1: Create kanban schema
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'kanban')
BEGIN
    EXEC('CREATE SCHEMA kanban');
    PRINT 'Schema [kanban] created successfully.';
END
ELSE
BEGIN
    PRINT 'Schema [kanban] already exists.';
END

-- Step 2: Create Boards table
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Boards' AND schema_id = SCHEMA_ID('kanban'))
BEGIN
    CREATE TABLE kanban.Boards (
        BoardId         UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        DepartmentKey   NVARCHAR(64) NOT NULL,
        Name            NVARCHAR(200) NOT NULL,
        Slug            NVARCHAR(64) NULL,
        ColumnIds       NVARCHAR(MAX) NOT NULL,
        ColumnLabels    NVARCHAR(MAX) NULL,
        IsActive        BIT NOT NULL DEFAULT 1,
        CreatedAt       DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt       DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_kanban_Boards_Slug UNIQUE (Slug)
    );
    CREATE NONCLUSTERED INDEX IX_kanban_Boards_DepartmentKey ON kanban.Boards (DepartmentKey);
    CREATE NONCLUSTERED INDEX IX_kanban_Boards_IsActive ON kanban.Boards (IsActive) WHERE IsActive = 1;
    PRINT 'Table [kanban].[Boards] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [kanban].[Boards] already exists.';
END

-- Step 3: Create Streams table
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Streams' AND schema_id = SCHEMA_ID('kanban'))
BEGIN
    CREATE TABLE kanban.Streams (
        StreamId        INT IDENTITY(1,1) PRIMARY KEY,
        BoardId         UNIQUEIDENTIFIER NOT NULL,
        StreamKey       NVARCHAR(64) NOT NULL,
        Label           NVARCHAR(200) NOT NULL,
        SortOrder       INT NOT NULL DEFAULT 0,
        CreatedAt       DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_kanban_Streams_BoardId FOREIGN KEY (BoardId) REFERENCES kanban.Boards(BoardId) ON DELETE CASCADE,
        CONSTRAINT UQ_kanban_Streams_BoardId_StreamKey UNIQUE (BoardId, StreamKey)
    );
    CREATE NONCLUSTERED INDEX IX_kanban_Streams_BoardId ON kanban.Streams (BoardId);
    PRINT 'Table [kanban].[Streams] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [kanban].[Streams] already exists.';
END

-- Step 4: Create Tasks table (tasks, projects, subtasks)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Tasks' AND schema_id = SCHEMA_ID('kanban'))
BEGIN
    CREATE TABLE kanban.Tasks (
        TaskId          UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        BoardId         UNIQUEIDENTIFIER NOT NULL,
        TaskType        NVARCHAR(32) NOT NULL,
        ParentTaskId    UNIQUEIDENTIFIER NULL,
        StreamKey       NVARCHAR(64) NOT NULL,
        ColumnId        NVARCHAR(64) NOT NULL,
        Title           NVARCHAR(500) NOT NULL,
        ContextSubtitle NVARCHAR(500) NULL,
        OwnerUserId     UNIQUEIDENTIFIER NULL,
        AssigneeUserId  UNIQUEIDENTIFIER NULL,
        DueDate         DATE NULL,
        Priority        NVARCHAR(32) NOT NULL DEFAULT 'medium',
        Blocked         BIT NOT NULL DEFAULT 0,
        Recurrence      NVARCHAR(32) NOT NULL DEFAULT 'none',
        LinkedObjects   NVARCHAR(MAX) NULL,
        CreatedAt       DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt       DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        BatchId         NVARCHAR(64) NULL,
        Vendor          NVARCHAR(200) NULL,
        Amount          NVARCHAR(64) NULL,
        PayPeriod       NVARCHAR(64) NULL,
        CONSTRAINT FK_kanban_Tasks_BoardId FOREIGN KEY (BoardId) REFERENCES kanban.Boards(BoardId) ON DELETE CASCADE,
        CONSTRAINT FK_kanban_Tasks_ParentTaskId FOREIGN KEY (ParentTaskId) REFERENCES kanban.Tasks(TaskId) ON DELETE NO ACTION,
        CONSTRAINT FK_kanban_Tasks_OwnerUserId FOREIGN KEY (OwnerUserId) REFERENCES um.Users(UserId),
        CONSTRAINT FK_kanban_Tasks_AssigneeUserId FOREIGN KEY (AssigneeUserId) REFERENCES um.Users(UserId),
        CONSTRAINT CK_kanban_Tasks_TaskType CHECK (TaskType IN ('task','project','subtask')),
        CONSTRAINT CK_kanban_Tasks_Priority CHECK (Priority IN ('low','medium','high')),
        CONSTRAINT CK_kanban_Tasks_Recurrence CHECK (Recurrence IN ('none','daily','weekly','monthly','quarterly','yearly'))
    );
    CREATE NONCLUSTERED INDEX IX_kanban_Tasks_BoardId ON kanban.Tasks (BoardId);
    CREATE NONCLUSTERED INDEX IX_kanban_Tasks_ParentTaskId ON kanban.Tasks (ParentTaskId) WHERE ParentTaskId IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_kanban_Tasks_AssigneeUserId ON kanban.Tasks (AssigneeUserId) WHERE AssigneeUserId IS NOT NULL;
    CREATE NONCLUSTERED INDEX IX_kanban_Tasks_BoardId_ColumnId ON kanban.Tasks (BoardId, ColumnId);
    CREATE NONCLUSTERED INDEX IX_kanban_Tasks_DueDate ON kanban.Tasks (DueDate) WHERE DueDate IS NOT NULL;
    PRINT 'Table [kanban].[Tasks] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [kanban].[Tasks] already exists.';
END

-- Step 5: Create SavedViews table (optional per-user saved filters)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'SavedViews' AND schema_id = SCHEMA_ID('kanban'))
BEGIN
    CREATE TABLE kanban.SavedViews (
        SavedViewId     UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        BoardId         UNIQUEIDENTIFIER NOT NULL,
        UserId          UNIQUEIDENTIFIER NOT NULL,
        Name            NVARCHAR(200) NOT NULL,
        StreamKey       NVARCHAR(64) NULL,
        ColumnId        NVARCHAR(64) NULL,
        OverdueOnly     BIT NOT NULL DEFAULT 0,
        CreatedAt       DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_kanban_SavedViews_BoardId FOREIGN KEY (BoardId) REFERENCES kanban.Boards(BoardId) ON DELETE CASCADE,
        CONSTRAINT FK_kanban_SavedViews_UserId FOREIGN KEY (UserId) REFERENCES um.Users(UserId) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_kanban_SavedViews_BoardId ON kanban.SavedViews (BoardId);
    CREATE NONCLUSTERED INDEX IX_kanban_SavedViews_UserId ON kanban.SavedViews (UserId);
    PRINT 'Table [kanban].[SavedViews] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [kanban].[SavedViews] already exists.';
END

-- Step 6: Seed Finance board and streams (idempotent)
-- Column config matches L2_frontend Finance Kanban (todo, in-progress, done, under-review, approved)
DECLARE @FinanceBoardId UNIQUEIDENTIFIER;
DECLARE @ColumnIds NVARCHAR(MAX) = N'["todo","in-progress","done","under-review","approved"]';
DECLARE @ColumnLabels NVARCHAR(MAX) = N'{"todo":"To Do","in-progress":"In Progress","done":"Done","under-review":"Under review","approved":"Approved"}';

IF NOT EXISTS (SELECT 1 FROM kanban.Boards WHERE DepartmentKey = N'finance' AND Slug = N'finance-main')
BEGIN
    SET @FinanceBoardId = NEWID();
    INSERT INTO kanban.Boards (BoardId, DepartmentKey, Name, Slug, ColumnIds, ColumnLabels, IsActive, CreatedAt, UpdatedAt)
    VALUES (@FinanceBoardId, N'finance', N'Finance', N'finance-main', @ColumnIds, @ColumnLabels, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
    PRINT 'Seed: Finance board inserted.';

    INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
    VALUES
        (@FinanceBoardId, N'invoices', N'Invoices', 0, SYSUTCDATETIME()),
        (@FinanceBoardId, N'payroll', N'Payroll', 1, SYSUTCDATETIME()),
        (@FinanceBoardId, N'administration', N'Administration', 2, SYSUTCDATETIME()),
        (@FinanceBoardId, N'automations', N'Automations', 3, SYSUTCDATETIME()),
        (@FinanceBoardId, N'reporting-budget', N'Reporting / Budget', 4, SYSUTCDATETIME()),
        (@FinanceBoardId, N'month-close', N'Month Close', 5, SYSUTCDATETIME());
    PRINT 'Seed: Finance streams inserted.';
END
ELSE
BEGIN
    PRINT 'Seed: Finance board already exists; skipping.';
END

-- Step 7: Seed IT & Development board (slug must match L3 DEPARTMENT_TO_BOARD_SLUG: it-development)
DECLARE @ItDevBoardId UNIQUEIDENTIFIER;
IF NOT EXISTS (SELECT 1 FROM kanban.Boards WHERE DepartmentKey = N'it-development' AND Slug = N'it-development')
BEGIN
    SET @ItDevBoardId = NEWID();
    INSERT INTO kanban.Boards (BoardId, DepartmentKey, Name, Slug, ColumnIds, ColumnLabels, IsActive, CreatedAt, UpdatedAt)
    VALUES (@ItDevBoardId, N'it-development', N'IT & Development', N'it-development', @ColumnIds, @ColumnLabels, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
    PRINT 'Seed: IT & Development board inserted.';

    INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
    VALUES
        (@ItDevBoardId, N'development', N'Development', 0, SYSUTCDATETIME()),
        (@ItDevBoardId, N'ideas', N'Ideas', 1, SYSUTCDATETIME()),
        (@ItDevBoardId, N'infrastructure', N'Infrastructure', 2, SYSUTCDATETIME()),
        (@ItDevBoardId, N'support', N'Support', 3, SYSUTCDATETIME());
    PRINT 'Seed: IT & Development streams inserted.';
END
ELSE
BEGIN
    PRINT 'Seed: IT & Development board already exists; skipping.';
END

-- Step 8: Seed HR board (slug must match L3 DEPARTMENT_TO_BOARD_SLUG: hr-main)
DECLARE @HrBoardId UNIQUEIDENTIFIER;
IF NOT EXISTS (SELECT 1 FROM kanban.Boards WHERE DepartmentKey = N'hr' AND Slug = N'hr-main')
BEGIN
    SET @HrBoardId = NEWID();
    INSERT INTO kanban.Boards (BoardId, DepartmentKey, Name, Slug, ColumnIds, ColumnLabels, IsActive, CreatedAt, UpdatedAt)
    VALUES (@HrBoardId, N'hr', N'HR', N'hr-main', @ColumnIds, @ColumnLabels, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
    PRINT 'Seed: HR board inserted.';

    INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
    VALUES
        (@HrBoardId, N'people-ops', N'People Ops', 0, SYSUTCDATETIME()),
        (@HrBoardId, N'recruitment', N'Recruitment', 1, SYSUTCDATETIME()),
        (@HrBoardId, N'onboarding', N'Onboarding', 2, SYSUTCDATETIME()),
        (@HrBoardId, N'compliance', N'Compliance', 3, SYSUTCDATETIME());
    PRINT 'Seed: HR streams inserted.';
END
ELSE
BEGIN
    PRINT 'Seed: HR board already exists; skipping.';
END

-- Step 9: Seed Ops board (slug must match L3 DEPARTMENT_TO_BOARD_SLUG: ops-main)
DECLARE @OpsBoardId UNIQUEIDENTIFIER;
IF NOT EXISTS (SELECT 1 FROM kanban.Boards WHERE DepartmentKey = N'ops' AND Slug = N'ops-main')
BEGIN
    SET @OpsBoardId = NEWID();
    INSERT INTO kanban.Boards (BoardId, DepartmentKey, Name, Slug, ColumnIds, ColumnLabels, IsActive, CreatedAt, UpdatedAt)
    VALUES (@OpsBoardId, N'ops', N'Ops', N'ops-main', @ColumnIds, @ColumnLabels, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
    PRINT 'Seed: Ops board inserted.';

    INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
    VALUES
        (@OpsBoardId, N'operations', N'Operations', 0, SYSUTCDATETIME()),
        (@OpsBoardId, N'inventory', N'Inventory', 1, SYSUTCDATETIME()),
        (@OpsBoardId, N'scheduling', N'Scheduling', 2, SYSUTCDATETIME()),
        (@OpsBoardId, N'support', N'Support', 3, SYSUTCDATETIME());
    PRINT 'Seed: Ops streams inserted.';
END
ELSE
BEGIN
    PRINT 'Seed: Ops board already exists; skipping.';
END

-- Step 10: Seed Facilities board (slug must match L3 DEPARTMENT_TO_BOARD_SLUG: facilities-main)
DECLARE @FacilitiesBoardId UNIQUEIDENTIFIER;
IF NOT EXISTS (SELECT 1 FROM kanban.Boards WHERE DepartmentKey = N'facilities' AND Slug = N'facilities-main')
BEGIN
    SET @FacilitiesBoardId = NEWID();
    INSERT INTO kanban.Boards (BoardId, DepartmentKey, Name, Slug, ColumnIds, ColumnLabels, IsActive, CreatedAt, UpdatedAt)
    VALUES (@FacilitiesBoardId, N'facilities', N'Facilities', N'facilities-main', @ColumnIds, @ColumnLabels, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
    PRINT 'Seed: Facilities board inserted.';

    INSERT INTO kanban.Streams (BoardId, StreamKey, Label, SortOrder, CreatedAt)
    VALUES
        (@FacilitiesBoardId, N'maintenance', N'Maintenance', 0, SYSUTCDATETIME()),
        (@FacilitiesBoardId, N'inspections', N'Inspections', 1, SYSUTCDATETIME()),
        (@FacilitiesBoardId, N'vendors', N'Vendors', 2, SYSUTCDATETIME()),
        (@FacilitiesBoardId, N'compliance', N'Compliance', 3, SYSUTCDATETIME());
    PRINT 'Seed: Facilities streams inserted.';
END
ELSE
BEGIN
    PRINT 'Seed: Facilities board already exists; skipping.';
END

PRINT 'Kanban schema and seed completed.';
