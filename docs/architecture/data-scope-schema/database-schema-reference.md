# Database Schema Reference

This document is the canonical schema reference for application behavior that depends on SQL constraints and indexes (especially sync jobs and idempotency logic).

It is intentionally practical: it focuses on keys, constraints, and indexes that affect behavior.

## Source of truth

- SQL DDL scripts in `docs/setup/`
- Live database schema (for migrated environments)
- DDL snapshots shared during debugging sessions (captured below)

## DDL Snapshot (Part 1)

Captured from a live DB export shared in chat on 2026-02-10.

### `jobs.JobDefinitions`

- **PK:** `JobDefinitionId`
- **Unique:** `UQ_JobDefinitions_JobType (JobType)`
- **Checks:** positive `MaxAttempts`, positive `TimeoutSeconds`, non-negative `DefaultPriority`
- **Key indexes:** `IX_JobDefinitions_IsEnabled`, `IX_JobDefinitions_JobType`, `IX_JobDefinitions_JobGroup`

### `jobs.JobRuns`

- **PK:** `JobRunId`
- **FKs:** to `jobs.JobDefinitions`, `jobs.JobSchedules`, `um.Users`
- **Checks:** valid `Status`, valid `TriggeredBy`, positive `Attempt`, non-negative `Priority`
- **Key indexes:** status/time, job definition, schedule, idempotency, correlation, triggered-by-user

### `jobs.JobRunEvents`

- **PK:** `JobRunEventId` (identity)
- **FK:** `JobRunId -> jobs.JobRuns (ON DELETE CASCADE)`
- **Checks:** valid `Level`, valid `EventType`
- **Key indexes:** `IX_JobRunEvents_JobRunId`, filtered errors index

### `jobs.JobSchedules`

- **PK:** `JobScheduleId`
- **FKs:** to `jobs.JobDefinitions` (cascade), `um.Users`
- **Check:** `CronExpression IS NOT NULL`
- **Key indexes:** by job definition and scheduler poll (`IsEnabled`, `NextRunAtUtc`)

### `kanban.Boards`

- **PK:** `BoardId`
- **Unique:** `UQ_kanban_Boards_Slug (Slug)`
- **Key indexes:** `DepartmentKey`, filtered `IsActive`
- **Active slug convention (L3 mapping):**
  - `facilities` -> `facilities-main`
  - `finance` -> `finance-main`
  - `hr` -> `hr-main`
  - `it-development` -> `it-development`
  - `ops` -> `ops-main`
  - `marketing` -> `marketing-main`
  - `commerce` -> `commerce-main`
  - `service-centre` -> `service-centre-main`
  - `hq-expansion` -> `hq-expansion-main`
- **Seed notes:** baseline seed is in `docs/setup/create-kanban-schema.sql`; incremental backfills for existing environments are in `docs/setup/add-hr-kanban-board.sql` and `docs/setup/add-ops-facilities-kanban-boards.sql`.

### `kanban.Streams`

- **PK:** `StreamId`
- **FK:** `BoardId -> kanban.Boards (ON DELETE CASCADE)`
- **Unique:** `UQ_kanban_Streams_BoardId_StreamKey (BoardId, StreamKey)`

### `kanban.Tasks`

Tasks, projects, and subtasks for department boards. Supports recurrence via template/instance rows (see [kanban-recurrence-instances.md](../feature-specific/kanban-recurrence-instances.md)).

- **PK:** `TaskId` (UNIQUEIDENTIFIER, default NEWID())
- **Columns:**  
  `BoardId`, `TaskType`, `ParentTaskId`, `StreamKey`, `ColumnId`, `Title`, `ContextSubtitle`,  
  `OwnerUserId`, `AssigneeUserId`, `DueDate`, `Priority`, `Blocked`, `Recurrence`, `LinkedObjects`,  
  `CreatedAt`, `UpdatedAt`, `BatchId`, `Vendor`, `Amount`, `PayPeriod`,  
  `RecurrenceRule` (NVARCHAR(MAX) NULL, JSON), `RecurrenceSeriesId` (UNIQUEIDENTIFIER NULL),  
  `OccurrenceDate` (DATE NULL), `TemplateTaskId` (UNIQUEIDENTIFIER NULL)
- **FKs:**  
  `BoardId -> kanban.Boards (ON DELETE CASCADE)`,  
  `ParentTaskId -> kanban.Tasks`, `OwnerUserId` / `AssigneeUserId -> um.Users`,  
  `RecurrenceSeriesId -> kanban.Tasks` (instance → template),  
  `TemplateTaskId -> kanban.Tasks` (instance subtask → template subtask)
- **Checks:** `TaskType IN ('task','project','subtask')`, `Priority IN ('low','medium','high')`,  
  `Recurrence IN ('none','daily','weekly','monthly','quarterly','yearly')`
- **Indexes:**  
  `IX_kanban_Tasks_BoardId`, `IX_kanban_Tasks_BoardId_ColumnId`,  
  `IX_kanban_Tasks_ParentTaskId` (filtered), `IX_kanban_Tasks_AssigneeUserId` (filtered),  
  `IX_kanban_Tasks_DueDate` (filtered), `IX_kanban_Tasks_OccurrenceDate` (filtered),  
  `IX_kanban_Tasks_RecurrenceSeriesId` (filtered)

**Canonical DDL (live schema):**

