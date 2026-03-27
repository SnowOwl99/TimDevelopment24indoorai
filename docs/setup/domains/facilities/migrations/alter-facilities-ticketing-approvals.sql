-- Facilities ticketing: two-step approval (VM + RM/CM)
-- Run after create-facilities-ticketing-schema.sql
-- Adds approval columns to Tickets and new event types for TicketEvents.

-- 1a) Add approval columns to facilities.Tickets (must run in own batch so columns exist before CHECK)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'VmApprovedAt')
BEGIN
    ALTER TABLE facilities.Tickets ADD
        VmApprovedAt DATETIME2(7) NULL,
        VmApprovedByUserId UNIQUEIDENTIFIER NULL,
        VmReviewOutcome NVARCHAR(32) NULL,
        VmReviewNote NVARCHAR(1000) NULL,
        RmApprovedAt DATETIME2(7) NULL,
        RmApprovedByUserId UNIQUEIDENTIFIER NULL;
END
GO

-- 1b) Add FKs (run in separate batch after columns exist)
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'VmApprovedByUserId')
   AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_facilities_Tickets_VmApprovedByUser')
    ALTER TABLE facilities.Tickets ADD CONSTRAINT FK_facilities_Tickets_VmApprovedByUser
        FOREIGN KEY (VmApprovedByUserId) REFERENCES um.Users(UserId);
GO
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'RmApprovedByUserId')
   AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_facilities_Tickets_RmApprovedByUser')
    ALTER TABLE facilities.Tickets ADD CONSTRAINT FK_facilities_Tickets_RmApprovedByUser
        FOREIGN KEY (RmApprovedByUserId) REFERENCES um.Users(UserId);
GO
-- 1c) Add CHECK for VmReviewOutcome (separate batch so column exists)
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('facilities.Tickets') AND name = 'VmReviewOutcome')
   AND NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('facilities.Tickets') AND name = 'CK_facilities_Tickets_VmReviewOutcome')
    ALTER TABLE facilities.Tickets ADD CONSTRAINT CK_facilities_Tickets_VmReviewOutcome
        CHECK (VmReviewOutcome IS NULL OR VmReviewOutcome IN ('happy', 'unhappy'));
GO

-- 2) Extend TicketEvents.EventType to include approval events
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_facilities_TicketEvents_EventType')
BEGIN
    ALTER TABLE facilities.TicketEvents DROP CONSTRAINT CK_facilities_TicketEvents_EventType;
END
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

PRINT 'Facilities ticketing approval columns and event types applied.';
