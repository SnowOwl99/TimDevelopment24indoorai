-- Verify kanban recurring task data
-- Run against the App DB to see which tasks are templates vs instances and why the UI may show "None" or no recurrence.
--
-- Expected model:
-- - Template: RecurrenceSeriesId IS NULL, Recurrence != 'none' (or RecurrenceRule set). One row per series.
-- - Instance: RecurrenceSeriesId = template's TaskId, OccurrenceDate = that month's date. Recurrence is typically 'none' on the row.
-- The UI shows "Repeating" / "Part of series" and the delete scope modal when RecurrenceSeriesId is set.
--
-- If "Monthly close" (or similar) rows have RecurrenceSeriesId NULL, they were not created via "Generate recurrence instances"
-- (e.g. created manually or before that feature). Then:
-- 1) Set the template: pick one row as template, set its Recurrence to 'monthly' (and RecurrenceRule if needed). Leave RecurrenceSeriesId NULL.
-- 2) In the UI, open that template task and use the action to generate recurrence instances (or call the API). That creates new rows with RecurrenceSeriesId = template TaskId.
-- 3) Optionally delete the old duplicate rows that have RecurrenceSeriesId NULL and are not the chosen template.

-- 1) All tasks that look like "Monthly close" (or similar) with their recurrence fields
SELECT
    t.TaskId,
    t.Title,
    t.TaskType,
    t.DueDate,
    t.Recurrence,
    t.RecurrenceRule,
    t.RecurrenceSeriesId,  -- NULL = template or one-off; set = instance of a series
    t.OccurrenceDate,
    t.TemplateTaskId
FROM kanban.Tasks t
WHERE t.Title LIKE N'%Monthly close%' OR t.Title LIKE N'%monthly close%'
ORDER BY t.DueDate, t.CreatedAt;

-- 2) Templates: projects with recurrence set but no series (they are the series root)
SELECT
    TaskId,
    Title,
    DueDate,
    Recurrence,
    RecurrenceSeriesId
FROM kanban.Tasks
WHERE TaskType = 'project'
  AND ParentTaskId IS NULL
  AND RecurrenceSeriesId IS NULL
  AND (Recurrence != 'none' OR RecurrenceRule IS NOT NULL)
ORDER BY DueDate;

-- 3) Instance count per template (how many generated occurrences exist)
SELECT
    t.TaskId AS TemplateTaskId,
    t.Title AS TemplateTitle,
    t.DueDate AS TemplateDueDate,
    t.Recurrence,
    COUNT(i.TaskId) AS InstanceCount
FROM kanban.Tasks t
LEFT JOIN kanban.Tasks i ON i.RecurrenceSeriesId = t.TaskId
WHERE t.TaskType = 'project'
  AND t.ParentTaskId IS NULL
  AND t.RecurrenceSeriesId IS NULL
  AND (t.Recurrence != 'none' OR t.RecurrenceRule IS NOT NULL)
GROUP BY t.TaskId, t.Title, t.DueDate, t.Recurrence
ORDER BY t.DueDate;
