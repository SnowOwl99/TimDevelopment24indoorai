"""SQL queries for product-detail-daily."""

COLUMNS_ALLOWED = {
    "ReportDate", "VenueCode", "VenueName", "VenueCity", "CountryCode",
    "VenueOwnership", "VenueOpeningDate", "RevenueStatus", "ExternalSource",
    "ProductName", "UnifiedProductName", "MainCategory", "SubCategory", "Pricing",
    "NetRevenue", "Revenue", "Quantity", "RedeemedQuantity", "ExpiredQuantity",
    "OrderCount",
}

TABLE = "analytics.DnaReportProductDetailDaily"

TOP_PRODUCTS = """
    SELECT TOP (:top_n)
        UnifiedProductName,
        MainCategory,
        SubCategory,
        SUM(Revenue)    AS Revenue,
        SUM(NetRevenue) AS NetRevenue,
        SUM(Quantity)   AS Quantity,
        SUM(OrderCount) AS OrderCount
    FROM analytics.DnaReportProductDetailDaily
    {where}
    GROUP BY UnifiedProductName, MainCategory, SubCategory
    ORDER BY Revenue DESC
"""
