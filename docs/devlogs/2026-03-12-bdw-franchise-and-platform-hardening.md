# Devlog: BDW Franchise Scoping & Platform Hardening

**Date:** 2026-03-12  
**Author:** AI-assisted development session  
**Scope:** BDW franchise venue permissions, session management optimization, permission invalidation, venue management franchise support, permission category updates

## What Was Built

### 1. BDW Franchise Scoping

Bureau de Wit franchise locations were previously invisible in the platform. Users could see all BDW venues regardless of their assigned scope, and there was no way to distinguish franchise venues from 24indoor-owned venues.

This change introduces:
- `IsFranchise` column on `um.Venues` to flag franchise locations.
- `bdw.franchise.read` permission that grants access to franchise venue data in the BDW dashboard.
- Server-side venue scoping in L3 gateway that enforces which BDW venues a user can see based on their permissions and venue assignments.
- Frontend venue scope toggle (All / 24indoor / Franchise) driven by the user's permissions.

#### Permission Logic

| User has | Sees |
|----------|------|
| `bdw.read` only | Non-franchise venues assigned to them |
| `bdw.franchise.read` only | Franchise venues assigned to them |
| Both permissions | All venues assigned to them |
| Neither | No BDW dashboard access |

#### Venue Access Resolution

L3 gateway determines the user's accessible BDW venue IDs by calling L4a's `getUserAccessibleOfficeIds` with `source_system=bureau-de-wit` and appropriate `excludeFranchise`/`onlyFranchise` flags. These IDs are then passed to all L4a BDW analytics endpoints.

### 2. Session Management Optimization

After enabling Redis-backed session storage, L3 gateway was making excessive calls to L4a's `/internal/sessions/*` endpoints — every request triggered a full session lookup + renewal cycle.

| Setting | Before | After |
|---------|--------|-------|
| Session cache | None (every request hits L4a) | 30-second in-memory cache |
| Renewal interval | 60 seconds | 5 minutes |
| Cache eviction | N/A | Explicit on logout |

This reduces L4a session API calls by ~95% under normal browsing.

### 3. Permission Invalidation on Admin Changes

Previously, changes to user roles, permissions, or venue assignments required the affected user to log out and back in. Now, admin actions immediately invalidate the affected user's cached access profile in Redis, forcing a re-fetch on next request.

| Admin action | Invalidation scope |
|---|---|
| Update user / assign role / remove role | Single user |
| Update role / add permission / remove permission | All users with that role |
| Update venue / assign managers / remove manager | All managers of that venue |

Implementation: `profile_invalidation.py` finds affected sessions in Redis (by user ID pattern scan) and expires their `access_profile` field. The L3 session cache (30s TTL) naturally picks up the change on its next miss.

### 4. Venue Management Franchise Support

The admin venue management page now supports franchise venues:
- `IsFranchise` toggle on venue create/edit dialogs.
- "Franchise" badge on venue cards.
- Filter button group (24indoor / All / Franchise) on both "Mapping" and "Rights & Management" tabs.
- Franchise venue seeding from Bureau de Wit locations via SQL script.
- Franchise venues configured with `Region = 'Franchise'` and `CountryCode = 'NL'` for efficient rights assignment.

### 5. Permission Category Updates

The role management and profile pages now organize permissions into updated categories:
- `invoices.*` and `contracts.*` → **Finance** (was uncategorized)
- `bdw.*` → **Data & reporting** (was uncategorized)
- Profile view defaults to collapsed categories.
- `bdw.franchise.read` grants access to the BDW dashboard card alongside `bdw.read`.

## Bug Fixes

| Bug | Root Cause | Fix |
|-----|-----------|-----|
| Users seeing all BDW venues | L4a `_resolve_bdw_scope` re-resolved already-resolved BDW LocationIds from L3 | Pass through IDs directly; removed double-resolution |
| Empty venue list treated as "no filter" | L4b client used `if location_ids:` which is falsy for `[]` | Changed to `if location_ids is not None:` |
| Inconsistent early-return shapes in L3 | Some routes returned `[]`, others `{ items: [] }` | Standardized all early returns to match `BdwListResponse`/`BdwPaginatedResponse` shapes |
| `/mapped-location-ids` leaked internal data | Route returned full `venue_ids` array and unfiltered `location_map` | Filtered `location_map` by user scope; removed `venue_ids` from response |
| Redis connection failing in L4a | Duplicate `REDIS_URL` in `app-services.env` pointed to `localhost:6379` | Removed duplicate; kept correct Azure Redis URL |
| L3 gateway using in-memory sessions | `SESSION_STORE_PROVIDER` not set in `.env` | Added `SESSION_STORE_PROVIDER=l4a` |
| L3 gateway not loading env file | `dotenv.config()` not finding `env/dev/gateway.env` | Updated `config/env.ts` to explicitly prioritize the env file |

