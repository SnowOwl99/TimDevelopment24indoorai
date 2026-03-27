/**
 * MSAL configuration for Microsoft Entra ID
 */

import { Configuration, LogLevel } from '@azure/msal-browser';

// Get configuration from environment variables
const entraTenantId = process.env.NEXT_PUBLIC_ENTRA_TENANT_ID || '';
const entraClientId = process.env.NEXT_PUBLIC_ENTRA_CLIENT_ID || '';
// Redirect URI - should match exactly what's in Entra ID
// Default to root, but can be set to /auth/callback if preferred
const redirectUri = process.env.NEXT_PUBLIC_REDIRECT_URI || 'http://localhost:3000/';

if (!entraTenantId || !entraClientId) {
  const errorMessage = 
    'MSAL configuration incomplete!\n\n' +
    'Please create a .env.local file in the L2_frontend directory with:\n' +
    '  NEXT_PUBLIC_ENTRA_TENANT_ID=your-tenant-id\n' +
    '  NEXT_PUBLIC_ENTRA_CLIENT_ID=your-spa-client-id\n\n' +
    'Get these values from your Microsoft Entra ID app registration.\n' +
    'See docs/architecture/authentication-setup.md for detailed instructions.';
  
  // Only surface this in development to avoid leaking config details in production console.
  if (process.env.NODE_ENV !== 'production') {
    console.warn(errorMessage);
  }
}

/**
 * MSAL configuration object
 */
export const msalConfig: Configuration = {
  auth: {
    // Use placeholder if not set - will be validated before login
    clientId: entraClientId || 'NOT-CONFIGURED',
    authority: entraTenantId 
      ? `https://login.microsoftonline.com/${entraTenantId}`
      : 'https://login.microsoftonline.com/common', // Fallback to common if not set
    redirectUri: redirectUri,
  },
  cache: {
    cacheLocation: 'sessionStorage', // Store tokens in sessionStorage
    storeAuthStateInCookie: false, // Set to true if you have issues on IE11 or Edge
  },
  system: {
    loggerOptions: {
      logLevel: LogLevel.Error,
      piiLoggingEnabled: false,
      loggerCallback: (level, message, containsPii) => {
        // Keep production browser console clean from MSAL internals.
        if (containsPii || level !== LogLevel.Error) {
          return;
        }
        console.error(message);
      },
    },
  },
};

/**
 * Scopes to request during login
 * For basic authentication, we need openid, profile, and email scopes
 * These are required for getting an ID token with user information
 * 
 * User.Read scope is required for L3 Gateway to fetch user profile
 * (department, jobTitle) from Microsoft Graph API
 */
export const loginRequest = {
  scopes: ['openid', 'profile', 'email', 'User.Read'], // User.Read for Graph API access
  // Optional: Add your API scope if you register L3 as an API app:
  // scopes: ['openid', 'profile', 'email', 'User.Read', 'api://your-api-client-id/access_as_user'],
};

