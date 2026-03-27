"""SQL queries for venue reference data."""

DISTINCT_VENUES = """
    SELECT DISTINCT
        VenueCode,
        VenueName,
        VenueCity,
        CountryCode,
        VenueOwnership,
        VenueOpeningDate
    FROM analytics.DnaReportProductSalesDaily
    ORDER BY VenueCode
"""
