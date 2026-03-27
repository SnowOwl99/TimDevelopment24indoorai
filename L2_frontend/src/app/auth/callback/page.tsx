'use client'

/**
 * OAuth callback page
 * Handles redirect after Microsoft Entra ID authentication
 */

import { useEffect, useState } from 'react';
import { useMsal } from '@azure/msal-react';
import { useRouter } from 'next/navigation';
import { exchangeToken } from '@/lib/auth/exchangeToken';
import { useTranslation } from 'react-i18next';

export default function AuthCallbackPage() {
  const { instance, accounts, inProgress } = useMsal();
  const router = useRouter();
  const { t } = useTranslation();
  const [status, setStatus] = useState<'processing' | 'success' | 'error'>('processing');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function handleCallback() {
      try {
        // First, handle the redirect promise to process the response from Entra ID
        const response = await instance.handleRedirectPromise();
        void response;
        
        // Wait for MSAL to process the redirect
        if (inProgress === 'none' && accounts.length > 0) {
          const account = accounts[0];

          // Get tokens - use same scopes as login request
          const tokenResponse = await instance.acquireTokenSilent({
            scopes: ['openid', 'profile', 'email'],
            account: account,
          });

          // Exchange tokens with L3
          try {
            await exchangeToken(tokenResponse.idToken, tokenResponse.accessToken);
            setStatus('success');
            
          // Redirect to start page after successful authentication
          setTimeout(() => {
            router.push('/start');
          }, 1000);
          } catch (exchangeError) {
            // Token exchange failed - don't redirect
            setError(exchangeError instanceof Error ? exchangeError.message : 'Token exchange failed');
            setStatus('error');
            // Don't redirect - show error instead
          }
        } else if (inProgress === 'none' && accounts.length === 0) {
          setError('Authentication failed: No account found');
          setStatus('error');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Authentication failed');
        setStatus('error');
      }
    }

    handleCallback();
  }, [instance, accounts, inProgress, router]);

  if (status === 'processing') {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          <p className="text-muted-foreground">
            {t('auth.callback.completing', { defaultValue: 'Completing authentication...' })}
          </p>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-card border border-card-border rounded-lg p-6 text-center space-y-4">
          <div className="text-destructive text-lg font-semibold">
            {t('auth.callback.errorTitle', { defaultValue: 'Authentication Error' })}
          </div>
          <p className="text-muted-foreground">{error}</p>
          <button
            onClick={() => router.push('/')}
            className="bg-primary text-primary-foreground px-4 py-2 rounded-lg hover:bg-primary/90"
          >
            {t('legal.returnHome', { defaultValue: 'Return to Home' })}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center space-y-4">
        <div className="text-green-500 text-lg font-semibold">
          {t('auth.callback.successTitle', { defaultValue: '✓ Authentication successful' })}
        </div>
        <p className="text-muted-foreground">
          {t('auth.callback.redirecting', { defaultValue: 'Redirecting...' })}
        </p>
      </div>
    </div>
  );
}

