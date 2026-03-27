# Authentication Setup Guide

This guide explains how to configure Microsoft Entra ID authentication for the 24Indoor.AI platform.

## Architecture Overview

The platform uses the **SPA + BFF (Backend for Frontend)** pattern:

1. **L2 Frontend** (Next.js) - Uses MSAL to authenticate with Microsoft Entra ID
2. **L3 Gateway** (TypeScript/Express) - Validates tokens and manages sessions
3. **L4 Services** (Python/FastAPI) - Receive user context from L3

## Step 1: Register Applications in Microsoft Entra ID

### A) Register Frontend as SPA (Single-Page Application)

1. Go to **Microsoft Entra admin center** → **App registrations** → **New registration**
2. Name: `24Indoor.AI Frontend` (or your preferred name)
3. **Supported account types**: Single tenant (your organization only)
4. **Redirect URI**: 
   - Platform: **Single-page application (SPA)**
   - URI: `http://localhost:3000/` (for local development)
   - Add production URI later: `https://your-domain.com/`
5. Click **Register**

**Save these values:**
- **Application (client) ID** → Use as `NEXT_PUBLIC_ENTRA_CLIENT_ID`
- **Directory (tenant) ID** → Use as `NEXT_PUBLIC_ENTRA_TENANT_ID` and `ENTRA_TENANT_ID`

### B) (Optional) Register L3 Gateway as API App

This is optional but recommended for a more structured permissions model:

1. Go to **Microsoft Entra admin center** → **App registrations** → **New registration**
2. Name: `24Indoor.AI API Gateway`
3. **Supported account types**: Single tenant
4. **Redirect URI**: None needed (this is an API, not a web app)
5. Click **Register**

**Expose an API:**
1. In the API app registration, go to **Expose an API**
2. Click **Set** next to Application ID URI (accept default or customize)
3. Click **Add a scope**:
   - Scope name: `access_as_user`
   - Who can consent: Admins and users
   - Admin consent display name: `Access 24Indoor.AI API`
   - Admin consent description: `Allow the application to access 24Indoor.AI API on behalf of the signed-in user`
   - User consent display name: `Access 24Indoor.AI API`
   - User consent description: `Allow the application to access 24Indoor.AI API on your behalf`
   - State: **Enabled**
4. Click **Add scope**

**Authorize the SPA to use the API:**
1. In the **Frontend** app registration, go to **API permissions**
2. Click **Add a permission** → **My APIs**
3. Select `24Indoor.AI API Gateway`
4. Select **Delegated permissions**
5. Check `access_as_user`
6. Click **Add permissions**
7. Click **Grant admin consent** (if you're an admin)

**Save this value:**
- **Application (client) ID** → Use as `ENTRA_API_CLIENT_ID` (optional)

## Step 2: Configure Environment Variables

### L2 Frontend (`env/dev/frontend.env`)

```bash
NEXT_PUBLIC_GATEWAY_URL=http://localhost:3001
NEXT_PUBLIC_ENTRA_TENANT_ID=your-tenant-id-here
NEXT_PUBLIC_ENTRA_CLIENT_ID=your-spa-client-id-here
NEXT_PUBLIC_REDIRECT_URI=http://localhost:3000/
```

### L3 Gateway (`env/dev/gateway.env`)

```bash
PORT=3001
NODE_ENV=development

# Session Configuration
SESSION_SECRET=generate-a-random-secret-key-here
SESSION_MAX_AGE=86400000

# Microsoft Entra ID Configuration
ENTRA_TENANT_ID=your-tenant-id-here
ENTRA_CLIENT_ID=your-spa-client-id-here
# ENTRA_API_CLIENT_ID=your-api-client-id-here  # Optional
```

**Generate SESSION_SECRET:**
```bash
# On Linux/Mac:
openssl rand -base64 32

# On Windows (PowerShell):
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))
```

## Step 3: Install Dependencies

### L3 Gateway
```bash
cd L3_gateway
npm install
```

### L2 Frontend
```bash
cd L2_frontend
npm install
```

## Step 4: Start Services

### Terminal 1: L3 Gateway
```bash
cd L3_gateway
npm run dev
```

Gateway will start on http://localhost:3001

### Terminal 2: L2 Frontend
```bash
cd L2_frontend
npm run dev
```

Frontend will start on http://localhost:3000

## Step 5: Test Authentication Flow

1. Open http://localhost:3000 in your browser
2. Click **"Sign in with Microsoft"**
3. You'll be redirected to Microsoft Entra ID
4. Sign in with your Microsoft account
5. You'll be redirected back to `/auth/callback`
6. The callback page exchanges tokens with L3 Gateway
7. You'll be redirected to the home page (authenticated)

## Troubleshooting

### "Token validation failed"
- Check that `ENTRA_CLIENT_ID` in L3 matches the SPA client ID
- Verify the token audience matches your client ID
- Check that the tenant ID is correct

### "CORS error"
- Ensure `NEXT_PUBLIC_GATEWAY_URL` in L2 matches L3's actual URL
- Check that L3's CORS middleware allows your origin

### "No session cookie"
- Verify `credentials: 'include'` is set in fetch requests
- Check that cookies are being set (browser DevTools → Application → Cookies)
- Ensure `SESSION_SECRET` is set in L3

### "MSAL initialization error"
- Verify `NEXT_PUBLIC_ENTRA_TENANT_ID` and `NEXT_PUBLIC_ENTRA_CLIENT_ID` are set
- Check that the redirect URI in Entra matches `NEXT_PUBLIC_REDIRECT_URI`

## Production Considerations

1. **Session Storage**: Replace in-memory session storage with Redis
2. **HTTPS**: Use HTTPS in production (required for secure cookies)
3. **CORS**: Configure `ALLOWED_ORIGINS` in L3 for production domains
4. **Session Secret**: Use a strong, randomly generated secret (not the example)
5. **Redirect URIs**: Add production redirect URIs in Entra app registration
6. **Logging**: Implement proper logging and monitoring

## Next Steps

- Implement role-based access control (RBAC) in L3
- Add user profile sync with L4a App Services
- Implement logout flow
- Add protected routes/route guards in L2
- Create dashboard page for authenticated users

