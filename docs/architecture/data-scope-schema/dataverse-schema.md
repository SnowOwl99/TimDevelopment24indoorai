# Dataverse Schema

Visual schema of all data stores, service layers, and how they connect.

## System Layer Architecture

```mermaid
graph TB
    subgraph L0_L1 [Edge and Identity]
        Browser[L0 Browser]
        Entra[L1a Entra ID]
        FrontDoor[L1b Front Door / WAF]
    end

    subgraph L2 [Frontend]
        NextJS[L2 Next.js App]
    end

    subgraph L3 [Gateway]
        Gateway[L3 Gateway<br/>Express.js]
    end

    subgraph L4 [Application Services]
        L4a[L4a App Services<br/>FastAPI]
        L4b[L4b Data Access<br/>FastAPI]
    end

    subgraph L5 [Runtime and Stores]
        AppDB["L5a App DB<br/>(SQL Server)"]
        Redis[L5b Redis Cache]
        ASB[L5c Azure Service Bus]
        Workers[L5d Workers]
        Scheduler[L5e Scheduler]
        Blob[L5f Blob Storage]
    end

    subgraph L6 [External Data Access]
        AggAPI[L6 Aggregator API<br/>FastAPI + SQLAlchemy]
    end

    subgraph External [External Systems]
        AggDB["Aggregator DB<br/>(Chief IT SQL Server)"]
        Nostradamus[Nostradamus API]
    end

    Browser --> FrontDoor --> NextJS
    Browser --> Entra
    NextJS -->|"session cookie"| Gateway
    Gateway -->|"S2S HMAC"| L4a
    Gateway -->|"S2S HMAC"| L4b
    L4a --> L4b
    L4a --> AppDB
    L4b --> AppDB
    L4b -->|"L6 HMAC"| AggAPI
    L4b --> Redis
    L4b --> Nostradamus
    AggAPI --> AggDB
    Workers --> L4b
    Workers --> AppDB
    Workers --> ASB
    Scheduler --> ASB
    L4a --> ASB
    L4a --> Blob
```

## Aggregator Data Flow

End-to-end flow for aggregator revenue data from external database to frontend.

```mermaid
graph LR
    subgraph ExternalDB [Aggregator DB - Chief IT]
        Daily[analytics.DnaReport<br/>ProductSalesDaily]
        Hourly[analytics.DnaReport<br/>ProductSalesHourly]
        Detail[analytics.DnaReport<br/>ProductDetailDaily]
    end

    subgraph L6_API [L6 Aggregator API]
        SQLAlchemy[SQLAlchemy<br/>+ pyodbc]
        Endpoints_L6["/venues/distinct<br/>/revenue/*<br/>/products/top"]
    end

    subgraph L4b_Service [L4b Data Access]
        AggClient[AggregatorApiClient<br/>HMAC Auth]
        VenueNorm[Venue Normalization<br/>um.VenueMappings]
        RedisCache[Redis Cache<br/>TTL 15m / 1h]
        Endpoints_L4b["/aggregator/venues<br/>/aggregator/revenue/*<br/>/aggregator/products/*"]
    end

    subgraph L4a_Service [L4a App Services]
        AnalyticsService[Analytics Service<br/>KPIs / Trends / Deltas]
        L4bClient[L4b Client<br/>S2S HMAC]
        Endpoints_L4a["/internal/aggregator-<br/>analytics/*"]
    end

    subgraph L3_GW [L3 Gateway]
        SessionAuth[Session Auth]
        PermCheck[Permission Check<br/>aggregator.read]
        VenueScope[Venue Scope<br/>Resolution]
        Routes["/api/aggregator/*"]
    end

    subgraph L2_FE [L2 Frontend]
        Dashboard[Revenue Dashboard]
    end

    Daily --> SQLAlchemy
    Hourly --> SQLAlchemy
    Detail --> SQLAlchemy
    SQLAlchemy --> Endpoints_L6
    Endpoints_L6 -->|"X-L6-Token"| AggClient
    AggClient --> VenueNorm
    VenueNorm --> RedisCache
    RedisCache --> Endpoints_L4b
    Endpoints_L4b -->|"X-Internal-Token"| L4bClient
    Endpoints_L4b -->|"X-Internal-Token"| Routes
    L4bClient --> AnalyticsService
    AnalyticsService --> Endpoints_L4a
    Endpoints_L4a -->|"X-Internal-Token"| Routes
    Routes --> VenueScope
    VenueScope --> PermCheck
    PermCheck --> SessionAuth
    SessionAuth --> Dashboard
```

