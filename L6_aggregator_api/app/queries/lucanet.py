"""SQL queries for the LucaNet BI database.

LucaNet #4042 exports a star schema into 12 tables:
  - Facts          (9.4M rows, heap — no indexes)
  - AccountStructure, OrganisationStructure, Period, DataLevel,
    AdjustmentLevel, TransactionTypeStructure, PartnerStructure,
    ExchangeRate, Workspace, MetaInfo, Prefix

Direct fact queries are DEPRECATED — financial reporting now uses
pre-aggregated lucanet.* tables in L5a (see L4a finance.py).
Only extraction queries (EXTRACT_*) are used by the sync pipeline.
Dimension queries remain in use for dropdown population via L4b.
"""

# ---------------------------------------------------------------------------
# Discovery (generic, used by /lucanet/tables and /lucanet/columns)
# ---------------------------------------------------------------------------

DISCOVER_TABLES = """
    SELECT
        s.name AS schema_name,
        t.name AS table_name,
        SUM(p.rows) AS row_count
    FROM sys.tables t
    INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
    LEFT JOIN sys.partitions p ON t.object_id = p.object_id AND p.index_id IN (0, 1)
    GROUP BY s.name, t.name
    ORDER BY s.name, t.name
"""

DISCOVER_COLUMNS = """
    SELECT
        s.name  AS schema_name,
        t.name  AS table_name,
        c.name  AS column_name,
        tp.name AS data_type,
        c.max_length,
        c.is_nullable
    FROM sys.columns c
    INNER JOIN sys.tables  t  ON c.object_id = t.object_id
    INNER JOIN sys.schemas s  ON t.schema_id = s.schema_id
    INNER JOIN sys.types   tp ON c.user_type_id = tp.user_type_id
    ORDER BY s.name, t.name, c.column_id
"""

TABLE_PREVIEW = """
    SELECT TOP (:row_limit) *
    FROM [{schema}].[{table}]
"""

# ---------------------------------------------------------------------------
# Dimension reference data (small tables, fully cacheable)
# ---------------------------------------------------------------------------

ALL_ORGANISATIONS = """
    SELECT
        OrganisationElementID,
        OrganisationElementName,
        AccountingOrConsolidationArea,
        SourceType,
        ReportingEntityID,
        DefaultTransactionCurrency,
        OrganisationLevel1ID,
        OrganisationLevel1,
        OrganisationLevel2ID,
        OrganisationLevel2,
        OrganisationLevel3ID,
        OrganisationLevel3
    FROM dbo.OrganisationStructure
    ORDER BY OrganisationElementName
"""

ALL_ACCOUNTS = """
    SELECT
        WorkspaceID,
        ReportElementID,
        AccountName,
        BalanceType,
        IsFormula,
        IsTotalLine,
        AccountLevel1ID, AccountLevel1,
        AccountLevel2ID, AccountLevel2,
        AccountLevel3ID, AccountLevel3,
        AccountLevel4ID, AccountLevel4,
        AccountLevel5ID, AccountLevel5
    FROM dbo.AccountStructure
    ORDER BY WorkspaceID, AccountName
"""

ALL_PERIODS = """
    SELECT
        PeriodID,
        Month,
        Year,
        Quarter,
        Semester,
        MonthName,
        QuarterName
    FROM dbo.Period
    ORDER BY PeriodID
"""

ALL_DATA_LEVELS = """
    SELECT
        DataLevelID,
        DataLevelName,
        DataLevelType,
        PeriodFrom,
        PeriodTo,
        IsClosed,
        IsArchived
    FROM dbo.DataLevel
    ORDER BY DataLevelName
"""

ALL_ADJUSTMENT_LEVELS = """
    SELECT
        AdjustmentLevelID,
        AdjustmentLevelName,
        AdjustmentLevelType,
        AdjustmentLevelOrder
    FROM dbo.AdjustmentLevel
    ORDER BY AdjustmentLevelOrder
"""

ALL_WORKSPACES = """
    SELECT
        WorkspaceID,
        WorkspaceName,
        Type,
        TransactionTypeCategoryID
    FROM dbo.Workspace
    ORDER BY WorkspaceID
"""

ALL_TRANSACTION_TYPES = """
    SELECT
        StructureTransactionTypeID,
        TransactionTypeID,
        TransactionTypeName,
        IsDefaultTransactionType,
        TransactionTypeType
    FROM dbo.TransactionTypeStructure
    ORDER BY TransactionTypeName
"""

ALL_PARTNERS = """
    SELECT
        PartnerID,
        PartnerName,
        IsDefaultPartner,
        PartnerLevel1, PartnerLevel2, PartnerLevel3
    FROM dbo.PartnerStructure
    ORDER BY PartnerName
"""

ALL_EXCHANGE_RATES = """
    SELECT
        ExchangeRateTableName,
        DataLevelID,
        PeriodID,
        TransactionCurrencyName,
        DisplayCurrencyName,
        ClosingExchangeRate,
        AverageExchangeRate
    FROM dbo.ExchangeRate
    ORDER BY PeriodID, TransactionCurrencyName
"""

