"""SQL queries for product-sales-daily."""

COLUMNS_ALLOWED = {
    "ReportDate", "VenueCode", "VenueName", "VenueCity", "CountryCode",
    "VenueOwnership", "VenueOpeningDate", "RevenueStatus", "ExternalSource",
    "PaymentMethod", "SalesChannel", "MainCategory", "SubCategory", "Pricing",
    "NetRevenue", "Revenue", "Quantity", "RedeemedQuantity", "ExpiredQuantity",
    "OrderCount", "Budget",
}

TABLE = "analytics.DnaReportProductSalesDaily"

REVENUE_DAILY = """
    SELECT
        ReportDate,
        VenueCode,
        VenueName,
        CountryCode,
        SUM(Revenue)    AS Revenue,
        SUM(NetRevenue) AS NetRevenue,
        SUM(Quantity)   AS Quantity,
        SUM(OrderCount) AS OrderCount,
        SUM(Budget)     AS Budget
    FROM analytics.DnaReportProductSalesDaily
    {where}
    GROUP BY ReportDate, VenueCode, VenueName, CountryCode
    ORDER BY ReportDate, VenueCode
"""

REVENUE_DAILY_BY_CATEGORY = """
    SELECT
        ReportDate,
        VenueCode,
        VenueName,
        MainCategory,
        SUM(Revenue)    AS Revenue,
        SUM(NetRevenue) AS NetRevenue,
        SUM(Quantity)   AS Quantity,
        SUM(OrderCount) AS OrderCount,
        SUM(Budget)     AS Budget
    FROM analytics.DnaReportProductSalesDaily
    {where}
    GROUP BY ReportDate, VenueCode, VenueName, MainCategory
    ORDER BY ReportDate, VenueCode, MainCategory
"""

REVENUE_BY_VENUE = """
    SELECT
        VenueCode,
        VenueName,
        CountryCode,
        VenueOwnership,
        RevenueStatus,
        SUM(Revenue)    AS Revenue,
        SUM(NetRevenue) AS NetRevenue,
        SUM(Budget)     AS Budget,
        SUM(Quantity)   AS Quantity,
        SUM(OrderCount) AS OrderCount
    FROM analytics.DnaReportProductSalesDaily
    {where}
    GROUP BY VenueCode, VenueName, CountryCode, VenueOwnership, RevenueStatus
    ORDER BY VenueCode
"""

REVENUE_COMPARISON = """
    SELECT
        VenueCode,
        VenueName,
        SUM(CASE WHEN ReportDate >= :curr_from AND ReportDate <= :curr_to
                 THEN Revenue ELSE 0 END) AS current_revenue,
        SUM(CASE WHEN ReportDate >= :prev_from AND ReportDate <= :prev_to
                 THEN Revenue ELSE 0 END) AS previous_revenue,
        SUM(CASE WHEN ReportDate >= :curr_from AND ReportDate <= :curr_to
                 THEN NetRevenue ELSE 0 END) AS current_net_revenue,
        SUM(CASE WHEN ReportDate >= :prev_from AND ReportDate <= :prev_to
                 THEN NetRevenue ELSE 0 END) AS previous_net_revenue,
        SUM(CASE WHEN ReportDate >= :curr_from AND ReportDate <= :curr_to
                 THEN Quantity ELSE 0 END) AS current_quantity,
        SUM(CASE WHEN ReportDate >= :prev_from AND ReportDate <= :prev_to
                 THEN Quantity ELSE 0 END) AS previous_quantity,
        SUM(CASE WHEN ReportDate >= :curr_from AND ReportDate <= :curr_to
                 THEN OrderCount ELSE 0 END) AS current_orders,
        SUM(CASE WHEN ReportDate >= :prev_from AND ReportDate <= :prev_to
                 THEN OrderCount ELSE 0 END) AS previous_orders
    FROM analytics.DnaReportProductSalesDaily
    WHERE ReportDate >= :prev_from AND ReportDate <= :curr_to
    {extra_conditions}
    GROUP BY VenueCode, VenueName
    ORDER BY VenueCode
"""
