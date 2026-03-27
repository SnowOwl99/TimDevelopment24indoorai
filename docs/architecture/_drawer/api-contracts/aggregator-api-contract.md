# Aggregator API Contract

Domain contract for aggregator revenue and product data.

## Overview

The aggregator domain provides access to external sales/revenue data from the Chief IT Aggregator Database. Data flows through four layers:

- **L6 Aggregator API** -- custom SQL query service against the Aggregator DB (ADR-0017)
- **L4b Data Access** -- normalizes venue codes, caches responses in Redis
- **L4a App Services** -- computes KPIs, trends, deltas, and cross-domain metrics
- **L3 Gateway** -- enforces session auth, RBAC, and venue scope; routes to L4b or L4a

## Permission

All aggregator endpoints require `aggregator.read`.

## Venue Scope Enforcement

L3 resolves the user's accessible aggregator venue codes from their access profile:

1. If `scope.all = true` (admin/global user), no venue filter is applied.
2. Otherwise, L3 calls L4a `getUserAccessibleOfficeIds(userId, 'aggregator')` which returns the user's `SourceVenueId` values from `um.VenueMappings` where `SourceSystem = 'aggregator'`.
3. If the frontend sends a `venue_codes` query parameter, L3 intersects it with the user's allowed set. The user can narrow but never widen their scope.
4. If the intersection is empty (no valid venues), the endpoint returns empty results immediately.

## Endpoints — Direct Data (L3 -> L4b -> L6)

### GET /api/aggregator/venues

Distinct venues from the Aggregator DB, filtered to the user's scope.

| Parameter | Required | Description |
|-----------|----------|-------------|
| venue_codes | No | Comma-separated venue codes to filter |

Response:

```json
{
  "venues": [
    { "venue_code": "MT Almelo", "venue_name": "Monkey Town Almelo", "venue_city": "Almelo", "country_code": "NL" }
  ],
  "total": 45,
  "cached": false
}
```

### GET /api/aggregator/revenue/daily

Daily revenue per venue (aggregated). Venue codes are normalized to internal codes via `um.VenueMappings`.

| Parameter | Required | Description |
|-----------|----------|-------------|
| date_from | Yes | Start date YYYY-MM-DD |
| date_to | Yes | End date YYYY-MM-DD |
| venue_codes | No | Comma-separated filter |
| refresh | No | Bypass cache (default false) |

Response:

```json
{
  "data": [
    {
      "date": "2026-02-20",
      "aggregator_venue_code": "MT Almelo",
      "venue_code": "ALM",
      "venue_name": "MT Almelo",
      "region": "ZUID",
      "revenue": 5047.00,
      "net_revenue": 5275.28,
      "quantity": 1505,
      "order_count": 768,
      "budget": 233308.00
    }
  ],
  "total": 353,
  "venue_mapping_loaded": true,
  "cached": false
}
```

### GET /api/aggregator/revenue/hourly

Hourly revenue per venue. Same parameters as daily, same venue normalization.

### GET /api/aggregator/revenue/by-venue

Total revenue per venue over a date range.

| Parameter | Required | Description |
|-----------|----------|-------------|
| date_from | Yes | Start date |
| date_to | Yes | End date |
| venue_codes | No | Filter |
| country | No | ISO country code |
| ownership | No | Ownership type |
| refresh | No | Bypass cache |

### GET /api/aggregator/revenue/daily-by-category

Daily revenue broken down by product category.

| Parameter | Required | Description |
|-----------|----------|-------------|
| date_from | Yes | Start date |
| date_to | Yes | End date |
| venue_codes | No | Filter |
| country | No | ISO country code |
| main_category | No | Category filter (e.g. F&B) |
| refresh | No | Bypass cache |

### GET /api/aggregator/revenue/comparison

Period-over-period revenue comparison.

| Parameter | Required | Description |
|-----------|----------|-------------|
| curr_from | Yes | Current period start |
| curr_to | Yes | Current period end |
| prev_from | Yes | Previous period start |
| prev_to | Yes | Previous period end |
| venue_codes | No | Filter |
| country | No | ISO country code |
| refresh | No | Bypass cache |

### GET /api/aggregator/products/top

Top N products by revenue.

| Parameter | Required | Description |
|-----------|----------|-------------|
| date_from | Yes | Start date |
| date_to | Yes | End date |
| venue_codes | No | Filter |
| country | No | ISO country code |
| top_n | No | Number of products (default 50, max 500) |
| main_category | No | Category filter |
| refresh | No | Bypass cache |

## Endpoints — Computed Analytics (L3 -> L4a -> L4b -> L6)

### GET /api/aggregator/analytics/revenue-kpis

High-level revenue KPIs computed from daily-by-venue data.

| Parameter | Required | Description |
|-----------|----------|-------------|
| date_from | Yes | Start date |
| date_to | Yes | End date |
| venue_codes | No | Filter |

Response:

```json
{
  "total_revenue": 1495636.26,
  "total_net_revenue": 1324959.55,
  "avg_revenue_per_venue": 33236.36,
  "avg_daily_revenue": 186954.53,
  "venue_count": 45,
  "day_count": 8,
  "total_quantity": 403535,
  "total_order_count": 189716
}
```

### GET /api/aggregator/analytics/revenue-trend

Daily revenue trend with rolling moving average.

