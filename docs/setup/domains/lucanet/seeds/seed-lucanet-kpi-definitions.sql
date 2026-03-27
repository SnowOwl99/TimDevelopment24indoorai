-- =============================================================================
-- LucaNet KPI Definition Seed Data
-- =============================================================================
-- Populates lucanet.KpiDefinition with KPI mappings.
-- Reviewed and confirmed by CFO (2026-03-16).
--
-- ComputationType:
--   SUM     = direct SUM(Value) from Facts matching the filter
--   DERIVED = computed from other KPIs (handled in application logic)
--
-- AccountFilter: comma-separated Level2Name values from LucaNet AccountStructure.
--   The aggregation worker matches Facts rows whose AccountHierarchy.Level2Name
--   is IN the comma-separated list.
--
-- Data Levels (confirmed by Finance):
--   Actuals  = 1201
--   Budget   = 2600008
--   Forecast = varies per month (e.g. FY26 LE 1+11 = 2631990)
--
-- Excluded workspaces: NB
-- =============================================================================

USE [24Indoor]
GO

PRINT 'Seeding LucaNet KPI definitions (CFO-confirmed)...'

DELETE FROM lucanet.KpiDefinition;

INSERT INTO lucanet.KpiDefinition (KpiCode, KpiName, KpiCategory, ComputationType, WorkspaceFilter, AccountFilter, SignConvention, SortOrder, Description)
VALUES
-- =========================================================================
-- P&L KPIs (Workspace: WV)
-- =========================================================================
('REVENUE',        'Revenue',              'P&L',      'SUM',     'WV',    'Omzet',         -1, 10,  'Total revenue (credit-normal, sign inverted for display)'),
('COGS',           'Cost of Goods Sold',   'P&L',      'SUM',     'WV',    'Kostprijs',      1, 20,  'Direct costs of goods/services sold'),
('GROSS_PROFIT',   'Gross Profit',         'P&L',      'DERIVED', NULL,    NULL,              1, 30,  'REVENUE - COGS'),
('OPEX',           'Operating Expenses',   'P&L',      'SUM',     'WV',    'Bedrijfskosten', 1, 40,  'Operating expenses excluding COGS'),
('EBITDA',         'EBITDA',               'P&L',      'DERIVED', NULL,    NULL,              1, 50,  'GROSS_PROFIT - OPEX'),
('DEPRECIATION',   'Depreciation & Amort', 'P&L',      'SUM',     'WV',    'Afschrijving',   1, 55,  'Depreciation and amortization'),
('EBIT',           'EBIT',                 'P&L',      'DERIVED', NULL,    NULL,              1, 60,  'EBITDA - DEPRECIATION'),
('NET_PROFIT',     'Net Profit',           'P&L',      'SUM',     'WV',    NULL,             -1, 70,  'Bottom line — all WV accounts summed (confirmed by CFO)'),

-- =========================================================================
-- Margin KPIs (derived)
-- =========================================================================
('GROSS_MARGIN_PCT',   'Gross Margin %',     'Margins',  'DERIVED', NULL,   NULL,  1, 100, 'GROSS_PROFIT / REVENUE * 100'),
('EBITDA_MARGIN_PCT',  'EBITDA Margin %',    'Margins',  'DERIVED', NULL,   NULL,  1, 110, 'EBITDA / REVENUE * 100'),
('NET_PROFIT_MARGIN',  'Net Profit Margin %','Margins',  'DERIVED', NULL,   NULL,  1, 120, 'NET_PROFIT / REVENUE * 100'),

-- =========================================================================
-- Balance Sheet KPIs (Workspace: Balans)
-- Note: ACTIVA should always equal PASSIVA
-- =========================================================================
('TOTAL_ASSETS',       'Total Assets',       'Balance',  'SUM',    'Balans','ACTIVA',          1, 200, 'Total assets (debit-normal)'),
('TOTAL_LIABILITIES',  'Total Liabilities',  'Balance',  'SUM',    'Balans','PASSIVA',        -1, 210, 'Total liabilities (credit-normal)'),
('TOTAL_EQUITY',       'Total Equity',       'Balance',  'SUM',    'Balans','Eigen Vermogen', -1, 220, 'Shareholders equity (credit-normal)'),

('CURRENT_ASSETS',     'Current Assets',     'Balance',  'SUM',    'Balans',
    'Inventory,Accounts Receivables,Intercompany Receivables,Taxes and Social Security Receivables,Other Receivables,Cash and Cash Equivalents',
    1, 225, 'Sum of short-term asset groups'),

('CURRENT_LIABILITIES','Current Liabilities','Balance',  'SUM',    'Balans',
    'Repayments < 1 Year,Trade Payables,Intercompany Payables,Taxes and Social Security Payables,Personnel Related Payables,Other Payables,Differences Participation',
    -1, 226, 'Sum of short-term liability groups (credit-normal)'),

('NON_CURRENT_LIABILITIES','Non-current Liabilities','Balance','SUM','Balans',
    'Bank Loans,Vendor Loans,Related Parties Loans,Other Loans,Intercompany Loans (Payable)',
    -1, 227, 'Sum of long-term debt groups (credit-normal)'),

('WORKING_CAPITAL',    'Working Capital',     'Balance',  'DERIVED', NULL,   NULL,  1, 230, 'CURRENT_ASSETS - CURRENT_LIABILITIES'),

-- =========================================================================
-- Ratio KPIs (derived)
-- =========================================================================
('DEBT_TO_EQUITY',     'Debt to Equity',     'Ratios',   'DERIVED', NULL,   NULL,  1, 300, 'NON_CURRENT_LIABILITIES / TOTAL_EQUITY'),
('CURRENT_RATIO',      'Current Ratio',      'Ratios',   'DERIVED', NULL,   NULL,  1, 310, 'CURRENT_ASSETS / CURRENT_LIABILITIES'),

-- =========================================================================
-- Cash Flow KPIs (Workspace: CF)
-- =========================================================================
('OPERATING_CF',       'Operating Cash Flow', 'CashFlow', 'SUM',   'CF',   'Operationeel',    1, 400, 'Cash from operations'),
('INVESTING_CF',       'Investing Cash Flow', 'CashFlow', 'SUM',   'CF',   'Investering',     1, 410, 'Cash from investing'),
('FINANCING_CF',       'Financing Cash Flow', 'CashFlow', 'SUM',   'CF',   'Financiering',    1, 420, 'Cash from financing'),
('NET_CASH_FLOW',      'Net Cash Flow',       'CashFlow', 'DERIVED',NULL,   NULL,              1, 430, 'OPERATING_CF + INVESTING_CF + FINANCING_CF');

PRINT 'Seeded 25 KPI definitions (CFO-confirmed 2026-03-16).'
PRINT ''
PRINT 'Data Levels:'
PRINT '  Actuals  = 1201'
PRINT '  Budget   = 2600008'
PRINT '  Forecast = varies per month (e.g. FY26 LE 1+11 = 2631990)'
PRINT ''
PRINT 'Excluded workspaces: NB'
PRINT ''
PRINT 'New KPIs added from CFO review:'
PRINT '  CURRENT_ASSETS        (6 Level2 groups)'
PRINT '  CURRENT_LIABILITIES   (7 Level2 groups)'
PRINT '  NON_CURRENT_LIABILITIES (5 Level2 groups)'
PRINT ''
PRINT 'Changed from original:'
PRINT '  DEBT_TO_EQUITY formula: NON_CURRENT_LIABILITIES / TOTAL_EQUITY (was Total Liabilities)'
GO
