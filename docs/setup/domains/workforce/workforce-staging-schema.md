# Workforce staging tables (bulk MERGE)

Staging tables live in schema `workforce` and mirror the source side of each sync job’s MERGE. Used for **bulk upsert** (ADR-0008): bulk insert into staging, then one MERGE per chunk from staging into the target table.

**Create script:** `create-workforce-staging-tables.sql` (run after `create-workforce-schema.sql`; run `add-contracts-nostradamus-sync.sql` first if you use Contracts sync).

## Match key

- All staging tables used for “SourceSystem + SourceKey” MERGE have columns **SourceSystem**, **SourceKey**.
- MERGE matches on `target.SourceSystem = staging.SourceSystem AND target.SourceKey = staging.SourceKey`.
- **EmployeeHashStaging** has no SourceKey; MERGE matches on `target.EmployeeId = staging.EmployeeId`.

## Table list and columns

| Staging table | Target table | Staging columns (excluding match key where noted) |
|---------------|--------------|---------------------------------------------------|
| **OfficesStaging** | workforce.Offices | Name, AccountantId |
| **DepartmentsStaging** | workforce.Departments | OfficeId, Name, Reference |
| **TeamsStaging** | workforce.Teams | OfficeId, DepartmentId, Name |
| **FunctionsStaging** | workforce.Functions | OfficeId, Name, Description |
| **GuestTypesStaging** | workforce.GuestTypes | OfficeId, TypeId, ParentTypeId, Name |
| **PrognosisStaging** | workforce.Prognosis | OfficeId, GuestTypeId, TypeId, PrognosisDate, PrognosisGuests, PrognosisSpending, PrognosisTurnover |
| **TurnoverStaging** | workforce.Turnover | OfficeId, ArticleId, ArticleName, Date, ArticlesValue, ArticlesSold, ArticlesTurnover |
| **SummariesStaging** | workforce.Summaries | OfficeId, Date, GuestsTurnover, GuestsArriving, DayOfTheWeek, WeekOfTheYear |
| **ContractsStaging** | workforce.Contracts | EmployeeId, Type, StartDate, EndDate, HoursPerWeek, Salary, ContractNumber, Profile, Cao, ProbationEndDate |
| **PlanningStaging** | workforce.Planning | OfficeId, EmployeeId, DepartmentId, TeamId, Date, StartTime, EndTime, Hours, BreakHours, Type, TypeName, ProjectId, PlanningCosts, WorkplaceId, WorkplaceName, WorkplaceType, Labels, Remarks, StartDateTime, EndDateTime |
| **HoursStaging** | workforce.Hours | OfficeId, EmployeeId, DepartmentId, TeamId, Date, Hours, EnterTime, ExitTime, BreakHours, Type, TypeName, ProjectId |
| **EmployeesStaging** | workforce.Employees | OfficeId, DepartmentId, TeamId, FunctionId, AccountantNumber, DateOfBirth, Gender, AddressCity, AddressCountry, ContractType, ContractProfile, EmploymentType, SalaryRate, StartDate, EndDate, ContractHours, HourlySalary, Status, Vog, Bhv, SocialeHygiene, Sleutelhouder |
| **LeaveStaging** | workforce.Leave | OfficeId, EmployeeId, StartDate, EndDate, Days, Hours, Type, Remarks, Status |
| **SicknessStaging** | workforce.Sickness | OfficeId, EmployeeId, StartDate, EndDate, Days, Hours, Type, TypeName |
| **EmployeeHashStaging** | workforce.EmployeeHash | EmployeeId, Hash (match on EmployeeId only) |

## Usage pattern

1. **Transform** records in Python (same as today); resolve FKs (office, guest type, etc.) using preloaded maps.
2. **Chunk** transformed rows (e.g. 2 000–5 000 per chunk).
3. **Bulk insert** chunk into the staging table (single multi-row INSERT or `executemany`).
4. **Run one MERGE** from staging into the target, e.g.  
   `MERGE workforce.Prognosis AS target USING workforce.PrognosisStaging AS source ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey WHEN MATCHED THEN UPDATE SET ... WHEN NOT MATCHED THEN INSERT (...) VALUES (...)`.
5. **TRUNCATE TABLE** staging (or DELETE) before the next chunk.
6. **Commit** per chunk (or as configured).

No PK/FK/unique on staging; types match the target table’s columns so MERGE can assign `SYSUTCDATETIME()` for LastSyncedAt/CreatedAt/UpdatedAt in the MERGE statement.
