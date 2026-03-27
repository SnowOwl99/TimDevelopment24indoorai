-- Invoice Router schema migration v3
-- Adds the SystemSettings table for runtime configuration (e.g. forward_enabled).
-- Safe to run multiple times (idempotent).

IF NOT EXISTS (SELECT 1 FROM sys.tables t
               JOIN sys.schemas s ON t.schema_id = s.schema_id
               WHERE s.name = 'invoices' AND t.name = 'SystemSettings')
BEGIN
    CREATE TABLE invoices.SystemSettings (
        SettingKey   NVARCHAR(100)  NOT NULL PRIMARY KEY,
        SettingValue NVARCHAR(2000) NULL,
        Description  NVARCHAR(500)  NULL,
        UpdatedAt    DATETIME2(7)   NOT NULL CONSTRAINT DF_invoices_SystemSettings_UpdatedAt DEFAULT SYSUTCDATETIME()
    );

    INSERT INTO invoices.SystemSettings (SettingKey, SettingValue, Description)
    VALUES ('forward_enabled', 'false', 'Enable automatic forwarding of resolved invoices via Zoho Desk');
END
GO

-- Add 'discovered' to Attachments ProcessingStatus check constraint
-- (the worker uses this status but v1 constraint may not include it)
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_invoices_Attachments_ProcessingStatus')
    ALTER TABLE invoices.Attachments DROP CONSTRAINT CK_invoices_Attachments_ProcessingStatus;
GO

ALTER TABLE invoices.Attachments
    ADD CONSTRAINT CK_invoices_Attachments_ProcessingStatus
    CHECK (ProcessingStatus IN ('discovered','ingested','uploaded','extracted','classified','resolved','failed'));
GO

-- Add 'discovered' to Tickets ProcessingStatus check constraint
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_invoices_Tickets_ProcessingStatus')
    ALTER TABLE invoices.Tickets DROP CONSTRAINT CK_invoices_Tickets_ProcessingStatus;
GO

ALTER TABLE invoices.Tickets
    ADD CONSTRAINT CK_invoices_Tickets_ProcessingStatus
    CHECK (ProcessingStatus IN ('discovered','ingested','classified','routed','closed','skipped','failed'));
GO

-- Add 'ticket_closed_externally' to RoutingDecisions ReasonCode check constraint
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_invoices_RoutingDecisions_ReasonCode')
    ALTER TABLE invoices.RoutingDecisions DROP CONSTRAINT CK_invoices_RoutingDecisions_ReasonCode;
GO

ALTER TABLE invoices.RoutingDecisions
    ADD CONSTRAINT CK_invoices_RoutingDecisions_ReasonCode
    CHECK (ReasonCode IN ('auto_matched','supplier_override','low_confidence','no_entity_match','not_invoice','multiple_matches','manual_override','retry','error','ticket_closed_externally'));
GO

PRINT 'Invoice Router schema migration v3 complete.';