```sql
CREATE TABLE [kanban].[Tasks] (
    [TaskId]             UNIQUEIDENTIFIER DEFAULT (newid()) NOT NULL,
    [BoardId]            UNIQUEIDENTIFIER NOT NULL,
    [TaskType]           NVARCHAR(32) NOT NULL,
    [ParentTaskId]       UNIQUEIDENTIFIER NULL,
    [StreamKey]          NVARCHAR(64) NOT NULL,
    [ColumnId]           NVARCHAR(64) NOT NULL,
    [Title]              NVARCHAR(500) NOT NULL,
    [ContextSubtitle]    NVARCHAR(500) NULL,
    [OwnerUserId]        UNIQUEIDENTIFIER NULL,
    [AssigneeUserId]     UNIQUEIDENTIFIER NULL,
    [DueDate]            DATE NULL,
    [Priority]           NVARCHAR(32) DEFAULT ('medium') NOT NULL,
    [Blocked]            BIT DEFAULT ((0)) NOT NULL,
    [Recurrence]         NVARCHAR(32) DEFAULT ('none') NOT NULL,
    [LinkedObjects]      NVARCHAR(MAX) NULL,
    [CreatedAt]          DATETIME2(7) DEFAULT (sysutcdatetime()) NOT NULL,
    [UpdatedAt]          DATETIME2(7) DEFAULT (sysutcdatetime()) NOT NULL,
    [BatchId]            NVARCHAR(64) NULL,
    [Vendor]             NVARCHAR(200) NULL,
    [Amount]             NVARCHAR(64) NULL,
    [PayPeriod]          NVARCHAR(64) NULL,
    [RecurrenceRule]     NVARCHAR(MAX) NULL,
    [RecurrenceSeriesId] UNIQUEIDENTIFIER NULL,
    [OccurrenceDate]     DATE NULL,
    [TemplateTaskId]     UNIQUEIDENTIFIER NULL,
    PRIMARY KEY CLUSTERED ([TaskId]),
    CONSTRAINT [CK_kanban_Tasks_Priority] CHECK ([Priority] IN ('high','medium','low')),
    CONSTRAINT [CK_kanban_Tasks_Recurrence] CHECK ([Recurrence] IN ('yearly','quarterly','monthly','weekly','daily','none')),
    CONSTRAINT [CK_kanban_Tasks_TaskType] CHECK ([TaskType] IN ('subtask','project','task')),
    CONSTRAINT [FK_kanban_Tasks_AssigneeUserId] FOREIGN KEY ([AssigneeUserId]) REFERENCES [um].[Users]([UserId]),
    CONSTRAINT [FK_kanban_Tasks_BoardId] FOREIGN KEY ([BoardId]) REFERENCES [kanban].[Boards]([BoardId]) ON DELETE CASCADE,
    CONSTRAINT [FK_kanban_Tasks_OwnerUserId] FOREIGN KEY ([OwnerUserId]) REFERENCES [um].[Users]([UserId]),
    CONSTRAINT [FK_kanban_Tasks_ParentTaskId] FOREIGN KEY ([ParentTaskId]) REFERENCES [kanban].[Tasks]([TaskId]),
    CONSTRAINT [FK_kanban_Tasks_RecurrenceSeriesId] FOREIGN KEY ([RecurrenceSeriesId]) REFERENCES [kanban].[Tasks]([TaskId]),
    CONSTRAINT [FK_kanban_Tasks_TemplateTaskId] FOREIGN KEY ([TemplateTaskId]) REFERENCES [kanban].[Tasks]([TaskId])
);
-- Indexes: IX_kanban_Tasks_OccurrenceDate (OccurrenceDate WHERE NOT NULL),
-- IX_kanban_Tasks_DueDate (DueDate WHERE NOT NULL), IX_kanban_Tasks_BoardId_ColumnId,
-- IX_kanban_Tasks_BoardId, IX_kanban_Tasks_ParentTaskId (WHERE NOT NULL),
-- IX_kanban_Tasks_AssigneeUserId (WHERE NOT NULL), IX_kanban_Tasks_RecurrenceSeriesId (WHERE NOT NULL).
```

### `kanban.SavedViews`

- **PK:** `SavedViewId`
- **FKs:** board, user (both cascade)
- **Key indexes:** by board and user

### `facilities.MatrixRules`

Base decision matrix used for facilities ticket intake and auto-routing.

- **PK:** `MatrixRuleId`
- **Unique:** `UQ_facilities_MatrixRules_PathVersion (CategoryKey, SubCategoryKey, RequirementKey, AnswerKey, VersionNo)`
- **Checks:** valid `ImpactLevel`, valid `ResolverType`, valid lead-time rule, valid date range
- **Key indexes:** `IX_facilities_MatrixRules_Lookup (IsActive, CategoryKey, SubCategoryKey, RequirementKey, SortOrder)`

### `facilities.Tickets`

Operational facilities ticket entity created from matrix decisions.

- **PK:** `TicketId`
- **FKs:** `VenueId -> um.Venues`, `MatrixRuleId -> facilities.MatrixRules`, `AssignedToUserId -> um.Users`, `RequestedByUserId -> um.Users`
- **Checks:** valid `Status`, valid `Urgency`, valid `AutoAssignmentQueue`, valid `ClosedAt` range
- **Approval columns:** `VmApprovedAt`, `VmApprovedByUserId`, `VmReviewOutcome`, `VmReviewNote`, `RmApprovedAt`, `RmApprovedByUserId`
- **Approval checks/FKs:** `CK_facilities_Tickets_VmReviewOutcome`, `FK_facilities_Tickets_VmApprovedByUser`, `FK_facilities_Tickets_RmApprovedByUser`
- **Key indexes:** status+urgency, venue+status, requested-by, assigned-to

### `facilities.TicketEvents`

Timeline/audit log for facilities ticket transitions.

- **PK:** `EventId`
- **FKs:** `TicketId -> facilities.Tickets (ON DELETE CASCADE)`, `CreatedByUserId -> um.Users`
- **Checks:** valid `EventType` including approval flow events:
  - base: `created`, `status_changed`, `assignment_changed`, `urgency_changed`, `review_added`, `comment`, `closed`, `reopened`
  - approvals: `vm_approved`, `rm_approved`, `approval_rejected`
- **Key indexes:** `IX_facilities_TicketEvents_TicketCreatedAt`

### `facilities.VenueResponderAssignments`

Venue-level responder mapping used for creation-time auto-assignment.

- **PK:** `AssignmentId`
- **Unique:** `UQ_facilities_VenueResponderAssignments_UniquePair (VenueId, ResponderUserId, ResolverQueue)`
- **FKs:** `VenueId -> um.Venues`, `ResponderUserId -> um.Users`, plus created/updated-by user FKs
- **Checks:** valid `ResolverQueue` (`internal_td_queue`, `external_expert_queue`)
- **Key indexes:** `IX_facilities_VenueResponderAssignments_Lookup (VenueId, ResolverQueue, IsActive, Priority, CreatedAt)`
- **Behavioral note:** ticket service uses this only at ticket creation; assignee can be manually overridden later.

### `um.Users`

- **PK:** `UserId`
- **Unique:** `UQ_Users_Email`, `UQ_Users_EntraObjectId`
- **FK:** optional `DepartmentId -> um.Departments`
- **Key indexes:** email, active users, department

### `um.Departments`

- **PK:** `DepartmentId`
- **Unique:** `UQ_Departments_DepartmentKey`
- **Key indexes:** filtered active

### `um.Roles`

- **PK:** `RoleId`
- **Unique:** `UQ_Roles_RoleKey`, plus unique index `(DepartmentId, DisplayName)`
- **FK:** `DepartmentId -> um.Departments`

### `um.Permissions`

- **PK:** `PermissionId`
- **Unique:** `UQ_Permissions_PermissionKey`
- **Key indexes:** `Resource`, `(Resource, Action)`

### `um.RolePermissions`

- **PK:** composite `(RoleId, PermissionId)`
- **FKs:** roles, permissions (cascade), granted-by user (set null)

### `um.UserRoles`

- **PK:** composite `(UserId, RoleId)`
- **FKs:** users, roles (cascade), assigned-by user

### `um.UserEntraGroups`

- **PK:** composite `(UserId, GroupId)`
- **FKs:** users and entra groups (cascade)

### `um.EntraGroups`

- **PK:** `GroupId`

### `um.EntraGroupRoleMap`

- **PK:** composite `(GroupId, RoleId)`
- **FKs:** entra groups and roles (cascade), created-by user (set null)

### `um.AccessProfileCache`

- **PK:** `UserId`
- **FK:** `UserId -> um.Users (ON DELETE CASCADE)`
- **Key indexes:** `ExpiresAt`

### `um.RoleAssignmentRules`

- **PK:** `RuleId`
- **Checks:** at least one of `Department` or `JobTitle`, positive `Priority`
- **FK:** `RoleId -> um.Roles`

### `um.Venues` related mappings and assignments

