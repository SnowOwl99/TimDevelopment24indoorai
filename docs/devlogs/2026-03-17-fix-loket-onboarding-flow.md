# Fix Loket Onboarding Flow

**Date:** 2026-03-17  
**Status:** Implementation complete, tested locally

## Summary

Comprehensive fix of the Loket HR onboarding flow across L2, L3, L4a, and L4b. The previous implementation had 18 identified issues preventing the end-to-end flow from working — including broken employer resolution (nonexistent ORM relationship), routing mismatches between L2 and L3, L4a expecting JSON while L3 forwarded multipart, hardcoded document types, and English/Dutch field name mismatches.

## Root Cause Analysis

The onboarding flow was built in a single pass but had cross-layer contract mismatches:
- L2 sent requests to `/api/onboarding/*` but L3 mounted at `/onboarding/*` (no `/api` prefix)
- L3 forwarded multipart `FormData` but L4a expected JSON `OnboardingSubmitRequest`
- L4a accessed `request.loket_employer.loket_employer_external_id` but the `EmployeeRequest` model had no `loket_employer` relationship — would crash with `AttributeError`
- All document uploads were hardcoded to `documentType: "identity"` regardless of actual category
- L4a mapper expected Dutch field names (`roepnaam`, `achternaam`) but L2 sent English (`firstName`, `lastName`)

## Changes

### L4b Data Access

- **`app/services/oauth_token_manager/dev_store.py`** — Fixed `get_tokens()` to only require `refresh_token`, not both tokens (gotcha #43)
- **`app/services/oauth_token_manager/manager.py`** — Fixed `_get_db_connection()` to parse SQLAlchemy URLs into pyodbc format, with graceful fallback (gotcha #44)
- **`app/api/loket.py`** — Added `GET /loket/conceptemployees/{id}/documents/{doc_id}/download` route (was missing)

### L4a App Services

- **Created `app/services/hr/loket_utils.py`** — Shared utilities:
  - `resolve_loket_employer_id(db, venue_id)` — queries `um.VenueMappings` with `IsPrimary=True` and `SourceSystem='loket'`
  - `require_l4b_client()` — gets L4b client or raises descriptive error
  - `extract_concept_employee_id(result)` — normalizes varying Loket response key names
  - `deep_merge(base, overlay)` — recursive dict merge for concept employee updates
- **`app/services/hr/employee_request_service.py`** — Replaced all 8 `request.loket_employer` references with `resolve_loket_employer_id()`. Combined double `db.commit()` in `_initiate_preboarding` into single transaction.
- **`app/services/hr/onboarding_service.py`** — Rewrote `submit_form()`:
  - Uses `resolve_loket_employer_id()` instead of broken relationship
  - Marks token used BEFORE L4b calls (prevents double-submit race)
  - Fetches existing concept employee and deep-merges before update
  - Per-file document category mapping (`_DOC_CATEGORY_MAP`)
  - Accepts `files` as `list[tuple[str, str, bytes]]` (field_name, filename, content)
- **`app/services/hr/loket_mapper_service.py`** — Added `_FIELD_ALIASES` dict and `_normalize_form_keys()` to translate English camelCase fields to Dutch mapper keys. Fixed `SalaryMapping.is_active` filter: `== True` instead of `.is_(True)` (gotcha #36).
- **`app/api/v1/onboarding.py`** — Changed `/submit` from JSON body to multipart: `token=Form(...)`, `data=Form(...)`, plus `UploadFile` fields for `id_front`, `id_back`, `bank_card`, `immigration_form`, `vog`.

### L2 Frontend

- **`src/lib/api/client.ts`** — Fixed onboarding API paths from `/api/onboarding/*` to `/onboarding/*`. Fixed metadata to use path parameter (`/onboarding/metadata/${type}`) instead of query parameter.

## Tests Performed

| Test | Result |
|---|---|
| Token manager refresh (empty access_token + valid refresh_token) | Access token obtained, persisted to `oauth-tokens.json` |
| `GET /loket/health` | `{"status": "ok"}` |
| `GET /loket/employers` | 25 employers returned |
| `GET /loket/employers/{id}/functions` | 5 functions returned |
| `GET /onboarding/metadata/nationality` (L4a direct) | 10 nationalities |
| `GET /onboarding/validate?token=invalid` | `{"is_valid": false}` |
| `POST /onboarding/submit` (multipart with token + data) | 404 "Invalid or expired token" (correct — parses multipart, rejects bad token) |

## New Gotchas

- **#43**: `DevFileTokenStore` must only require refresh token, not both tokens
- **#44**: `OAuthTokenManager._get_db_connection()` must parse SQLAlchemy URL format for pyodbc
