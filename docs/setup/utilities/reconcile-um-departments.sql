/*
Reconcile required UM departments (idempotent):
- IT
- finance
- hr
- ops
- facilities
- marketing
- commerce
- service-centre
- hq-expansion

This script:
1) Shows current departments in um.Departments
2) Reports which required departments are present/missing (alias-aware)
3) Inserts only missing required departments
4) Shows final departments list
*/

SET NOCOUNT ON;

PRINT '--- Current um.Departments ---';
SELECT
    d.DepartmentId,
    d.DepartmentKey,
    d.DisplayName,
    d.IsActive
FROM um.Departments d
ORDER BY d.DepartmentKey;

DECLARE @Desired TABLE (
    DepartmentKey NVARCHAR(80) NOT NULL,
    DisplayName NVARCHAR(120) NOT NULL
);

-- Canonical keys used by this codebase:
-- - IT (UM canonical; frontend alias maps "it-development" <-> "IT")
-- - service-centre (matches department routes/kanban mapping)
INSERT INTO @Desired (DepartmentKey, DisplayName)
VALUES
    (N'IT', N'IT & Development'),
    (N'finance', N'Finance'),
    (N'hr', N'HR'),
    (N'ops', N'Ops'),
    (N'facilities', N'Facilities'),
    (N'marketing', N'Marketing'),
    (N'commerce', N'Commerce'),
    (N'service-centre', N'Service Centre/Sales'),
    (N'hq-expansion', N'HQ Expansion');

DECLARE @Aliases TABLE (
    DepartmentKey NVARCHAR(80) NOT NULL,
    AliasNorm NVARCHAR(120) NOT NULL
);

-- Alias-normalized keys used for "exists" checks.
INSERT INTO @Aliases (DepartmentKey, AliasNorm)
VALUES
    (N'IT', N'it'),
    (N'IT', N'itdevelopment'),
    (N'finance', N'finance'),
    (N'hr', N'hr'),
    (N'hr', N'humanresources'),
    (N'ops', N'ops'),
    (N'ops', N'operations'),
    (N'facilities', N'facilities'),
    (N'marketing', N'marketing'),
    (N'commerce', N'commerce'),
    (N'service-centre', N'servicecentre'),
    (N'service-centre', N'servicecentresales'),
    (N'service-centre', N'servicesales'),
    (N'hq-expansion', N'hqexpansion'),
    (N'hq-expansion', N'headquartersexpansion');

;WITH ExistingNorm AS (
    SELECT
        d.DepartmentId,
        d.DepartmentKey,
        d.DisplayName,
        LOWER(
            REPLACE(
                REPLACE(
                    REPLACE(
                        REPLACE(
                            REPLACE(
                                REPLACE(ISNULL(d.DepartmentKey, N''), N'-', N''),
                                N'_', N''
                            ),
                            N' ', N''
                        ),
                        N'&', N''
                    ),
                    N'/', N''
                ),
                N'.', N''
            )
        ) AS KeyNorm
    FROM um.Departments d
)
SELECT
    req.DepartmentKey AS RequiredKey,
    req.DisplayName AS RequiredDisplayName,
    CASE
        WHEN EXISTS (
            SELECT 1
            FROM ExistingNorm e
            INNER JOIN @Aliases a
                ON a.DepartmentKey = req.DepartmentKey
               AND a.AliasNorm = e.KeyNorm
        ) THEN N'present'
        ELSE N'missing'
    END AS Status
FROM @Desired req
ORDER BY req.DepartmentKey;

;WITH ExistingNorm AS (
    SELECT
        LOWER(
            REPLACE(
                REPLACE(
                    REPLACE(
                        REPLACE(
                            REPLACE(
                                REPLACE(ISNULL(d.DepartmentKey, N''), N'-', N''),
                                N'_', N''
                            ),
                            N' ', N''
                        ),
                        N'&', N''
                    ),
                    N'/', N''
                ),
                N'.', N''
            )
        ) AS KeyNorm
    FROM um.Departments d
)
INSERT INTO um.Departments (DepartmentKey, DisplayName, IsActive)
SELECT
    req.DepartmentKey,
    req.DisplayName,
    1
FROM @Desired req
WHERE NOT EXISTS (
    SELECT 1
    FROM ExistingNorm e
    INNER JOIN @Aliases a
        ON a.DepartmentKey = req.DepartmentKey
       AND a.AliasNorm = e.KeyNorm
);

PRINT '--- Final um.Departments (after insert of missing) ---';
SELECT
    d.DepartmentId,
    d.DepartmentKey,
    d.DisplayName,
    d.IsActive
FROM um.Departments d
ORDER BY d.DepartmentKey;