#### `um.VenueMappings`
- **PK:** `MappingId`
- **Unique:** `UQ_VenueMappings_SourceSystem_SourceVenueId`
- **FK:** `VenueId -> um.Venues (ON DELETE CASCADE)`
- **Trigger:** `um.TR_VenueMappings_OnePrimaryPerSource` enforces at most one primary mapping per `(VenueId, SourceSystem)`

#### `um.VenueManagers`
- **PK:** `VenueManagerId`
- **Unique:** `UQ_VenueManagers_UserId_VenueId_ManagerType`
- **Check:** valid manager type (`VM|RM|CM|MD|ADM`)
- **FKs:** venue/user/assigned-by

#### `um.UserVenueRoles`
- **PK:** `UserVenueRoleId`
- **Unique:** `UQ_UserVenueRoles_UserId_VenueId_RoleId`
- **FKs:** user, venue, role, assigned-by

## Sync-Key Policy (for worker jobs)

Whenever a worker syncs table data, this must stay aligned:

1. table unique constraints (business key + source key),
2. worker dedupe key in staging,
3. worker merge `ON` key in target,
4. setup and migration SQL scripts.

If any one differs, retries/dead-letter loops and duplicate-key failures are likely.

## DDL Snapshot (Part 2)

Captured from the follow-up live DB export shared in chat on 2026-02-10.

### `um.Venues`

- **PK:** `VenueId`
- **Unique:** `UQ_Venues_Name`, filtered unique `UQ_Venues_Code (Code IS NOT NULL)`
- **Key indexes:** `Name`, `IsActive`, filtered `CountryCode`, filtered `Region`
- **Franchise flag:** IsFranchise BIT NOT NULL DEFAULT 0 — used by venue access resolution (excludeFranchise/onlyFranchise) and BDW franchise scoping
- **Geocoding:** Latitude FLOAT NULL, Longitude FLOAT NULL — populated by `venues.geocode` worker job via OpenCage; used by brand-mapping map markers

### `um.VenueRoles`

- **PK:** `VenueRoleId`
- **Unique:** `UQ_VenueRoles_VenueId_RoleId`
- **FKs:** `VenueId -> um.Venues`, `RoleId -> um.Roles`

### `workforce.Offices`

- **PK:** `OfficeId`
- **Unique:** `UQ_Offices_Name`, `UQ_Offices_SourceSystem_SourceKey`, filtered unique `UQ_Offices_AccountantId`
- **Key indexes:** by source key, name, accountant id
- **Sync note:** office upsert must reconcile both source key and name/accountant identity.

### `workforce.Departments`

- **PK:** `DepartmentId`
- **Unique:** `UQ_Departments_OfficeId_Name`, `UQ_Departments_SourceSystem_SourceKey`
- **FK:** `OfficeId -> workforce.Offices (ON DELETE CASCADE)`

### `workforce.Teams`

- **PK:** `TeamId`
- **Unique:** `UQ_Teams_DepartmentId_Name`, `UQ_Teams_SourceSystem_SourceKey`
- **FKs:** `DepartmentId -> workforce.Departments (ON DELETE CASCADE)`, `OfficeId -> workforce.Offices`

### `workforce.Functions`

- **PK:** `FunctionId`
- **Unique:** `UQ_Functions_SourceSystem_SourceKey`
- **FK:** `OfficeId -> workforce.Offices (ON DELETE CASCADE)`

### `workforce.Employees`

- **PK:** `EmployeeId`
- **Unique:** `UQ_Employees_SourceSystem_SourceKey`
- **FKs:** office, department, team, function
- **Checks:** age, date ranges, status, positive wage/hour values, valid employment type
- **Key indexes:** source key, office, department, team, status, accountant number, demographic composites

### `workforce.Contracts`

- **PK:** `ContractId`
- **Unique:** `UQ_Contracts_SourceSystem_SourceKey`
- **FK:** `EmployeeId -> workforce.Employees (ON DELETE CASCADE)`
- **Checks:** date range, positive hours/salary

### `workforce.Hours`

- **PK:** `HourId`
- **Unique:** `UQ_Hours_SourceSystem_SourceKey`
- **FKs:** office, employee, department, team
- **Checks:** positive `Hours`, non-negative `BreakHours`, `ExitTime > EnterTime` when both present
- **Column type note:** live schema now uses `DATETIME2(7)` for `EnterTime`/`ExitTime` (migrated from `TIME`).

### `workforce.Leave`

- **PK:** `LeaveId`
- **Unique:** `UQ_Leave_SourceSystem_SourceKey`
- **FKs:** office, employee
- **Checks:** valid status (`pending|approved|rejected`), positive days/hours, date ordering

### `workforce.Sickness`

- **PK:** `SicknessId`
- **Unique:** `UQ_Sickness_SourceSystem_SourceKey`
- **FKs:** office, employee
- **Checks:** positive days/hours, valid date ordering

### `workforce.Planning`

- **PK:** `PlanningId`
- **Unique:** `UQ_Planning_SourceSystem_SourceKey`
- **Shift-level unique key:** `UQ_Planning_EmployeeId_OfficeId_Date_StartTime_EndTime`
- **FKs:** office, employee, department, team
- **Checks:** positive hours (if present), non-negative break hours
- **Sync note:** dedupe and merge should align with shift-level business key.

### `workforce.GuestTypes`

- **PK:** `GuestTypeId`
- **Unique:** `UQ_GuestTypes_OfficeId_TypeId`, `UQ_GuestTypes_SourceSystem_SourceKey`
- **FK:** `OfficeId -> workforce.Offices`

### `workforce.Prognosis`

- **PK:** `PrognosisId`
- **Unique:** `UQ_Prognosis_SourceSystem_SourceKey`, `UQ_Prognosis_OfficeId_TypeId_PrognosisDate`
- **FKs:** office, optional guest type
- **Checks:** non-negative guests/spending/turnover

### `workforce.Summaries`

- **PK:** `SummaryId`
- **Unique:** `UQ_Summaries_SourceSystem_SourceKey`, `UQ_Summaries_OfficeId_Date`
- **FK:** `OfficeId -> workforce.Offices`
- **Checks:** non-negative values, day/week bounds

### `workforce.Turnover`

- **PK:** `TurnoverId`
- **Unique:** `UQ_Turnover_SourceSystem_SourceKey`
- **FK:** `OfficeId -> workforce.Offices`
- **Checks:** non-negative sold/value/turnover

### Hash tables

#### `workforce.EmployeeHash`
- **PK:** `EmployeeHashId`
- **Unique:** per employee and per hash (`UQ_EmployeeHash_EmployeeId`, `UQ_EmployeeHash_Hash`)
- **FK:** `EmployeeId -> workforce.Employees (ON DELETE CASCADE)`

#### `workforce.OfficeHash`
- **PK:** `OfficeHashId`
- **Unique:** per office and per hash (`UQ_OfficeHash_OfficeId`, `UQ_OfficeHash_Hash`)
- **FK:** `OfficeId -> workforce.Offices (ON DELETE CASCADE)`

### Staging tables (part 2)

