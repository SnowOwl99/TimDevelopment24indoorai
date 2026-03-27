# HR Employee Management API Contract

**Version**: 1.0  
**Last Updated**: 2026-03-17  
**Namespace**: `/api/hr/*`  
**Authentication**: Session-based (L3 Gateway)  
**Permissions**: `hr-employee-management.read`, `hr-employee-management.write`, `hr-overview.read`

## Overview

The HR Employee Management API provides comprehensive employee lifecycle management including employee requests, contract management, configuration management, and integration with Loket.nl for government compliance. It supports the complete workflow from employee onboarding through contract lifecycle management.

**Data Flow**: L2 Frontend → L3 Gateway → L4a App Services → L5a Database + Loket Integration

## Authentication & Authorization

- **Session Authentication**: Required for all endpoints
- **Read Permissions**: 
  - `hr-employee-management.read` - Full access to employee management
  - `hr-overview.read` - Read-only overview access
- **Write Permission**: `hr-employee-management.write` - Create, update, approve/reject requests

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

## Employee Request Management

### List Employee Requests
**GET** `/api/hr/requests`

Lists employee requests with filtering and pagination.

**Query Parameters**:
- `venue_id` (UUID, optional): Filter by venue
- `status` (string, optional): Filter by status (`pending`, `approved`, `rejected`, `completed`)
- `request_type` (string, optional): Filter by type (`new_hire`, `contract_change`, `termination`)
- `limit` (integer, optional): Results per page (1-200). Default: `50`
- `offset` (integer, optional): Results offset. Default: `0`

**Response**:
```json
{
  "requests": [
    {
      "request_id": "123e4567-e89b-12d3-a456-426614174000",
      "venue_id": "456e7890-e89b-12d3-a456-426614174001",
      "venue_name": "Amsterdam Central",
      "requester_user_id": "789e1234-e89b-12d3-a456-426614174002",
      "request_type": "new_hire",
      "status": "pending",
      "employee_first_name": "John",
      "employee_last_name": "Doe",
      "employee_email": "john.doe@example.com",
      "employee_phone": "+31612345678",
      "employee_birth_date": "1990-05-15",
      "employee_type_id": "abc12345-e89b-12d3-a456-426614174003",
      "start_date": "2026-04-01",
      "end_date": null,
      "hours_per_week": 40,
      "hourly_rate": "15.50",
      "notes": "New team member for marketing department",
      "created_at": "2026-03-15T10:00:00Z",
      "updated_at": "2026-03-15T10:00:00Z",
      "approved_at": null,
      "approved_by_user_id": null
    }
  ],
  "total": 25
}
```

### Get Employee Request
**GET** `/api/hr/requests/{requestId}`

Retrieves a specific employee request.

**Path Parameters**:
- `requestId` (UUID): Request identifier

**Response**:
```json
{
  "request_id": "123e4567-e89b-12d3-a456-426614174000",
  "venue_id": "456e7890-e89b-12d3-a456-426614174001",
  "venue_name": "Amsterdam Central",
  "requester_user_id": "789e1234-e89b-12d3-a456-426614174002",
  "request_type": "new_hire",
  "status": "pending",
  "employee_first_name": "John",
  "employee_last_name": "Doe",
  "employee_email": "john.doe@example.com",
  "employee_phone": "+31612345678",
  "employee_birth_date": "1990-05-15",
  "employee_type_id": "abc12345-e89b-12d3-a456-426614174003",
  "start_date": "2026-04-01",
  "end_date": null,
  "hours_per_week": 40,
  "hourly_rate": "15.50",
  "notes": "New team member for marketing department",
  "created_at": "2026-03-15T10:00:00Z",
  "updated_at": "2026-03-15T10:00:00Z",
  "approved_at": null,
  "approved_by_user_id": null,
  "rejection_reason": null
}
```

### Create Employee Request
**POST** `/api/hr/requests`

Creates a new employee request.

