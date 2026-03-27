# 24Indoor.AI — System Architecture Diagram

```mermaid
flowchart TB
    %% =====================================================================
    %% Users & Identity
    %% =====================================================================
    User([fa:fa-user Browser])
    EntraID["Microsoft Entra ID"]

    %% =====================================================================
    %% Azure Front Door — sits in front of L2 + L3
    %% =====================================================================
    subgraph AFD["Azure Front Door — CDN · WAF · TLS offload"]

        subgraph L2["L2 · Frontend — Next.js :3000 · ACA"]
            L2_App[App Router / React]
            L2_MSAL[MSAL Auth]
        end

        subgraph L3["L3 · Gateway — Express :3001 · ACA"]
            L3_Session[Session Auth]
            L3_Perm[Permission Guard]
            L3_Routes["Routes: auth · api · admin · hr · onboarding
            workforce · kanban · facilities · contracts
            invoices · aggregator · bdw · brand · email · ops"]
        end
    end

    %% =====================================================================
    %% L4 — Application Services (ACA)
    %% =====================================================================
    subgraph L4["L4 · Application Services — ACA"]
        subgraph L4a["L4a · App Services — FastAPI :8010"]
            L4a_Core["identity · sessions · workforce
            venues · roles · users · permissions
            job_control · integrations"]
            L4a_Domain["hr · onboarding · kanban · facilities
            contracts · invoices · brands
            email_builder · mailing · send_log"]
            L4a_Analytics["aggregator_analytics · bdw_analytics
            staff_mix · brand_portal"]
        end

        subgraph L4b["L4b · Data Access — FastAPI :8002"]
            L4b_AppDB["appdb: workforce · staff_mix · bdw
            spendcloud · exact · loket"]
            L4b_External["External API clients:
            Loket · Exact · SpendCloud
            Zoho · Bureau de Wit
            Nostradamus · Graph · Geocode"]
            L4b_L6["L6 Aggregator client
            (HMAC auth)"]
        end

        subgraph L4c["L4c · Audit Viewer — FastAPI :8001"]
            L4c_Audit[Read-only audit log access]
        end
    end

    %% =====================================================================
    %% Audit DB — no assigned layer (alongside)
    %% =====================================================================
    AuditDB[("Audit Sink DB")]

    %% =====================================================================
    %% External APIs — non-Chief (positioned below L4b)
    %% =====================================================================
    subgraph ExtAPIs["External APIs"]
        Loket[Loket.nl]
        Zoho[Zoho Desk]
        BDW["Bureau de Wit / Eurofins"]
        Nostradamus[Nostradamus BI]
        MsGraph[Microsoft Graph]
        OpenCage[OpenCage Geocoding]
        SpendCloud["SpendCloud / BigQuery"]
    end

    %% =====================================================================
    %% L5 — Runtime & Data
    %% =====================================================================
    subgraph L5["L5 · Runtime & Data"]
        subgraph L5_ACA["ACA-hosted"]
            subgraph L5d_Workers["L5d · Workers"]
                W_Workforce["workforce: offices · depts · teams
                employees · contracts · hours · planning
                sickness · leave · turnover · prognosis"]
                W_Finance["exact: divisions · gl_accounts · journals
                periods · vat · payments · receivables
                transaction_lines · reporting_balance"]
                W_Spend["spendcloud: administrations
                relations · invoices · invoice_lines"]
                W_HR["hr/loket: poll.signatures
                sync.employees · employers-ref
                payroll-administrations"]
                W_Other["invoices: zoho-sync · reconcile-exact
                facilities · venues · email · media"]
            end

            subgraph L5e_Sched["L5e · Scheduler"]
                Sched[Poll JobSchedules → Enqueue]
            end
        end

        subgraph L5_Azure["Azure Managed Services"]
            L5a[(L5a · App Database\nAzure SQL Server)]
            L5b[(L5b · Redis\nAzure Cache)]
            L5c[/L5c · Service Bus/]
            L5f[(L5f · Blob Storage)]
        end
    end

    %% =====================================================================
    %% Azure AI — accessed directly by workers (ADR-0018)
    %% =====================================================================
    subgraph AzureAI["Azure AI Services"]
        DocIntel[Document Intelligence]
        AIFoundry[AI Foundry Agents]
    end

    %% =====================================================================
    %% L6 — External DB Access (ACA)
    %% =====================================================================
    subgraph L6["L6 · External DB Access — ACA"]
        subgraph L6_Agg["L6 Aggregator API — FastAPI :5002"]
            L6_Routers["venues · sales_daily
            sales_hourly · product_detail"]
        end
    end

    %% =====================================================================
    %% Chief-managed Source Systems (below L6)
    %% =====================================================================
    subgraph ChiefSystems["Chief IT — Source Systems"]
        AggDB[(Aggregator DB\nSQL Server · 77.72.150.27)]
        Exact["Exact Online\nChief Token Manager"]
    end

    %% =====================================================================
    %% Connections
    %% =====================================================================

    %% User → Front Door → L2
    User -->|HTTPS| L2_App
    L2_MSAL -->|OAuth 2.0| EntraID
    L2_App -->|HTTP + session cookie| L3_Routes

    %% L3 internal
    L3_Routes --> L3_Session --> L3_Perm

    %% L3 → L4 (S2S via X-Internal-Token)
    L3_Perm -->|S2S| L4a_Core
    L3_Perm -->|S2S| L4a_Domain
    L3_Perm -->|S2S| L4b_AppDB
    L3_Perm -->|S2S| L4c_Audit

    %% L4a → L4b
    L4a_Analytics -->|S2S| L4b_L6
    L4a_Analytics -->|S2S| L4b_AppDB
    L4a_Domain -->|S2S| L4b_External

    %% L4a → Azure managed services
    L4a_Core --> L5a
    L4a_Core --> L5b
    L4a_Domain --> L5a
    L4a_Domain --> L5f
    L4a_Domain -->|enqueue| L5c

    %% L4b → External APIs (non-Chief)
    L4b_External --> Loket
    L4b_External --> SpendCloud
    L4b_External --> Zoho
    L4b_External --> BDW
    L4b_External --> Nostradamus
    L4b_External --> MsGraph
    L4b_External --> OpenCage

    %% L4b → Chief-managed (Exact via CTM)
    L4b_External --> Exact

    %% L4b → L6
    L4b_L6 -->|HMAC X-L6-Token| L6_Routers

    %% L4b → Redis
    L4b_AppDB --> L5b

    %% L4c → Audit DB (no layer assignment)
    L4c_Audit -.->|read-only| AuditDB

    %% Service Bus → Workers
    L5c -->|consume| L5d_Workers

    %% Workers → L4b (S2S for external API calls)
    W_Workforce -->|S2S| L4b_External
    W_Finance -->|S2S| L4b_External
    W_Spend -->|S2S| L4b_External
    W_HR -->|S2S| L4b_External
    W_Other -->|S2S| L4b_External

    %% Workers → App DB + Blob
    W_Workforce --> L5a
    W_Finance --> L5a
    W_Spend --> L5a
    W_HR --> L5a
    W_Other --> L5a
    W_Other --> L5f

    %% Workers → Azure AI (direct per ADR-0018)
    W_Other --> DocIntel
    W_Other --> AIFoundry

    %% Scheduler
    Sched --> L5a
    Sched --> L5c

    %% L6 → Chief source systems
    L6_Routers -->|pyodbc| AggDB

    %% =====================================================================
    %% Styling
    %% =====================================================================
    classDef frontend fill:#4A90D9,stroke:#2E6CA4,color:#fff
    classDef gateway fill:#F5A623,stroke:#D4891E,color:#fff
    classDef appservice fill:#7B68EE,stroke:#5B48CE,color:#fff
    classDef dataaccess fill:#50C878,stroke:#3AA85E,color:#fff
    classDef worker fill:#FF6B6B,stroke:#CC5555,color:#fff
    classDef database fill:#2C3E50,stroke:#1A252F,color:#fff
    classDef external fill:#95A5A6,stroke:#7F8C8D,color:#fff
    classDef azure fill:#0078D4,stroke:#005A9E,color:#fff
    classDef chief fill:#8B4513,stroke:#654321,color:#fff

    class L2_App,L2_MSAL frontend
    class L3_Session,L3_Perm,L3_Routes gateway
    class L4a_Core,L4a_Domain,L4a_Analytics appservice
    class L4b_AppDB,L4b_External,L4b_L6 dataaccess
    class L4c_Audit dataaccess
    class W_Workforce,W_Finance,W_Spend,W_HR,W_Other,Sched worker
    class L5a,L5b,L5f,AuditDB database
    class L5c azure
    class L6_Routers appservice
    class Loket,Zoho,BDW,Nostradamus,MsGraph,OpenCage,SpendCloud external
    class Exact,AggDB chief
    class DocIntel,AIFoundry azure
    class EntraID azure
```

