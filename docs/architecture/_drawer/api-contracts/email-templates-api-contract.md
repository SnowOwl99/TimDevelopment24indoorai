# Email Templates API Contract

**Version**: 1.0  
**Last Updated**: 2026-03-17  
**Namespace**: `/api/admin/email-templates/*`, `/api/admin/mailing-rules/*`  
**Authentication**: Session-based (L3 Gateway)  
**Permissions**: `admin.email.read`, `admin.email.write`

## Overview

The Email Templates API provides comprehensive email template management including template CRUD operations, versioning, preview functionality, mailing rules, and send logging. It supports multi-language templates and integrates with the email builder for visual template creation.

**Data Flow**: L2 Frontend → L3 Gateway → L4a App Services → L5a Database

## Authentication & Authorization

- **Session Authentication**: Required for all endpoints
- **Read Permission**: `admin.email.read` - View templates, rules, and logs
- **Write Permission**: `admin.email.write` - Create, update, delete templates and rules

## Common Response Patterns

### Success Response
```json
{
  "data": { /* endpoint-specific data */ },
  "meta": {
    "timestamp": "2026-03-17T10:30:00Z"
  }
}
```

### Error Response
```json
{
  "error": "Error message",
  "code": "ERROR_CODE",
  "details": { /* optional error details */ }
}
```

## Email Template Management

### List Email Templates
**GET** `/api/admin/email-templates`

Lists email templates with optional filtering and pagination.

**Query Parameters**:
- `category` (string, optional): Filter by category (`transactional`, `marketing`, `system`)
- `locale` (string, optional): Filter by locale (`nl`, `en`, `de`)
- `limit` (integer, optional): Results per page (1-500). Default: `100`
- `offset` (integer, optional): Results offset. Default: `0`

**Response**:
```json
{
  "templates": [
    {
      "template_id": "123e4567-e89b-12d3-a456-426614174000",
      "slug": "welcome-email",
      "display_name": "Welcome Email",
      "description": "Welcome email sent to new users",
      "category": "transactional",
      "from_address": "welcome@24indoor.com",
      "subject_template": "Welcome to {{company_name}}!",
      "body_html": "<html>...</html>",
      "variables_schema": "{\"company_name\": {\"type\": \"string\", \"required\": true}}",
      "locale": "nl",
      "is_active": true,
      "created_at": "2026-01-15T10:00:00Z",
      "updated_at": "2026-03-10T14:30:00Z",
      "version": 3
    }
  ],
  "total": 25
}
```

### Get Email Template
**GET** `/api/admin/email-templates/{slug}`

Retrieves a specific email template by slug.

**Path Parameters**:
- `slug` (string): Template slug identifier

**Query Parameters**:
- `locale` (string, optional): Template locale (`nl`, `en`, `de`). Default: `nl`

**Response**:
```json
{
  "template_id": "123e4567-e89b-12d3-a456-426614174000",
  "slug": "welcome-email",
  "display_name": "Welcome Email",
  "description": "Welcome email sent to new users",
  "category": "transactional",
  "from_address": "welcome@24indoor.com",
  "subject_template": "Welcome to {{company_name}}!",
  "body_html": "<html><body><h1>Welcome {{user_name}}!</h1></body></html>",
  "variables_schema": "{\"company_name\": {\"type\": \"string\", \"required\": true}, \"user_name\": {\"type\": \"string\", \"required\": true}}",
  "locale": "nl",
  "is_active": true,
  "created_at": "2026-01-15T10:00:00Z",
  "updated_at": "2026-03-10T14:30:00Z",
  "version": 3
}
```

### Create Email Template
**POST** `/api/admin/email-templates`

Creates a new email template.

**Request Body**:
```json
{
  "slug": "new-template",
  "display_name": "New Template",
  "description": "Description of the template",
  "category": "transactional",
  "from_address": "noreply@24indoor.com",
  "subject_template": "Subject with {{variable}}",
  "body_html": "<html><body>Template content with {{variable}}</body></html>",
  "variables_schema": "{\"variable\": {\"type\": \"string\", \"required\": true}}",
  "locale": "nl"
}
```

**Validation Rules**:
- `slug`: Required, unique per locale, alphanumeric with hyphens
- `display_name`: Required, max 200 characters
- `category`: Required, one of `transactional`, `marketing`, `system`
- `from_address`: Required, valid email format
- `subject_template`: Required, max 500 characters
- `body_html`: Required, valid HTML
- `variables_schema`: Optional, valid JSON schema
- `locale`: Required, one of `nl`, `en`, `de`

**Response**: Same as Get Email Template (201 Created)

### Update Email Template
**PUT** `/api/admin/email-templates/{slug}`

Updates an existing email template (creates new version).

**Path Parameters**:
- `slug` (string): Template slug identifier

**Request Body**: Same as Create Email Template

**Response**: Same as Get Email Template

### Get Template Versions
**GET** `/api/admin/email-templates/{slug}/versions`

