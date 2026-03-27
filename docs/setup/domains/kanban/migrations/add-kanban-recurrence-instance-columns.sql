-- Migration: Add recurrence instance columns to kanban.Tasks
-- Enables separate DB rows per occurrence so completing one subtask does not affect another date.
-- Run after create-kanban-schema.sql.
--
-- Concepts:
-- - Template task: recurrence_series_id IS NULL; has recurrence + recurrence_rule; due_date = anchor.
-- - Instance task: recurrence_series_id = template TaskId, occurrence_date = that occurrence's date.
-- - Instance subtasks: parent_task_id = instance project id; template_task_id = template subtask id (optional).
--
-- Uses COL_LENGTH('kanban.Tasks','ColumnName') IS NULL so column detection works regardless of schema/table casing.

IF COL_LENGTH('kanban.Tasks', 'RecurrenceRule') IS NULL
BEGIN
    ALTER TABLE kanban.Tasks ADD RecurrenceRule NVARCHAR(MAX) NULL;
    PRINT 'Added kanban.Tasks.RecurrenceRule';
END
ELSE
    PRINT 'kanban.Tasks.RecurrenceRule already exists.';

IF COL_LENGTH('kanban.Tasks', 'RecurrenceSeriesId') IS NULL
BEGIN
    ALTER TABLE kanban.Tasks ADD RecurrenceSeriesId UNIQUEIDENTIFIER NULL;
    PRINT 'Added kanban.Tasks.RecurrenceSeriesId';
END
ELSE
    PRINT 'kanban.Tasks.RecurrenceSeriesId already exists.';

IF COL_LENGTH('kanban.Tasks', 'OccurrenceDate') IS NULL
BEGIN
    ALTER TABLE kanban.Tasks ADD OccurrenceDate DATE NULL;
    PRINT 'Added kanban.Tasks.OccurrenceDate';
END
ELSE
    PRINT 'kanban.Tasks.OccurrenceDate already exists.';

IF COL_LENGTH('kanban.Tasks', 'TemplateTaskId') IS NULL
BEGIN
    ALTER TABLE kanban.Tasks ADD TemplateTaskId UNIQUEIDENTIFIER NULL;
    PRINT 'Added kanban.Tasks.TemplateTaskId';
END
ELSE
    PRINT 'kanban.Tasks.TemplateTaskId already exists.';

GO
-- Columns must exist before adding FKs and indexes (new batch)
-- FK: instance task belongs to a series (template)
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_kanban_Tasks_RecurrenceSeriesId')
BEGIN
    ALTER TABLE kanban.Tasks
    ADD CONSTRAINT FK_kanban_Tasks_RecurrenceSeriesId
    FOREIGN KEY (RecurrenceSeriesId) REFERENCES kanban.Tasks(TaskId) ON DELETE NO ACTION;
    PRINT 'Added FK_kanban_Tasks_RecurrenceSeriesId';
END
ELSE
    PRINT 'FK_kanban_Tasks_RecurrenceSeriesId already exists.';

-- FK: instance subtask was generated from a template subtask
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_kanban_Tasks_TemplateTaskId')
BEGIN
    ALTER TABLE kanban.Tasks
    ADD CONSTRAINT FK_kanban_Tasks_TemplateTaskId
    FOREIGN KEY (TemplateTaskId) REFERENCES kanban.Tasks(TaskId) ON DELETE NO ACTION;
    PRINT 'Added FK_kanban_Tasks_TemplateTaskId';
END
ELSE
    PRINT 'FK_kanban_Tasks_TemplateTaskId already exists.';

-- Index for listing instances of a series
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_kanban_Tasks_RecurrenceSeriesId' AND object_id = OBJECT_ID('kanban.Tasks'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_kanban_Tasks_RecurrenceSeriesId
    ON kanban.Tasks (RecurrenceSeriesId) WHERE RecurrenceSeriesId IS NOT NULL;
    PRINT 'Added IX_kanban_Tasks_RecurrenceSeriesId';
END
ELSE
    PRINT 'IX_kanban_Tasks_RecurrenceSeriesId already exists.';

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_kanban_Tasks_OccurrenceDate' AND object_id = OBJECT_ID('kanban.Tasks'))
BEGIN
    CREATE NONCLUSTERED INDEX IX_kanban_Tasks_OccurrenceDate
    ON kanban.Tasks (OccurrenceDate) WHERE OccurrenceDate IS NOT NULL;
    PRINT 'Added IX_kanban_Tasks_OccurrenceDate';
END
ELSE
    PRINT 'IX_kanban_Tasks_OccurrenceDate already exists.';

GO