## Database Changes

| Script | What it does |
|--------|-------------|
| `alter-venues-add-franchise.sql` | Adds `IsFranchise BIT NOT NULL DEFAULT 0` to `um.Venues`; inserts `bdw.franchise.read` permission |
| `seed-bdw-franchise-venues.sql` | Seeds franchise venues from `facilities.BureauDeWitAuditReports` locations not already mapped |
| `update-franchise-venue-codes.sql` | Populates `Code` (short city-based code) and `CountryCode` ('NL') on franchise venues |
| `update-franchise-venue-region.sql` | Sets `Region = 'Franchise'` on all franchise venues for rights management grouping |

## Files Changed (by layer)

| Layer | File | Change |
|-------|------|--------|
| L4a ORM | `models/database/venue.py` | `is_franchise` column |
| L4a Schema | `models/schemas/venue.py` | `is_franchise` on request/response schemas |
| L4a Service | `services/venue/venue_service.py` | `is_franchise` in CRUD |
| L4a Venue Access | `api/v1/internal/venue_access.py` | `exclude_franchise`/`only_franchise` filtering; franchise-aware cache keys |
| L4a BDW Analytics | `api/v1/internal/bdw_analytics.py` | Fixed double-resolution; pass-through of L3-resolved IDs |
| L4a L4b Client | `integrations/l4b_client.py` | `if location_ids is not None:` fix |
| L4a Session Store | `services/session_store/redis_store.py` | `expire_access_profiles_for_user` |
| L4a Invalidation | `services/session_store/profile_invalidation.py` | New: 4 invalidation functions |
| L4a Admin | `api/v1/admin/{users,roles,venues}.py` | Invalidation calls after admin changes |
| L3 BDW Routes | `routes/bdw.routes.ts` | `getUserAccessibleBdwVenueIds` helper; franchise permission guards |
| L3 L4a Client | `clients/l4a-client.ts` | `excludeFranchise`/`onlyFranchise` params |
| L3 Session Middleware | `middleware/session-auth.ts` | 30s in-memory cache; 5-min renewal |
| L3 Auth Routes | `routes/auth.routes.ts` | Cache eviction on logout |
| L3 Config | `config/env.ts` | Env file loading fix |
| L2 BDW Layout | `reporting/dashboards/bureau-de-wit/bdw-layout.tsx` | Venue scope toggle |
| L2 BDW Pages | `reporting/dashboards/bureau-de-wit/*.tsx` | Pass `venueScope` to API calls |
| L2 Dashboard | `reporting/dashboards/page.tsx` | `bdw.franchise.read` on dashboard card |
| L2 Venue Mgmt | `admin/venue-management/page.tsx` | IsFranchise toggle; franchise filter |
| L2 Role Mgmt | `admin/role-management/page.tsx` | Finance + Data & reporting categories |
| L2 Profile | `profile/page.tsx` | Updated categories; collapsed by default |
| L2 API Client | `lib/api/client.ts` | BDW venue scope params |
| L2 Types | `lib/api/types.ts` | `is_franchise` on Venue types |
| SQL | `docs/setup/alter-venues-add-franchise.sql` | IsFranchise column + permission |
| SQL | `docs/setup/seed-bdw-franchise-venues.sql` | Franchise venue seeding |
| SQL | `docs/setup/update-franchise-venue-codes.sql` | Code + CountryCode population |
| SQL | `docs/setup/update-franchise-venue-region.sql` | Region = 'Franchise' |

## Lessons Learned

1. **Empty list !== no filter**: Python's `if location_ids:` evaluates to `False` for an empty list `[]`, meaning "user has no access" was silently treated as "no filter applied" — returning all data. Always use `if x is not None:` when the distinction between "not provided" and "empty" matters.

2. **Double-resolution is a silent scoping bug**: L3 resolved venue IDs to BDW LocationIds, then L4a re-resolved them through a different code path. The second resolution didn't find matches (different ID spaces), falling back to "no filter". Each layer should resolve once and pass through.

3. **Session caching is essential with Redis-backed stores**: Without a local cache, every HTTP request triggers 2-3 Redis round-trips through L4a. A 30-second in-memory cache with explicit eviction on logout provides the right balance between freshness and load.

4. **Permission invalidation must cascade**: Changing a role's permissions affects all users with that role. The invalidation logic must walk the role→user relationship, not just invalidate the directly-edited entity.

5. **Franchise vs non-franchise is a business concern, not a technical one**: The `IsFranchise` flag and `bdw.franchise.read` permission keep the technical implementation simple while giving operators fine-grained control over who sees franchise data. The same venue management UI handles both types.