Lists all versions of a template.

**Path Parameters**:
- `slug` (string): Template slug identifier

**Response**:
```json
{
  "versions": [
    {
      "version_id": "456e7890-e89b-12d3-a456-426614174001",
      "template_id": "123e4567-e89b-12d3-a456-426614174000",
      "version": 3,
      "subject_template": "Welcome to {{company_name}}!",
      "body_html": "<html>...</html>",
      "variables_schema": "{...}",
      "created_at": "2026-03-10T14:30:00Z",
      "is_current": true
    },
    {
      "version_id": "456e7890-e89b-12d3-a456-426614174002",
      "template_id": "123e4567-e89b-12d3-a456-426614174000",
      "version": 2,
      "subject_template": "Welcome!",
      "body_html": "<html>...</html>",
      "variables_schema": "{...}",
      "created_at": "2026-02-15T10:00:00Z",
      "is_current": false
    }
  ]
}
```

## Template Preview & Testing

### Preview Template
**POST** `/api/admin/email-templates/{slug}/preview`

Generates a preview of the template with provided variables.

**Path Parameters**:
- `slug` (string): Template slug identifier

**Request Body**:
```json
{
  "variables": {
    "company_name": "24 Indoor",
    "user_name": "John Doe",
    "activation_link": "https://app.24indoor.com/activate?token=abc123"
  },
  "locale": "nl"
}
```

**Response**:
```json
{
  "subject": "Welcome to 24 Indoor!",
  "body_html": "<html><body><h1>Welcome John Doe!</h1><p>Click <a href=\"https://app.24indoor.com/activate?token=abc123\">here</a> to activate.</p></body></html>",
  "body_text": "Welcome John Doe! Click here to activate: https://app.24indoor.com/activate?token=abc123",
  "from_address": "welcome@24indoor.com",
  "variables_used": ["company_name", "user_name", "activation_link"],
  "variables_missing": []
}
```

### Send Test Email
**POST** `/api/admin/email-templates/{slug}/test-send`

Sends a test email using the template.

**Path Parameters**:
- `slug` (string): Template slug identifier

**Request Body**:
```json
{
  "to_email": "test@example.com",
  "variables": {
    "company_name": "24 Indoor",
    "user_name": "Test User"
  },
  "locale": "nl"
}
```

**Response**:
```json
{
  "message_id": "test-msg-789",
  "status": "sent",
  "sent_at": "2026-03-17T10:30:00Z",
  "to_email": "test@example.com"
}
```

## Mailing Rules Management

### List Mailing Rules
**GET** `/api/admin/mailing-rules`

Lists all mailing rules with optional filtering.

**Query Parameters**:
- `event_type` (string, optional): Filter by event type
- `is_active` (boolean, optional): Filter by active status

**Response**:
```json
{
  "rules": [
    {
      "rule_id": "789e1234-e89b-12d3-a456-426614174003",
      "name": "User Welcome Rule",
      "description": "Send welcome email when user registers",
      "event_type": "user.registered",
      "template_slug": "welcome-email",
      "conditions": "{\"user_type\": \"customer\"}",
      "delay_minutes": 0,
      "is_active": true,
      "created_at": "2026-01-20T09:00:00Z",
      "updated_at": "2026-02-10T11:30:00Z"
    }
  ]
}
```

### Create Mailing Rule
**POST** `/api/admin/mailing-rules`

Creates a new mailing rule.

**Request Body**:
```json
{
  "name": "Password Reset Rule",
  "description": "Send password reset email",
  "event_type": "user.password_reset_requested",
  "template_slug": "password-reset",
  "conditions": "{}",
  "delay_minutes": 0
}
```

**Response**: Same as rule object (201 Created)

### Update Mailing Rule
**PUT** `/api/admin/mailing-rules/{ruleId}`

Updates an existing mailing rule.

**Path Parameters**:
- `ruleId` (UUID): Rule identifier

**Request Body**: Same as Create Mailing Rule

**Response**: Same as rule object

### Delete Mailing Rule
**DELETE** `/api/admin/mailing-rules/{ruleId}`

Soft deletes a mailing rule (sets `is_active` to false).

**Path Parameters**:
- `ruleId` (UUID): Rule identifier

**Response**: 204 No Content

## Email Send Logs

### List Send Logs
**GET** `/api/admin/email-send-logs`

Lists email send logs with filtering and pagination.

**Query Parameters**:
- `template_slug` (string, optional): Filter by template
- `status` (string, optional): Filter by status (`sent`, `failed`, `pending`)
- `from_date` (string, optional): Filter from date (ISO format)
- `to_date` (string, optional): Filter to date (ISO format)
- `limit` (integer, optional): Results per page (1-500). Default: `100`
- `offset` (integer, optional): Results offset. Default: `0`