## Database Schema Relationships

How the internal App DB schemas relate to the external Aggregator DB.

```mermaid
erDiagram
    um_Venues {
        uniqueidentifier VenueId PK
        nvarchar Code
        nvarchar Name
        nvarchar Region
        nvarchar Country
    }

    um_VenueMappings {
        uniqueidentifier MappingId PK
        uniqueidentifier VenueId FK
        nvarchar SourceSystem
        nvarchar SourceVenueId
        nvarchar SourceVenueName
        bit IsPrimary
    }

    um_VenueManagers {
        uniqueidentifier VenueManagerId PK
        uniqueidentifier VenueId FK
        uniqueidentifier UserId FK
        nvarchar ManagerType
    }

    um_Users {
        uniqueidentifier UserId PK
        nvarchar Email
        nvarchar DisplayName
        bit IsActive
    }

    agg_DnaReportProductSalesDaily {
        date ReportDate
        nvarchar VenueCode
        nvarchar VenueName
        nvarchar CountryCode
        nvarchar MainCategory
        decimal Revenue
        decimal NetRevenue
        int Quantity
        int OrderCount
        decimal Budget
    }

    agg_DnaReportProductSalesHourly {
        date ReportDate
        int ReportHour
        nvarchar VenueCode
        decimal Revenue
        decimal NetRevenue
        int Quantity
        int OrderCount
    }

    agg_DnaReportProductDetailDaily {
        date ReportDate
        nvarchar VenueCode
        nvarchar ProductName
        nvarchar UnifiedProductName
        nvarchar MainCategory
        decimal Revenue
        int Quantity
    }

    workforce_Employees {
        nvarchar AccountantId
        nvarchar FullName
        nvarchar Department
        bit IsActive
    }

    workforce_Offices {
        nvarchar AccountantId
        nvarchar OfficeName
        nvarchar SourceSystem
    }

    um_Venues ||--o{ um_VenueMappings : "has mappings"
    um_Venues ||--o{ um_VenueManagers : "has managers"
    um_Users ||--o{ um_VenueManagers : "manages venues"
    um_VenueMappings }o--|| agg_DnaReportProductSalesDaily : "SourceVenueId = VenueCode"
    um_VenueMappings }o--|| agg_DnaReportProductSalesHourly : "SourceVenueId = VenueCode"
    um_VenueMappings }o--|| agg_DnaReportProductDetailDaily : "SourceVenueId = VenueCode"
    um_VenueMappings }o--|| workforce_Offices : "SourceVenueId = AccountantId"
```

## Venue Scope Resolution Flow

How user venue access is determined and applied to aggregator queries.

```mermaid
sequenceDiagram
    participant FE as L2 Frontend
    participant L3 as L3 Gateway
    participant L4a_VA as L4a Venue Access
    participant AppDB as App DB
    participant L4b as L4b Data Access
    participant Redis as Redis Cache
    participant L6 as L6 Aggregator API
    participant AggDB as Aggregator DB

    FE->>L3: GET /api/aggregator/revenue/daily<br/>session cookie + venue_codes=MT Almelo
    L3->>L3: sessionAuth validates session
    L3->>L3: requirePermission aggregator.read

    alt scope.all = true
        L3->>L3: No venue filter
    else scoped user
        L3->>L4a_VA: getUserAccessibleOfficeIds<br/>userId, source_system=aggregator
        L4a_VA->>AppDB: SELECT SourceVenueId<br/>FROM um.VenueMappings<br/>WHERE VenueId IN user venues<br/>AND SourceSystem = aggregator
        AppDB-->>L4a_VA: MT Almelo, MT Breda, MT Gouda
        L4a_VA-->>L3: allowed codes
    end

    L3->>L3: intersect allowed with<br/>frontend venue_codes
    Note right of L3: Result: MT Almelo<br/>(was in both sets)

    L3->>L4b: GET /aggregator/revenue/daily-by-venue<br/>venue_codes=MT Almelo<br/>X-Internal-Token

    L4b->>Redis: cache_get key
    alt cache miss
        L4b->>L6: GET /revenue/daily<br/>venue_codes=MT Almelo<br/>X-L6-Token
        L6->>AggDB: SELECT ... FROM analytics.DnaReportProductSalesDaily<br/>WHERE VenueCode IN ...
        AggDB-->>L6: raw rows
        L6-->>L4b: JSON response

        L4b->>AppDB: SELECT SourceVenueId, Code, Name, Region<br/>FROM um.VenueMappings JOIN um.Venues
        AppDB-->>L4b: venue mapping
        L4b->>L4b: normalize venue codes
        L4b->>Redis: cache_set key TTL=15m
    end

    L4b-->>L3: normalized response
    L3-->>FE: JSON with internal venue codes
```

