# Facilities Ticketing API Contract

## Scope

This contract covers the Facilities ticketing process across two public L3 namespaces:

- Facilities-owned API: `/api/facilities/*`
- Ops-owned API: `/api/ops/facilities-ticketing/*`

Both namespaces proxy to shared L4 facilities handlers and data model (`facilities.*`), but use distinct permission families.

## Permission Families

- Facilities:
  - `facilities-matrix.read`
  - `facilities-matrix.write`
  - `facilities-tickets.create`
  - `facilities-tickets.read`
  - `facilities-tickets.review`
  - `facilities-tickets.request-info`
  - `facilities-tickets.communicate`
- Ops:
  - `ops-facilities-ticketing.create`
  - `ops-facilities-ticketing.read`
  - `ops-facilities-ticketing.review`
  - `ops-facilities-ticketing.request-info`
  - `ops-facilities-ticketing.communicate`

## Facilities Namespace (`/api/facilities/*`)

### Matrix and Assignment APIs

| Route | Method | Permission | Purpose |
|---|---|---|---|
| `/api/facilities/matrix/rules` | GET | `facilities-matrix.read` | List active/inactive matrix rules |
| `/api/facilities/matrix/rules` | POST | `facilities-matrix.write` | Create matrix rule |
| `/api/facilities/matrix/rules/:matrixRuleId` | PATCH | `facilities-matrix.write` | Update matrix rule |
| `/api/facilities/matrix/rules/:matrixRuleId` | DELETE | `facilities-matrix.write` | Soft-delete matrix rule |
| `/api/facilities/matrix/venue-responder-assignments` | GET | `facilities-matrix.read` | List venue responder assignments |
| `/api/facilities/matrix/venue-responder-assignments` | POST | `facilities-matrix.write` | Upsert venue responder assignment |
| `/api/facilities/matrix/venue-responder-assignments/:assignmentId` | DELETE | `facilities-matrix.write` | Delete assignment |

### Ticketing APIs

| Route | Method | Permission | Purpose |
|---|---|---|---|
| `/api/facilities/ticketing/venues` | GET | any of create/read/review | Load scoped venues |
| `/api/facilities/ticketing/matrix-options` | GET | any of create/read/review | Load matrix answer options |
| `/api/facilities/tickets` | GET | any of read/review | List tickets in scoped venues |
| `/api/facilities/tickets` | POST | `facilities-tickets.create` | Create ticket |
| `/api/facilities/tickets/:ticketId` | PATCH | `facilities-tickets.review` | Update status/assignee/urgency |
| `/api/facilities/venue-roles` | GET | any of read/review | Resolve current user's manager roles for venue |
| `/api/facilities/tickets/:ticketId/approve` | POST | `facilities-tickets.review` | Approve done ticket as VM or RM/CM |
| `/api/facilities/tickets/:ticketId/reject` | POST | `facilities-tickets.review` | Reject done ticket; reopen workflow |
| `/api/facilities/tickets/:ticketId/timeline` | GET | any of read/review | Full workflow timeline (events + info requests) |
| `/api/facilities/tickets/:ticketId/messages` | GET | any of read/review | List ticket collaboration messages |
| `/api/facilities/tickets/:ticketId/messages` | POST | any of review/communicate | Add internal/public message |
| `/api/facilities/tickets/:ticketId/info-requests` | GET | any of read/review | List information requests |
| `/api/facilities/tickets/:ticketId/info-requests` | POST | any of review/request-info | Open information request |
| `/api/facilities/tickets/:ticketId/info-requests/:infoRequestId/answer` | POST | any of review/request-info | Answer/close information request |
| `/api/facilities/tickets/:ticketId/issue-attachments/:attachmentId/content` | GET | any of read/review | Stream issue attachment bytes |
| `/api/facilities/tickets/:ticketId/info-request-attachments/:attachmentId/content` | GET | any of read/review | Stream info-request attachment bytes |

### Preventive APIs

| Route | Method | Permission | Purpose |
|---|---|---|---|
| `/api/facilities/preventive/schedules` | GET | any of create/read/review | List preventive schedules |
| `/api/facilities/preventive/schedules` | POST | any of create/review | Create preventive schedule |
| `/api/facilities/preventive/instances` | GET | any of create/read/review | List generated preventive instances |
| `/api/facilities/preventive/instances/:instanceId/context` | GET | any of read/review | Load checklist + submission context |
| `/api/facilities/preventive/review-queue` | GET | any of read/review | List under-review preventive submissions |
| `/api/facilities/preventive/instances/:instanceId/submit` | POST | any of create/review | Submit checklist hand-in (`under_review`) |
| `/api/facilities/preventive/instances/:instanceId/review` | POST | `facilities-tickets.review` | Approve/reject submission |

### Analytics APIs

| Route | Method | Permission | Purpose |
|---|---|---|---|
| `/api/facilities/analytics/overview` | GET | `facilities-tickets.read` | Aggregated ticket stats (open/closed/overdue counts, avg resolution time) |
| `/api/facilities/analytics/sla-performance` | GET | `facilities-tickets.read` | SLA compliance metrics by venue/category |

### Media Upload APIs (chunked)

