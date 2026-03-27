# Configuring Entra ID Optional Claims

To get `department` and `jobTitle` in the ID token, you need to configure optional claims in your Entra ID app registration.

## Steps

1. Go to [Azure Portal](https://portal.azure.com)
2. Navigate to **Azure Active Directory** → **App registrations**
3. Select your app registration (the one used for the frontend/SPA)
4. Go to **Token configuration**
5. Click **Add optional claim**
6. Select **ID** token type
7. Add the following optional claims:
   - `department`
   - `jobtitle` (note: lowercase in Entra, but we handle both cases in code)

## Alternative: Use Access Token

If you need more user profile information, you can also:
1. Request an access token with `User.Read` scope
2. Call Microsoft Graph API: `https://graph.microsoft.com/v1.0/me`
3. Extract `department` and `jobTitle` from the Graph API response

## Verifying Claims

After configuring optional claims:
1. User must sign out and sign in again (to get a new token)
2. Check the token claims in L3 Gateway logs (development mode will log available claims)
3. The claims should appear in the token payload

## Common Issues

- **Claims not appearing**: User must sign out/in after configuring optional claims
- **Case sensitivity**: Entra ID uses lowercase `jobtitle` but we handle both `jobTitle` and `jobtitle` in code
- **User profile not set**: Make sure the user's profile in Entra ID has department and job title set

