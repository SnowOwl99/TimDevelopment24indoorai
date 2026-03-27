/**
 * Session store abstraction.
 * Per SAD §5.3, only L4a, L4b, and L5d may access L5b (Redis). L3 does not connect to Redis;
 * when SESSION_STORE_PROVIDER=l4a, L3 uses L4aSessionStore which calls L4a internal session API (L4a → Redis).
 */

import type { Session } from './types';
import type { L4aClient } from '../clients/l4a-client';

export interface SessionStore {
  get(sessionId: string): Promise<Session | null>;
  set(sessionId: string, session: Session, ttlSeconds: number): Promise<void>;
  delete(sessionId: string): Promise<void>;
  list(options?: { userId?: string; limit?: number; offset?: number }): Promise<Session[]>;
  deleteAllForUser(userId: string): Promise<void>;
}

/** Serialize Session to wire format (dates → ISO strings) for L4a API */
function sessionToWire(session: Session): Record<string, unknown> {
  return {
    sessionId: session.sessionId,
    userId: session.userId,
    entraOid: session.entraOid,
    email: session.email,
    name: session.name,
    groups: session.groups,
    accessProfile: session.accessProfile,
    createdAt: session.createdAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    lastSeenAt: session.lastSeenAt?.toISOString(),
    clientIp: session.clientIp,
    userAgent: session.userAgent,
  };
}

/** Parse wire payload from L4a into Session (ISO strings → Date) */
function wireToSession(raw: Record<string, unknown>): Session {
  const date = (v: unknown): Date => (v instanceof Date ? v : new Date(String(v ?? '')));
  return {
    sessionId: String(raw.sessionId ?? raw.session_id ?? ''),
    userId: String(raw.userId ?? raw.user_id ?? ''),
    entraOid: String(raw.entraOid ?? raw.entra_oid ?? ''),
    email: String(raw.email ?? ''),
    name: raw.name != null ? String(raw.name) : undefined,
    groups: Array.isArray(raw.groups) ? raw.groups.map(String) : [],
    accessProfile: raw.accessProfile as Session['accessProfile'],
    createdAt: date(raw.createdAt ?? raw.created_at),
    expiresAt: date(raw.expiresAt ?? raw.expires_at),
    lastSeenAt: raw.lastSeenAt != null || raw.last_seen_at != null ? date(raw.lastSeenAt ?? raw.last_seen_at) : undefined,
    clientIp: raw.clientIp != null ? String(raw.clientIp) : raw.client_ip != null ? String(raw.client_ip) : undefined,
    userAgent: raw.userAgent != null ? String(raw.userAgent) : raw.user_agent != null ? String(raw.user_agent) : undefined,
  };
}

/** Session store that delegates to L4a internal session API (Redis-backed) */
export class L4aSessionStore implements SessionStore {
  constructor(private readonly client: L4aClient) {}

  async get(sessionId: string): Promise<Session | null> {
    const raw = await this.client.sessionGet(sessionId);
    return raw ? wireToSession(raw) : null;
  }

  async set(sessionId: string, session: Session, ttlSeconds: number): Promise<void> {
    const payload = sessionToWire(session);
    payload.sessionId = sessionId;
    await this.client.sessionSet(sessionId, payload, ttlSeconds);
  }

  async delete(sessionId: string): Promise<void> {
    await this.client.sessionDelete(sessionId);
  }

  async list(options?: { userId?: string; limit?: number; offset?: number }): Promise<Session[]> {
    const limit = options?.limit ?? 500;
    const offset = options?.offset ?? 0;
    const rawList = await this.client.sessionList({ userId: options?.userId, limit, offset });
    return rawList.map(wireToSession);
  }

  async deleteAllForUser(userId: string): Promise<void> {
    await this.client.sessionDeleteAllForUser(userId);
  }
}

/** In-memory session store */
export class MemorySessionStore implements SessionStore {
  private sessions = new Map<string, Session>();

  async get(sessionId: string): Promise<Session | null> {
    const session = this.sessions.get(sessionId) ?? null;
    if (session && session.expiresAt < new Date()) {
      this.sessions.delete(sessionId);
      return null;
    }
    return session;
  }

  async set(sessionId: string, session: Session, _ttlSeconds: number): Promise<void> {
    this.sessions.set(sessionId, session);
  }

  async delete(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }

  async list(options?: { userId?: string; limit?: number; offset?: number }): Promise<Session[]> {
    const now = new Date();
    const limit = options?.limit ?? 500;
    const offset = options?.offset ?? 0;
    let arr = Array.from(this.sessions.values()).filter((s) => s.expiresAt >= now);
    if (options?.userId != null) arr = arr.filter((s) => s.userId === options.userId);
    arr.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return arr.slice(offset, offset + limit);
  }

  async deleteAllForUser(userId: string): Promise<void> {
    for (const [sid, session] of this.sessions.entries()) {
      if (session.userId === userId) this.sessions.delete(sid);
    }
  }
}
