/**
 * Login functions for MSAL
 */

import { msalInstance } from './msalInstance';
import { loginRequest } from './msalConfig';
import { InteractionType, PopupRequest, RedirectRequest } from '@azure/msal-browser';

/**
 * Login using redirect flow
 * User will be redirected to Microsoft Entra ID and back
 */
export async function loginRedirect(): Promise<void> {
  try {
    // Check if MSAL is properly configured
    const config = msalInstance.getConfiguration();
    if (!config) {
      throw new Error('MSAL is not initialized. Please refresh the page.');
    }
    
    const clientId = config.auth?.clientId;
    
    if (!clientId || clientId === 'NOT-CONFIGURED' || clientId === 'placeholder-client-id') {
      const errorMsg = 
        'MSAL client ID is not configured.\n\n' +
        'Please set NEXT_PUBLIC_ENTRA_CLIENT_ID in your .env.local file.\n' +
        'Get the value from Microsoft Entra ID → App registrations → Your app → Application (client) ID\n\n' +
        'After setting it, restart the Next.js dev server.';
      
      throw new Error(errorMsg);
    }
    
    // Check if user is already logged in
    const accounts = msalInstance.getAllAccounts();
    
    if (accounts.length > 0) {
      // Always clear cache when login button is clicked
      // This ensures user sees the Microsoft login screen
      msalInstance.clearCache();
      
      // Wait a moment for cache to clear
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    // Initiate the redirect
    await msalInstance.loginRedirect(loginRequest as RedirectRequest);
  } catch (error) {
    // Provide helpful error messages
    if (error instanceof Error) {
      if (error.message.includes('client') || error.message.includes('configured')) {
        alert(`Configuration Error:\n\n${error.message}\n\nCheck your .env.local file and browser console.`);
        throw error;
      }
      alert(`Login Error:\n\n${error.message}\n\nCheck browser console for details.`);
      throw error;
    }
    
    alert('Unknown error during login redirect. Check browser console.');
    throw new Error('Unknown error during login redirect');
  }
}

/**
 * Login using popup flow
 * Opens a popup window for authentication
 */
export async function loginPopup(): Promise<void> {
  try {
    await msalInstance.loginPopup(loginRequest as PopupRequest);
  } catch (error) {
    throw error;
  }
}

/**
 * Logout user
 */
export async function logout(): Promise<void> {
  try {
    await msalInstance.logoutRedirect();
  } catch (error) {
    throw error;
  }
}

