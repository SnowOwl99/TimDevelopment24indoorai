'use client'

/**
 * Custom hook for authentication state and actions
 */

import { useMsal } from '@azure/msal-react';
import { useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import { exchangeToken } from '@/lib/auth/exchangeToken';
import { loginRedirect } from '@/lib/auth/login';

import type { AccessProfile } from '@/lib/api/types';

export interface AuthUser {
  userId: string;
  email: string;
  name?: string;
  roles: string[];
  permissions?: string[]; // Permissions from AccessProfile
  accessProfile?: AccessProfile; // Full AccessProfile for RBAC
}

export function useAuth() {
  const { instance, accounts, inProgress } = useMsal();
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Check if user is logged in
    if (accounts.length > 0) {
      // User is logged in with MSAL, now check if we have a session with L3
      checkSession().catch(() => {
        setIsLoading(false);
        // Don't clear user on transient errors - preserves permissions/sidebar (see checkSession catch)
      });
    } else {
      // No MSAL accounts - user is not logged in
      setIsAuthenticated(false);
      setUser(null);
      setIsLoading(false);
    }
  }, [accounts.length, instance]);

  /**
   * Check if we have a valid session with L3
   * On timeout/network error we do NOT clear user so permissions and admin section don't randomly disappear.
   */
  async function checkSession(retryCount = 0): Promise<void> {
    const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:3001';
    const maxRetries = 1;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000); // 5s timeout (was 2s; too aggressive for slow L3)

      const response = await fetch(`${GATEWAY_URL}/auth/me`, {
        credentials: 'include',
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        setUser({
          ...data.user,
          permissions: data.accessProfile?.permissions || [],
          accessProfile: data.accessProfile,
        });
        setIsAuthenticated(true);
        setIsLoading(false);
        return;
      }

      // No session or invalid - try exchange if we have MSAL account
      if (accounts.length > 0) {
        try {
          await exchangeTokens();
        } catch {
          setIsAuthenticated(false);
          setUser(null);
        }
      } else {
        setIsAuthenticated(false);
        setUser(null);
      }
    } catch (error) {
      // Timeout or network error: do NOT clear user (prevents admin section from randomly disappearing)
      const isTimeout = error instanceof Error && error.name === 'AbortError';
      if (isTimeout && retryCount < maxRetries) {
        await checkSession(retryCount + 1);
        return;
      }
      // After retry or non-timeout error: keep previous user state, only stop loading
    } finally {
      setIsLoading(false);
    }
  }

  /**
   * Exchange MSAL tokens for L3 session
   * This requires L3 Gateway to be running
   */
  async function exchangeTokens() {
    try {
      if (accounts.length === 0) {
        throw new Error('No accounts found');
      }

      const account = accounts[0];
      
      // Get ID token silently - use same scopes as login
      const idTokenResponse = await instance.acquireTokenSilent({
        scopes: ['openid', 'profile', 'email'],
        account: account,
      });

      // Exchange token with L3 (if L3 is available)
      try {
        const exchangeResponse = await exchangeToken(
          idTokenResponse.idToken,
          idTokenResponse.accessToken
        );

        // Store user with full AccessProfile for permission checking
        setUser({
          ...exchangeResponse.user,
          permissions: exchangeResponse.accessProfile?.permissions || [],
          accessProfile: exchangeResponse.accessProfile,
        });
        setIsAuthenticated(true);
      } catch (exchangeError) {
        // L3 is not available - that's okay, we still have MSAL auth
        // Don't set authenticated - we need L3 session for full auth
        setIsAuthenticated(false);
        setUser(null);
      }
    } catch (error) {
      setIsAuthenticated(false);
      setUser(null);
    }
  }

  /**
   * Handle login
   * This works independently of L3 Gateway - MSAL handles the redirect
   */
  async function handleLogin() {
    try {
      // Ensure MSAL is ready
      if (inProgress !== 'none') {
        return;
      }
      
      // MSAL login works independently of L3
      // Even if L3 is down, MSAL will still redirect to Microsoft login
      await loginRedirect();
      
      // Note: After redirect, user will come back to /auth/callback
      // That page will handle token exchange with L3 (if L3 is available)
    } catch (error) {
      // Show user-friendly error
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      alert(`Login failed: ${errorMessage}\n\nCheck browser console for details.`);
    }
  }

  /**
   * Handle logout
   */
  async function handleLogout() {
    try {
      // Clear local state first
      setIsAuthenticated(false);
      setUser(null);
      
      // Logout from L3 (don't fail if this errors - session might already be invalid)
      const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:3001';
      try {
        await fetch(`${GATEWAY_URL}/auth/logout`, {
          method: 'POST',
          credentials: 'include',
        });
      } catch {
        // L3 logout failed - that's okay, we'll still logout from MSAL
      }

      // Logout from MSAL (this will redirect, so do it last)
      await instance.logoutRedirect();
    } catch (error) {
      // Even if logout fails, clear local state
      setIsAuthenticated(false);
      setUser(null);
    }
  }

  /**
   * Refresh the current session by calling /auth/me
   * This will get the latest AccessProfile from L3, which includes updated roles/permissions
   * Useful after roles are assigned in the database
   */
  async function refreshSession(): Promise<void> {
    const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:3001';
    
    try {
      const response = await fetch(`${GATEWAY_URL}/auth/me`, {
        credentials: 'include',
      });

      if (response.ok) {
        const data = await response.json();
        // Update user with fresh AccessProfile
        const updatedUser = {
          ...data.user,
          permissions: data.accessProfile?.permissions || [],
          accessProfile: data.accessProfile,
        };
        setUser(updatedUser);
        setIsAuthenticated(true);
        return;
      } else {
        // Session is invalid, try to re-exchange token
        if (accounts.length > 0) {
          await exchangeTokens();
        } else {
          setIsAuthenticated(false);
          setUser(null);
        }
      }
    } catch {
      // If refresh fails, try to re-exchange token
      if (accounts.length > 0) {
        try {
          await exchangeTokens();
        } catch {
          // no-op
        }
      }
    }
  }

  return {
    isAuthenticated,
    user,
    isLoading,
    isMsalLoading: inProgress !== 'none',
    handleLogin,
    handleLogout,
    exchangeTokens,
    refreshSession,
  };
}