- Present for all major workforce entities: `*Staging` tables for `Offices`, `Departments`, `Teams`, `Functions`, `Employees`, `Contracts`, `Hours`, `Planning`, `Leave`, `Sickness`, `Prognosis`, `Summaries`, `Turnover`, plus hash staging tables.
- `workforce.PlanningStaging` has non-unique helper indexes:
  - `IX_PlanningStaging_EmployeeOfficeDateTime`
  - `IX_PlanningStaging_SourceKey`
- `workforce.HoursStaging` now uses `DATETIME2(7)` for `EnterTime` and `ExitTime`.

### Data-quality note from DDL snapshot

- The snapshot includes a duplicated `CREATE TABLE workforce.EmployeesStaging` block.
- Treat that as an export artifact, not intended dual table definitions.

## Schema-to-Worker Mapping (Workforce)

This is the operational mapping used by L5d workforce sync jobs.

| Target table | Worker | Source endpoint | Dedupe key | Upsert / merge key | Notes |
|---|---|---|---|---|---|
| `workforce.Offices` | `offices.py` | `/nostradamus/offices` | n/a | `SourceSystem+SourceKey`, fallback by `Name` | Handles key drift by claiming existing name row |
| `workforce.Departments` | `departments.py` | `/nostradamus/departments` | n/a | `SourceSystem+SourceKey`, fallback by `(OfficeId, Name)` | Skips when office not found |
| `workforce.Teams` | `teams.py` | `/nostradamus/teams` | n/a | `SourceSystem+SourceKey`, fallback by `(DepartmentId, Name)` | Skips missing office/dept/name |
| `workforce.Functions` | `functions.py` | `/nostradamus/functions` | n/a | `SourceSystem+SourceKey` | Depends on department/office resolution |
| `workforce.Employees` | `employees.py` | `/nostradamus/staff` | staging dedupe on `SourceSystem+SourceKey` | `SourceSystem+SourceKey` | Maintains `EmployeeHash` side table |
| `workforce.Contracts` | `contracts.py` | `/nostradamus/contracts` | n/a | `SourceSystem+SourceKey` | Requires employee mapping |
| `workforce.Hours` | `hours.py` | `/nostradamus/hours` | chunk-level validation skip | `SourceSystem+SourceKey` | Requires valid enter/exit chronology; supports `DATETIME2(7)` |
| `workforce.Planning` | `planning.py` | `/nostradamus/planning` | preferred: `EmployeeId+OfficeId+Date+StartTime+EndTime` | preferred: same shift-level key | Compatibility fallback exists for legacy day-level unique constraint |
| `workforce.Sickness` | `sickness.py` | `/nostradamus/sickness` | n/a | `SourceSystem+SourceKey` | Requires office+employee resolution |
| `workforce.Leave` | `leave.py` | `/nostradamus/freedays` | n/a | `SourceSystem+SourceKey` | Requires office+employee resolution |
| `workforce.GuestTypes` | `guest_types.py` | `/nostradamus/guest-types` | n/a | `SourceSystem+SourceKey` | Source key often composite (`office:type`) |
| `workforce.Prognosis` | `prognosis.py` | `/nostradamus/prognosis` | n/a | `SourceSystem+SourceKey` | Source key often composite (`office:type:date`) |
| `workforce.Summaries` | `summaries.py` | `/nostradamus/summaries` | n/a | `SourceSystem+SourceKey` | Source key often composite (`office:date`) |
| `workforce.Turnover` | `turnover.py` | `/nostradamus/turnover` | n/a | `SourceSystem+SourceKey` | Source key often composite (`office:date:article`) |

## Bureau de Wit Tables (facilities schema)

Curated BDW tables populated by `L5d` BDW sync job via `usp_BureauDeWit_MergeAuditEtl`.

### `facilities.BureauDeWitAuditReports`
- **PK:** `AuditReportRowId`
- **Key columns:** `AuditId`, `LocationId`, `LocationName`, `City`, `AuditDateUtc`, `Score`, `MaxScore`, `ScorePerc`, `MajorPenalty`, `Auditor`, `Definitive`, `Deleted`, `ChangedOnRaw`, `LinkToReport`
- **Query invariant:** Latest version per `AuditId` is determined by `ROW_NUMBER() OVER (PARTITION BY AuditId ORDER BY ChangedOnRaw DESC, AuditReportRowId DESC)` where `rn = 1`
- **Read filter:** `Definitive = 1 AND (Deleted = 0 OR Deleted IS NULL)`

### `facilities.BureauDeWitAuditQuestionNodes`
- **PK:** `QuestionNodeRowId`
- **FK:** `AuditReportRowId -> facilities.BureauDeWitAuditReports`
- **Key columns:** `NodePathKey`, `QuestionText`, `QuestionNr`, `QuestionType`, `DepthLevel`, `IsLeaf`
- **Read filter for assessments:** Only `IsLeaf = 1` nodes are counted in aggregations
- **Chapter identification:** `DepthLevel = 1 AND QuestionType = 'HOOFDSTUK'`

### `facilities.BureauDeWitAuditQuestionAssessments`
- **PK:** `AssessmentRowId`
- **FK:** `QuestionNodeRowId -> facilities.BureauDeWitAuditQuestionNodes`
- **Key columns:** `ScoreColor` (GROEN/ORANJE/ROOD — normalized to GREEN/YELLOW/RED in API), `ScoreText`, `IsNotApplicable`, `Action`, `ActionResponsible`, `ActionDeadline`, `ActionStatus`
- **Color normalization:** DB stores Dutch values; API normalizes: `GROEN → GREEN`, `ORANJE → YELLOW`, `ROOD → RED`

### Schema-to-Worker Mapping (Bureau de Wit)

| Target table | Worker | Source | Merge key | Notes |
|---|---|---|---|---|
| `facilities.BureauDeWitAuditReports` | `L5d bdw sync` | Bureau de Wit external API | Via `usp_BureauDeWit_MergeAuditEtl` stored proc | Staging → merge pattern |
| `facilities.BureauDeWitAuditQuestionNodes` | `L5d bdw sync` | Bureau de Wit external API | Via stored proc (parent-child tree) | Includes `IsLeaf` and `DepthLevel` for tree navigation |
| `facilities.BureauDeWitAuditQuestionAssessments` | `L5d bdw sync` | Bureau de Wit external API | Via stored proc | Leaf-level scores and action items |

## Schema: `contracts` (Contract Register)

Source DDL: `docs/setup/create-contracts-schema.sql`

### `contracts.Contracts`
- **PK:** `ContractId`
- **FKs:** `UploadedByUserId -> um.Users`, `DeletedByUserId -> um.Users`, `ActiveExtractionId -> contracts.ContractExtractions`
- **Checks:** `Status IN ('processing','active','expired','terminated','deleted')`, `ExtractionStatus IN ('pending','running','completed','failed')`, `RenewalType IN ('silent','manual','none','unknown') OR NULL`
- **Soft delete:** `IsDeleted`, `DeletedAt`, `DeletedByUserId`
- **Key columns:** `BlobPath`, `FileSizeBytes` (BIGINT), `ExtractionStatus`, `ActiveExtractionId`
- **Key indexes:** `IX_contracts_Contracts_StatusExpiration` (filtered WHERE IsDeleted=0), `IX_contracts_Contracts_ExpirationDate`, `IX_contracts_Contracts_ExtractionStatus` (filtered WHERE IN pending/running/failed)

