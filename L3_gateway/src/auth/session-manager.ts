/**
 * Session management - creates and validates session cookies.
 * Per SAD §5.3, only L4a, L4b, and L5d may access L5b (Redis). L3 does not connect to Redis;
 * when SESSION_STORE_PROVIDER=l4a, session persistence is via L4a internal session API (L4a → Redis).
 */

import { randomBytes } from 'crypto';
import { env } from '../config';
import { Session, TokenClaims } from './types';
import type { AccessProfile } from '../types/l4-types';
import { MemorySessionStore, L4aSessionStore, type SessionStore } from './session-store';
import { L4aClient } from '../clients/l4a-client';

let _store: SessionStore | null = null;

function getStore(): SessionStore {
  if (_store) return _store;
  _store = env.sessionStoreProvider === 'l4a' ? new L4aSessionStore(new L4aClient()) : new MemorySessionStore();
  return _store;
}

/**
 * Refresh the AccessProfile shortly before expiry to avoid using stale permissions.
 */
export const ACCESS_PROFILE_REFRESH_WINDOW_MS = 5 * 60 * 1000;

export function parseAccessProfileExpiry(expiresAt: string): Date | null {
  const s = (expiresAt || '').trim();
  if (!s) return null;
  const normalized = /Z|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isAccessProfileExpired(accessProfile: AccessProfile, now: Date = new Date()): boolean {
  const expiry = parseAccessProfileExpiry(accessProfile.expires_at);
  return expiry == null || expiry.getTime() <= now.getTime();
}

export function shouldRefreshAccessProfile(
  accessProfile: AccessProfile,
  now: Date = new Date(),
  refreshWindowMs: number = ACCESS_PROFILE_REFRESH_WINDOW_MS,
): boolean {
  const expiry = parseAccessProfileExpiry(accessProfile.expires_at);
  if (expiry == null) return true;
  return expiry.getTime() - now.getTime() <= refreshWindowMs;
}

function computeSessionExpiry(accessProfile: AccessProfile, now: Date): Date | null {
  const accessProfileExpiry = parseAccessProfileExpiry(accessProfile.expires_at);
  if (accessProfileExpiry == null) return null;

  const sessionTtlExpiry = new Date(now.getTime() + env.sessionMaxAge);
  const expiresAt = accessProfileExpiry < sessionTtlExpiry ? accessProfileExpiry : sessionTtlExpiry;
  if (expiresAt.getTime() <= now.getTime()) {
    return null;
  }
  return expiresAt;
}

export interface CreateSessionOptions {
  clientIp?: string;
  userAgent?: string;
}

export async function createSession(
  claims: TokenClaims,
  accessProfile: AccessProfile,
  options?: CreateSessionOptions
): Promise<Session> {
  const sessionId = randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = computeSessionExpiry(accessProfile, now);
  if (expiresAt == null) {
    throw new Error('AccessProfile is expired or invalid; refusing to create session');
  }

  const session: Session = {
    sessionId,
    userId: accessProfile.user.user_id,
    entraOid: claims.oid || claims.sub,
    email: accessProfile.user.email || claims.email || claims.preferred_username || '',
    name: accessProfile.user.display_name || claims.name,
    groups: claims.groups || [],
    accessProfile,
    createdAt: now,
    expiresAt,
    lastSeenAt: now,
    clientIp: options?.clientIp,
    userAgent: options?.userAgent,
  };

  const ttlSeconds = Math.max(1, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
  await getStore().set(sessionId, session, ttlSeconds);

  if (process.env.NODE_ENV === 'development') {
    console.log('[createSession] Session created:', { sessionId, userId: session.userId, email: session.email });
  }

  return session;
}

export async function getSession(sessionId: string): Promise<Session | null> {
  return getStore().get(sessionId);
}

export interface RenewSessionOptions {
  accessProfile?: AccessProfile;
}

export async function renewSession(sessionId: string, options?: RenewSessionOptions): Promise<Session | null> {
  const session = await getStore().get(sessionId);
  if (!session) return null;

  const now = new Date();
  if (options?.accessProfile) {
    session.accessProfile = options.accessProfile;
    session.userId = options.accessProfile.user.user_id;
    session.entraOid = options.accessProfile.user.entra_oid;
    session.email = options.accessProfile.user.email || session.email;
    session.name = options.accessProfile.user.display_name || session.name;
  }

  const newExpiresAt = computeSessionExpiry(session.accessProfile, now);
  if (newExpiresAt == null) {
    await getStore().delete(sessionId);
    return null;
  }

  session.expiresAt = newExpiresAt;
  session.lastSeenAt = now;

  const ttlSeconds = Math.max(1, Math.floor((newExpiresAt.getTime() - now.getTime()) / 1000));
  await getStore().set(sessionId, session, ttlSeconds);

  return session;
}

export async function invalidateSession(sessionId: string): Promise<void> {
  await getStore().delete(sessionId);
}

export interface SessionListItem {
  sessionId: string;
  userId: string;
  email: string;
  name?: string | null;
  createdAt: string;
  expiresAt: string;
  lastSeenAt?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
  isCurrentSession?: boolean;
}

export async function listSessions(options?: {
  userId?: string;
  limit?: number;
  offset?: number;
  currentSessionId?: string;
}): Promise<SessionListItem[]> {
  const limit = options?.limit ?? 500;
  const offset = options?.offset ?? 0;
  const currentSessionId = options?.currentSessionId;

  const sessions = await getStore().list({
    userId: options?.userId,
    limit,
    offset,
  });

  const list: SessionListItem[] = sessions.map((session) => ({
    sessionId: session.sessionId,
    userId: session.userId,
    email: session.email,
    name: session.name ?? null,
    createdAt: session.createdAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    lastSeenAt: session.lastSeenAt?.toISOString() ?? null,
    clientIp: session.clientIp ?? null,
    userAgent: session.userAgent ?? null,
    isCurrentSession: currentSessionId != null && session.sessionId === currentSessionId,
  }));

  return list;
}

export async function getSessionForAdmin(
  sessionId: string,
  currentSessionId?: string
): Promise<SessionListItem | null> {
  const session = await getStore().get(sessionId);
  if (!session) return null;
  return {
    sessionId,
    userId: session.userId,
    email: session.email,
    name: session.name ?? null,
    createdAt: session.createdAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    lastSeenAt: session.lastSeenAt?.toISOString() ?? null,
    clientIp: session.clientIp ?? null,
    userAgent: session.userAgent ?? null,
    isCurrentSession: currentSessionId != null && sessionId === currentSessionId,
  };
}

export async function invalidateSessionsForUser(userId: string): Promise<void> {
  await getStore().deleteAllForUser(userId);
}

export function getSessionCookieOptions() {
  const isProduction = env.nodeEnv === 'production';
  const sameSite: 'strict' | 'lax' = isProduction ? 'strict' : 'lax';
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite,
    maxAge: env.sessionMaxAge,
    path: '/',
    ...(isProduction ? {} : { domain: undefined }),
  };
}
