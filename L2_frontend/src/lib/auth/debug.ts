/**
 * Debug utilities for MSAL authentication
 */

import { msalInstance } from './msalInstance';
import { msalConfig } from './msalConfig';

/**
 * Log MSAL configuration and state for debugging
 */
export function debugMsalConfig() {
  console.group('🔍 MSAL Debug Information');
  
  // Check MSAL config (this is what's actually being used)
  console.log('MSAL Configuration (from msalConfig.ts):');
  console.log('  Client ID:', msalConfig.auth.clientId);
  console.log('  Authority:', msalConfig.auth.authority);
  console.log('  Redirect URI:', msalConfig.auth.redirectUri);
  
  // Check if values look valid
  const clientId = msalConfig.auth.clientId;
  const hasValidClientId = clientId && 
    clientId !== 'NOT-CONFIGURED' && 
    clientId !== 'placeholder-client-id' &&
    clientId.length > 10;
  
  console.log('\n✅ Configuration Check:');
  console.log('  Client ID valid:', hasValidClientId ? '✅ Yes' : '❌ No');
  if (!hasValidClientId) {
    console.error('  ⚠️ Client ID is missing or invalid!');
    console.error('  Fix: Set NEXT_PUBLIC_ENTRA_CLIENT_ID in .env.local and restart server');
  }
  
  const authority = msalConfig.auth.authority;
  const hasValidAuthority = authority && 
    authority.includes('login.microsoftonline.com') &&
    !authority.includes('common'); // Should be tenant-specific
  
  console.log('  Authority valid:', hasValidAuthority ? '✅ Yes' : '❌ No (using common tenant)');
  if (!hasValidAuthority) {
    console.warn('  ⚠️ Using common tenant - set NEXT_PUBLIC_ENTRA_TENANT_ID for single tenant');
  }
  
  // Check MSAL instance
  try {
    const config = msalInstance.getConfiguration();
    console.log('\nMSAL Instance State:');
    console.log('  Initialized:', config ? '✅ Yes' : '❌ No');
    if (config) {
      console.log('  Instance Client ID:', config.auth?.clientId);
      console.log('  Instance Authority:', config.auth?.authority);
    }
    console.log('  Active Account:', msalInstance.getActiveAccount() ? '✅ Yes' : '❌ No');
    console.log('  All Accounts:', msalInstance.getAllAccounts().length);
  } catch (error) {
    console.error('  Error getting MSAL state:', error);
  }
  
  console.groupEnd();
  
  // Return summary for easy checking
  return {
    clientIdValid: hasValidClientId,
    authorityValid: hasValidAuthority,
    msalInitialized: !!msalInstance.getConfiguration(),
  };
}

