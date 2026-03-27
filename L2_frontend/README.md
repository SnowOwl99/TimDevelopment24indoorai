# L2 Frontend

Next.js frontend application for 24Indoor.AI.

## Development

```bash
npm install
npm run dev
```

The application will be available at http://localhost:3000.

## Authentication

The frontend uses Microsoft Authentication Library (MSAL) for Microsoft Entra ID authentication:

1. User clicks "Sign in with Microsoft"
2. MSAL redirects to Microsoft Entra ID
3. After authentication, user is redirected back to `/auth/callback`
4. Callback page exchanges tokens with L3 Gateway
5. L3 Gateway creates a session cookie
6. Subsequent API calls use the session cookie

### MSAL Configuration

MSAL is configured via environment variables:
- `NEXT_PUBLIC_ENTRA_TENANT_ID` - Microsoft Entra ID tenant ID
- `NEXT_PUBLIC_ENTRA_CLIENT_ID` - SPA application client ID
- `NEXT_PUBLIC_REDIRECT_URI` - Redirect URI after authentication (default: `http://localhost:3000/`)

### Environment Variables

**Important:** Next.js requires environment variables to be in a `.env.local` file in the `L2_frontend` directory.

1. Create `.env.local` in the `L2_frontend` directory
2. Copy the template from `env/dev/frontend.env` or use the example below
3. Fill in your actual Microsoft Entra ID values

**Example `.env.local` file:**
```bash
# L3 Gateway URL
NEXT_PUBLIC_GATEWAY_URL=http://localhost:3001

# Microsoft Entra ID Configuration
# Get these from your Microsoft Entra ID app registration
NEXT_PUBLIC_ENTRA_TENANT_ID=your-actual-tenant-id
NEXT_PUBLIC_ENTRA_CLIENT_ID=your-actual-spa-client-id
NEXT_PUBLIC_REDIRECT_URI=http://localhost:3000/
```

**Required variables:**
- `NEXT_PUBLIC_GATEWAY_URL` - L3 Gateway URL (default: `http://localhost:3001`)
- `NEXT_PUBLIC_ENTRA_TENANT_ID` - Microsoft Entra ID tenant ID (get from Entra admin center)
- `NEXT_PUBLIC_ENTRA_CLIENT_ID` - SPA application client ID (get from Entra app registration)
- `NEXT_PUBLIC_REDIRECT_URI` - Redirect URI (default: `http://localhost:3000/`)

**Note:** After creating or updating `.env.local`, restart the Next.js dev server for changes to take effect.

## Structure

- `src/app/` - Next.js App Router pages
- `src/components/` - React components
- `src/lib/` - Utilities and helpers
  - `auth/` - MSAL configuration and authentication logic
  - `fetch-client.ts` - HTTP client for L3 Gateway API calls
- `src/hooks/` - React hooks
  - `useAuth.ts` - Authentication state and actions
- `src/styles/` - Global styles and Tailwind configuration

## API Client

The `fetchFromGateway` function in `src/lib/fetch-client.ts` handles all API calls to L3 Gateway. It automatically includes session cookies via `credentials: 'include'`.
