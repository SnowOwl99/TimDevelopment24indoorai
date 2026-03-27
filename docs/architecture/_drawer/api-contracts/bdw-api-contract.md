# Bureau de Wit (BDW) API Contract

## Overview

Bureau de Wit is an external quality auditor that inspects 24Indoor venues. Audit data is synced by L5d workers into curated `facilities.BureauDeWit*` tables. This API provides read-only access to inspection scores, issues, and trends for the BDW reporting dashboard.

## Permission

All endpoints require `bdw.read`.

Setup script: `docs/setup/create-bdw-permissions.sql`

## Venue Scope

- L4a resolves internal venue IDs (from user's access profile) to BDW LocationIds via `um.VenueMappings` where `SourceSystem = 'bureau-de-wit'`.
- If no venue filter is provided (user has full access), all BDW locations are returned.
- BDW LocationIds never leak to the frontend; L3/L2 use internal venue IDs only.

## Data Invariants

- **Latest version per audit:** `ROW_NUMBER() OVER (PARTITION BY AuditId ORDER BY ChangedOnRaw DESC, AuditReportRowId DESC)` — take `rn = 1`.
- **Definitive only:** `Definitive = 1 AND (Deleted = 0 OR Deleted IS NULL)`.
- **Leaf-only assessments:** Only `IsLeaf = 1` question nodes are counted in color aggregations.
- **Color normalization:** DB stores Dutch (`GROEN`, `ORANJE`, `ROOD`); API returns English (`GREEN`, `YELLOW`, `RED`).

## Route Architecture

```
L2 (bdwApi) → L3 (/api/bdw/*) → L4a (/internal/bdw-analytics/*) → L4b (/appdb/bdw/*)
```

- **L3 file:** `L3_gateway/src/routes/bdw.routes.ts`
- **L4a file:** `L4_services/L4a_app_services/app/api/v1/internal/bdw_analytics.py`
- **L4b file:** `L4_services/L4b_data_access/app/api/appdb_bdw.py`
- **L2 client:** `L2_frontend/src/lib/api/client.ts` (`bdwApi` export)

## Endpoints

### 1. GET /api/bdw/audit-reports

Paginated list of audit reports in date range.

**Parameters:**

| Param | Type | Required | Description |
|---|---|---|---|
| `start_date` | string (YYYY-MM-DD) | yes | Start of date range |
| `end_date` | string (YYYY-MM-DD) | yes | End of date range |
| `page` | int | no | Page number (default 1) |
| `page_size` | int | no | Items per page (default 50, max 200) |

**Response shape:**

```json
{
  "items": [
    {
      "audit_id": 12345,
      "location_id": 678,
      "location_name": "Venue Name",
      "city": "Amsterdam",
      "audit_date": "2026-01-15",
      "score": 85,
      "max_score": 100,
      "score_perc": 85,
      "major_penalty": 0,
      "auditor": "Jan de Vries",
      "link_to_report": "https://..."
    }
  ],
  "page": 1,
  "page_size": 50,
  "total": 123
}
```

### 2. GET /api/bdw/latest-audit-per-venue

Most recent audit per venue with color distribution counts. Used by Overview tab.

**Parameters:** `start_date`, `end_date` (required).

**Response shape:**

```json
{
  "items": [
    {
      "location_id": 678,
      "location_name": "Venue Name",
      "city": "Amsterdam",
      "audit_id": 12345,
      "audit_date": "2026-01-15",
      "score_perc": 85,
      "auditor": "Jan de Vries",
      "green_count": 42,
      "yellow_count": 3,
      "red_count": 1,
      "total_assessed": 46
    }
  ],
  "total": 15
}
```

### 3. GET /api/bdw/section-scores

Aggregated color distribution per chapter (HOOFDSTUK) across all audits in range.

**Parameters:** `start_date`, `end_date` (required).

**Response shape:**

```json
{
  "items": [
    {
      "chapter_key": "1",
      "chapter_name": "Hygiëne",
      "chapter_nr": "1",
      "green_count": 210,
      "yellow_count": 15,
      "red_count": 5,
      "not_applicable_count": 3,
      "total_assessed": 230,
      "pct_green": 91.3,
      "audits_count": 12
    }
  ],
  "total": 8
}
```

### 4. GET /api/bdw/problem-questions

Server-side paginated list of questions with non-green (or specified) colors.

**Parameters:**

| Param | Type | Required | Description |
|---|---|---|---|
| `start_date` | string | yes | Start date |
| `end_date` | string | yes | End date |
| `colors` | string | no | Comma-separated: `RED,YELLOW` (default), `RED`, `YELLOW`, `RED,YELLOW,GREEN` |
| `action_status` | string | no | Filter by action status |
| `page` | int | no | Default 1 |
| `page_size` | int | no | Default 50, max 200 |

**Response shape:**

```json
{
  "items": [
    {
      "audit_id": 12345,
      "audit_date": "2026-01-15",
      "location_id": 678,
      "location_name": "Venue Name",
      "chapter_name": "Hygiëne",
      "topic_name": "Keuken",
      "question_nr": "1.2.3",
      "question_text": "Is the kitchen clean?",
      "score_color": "RED",
      "score_text": "Not clean",
      "action": "Deep clean required",
      "action_responsible": "Manager",
      "action_deadline": "2026-02-01",
      "action_status": "Open"
    }
  ],
  "page": 1,
  "page_size": 50,
  "total": 47
}
```

### 5. GET /api/bdw/venue-category-matrix

Sparse matrix of venue x chapter color counts. Used by Venues heatmap tab.

**Parameters:** `start_date`, `end_date` (required).

**Response shape:**

```json
{
  "chapters": [
    { "chapter_key": "1", "chapter_name": "Hygiëne" }
  ],
  "venues": [
    { "location_id": 678, "location_name": "Venue Name", "city": "Amsterdam" }
  ],
  "cells": [
    { "location_id": 678, "chapter_key": "1", "green": 10, "yellow": 1, "red": 0 }
  ]
}
```

### 6. GET /api/bdw/score-trend

Average ScorePerc per period per venue. Used by Trends tab.

**Parameters:**

| Param | Type | Required | Description |
|---|---|---|---|
| `start_date` | string | yes | Start date |
| `end_date` | string | yes | End date |
| `group_by` | string | no | `day`, `week`, or `month` (default) |

**Response shape:**

```json
{
  "items": [
    {
      "period": "2026-01-01",
      "location_id": 678,
      "location_name": "Venue Name",
      "avg_score_perc": 87.5,
      "audit_count": 2
    }
  ],
  "total": 30
}
```

### 7. GET /api/bdw/color-distribution

Aggregated green/yellow/red assessment counts per period. Used by Trends tab.

**Parameters:** Same as score-trend (`start_date`, `end_date`, `group_by`).

**Response shape:**

```json
{
  "items": [
    {
      "period": "2026-01-01",
      "green": 180,
      "yellow": 12,
      "red": 3,
      "total": 195
    }
  ],
  "total": 6
}
```

## L2 Frontend Pages

| Route | Tab | Data sources |
|---|---|---|
| `/reporting/dashboards/bureau-de-wit` | Overview | `latest-audit-per-venue`, `section-scores` |
| `/reporting/dashboards/bureau-de-wit/sections` | Sections | `section-scores` |
| `/reporting/dashboards/bureau-de-wit/issues` | Issues | `problem-questions` |
| `/reporting/dashboards/bureau-de-wit/venues` | Venues | `venue-category-matrix` |
| `/reporting/dashboards/bureau-de-wit/trends` | Trends | `score-trend`, `color-distribution` |

## Database Tables

| Table | Schema | Description |
|---|---|---|
| `facilities.BureauDeWitAuditReports` | Curated audit headers | Score, location, auditor, date |
| `facilities.BureauDeWitAuditQuestionNodes` | Question tree | Chapters, topics, leaves |
| `facilities.BureauDeWitAuditQuestionAssessments` | Leaf-level scores | Color, text, action items |
| `um.VenueMappings` | Venue scope resolution | `SourceSystem = 'bureau-de-wit'` for LocationId mapping |

## Error Handling

- `400` — Missing required `start_date`/`end_date`
- `403` — Missing `bdw.read` permission or session
- `503` — L4b/App DB unreachable