LAST_EXPORT_INFO = """
    SELECT TOP 1
        ExportID,
        ExportStart,
        ExportEnd,
        ExportDuration,
        ExportUser,
        ExportLineQuantity,
        LucaNetDatabaseName
    FROM dbo.MetaInfo
    WHERE ExportStart IS NOT NULL
    ORDER BY ExportID DESC
"""

# ---------------------------------------------------------------------------
# Extraction queries (for nightly sync pipeline — full dumps, no aggregation)
# ---------------------------------------------------------------------------

EXTRACT_EXPORT_INFO = """
    SELECT TOP 1
        ExportID,
        ExportStart,
        ExportEnd,
        ExportDuration,
        ExportUser,
        ExportLineQuantity,
        LucaNetDatabaseName
    FROM dbo.MetaInfo
    WHERE ExportStart IS NOT NULL
    ORDER BY ExportID DESC
"""

EXTRACT_FACTS_BY_PERIOD = """
    SELECT
        ReportElementID,
        DataLevelID,
        AdjustmentLevelID,
        PartnerID,
        TransactionTypeID,
        OrganisationElementID,
        PeriodID,
        DisplayCurrency,
        TransactionCurrency,
        StructureTransactionTypeID,
        Value,
        ReportElementName,
        DataLevelName,
        AdjustmentLevelName,
        OrganisationElementName,
        PartnerName,
        TransactionTypeName
    FROM dbo.Facts
    WHERE PeriodID = :period_id
"""

EXTRACT_FACTS_COUNT_BY_PERIOD = """
    SELECT COUNT(*) AS row_count, SUM(Value) AS value_sum
    FROM dbo.Facts
    WHERE PeriodID = :period_id
"""

EXTRACT_FACTS_TOTAL_COUNT = """
    SELECT COUNT(*) AS row_count, SUM(Value) AS value_sum
    FROM dbo.Facts
"""

EXTRACT_ALL_ACCOUNTS = """
    SELECT
        WorkspaceID,
        ReportElementID,
        AccountName,
        BalanceType,
        IsFormula,
        IsTotalLine,
        ParentID,
        ParentName,
        AccountLevel1ID, AccountLevel1,
        AccountLevel2ID, AccountLevel2,
        AccountLevel3ID, AccountLevel3,
        AccountLevel4ID, AccountLevel4,
        AccountLevel5ID, AccountLevel5,
        AccountLevel6ID, AccountLevel6,
        AccountLevel7ID, AccountLevel7
    FROM dbo.AccountStructure
"""

EXTRACT_ALL_ORGANISATIONS = """
    SELECT
        OrganisationElementID,
        OrganisationElementName,
        AccountingOrConsolidationArea,
        SourceType,
        ReportingEntityID,
        DefaultTransactionCurrency,
        ParentID,
        ParentName,
        OrganisationLevel1ID, OrganisationLevel1,
        OrganisationLevel2ID, OrganisationLevel2,
        OrganisationLevel3ID, OrganisationLevel3
    FROM dbo.OrganisationStructure
"""

EXTRACT_ALL_PERIODS = """
    SELECT PeriodID, Month, Year, Quarter, Semester, MonthName, QuarterName
    FROM dbo.Period
"""

EXTRACT_ALL_DATA_LEVELS = """
    SELECT DataLevelID, DataLevelName, DataLevelType, PeriodFrom, PeriodTo, IsClosed, IsArchived
    FROM dbo.DataLevel
"""

EXTRACT_ALL_ADJUSTMENT_LEVELS = """
    SELECT AdjustmentLevelID, AdjustmentLevelName, AdjustmentLevelType, AdjustmentLevelOrder
    FROM dbo.AdjustmentLevel
"""

EXTRACT_ALL_WORKSPACES = """
    SELECT WorkspaceID, WorkspaceName, Type, TransactionTypeCategoryID
    FROM dbo.Workspace
"""

EXTRACT_ALL_TRANSACTION_TYPES = """
    SELECT StructureTransactionTypeID, TransactionTypeID, TransactionTypeName,
           IsDefaultTransactionType, TransactionTypeType
    FROM dbo.TransactionTypeStructure
"""

EXTRACT_ALL_PARTNERS = """
    SELECT PartnerID, PartnerName, IsDefaultPartner, PartnerLevel1, PartnerLevel2, PartnerLevel3
    FROM dbo.PartnerStructure
"""

EXTRACT_ALL_EXCHANGE_RATES = """
    SELECT ExchangeRateTableName, DataLevelID, PeriodID,
           TransactionCurrencyName, DisplayCurrencyName,
           ClosingExchangeRate, AverageExchangeRate
    FROM dbo.ExchangeRate
"""

EXTRACT_SCHEMA_INFO = """
    SELECT
        t.name AS table_name,
        COUNT(c.column_id) AS column_count,
        STRING_AGG(c.name, ',') WITHIN GROUP (ORDER BY c.column_id) AS column_names
    FROM sys.tables t
    INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
    INNER JOIN sys.columns c ON t.object_id = c.object_id
    WHERE s.name = 'dbo'
    GROUP BY t.name
    ORDER BY t.name
"""
