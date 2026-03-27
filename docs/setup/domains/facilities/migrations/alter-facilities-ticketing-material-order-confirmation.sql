-- Add order confirmation image to material orders (required for new "materials ordered" entries).
-- Run after alter-facilities-ticketing-workflow-v2.sql if TicketMaterialOrders already exists without this column.

IF OBJECT_ID('facilities.TicketMaterialOrders', 'U') IS NULL
    RETURN;
GO

IF COL_LENGTH('facilities.TicketMaterialOrders', 'OrderConfirmationImageDataUrl') IS NULL
BEGIN
    ALTER TABLE facilities.TicketMaterialOrders
    ADD OrderConfirmationImageDataUrl NVARCHAR(MAX) NOT NULL DEFAULT '';
    PRINT 'Added facilities.TicketMaterialOrders.OrderConfirmationImageDataUrl.';
END
GO