### `contracts.ContractParties`
- **PK:** `PartyId`
- **FK:** `ContractId -> contracts.Contracts ON DELETE CASCADE`
- **Checks:** `PartySide IN ('our_entity','counterparty','other')`
- **Key columns:** `PartyName`, `PartyRole`, `PartySide`, `RepresentativeName`, `RepresentativeEmail`
- **Key indexes:** `IX_contracts_ContractParties_ContractId`

### `contracts.ContractExtractions`
- **PK:** `ExtractionId`
- **FK:** `ContractId -> contracts.Contracts ON DELETE CASCADE`
- **Key columns:** `Model`, `Version`, `RawBlobPath`, `ExtractedFieldsJson`, `Confidence`, `IsActive`
- **Key indexes:** `IX_contracts_ContractExtractions_ContractExtractedAt` (ContractId, ExtractedAt DESC), `IX_contracts_ContractExtractions_Active` (filtered WHERE IsActive=1)

### `contracts.ContractAlerts`
- **PK:** `AlertId`
- **FK:** `ContractId -> contracts.Contracts ON DELETE CASCADE`
- **Checks:** `AlertType IN ('expiration_warning','renewal_reminder','cancellation_deadline')`
- **Unique:** `UQ_contracts_ContractAlerts_ContractTypeDate (ContractId, AlertType, AlertDate)` — ensures idempotent alert generation
- **Key columns:** `AlertDate`, `DaysAhead`, `IsSent`
- **Key indexes:** `IX_contracts_ContractAlerts_Pending` (filtered WHERE IsSent=0)

### `contracts.ContractNotes`
- **PK:** `NoteId`
- **FKs:** `ContractId -> contracts.Contracts ON DELETE CASCADE`, `AuthorUserId -> um.Users`
- **Key columns:** `Body`, `EditedAt`
- **Key indexes:** `IX_contracts_ContractNotes_ContractCreatedAt`

### `contracts.ContractAuditLog`
- **PK:** `AuditId`
- **FKs:** `ContractId -> contracts.Contracts ON DELETE CASCADE`, `PerformedByUserId -> um.Users`
- **Checks:** `Action IN ('created','updated','extracted','party_added','party_updated','party_removed','note_added','soft_deleted','restored')`
- **Key columns:** `Action`, `ChangedField`, `OldValue`, `NewValue`, `CorrelationId`
- **Key indexes:** `IX_contracts_ContractAuditLog_ContractCreatedAt`

### Schema-to-Worker Mapping (Contracts)

| Target table | Worker | Source | Key | Notes |
|---|---|---|---|---|
| contracts.Contracts | `L5d extraction` | Azure Document Intelligence | `ContractId` | Sets extraction_status, updates fields from extraction |
| contracts.ContractParties | `L5d extraction` | DI + field_extractor | `ContractId` | Replaced on re-extraction |
| contracts.ContractExtractions | `L5d extraction` | DI raw output | `ExtractionId` | One row per extraction run; IsActive for current |
| contracts.ContractAlerts | `L5d deadline-alerts` | Scheduled daily cron | `(ContractId, AlertType, AlertDate)` unique | Idempotent insert |

---

## `invoices` Schema

Source DDL: `docs/setup/create-invoices-schema.sql`

### `invoices.Tickets`
- **PK:** `TicketId` (uniqueidentifier, NEWID)
- **Unique:** `ZohoTicketId`
- **Key columns:** `Subject`, `SenderEmail`, `ZohoStatus`, `ZohoCreatedTime`, `ZohoDepartmentId`, `ProcessingStatus` (`ingested|classified|routed|skipped|failed`), `IngestedAtUtc`, `ThreadCount`, `AttachmentCount`
- **Derived columns:** `FlattenedThreadText`, `LatestInboundText`, `LatestInboundAt`, `LatestInboundFrom`
- **Key indexes:** `UQ_invoices_Tickets_ZohoTicketId`, `IX_invoices_Tickets_ProcessingStatus`

### `invoices.ThreadMessages`
- **PK:** `MessageId` (uniqueidentifier, NEWID)
- **FKs:** `TicketId -> invoices.Tickets ON DELETE CASCADE`
- **Key columns:** `ZohoThreadId`, `Direction` (`inbound|outbound|internal`), `Subject`, `FromEmail`, `ToAddresses`, `CcAddresses`, `Content`, `ContentHtml`, `ContentSummary`, `SentAt`, `ZohoCreatedTime`, `MessageIndex`, `HasAttachments`
- **Key indexes:** `IX_invoices_ThreadMessages_TicketId`

### `invoices.Attachments`
- **PK:** `AttachmentId` (uniqueidentifier, NEWID)
- **FKs:** `TicketId -> invoices.Tickets ON DELETE CASCADE`, `ThreadMessageId -> invoices.ThreadMessages`
- **Key columns:** `ZohoAttachmentId`, `OriginalFileName`, `ContentType`, `FileSizeBytes`, `ContentHash` (SHA-256), `BlobPath`, `ProcessingStatus` (`ingested|extracted|classified|resolved|failed`), `FailureReasonCode`, `RetryEligible` (BIT, default 1), `LastProcessedAtUtc`
- **Key indexes:** `IX_invoices_Attachments_TicketId`, `IX_invoices_Attachments_ProcessingStatus`, `IX_invoices_Attachments_ContentHash` (filtered)

### `invoices.Analyses`
- **PK:** `AnalysisId` (uniqueidentifier, NEWID)
- **FKs:** `AttachmentId -> invoices.Attachments ON DELETE CASCADE`
- **Key columns:** `ModelName`, `ModelVersion`, `PromptVersion`, `DiExtractedText`, `ClassifierInputText`, `RawOutputJson`, `NormalizedOutputJson`, `DocumentType`, `Confidence`, `SupplierName`, `InvoiceNumber`, `LikelyEntity`, `IsActive` (BIT)
- **Key indexes:** `IX_invoices_Analyses_AttachmentId`, `IX_invoices_Analyses_Active` (filtered where IsActive=1)

### `invoices.RoutingDecisions`
- **PK:** `DecisionId` (uniqueidentifier, NEWID)
- **FKs:** `AnalysisId -> invoices.Analyses`, `AttachmentId -> invoices.Attachments ON DELETE CASCADE`
- **Key columns:** `Classification`, `DecisionVersion`, `RouteStatus` (`pending|ready_to_route|routed|manual_review|skipped|failed`), `DestinationEmail`, `MatchedEntityName`, `ReasonCode` (`auto_matched|supplier_override|low_confidence|no_entity_match|not_invoice|multiple_matches|manual_override|retry|error`), `ReasonDetail`, `IsFinal` (BIT), `ForwardedAt`, `ForwardedTo`
- **Key indexes:** `IX_invoices_RoutingDecisions_AttachmentId`, `IX_invoices_RoutingDecisions_RouteStatus` (filtered)

### `invoices.EntityRoutingConfig`
- **PK:** `EntityConfigId`
- **Unique:** `EntityName`
- **Key columns:** `DestinationEmail`, `Country`, `IsActive`, `VatNumber` (NVARCHAR(50) NULL), `CocNumber` (NVARCHAR(50) NULL), `Address` (NVARCHAR(500) NULL), `Patterns` (NVARCHAR(MAX) NULL — JSON array of aliases)

