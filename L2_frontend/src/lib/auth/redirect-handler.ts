/**
 * Handle MSAL redirect response
 * This should be called on app initialization to process redirects from Entra ID
 */

import { msalInstance } from './msalInstance';

/**
 * Handle redirect response from Microsoft Entra ID
 * Call this in your root component or layout
 */
export async function handleRedirectResponse() {
  try {
    const response = await msalInstance.handleRedirectPromise();
    return response ?? null;
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Error handling redirect response:', error);
    }
    return null;
  }
}