## Layer Summary

| Layer | Technology | Port | Hosting | Purpose |
|-------|-----------|------|---------|---------|
| **AFD** | Azure Front Door | — | Azure | CDN, WAF, TLS offload |
| **L2** | Next.js 15 (TypeScript) | 3000 | ACA | UI, dashboards, forms |
| **L3** | Express (TypeScript) | 3001 | ACA | Auth, authorization, routing, S2S tokens |
| **L4a** | FastAPI (Python) | 8010 | ACA | Business logic, domain API |
| **L4b** | FastAPI (Python) | 8002 | ACA | Upstream API access, normalization, caching |
| **L4c** | FastAPI (Python) | 8001 | ACA | Read-only audit access |
| **L5a** | Azure SQL Server | — | Azure Managed | App database (state, jobs, KPIs) |
| **L5b** | Azure Cache for Redis | — | Azure Managed | Session store, caching |
| **L5c** | Azure Service Bus | — | Azure Managed | Job queue |
| **L5d** | Python workers | — | ACA | Background jobs (async processing) |
| **L5e** | Python scheduler | — | ACA | Job scheduling / triggers |
| **L5f** | Azure Blob Storage | — | Azure Managed | Binary object storage |
| **L6** | FastAPI (Python) | 5002 | ACA | External database access (Aggregator) |

