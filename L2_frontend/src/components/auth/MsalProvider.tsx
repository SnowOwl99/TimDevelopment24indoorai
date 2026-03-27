'use client'

/**
 * MSAL Provider component
 * Wraps the app to provide MSAL context
 */

import { MsalProvider as MsalProviderBase } from '@azure/msal-react';
import { ReactNode, useEffect } from 'react';
import { msalInstance } from '@/lib/auth/msalInstance';

interface MsalProviderProps {
  children: ReactNode;
}

export function MsalProvider({ children }: MsalProviderProps) {
  useEffect(() => {
    // Handle redirect response when component mounts
    msalInstance.handleRedirectPromise().then((response) => {
      if (response) {
        console.log('MSAL redirect handled in provider:', response);
      }
    }).catch((error) => {
      console.error('Error handling redirect in provider:', error);
    });
  }, []);

  return (
    <MsalProviderBase instance={msalInstance}>
      {children}
    </MsalProviderBase>
  );
}

