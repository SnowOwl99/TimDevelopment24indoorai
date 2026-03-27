-- v5: Add 'closed' to Tickets ProcessingStatus check constraint
-- Allows the auto-close feature to mark tickets as 'closed' after all
-- attachments have been forwarded and the Zoho ticket is closed.

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_invoices_Tickets_ProcessingStatus')
    ALTER TABLE invoices.Tickets DROP CONSTRAINT CK_invoices_Tickets_ProcessingStatus;
GO

ALTER TABLE invoices.Tickets
    ADD CONSTRAINT CK_invoices_Tickets_ProcessingStatus
    CHECK (ProcessingStatus IN ('discovered','ingested','classified','routed','closed','skipped','failed'));
GO

-- Also add 'scanner_origin' and 'dismissed' to RoutingDecisions ReasonCode
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_invoices_RoutingDecisions_ReasonCode')
    ALTER TABLE invoices.RoutingDecisions DROP CONSTRAINT CK_invoices_RoutingDecisions_ReasonCode;
GO

ALTER TABLE invoices.RoutingDecisions
    ADD CONSTRAINT CK_invoices_RoutingDecisions_ReasonCode
    CHECK (ReasonCode IN (
        'auto_matched','supplier_override','low_confidence','no_entity_match',
        'not_invoice','multiple_matches','manual_override','retry','error',
        'ticket_closed_externally','scanner_origin','dismissed'
    ));
GO

PRINT 'Invoice Router schema migration v5 complete: closed status + scanner_origin/dismissed reason codes.';
