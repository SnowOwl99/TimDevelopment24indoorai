-- Create workforce.BudgetPrognosisSheets table
-- Tracks Excel sheet names seen during budget prognosis uploads.
-- Used by venue management to populate the budget_prognosis source mapping dropdown.
-- Run this script once against DB_App.

USE DB_App;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'BudgetPrognosisSheets' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.BudgetPrognosisSheets (
        SheetName      NVARCHAR(200) NOT NULL PRIMARY KEY,
        IsMatched      BIT NOT NULL DEFAULT 0,
        MatchedOfficeId UNIQUEIDENTIFIER NULL,
        SourceFileName NVARCHAR(500) NULL,
        LastSeenAt     DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );

    PRINT 'Table [workforce].[BudgetPrognosisSheets] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[BudgetPrognosisSheets] already exists.';
END
GO