**Request Body**:
```json
{
  "venue_id": "456e7890-e89b-12d3-a456-426614174001",
  "request_type": "new_hire",
  "employee_first_name": "John",
  "employee_last_name": "Doe",
  "employee_email": "john.doe@example.com",
  "employee_phone": "+31612345678",
  "employee_birth_date": "1990-05-15",
  "employee_type_id": "abc12345-e89b-12d3-a456-426614174003",
  "start_date": "2026-04-01",
  "end_date": null,
  "hours_per_week": 40,
  "hourly_rate": "15.50",
  "notes": "New team member for marketing department"
}
```

**Validation Rules**:
- `venue_id`: Required, must exist in venues table
- `request_type`: Required, one of `new_hire`, `contract_change`, `termination`
- `employee_first_name`: Required, max 100 characters
- `employee_last_name`: Required, max 100 characters
- `employee_email`: Required, valid email format
- `employee_phone`: Optional, valid phone format
- `employee_birth_date`: Required for new hires, ISO date format
- `employee_type_id`: Required, must exist in employee types
- `start_date`: Required, ISO date format
- `hours_per_week`: Required, 1-80 hours
- `hourly_rate`: Required, decimal format

**Response**: Same as Get Employee Request (201 Created)

### Approve Employee Request
**POST** `/api/hr/requests/{requestId}/approve`

Approves an employee request and triggers contract generation.

**Path Parameters**:
- `requestId` (UUID): Request identifier

**Request Body**:
```json
{
  "notes": "Approved for immediate start"
}
```

**Response**:
```json
{
  "request_id": "123e4567-e89b-12d3-a456-426614174000",
  "status": "approved",
  "approved_at": "2026-03-17T10:30:00Z",
  "approved_by_user_id": "789e1234-e89b-12d3-a456-426614174002",
  "contract_generated": true,
  "loket_sync_scheduled": true
}
```

### Reject Employee Request
**POST** `/api/hr/requests/{requestId}/reject`

Rejects an employee request with a reason.

**Path Parameters**:
- `requestId` (UUID): Request identifier

**Request Body**:
```json
{
  "rejection_reason": "Insufficient budget for this position"
}
```

**Response**:
```json
{
  "request_id": "123e4567-e89b-12d3-a456-426614174000",
  "status": "rejected",
  "rejected_at": "2026-03-17T10:30:00Z",
  "rejected_by_user_id": "789e1234-e89b-12d3-a456-426614174002",
  "rejection_reason": "Insufficient budget for this position"
}
```

## Contract Management

### List Contracts
**GET** `/api/hr/contracts`

Lists employee contracts with filtering.

**Query Parameters**:
- `venue_id` (UUID, optional): Filter by venue
- `status` (string, optional): Filter by status (`draft`, `sent`, `signed`, `completed`, `cancelled`)
- `employee_email` (string, optional): Filter by employee email

**Response**:
```json
{
  "contracts": [
    {
      "contract_id": "def45678-e89b-12d3-a456-426614174004",
      "request_id": "123e4567-e89b-12d3-a456-426614174000",
      "employee_email": "john.doe@example.com",
      "employee_name": "John Doe",
      "contract_type": "employment",
      "status": "sent",
      "docusign_envelope_id": "envelope-123",
      "contract_url": "https://contracts.24indoor.com/def45678.pdf",
      "sent_at": "2026-03-16T14:00:00Z",
      "signed_at": null,
      "completed_at": null,
      "created_at": "2026-03-16T13:30:00Z"
    }
  ]
}
```

### Get Contract Details
**GET** `/api/hr/contracts/{contractId}`

Retrieves detailed contract information.

**Path Parameters**:
- `contractId` (UUID): Contract identifier

**Response**: Same as contract object from list with additional details

### Get Contract Actions
**GET** `/api/hr/contracts/{contractId}/actions`

Lists available actions for a contract.

**Path Parameters**:
- `contractId` (UUID): Contract identifier

