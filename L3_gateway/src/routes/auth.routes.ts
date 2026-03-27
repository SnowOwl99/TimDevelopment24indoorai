/**
 * Authentication routes
 */

import { Router, Request, Response, NextFunction } from 'express';
import { handleExchange } from '../auth/exchange-handler';
import { invalidateSession, getSession, renewSession, getSessionCookieOptions } from '../auth/session-manager';
import { sessionAuth, evictSessionFromCache } from '../middleware/session-auth';
import { L4aClient } from '../clients/l4a-client';
import { env } from '../config';

const router = Router();

/**
 * POST /auth/exchange
 * Exchange Entra ID token for session cookie
 */
router.post('/exchange', handleExchange);

/**
 * POST /auth/logout
 * Invalidate session
 * 
 * Note: We don't require sessionAuth here because:
 * - User might already be logged out (session expired)
 * - We want to clear the cookie even if session is invalid
 * - This is a safe operation (idempotent)
 */
router.post('/logout', async (req: Request, res: Response) => {
  const sessionId = req.cookies?.sessionId;
  
  if (sessionId) {
    evictSessionFromCache(sessionId);
    await invalidateSession(sessionId);
  }

  // Always clear session cookie (even if session didn't exist)
  const isProduction = process.env.NODE_ENV === 'production';
  const sameSite: 'strict' | 'lax' = isProduction ? 'strict' : 'lax';
  res.clearCookie('sessionId', {
    httpOnly: true,
    secure: isProduction,
    sameSite,
    path: '/',
    // Explicitly set maxAge to 0 to ensure cookie is deleted
    maxAge: 0,
  });

  res.status(200).json({ message: 'Logged out successfully' });
});

/**
 * GET /auth/me
 * Get current user from session with full AccessProfile
 * 
 * Returns:
 * - User information
 * - Full AccessProfile (roles, permissions, scope)
 * - This is what L2 frontend uses for UI permission checks
 */
router.get('/me', sessionAuth, async (req: Request, res: Response, next: NextFunction) => {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  // Renew session to extend expiration time (keep session alive)
  const sessionId = req.cookies?.sessionId;
  if (sessionId) {
    try {
      const renewedSession = await renewSession(sessionId);
      if (renewedSession) {
        // Update session cookie with new expiration
        const cookieOptions = getSessionCookieOptions();
        res.cookie('sessionId', sessionId, cookieOptions);
      }
    } catch (err) {
      // L4a timeout or other upstream error: pass to error handler so L3 doesn't crash
      next(err);
      return;
    }
  }

  // Return full user info and AccessProfile
  res.status(200).json({
    user: {
      userId: req.user.userId,
      email: req.user.email,
      name: req.user.name,
      roles: req.user.accessProfile.roles.map(r => r.role_key), // Role keys for backward compatibility
    },
    accessProfile: req.user.accessProfile, // Full RBAC profile for frontend
  });
});

/**
 * GET /auth/loket/callback
 * OAuth callback for Loket. Loket redirects here with ?code=...&state=...
 * We exchange the code server-side and redirect to the frontend integrations page.
 */
router.get('/loket/callback', async (req: Request, res: Response) => {
  const code = req.query.code as string | undefined;
  const state = req.query.state as string | undefined;

  const frontendBase = env.frontendUrl || 'http://localhost:3000';

  if (!code) {
    const error = req.query.error as string | undefined;
    const desc = req.query.error_description as string | undefined;
    console.error('[auth/loket/callback] No code received:', { error, desc });
    res.redirect(`${frontendBase}/admin/integrations?error=${encodeURIComponent(desc || error || 'no_code')}`);
    return;
  }

  try {
    const l4aClient = new L4aClient();
    await l4aClient.post('/integrations/loket/exchange-code', { code, state: state || '' });
    res.redirect(`${frontendBase}/admin/integrations?connected=loket`);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'exchange_failed';
    console.error('[auth/loket/callback] Token exchange failed:', msg);
    res.redirect(`${frontendBase}/admin/integrations?error=${encodeURIComponent(msg)}`);
  }
});

/**
 * GET /auth/debug
 * Debug endpoint to check cookie and session status (development only)
 */
router.get('/debug', async (req: Request, res: Response, next: NextFunction) => {
  if (process.env.NODE_ENV !== 'development') {
    res.status(404).json({ error: 'Not found' });
    return;
  }

  const sessionId = req.cookies?.sessionId;
  let session = null;
  try {
    session = sessionId ? await getSession(sessionId) : null;
  } catch (err) {
    next(err);
    return;
  }

  res.status(200).json({
    cookies: req.cookies,
    cookieHeader: req.headers.cookie,
    sessionId,
    hasSession: !!session,
    session: session ? {
      userId: session.userId,
      email: session.email,
      rolesCount: session.accessProfile?.roles?.length || 0,
      permissionsCount: session.accessProfile?.permissions?.length || 0,
    } : null,
  });
});

export default router;

