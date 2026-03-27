# Inter-Service Authentication

## Overview

All service-to-service communication within the 24Indoor.AI platform uses **hashed token authentication** to ensure that only authorized services can communicate with each other. This provides defense-in-depth security beyond network isolation.

## Architecture Principles

### 1. Network Isolation (First Layer)

- **L4 and L5 services** are deployed in **private-only ingress** (no public endpoints)
- Services are reachable only from within the VNet/private network
- Network Security Groups (NSG) restrict access to authorized subnets

### 2. Service Identity Authentication (Second Layer)

- All internal requests (`/internal/*` endpoints) require **hashed token authentication**
- Tokens are generated using a **shared secret** and include:
  - Service identifier (caller service name)
  - Timestamp (for replay attack prevention)
  - HMAC signature (for integrity and authentication)

### 3. Defense in Depth

- **Network isolation** prevents external access
- **Token authentication** ensures only authorized services can call internal endpoints
- **Audit logging** tracks all service-to-service calls

---

## Token Format

### Token Structure

```
X-Internal-Token: <service_id>:<timestamp>:<hmac_signature>
```

**Components:**
- `service_id`: Identifier of the calling service (e.g., `l3-gateway`)
- `timestamp`: Unix timestamp (seconds) when token was generated
- `hmac_signature`: HMAC-SHA256 signature of `service_id:timestamp` using shared secret

### Token Generation (Caller Service)

```typescript
// Pseudocode
const timestamp = Math.floor(Date.now() / 1000);
const message = `${serviceId}:${timestamp}`;
const signature = hmacSha256(sharedSecret, message);
const token = `${serviceId}:${timestamp}:${signature}`;
```

### Token Validation (Receiver Service)

```python
# Pseudocode
parts = token.split(':');
service_id, timestamp, signature = parts[0], parts[1], parts[2];

# Check timestamp (prevent replay attacks)
if abs(current_time - timestamp) > 300:  # 5 minutes
    reject();

# Verify signature
expected_signature = hmac_sha256(shared_secret, f"{service_id}:{timestamp}");
if not constant_time_compare(signature, expected_signature):
    reject();

# Check service_id is in allowed list
if service_id not in allowed_services:
    reject();
```

---

## Implementation

### L3 → L4a Communication

**L3 Gateway:**
- Generates token with `service_id: "l3-gateway"`
- Sends token in `X-Internal-Token` header
- Token is generated fresh for each request

**L4a App Services:**
- Validates `X-Internal-Token` header on all `/internal/*` endpoints
- Rejects requests with missing/invalid tokens (403 Forbidden)
- Logs authentication failures for audit

### Token Lifetime

- Tokens are **single-use** and **short-lived** (5 minute window)
- Timestamp validation prevents replay attacks
- Each request generates a new token

---

## Configuration

### Shared Secret

**Storage:**
- Stored in environment variables (dev) or Azure Key Vault (production)
- **Never** logged or exposed in error messages
- Rotated periodically (recommended: every 90 days)

**Environment Variables:**
- `L3_GATEWAY`: `INTERNAL_S2S_SECRET` - Secret for L3 to call other services
- `L4A_APP_SERVICES`: `INTERNAL_S2S_SECRET` - Secret to validate incoming requests
- `L4B_DATA_ACCESS`: `INTERNAL_S2S_SECRET` - Secret to validate incoming requests
- `L4C_AUDIT_VIEWER`: `INTERNAL_S2S_SECRET` - Secret to validate incoming requests

**Secret Format:**
- Minimum 32 characters
- Cryptographically random
- Example: `openssl rand -hex 32`

### Allowed Services

Each service maintains a list of allowed caller service IDs:

**L4a allowed callers:**
- `l3-gateway` (primary caller)

**L4b allowed callers:**
- `l3-gateway`
- `l4a-app-services` (for data queries)

**L4c allowed callers:**
- `l3-gateway`
- `l4a-app-services`
- `l4b-data-access`

---

## Request Flow

### L3 → L4a Identity Sync

```
┌─────┐                    ┌─────┐
│ L3  │                    │ L4a │
└─────┘                    └─────┘
   │                          │
   │ 1. Generate Token        │
   │    service_id: "l3-gateway"│
   │    timestamp: 1234567890  │
   │    signature: HMAC(...)   │
   │                          │
   │ 2. POST /internal/identity/sync
   │    Headers:               │
   │      X-Internal-Token: ...│
   │      X-Correlation-ID: ...│
   │──────────────────────────>│
   │                          │
   │                          │ 3. Validate Token
   │                          │    - Check format
   │                          │    - Verify timestamp
   │                          │    - Verify signature
   │                          │    - Check service_id
   │                          │
   │                          │ 4. Process Request
   │                          │    (if valid)
   │                          │
   │ 5. Response (200 OK)      │
   │<──────────────────────────│
   │                          │
```

### Error Responses

**Missing Token:**
```json
{
  "error": "Forbidden",
  "message": "Missing X-Internal-Token header"
}
```
Status: `403 Forbidden`

**Invalid Token:**
```json
{
  "error": "Forbidden",
  "message": "Invalid or expired internal token"
}
```
Status: `403 Forbidden`

**Unauthorized Service:**
```json
{
  "error": "Forbidden",
  "message": "Service not authorized to call this endpoint"
}
```
Status: `403 Forbidden`

---

## Security Considerations

### 1. Secret Management

- **Development:** Store in `.env` files (gitignored)
- **Production:** Store in Azure Key Vault
- **Rotation:** Rotate secrets every 90 days
- **Access:** Only services that need the secret have access

### 2. Token Replay Prevention

- Timestamp validation (5 minute window)
- Tokens are single-use (new token per request)
- Consider adding nonce/request ID for additional protection (future enhancement)

### 3. Constant-Time Comparison

- Use constant-time string comparison for signature validation
- Prevents timing attacks

### 4. Audit Logging

- Log all authentication failures
- Log successful authentications (optional, for debugging)
- Include: service_id, timestamp, endpoint, success/failure

### 5. Error Messages

- **Never** expose the secret in error messages
- Generic error messages for invalid tokens (don't reveal why it failed)
- Detailed errors only in server logs (not client responses)

---

## Migration Path

### Phase 1: Current (Development)
- Shared secret header (`X-Internal-Token`)
- Simple HMAC-based token
- Environment variable storage

### Phase 2: Production (Recommended)
- Azure Key Vault for secret storage
- Managed Identity for service authentication (optional enhancement)
- Enhanced audit logging

### Phase 3: Future (Optional)
- JWT-based tokens with service identity
- mTLS for additional encryption
- Service mesh (Dapr/Envoy) for advanced policies

---

## Implementation Status

- ✅ **Token Generation (L3):** Complete
- ✅ **Token Validation (L4a):** Complete
- ✅ **Configuration:** Environment variables
- ⏳ **Key Vault Integration:** To be implemented for production
- ⏳ **Managed Identity:** Future enhancement

---

## Related Documentation

- [Routing Policy](../core-boundary/routing-policy.md) - Service-to-service communication rules
- [RBAC Flow](./rbac-flow.md) - Identity and access control
- [System Architecture Design](../SAD.md) - Overall system architecture