**Response**:
```json
{
  "actions": [
    {
      "action": "resend",
      "label": "Resend Contract",
      "available": true,
      "reason": null
    },
    {
      "action": "cancel",
      "label": "Cancel Contract",
      "available": true,
      "reason": null
    },
    {
      "action": "download",
      "label": "Download PDF",
      "available": true,
      "reason": null
    }
  ]
}
```

### Perform Contract Action
**POST** `/api/hr/contracts/{contractId}/actions/{action}`

Performs an action on a contract.

**Path Parameters**:
- `contractId` (UUID): Contract identifier
- `action` (string): Action to perform (`resend`, `cancel`, `download`)

**Response**:
```json
{
  "contract_id": "def45678-e89b-12d3-a456-426614174004",
  "action": "resend",
  "status": "completed",
  "message": "Contract resent successfully",
  "performed_at": "2026-03-17T10:30:00Z"
}
```

### Get Signature Status
**GET** `/api/hr/contracts/{contractId}/signature-status`

Gets the current signature status from DocuSign.

**Path Parameters**:
- `contractId` (UUID): Contract identifier

**Response**:
```json
{
  "contract_id": "def45678-e89b-12d3-a456-426614174004",
  "envelope_id": "envelope-123",
  "status": "sent",
  "signing_url": "https://demo.docusign.net/Signing/...",
  "signers": [
    {
      "name": "John Doe",
      "email": "john.doe@example.com",
      "status": "sent",
      "signed_at": null
    }
  ],
  "last_updated": "2026-03-17T10:30:00Z"
}
```

## Configuration Management

### Employee Types

#### List Employee Types
**GET** `/api/hr/employee-types`

**Response**:
```json
{
  "employee_types": [
    {
      "employee_type_id": "abc12345-e89b-12d3-a456-426614174003",
      "name": "Full-time Employee",
      "description": "Standard full-time employment",
      "default_hours_per_week": 40,
      "is_active": true,
      "created_at": "2026-01-15T10:00:00Z"
    }
  ]
}
```

#### Create Employee Type
**POST** `/api/hr/employee-types`

**Request Body**:
```json
{
  "name": "Part-time Employee",
  "description": "Part-time employment",
  "default_hours_per_week": 20
}
```

### Salary Mappings

#### List Salary Mappings
**GET** `/api/hr/salary-mappings`

Maps employee types to salary scales for Loket integration.

**Response**:
```json
{
  "mappings": [
    {
      "mapping_id": "ghi78901-e89b-12d3-a456-426614174005",
      "employee_type_id": "abc12345-e89b-12d3-a456-426614174003",
      "loket_salary_scale": "Scale A",
      "min_hourly_rate": "12.50",
      "max_hourly_rate": "25.00",
      "is_active": true
    }
  ]
}
```

### Contract Templates

#### List Contract Templates
**GET** `/api/hr/contract-templates`

**Response**:
```json
{
  "templates": [
    {
      "template_id": "jkl23456-e89b-12d3-a456-426614174006",
      "name": "Standard Employment Contract",
      "description": "Standard full-time employment contract",
      "template_type": "employment",
      "docusign_template_id": "template-456",
      "is_active": true,
      "created_at": "2026-01-20T09:00:00Z"
    }
  ]
}
```

### Function Mappings

#### List Function Mappings
**GET** `/api/hr/function-mappings`

Maps employee types to job functions for Loket reporting.

**Response**:
```json
{
  "mappings": [
    {
      "mapping_id": "mno34567-e89b-12d3-a456-426614174007",
      "employee_type_id": "abc12345-e89b-12d3-a456-426614174003",
      "loket_function_code": "FUNC001",
      "function_description": "General Employee",
      "is_active": true
    }
  ]
}
```

## Loket Integration

### Sync Employee to Loket
**POST** `/api/hr/loket/sync-employee`

Manually triggers employee sync to Loket.nl.

**Request Body**:
```json
{
  "employee_email": "john.doe@example.com",
  "force_update": false
}
```

