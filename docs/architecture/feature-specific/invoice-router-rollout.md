# Invoice Router: Rollout & Hardening Plan

## Pre-deployment Checklist

### Database
- [ ] Run `docs/setup/create-invoices-schema.sql` on target environment
- [ ] Run `docs/setup/create-invoices-permissions.sql` to create permissions and assign to VALAR + SUPER_ADMIN
- [ ] Run `docs/setup/create-invoices-job-definitions.sql` to register the job definition
- [ ] Verify schema created with `SELECT * FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'invoices'`

### Environment Variables
- [ ] Set Zoho Desk credentials in L4b environment:
  - `ZOHO_DESK_ORG_ID`
  - `ZOHO_DESK_CLIENT_ID`
  - `ZOHO_DESK_CLIENT_SECRET`
  - `ZOHO_DESK_REFRESH_TOKEN`
  - `ZOHO_DESK_BASE_URL`
- [ ] Set Azure Document Intelligence credentials in L5d environment:
  - `AZURE_DOC_INTELLIGENCE_ENDPOINT`
  - `AZURE_DOC_INTELLIGENCE_KEY`
- [ ] Create Invoice Intelligence agent in Azure AI Foundry (see instructions below)
- [ ] Set Invoice Intelligence Foundry agent credentials in L5d environment:
  - `INVOICE_ROUTER_OPENAI_ENDPOINT` (Foundry resource endpoint)
  - `INVOICE_ROUTER_OPENAI_KEY` (Foundry resource API key)
  - `INVOICE_ROUTER_OPENAI_DEPLOYMENT` (Foundry agent deployment name)
  - `INVOICE_ROUTER_OPENAI_API_VERSION` (default: `2024-12-01-preview`)
- [ ] Set Blob Storage credentials in L5d environment:
  - `L5F_BLOB_CONNECTION_STRING` (or managed identity)
  - `L5F_BLOB_INVOICES_CONTAINER` (default: `invoices`)

### Azure AI Foundry: Invoice Intelligence Agent

Create a new Foundry agent resource (separate from the Contract Intelligence agent). Configure the agent with the following instructions:

```
You are an invoice classification assistant for 24 Indoor. Given OCR text from a document and optionally email thread context and a list of known entities, extract structured metadata.

Return a JSON object with exactly this schema (no markdown, just raw JSON):
{
  "document_type": "invoice | reminder | credit_note | statement | other",
  "confidence": <0.0 to 1.0>,
  "supplier_name": "<vendor/supplier company name, or null>",
  "invoice_number": "<invoice number if visible, or null>",
  "likely_entity": "<which 24 Indoor entity this invoice is addressed to, or null>",
  "reasoning": "<1-2 sentence explanation>"
}

Rules:
- The document may be in Dutch, German, or English.
- "likely_entity" should match the buyer/recipient, typically a 24 Indoor subsidiary. When a "Known 24 Indoor entities" list is provided in the user message, prefer matching against that list.
- "document_type" must be exactly one of: invoice, reminder, credit_note, statement, other.
- Common Dutch/German equivalents to recognize: "factuur" = invoice, "herinnering" / "aanmaning" = reminder, "creditnota" = credit_note, "overzicht" / "rekeningoverzicht" = statement.
- If you cannot determine a field, use null.
- Return ONLY the JSON object, no other text.
```

Agent settings:
- **Temperature**: 0.1
- **Max tokens**: 500
- **Response format**: JSON object

### Entity Routing Configuration
- [ ] Seed initial entity routing rules via API or direct SQL INSERT:
  ```sql
  INSERT INTO invoices.EntityRoutingConfig (EntityName, DestinationEmail, Country)
  VALUES ('24 Indoor BV', 'finance@24indoor.nl', 'NL');
  ```
- [ ] Seed initial supplier pattern overrides if known

### Services
- [ ] Deploy L4b with Zoho Desk endpoints
- [ ] Deploy L5d worker with invoice router job registered
- [ ] Deploy L4a with invoice router models and API
- [ ] Deploy L3 with invoice router routes
- [ ] Deploy L2 with Invoice Router dashboard pages

## Rollout Sequence

### Phase 1: Silent Mode (Week 1)
- Enable the `invoices.router.zoho-sync` job on a schedule (e.g., every 30 minutes)
- FORWARD stage remains disabled — invoices are classified but not auto-forwarded
- Monitor via the Invoice Router dashboard (Health tab):
  - Verify tickets are being ingested
  - Verify attachments are being processed
  - Verify classification confidence distribution
- Review queue items manually to validate accuracy

### Phase 2: Monitored Operation (Week 2–3)
- Finance team uses the Review Queue to validate AI classifications
- Track metrics:
  - % of invoices auto-matched vs. manual review
  - Average confidence score
  - Most common reason codes (no_match, low_confidence, supplier_override)
- Adjust entity routing config and supplier patterns based on findings
- Consider lowering/raising the confidence threshold

### Phase 3: Auto-Forward (Week 4+)
- Enable FORWARD stage in the worker (currently stubbed)
- Start with a subset of high-confidence auto-matched invoices
- Expand to full auto-forwarding once accuracy is validated

## Hardening Items

### Confidence Threshold Configuration
Now configurable via `INVOICE_ROUTER_CONFIDENCE_THRESHOLD` env var (default 0.6). A future iteration could make this per-entity or stored in a `invoices.Settings` table.

### Per-Attachment Retry
Failed attachments (DI timeout, OpenAI rate limit) should be retried with exponential backoff. Consider adding a `RetryCount` column to `invoices.Attachments` and a max retry limit.

### Dry-Run Mode
Add a `dry_run` parameter to the job payload that:
- Fetches and classifies but does not persist routing decisions
- Returns a preview of what would be routed where
- Useful for testing config changes before committing

### Dead-Letter Handling
Attachments that fail repeatedly should be moved to a dead-letter state and surfaced in the dashboard with a "Retry" action.

### Metrics & Alerting
- Track job run duration and success rate via existing job-control infrastructure
- Alert on: job failure, >50% manual review rate, DI/OpenAI API errors
- Add a "last successful sync" indicator to the health dashboard (already present)

### Tests
- **Unit tests**: Invoice service methods (get_health, get_queue, resolve_decision)
- **Unit tests**: Config service CRUD operations
- **Integration tests**: Worker pipeline stages (mock DI/OpenAI responses)
- **E2E tests**: L3 → L4a round-trip for queue and config endpoints

### Security Review
- [ ] Verify S2S auth is enforced on all L4a invoice endpoints
- [ ] Verify L3 permission checks use correct permission keys
- [ ] Verify Zoho OAuth refresh token rotation works correctly
- [ ] Verify blob storage SAS/connection string is not exposed in API responses
