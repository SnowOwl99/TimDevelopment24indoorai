# Troubleshooting MSAL Authentication

## Redirect Not Working

If clicking "Sign in with Microsoft" doesn't redirect you, check the following:

### 1. Check Browser Console

Open browser DevTools (F12) → Console tab and look for:
- MSAL initialization messages
- Any error messages
- Redirect-related errors

### 2. Verify Redirect URI Configuration

**In your `.env.local` file:**
```bash
NEXT_PUBLIC_REDIRECT_URI=http://localhost:3000/
```

**In Microsoft Entra ID App Registration:**
1. Go to **Microsoft Entra admin center** → **App registrations**
2. Select your SPA app
3. Go to **Authentication**
4. Under **Single-page application** redirect URIs, ensure you have:
   - `http://localhost:3000/` (exact match, including trailing slash)
   - Or `http://localhost:3000` (without trailing slash - must match your .env.local)

**Important:** The redirect URI in Entra ID must **exactly match** the one in your `.env.local` file.

### 3. Verify Client ID and Tenant ID

Check your `.env.local` file has:
```bash
NEXT_PUBLIC_ENTRA_TENANT_ID=your-actual-tenant-id
NEXT_PUBLIC_ENTRA_CLIENT_ID=your-actual-client-id
```

**To find these values:**
1. Go to **Microsoft Entra admin center** → **App registrations**
2. Select your SPA app
3. **Application (client) ID** → Copy to `NEXT_PUBLIC_ENTRA_CLIENT_ID`
4. **Directory (tenant) ID** → Copy to `NEXT_PUBLIC_ENTRA_TENANT_ID`

### 4. Check Scopes

The app now uses these scopes:
- `openid` - Required for ID token
- `profile` - User profile information
- `email` - User email address

These are standard OAuth scopes and should work with any Entra ID app registration.

### 5. Common Issues

**Issue: "Redirect URI mismatch"**
- **Solution:** Ensure the redirect URI in Entra ID exactly matches `NEXT_PUBLIC_REDIRECT_URI` in `.env.local`

**Issue: "Invalid client_id"**
- **Solution:** Verify `NEXT_PUBLIC_ENTRA_CLIENT_ID` matches the Application (client) ID from Entra ID

**Issue: "Invalid tenant"**
- **Solution:** Verify `NEXT_PUBLIC_ENTRA_TENANT_ID` matches the Directory (tenant) ID from Entra ID

**Issue: Nothing happens when clicking login**
- **Solution:** 
  1. Check browser console for errors
  2. Verify MSAL is initialized (should see "MSAL initialized" in console)
  3. Check that redirect URI is configured in Entra ID
  4. Try clearing browser cache and cookies

### 6. Debug Steps

1. **Check if MSAL initializes:**
   - Open browser console
   - Look for "MSAL initialized" message
   - If not present, check for errors

2. **Check redirect URI:**
   - In browser console, type: `window.location.origin`
   - Should match your `NEXT_PUBLIC_REDIRECT_URI`

3. **Test redirect manually:**
   - In browser console, try:
   ```javascript
   // This should trigger a redirect
   window.location.href = 'https://login.microsoftonline.com/YOUR_TENANT_ID/oauth2/v2.0/authorize?client_id=YOUR_CLIENT_ID&response_type=id_token&redirect_uri=http://localhost:3000/&scope=openid profile email&response_mode=fragment'
   ```

### 7. After Fixing

1. **Restart the Next.js dev server** after changing `.env.local`
2. **Clear browser cache** if you changed redirect URI
3. **Try the login again**

## Still Having Issues?

Check the browser Network tab to see if the redirect request is being made:
1. Open DevTools → Network tab
2. Click "Sign in with Microsoft"
3. Look for requests to `login.microsoftonline.com`
4. Check the response for error messages

---

## Dev server won't start (EPERM on `.next/trace`)

**Symptom:** `npm run dev` exits with `EPERM: operation not permitted, open '.next\trace'` (or similar).

**Cause:** On Windows, antivirus or another process can lock the trace file Next.js writes in development.

**Fixes:**
1. **Instrumentation:** The project enables an instrumentation hook that no-ops the trace reporter in development. Ensure `experimental.instrumentationHook: true` is set in `next.config.js` and `instrumentation.js` exists in the project root.
2. **Antivirus exclusion:** Add the project folder (e.g. `L2_frontend`) to Windows Security → Virus & threat protection → Exclusions.
3. **Clean and retry:** Stop all Node processes, delete the `.next` folder, then run `npm run dev` again.

