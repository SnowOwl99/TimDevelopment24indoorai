/**
 * Handles POST /auth/exchange - validates tokens, syncs identity with L4a, and creates session
 * 
 * Flow (per SAD):
 * 1. Validate Entra ID token (L3 responsibility)
 * 2. Fetch user profile from Microsoft Graph API (L3 responsibility - identity operations)
 * 3. Call L4a to sync identity and get AccessProfile (with Graph data)
 * 4. Create session with AccessProfile
 * 5. Return session cookie and user info
 * 
 * Note: L3 Gateway calls Microsoft Graph API as part of its identity responsibilities.
 * This follows SAD principle: L3 handles all identity/authentication operations.
 */

import { Request, Response } from 'express';
import { validateToken } from './token-validator';
import { createSession, getSessionCookieOptions } from './session-manager';
import { ExchangeRequest, ExchangeResponse } from './types';
import { L4aClient } from '../clients/l4a-client';
import { GraphClient } from '../clients/graph-client';
import { logAuditEvent } from '../observability';
import { GatewayError } from '../types/errors';

const l4aClient = new L4aClient();
const graphClient = new GraphClient();

/**
 * Handle token exchange request
 */
export async function handleExchange(req: Request, res: Response): Promise<void> {
  try {
    const { idToken, accessToken }: ExchangeRequest = req.body;

    if (!idToken) {
      res.status(400).json({ error: 'Missing idToken in request body' });
      return;
    }

    // Step 1: Validate the ID token (this is the one we need for authentication)
    const claims = await validateToken(idToken);

    // Debug: Log available claims in development
    if (process.env.NODE_ENV === 'development') {
      console.log('[exchange-handler] Token claims available:', {
        hasDepartment: 'department' in claims,
        department: claims.department,
        hasJobTitle: 'jobTitle' in claims,
        jobTitle: claims.jobTitle,
        allClaimKeys: Object.keys(claims),
      });
    }

    // Step 2: Extract correlation ID for request tracking
    const correlationId = req.headers['x-correlation-id'] as string || 
                         `exchange-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    // Step 3: Fetch user profile from Microsoft Graph API (L3 responsibility per SAD)
    // This provides reliable access to department and jobTitle
    let graphProfile: { department?: string; jobTitle?: string; displayName?: string } | null = null;
    
    if (accessToken) {
      try {
        const profile = await graphClient.getUserProfile(accessToken);
        graphProfile = {
          department: profile.department || undefined,
          jobTitle: profile.jobTitle || undefined,
          displayName: profile.displayName || undefined,
        };
        
        if (process.env.NODE_ENV === 'development') {
          console.log('[exchange-handler] Graph API profile:', {
            hasDepartment: !!graphProfile.department,
            department: graphProfile.department,
            hasJobTitle: !!graphProfile.jobTitle,
            jobTitle: graphProfile.jobTitle,
          });
        }
      } catch (graphError) {
        // Log but don't fail login if Graph API fails
        // Fallback to token claims if available
        console.warn('[exchange-handler] Failed to fetch Graph profile:', graphError);
        if (process.env.NODE_ENV === 'development') {
          console.warn('[exchange-handler] Continuing with token claims only');
        }
      }
    }

    // Use Graph API data if available, fallback to token claims
    const department = graphProfile?.department || 
                      (claims as any).department || 
                      (claims as any).Department || 
                      undefined;
    const jobTitle = graphProfile?.jobTitle || 
                     (claims as any).jobTitle || 
                     (claims as any).JobTitle || 
                     (claims as any).jobtitle || 
                     undefined;
    const displayName = graphProfile?.displayName || claims.name || undefined;

    // Step 4: Call L4a to sync identity and get AccessProfile
    let accessProfile;
    try {
      accessProfile = await l4aClient.syncIdentity({
        entra: {
          tenant_id: claims.tid,
          object_id: claims.oid,
          email: claims.email || claims.preferred_username || '',
          display_name: displayName || claims.name || '',
          department: department, // From Graph API (preferred) or token claims (fallback)
          job_title: jobTitle, // From Graph API (preferred) or token claims (fallback)
          groups: claims.groups || [],
          token_issued_at: claims.iat 
            ? new Date(claims.iat * 1000).toISOString() 
            : new Date().toISOString(),
        },
        request_context: {
          correlation_id: correlationId,
          ip: req.ip || null,
          user_agent: req.headers['user-agent'] || null,
        },
      });

      // Log successful identity sync
      await logAuditEvent({
        event_type: 'identity_sync',
        user_id: accessProfile.user.user_id,
        action: 'identity_sync_success',
        success: true,
        metadata: {
          entra_oid: claims.oid,
          roles_count: accessProfile.roles.length,
          permissions_count: accessProfile.permissions.length,
        },
      });
    } catch (l4aError) {
      // If L4a is unavailable, log error but don't fail the login
      // User can still authenticate, but without RBAC
      console.error('L4a identity sync failed:', l4aError);
      
      await logAuditEvent({
        event_type: 'identity_sync',
        user_id: claims.oid, // Use Entra OID as fallback
        action: 'identity_sync_failed',
        success: false,
        metadata: {
          error: l4aError instanceof Error ? l4aError.message : 'Unknown error',
        },
      });

      // For now, we'll fail the login if L4a is unavailable
      // In production, you might want to allow basic auth as fallback
      res.status(503).json({
        error: 'Identity service unavailable',
        message: 'Unable to sync user identity. Please try again later.',
      });
      return;
    }

    // Step 4: Create session from validated claims and AccessProfile
    const clientIp = req.ip || req.socket?.remoteAddress;
    const userAgent = req.get('User-Agent') ?? undefined;
    const session = await createSession(claims, accessProfile, { clientIp, userAgent });

    // Step 5: Set session cookie
    const cookieOptions = getSessionCookieOptions();
    res.cookie('sessionId', session.sessionId, cookieOptions);
    
    // Debug logging in development
    if (process.env.NODE_ENV === 'development') {
      console.log('[exchange-handler] Setting session cookie:', {
        sessionId: session.sessionId,
        cookieOptions,
        'Set-Cookie header': res.getHeader('Set-Cookie'),
      });
    }

    // Step 6: Log successful authentication
    await logAuditEvent({
      event_type: 'auth',
      user_id: session.userId,
      action: 'login_success',
      success: true,
      metadata: {
        email: session.email,
        roles_count: accessProfile.roles.length,
      },
    });

    // Step 7: Return user info and AccessProfile (session stays cookie-only)
    const response: ExchangeResponse = {
      user: {
        userId: session.userId,
        email: session.email,
        name: session.name,
        roles: accessProfile.roles.map(r => r.role_key), // Extract role keys for backward compatibility
      },
      accessProfile,
    };

    res.status(200).json(response);
  } catch (error) {
    console.error('Token exchange error:', error);
    
    // Log authentication failure
    await logAuditEvent({
      event_type: 'auth',
      user_id: 'unknown',
      action: 'login_failed',
      success: false,
      metadata: {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
    });

    const message = error instanceof Error ? error.message : 'Unknown error';
    const isAbort = error instanceof Error && error.name === 'AbortError';
    const isUpstreamFailure =
      isAbort ||
      (error instanceof GatewayError && error.statusCode >= 500) ||
      /timeout|timed out|aborted|unavailable/i.test(message);

    if (isUpstreamFailure) {
      res.status(503).json({
        error: 'Identity service unavailable',
        message: 'Temporary upstream timeout/unavailability during login. Please retry.',
      });
      return;
    }

    res.status(401).json({
      error: 'Token validation failed',
      message,
    });
  }
}