### `invoices.SupplierPatternConfig`
- **PK:** `PatternId`
- **Key columns:** `SupplierPattern`, `MatchType` (`exact|contains|starts_with|regex`), `OverrideEntityName`, `IsActive`

### `invoices.ManualReviewActions`
- **PK:** `ReviewActionId`
- **FKs:** `DecisionId -> invoices.RoutingDecisions`
- **Key columns:** `ActionType` (`approved|rerouted|skipped|retried`), `PerformedByUserId`, `OverrideEntityName`, `OverrideEmail`, `Notes`

### `invoices.Reminders`
- **PK:** `ReminderId` (uniqueidentifier, NEWID)
- **FKs:** `AttachmentId -> invoices.Attachments`, `IntendedEntityId -> invoices.EntityRoutingConfig ON DELETE SET NULL`
- **Unique:** `UQ_invoices_Reminders_AttachmentId` (filtered WHERE IsDeleted=0)
- **Soft delete:** `IsDeleted`, `DeletedAt`, `DeletedBy`
- **Three-layer fields:**
  - Document layer (pipeline): `SupplierName`, `DocumentDate`, `DueDate`, `TotalAmount`, `Currency`, `InvoiceNumbers`, `ReferenceNumber`
  - Operational layer (user): `Status` (open/disputed/paid/closed), `Notes`, `Priority`
  - Reconciliation layer (future): `ExactSupplierId`, `ExactLedgerCode`, `MatchedInvoiceIds`, `ReconciliationStatus`, `ReconciledAt`, `ReconciledBy`
- **Key indexes:** `IX_invoices_Reminders_AttachmentId`, `IX_invoices_Reminders_Status` (filtered WHERE IsDeleted=0)

### `invoices.ReminderLineItems`
- **PK:** `LineItemId` (uniqueidentifier, NEWID)
- **FK:** `ReminderId -> invoices.Reminders ON DELETE CASCADE`
- **Key columns:** `Description`, `Amount`, `Currency`, `InvoiceNumber`, `InvoiceDate`, `Source` (pipeline/manual), `SortOrder`
- **Key indexes:** `IX_invoices_ReminderLineItems_ReminderId`

### Schema-to-Worker Mapping (Invoices)

| Target table | Worker | Source | Key | Notes |
|---|---|---|---|---|
| invoices.Tickets | `L5d invoices.router.zoho-sync` | Zoho Desk (via L4b) | `ZohoTicketId` (unique) | Idempotent upsert by ZohoTicketId |
| invoices.ThreadMessages | `L5d invoices.router.zoho-sync` | Zoho Desk (via L4b) | `ZohoMessageId` (unique) | Dedup by ZohoMessageId |
| invoices.Attachments | `L5d invoices.router.zoho-sync` | Zoho Desk (via L4b) | `ContentHash` | Dedup by hash; blob uploaded to L5f |
| invoices.Analyses | `L5d invoices.router.zoho-sync` | Azure DI + Azure OpenAI | `AttachmentId` | One row per extraction/classification run |
| invoices.RoutingDecisions | `L5d invoices.router.zoho-sync` | Worker resolve stage | `AnalysisId` | One per analysis; resolved by config lookup |
| invoices.Reminders | `L5d invoices.router.zoho-sync`, L4a /invoices/reminders CRUD | Zoho Desk (via L4b) + AI extraction | `AttachmentId` (filtered unique) | Auto-populated by pipeline; user-editable operational fields; soft delete |
| invoices.ReminderLineItems | `L5d invoices.router.zoho-sync`, L4a /invoices/reminders/{id}/line-items CRUD | AI extraction + manual | `ReminderId` | Source column distinguishes pipeline vs manual entries |

---

## SpendCloud Schema (`spendcloud.*`)

Synced from Google BigQuery (dataset: `spend_cloud_24indoor`, project: `review-api-484012`) via L5d workers.
Used for reminder reconciliation — cross-referencing received reminders with booked invoices.

### `spendcloud.Administrations`
- **PK:** `AdministrationId` (uniqueidentifier, NEWID)
- **Unique:** `UQ_SC_Administrations_SourceSystem_SourceKey`
- **Key columns:** `SourceId` (INT, BQ `_id_`), `Number`, `ExportNumber`, `Name`, `Active`
- **Sync tracking:** `SourceSystem` (default `spendcloud`), `SourceKey`, `LastSyncedAt`, `CreatedAt`, `UpdatedAt`

### `spendcloud.InvoiceStatuses`
- **PK:** `InvoiceStatusId` (uniqueidentifier, NEWID)
- **Unique:** `UQ_SC_InvoiceStatuses_SourceSystem_SourceKey`
- **Key columns:** `SourceId` (INT, BQ `_id_`), `Description`, `Active`

### `spendcloud.Relations`
- **PK:** `RelationId` (uniqueidentifier, NEWID)
- **Unique:** `UQ_SC_Relations_SourceSystem_SourceKey`
- **Key columns:** `SourceId`, `Number`, `Name`, `SearchCode`, `VatNumber`, `CocNumber`, `Address`, `PostalCode`, `City`, `EmailAddress`, `PhoneNumber`, `Active`, `Deleted`
- **Staging:** `spendcloud.RelationsStaging` (bulk MERGE; index on `SourceSystem`, `SourceKey`)

### `spendcloud.Invoices`
- **PK:** `InvoiceId` (uniqueidentifier, NEWID)
- **Unique:** `UQ_SC_Invoices_SourceSystem_SourceKey`
- **Key columns:** `SourceId`, `AdministrationSourceId`, `RelationSourceId`, `InvoiceDate`, `JournalNumber`, `PaymentReference` (reconciliation key), `OurPaymentReference`, `OrderNumber`, `InvoiceStatusId`, `TotalAmount`, `TotalAmountExVat`, `VatAmount`, `Period`, `Remark`, `InvoiceType`, `ExportId`, `LockedExportId`
- **Key indexes:** `IX_SC_Invoices_PaymentReference` (primary reconciliation lookup), `IX_SC_Invoices_JournalNumber`, `IX_SC_Invoices_RelationSourceId`, `IX_SC_Invoices_AdminSourceId`, `IX_SC_Invoices_InvoiceDate`, `IX_SC_Invoices_StatusId`

### `spendcloud.InvoiceLines`
- **PK:** `InvoiceLineId` (uniqueidentifier, NEWID)
- **Unique:** `UQ_SC_InvoiceLines_SourceSystem_SourceKey`
- **Key columns:** `SourceId`, `InvoiceSourceId`, `AdministrationId`, `TotalAmount`, `TotalAmountExVat`, `VatAmount`, `Period`, `Description`, `Remark`, `LedgerId`, `CostcenterId`, `CostunitId`, `CosttypeId`, `ProjectId`, `Quantity`

### Staging Tables (`spendcloud.RelationsStaging`, `spendcloud.InvoicesStaging`, `spendcloud.InvoiceLinesStaging`)
- Used by L5d sync workers for bulk MERGE operations (ADR-0008 pattern)
- Schema mirrors the target table (minus PK/defaults) for staging inserts

