-- v8: Add Reminders and ReminderLineItems tables for reminder/statement tracking.
-- Three-layer schema: document (pipeline-owned), operational (user-owned),
-- reconciliation (future Exact Online integration).
-- See ADR-0023 for design rationale.

-- 1. Create invoices.Reminders table
IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = 'invoices' AND TABLE_NAME = 'Reminders'
)
BEGIN
    CREATE TABLE invoices.Reminders (
        -- PK
        ReminderId          UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),

        -- Document layer (pipeline-owned)
        AttachmentId        UNIQUEIDENTIFIER NULL,
        TicketId            UNIQUEIDENTIFIER NULL,
        DocumentType        NVARCHAR(32)     NOT NULL,
        ReceivedDate        DATETIME2        NULL,
        Creditor            NVARCHAR(500)    NULL,
        TotalAmount         DECIMAL(18,2)    NULL,
        Currency            NVARCHAR(10)     NOT NULL DEFAULT 'EUR',
        DueDate             DATE             NULL,
        Source              NVARCHAR(32)     NOT NULL DEFAULT 'pipeline',
        LastExtractedAt     DATETIME2        NULL,

        -- Operational layer (user-owned)
        IntendedEntity      NVARCHAR(300)    NULL,
        IntendedEntityId    UNIQUEIDENTIFIER NULL,
        Status              NVARCHAR(32)     NOT NULL DEFAULT 'open',
        Notes               NVARCHAR(MAX)    NULL,
        HasUserEdits        BIT              NOT NULL DEFAULT 0,
        LastUserEditAt      DATETIME2        NULL,

        -- Reconciliation layer (future Exact Online)
        AccountingMatchStatus NVARCHAR(32)   NULL,
        PaymentStatus       NVARCHAR(32)     NULL,
        MatchedVendorCode   NVARCHAR(100)    NULL,
        MatchedInvoiceRef   NVARCHAR(200)    NULL,
        MatchedAt           DATETIME2        NULL,
        MatchConfidence     FLOAT            NULL,

        -- Soft delete
        IsDeleted           BIT              NOT NULL DEFAULT 0,
        DeletedAt           DATETIME2        NULL,
        DeletedBy           UNIQUEIDENTIFIER NULL,

        -- Timestamps
        CreatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt           DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT PK_invoices_Reminders PRIMARY KEY (ReminderId),

        CONSTRAINT FK_Reminders_AttachmentId
            FOREIGN KEY (AttachmentId) REFERENCES invoices.Attachments(AttachmentId),
        CONSTRAINT FK_Reminders_TicketId
            FOREIGN KEY (TicketId) REFERENCES invoices.Tickets(TicketId),
        CONSTRAINT FK_Reminders_IntendedEntityId
            FOREIGN KEY (IntendedEntityId) REFERENCES invoices.EntityRoutingConfig(EntityConfigId)
            ON DELETE SET NULL,

        CONSTRAINT CK_Reminders_DocumentType
            CHECK (DocumentType IN ('reminder', 'statement')),
        CONSTRAINT CK_Reminders_Source
            CHECK (Source IN ('pipeline', 'manual')),
        CONSTRAINT CK_Reminders_Status
            CHECK (Status IN ('open', 'acknowledged', 'disputed', 'closed')),
        CONSTRAINT CK_Reminders_AccountingMatchStatus
            CHECK (AccountingMatchStatus IS NULL OR AccountingMatchStatus IN ('unmatched', 'possible_match', 'matched', 'multiple_matches', 'not_found')),
        CONSTRAINT CK_Reminders_PaymentStatus
            CHECK (PaymentStatus IS NULL OR PaymentStatus IN ('unknown', 'unpaid', 'partially_paid', 'paid'))
    );

    CREATE UNIQUE NONCLUSTERED INDEX IX_Reminders_AttachmentId
        ON invoices.Reminders (AttachmentId)
        WHERE AttachmentId IS NOT NULL;

    CREATE NONCLUSTERED INDEX IX_Reminders_Status
        ON invoices.Reminders (Status)
        WHERE IsDeleted = 0;

    PRINT 'Created invoices.Reminders table with indexes.';
END;
GO

-- 2. Create invoices.ReminderLineItems table
IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = 'invoices' AND TABLE_NAME = 'ReminderLineItems'
)
BEGIN
    CREATE TABLE invoices.ReminderLineItems (
        LineItemId      UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
        ReminderId      UNIQUEIDENTIFIER NOT NULL,
        InvoiceNumber   NVARCHAR(200)    NULL,
        Amount          DECIMAL(18,2)    NULL,
        DueDate         DATE             NULL,
        Description     NVARCHAR(1000)   NULL,
        Source          NVARCHAR(32)     NOT NULL DEFAULT 'pipeline',
        CreatedAt       DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT PK_invoices_ReminderLineItems PRIMARY KEY (LineItemId),

        CONSTRAINT FK_ReminderLineItems_ReminderId
            FOREIGN KEY (ReminderId) REFERENCES invoices.Reminders(ReminderId)
            ON DELETE CASCADE,

        CONSTRAINT CK_ReminderLineItems_Source
            CHECK (Source IN ('pipeline', 'manual'))
    );

    CREATE NONCLUSTERED INDEX IX_ReminderLineItems_ReminderId
        ON invoices.ReminderLineItems (ReminderId);

    PRINT 'Created invoices.ReminderLineItems table with index.';
END;
GO

PRINT 'Invoice Router schema migration v8 complete: Reminders + ReminderLineItems.';