**Response**:
```json
{
  "sync_id": "sync-789",
  "status": "scheduled",
  "employee_email": "john.doe@example.com",
  "scheduled_at": "2026-03-17T10:30:00Z"
}
```

### Get Loket Sync Status
**GET** `/api/hr/loket/sync-status/{syncId}`

Gets the status of a Loket sync operation.

**Path Parameters**:
- `syncId` (string): Sync identifier

**Response**:
```json
{
  "sync_id": "sync-789",
  "status": "completed",
  "employee_email": "john.doe@example.com",
  "loket_employee_id": "LOKET123",
  "started_at": "2026-03-17T10:30:00Z",
  "completed_at": "2026-03-17T10:32:00Z",
  "error_message": null
}
```

## Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `REQUEST_NOT_FOUND` | 404 | Employee request does not exist |
| `CONTRACT_NOT_FOUND` | 404 | Contract does not exist |
| `EMPLOYEE_TYPE_NOT_FOUND` | 404 | Employee type does not exist |
| `VENUE_NOT_FOUND` | 404 | Venue does not exist |
| `INVALID_REQUEST_STATUS` | 400 | Request status doesn't allow this action |
| `INVALID_CONTRACT_STATUS` | 400 | Contract status doesn't allow this action |
| `DUPLICATE_REQUEST` | 409 | Employee request already exists for this email |
| `INVALID_EMAIL` | 400 | Email address format is invalid |
| `INVALID_DATE` | 400 | Date format is invalid |
| `INVALID_HOURLY_RATE` | 400 | Hourly rate is invalid |
| `DOCUSIGN_ERROR` | 500 | DocuSign integration error |
| `LOKET_SYNC_ERROR` | 500 | Loket synchronization error |
| `CONTRACT_GENERATION_FAILED` | 500 | Contract generation failed |
| `PERMISSION_DENIED` | 403 | Insufficient permissions |

## Usage Examples

### Complete Employee Onboarding Flow

1. **Create Employee Request**:
```bash
POST /api/hr/requests
{
  "venue_id": "456e7890-e89b-12d3-a456-426614174001",
  "request_type": "new_hire",
  "employee_first_name": "Jane",
  "employee_last_name": "Smith",
  "employee_email": "jane.smith@example.com",
  "employee_birth_date": "1985-08-20",
  "employee_type_id": "abc12345-e89b-12d3-a456-426614174003",
  "start_date": "2026-04-15",
  "hours_per_week": 32,
  "hourly_rate": "18.00"
}
```

2. **Approve Request**:
```bash
POST /api/hr/requests/{requestId}/approve
{
  "notes": "Approved for part-time position"
}
```

3. **Monitor Contract**:
```bash
GET /api/hr/contracts/{contractId}/signature-status
```

4. **Sync to Loket** (automatic after contract completion):
```bash
POST /api/hr/loket/sync-employee
{
  "employee_email": "jane.smith@example.com"
}
```

### Frontend Integration

The L2 frontend uses this API through the HR API client:

```typescript
import { hrApi } from '@/lib/api/hr';

// List requests
const requests = await hrApi.listRequests({ 
  venue_id: venueId, 
  status: 'pending' 
});

// Create request
const newRequest = await hrApi.createRequest({
  venue_id: venueId,
  request_type: 'new_hire',
  employee_first_name: 'John',
  // ... other fields
});

// Approve request
await hrApi.approveRequest(requestId, {
  notes: 'Approved'
});
```

## Related Documentation

- **Database Schema**: `docs/architecture/data-scope-schema/database-schema-reference.md` (hr.* tables)
- **Permissions**: `docs/setup/domains/hr/permissions/create-hr-permissions.sql`
- **Loket Integration**: Loket.nl API integration for government compliance
- **DocuSign Integration**: Contract signing workflow
- **Job Definitions**: `docs/setup/domains/hr/jobs/create-hr-job-definitions.sql`