### Schema-to-Worker Mapping (SpendCloud)

| Target table | Worker | Source | Key | Notes |
|---|---|---|---|---|
| spendcloud.Administrations | `L5d spendcloud.sync.administrations` | BigQuery raw_00_administration (via L4b) | `SourceKey` (= BQ `_id_`) | Per-record upsert, ~80 rows |
| spendcloud.InvoiceStatuses | `L5d spendcloud.sync.invoice-statuses` | BigQuery raw_01_invoice_status (via L4b) | `SourceKey` | Per-record upsert, ~15 rows |
| spendcloud.Relations | `L5d spendcloud.sync.relations` | BigQuery raw_00_relation (via L4b) | `SourceKey` | Bulk staging + MERGE, ~7K rows |
| spendcloud.Invoices | `L5d spendcloud.sync.invoices` | BigQuery raw_01_invoice (via L4b) | `SourceKey` | Bulk staging + MERGE, ~53K rows |
| spendcloud.InvoiceLines | `L5d spendcloud.sync.invoice-lines` | BigQuery raw_01_invoice_line (via L4b) | `SourceKey` | Bulk staging + MERGE, ~150K rows |

---

## Integrations Schema (`integrations.*`)

Source DDL: `docs/setup/create-integrations-schema.sql`

### `integrations.OAuthProviders`

Centralized OAuth provider coordination for external API integrations (Loket, future providers).

- **PK:** `ProviderId` (UNIQUEIDENTIFIER, NEWID)
- **Unique:** `UQ_OAuthProviders_ProviderName` (ProviderName)
- **Checks:** `CK_OAuthProviders_Environment` (Environment IN ('production','acceptance','development')), `CK_OAuthProviders_Status` (Status IN ('connected','disconnected','expired','error'))
- **Key columns:** `ProviderName`, `DisplayName`, `TokenUrl`, `AuthorizeUrl`, `Scopes`, `Environment`, `Status`, `LastRefreshedAt`, `TokenExpiresAt`, `RefreshLockUntil`, `ErrorMessage`
- **Key indexes:** `IX_OAuthProviders_ProviderName`, `IX_OAuthProviders_Status`
- **Behavioral note:** `RefreshLockUntil` is used for distributed locking — when refreshing a token, the row is locked (UPDATE WHERE RefreshLockUntil < NOW) to prevent concurrent refresh races across replicas. Actual tokens are stored in Azure Key Vault (production) or local file (development), not in the DB.

---

## HR Schema (`hr.*`)

Source DDL: `docs/setup/create-hr-schema.sql`, `docs/setup/create-hr-sync-schema.sql`

### `hr.LoketEmployers`

Mapping between platform venues and Loket employer entities.

- **PK:** `LoketEmployerId` (UNIQUEIDENTIFIER, NEWID)
- **FK:** `VenueId -> um.Venues(VenueId)`
- **Unique:** `UQ_LoketEmployerExternalId` (ExternalEmployerId), `UQ_VenueId` (VenueId)
- **Key columns:** `VenueId`, `ExternalEmployerId`, `EmployerName`, `Country`, `IsActive`
- **Key indexes:** `IX_LoketEmployers_VenueId`, `IX_LoketEmployers_IsActive` (filtered)

### `hr.EmployeeTypes`

Employee type taxonomy (e.g., "Service", "Kitchen", "Bar").

- **PK:** `EmployeeTypeId` (UNIQUEIDENTIFIER, NEWID)
- **Unique:** `UQ_EmployeeTypes_Name` (Name)
- **Key columns:** `Name`, `Description`, `IsActive`

### `hr.SalaryMappings`

Age-based salary scales per employee type.

- **PK:** `SalaryMappingId` (UNIQUEIDENTIFIER, NEWID)
- **FK:** `EmployeeTypeId -> hr.EmployeeTypes(EmployeeTypeId)`
- **Unique:** `UQ_SalaryMappings_Type_Age` (EmployeeTypeId, AgeFrom, AgeTo)
- **Key columns:** `EmployeeTypeId`, `AgeFrom`, `AgeTo`, `HourlyRate`, `FulltimeSalary`, `IsActive`
- **Key indexes:** `IX_SalaryMappings_EmployeeTypeId`, `IX_SalaryMappings_IsActive` (filtered)

### `hr.ContractTemplates`

Loket contract template references by employment type.

- **PK:** `ContractTemplateId` (UNIQUEIDENTIFIER, NEWID)
- **Checks:** `CK_EmploymentType` (EmploymentType IN ('new','extension','change','fulltime','parttime','zero_hours'))
- **Key columns:** `Name`, `LoketTemplateCode`, `EmploymentType`, `IsDefault`, `IsActive`
- **Key indexes:** `IX_ContractTemplates_EmploymentType`

### `hr.EmployeeTypeFunctionMappings`

Mapping from employee type + venue to Loket organizational entity (function code).

- **PK:** `MappingId` (UNIQUEIDENTIFIER, NEWID)
- **FKs:** `EmployeeTypeId -> hr.EmployeeTypes`, `VenueId -> um.Venues`
- **Unique:** `UQ_EmpTypeFuncMap_Type_Venue` (EmployeeTypeId, VenueId)
- **Key columns:** `EmployeeTypeId`, `VenueId`, `LoketFunctionCode`, `LoketDepartmentCode`, `IsActive`
- **Key indexes:** `IX_EmpTypeFuncMap_EmployeeTypeId`, `IX_EmpTypeFuncMap_VenueId`

### `hr.EmployeeRequests`

Central request entity for all employee lifecycle actions (new, extension, change, ending).

- **PK:** `EmployeeRequestId` (UNIQUEIDENTIFIER, NEWID)
- **FKs:** `VenueId -> um.Venues`, `LoketEmployerId -> hr.LoketEmployers`, `EmployeeTypeId -> hr.EmployeeTypes`
- **Checks:** `CK_RequestType` (RequestType IN ('new','extension','change','ending')), `CK_Status` (Status IN ('draft','pending_approval','approved','rejected','processing','completed','failed','cancelled')), `CK_EmploymentType` (NULL or IN ('fulltime','parttime','zero_hours')), `CK_TerminationType` (NULL or IN ('resignation','dismissal','mutual','end_of_contract'))
- **Key columns:** `VenueId`, `LoketEmployerId`, `RequestType`, `RequesterUserId`, `ApproverUserId`, `Status`, `EmployeeFirstName`, `EmployeeLastName`, `EmployeeEmail`, `LoketConceptEmployeeId`, `LoketEmployeeId`, `LoketStatus`, `EmploymentType`, `ContractStartDate`, `ContractEndDate`, `HoursPerWeek`, `TerminationType`, `TerminationDate`, `TerminationReason`
- **Key indexes:** `IX_EmployeeRequests_VenueId`, `IX_EmployeeRequests_RequesterUserId`, `IX_EmployeeRequests_Status`, `IX_EmployeeRequests_RequestType`, `IX_EmployeeRequests_LoketConceptEmployeeId` (filtered), `IX_EmployeeRequests_LoketStatus` (filtered)

### `hr.OnboardingRequests`

Token-based onboarding forms for new employees (public access, no auth).

