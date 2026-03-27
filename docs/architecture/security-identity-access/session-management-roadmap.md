# Session Management Roadmap (Enterprise-Grade)

Three layers: **operational control**, **security overview**, and **audit/forensics**. Build modularly so it scales.

---

## 1. Three Layers (Overview)

| Layer | Purpose | Examples |
|-------|--------|----------|
| **1) Live session control** | “Are we safe right now?” — list, revoke, policies | Overview cards, session table, filters, bulk revoke, detail drawer |
| **2) Security overview** | Risk + visibility | Risk cards (new IP/device, geo), suspicious-session list |
| **3) Audit trail** | Forensics + compliance | Login/logout/revoke, role changes, permission denied, link from Session Management to Admin Log |

---

## 2. What to Build (by area)

### 2.1 Session Management (core page)

**A) Global overview cards (top row)**  
- Active sessions (now)  
- Users with sessions  
- Expired sessions (last 24h)  
- Revoked sessions (last 24h)  
- Failed refresh attempts (last 24h) *(optional, later)*  

**B) Session table (upgraded)**  
- **Columns:** User (name + email), Session ID (shortened + copy), Created, **Last seen**, Expires, IP, Device/User-Agent, Location *(optional)*, Auth method *(optional)*  
- **Actions:** Revoke session, Revoke all for user, Force token refresh *(optional)*, View details (drawer)  
- **Filters:** Search (user/email/session id); Active / expired / revoked; Role; Department; Country; Created (24h / 7d / 30d)  
- **Bulk:** Select multiple sessions → revoke; select multiple users → revoke all  

**C) Session detail drawer (click row)**  
- Session metadata: SessionId, UserId, CreatedAt, ExpiresAt, **LastSeenAt**  
- Client: IP, User-Agent, Device  
- Security: RBAC snapshot (roles + permission count), CorrelationId *(optional)*  
- Activity: last N API calls, last N permission checks *(when audit exists)*  

### 2.2 Session Policies (separate admin screen)

- Default session duration, sliding expiration, max concurrent sessions per user, inactivity timeout, refresh token lifetime *(optional)*  
- Enforcement: revoke when roles change / user disabled / department change / suspicious login *(later)*  

### 2.3 Session Risk & Security Overview (optional)

- Risk cards: new IPs, new devices, geo (e.g. outside NL/DE/CH), sessions older than policy  
- Suspicious session list: many 403s, high API rate, refresh failures, multiple IPs  

### 2.4 Audit + Forensics

- Per session: login time, logout time, revocation time + revoked by, role changes, permission denied events, high-risk actions  
- “Open session audit trail” from Session Management → Admin Log  

### 2.5 UX / Admin quality

- “Your session” badge + revoke self  
- Confirmations: revoke session (modal), revoke all (“Type REVOKE”)  
- Export: sessions list CSV, audit trail CSV  

---

## 3. Backend Requirements (session store)

### Must-have fields (beyond current)

| Field | Purpose |
|-------|--------|
| **LastSeenAt** | Is session actually alive |
| RevokedAt | When revoked |
| RevokedByUserId | Who revoked |
| RevokeReason | manual / admin / security |
| ClientIp | Client IP at login (and optionally last request) |
| UserAgent | Device/browser string |

### Optional but strong

- DeviceFingerprint  
- RolesSnapshotJson  
- PermissionsHash  
- CorrelationId (trace id)  

*(DB design: e.g. `um.Sessions`, `um.SessionRevocations`; endpoints in L4a + L3 as needed.)*

---

## 4. Step-by-step implementation plan

### Step 1 (best ROI) — “Last seen + drawer + revoke all”

**Backend (L3 + store)**  
- Add **LastSeenAt** to session payload (update on every validated request in L3).  
- Add **ClientIp** and **UserAgent** at session creation (from `req.ip`, `req.get('User-Agent')`).  
- Persist these in Redis/in-memory session object; expose in `listSessions` and a **GET /api/admin/sessions/:sessionId** (detail) for the drawer.  

