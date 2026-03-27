# Aggregator Database — Table Reference

> **Owner**: Chief IT (external)  
> **Access**: Read-only via L6 Aggregator API (ADR-0017)  
> **Server**: `77.72.150.27:1433` / `Aggregator` database  
> **Schema**: `analytics`

## Tables

### analytics.DnaReportProductSalesDaily

Daily aggregated sales data per venue/category/pricing/channel/payment combination.

| Column | Type | Description |
|--------|------|-------------|
| ReportDate | date | Sales date |
| VenueCode | nvarchar | Chief IT venue identifier (e.g. `MT DenHaag`) |
| VenueName | nvarchar | Human-readable venue name |
| VenueCity | nvarchar | City of the venue |
| CountryCode | nvarchar | ISO country code (e.g. `NL`, `BE`) |
| VenueOwnership | nvarchar | Ownership type (e.g. `Owned`, `Franchise`) |
| VenueOpeningDate | date | Date the venue opened |
| RevenueStatus | nvarchar | Revenue status classification |
| ExternalSource | nvarchar | External data source identifier |
| PaymentMethod | nvarchar | Payment method (e.g. `Cash`, `Card`, `Online`) |
| SalesChannel | nvarchar | Sales channel (e.g. `Walk-in`, `Online`, `Delivery`) |
| MainCategory | nvarchar | Top-level product category |
| SubCategory | nvarchar | Second-level product category |
| Pricing | nvarchar | Pricing tier |
| NetRevenue | decimal | Net revenue (excl. VAT) |
| Revenue | decimal | Gross revenue (incl. VAT) |
| Quantity | int | Number of items sold |
| RedeemedQuantity | int | Redeemed voucher quantity |
| ExpiredQuantity | int | Expired voucher quantity |
| OrderCount | int | Number of orders |
| Budget | decimal | Budget amount |

**Composite key**: All dimension columns together (no single PK).  
**Row count**: ~1M+ rows (growing daily).

---

### analytics.DnaReportProductSalesHourly

Same structure as daily but with hourly granularity.

| Column | Type | Description |
|--------|------|-------------|
| ReportDate | date | Sales date |
| ReportHour | int | Hour of day (0–23) |
| FullDateTime | datetime | Full timestamp |
| *(all remaining columns same as Daily)* | | |

**Row count**: ~10M+ rows.

---

### analytics.DnaReportProductDetailDaily

Product-level detail (includes `ProductName` and `UnifiedProductName`).

| Column | Type | Description |
|--------|------|-------------|
| ReportDate | date | Sales date |
| VenueCode | nvarchar | Venue identifier |
| VenueName | nvarchar | Venue name |
| VenueCity | nvarchar | City |
| CountryCode | nvarchar | Country code |
| VenueOwnership | nvarchar | Ownership type |
| VenueOpeningDate | date | Opening date |
| RevenueStatus | nvarchar | Revenue status |
| ExternalSource | nvarchar | External source |
| ProductName | nvarchar | Product name as recorded at POS |
| UnifiedProductName | nvarchar | Normalised product name |
| MainCategory | nvarchar | Main category |
| SubCategory | nvarchar | Sub category |
| Pricing | nvarchar | Pricing tier |
| NetRevenue | decimal | Net revenue |
| Revenue | decimal | Gross revenue |
| Quantity | int | Quantity sold |
| RedeemedQuantity | int | Redeemed vouchers |
| ExpiredQuantity | int | Expired vouchers |
| OrderCount | int | Order count |

**Row count**: ~5M+ rows.

---

## Schema Ownership

These tables are **owned and managed by Chief IT**. We have **read-only** access. If column names or types change, the L6 Aggregator API column whitelists and Pydantic models must be updated.
