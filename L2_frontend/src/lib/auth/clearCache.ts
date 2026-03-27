/**
 * Utility to clear MSAL cache
 * Useful for testing or forcing re-authentication
 */

import { msalInstance } from './msalInstance';

/**
 * Clear all MSAL cache (accounts, tokens, etc.)
 */
export function clearMsalCache() {
  try {
    msalInstance.clearCache();
    return true;
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Error clearing MSAL cache:', error);
    }
    return false;
  }
}

/**
 * Clear MSAL cache and reload the page
 */
export function clearCacheAndReload() {
  clearMsalCache();
  window.location.reload();
}