Response:

```json
{
  "trend": [
    { "date": "2026-02-20", "revenue": 302679.85, "moving_avg_7d": 302679.85 },
    { "date": "2026-02-21", "revenue": 383265.73, "moving_avg_7d": 342972.79 }
  ],
  "total_days": 8
}
```

### GET /api/aggregator/analytics/comparison-deltas

Aggregated absolute and percentage deltas between two periods.

| Parameter | Required | Description |
|-----------|----------|-------------|
| curr_from | Yes | Current period start |
| curr_to | Yes | Current period end |
| prev_from | Yes | Previous period start |
| prev_to | Yes | Previous period end |
| venue_codes | No | Filter |

Response:

```json
{
  "current_revenue": 1495636.26,
  "previous_revenue": 1879551.20,
  "delta": -383914.94,
  "delta_pct": -20.43,
  "current_net_revenue": 1324959.55,
  "previous_net_revenue": 1704132.88,
  "net_delta": -379173.33,
  "net_delta_pct": -22.25,
  "current_orders": 189716,
  "previous_orders": 245474,
  "venue_count": 45
}
```

### GET /api/aggregator/analytics/productivity

Cross-domain metric: revenue per employee / per FTE. Combines aggregator revenue with workforce stats.

Response:

```json
{
  "total_revenue": 1495636.26,
  "active_employees": 563,
  "fte_count": 457.44,
  "revenue_per_employee": 2656.55,
  "revenue_per_fte": 3269.60
}
```

## Caching Behavior

- L4b caches aggregator responses in Redis (L5b)
- **Venues**: TTL 1 hour
- **Aggregated endpoints** (revenue, products): TTL 15 minutes
- **Analytics** (computed by L4a): not cached at L4a; underlying L4b data is cached
- All endpoints accept `refresh=true` to bypass cache

## Venue Code Normalization

L4b enriches every response row with internal venue identifiers by joining `um.VenueMappings` (SourceSystem = 'aggregator') with `um.Venues`:

| Aggregator field | Normalized field | Source |
|-----------------|-----------------|--------|
| VenueCode | venue_code | um.Venues.Code |
| VenueName | venue_name | um.Venues.Name |
| (none) | region | um.Venues.Region |

The original aggregator code is preserved as `aggregator_venue_code` (daily/hourly) or `VenueCode` (other endpoints).

## Error Responses

| Status | Meaning |
|--------|---------|
| 400 | Missing required parameters |
| 401 | No session or expired session |
| 403 | Missing aggregator.read permission |
| 500 | Internal error |
| 502 | L4b received error from L6 |
| 503 | L4b or L6 unreachable |

## Cross-Layer Path Summary

| L3 route | L4 handler | L6 endpoint | Tables touched |
|----------|-----------|-------------|----------------|
| /api/aggregator/venues | L4b aggregator_db.list_aggregator_venues | L6 /venues/distinct | analytics.* (via L6), um.VenueMappings (cache key) |
| /api/aggregator/revenue/daily | L4b aggregator_db.get_daily_revenue_by_venue | L6 /revenue/daily | analytics.DnaReportProductSalesDaily, um.VenueMappings, um.Venues |
| /api/aggregator/revenue/hourly | L4b aggregator_db.get_hourly_revenue_by_venue | L6 /revenue/hourly | analytics.DnaReportProductSalesHourly, um.VenueMappings, um.Venues |
| /api/aggregator/revenue/by-venue | L4b aggregator_db.get_revenue_by_venue | L6 /revenue/by-venue | analytics.DnaReportProductSalesDaily, um.VenueMappings, um.Venues |
| /api/aggregator/revenue/daily-by-category | L4b aggregator_db.get_revenue_daily_by_category | L6 /revenue/daily-by-category | analytics.DnaReportProductSalesDaily, um.VenueMappings, um.Venues |
| /api/aggregator/revenue/comparison | L4b aggregator_db.get_revenue_comparison | L6 /revenue/comparison | analytics.DnaReportProductSalesDaily, um.VenueMappings, um.Venues |
| /api/aggregator/products/top | L4b aggregator_db.get_top_products | L6 /products/top | analytics.DnaReportProductDetailDaily |
| /api/aggregator/analytics/revenue-kpis | L4a aggregator_analytics.revenue_kpis -> L4b | (via L4b) | (via L4b) |
| /api/aggregator/analytics/revenue-trend | L4a aggregator_analytics.revenue_trend -> L4b | (via L4b) | (via L4b) |
| /api/aggregator/analytics/comparison-deltas | L4a aggregator_analytics.comparison_deltas -> L4b | (via L4b) | (via L4b) |
| /api/aggregator/analytics/productivity | L4a aggregator_analytics.productivity -> L4b | (via L4b) | (via L4b) + workforce.* |

## Related Documentation

- ADR-0017: [ADR-0017-aggregator-api-custom-sql-replacement.md](../../adrs/ADR-0017-aggregator-api-custom-sql-replacement.md)
- Aggregator table reference: [aggregator-tables.md](../../architecture/data/aggregator-tables.md)
- L6 API docs: [L6_aggregator_api/README.md](../../../../L6_aggregator_api/README.md)
- OpenAPI specs: `shared/contracts/openapi/gateway.yaml`, `data-access.yaml`, `app-services.yaml`
