-- =============================================================================
-- Find invoice refs where TransactionLines net to zero (debit + credit = 0)
-- Run against the app database. Used to verify "paid" logic: one debit, one credit.
-- See: docs/setup/exact-reminder-reconciliation-data.md
-- =============================================================================

-- 1) Refs that net to zero (within 0.01): candidate "paid" invoices per division
PRINT '========== 1. Refs where SUM(AmountDC) ≈ 0 (debit + credit = paid) ==========';
;WITH refs AS (
    SELECT DISTINCT DivisionCode, LTRIM(RTRIM(PaymentReference)) AS ref
    FROM exact.TransactionLines
    WHERE PaymentReference IS NOT NULL AND LTRIM(RTRIM(PaymentReference)) <> ''
    UNION
    SELECT DISTINCT DivisionCode, LTRIM(RTRIM(YourRef))
    FROM exact.TransactionLines
    WHERE YourRef IS NOT NULL AND LTRIM(RTRIM(YourRef)) <> ''
    UNION
    SELECT DISTINCT DivisionCode, LTRIM(RTRIM(CAST(EntryNumber AS NVARCHAR(20))))
    FROM exact.TransactionLines
    WHERE EntryNumber IS NOT NULL
),
totals AS (
    SELECT
        t.DivisionCode,
        r.ref,
        SUM(t.AmountDC) AS TotalAmountDC,
        COUNT(*) AS LineCount
    FROM exact.TransactionLines t
    INNER JOIN refs r
        ON r.DivisionCode = t.DivisionCode
        AND (
            LTRIM(RTRIM(ISNULL(t.PaymentReference,''))) = r.ref
            OR LTRIM(RTRIM(ISNULL(t.YourRef,''))) = r.ref
            OR LTRIM(RTRIM(ISNULL(CAST(t.EntryNumber AS NVARCHAR(20)),''))) = r.ref
        )
    GROUP BY t.DivisionCode, r.ref
    HAVING ABS(SUM(t.AmountDC)) < 0.01
)
SELECT
    t.DivisionCode,
    t.ref AS InvoiceRef,
    t.TotalAmountDC,
    t.LineCount
FROM totals t
ORDER BY t.DivisionCode, t.ref;
GO

-- 2) Sample lines for one division: show debit and credit pairs (refs that net to zero)
--    Replace @DivisionCode and @SampleRef with a result from query 1 if you want a single example.
PRINT '========== 2. Sample lines for refs that net to zero (first 5 refs) ==========';
;WITH refs AS (
    SELECT DISTINCT DivisionCode, LTRIM(RTRIM(PaymentReference)) AS ref FROM exact.TransactionLines WHERE PaymentReference IS NOT NULL AND LTRIM(RTRIM(PaymentReference)) <> ''
    UNION
    SELECT DISTINCT DivisionCode, LTRIM(RTRIM(YourRef)) FROM exact.TransactionLines WHERE YourRef IS NOT NULL AND LTRIM(RTRIM(YourRef)) <> ''
    UNION
    SELECT DISTINCT DivisionCode, LTRIM(RTRIM(CAST(EntryNumber AS NVARCHAR(20)))) FROM exact.TransactionLines WHERE EntryNumber IS NOT NULL
),
net_zero_refs AS (
    SELECT t.DivisionCode, r.ref
    FROM exact.TransactionLines t
    INNER JOIN refs r ON r.DivisionCode = t.DivisionCode
        AND (LTRIM(RTRIM(ISNULL(t.PaymentReference,''))) = r.ref OR LTRIM(RTRIM(ISNULL(t.YourRef,''))) = r.ref OR LTRIM(RTRIM(ISNULL(CAST(t.EntryNumber AS NVARCHAR(20)),''))) = r.ref)
    GROUP BY t.DivisionCode, r.ref
    HAVING ABS(SUM(t.AmountDC)) < 0.01
),
top_refs AS (
    SELECT TOP (5) DivisionCode, ref FROM net_zero_refs ORDER BY DivisionCode, ref
)
SELECT
    tl.DivisionCode,
    tr.ref AS InvoiceRef,
    tl.EntryNumber,
    tl.PaymentReference,
    tl.YourRef,
    tl.AmountDC,
    tl.AccountName,
    tl.Status,
    tl.Date
FROM exact.TransactionLines tl
INNER JOIN top_refs tr
    ON tr.DivisionCode = tl.DivisionCode
    AND (
        LTRIM(RTRIM(ISNULL(tl.PaymentReference,''))) = tr.ref
        OR LTRIM(RTRIM(ISNULL(tl.YourRef,''))) = tr.ref
        OR LTRIM(RTRIM(ISNULL(CAST(tl.EntryNumber AS NVARCHAR(20)),''))) = tr.ref
    )
ORDER BY tr.DivisionCode, tr.ref, tl.AmountDC DESC;
GO

PRINT 'Done. Query 1 lists refs where lines net to zero. Query 2 shows the actual debit/credit lines for the first 5 such refs.';
