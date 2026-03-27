/**
 * Session authentication middleware
 * Reads session cookie and attaches user to request.
 *
 * Uses a short-lived in-memory cache (LOCAL_CACHE_TTL_MS) to avoid hitting
 * L4a/Redis on every single HTTP request.  The authoritative session still
 * lives in Redis; this cache only reduces redundant GET/PUT round-trips.
 */

import { Request, Response, NextFunction } from 'express';
import {
  getSession,
  renewSession,
  getSessionCookieOptions,
  isAccessProfileExpired,
  shouldRefreshAccessProfile,
} from '../auth/session-manager';
import { Session } from '../auth/types';
import type { AccessProfile } from '../types/l4-types';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';

const l4aClient = new L4aClient();

const LOCAL_CACHE_TTL_MS = 30_000; // serve from memory for 30s before re-checking Redis
const RENEW_INTERVAL_MS = 5 * 60_000; // only persist renewal (lastSeenAt) every 5 min

interface CachedSession {
  session: Session;
  fetchedAt: number;   // Date.now() when fetched from Redis
  renewedAt: number;   // Date.now() when last persisted to Redis
}

const sessionCache = new Map<string, CachedSession>();

async function refreshAccessProfile(req: Request, session: Session): Promise<AccessProfile> {
  const correlationHeader = req.headers['x-correlation-id'];
  const correlationId = typeof correlationHeader === 'string' ? correlationHeader : undefined;

  const userAgent = req.get('User-Agent') ?? undefined;

  return l4aClient.getEffectiveIdentity({
    user_id: session.userId,
    entra_oid: session.entraOid,
    correlation_id: correlationId,
    ip: req.ip || undefined,
    user_agent: userAgent,
  });
}

declare global {
  namespace Express {
    interface Request {
      user?: Session;
    }
  }
}

export function sessionAuth(req: Request, res: Response, next: NextFunction): void {
  const sessionId = req.cookies?.sessionId;

  if (!sessionId) {
    res.status(401).json({ error: 'Unauthorized: No session cookie found' });
    return;
  }

  (async () => {
    try {
      const now = Date.now();
      const nowDate = new Date(now);
      let cached = sessionCache.get(sessionId);
      let session: Session | null = null;
      let fromCache = false;

      if (cached && (now - cached.fetchedAt) < LOCAL_CACHE_TTL_MS) {
        session = cached.session;
        fromCache = true;
      } else {
        session = await getSession(sessionId);
        if (session) {
          cached = { session, fetchedAt: now, renewedAt: cached?.renewedAt ?? 0 };
          sessionCache.set(sessionId, cached);
        } else {
          sessionCache.delete(sessionId);
        }
      }

      if (!session) {
        res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
        return;
      }

      let refreshedAccessProfile: AccessProfile | undefined;

      if (shouldRefreshAccessProfile(session.accessProfile, nowDate)) {
        try {
          refreshedAccessProfile = await refreshAccessProfile(req, session);
        } catch (refreshError) {
          const expired = isAccessProfileExpired(session.accessProfile, nowDate);
          console.error('[sessionAuth] Failed to refresh AccessProfile:', refreshError);

          if (refreshError instanceof GatewayError && refreshError.statusCode === 404) {
            res.status(401).json({ error: 'Unauthorized: User identity not found' });
            return;
          }

          if (expired) {
            res.status(401).json({ error: 'Unauthorized: Access profile expired and refresh failed' });
            return;
          }

          res.status(503).json({ error: 'Access profile refresh failed; retry authentication' });
          return;
        }
      }

      const needsPersist = refreshedAccessProfile || !cached || (now - cached.renewedAt) >= RENEW_INTERVAL_MS;

      if (needsPersist) {
        const renewedSession = await renewSession(
          sessionId,
          refreshedAccessProfile ? { accessProfile: refreshedAccessProfile } : undefined,
        );

        if (!renewedSession) {
          sessionCache.delete(sessionId);
          res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
          return;
        }

        session = renewedSession;
        sessionCache.set(sessionId, { session: renewedSession, fetchedAt: now, renewedAt: now });
      }

      const cookieOptions = getSessionCookieOptions();
      res.cookie('sessionId', sessionId, cookieOptions);

      req.user = session;
      next();
    } catch (err) {
      console.error('[sessionAuth] Error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  })();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  sessionAuth(req, res, next);
}

/** Clear a session from the local cache (e.g. on logout). */
export function evictSessionFromCache(sessionId: string): void {
  sessionCache.delete(sessionId);
}