| Route | Method | Permission | Purpose |
|---|---|---|---|
| `/api/facilities/media/upload-sessions` | POST | `facilities-tickets.create` | Create upload session |
| `/api/facilities/media/upload-sessions/:sessionId` | GET | any of create/read/review | Read upload session state |
| `/api/facilities/media/upload-sessions/:sessionId/parts/:partNo` | PUT | `facilities-tickets.create` | Upload one chunk |
| `/api/facilities/media/upload-sessions/:sessionId/complete` | POST | `facilities-tickets.create` | Finalize chunks to media asset |
| `/api/facilities/media/upload-sessions/:sessionId` | DELETE | `facilities-tickets.create` | Abort upload session |

## Ops Namespace (`/api/ops/facilities-ticketing/*`)

| Route | Method | Permission | Purpose |
|---|---|---|---|
| `/api/ops/facilities-ticketing/venues` | GET | any of ops create/read/review | Load scoped venues for Ops console |
| `/api/ops/facilities-ticketing/matrix-options` | GET | any of ops create/read/review | Load matrix options for Ops console |
| `/api/ops/facilities-ticketing/tickets` | GET | any of ops read/review | List tickets in Ops review/creation flow |
| `/api/ops/facilities-ticketing/tickets` | POST | `ops-facilities-ticketing.create` | Create ticket from Ops surface |
| `/api/ops/facilities-ticketing/tickets/:ticketId` | PATCH | `ops-facilities-ticketing.review` | Update ticket fields in Ops flow |
| `/api/ops/facilities-ticketing/venue-roles` | GET | any of ops read/review | Get VM/RM/CM roles for approval UI |
| `/api/ops/facilities-ticketing/tickets/:ticketId/approve` | POST | `ops-facilities-ticketing.review` | Approve in Ops flow |
| `/api/ops/facilities-ticketing/tickets/:ticketId/reject` | POST | `ops-facilities-ticketing.review` | Reject in Ops flow |
| `/api/ops/facilities-ticketing/tickets/:ticketId/timeline` | GET | any of ops read/review | Fetch ticket workflow timeline |
| `/api/ops/facilities-ticketing/tickets/:ticketId/messages` | GET | any of ops read/review | List ticket messages |
| `/api/ops/facilities-ticketing/tickets/:ticketId/messages` | POST | any of ops review/communicate | Add ticket message |
| `/api/ops/facilities-ticketing/tickets/:ticketId/info-requests` | GET | any of ops read/review | List information requests |
| `/api/ops/facilities-ticketing/tickets/:ticketId/info-requests` | POST | any of ops review/request-info | Forbidden by policy (Ops cannot create requests) |
| `/api/ops/facilities-ticketing/tickets/:ticketId/info-requests/:infoRequestId/answer` | POST | any of ops review/request-info | Answer existing information request |
| `/api/ops/facilities-ticketing/tickets/:ticketId/issue-attachments/:attachmentId/content` | GET | any of ops read/review | Stream issue attachment bytes |
| `/api/ops/facilities-ticketing/tickets/:ticketId/info-request-attachments/:attachmentId/content` | GET | any of ops read/review | Stream info-request attachment bytes |
| `/api/ops/facilities-ticketing/preventive/schedules` | GET | any of ops read/review | List preventive schedules for Ops Kanban |
| `/api/ops/facilities-ticketing/preventive/instances` | GET | any of ops read/review | List preventive instances |
| `/api/ops/facilities-ticketing/preventive/instances/:instanceId/context` | GET | any of ops read/review | Load preventive checklist context |
| `/api/ops/facilities-ticketing/preventive/instances/:instanceId/submit` | POST | `ops-facilities-ticketing.review` | Submit preventive hand-in from Ops |
| `/api/ops/facilities-ticketing/media/upload-sessions` | POST | `ops-facilities-ticketing.create` | Create upload session |
| `/api/ops/facilities-ticketing/media/upload-sessions/:sessionId` | GET | any of ops create/read/review | Read upload session |
| `/api/ops/facilities-ticketing/media/upload-sessions/:sessionId/parts/:partNo` | PUT | `ops-facilities-ticketing.create` | Upload one chunk |
| `/api/ops/facilities-ticketing/media/upload-sessions/:sessionId/complete` | POST | `ops-facilities-ticketing.create` | Finalize upload session |
| `/api/ops/facilities-ticketing/media/upload-sessions/:sessionId` | DELETE | `ops-facilities-ticketing.create` | Abort upload session |

## Data Touchpoints

Primary tables:

- `facilities.MatrixRules`
- `facilities.VenueResponderAssignments`
- `facilities.Tickets`
- `facilities.TicketEvents`
- `facilities.TicketMessages`
- `facilities.TicketInfoRequests`
- `facilities.TicketInfoRequestAttachments`
- `facilities.IssueAttachments`
- `facilities.PreventiveSchedules`
- `facilities.PreventiveInstances`
- `facilities.PreventiveInstanceSubmissions`
- `facilities.PreventiveInstanceSubmissionItems`
- `facilities.PreventiveInstanceSubmissionAttachments`
- `um.Venues`
- `um.Users`
- `um.VenueManagers`

## Workflow Notes

- Ticket assignee defaults from `facilities.VenueResponderAssignments` only at **creation time** when queue resolves to `internal_td_queue`.
- Manual assignee overrides are allowed after creation.
- Done-state review requires VM and RM/CM approvals.
- Rejection reopens ticket to `in_progress` and clears approval fields.
- Preventive instances follow state progression: `scheduled|due|overdue|todo|in_progress -> under_review -> approved` (or reject back to `todo|in_progress`).
- All Facilities/Ops routes enforce scoped venue access before touching data (403 on out-of-scope `venue_id`).
