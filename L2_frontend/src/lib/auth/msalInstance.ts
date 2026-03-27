/**
 * MSAL PublicClientApplication instance
 */

import { PublicClientApplication } from '@azure/msal-browser';
import { msalConfig } from './msalConfig';

/**
 * MSAL instance - singleton
 * Create once and reuse throughout the app
 * 
 * Note: This is created on module load, but MSAL will only initialize
 * in the browser environment (handled by MsalProvider)
 */
export const msalInstance = new PublicClientApplication(msalConfig);

// Initialize MSAL only in browser environment
if (typeof window !== 'undefined') {
  msalInstance.initialize().then(() => {
    // Handle redirect response if we're coming back from Entra ID
    msalInstance.handleRedirectPromise().catch(() => undefined);
  }).catch((error) => {
    console.error('MSAL initialization error:', error);
  });
}

