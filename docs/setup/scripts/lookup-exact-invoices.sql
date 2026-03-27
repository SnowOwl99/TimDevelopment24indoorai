-- Look up reminder invoice numbers in synced Exact PurchaseInvoices.
-- Run against the app database (same as L4b / Invoice Router).
-- Usage: Replace @refs with your invoice numbers (comma-separated or use the IN list below).
--
-- Example: Shorrock Trichem Ltd – invoices 1610773, 1598492, 1608285

DECLARE @ref1 NVARCHAR(100) = N'1610773'
DECLARE @ref2 NVARCHAR(100) = N'1598492'
DECLARE @ref3 NVARCHAR(100) = N'1608285'

SELECT
    pi.DivisionCode,
    d.DivisionName,
    pi.EntryNumber       AS ExactEntryNumber,
    LTRIM(RTRIM(pi.PaymentReference)) AS PaymentReference,
    LTRIM(RTRIM(pi.YourRef))         AS YourRef,
    pi.Status            AS ExactStatus,
    pi.InvoiceDate,
    pi.DueDate           AS ExactDueDate,
    pi.Amount            AS ExactAmount,
    pi.Currency          AS ExactCurrency,
    a.Name               AS SupplierName,
    a.Code               AS SupplierCode,
    pi.SourceKey         AS ExactSourceKey
FROM exact.PurchaseInvoices pi
LEFT JOIN exact.Divisions d ON d.DivisionCode = pi.DivisionCode
LEFT JOIN exact.Accounts a  ON a.ExactId = pi.Supplier AND a.DivisionCode = pi.DivisionCode
WHERE (
    LTRIM(RTRIM(ISNULL(pi.PaymentReference, N''))) IN (@ref1, @ref2, @ref3)
    OR LTRIM(RTRIM(ISNULL(pi.YourRef, N''))) IN (@ref1, @ref2, @ref3)
    OR CAST(pi.EntryNumber AS NVARCHAR(20)) IN (@ref1, @ref2, @ref3)
)
ORDER BY pi.DivisionCode, pi.InvoiceDate DESC;

-- Optional: also search by supplier name (e.g. Shorrock)
-- AND a.Name LIKE N'%Shorrock%'
