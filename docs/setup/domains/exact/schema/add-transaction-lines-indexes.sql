/**
 * Migration: Add performance indexes for finance dashboard queries
 *
 * Covers:
 *   - Open-item creditor/debtor balance queries (Status + DivisionCode + AccountCode)
 *   - Creditor/debtor aging buckets (GLAccountCode + Status + DueDate)
 *   - Debtor list queries (IsSales filtered index)
 *
 * Idempotent: safe to run multiple times.
 */

-- Covering index for open-item balance subquery (creditors/debtors list pages)
-- Filters Status=20 (open), groups by DivisionCode+AccountCode, sums AmountDC
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_EX_TransactionLines_Status_Div_Acct'
      AND object_id = OBJECT_ID('exact.TransactionLines')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_EX_TransactionLines_Status_Div_Acct
        ON exact.TransactionLines (Status, DivisionCode, AccountCode)
        INCLUDE (AmountDC);
    PRINT 'Created IX_EX_TransactionLines_Status_Div_Acct';
END
ELSE
    PRINT 'IX_EX_TransactionLines_Status_Div_Acct already exists';
GO

-- Composite filtered index for open transaction lines by GL account
-- Covers aging-detailed, payment-plan upcoming, and creditor/debtor balance queries
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_EX_TransactionLines_GL_Status_Due'
      AND object_id = OBJECT_ID('exact.TransactionLines')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_EX_TransactionLines_GL_Status_Due
        ON exact.TransactionLines (GLAccountCode, Status, DueDate)
        INCLUDE (DivisionCode, AccountCode, AccountName, AmountDC, Currency, EntryID, InvoiceNumber);
    PRINT 'Created IX_EX_TransactionLines_GL_Status_Due';
END
ELSE
    PRINT 'IX_EX_TransactionLines_GL_Status_Due already exists';
GO

-- Filtered index for debtors (IsSales = 1) — matches existing IX_EX_Accounts_IsSupplier
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_EX_Accounts_IsSales'
      AND object_id = OBJECT_ID('exact.Accounts')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_EX_Accounts_IsSales
        ON exact.Accounts (IsSales)
        WHERE IsSales = 1;
    PRINT 'Created IX_EX_Accounts_IsSales';
END
ELSE
    PRINT 'IX_EX_Accounts_IsSales already exists';
GO