## Cross-Domain Data Relationships

How data domains connect for cross-domain analytics (e.g. productivity = revenue / workforce).

```mermaid
graph TB
    subgraph AggregatorDomain [Aggregator Domain - Revenue]
        DailySales[Daily Sales<br/>per Venue]
        HourlySales[Hourly Sales<br/>per Venue]
        ProductDetail[Product Detail<br/>per Venue]
    end

    subgraph WorkforceDomain [Workforce Domain - HR]
        Employees[Employees<br/>per Office]
        Hours[Worked Hours<br/>per Office]
        Contracts[Contracts<br/>avg hours]
    end

    subgraph VenueDomain [Venue Domain - Identity]
        Venues[um.Venues<br/>Internal Registry]
        Mappings[um.VenueMappings<br/>Source System Bridge]
        Managers[um.VenueManagers<br/>User Access Control]
    end

    subgraph ComputedMetrics [Computed Analytics - L4a]
        KPIs[Revenue KPIs<br/>total, avg, count]
        Trend[Revenue Trend<br/>moving average]
        Comparison[Period Deltas<br/>week-over-week]
        Productivity[Productivity<br/>revenue per FTE]
    end

    DailySales -->|"venue normalization"| Mappings
    HourlySales -->|"venue normalization"| Mappings
    ProductDetail -->|"venue normalization"| Mappings
    Employees -->|"office mapping"| Mappings
    Mappings --> Venues
    Managers --> Venues
    Managers -->|"scope resolution"| DailySales
    Managers -->|"scope resolution"| Employees

    DailySales --> KPIs
    DailySales --> Trend
    DailySales --> Comparison
    DailySales --> Productivity
    Employees --> Productivity
    Contracts --> Productivity
```

## Service Authentication Layers

```mermaid
graph LR
    subgraph PublicAuth [Public - Session Based]
        Browser -->|"Entra OAuth token"| L3_Exchange[L3 /auth/exchange]
        L3_Exchange -->|"sessionId cookie"| Browser
        Browser -->|"sessionId cookie"| L3_API[L3 /api/*]
    end

    subgraph S2S_Auth [Internal - S2S HMAC]
        L3_API -->|"X-Internal-Token<br/>service:timestamp:hmac"| L4a[L4a]
        L3_API -->|"X-Internal-Token"| L4b[L4b]
        L4a -->|"X-Internal-Token"| L4b
    end

    subgraph L6_Auth [Dedicated - L6 HMAC]
        L4b -->|"X-L6-Token<br/>caller:timestamp:hmac<br/>method+path+query in sig"| L6[L6]
    end
```

## OpenAPI Spec Locations

| Service | Spec File | Coverage |
|---------|----------|----------|
| L3 Gateway (frontend-facing) | `shared/contracts/openapi/gateway.yaml` | Aggregator routes fully documented |
| L4b Data Access (internal) | `shared/contracts/openapi/data-access.yaml` | Aggregator endpoints documented |
| L4a App Services (internal) | `shared/contracts/openapi/app-services.yaml` | Aggregator analytics documented |
| L6 Aggregator API (internal) | Generate via `L6_aggregator_api/scripts/export_openapi.py` | Auto-generated from FastAPI |

## Related Documents

- [Aggregator API Contract](../_drawer/api-contracts/aggregator-api-contract.md) -- full endpoint contract with examples
- [Aggregator Table Reference](../data/aggregator-tables.md) -- column-level schema for all three tables
- [ADR-0017](../../adrs/ADR-0017-aggregator-api-custom-sql-replacement.md) -- decision record for replacing DAB
- [Endpoint Usage Map](endpoint-usage-map.md) -- cross-layer endpoint mapping
- [Data Architecture](data-architecture.md) -- data store overview
- [Routing Matrix](../core-boundary/routing-matrix.md) -- allowed service connections
