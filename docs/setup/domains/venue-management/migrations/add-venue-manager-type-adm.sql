-- Migration: Add Administration (ADM) to venue manager types
-- Run after update-venue-management-manager-assignments.sql
-- Allows ADM alongside VM, RM, CM, MD for venue administration assignments.

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_VenueManagers_ManagerTypeValid' AND parent_object_id = OBJECT_ID('um.VenueManagers'))
BEGIN
    ALTER TABLE um.VenueManagers
        DROP CONSTRAINT CK_VenueManagers_ManagerTypeValid;

    ALTER TABLE um.VenueManagers
        ADD CONSTRAINT CK_VenueManagers_ManagerTypeValid
        CHECK (ManagerType IN ('VM', 'RM', 'CM', 'MD', 'ADM'));

    PRINT 'Venue manager type ADM (Administration) added successfully.';
END
ELSE
BEGIN
    PRINT 'Constraint CK_VenueManagers_ManagerTypeValid not found; table may use different constraint name or not exist yet.';
END
