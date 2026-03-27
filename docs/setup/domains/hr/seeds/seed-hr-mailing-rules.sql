-- Seed: HR mailing rules for onboarding pipeline
-- Idempotent: uses MERGE to avoid duplicates, matches on (RuleName, EventType)
--
-- Three event-based rules:
--   1. employee_onboarding_invite  — sends onboarding form link to employee
--   2. hr_contract_sent            — notifies HR that contract was sent for signing
--   3. hr_contract_signed          — notifies HR that both parties signed

MERGE email.MailingRules AS target
USING (VALUES
    -- 1. Onboarding invite: sent to the employee email from context
    (
        N'HR Onboarding Invite',
        N'Sends onboarding form link to new employee',
        N'event',
        N'employee_onboarding_invite',
        N'[{"type":"variable","variable":"employee_email"}]',
        NULL,
        N'no-reply@24indoor.com',
        N'Welkom bij {{venue_name}} — vul je onboardingformulier in',
        N'<html><body style="font-family: Arial, sans-serif; color: #333;">'
        + N'<h2>Welkom {{employee_first_name}}!</h2>'
        + N'<p>Je bent binnenkort in dienst bij <strong>{{venue_name}}</strong>.</p>'
        + N'<p>Klik op de onderstaande link om je onboardingformulier in te vullen:</p>'
        + N'<p><a href="{{onboarding_url}}" style="display:inline-block;padding:12px 24px;background:#1E3A5F;color:#fff;text-decoration:none;border-radius:6px;">Onboardingformulier openen</a></p>'
        + N'<p style="color:#666;font-size:12px;">Deze link is 30 dagen geldig. Neem contact op met HR als je problemen ondervindt.</p>'
        + N'</body></html>',
        N'all'
    ),
    -- 2. Contract sent notification: sent to HR venue managers
    (
        N'HR Contract Sent',
        N'Notifies HR when a contract is sent for signing',
        N'event',
        N'hr_contract_sent',
        N'[{"type":"venue_role","venue_roles":["HR"]}]',
        NULL,
        N'no-reply@24indoor.com',
        N'Contract verstuurd — {{employee_first_name}} {{employee_last_name}}',
        N'<html><body style="font-family: Arial, sans-serif; color: #333;">'
        + N'<h2>Contract verstuurd ter ondertekening</h2>'
        + N'<p>Het arbeidscontract voor <strong>{{employee_first_name}} {{employee_last_name}}</strong> is verstuurd via Qwoater.</p>'
        + N'<p>De werknemer ontvangt het contract eerst, daarna de werkgever.</p>'
        + N'<p>Je kunt de voortgang volgen in het <a href="{{app_url}}/departments/hr/employee-management">HR portaal</a>.</p>'
        + N'</body></html>',
        N'all'
    ),
    -- 3. Contract signed notification: sent to HR venue managers
    (
        N'HR Contract Signed',
        N'Notifies HR when both parties have signed the contract',
        N'event',
        N'hr_contract_signed',
        N'[{"type":"venue_role","venue_roles":["HR"]}]',
        NULL,
        N'no-reply@24indoor.com',
        N'Contract ondertekend — {{employee_first_name}} {{employee_last_name}}',
        N'<html><body style="font-family: Arial, sans-serif; color: #333;">'
        + N'<h2>Contract volledig ondertekend</h2>'
        + N'<p>Het arbeidscontract voor <strong>{{employee_first_name}} {{employee_last_name}}</strong> is door beide partijen ondertekend.</p>'
        + N'<p>De medewerker is automatisch omgezet naar een actieve werknemer in Loket en ontvangt een self-service uitnodiging.</p>'
        + N'<p>Bekijk de details in het <a href="{{app_url}}/departments/hr/employee-management">HR portaal</a>.</p>'
        + N'</body></html>',
        N'all'
    )
) AS source (
    RuleName, Description, TriggerType, EventType, RecipientsConfig,
    CcRecipientsConfig, FromAddress, InlineSubject, InlineBodyHtml, Scope
)
ON target.RuleName = source.RuleName AND target.EventType = source.EventType
WHEN MATCHED THEN
    UPDATE SET
        Description = source.Description,
        RecipientsConfig = source.RecipientsConfig,
        CcRecipientsConfig = source.CcRecipientsConfig,
        FromAddress = source.FromAddress,
        InlineSubject = source.InlineSubject,
        InlineBodyHtml = source.InlineBodyHtml,
        Scope = source.Scope,
        UpdatedAt = SYSUTCDATETIME()
WHEN NOT MATCHED THEN
    INSERT (RuleName, Description, IsActive, TriggerType, EventType,
            RecipientsConfig, CcRecipientsConfig, FromAddress,
            InlineSubject, InlineBodyHtml, Scope)
    VALUES (source.RuleName, source.Description, 1, source.TriggerType, source.EventType,
            source.RecipientsConfig, source.CcRecipientsConfig, source.FromAddress,
            source.InlineSubject, source.InlineBodyHtml, source.Scope);

PRINT 'HR mailing rules seed complete (3 rules).';
GO
