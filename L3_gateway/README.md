# L3 Gateway

TypeScript/Node.js API Gateway for 24Indoor.AI.

## Development

```bash
npm install
npm run dev
```

The gateway will be available at http://localhost:3001.

## Structure

- `src/main.ts` - Application entry point
- `src/config/` - Configuration management
- `src/auth/` - Entra callback, session management, token validation
- `src/policy/` - RBAC/ABAC, kill switch, route guards
- `src/routes/` - Route groups: `/api/*`, `/security/audit/*`
- `src/clients/` - Typed clients to L4 services
- `src/middleware/` - Request validation, rate limits, correlation-id
- `src/observability/` - Logging and tracing

## Authentication

The gateway implements the SPA + BFF (Backend for Frontend) pattern:

1. **L2 Frontend** authenticates with Microsoft Entra ID via MSAL
2. **L2** sends tokens to `POST /auth/exchange`
3. **L3** validates tokens and creates a session cookie
4. **L2** uses the session cookie for subsequent API calls

### Endpoints

- `POST /auth/exchange` - Exchange Entra ID token for session cookie
- `POST /auth/logout` - Invalidate session
- `GET /auth/me` - Get current user from session
- `GET /api/me` - Alias for `/auth/me`

## Environment Variables

See `env/dev/gateway.env` for local development configuration.

Required variables:
- `SESSION_SECRET` - Secret for signing session cookies
- `ENTRA_TENANT_ID` - Microsoft Entra ID tenant ID
- `ENTRA_CLIENT_ID` - L2 SPA client ID (for token validation)
- `ENTRA_API_CLIENT_ID` - (Optional) L3 API app ID

## Health Endpoint

- `GET /health` - Health check endpoint

## Dependencies

- L4a App Services (port 8010)
- L4b Data Access (port 8001)
- L4c Audit Viewer (port 8002)
