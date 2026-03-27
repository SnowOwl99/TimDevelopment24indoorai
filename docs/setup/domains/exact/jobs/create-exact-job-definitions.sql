-- ============================================================================
-- Exact Online Job Definitions & Schedules (Step 1)
-- ============================================================================
-- Sync jobs that pull data from Exact Online REST API (via L4b) into exact.* tables.
-- L5e scheduler triggers these via Azure Service Bus -> L5d workers.
-- ============================================================================

USE [24Indoor]
GO

PRINT 'Creating Exact Online job definitions...'
PRINT ''

DECLARE @JobDefinitionExists BIT;

-- ============================================================================
-- 1. Divisions Sync
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.divisions')
    SET @JobDefinitionExists = 1;

IF @JobDefinitionExists = 0
BEGIN
    INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
    VALUES (
        'Sync Exact Divisions',
        'exact.sync.divisions',
        1, 0, 300, 3, 'jobs-default', 1,
        'Pull divisions from Exact Online via Chief Token Manager (L4b) into exact.Divisions. ~80 rows.',
        'exact'
    );
    PRINT 'Created: exact.sync.divisions'
END
ELSE PRINT 'Exists: exact.sync.divisions'
GO

-- ============================================================================
-- Schedules — Divisions daily at 03:00 UTC
-- ============================================================================
PRINT ''
PRINT 'Creating Exact Online job schedules...'

IF NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'exact.sync.divisions')
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '0 3 * * *', 'UTC', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.divisions';
    PRINT 'Schedule created: exact.sync.divisions (daily 03:00 UTC)'
END
GO

-- ============================================================================
-- Step 2 — Financial reference (5 jobs)
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.gl_accounts')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact GL Accounts', 'exact.sync.gl_accounts', 1, 0, 600, 3, 'jobs-default', 1, 'Pull GL accounts per division into exact.GLAccounts.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.journals')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Journals', 'exact.sync.journals', 1, 0, 300, 3, 'jobs-default', 1, 'Pull journals per division into exact.Journals.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.financial_periods')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Financial Periods', 'exact.sync.financial_periods', 1, 0, 300, 3, 'jobs-default', 1, 'Pull financial periods per division into exact.FinancialPeriods.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.vat_codes')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact VAT Codes', 'exact.sync.vat_codes', 1, 0, 300, 3, 'jobs-default', 1, 'Pull VAT codes per division into exact.VATCodes.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.payment_conditions')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Payment Conditions', 'exact.sync.payment_conditions', 1, 0, 300, 3, 'jobs-default', 1, 'Pull payment conditions per division into exact.PaymentConditions.', 'exact');
GO

-- Step 2 schedules (daily UTC: 03:05, 03:10, 03:15, 03:20, 03:25)
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '5 3 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.financial_periods'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '10 3 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.journals'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '15 3 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.gl_accounts'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '20 3 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.vat_codes'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '25 3 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.payment_conditions'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
GO

-- ============================================================================
-- Step 3 — CRM (4 jobs)
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.accounts')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Accounts', 'exact.sync.accounts', 1, 0, 1800, 3, 'jobs-default', 1, 'Pull accounts (CRM) per division into exact.Accounts. Staging+MERGE.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.bank_accounts')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Bank Accounts', 'exact.sync.bank_accounts', 1, 0, 600, 3, 'jobs-default', 1, 'Pull bank accounts per division into exact.BankAccounts.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.cost_centers')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Cost Centers', 'exact.sync.cost_centers', 1, 0, 300, 3, 'jobs-default', 1, 'Pull cost centers per division into exact.CostCenters.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.cost_units')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Cost Units', 'exact.sync.cost_units', 1, 0, 300, 3, 'jobs-default', 1, 'Pull cost units per division into exact.CostUnits.', 'exact');
GO

INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '30 3 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.cost_centers'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '35 3 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.cost_units'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '0 4 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.accounts'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '15 4 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.bank_accounts'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
GO

-- ============================================================================
-- Step 4 — TransactionLines, Payments, Receivables (3 jobs)
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.transaction_lines')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Transaction Lines', 'exact.sync.transaction_lines', 1, 0, 7200, 3, 'jobs-default', 1, 'Pull transaction lines per division (bulk). Staging+MERGE.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.payments')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Payments', 'exact.sync.payments', 1, 0, 3600, 3, 'jobs-default', 1, 'Pull payments per division. Staging+MERGE.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.receivables')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Receivables', 'exact.sync.receivables', 1, 0, 3600, 3, 'jobs-default', 1, 'Pull receivables per division. Staging+MERGE.', 'exact');
GO

INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '0 5 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.transaction_lines'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '30 5 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.payments'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '45 5 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.receivables'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
GO

-- ============================================================================
-- Step 5 — PurchaseInvoices, SalesInvoices (2 jobs)
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.purchase_invoices')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Purchase Invoices', 'exact.sync.purchase_invoices', 1, 0, 3600, 3, 'jobs-default', 1, 'Pull purchase invoices per division. Staging+MERGE.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.sales_invoices')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Sales Invoices', 'exact.sync.sales_invoices', 1, 0, 3600, 3, 'jobs-default', 1, 'Pull sales invoices per division. Staging+MERGE.', 'exact');
GO

INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '0 6 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.purchase_invoices'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '15 6 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.sales_invoices'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
GO

-- ============================================================================
-- Step 6 — ReportingBalance, AgingPayables, AgingReceivables (3 jobs)
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.reporting_balance')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Reporting Balance', 'exact.sync.reporting_balance', 1, 0, 3600, 3, 'jobs-default', 1, 'Pull reporting balance per division/year. Staging+MERGE.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.aging_payables')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Aging Payables', 'exact.sync.aging_payables', 1, 0, 600, 3, 'jobs-default', 1, 'Snapshot aging payables per division. DELETE+INSERT.', 'exact');
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'exact.sync.aging_receivables')
INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
VALUES ('Sync Exact Aging Receivables', 'exact.sync.aging_receivables', 1, 0, 600, 3, 'jobs-default', 1, 'Snapshot aging receivables per division. DELETE+INSERT.', 'exact');
GO

INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '30 6 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.reporting_balance'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '0 7 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.aging_payables'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
SELECT JD.JobDefinitionId, '15 7 * * *', 'UTC', 1, '{}' FROM jobs.JobDefinitions JD WHERE JD.JobType = 'exact.sync.aging_receivables'
AND NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS WHERE JS.JobDefinitionId = JD.JobDefinitionId);
GO

PRINT ''
PRINT '========================================'
PRINT 'Exact Online job definitions and schedules (Steps 1–6) created.'
PRINT '========================================'
GO