## Data Flow Rules

1. **All traffic enters through Azure Front Door** — CDN, WAF and TLS termination before reaching L2 or L3
2. **L2 → L3 only** — Frontend never calls L4/L5/L6 directly
3. **L3 is the sole public API surface** — All external traffic routes through the gateway
4. **L4a → L4b for external APIs** — App services never call upstream APIs directly
5. **L5d → L4b for external APIs** — Workers route through data access layer
6. **L4b → L6 for external DBs** — Database access is isolated behind L6 APIs
7. **L5d direct Azure access** — Workers may access Blob, Document Intelligence, AI Foundry directly (ADR-0018)

## Hosting Model

| Hosting | Components |
|---------|-----------|
| **Azure Container Apps (ACA)** | L2, L3, L4a, L4b, L4c, L5d, L5e, L6 |
| **Azure Managed Services** | L5a (SQL Server), L5b (Redis), L5c (Service Bus), L5f (Blob Storage) |
| **Azure AI Services** | Document Intelligence, AI Foundry Agents |
| **Azure Identity** | Microsoft Entra ID, Azure Front Door |

## External Systems

| System | Managed By | Connection | Used For |
|--------|-----------|-----------|----------|
| Aggregator DB (77.72.150.27) | Chief IT | SQL Server via L6 | Revenue, venue, product data |
| Exact Online | Chief IT (CTM) | REST API via L4b | Financial accounting |
| Loket.nl | External | REST API via L4b | HR, contracts, payroll |
| SpendCloud | External | Google BigQuery via L4b | Procurement, invoices |
| Zoho Desk | External | REST API via L4b | Support ticketing |
| Bureau de Wit (Eurofins) | External | REST API via L4b | Facilities / lab results |
| Nostradamus | External | REST API via L4b | BI analytics |
| Microsoft Graph | External | REST API via L4b | Email sending |
| OpenCage | External | REST API via L4b | Geocoding |
| Microsoft Entra ID | Azure | OAuth 2.0 | Identity / SSO |