**Response**:
```json
{
  "logs": [
    {
      "log_id": "abc12345-e89b-12d3-a456-426614174004",
      "template_slug": "welcome-email",
      "to_email": "user@example.com",
      "from_address": "welcome@24indoor.com",
      "subject": "Welcome to 24 Indoor!",
      "status": "sent",
      "message_id": "msg-456789",
      "error_message": null,
      "sent_at": "2026-03-17T10:30:00Z",
      "variables_json": "{\"user_name\": \"John Doe\"}",
      "event_type": "user.registered",
      "rule_id": "789e1234-e89b-12d3-a456-426614174003"
    }
  ],
  "total": 1250
}
```

### Get Send Log Details
**GET** `/api/admin/email-send-logs/{logId}`

Retrieves detailed information about a specific send log.

**Path Parameters**:
- `logId` (UUID): Log identifier

**Response**: Same as individual log object from list

## Email Builder Integration

### Get Builder Templates
**GET** `/api/admin/email-builder/templates`

Lists templates compatible with the email builder.

**Response**:
```json
{
  "templates": [
    {
      "template_id": "123e4567-e89b-12d3-a456-426614174000",
      "slug": "newsletter-template",
      "display_name": "Newsletter Template",
      "builder_json": "{\"blocks\": [...], \"styles\": {...}}",
      "preview_url": "/api/admin/email-builder/templates/newsletter-template/preview"
    }
  ]
}
```

### Save Builder Template
**POST** `/api/admin/email-builder/templates`

Saves a template created with the email builder.

**Request Body**:
```json
{
  "slug": "new-newsletter",
  "display_name": "New Newsletter",
  "category": "marketing",
  "builder_json": "{\"blocks\": [...], \"styles\": {...}}",
  "variables_schema": "{\"title\": {\"type\": \"string\"}}"
}
```

**Response**: Same as email template object (201 Created)

## Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `TEMPLATE_NOT_FOUND` | 404 | Email template does not exist |
| `RULE_NOT_FOUND` | 404 | Mailing rule does not exist |
| `LOG_NOT_FOUND` | 404 | Send log does not exist |
| `INVALID_SLUG` | 400 | Template slug format is invalid |
| `SLUG_EXISTS` | 409 | Template slug already exists for locale |
| `INVALID_EMAIL` | 400 | Email address format is invalid |
| `INVALID_HTML` | 400 | Template HTML is malformed |
| `INVALID_JSON_SCHEMA` | 400 | Variables schema is invalid JSON |
| `MISSING_VARIABLES` | 400 | Required template variables not provided |
| `SEND_FAILED` | 500 | Email sending failed |
| `TEMPLATE_RENDER_ERROR` | 500 | Template rendering failed |
| `PERMISSION_DENIED` | 403 | Insufficient permissions |

## Usage Examples

### Creating a Complete Email Template

1. **Create Template**:
```bash
POST /api/admin/email-templates
{
  "slug": "order-confirmation",
  "display_name": "Order Confirmation",
  "description": "Sent when order is confirmed",
  "category": "transactional",
  "from_address": "orders@24indoor.com",
  "subject_template": "Order #{{order_number}} Confirmed",
  "body_html": "<html><body><h1>Thank you {{customer_name}}!</h1><p>Your order #{{order_number}} has been confirmed.</p></body></html>",
  "variables_schema": "{\"order_number\": {\"type\": \"string\", \"required\": true}, \"customer_name\": {\"type\": \"string\", \"required\": true}}",
  "locale": "nl"
}
```

2. **Preview Template**:
```bash
POST /api/admin/email-templates/order-confirmation/preview
{
  "variables": {
    "order_number": "ORD-12345",
    "customer_name": "John Doe"
  },
  "locale": "nl"
}
```

3. **Create Mailing Rule**:
```bash
POST /api/admin/mailing-rules
{
  "name": "Order Confirmation Rule",
  "description": "Send confirmation when order is placed",
  "event_type": "order.confirmed",
  "template_slug": "order-confirmation",
  "conditions": "{}",
  "delay_minutes": 0
}
```

### Frontend Integration

The L2 frontend uses this API through the email API client:

```typescript
import { emailApi } from '@/lib/api/email';

// List templates
const templates = await emailApi.listTemplates({ category: 'transactional' });

// Preview template
const preview = await emailApi.previewTemplate('welcome-email', {
  variables: { user_name: 'John' },
  locale: 'nl'
});

// Send test email
await emailApi.sendTestEmail('welcome-email', {
  to_email: 'test@example.com',
  variables: { user_name: 'Test User' }
});
```

## Related Documentation

- **Database Schema**: `docs/architecture/data-scope-schema/database-schema-reference.md` (email.* tables)
- **Permissions**: `docs/setup/domains/email/permissions/` 
- **Email Builder**: `/api/admin/email-builder/*` endpoints
- **Brand Integration**: Templates can use brand assets via brand API
- **Job Definitions**: `docs/setup/domains/email/jobs/create-email-job-definitions.sql`