**Frontend (L2)**  
- Add **Last seen** column to session table.  
- Add **Session detail drawer** (right-side): session metadata, client (IP, User-Agent), optional RBAC snapshot.  
- Keep **Revoke** and **Revoke all for user**; ensure “Your session” badge and revoke-self behavior.  

**Outcome:** Admins see which sessions are alive and can inspect one session in a drawer.

---

### Step 2 — Filters, search, bulk revoke

**Backend**  
- `GET /api/admin/sessions`: query params for search (user/email/sessionId), status (active/expired/revoked), role/department/country *(if in profile)*, createdSince (24h/7d/30d).  
- `POST /api/admin/sessions/revoke-bulk`: body `{ sessionIds: string[] }` and/or `{ userIds: string[] }`; require `admin.sessions.revoke`.  

**Frontend**  
- Filters UI (search box, status dropdown, date range, role/department if available).  
- Table: checkboxes per row; “Revoke selected” and “Revoke all for selected users.”  
- Confirmations: modal for single revoke, “Type REVOKE” for revoke-all/bulk.  

**Outcome:** Ops can quickly find and revoke multiple sessions or users.

---

### Step 3 — Session policies

**Backend**  
- Policy store (DB or config): default session duration, sliding expiration on/off, max concurrent sessions per user, inactivity timeout.  
- L3: enforce max sessions (reject or revoke oldest when over limit); update LastSeenAt and optionally enforce inactivity.  
- **Session Policies** admin API: GET/PUT policy (or read from L4a).  

**Frontend**  
- **Session Policies** admin page: form for duration, sliding, max sessions, inactivity; save → call API.  

**Outcome:** Central place to tune “how sessions behave” and cap concurrent sessions.

---

### Step 4 — Overview cards + risk + audit link

**Backend**  
- `GET /api/admin/sessions/stats`: counts for active now, users with sessions, expired last 24h, revoked last 24h (and optionally failed refresh).  
- Optional: risk flags (new IP/device, geo) and suspicious list (high 403s, high rate, etc.) if you have the data.  
- Audit: ensure login, logout, revoke (with revoked-by), role changes, permission denied are written; expose “session audit trail” (e.g. by sessionId or userId + time range).  

**Frontend**  
- **Overview cards** at top of Session Management: Active sessions, Users with sessions, Expired (24h), Revoked (24h).  
- Optional: **Risk** section and suspicious-session table.  
- **“Open session audit trail”** button → Admin Log filtered by session/user/time.  

**Outcome:** “Are we safe right now?” at a glance; path to forensics and compliance.

---

## 5. Current state vs roadmap

| Done | Next (Step 1) | Later |
|------|----------------|-------|
| Session list (user, userId, created, expires) | LastSeenAt, ClientIp, UserAgent | Overview cards, filters, bulk |
| Revoke one, Revoke all for user | Detail drawer (metadata + client) | Policies, risk, audit link |
| Permissions + L3 endpoints | “Your session” + confirmations | Export CSV |

**Biggest missing piece right now:** **LastSeenAt** — without it you can’t tell if a session is actually alive.

---

## 6. Optional: DB tables (for persistence beyond Redis)

When you want durable session history and revocations:

- **um.Sessions** (or equivalent): sessionId, userId, createdAt, expiresAt, lastSeenAt, revokedAt, revokedByUserId, revokeReason, clientIp, userAgent, deviceFingerprint?, rolesSnapshotJson?, permissionsHash?, correlationId?  
- **um.SessionRevocations**: id, sessionId, userId, revokedAt, revokedByUserId, reason.  
- Redis (or cache) still holds “live” session for fast auth; DB holds history and supports reporting/audit.

---

*Ref: ADR-0009 (Redis session store); Session Management UI (L2); L3 admin session routes.*