- **PK:** `OnboardingRequestId` (UNIQUEIDENTIFIER, NEWID)
- **FK:** `EmployeeRequestId -> hr.EmployeeRequests (ON DELETE CASCADE)`
- **Unique:** `UQ_Token` (Token), `UQ_EmployeeRequestId` (EmployeeRequestId)
- **Checks:** `CK_Status` (Status IN ('pending','submitted','processed','failed','expired'))
- **Key columns:** `EmployeeRequestId`, `Token`, `Status`, `FormData` (NVARCHAR(MAX), JSON), `ExpiresAt`
- **Key indexes:** `IX_OnboardingRequests_Token`, `IX_OnboardingRequests_Status`

### `hr.ContractActions`

Audit trail for contract lifecycle steps (generate, sign, convert).

- **PK:** `ContractActionId` (UNIQUEIDENTIFIER, NEWID)
- **FK:** `EmployeeRequestId -> hr.EmployeeRequests (ON DELETE CASCADE)`
- **Checks:** `CK_ActionType` (ActionType IN ('generate','sign','convert'))
- **Key columns:** `EmployeeRequestId`, `ActionType`, `LoketDocumentId`, `SignatureStatus`, `PerformedByUserId`, `ErrorMessage`
- **Key indexes:** `IX_ContractActions_EmployeeRequestId`, `IX_ContractActions_ActionType`, `IX_ContractActions_SignatureStatus` (filtered)

### `hr.LoketEmployersSync`

Synced employer data from Loket (staging + MERGE target).

- **PK:** `LoketEmployerId` (NVARCHAR(100))
- **Key columns:** `EmployerName`, `Country`, `IsActive`, `LastSyncedAt`

### `hr.LoketEmployeesSync`

Synced employee data from Loket (staging + MERGE target).

- **PK:** `LoketEmployeeId` (NVARCHAR(100))
- **FK:** `VenueId -> um.Venues(VenueId)`
- **Key columns:** `LoketEmployerId`, `VenueId`, `FirstName`, `LastName`, `Email`, `FunctionCode`, `DepartmentCode`, `StartDate`, `EndDate`, `Status`, `LastSyncedAt`
- **Key indexes:** `IX_LoketEmployeesSync_VenueId`, `IX_LoketEmployeesSync_LoketEmployerId`, `IX_LoketEmployeesSync_Status` (filtered), `IX_LoketEmployeesSync_EndDate` (filtered)

### Staging tables (HR sync)

- `hr.LoketEmployersSync_STAGING` — staging for employer sync, index `IX_LoketEmployersSync_STAGING_LoketEmployerId`
- `hr.LoketEmployeesSync_STAGING` — staging for employee sync, index `IX_LoketEmployeesSync_STAGING_LoketEmployeeId`

### Schema-to-Worker Mapping (HR / Loket)

| Target table | Worker | Source | Key | Notes |
|---|---|---|---|---|
| hr.LoketEmployersSync | `L5d loket.sync.employers` | Loket API (via L4b) | `LoketEmployerId` | Staging + MERGE |
| hr.LoketEmployeesSync | `L5d loket.sync.employees` | Loket API (via L4b, per employer) | `LoketEmployeeId` | Staging + MERGE per employer |

---

## Email Schema (`email.*`)

Source DDL: `docs/setup/create-email-schema.sql`

### `email.Templates`

Email template definitions with HTML body, variable schema, and localization.

- **PK:** `TemplateId` (UNIQUEIDENTIFIER, NEWID)
- **Unique:** `UQ_Templates_Slug_Locale` (Slug, Locale)
- **Checks:** `CK_Templates_Category` (Category IN ('hr','finance','ops','system')), `CK_Templates_Locale` (Locale IN ('nl','en','de'))
- **Key columns:** `Slug`, `DisplayName`, `Category`, `FromAddress`, `SubjectTemplate`, `BodyHtml` (NVARCHAR(MAX)), `VariablesSchema` (NVARCHAR(MAX), JSON), `IsActive`, `Version`, `Locale`
- **Key indexes:** `IX_Templates_Slug`, `IX_Templates_Category`, `IX_Templates_IsActive` (filtered)

### `email.TemplateVersions`

Historical version log of template changes.

- **PK:** `TemplateVersionId` (UNIQUEIDENTIFIER, NEWID)
- **FK:** `TemplateId -> email.Templates (ON DELETE CASCADE)`
- **Unique:** `UQ_TemplateVersions_Template_Version` (TemplateId, Version)
- **Key columns:** `TemplateId`, `Version`, `SubjectTemplate`, `BodyHtml`, `ChangedByUserId`, `ChangeNote`
- **Key indexes:** `IX_TemplateVersions_TemplateId`

### `email.MailingRules`

Rule-based email configuration: event-triggered or scheduled, with dynamic recipients.

- **PK:** `MailingRuleId` (UNIQUEIDENTIFIER, NEWID)
- **FK:** `TemplateId -> email.Templates` (nullable — rules can use inline subject/body)
- **Checks:** `CK_MailingRules_TriggerType` (TriggerType IN ('event','scheduled')), `CK_MailingRules_Scope` (Scope IN ('all','by-venue','by-brand'))
- **Key columns:** `RuleName`, `Description`, `TemplateId`, `InlineSubject`, `InlineBodyHtml`, `RecipientsConfig` (NVARCHAR(MAX), JSON array), `CcRecipientsConfig`, `TriggerType`, `EventType`, `EventFilters` (JSON), `ScheduleConfig` (JSON), `Scope`, `IsActive`, `NextRunAt`
- **Key indexes:** `IX_MailingRules_TriggerType`, `IX_MailingRules_EventType` (filtered WHERE EventType IS NOT NULL), `IX_MailingRules_IsActive` (filtered), `IX_MailingRules_NextRunAt` (filtered WHERE NextRunAt IS NOT NULL AND IsActive=1)
- **Recipient types:** JSON array elements with `type` field: `static` (fixed emails), `role` (by app role), `variable` (from context dict), `venue_role` (venue managers by type), `all_users` (all active users)

### `email.SendLog`

Audit log of all sent emails with status tracking.

- **PK:** `SendLogId` (UNIQUEIDENTIFIER, NEWID)
- **FKs:** `MailingRuleId -> email.MailingRules`, `TemplateId -> email.Templates` (both nullable for direct sends)
- **Checks:** `CK_SendLog_Status` (Status IN ('queued','sent','failed','bounced'))
- **Key columns:** `MailingRuleId`, `TemplateId`, `FromAddress`, `ToAddresses`, `CcAddresses`, `SubjectRendered`, `BodyHtmlRendered` (NVARCHAR(MAX)), `Status`, `GraphMessageId`, `ErrorMessage`, `ContextType`, `ContextId`, `EventType`
- **Key indexes:** `IX_SendLog_MailingRuleId`, `IX_SendLog_TemplateId`, `IX_SendLog_Status`, `IX_SendLog_ContextType_ContextId`, `IX_SendLog_CreatedAt`

---

## Worker Compatibility Rules

- If DB constraints and worker merge keys diverge, sync jobs can loop/retry/dead-letter.
- Any schema change must update all 4:
  1. target table constraints,
  2. staging schema/indexes,
  3. worker dedupe key,
  4. worker merge `ON` key.
