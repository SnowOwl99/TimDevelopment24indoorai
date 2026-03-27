-- =============================================================================
-- Explore Exact schema: row counts and sample data
-- Run against the app database (same as L4b). See what each exact.* table contains.
--
-- Reminder reconciliation uses (PurchaseInvoices is not used):
--   - exact.TransactionLines (invoice/reference + status)
--   - exact.Accounts (creditor/supplier per division)
--   - Division from venue management: um.VenueMappings, SourceSystem = 'exact'
-- See: docs/setup/exact-reminder-reconciliation-data.md
-- =============================================================================

PRINT '========== 1. Row counts per table (exact schema) ==========';
SELECT
    s.name + N'.' + t.name AS FullTableName,
    SUM(p.rows) AS RowCount
FROM sys.tables t
INNER JOIN sys.schemas s ON s.schema_id = t.schema_id
LEFT JOIN sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0,1)
WHERE s.name = N'exact'
GROUP BY s.name, t.name
ORDER BY SUM(p.rows) DESC, t.name;
GO

PRINT '========== 2. exact.Divisions (sample) ==========';
SELECT TOP (20)
    DivisionCode,
    DivisionName,
    Country,
    Currency,
    Status,
    SourceKey,
    LastSyncedAt
FROM exact.Divisions
ORDER BY DivisionCode;
GO

PRINT '========== 3. exact.Accounts – suppliers only (sample) ==========';
SELECT TOP (20)
    DivisionCode,
    Code AS AccountCode,
    Name AS AccountName,
    IsSupplier,
    IsSales,
    Status,
    LastSyncedAt
FROM exact.Accounts
WHERE IsSupplier = 1
ORDER BY DivisionCode, Name;
GO

PRINT '========== 4. exact.PurchaseInvoices (sample) ==========';
SELECT TOP (20)
    DivisionCode,
    EntryNumber,
    PaymentReference,
    YourRef,
    Status,
    Amount,
    Currency,
    InvoiceDate,
    DueDate,
    SourceKey,
    LastSyncedAt
FROM exact.PurchaseInvoices
ORDER BY LastSyncedAt DESC;
GO

PRINT '========== 5. exact.PurchaseInvoices – distinct Status values ==========';
SELECT Status, COUNT(*) AS Cnt
FROM exact.PurchaseInvoices
GROUP BY Status
ORDER BY Cnt DESC;
GO

PRINT '========== 6. exact.PurchaseInvoices – sample PaymentReference / YourRef ==========';
SELECT TOP (30)
    DivisionCode,
    LTRIM(RTRIM(PaymentReference)) AS PaymentReference,
    LTRIM(RTRIM(YourRef)) AS YourRef,
    EntryNumber,
    Status
FROM exact.PurchaseInvoices
WHERE (PaymentReference IS NOT NULL AND LTRIM(RTRIM(PaymentReference)) <> N'')
   OR (YourRef IS NOT NULL AND LTRIM(RTRIM(YourRef)) <> N'')
ORDER BY LastSyncedAt DESC;
GO

PRINT '========== 7. exact.Payments (sample) ==========';
SELECT TOP (15)
    DivisionCode,
    PaymentReference,
    YourRef,
    InvoiceNumber,
    AmountDC,
    Status,
    LastSyncedAt
FROM exact.Payments
ORDER BY LastSyncedAt DESC;
GO

PRINT '========== 8. exact.TransactionLines (sample) ==========';
SELECT TOP (15)
    DivisionCode,
    EntryNumber,
    PaymentReference,
    YourRef,
    InvoiceNumber,
    AmountDC,
    FinancialYear,
    FinancialPeriod,
    LastSyncedAt
FROM exact.TransactionLines
ORDER BY LastSyncedAt DESC;
GO

PRINT '========== 9. exact.ReportingBalance (sample) ==========';
SELECT TOP (15)
    DivisionCode,
    ReportingYear,
    ReportingPeriod,
    GLAccountCode,
    Amount,
    LastSyncedAt
FROM exact.ReportingBalance
ORDER BY DivisionCode, ReportingYear DESC, ReportingPeriod DESC;
GO

PRINT '========== 10. Table existence check (exact schema) ==========';
SELECT name AS TableName
FROM sys.tables
WHERE schema_id = SCHEMA_ID(N'exact')
ORDER BY name;
GO
