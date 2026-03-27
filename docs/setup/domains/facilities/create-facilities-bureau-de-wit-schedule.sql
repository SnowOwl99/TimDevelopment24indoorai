-- ============================================================================
-- Facilities Bureau de Wit Schedule
-- ============================================================================
-- Creates an enabled schedule for job type:
--   facilities.sync.bureau-de-wit
--
-- Default cadence in this script: every 30 minutes.
-- Adjust CronExpression if you want a different interval.
-- ============================================================================

PRINT 'Creating schedule for facilities.sync.bureau-de-wit...'

DECLARE @JobDefinitionId UNIQUEIDENTIFIER;

SELECT @JobDefinitionId = JobDefinitionId
FROM jobs.JobDefinitions
WHERE JobType = 'facilities.sync.bureau-de-wit';

IF @JobDefinitionId IS NULL
BEGIN
    PRINT 'ERROR: Job definition facilities.sync.bureau-de-wit does not exist.'
    PRINT 'Run docs/setup/create-facilities-bureau-de-wit-job-definition.sql first.'
    RETURN;
END

IF NOT EXISTS (
    SELECT 1
    FROM jobs.JobSchedules
    WHERE JobDefinitionId = @JobDefinitionId
      AND ISNULL(Description, '') = 'Facilities Bureau de Wit incremental sync'
)
BEGIN
    INSERT INTO jobs.JobSchedules (
        JobDefinitionId,
        CronExpression,
        Timezone,
        IsEnabled,
        SchedulePayloadJson,
        Description
    )
    VALUES (
        @JobDefinitionId,
        '*/30 * * * *', -- every 30 minutes
        'Europe/Amsterdam',
        1,
        N'{
  "include_audits": true,
  "include_labresults": false,
  "persist_raw": true,
  "materialize_audits_curated": true,
  "max_pages": 500,
  "maxnumberofaudits": 40,
  "maxnumberoflabreports": 40
}',
        'Facilities Bureau de Wit incremental sync'
    );

    PRINT 'Created schedule for facilities.sync.bureau-de-wit'
END
ELSE
BEGIN
    UPDATE jobs.JobSchedules
    SET
        CronExpression = '*/30 * * * *',
        Timezone = 'Europe/Amsterdam',
        IsEnabled = 1,
        SchedulePayloadJson = N'{
  "include_audits": true,
  "include_labresults": false,
  "persist_raw": true,
  "materialize_audits_curated": true,
  "max_pages": 500,
  "maxnumberofaudits": 40,
  "maxnumberoflabreports": 40
}'
    WHERE JobDefinitionId = @JobDefinitionId
      AND ISNULL(Description, '') = 'Facilities Bureau de Wit incremental sync';

    PRINT 'Schedule already existed; updated cadence/payload for audits-first ELT.'
END

PRINT 'Done.'

