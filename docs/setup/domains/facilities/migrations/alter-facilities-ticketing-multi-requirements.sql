-- Facilities ticketing migration: multi-requirement answer selections per ticket.
-- Adds:
--   - facilities.TicketRequirementAnswers
-- This supports subcategories with multiple requirement questions and one selected
-- dropdown answer per requirement at ticket creation time.

IF OBJECT_ID('facilities.Tickets', 'U') IS NULL
BEGIN
    PRINT 'facilities.Tickets does not exist. Run create-facilities-ticketing-schema.sql first.';
    RETURN;
END
GO

IF OBJECT_ID('facilities.TicketRequirementAnswers', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketRequirementAnswers
    (
        TicketRequirementAnswerId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketRequirementAnswers PRIMARY KEY
            CONSTRAINT DF_facilities_TicketRequirementAnswers_TicketRequirementAnswerId DEFAULT NEWID(),

        TicketId UNIQUEIDENTIFIER NOT NULL,
        MatrixRuleId UNIQUEIDENTIFIER NOT NULL,
        RequirementKey NVARCHAR(100) NOT NULL,
        RequirementQuestionSnapshot NVARCHAR(500) NOT NULL,
        AnswerKey NVARCHAR(100) NOT NULL,
        AnswerLabelSnapshot NVARCHAR(300) NOT NULL,
        PopUpTip NVARCHAR(1000) NULL,
        ImpactLevel NVARCHAR(32) NOT NULL,
        ResolverType NVARCHAR(32) NOT NULL,
        SortOrder INT NOT NULL
            CONSTRAINT DF_facilities_TicketRequirementAnswers_SortOrder DEFAULT 0,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketRequirementAnswers_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT CK_facilities_TicketRequirementAnswers_Impact
            CHECK (ImpactLevel IN ('laag', 'midden', 'hoog', 'critical')),
        CONSTRAINT CK_facilities_TicketRequirementAnswers_Resolver
            CHECK (ResolverType IN ('intern_td', 'extern_expert')),
        CONSTRAINT UQ_facilities_TicketRequirementAnswers_TicketRequirement
            UNIQUE (TicketId, RequirementKey),

        CONSTRAINT FK_facilities_TicketRequirementAnswers_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketRequirementAnswers_MatrixRule
            FOREIGN KEY (MatrixRuleId) REFERENCES facilities.MatrixRules(MatrixRuleId)
    );
END
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.TicketRequirementAnswers')
      AND name = 'IX_facilities_TicketRequirementAnswers_TicketSort'
)
BEGIN
    CREATE INDEX IX_facilities_TicketRequirementAnswers_TicketSort
        ON facilities.TicketRequirementAnswers (TicketId, SortOrder, CreatedAt);
END
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID('facilities.TicketRequirementAnswers')
      AND name = 'IX_facilities_TicketRequirementAnswers_MatrixRule'
)
BEGIN
    CREATE INDEX IX_facilities_TicketRequirementAnswers_MatrixRule
        ON facilities.TicketRequirementAnswers (MatrixRuleId);
END
GO

PRINT 'Facilities multi-requirement migration applied: TicketRequirementAnswers ready.';
