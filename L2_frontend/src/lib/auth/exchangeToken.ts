/**
 * Exchange Entra ID token for L3 session cookie
 */

const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:3001';

import type { AccessProfile } from '@/lib/api/types';

export interface ExchangeTokenResponse {
  user: {
    userId: string;
    email: string;
    name?: string;
    roles: string[];
  };
  accessProfile?: AccessProfile; // Full RBAC profile
}

/**
 * Exchange ID token and access token for L3 session cookie
 */
export async function exchangeToken(
  idToken: string,
  accessToken?: string
): Promise<ExchangeTokenResponse> {
  const response = await fetch(`${GATEWAY_URL}/auth/exchange`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include', // Important: include cookies
    body: JSON.stringify({
      idToken,
      accessToken,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
    const errorMessage = errorData.message || errorData.error || `Token exchange failed: ${response.status} ${response.statusText}`;
    throw new Error(errorMessage);
  }

  return response.json();
}

