-- Facilities ticketing workflow v2 migration
-- New lifecycle: unassigned -> assigned -> planned -> done
-- Adds planned/material-order/complication fields and tables.

IF OBJECT_ID('facilities.Tickets', 'U') IS NULL
BEGIN
    PRINT 'facilities.Tickets does not exist. Run create-facilities-ticketing-schema.sql first.';
    RETURN;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'PlannedForDate')
    ALTER TABLE facilities.Tickets ADD PlannedForDate DATE NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'HasMaterialsOrdered')
    ALTER TABLE facilities.Tickets ADD HasMaterialsOrdered BIT NOT NULL CONSTRAINT DF_facilities_Tickets_HasMaterialsOrdered DEFAULT 0;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'HasComplication')
    ALTER TABLE facilities.Tickets ADD HasComplication BIT NOT NULL CONSTRAINT DF_facilities_Tickets_HasComplication DEFAULT 0;
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'LatestMaterialDeliveryDate')
    ALTER TABLE facilities.Tickets ADD LatestMaterialDeliveryDate DATE NULL;
GO

IF OBJECT_ID('facilities.TicketComplications', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketComplications
    (
        ComplicationId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketComplications PRIMARY KEY
            CONSTRAINT DF_facilities_TicketComplications_ComplicationId DEFAULT NEWID(),
        TicketId UNIQUEIDENTIFIER NOT NULL,
        ComplicationType NVARCHAR(100) NOT NULL,
        Note NVARCHAR(1000) NULL,
        CreatedByUserId UNIQUEIDENTIFIER NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketComplications_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_facilities_TicketComplications_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketComplications_CreatedByUser
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

IF OBJECT_ID('facilities.TicketMaterialOrders', 'U') IS NULL
BEGIN
    CREATE TABLE facilities.TicketMaterialOrders
    (
        MaterialOrderId UNIQUEIDENTIFIER NOT NULL
            CONSTRAINT PK_facilities_TicketMaterialOrders PRIMARY KEY
            CONSTRAINT DF_facilities_TicketMaterialOrders_MaterialOrderId DEFAULT NEWID(),
        TicketId UNIQUEIDENTIFIER NOT NULL,
        OrderConfirmationImageDataUrl NVARCHAR(MAX) NOT NULL,
        InvoiceImageDataUrl NVARCHAR(MAX) NOT NULL,
        OrderDetails NVARCHAR(MAX) NOT NULL,
        ExpectedDeliveryDate DATE NOT NULL,
        CreatedByUserId UNIQUEIDENTIFIER NOT NULL,
        CreatedAt DATETIME2(7) NOT NULL
            CONSTRAINT DF_facilities_TicketMaterialOrders_CreatedAt DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_facilities_TicketMaterialOrders_Ticket
            FOREIGN KEY (TicketId) REFERENCES facilities.Tickets(TicketId) ON DELETE CASCADE,
        CONSTRAINT FK_facilities_TicketMaterialOrders_CreatedByUser
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId)
    );
END
GO

-- Drop legacy status/planning checks so we can remap values safely.
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('facilities.Tickets') AND name = 'CK_facilities_Tickets_Status')
    ALTER TABLE facilities.Tickets DROP CONSTRAINT CK_facilities_Tickets_Status;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('facilities.Tickets') AND name = 'CK_facilities_Tickets_PlannedRequiresDate')
    ALTER TABLE facilities.Tickets DROP CONSTRAINT CK_facilities_Tickets_PlannedRequiresDate;
GO

-- Remap legacy statuses into the new lifecycle.
UPDATE facilities.Tickets
SET [Status] = CASE
    WHEN [Status] = 'done' THEN 'done'
    WHEN AssignedToUserId IS NULL THEN 'unassigned'
    ELSE 'assigned'
END
WHERE [Status] IN ('to_do', 'in_progress', 'in_review', 'cancelled');
GO

-- If any rows are already "planned" without a date, backfill with created date.
UPDATE facilities.Tickets
SET PlannedForDate = CAST(CreatedAt AS DATE)
WHERE [Status] = 'planned' AND PlannedForDate IS NULL;
GO

ALTER TABLE facilities.Tickets ADD CONSTRAINT CK_facilities_Tickets_Status
    CHECK ([Status] IN ('unassigned', 'assigned', 'planned', 'done'));
GO
ALTER TABLE facilities.Tickets ADD CONSTRAINT CK_facilities_Tickets_PlannedRequiresDate
    CHECK (([Status] <> 'planned') OR (PlannedForDate IS NOT NULL));
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_facilities_TicketEvents_EventType')
    ALTER TABLE facilities.TicketEvents DROP CONSTRAINT CK_facilities_TicketEvents_EventType;
GO
ALTER TABLE facilities.TicketEvents ADD CONSTRAINT CK_facilities_TicketEvents_EventType
    CHECK (EventType IN (
        'created',
        'status_changed',
        'assignment_changed',
        'urgency_changed',
        'review_added',
        'comment',
        'closed',
        'reopened',
        'vm_approved',
        'rm_approved',
        'approval_rejected',
        'planned_date_set',
        'material_ordered',
        'complication_added',
        'info_requested',
        'info_answered',
        'message_added'
    ));
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketComplications') AND name = 'IX_facilities_TicketComplications_TicketCreatedAt')
    CREATE INDEX IX_facilities_TicketComplications_TicketCreatedAt
        ON facilities.TicketComplications (TicketId, CreatedAt DESC);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('facilities.TicketMaterialOrders') AND name = 'IX_facilities_TicketMaterialOrders_TicketCreatedAt')
    CREATE INDEX IX_facilities_TicketMaterialOrders_TicketCreatedAt
        ON facilities.TicketMaterialOrders (TicketId, CreatedAt DESC);
GO

PRINT 'Facilities ticketing workflow v2 migration applied.';
