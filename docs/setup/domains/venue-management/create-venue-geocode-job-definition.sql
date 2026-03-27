-- Venue geocoding job definition + schedule
-- Geocodes venues that have no Latitude/Longitude via OpenCage (L4b).
-- Safe to re-run (idempotent).

USE [24Indoor]
GO

PRINT 'Creating venue geocoding job definition...'
PRINT ''

-- Job definition: venues.geocode
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'venues.geocode')
BEGIN
    INSERT INTO jobs.JobDefinitions (
        Name,
        JobType,
        IsEnabled,
        DefaultPriority,
        TimeoutSeconds,
        MaxAttempts,
        DefaultQueueName,
        SchemaVersion,
        Description,
        JobGroup
    )
    VALUES (
        'Venue Geocode',
        'venues.geocode',
        1,
        0,
        600,
        3,
        'jobs-default',
        1,
        'Forward-geocodes venues missing Latitude/Longitude via OpenCage (L4b). Writes coordinates back to um.Venues. Idempotent: only processes rows where Latitude IS NULL. Rate-limited to ~1 req/sec.',
        'venues'
    );
    PRINT 'Created job definition: venues.geocode'
END
ELSE
BEGIN
    PRINT 'Job definition venues.geocode already exists, skipping.'
END
GO

-- Schedule: daily at 5:00 AM Europe/Amsterdam (catches newly created venues)
IF NOT EXISTS (
    SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'venues.geocode'
)
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '0 5 * * *', 'Europe/Amsterdam', 1, '{}'
    FROM jobs.JobDefinitions JD
    WHERE JD.JobType = 'venues.geocode';
    PRINT 'Schedule created: venues.geocode (daily 5:00 AM Europe/Amsterdam)'
END
ELSE
BEGIN
    PRINT 'Schedule for venues.geocode already exists, skipping.'
END
GO

PRINT ''
PRINT '=== Venue Geocode Job Definition Setup Complete ==='
PRINT 'Created/verified:'
PRINT '  - venues.geocode (job definition + daily schedule)'
PRINT ''
PRINT 'To run the initial backfill manually, trigger from Job Control UI'
PRINT 'or send: {"job_type": "venues.geocode", "payload": {}}'
GO
