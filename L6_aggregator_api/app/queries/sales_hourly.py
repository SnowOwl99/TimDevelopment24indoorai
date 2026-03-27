"""SQL queries for product-sales-hourly."""

COLUMNS_ALLOWED = {
    "ReportDate", "ReportHour", "FullDateTime",
    "VenueCode", "VenueName", "VenueCity", "CountryCode",
    "VenueOwnership", "VenueOpeningDate", "RevenueStatus", "ExternalSource",
    "PaymentMethod", "SalesChannel", "MainCategory", "SubCategory", "Pricing",
    "NetRevenue", "Revenue", "Quantity", "RedeemedQuantity", "ExpiredQuantity",
    "OrderCount", "Budget",
}

TABLE = "analytics.DnaReportProductSalesHourly"

REVENUE_HOURLY = """
    SELECT
        ReportDate,
        ReportHour,
        VenueCode,
        VenueName,
        SUM(Revenue)    AS Revenue,
        SUM(NetRevenue) AS NetRevenue,
        SUM(Quantity)   AS Quantity,
        SUM(OrderCount) AS OrderCount
    FROM analytics.DnaReportProductSalesHourly
    {where}
    GROUP BY ReportDate, ReportHour, VenueCode, VenueName
    ORDER BY ReportDate, ReportHour, VenueCode
"""
